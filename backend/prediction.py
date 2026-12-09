import html
import os
import re
import urllib.parse
from pathlib import Path
from threading import Lock

os.environ["ACCELERATE_DISABLE_TORCH_COMPILE"] = "1"

import tldextract
from bs4 import BeautifulSoup

# --------------------
#  MODEL CONFIG
# --------------------
PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_TRANSFORMER_DIR = PROJECT_ROOT / "model" / "saved_models" / "phish_transformer"
DEFAULT_LGB_MODEL_PATH = PROJECT_ROOT / "model" / "saved_models" / "url_sender_model.txt"

MAX_LENGTH = 256
FUSION_TRANSFORMER_WEIGHT = 0.6
FUSION_METADATA_WEIGHT = 0.4
PHISHING_THRESHOLD = 0.5
SUSPICIOUS_URL_KEYWORDS = ("login", "secure", "verify", "update")

_MODEL_LOCK = Lock()
_MODEL_CACHE = None
_OFFLINE_TLD_EXTRACT = tldextract.TLDExtract(suffix_list_urls=())


def resolve_model_paths():
    raw_transformer = os.getenv("TRANSFORMER_DIR")
    raw_lgb = os.getenv("LGB_MODEL_PATH")

    def _resolve(raw_value, default_path):
        if not raw_value:
            return default_path
        candidate = Path(raw_value)
        if candidate.is_absolute():
            return candidate
        cwd_candidate = Path.cwd() / candidate
        if cwd_candidate.exists():
            return cwd_candidate
        return PROJECT_ROOT / candidate

    return _resolve(raw_transformer, DEFAULT_TRANSFORMER_DIR), _resolve(raw_lgb, DEFAULT_LGB_MODEL_PATH)


def model_artifacts_available():
    transformer_dir, lgb_path = resolve_model_paths()
    return transformer_dir.is_dir() and lgb_path.is_file()


def get_models():
    global _MODEL_CACHE
    transformer_dir, lgb_path = resolve_model_paths()
    cache_key = (str(transformer_dir), str(lgb_path))

    with _MODEL_LOCK:
        if _MODEL_CACHE is not None and _MODEL_CACHE[0] == cache_key:
            return _MODEL_CACHE[1]

        if not transformer_dir.is_dir() or not lgb_path.is_file():
            raise FileNotFoundError(
                f"Model artifacts missing: transformer={transformer_dir}, lgb={lgb_path}"
            )

        import lightgbm as lgb
        import torch
        from transformers import AutoModelForSequenceClassification, AutoTokenizer

        device = "cuda" if torch.cuda.is_available() else "cpu"
        tokenizer = AutoTokenizer.from_pretrained(str(transformer_dir), local_files_only=True)
        transformer = AutoModelForSequenceClassification.from_pretrained(
            str(transformer_dir), local_files_only=True
        ).to(device)
        transformer.eval()
        lgb_model = lgb.Booster(model_file=str(lgb_path))
        softmax = torch.nn.Softmax(dim=-1)

        bundle = (tokenizer, transformer, lgb_model, softmax, torch, device)
        _MODEL_CACHE = (cache_key, bundle)
        return bundle


# --------------------
#  PREPROCESSING
# --------------------
def clean_html(text):
    if not isinstance(text, str):
        return ""
    text = html.unescape(text)
    soup = BeautifulSoup(text, "lxml")
    for tag in soup(["script", "style"]):
        tag.decompose()
    text = soup.get_text(" ")
    text = re.sub(r"\s+", " ", text).strip()
    return text


def clean_text(text):
    if not isinstance(text, str):
        return ""
    emoji_pattern = re.compile(
        r"[\U0001F600-\U0001F64F"
        r"\U0001F300-\U0001F5FF"
        r"\U0001F680-\U0001F6FF]+",
        flags=re.UNICODE,
    )
    text = emoji_pattern.sub("", text)
    text = re.sub(r"http\S+|www\.\S+", " ", text)
    text = re.sub(r"[^A-Za-z0-9\s.,!?@-]", " ", text)
    text = re.sub(r"\s+", " ", text).strip().lower()
    return text


def normalize_url(url):
    if not isinstance(url, str):
        return ""
    candidate = url.strip()
    if not candidate:
        return ""
    if candidate.lower().startswith("www."):
        candidate = "http://" + candidate
    try:
        parsed = urllib.parse.urlparse(candidate)
        parsed = parsed._replace(query="")
        return urllib.parse.urlunparse(parsed).lower()
    except Exception:
        return ""


def extract_urls_from_text(text, html_text=""):
    """Extract http(s)/www URLs locally without fetching or opening any remote resource."""
    found = []
    seen = set()

    def _add(raw_url):
        if not isinstance(raw_url, str):
            return
        cleaned = raw_url.strip().rstrip(".,);]>\"'")
        if not cleaned:
            return
        lower = cleaned.lower()
        if not (lower.startswith("http://") or lower.startswith("https://") or lower.startswith("www.")):
            return
        if cleaned not in seen:
            seen.add(cleaned)
            found.append(cleaned)

    if isinstance(html_text, str) and html_text:
        soup = BeautifulSoup(html.unescape(html_text), "lxml")
        for anchor in soup.find_all("a", href=True):
            _add(anchor.get("href"))

    url_pattern = re.compile(r"(?:https?://|www\.)[^\s<>\"'()]+", re.IGNORECASE)
    for source in (text, clean_html(html_text) if html_text else ""):
        if isinstance(source, str) and source:
            for match in url_pattern.findall(source):
                _add(match)

    return found


def select_primary_url(urls):
    if not urls:
        return ""
    for candidate in urls:
        normalized = normalize_url(candidate)
        if any(kw in normalized for kw in SUSPICIOUS_URL_KEYWORDS):
            return candidate
    return urls[0]


def preprocess_email(subject, body, sender, url):
    cleaned_html = clean_html(body)
    cleaned_body = clean_text(cleaned_html)
    cleaned_subject = clean_text(subject)
    cleaned_url = normalize_url(url)
    return f"{cleaned_subject} . {cleaned_body}", cleaned_url


# --------------------------
#  FEATURE EXTRACTION
# --------------------------
def extract_url_features(url_list):
    import pandas as pd

    rows = []
    for u in url_list:
        u = str(u)
        te = _OFFLINE_TLD_EXTRACT(u)
        rows.append(
            {
                "url_len": len(u),
                "num_dots": u.count("."),
                "has_ip": int(te.domain.replace(".", "").isdigit()),
                "sus_kw": int(any(k in u for k in SUSPICIOUS_URL_KEYWORDS)),
            }
        )
    return pd.DataFrame(rows)


def extract_sender_features(sender_list):
    import pandas as pd

    rows = []
    for s in sender_list:
        s = str(s)
        domain = s.split("@")[-1] if "@" in s else ""
        rows.append(
            {
                "sender_len": len(s),
                "has_digits": int(any(ch.isdigit() for ch in s)),
                "domain_len": len(domain),
                "at_count": s.count("@"),
            }
        )
    return pd.DataFrame(rows)


def build_verified_findings(sender, clean_url, url_row, sender_row):
    """Build factual findings backed strictly by extracted URL/sender checks."""
    findings = []
    if clean_url:
        if url_row["has_ip"]:
            findings.append(
                {
                    "title": "URL uses an IP address host",
                    "field": "body",
                    "evidence": clean_url,
                }
            )
        matched_keywords = [kw for kw in SUSPICIOUS_URL_KEYWORDS if kw in clean_url]
        if matched_keywords:
            findings.append(
                {
                    "title": f"URL contains account/action keyword ({', '.join(matched_keywords)})",
                    "field": "body",
                    "evidence": clean_url,
                }
            )
    if sender and sender_row["at_count"] > 1:
        findings.append(
            {
                "title": "Sender header contains multiple @ symbols",
                "field": "sender",
                "evidence": sender,
            }
        )
    return findings


# --------------------------
#  PREDICTION
# --------------------------
def predict_email(subject, body, sender, url=""):
    import pandas as pd

    tokenizer, transformer, lgb_model, softmax, torch, device = get_models()

    effective_url = url
    if not effective_url:
        extracted = extract_urls_from_text(body or "", body or "")
        effective_url = select_primary_url(extracted)

    text, clean_url = preprocess_email(subject or "", body or "", sender or "", effective_url)

    # Transformer prediction
    enc = tokenizer(
        text,
        padding="max_length",
        truncation=True,
        max_length=MAX_LENGTH,
        return_tensors="pt",
    ).to(device)

    with torch.no_grad():
        logits = transformer(**enc).logits
        probs = softmax(logits)[0].cpu().numpy()

    t_score = float(probs[1])

    # Metadata prediction (exact 8-feature order matching url_sender_model.txt)
    url_f = extract_url_features([clean_url])
    sender_f = extract_sender_features([sender or ""])
    meta = pd.concat([url_f, sender_f], axis=1)
    m_score = float(lgb_model.predict(meta.values)[0])

    final = FUSION_TRANSFORMER_WEIGHT * t_score + FUSION_METADATA_WEIGHT * m_score
    verdict = "phishing" if final >= PHISHING_THRESHOLD else "ham"
    findings = build_verified_findings(
        sender or "",
        clean_url,
        url_f.iloc[0].to_dict(),
        sender_f.iloc[0].to_dict(),
    )

    return {
        "phishing_probability": final,
        "transformer_score": t_score,
        "metadata_score": m_score,
        "verdict": verdict,
        "threshold": PHISHING_THRESHOLD,
        "extracted_url": clean_url,
        "findings": findings,
        "explanation": ("High phishing signals detected" if verdict == "phishing" else "Looks safe"),
    }
