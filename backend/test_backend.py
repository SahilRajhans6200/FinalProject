import base64
import json
from email.message import EmailMessage

import httpx
import pytest
from fastapi.testclient import TestClient

from backend import Full_backend, google_login, prediction


def _encode_raw_email(subject: str, sender: str, plain_body: str = "", html_body: str = "") -> str:
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = sender
    msg["Date"] = "Tue, 08 Dec 2026 10:00:00 +0000"
    if plain_body and html_body:
        msg.set_content(plain_body)
        msg.add_alternative(html_body, subtype="html")
    elif html_body:
        msg.set_content(html_body, subtype="html")
    else:
        msg.set_content(plain_body)
    return base64.urlsafe_b64encode(msg.as_bytes()).decode("ascii").rstrip("=")


@pytest.fixture(autouse=True)
def _clear_sessions():
    with google_login.store_lock:
        google_login.sessions.clear()
        google_login.pending_flows.clear()
    yield
    with google_login.store_lock:
        google_login.sessions.clear()
        google_login.pending_flows.clear()


def test_model_paths_resolve_from_project_root():
    t_dir, lgb_path = prediction.resolve_model_paths()
    assert t_dir.is_dir()
    assert lgb_path.is_file()
    assert t_dir.name == "phish_transformer"
    assert lgb_path.name == "url_sender_model.txt"


def test_unavailable_model_keeps_app_and_auth_up_and_returns_503(monkeypatch, tmp_path):
    monkeypatch.setenv("TRANSFORMER_DIR", str(tmp_path / "missing_transformer"))
    monkeypatch.setenv("LGB_MODEL_PATH", str(tmp_path / "missing_lgb.txt"))

    client = TestClient(Full_backend.app)
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["model_available"] is False

    sess = client.get("/auth/session")
    assert sess.status_code == 200
    assert sess.json() == {"user": None, "gmail_connected": False}

    pred = client.post(
        "/predict",
        json={
            "subject": "Weekly update",
            "body": "Hello team, notes attached.",
            "sender": "colleague@example.org",
        },
    )
    assert pred.status_code == 503
    assert pred.json()["detail"] == "Live scanning is unavailable."


def test_real_model_predict_smoke_and_fusion_contract():
    client = TestClient(Full_backend.app)

    phish_resp = client.post(
        "/predict",
        json={
            "subject": "Urgent: Verify your account now",
            "body": "Your account will be suspended today. Sign in at https://192.0.2.10/login/verify",
            "sender": "security123@notice-alert.example",
        },
    )
    assert phish_resp.status_code == 200
    data = phish_resp.json()
    assert data["verdict"] in ("phishing", "ham")
    assert data["verdict"] == ("phishing" if data["phishing_probability"] >= 0.5 else "ham")
    assert data["phishing_probability"] == pytest.approx(
        0.6 * data["transformer_score"] + 0.4 * data["metadata_score"]
    )
    assert data["extracted_url"] == "https://192.0.2.10/login/verify"
    assert any("IP address" in f["title"] for f in data["findings"])
    assert any("keyword" in f["title"] for f in data["findings"])

    ham_resp = client.post(
        "/predict",
        json={
            "subject": "Design review notes",
            "body": "Hi team, I added my notes to the agenda for tomorrow morning.",
            "sender": "Maya Patel <maya@example.org>",
        },
    )
    assert ham_resp.status_code == 200
    ham_data = ham_resp.json()
    assert ham_data["verdict"] in ("phishing", "ham")
    assert ham_data["phishing_probability"] == pytest.approx(
        0.6 * ham_data["transformer_score"] + 0.4 * ham_data["metadata_score"]
    )


def test_html_only_email_renders_plain_text_and_extracts_urls():
    raw = _encode_raw_email(
        subject="Invoice notice",
        sender="Billing <billing@example.org>",
        html_body=(
            "<html><head><style>.x{color:red}</style></head>"
            "<body><script>alert(1)</script>"
            "<p>Hello,</p><p>Review <a href='https://portal.example.org/verify?id=42'>link</a>.</p>"
            "</body></html>"
        ),
    )
    parsed = google_login.parse_gmail_raw_message("msg-html-1", raw)
    assert "<script>" not in parsed["body"]
    assert "<style>" not in parsed["body"]
    assert "<p>" not in parsed["body"]
    assert "Hello," in parsed["body"]
    assert "Review link." in parsed["body"]
    assert parsed["extracted_urls"] == ["https://portal.example.org/verify?id=42"]


def test_gmail_auth_fetch_scan_session_scoping_and_logout(monkeypatch):
    raw_phish = _encode_raw_email(
        subject="Action required: Verify your workspace",
        sender="Billing <billing99@workspace-notice.example>",
        html_body=(
            "<p>Your workspace access will be suspended unless you verify at "
            "<a href='https://workspace-review.example/verify'>Verify</a>.</p>"
        ),
    )

    def fake_handler(request: httpx.Request) -> httpx.Response:
        auth = request.headers.get("Authorization", "")
        if auth == "Bearer token-empty":
            if request.url.path.endswith("/messages"):
                return httpx.Response(200, json={"messages": []})
        if auth == "Bearer token-user-a":
            if request.url.path.endswith("/messages"):
                return httpx.Response(200, json={"messages": [{"id": "msg-a-1"}]})
            if request.url.path.endswith("/messages/msg-a-1"):
                return httpx.Response(200, json={"id": "msg-a-1", "raw": raw_phish})
            if request.url.path.endswith("/messages/msg-b-only"):
                return httpx.Response(404, json={"error": {"message": "Not found"}})
        if auth == "Bearer token-user-b":
            if request.url.path.endswith("/messages/msg-b-only"):
                return httpx.Response(200, json={"id": "msg-b-only", "raw": raw_phish})
        if auth == "Bearer token-expired":
            return httpx.Response(401, json={"error": {"message": "Invalid Credentials"}})
        return httpx.Response(500, json={"error": "unexpected"})

    transport = httpx.MockTransport(fake_handler)
    real_client = httpx.Client

    def _patched_client(*args, **kwargs):
        kwargs["transport"] = transport
        return real_client(*args, **kwargs)

    monkeypatch.setattr(google_login.httpx, "Client", _patched_client)

    client = TestClient(Full_backend.app)

    # Unauthenticated calls fail cleanly
    assert client.get("/fetch-gmail").status_code == 401
    assert client.post("/gmail/scan", json={"message_id": "msg-a-1"}).status_code == 401

    # Session without Gmail permission returns 403
    google_login.remember(
        google_login.sessions,
        "sess-no-gmail",
        {
            "user": {"id": "u0", "email": "user0@example.org"},
            "access_token": "token-user-a",
            "gmail_connected": False,
            "expires": 9e18,
            "messages": {},
            "scans": {},
        },
    )
    client.cookies.set(google_login.SESSION_COOKIE, "sess-no-gmail")
    assert client.get("/fetch-gmail").status_code == 403
    assert client.post("/gmail/scan", json={"message_id": "msg-a-1"}).status_code == 403

    # Empty inbox
    google_login.remember(
        google_login.sessions,
        "sess-empty",
        {
            "user": {"id": "u-empty", "email": "empty@example.org"},
            "access_token": "token-empty",
            "gmail_connected": True,
            "expires": 9e18,
            "messages": {},
            "scans": {},
        },
    )
    client.cookies.set(google_login.SESSION_COOKIE, "sess-empty")
    empty_inbox = client.get("/fetch-gmail")
    assert empty_inbox.status_code == 200
    assert empty_inbox.json() == {"emails": []}

    # Real user session -> fetch inbox -> scan message -> check history -> session scoping -> logout
    google_login.remember(
        google_login.sessions,
        "sess-a",
        {
            "user": {"id": "ua", "email": "usera@example.org"},
            "access_token": "token-user-a",
            "gmail_connected": True,
            "expires": 9e18,
            "messages": {},
            "scans": {},
        },
    )
    google_login.remember(
        google_login.sessions,
        "sess-b",
        {
            "user": {"id": "ub", "email": "userb@example.org"},
            "access_token": "token-user-b",
            "gmail_connected": True,
            "expires": 9e18,
            "messages": {
                "msg-b-only": google_login.parse_gmail_raw_message("msg-b-only", raw_phish)
            },
            "scans": {},
        },
    )

    client.cookies.set(google_login.SESSION_COOKIE, "sess-a")
    inbox_resp = client.get("/fetch-gmail")
    assert inbox_resp.status_code == 200
    emails = inbox_resp.json()["emails"]
    assert len(emails) == 1
    assert emails[0]["id"] == "msg-a-1"
    assert "<p>" not in emails[0]["body"]
    assert "access_token" not in json.dumps(inbox_resp.json())

    # User A cannot scan User B's message
    cross_scan = client.post("/gmail/scan", json={"message_id": "msg-b-only"})
    assert cross_scan.status_code == 404

    # User A scans their own message with the trained model
    scan_resp = client.post("/gmail/scan", json={"message_id": "msg-a-1"})
    assert scan_resp.status_code == 200
    scan_data = scan_resp.json()
    assert scan_data["id"] == "msg-a-1"
    assert scan_data["verdict"] in ("phishing", "ham")
    assert scan_data["extracted_url"] == "https://workspace-review.example/verify"
    assert scan_data["phishing_probability"] == pytest.approx(
        0.6 * scan_data["transformer_score"] + 0.4 * scan_data["metadata_score"]
    )

    # Scan history contains User A's scan
    history_resp = client.get("/gmail/scans")
    assert history_resp.status_code == 200
    assert len(history_resp.json()["scans"]) == 1

    # Model unavailable returns 503 for Gmail scan too
    monkeypatch.setenv("LGB_MODEL_PATH", "nonexistent_model.txt")
    unavailable_scan = client.post("/gmail/scan", json={"message_id": "msg-a-1"})
    assert unavailable_scan.status_code == 503
    assert unavailable_scan.json()["detail"] == "Live scanning is unavailable."
    monkeypatch.delenv("LGB_MODEL_PATH")

    # Logout clears session
    logout_resp = client.post("/auth/logout")
    assert logout_resp.status_code == 204
    assert client.get("/auth/session").json() == {"user": None, "gmail_connected": False}
    assert client.get("/fetch-gmail").status_code == 401
