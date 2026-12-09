import logging
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

PROJECT_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(PROJECT_ROOT / ".env", override=False)

from .google_login import frontend_origin, router  # noqa: E402
from .prediction import model_artifacts_available, predict_email  # noqa: E402

app = FastAPI(title="NeuroSentinel Backend")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[frontend_origin()],
    allow_credentials=True,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)
app.include_router(router)


class EmailRequest(BaseModel):
    subject: str
    body: str
    sender: str
    url: str = ""


@app.get("/health")
def health():
    return {"status": "running", "model_available": model_artifacts_available()}


@app.post("/predict")
def predict(req: EmailRequest):
    if not model_artifacts_available():
        raise HTTPException(503, "Live scanning is unavailable.")
    try:
        return predict_email(req.subject, req.body, req.sender, req.url)
    except (FileNotFoundError, ImportError, OSError, ValueError, RuntimeError):
        logging.getLogger(__name__).exception("Prediction model failed")
        raise HTTPException(503, "Live scanning is unavailable.") from None
