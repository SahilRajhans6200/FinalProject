import base64
import hashlib
import html
import os
import re
import secrets
import time
from email import policy
from email.parser import BytesParser
from threading import Lock
from urllib.parse import urlencode

import httpx
from bs4 import BeautifulSoup, Comment, NavigableString
from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import BaseModel

from .prediction import extract_urls_from_text, predict_email, select_primary_url

router = APIRouter()
GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly"
SESSION_COOKIE = "neurosentinel_session"
FLOW_COOKIE = "neurosentinel_oauth"
pending_flows = {}
sessions = {}
store_lock = Lock()


def cookie_secure():
    return os.getenv("COOKIE_SECURE", "true").lower() == "true"


def frontend_origin():
    return os.getenv("FRONTEND_ORIGIN", "http://localhost:5173").rstrip("/")


def google_config():
    config = {
        "client_id": os.getenv("GOOGLE_CLIENT_ID"),
        "client_secret": os.getenv("GOOGLE_CLIENT_SECRET"),
        "redirect_uri": os.getenv("GOOGLE_REDIRECT_URI"),
    }
    if not all(config.values()):
        return None
    return config


def remember(store, key, entry):
    now = time.monotonic()
    with store_lock:
        for expired_key in [k for k, value in store.items() if value["expires"] <= now]:
            del store[expired_key]
        store[key] = entry


def forget(store, key):
    with store_lock:
        return store.pop(key, None)


def set_cookie(response, name, value, max_age):
    response.set_cookie(
        name, value, max_age=max_age, httponly=True, secure=cookie_secure(), samesite="lax"
    )


def current_session(request):
    key = request.cookies.get(SESSION_COOKIE)
    if not key:
        return None
    with store_lock:
        session = sessions.get(key)
        if session and session["expires"] <= time.monotonic():
            del sessions[key]
            return None
        return session


def require_allowed_origin(request: Request):
    origin = request.headers.get("origin")
    if origin and origin not in (frontend_origin(), str(request.base_url).rstrip("/")):
        raise HTTPException(403, "Origin not allowed.")


def html_to_plain_text(raw_html: str) -> str:
    if not isinstance(raw_html, str) or not raw_html.strip():
        return ""
    unescaped = html.unescape(raw_html)
    soup = BeautifulSoup(unescaped, "lxml")
    for tag in soup(["script", "style", "head", "noscript"]):
        tag.decompose()
    text = soup.get_text("\n")
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in text.splitlines()]
    collapsed = "\n".join(lines)
    return re.sub(r"\n{3,}", "\n\n", collapsed).strip()


def email_body_parts(raw_html: str) -> list[dict[str, str]]:
    """Extract text and formatting without sending email HTML to the browser."""
    if not raw_html.strip():
        return []

    soup = BeautifulSoup(raw_html, "lxml")
    for tag in soup(["script", "style", "head", "noscript", "template"]):
        tag.decompose()

    parts = []
    heading_tags = {"h1", "h2", "h3", "h4", "h5", "h6"}
    block_tags = {"address", "article", "blockquote", "div", "li", "p", "section", "tr"} | heading_tags

    def trim_trailing_space():
        if parts and parts[-1]["text"] == " ":
            parts.pop()

    def line_break():
        trim_trailing_space()
        if parts and parts[-1]["text"] != "\n":
            parts.append({"kind": "text", "text": "\n"})

    for node in (soup.body or soup).descendants:
        if isinstance(node, Comment):
            continue
        if not isinstance(node, NavigableString):
            if node.name in block_tags or node.name == "br":
                line_break()
            continue

        raw_text = str(node)
        visible_text = re.sub(r"[\u00ad\u034f\u200b-\u200d\u2060\ufeff]", "", raw_text)
        if not visible_text.strip():
            if visible_text and parts and parts[-1]["text"] not in {" ", "\n"}:
                parts.append({"kind": "text", "text": " "})
            continue

        text = re.sub(r"\s+", " ", raw_text)
        parents = list(node.parents)
        link = next((parent for parent in parents if parent.name == "a" and parent.get("href")), None)
        if link is not None:
            parts.append({"kind": "link", "text": text, "href": link["href"].strip()})
        elif any(parent.name in heading_tags for parent in parents):
            text = text.strip()
            if text:
                if parts and parts[-1]["kind"] == "heading":
                    parts[-1]["text"] += " " + text
                else:
                    parts.append({"kind": "heading", "text": text})
        else:
            kind = "emphasis" if any(parent.name in {"b", "strong"} for parent in parents) else "text"
            parts.append({"kind": kind, "text": text})

    trim_trailing_space()
    if parts and parts[-1]["text"] == "\n":
        parts.pop()
    return parts


def parse_gmail_raw_message(message_id: str, encoded_raw: str, snippet: str = ""):
    raw = base64.urlsafe_b64decode(encoded_raw + "=" * (-len(encoded_raw) % 4))
    message = BytesParser(policy=policy.default).parsebytes(raw)
    plain_part = message.get_body(preferencelist=("plain",))
    html_part = message.get_body(preferencelist=("html",))

    plain_text = plain_part.get_content(errors="replace") if plain_part else ""
    html_text = html_part.get_content(errors="replace") if html_part else ""
    if not isinstance(plain_text, str):
        plain_text = ""
    if not isinstance(html_text, str):
        html_text = ""

    display_body = plain_text.strip() or html_to_plain_text(html_text) or (snippet or "")
    model_body = plain_text if plain_text.strip() else (html_text or snippet or "")
    extracted_urls = extract_urls_from_text(plain_text or display_body, html_text)

    return {
        "id": message_id,
        "subject": str(message.get("Subject", "")),
        "sender": str(message.get("From", "")),
        "date": str(message.get("Date", "")),
        "body": display_body,
        "display_html": html_text,
        "model_body": model_body,
        "extracted_urls": extracted_urls,
    }


def _gmail_get(client, path, request, **params):
    try:
        result = client.get(path, params=params)
        result.raise_for_status()
        return result.json()
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code == 401:
            forget(sessions, request.cookies.get(SESSION_COOKIE))
            raise HTTPException(401, "Your Google session expired. Sign in again.") from None
        if exc.response.status_code == 403:
            raise HTTPException(403, "Google denied access to Gmail.") from None
        if exc.response.status_code == 404:
            raise HTTPException(404, "Gmail message is no longer available.") from None
        raise HTTPException(502, "Gmail could not load your inbox.") from None
    except (httpx.RequestError, ValueError):
        raise HTTPException(502, "Gmail could not load your inbox.") from None


@router.get("/auth/google/start")
def google_start(request: Request, prompt: str = ""):
    config = google_config()
    if config is None:
        return RedirectResponse(frontend_origin() + "/login?error=google_not_configured", 303)
    flow_key, state, verifier = (secrets.token_urlsafe(32) for _ in range(3))
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
    forget(pending_flows, request.cookies.get(FLOW_COOKIE))
    remember(
        pending_flows,
        flow_key,
        {
            "state": state,
            "verifier": verifier,
            "expires": time.monotonic() + 600,
        },
    )
    oauth_prompt = "consent select_account" if prompt == "consent" else "select_account"
    params = {
        "client_id": config["client_id"],
        "redirect_uri": config["redirect_uri"],
        "response_type": "code",
        "scope": f"openid email profile {GMAIL_SCOPE}",
        "state": state,
        "code_challenge": challenge.decode().rstrip("="),
        "code_challenge_method": "S256",
        "prompt": oauth_prompt,
    }
    response = RedirectResponse(
        "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode(params),
        status_code=303,
    )
    set_cookie(response, FLOW_COOKIE, flow_key, 600)
    return response


@router.get("/auth/google/callback")
def google_callback(request: Request, code: str = "", state: str = "", error: str = ""):
    config = google_config()
    flow = forget(pending_flows, request.cookies.get(FLOW_COOKIE))
    failure = "google_not_configured" if config is None else "google_sign_in"
    response = RedirectResponse(frontend_origin() + "/login?error=" + failure, 303)
    response.delete_cookie(FLOW_COOKIE, secure=cookie_secure(), httponly=True, samesite="lax")
    if (
        config is None
        or error
        or not code
        or not flow
        or flow["expires"] <= time.monotonic()
        or not secrets.compare_digest(state.encode(), flow["state"].encode())
    ):
        return response

    try:
        with httpx.Client(timeout=10) as client:
            token_response = client.post(
                "https://oauth2.googleapis.com/token",
                data={
                    **config,
                    "code": code,
                    "grant_type": "authorization_code",
                    "code_verifier": flow["verifier"],
                },
            )
            token_response.raise_for_status()
            token = token_response.json()
            access_token = token["access_token"]
            profile_response = client.get(
                "https://openidconnect.googleapis.com/v1/userinfo",
                headers={"Authorization": f"Bearer {access_token}"},
            )
            profile_response.raise_for_status()
            profile = profile_response.json()
            user = {"id": profile["sub"], "email": profile["email"]}
            picture = profile.get("picture")
            if isinstance(picture, str) and picture.startswith("https://"):
                user["picture"] = picture
            lifetime = min(int(token["expires_in"]), 3600)
            gmail_connected = GMAIL_SCOPE in token.get("scope", "").split()
    except (httpx.HTTPError, KeyError, ValueError, TypeError):
        return response

    if lifetime <= 0 or not profile.get("email_verified"):
        return response

    forget(sessions, request.cookies.get(SESSION_COOKIE))
    session_key = secrets.token_urlsafe(32)
    remember(
        sessions,
        session_key,
        {
            "user": user,
            "access_token": access_token,
            "gmail_connected": gmail_connected,
            "expires": time.monotonic() + lifetime,
            "messages": {},
            "scans": {},
        },
    )
    response.headers["location"] = frontend_origin() + "/dashboard"
    set_cookie(response, SESSION_COOKIE, session_key, lifetime)
    return response


@router.get("/auth/session")
def get_session(request: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    session = current_session(request)
    if not session:
        return {"user": None, "gmail_connected": False}
    return {"user": session["user"], "gmail_connected": session["gmail_connected"]}


@router.post("/auth/logout", status_code=204)
def logout(request: Request):
    require_allowed_origin(request)
    forget(sessions, request.cookies.get(SESSION_COOKIE))
    response = Response(status_code=204)
    response.delete_cookie(SESSION_COOKIE, secure=cookie_secure(), httponly=True, samesite="lax")
    return response


@router.get("/fetch-gmail")
def fetch_gmail(request: Request, response: Response):
    session = current_session(request)
    if not session:
        raise HTTPException(401, "Sign in with Google to load your inbox.")
    if not session["gmail_connected"]:
        raise HTTPException(403, "Grant read-only Gmail access to load your inbox.")

    emails = []
    parsed_by_id = {}
    with httpx.Client(
        base_url="https://gmail.googleapis.com/gmail/v1/users/me/",
        headers={"Authorization": f"Bearer {session['access_token']}"},
        timeout=10,
    ) as client:
        inbox = _gmail_get(client, "messages", request, labelIds="INBOX", maxResults=20)
        for item in inbox.get("messages", []):
            try:
                raw_message = _gmail_get(client, "messages/" + item["id"], request, format="raw")
            except HTTPException as exc:
                if exc.status_code == 404:
                    continue
                raise
            parsed = parse_gmail_raw_message(
                item["id"], raw_message["raw"], raw_message.get("snippet", "")
            )
            parsed_by_id[item["id"]] = parsed
            emails.append(
                {
                    "id": parsed["id"],
                    "subject": parsed["subject"],
                    "sender": parsed["sender"],
                    "date": parsed["date"],
                    "body": parsed["body"],
                    "body_parts": email_body_parts(parsed["display_html"]),
                }
            )

    with store_lock:
        session["messages"].update(parsed_by_id)

    response.headers["Cache-Control"] = "no-store"
    return {"emails": emails}


class GmailScanRequest(BaseModel):
    message_id: str


@router.get("/gmail/scans")
def list_gmail_scans(request: Request, response: Response):
    session = current_session(request)
    if not session:
        raise HTTPException(401, "Sign in with Google to view scan history.")
    if not session["gmail_connected"]:
        raise HTTPException(403, "Grant read-only Gmail access to view scan history.")

    with store_lock:
        scans = list(reversed(list(session.get("scans", {}).values())))

    response.headers["Cache-Control"] = "no-store"
    return {"scans": scans}


@router.post("/gmail/scan")
def scan_gmail_message(req: GmailScanRequest, request: Request, response: Response):
    require_allowed_origin(request)
    session = current_session(request)
    if not session:
        raise HTTPException(401, "Your Google session expired. Sign in again.")
    if not session["gmail_connected"]:
        raise HTTPException(403, "Grant read-only Gmail access to scan messages.")

    message_id = req.message_id.strip()
    if not message_id:
        raise HTTPException(400, "Message ID is required.")

    with store_lock:
        message = session.get("messages", {}).get(message_id)

    if message is None:
        with httpx.Client(
            base_url="https://gmail.googleapis.com/gmail/v1/users/me/",
            headers={"Authorization": f"Bearer {session['access_token']}"},
            timeout=10,
        ) as client:
            raw_message = _gmail_get(client, "messages/" + message_id, request, format="raw")
        message = parse_gmail_raw_message(
            message_id, raw_message["raw"], raw_message.get("snippet", "")
        )
        with store_lock:
            session["messages"][message_id] = message

    primary_url = select_primary_url(message.get("extracted_urls", []))
    try:
        prediction = predict_email(
            message["subject"],
            message["model_body"],
            message["sender"],
            primary_url,
        )
    except (FileNotFoundError, ImportError, OSError, ValueError, RuntimeError):
        raise HTTPException(503, "Live scanning is unavailable.") from None

    scan_record = {
        "id": message_id,
        "verdict": prediction["verdict"],
        "phishing_probability": prediction["phishing_probability"],
        "transformer_score": prediction["transformer_score"],
        "metadata_score": prediction["metadata_score"],
        "threshold": prediction["threshold"],
        "extracted_url": prediction["extracted_url"],
        "findings": prediction["findings"],
    }

    with store_lock:
        scans = session.setdefault("scans", {})
        scans.pop(message_id, None)
        scans[message_id] = scan_record

    response.headers["Cache-Control"] = "no-store"
    return scan_record
