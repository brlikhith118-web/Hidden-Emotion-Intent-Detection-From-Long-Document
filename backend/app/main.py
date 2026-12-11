from __future__ import annotations

import csv
import hashlib
import io
import json
import os
import re
import secrets
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Annotated, Any

from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from pydantic import BaseModel, EmailStr, Field
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from .ml_engine import engine

APP_DIR = Path(__file__).resolve().parent
DATA_PATH = APP_DIR / "data.json"
SECRET_KEY = os.getenv("SECRET_KEY", "change-this-development-secret")
ALGORITHM = "HS256"
ACCESS_TOKEN_MINUTES = int(os.getenv("ACCESS_TOKEN_MINUTES", "480"))
MAX_UPLOAD_BYTES = 10 * 1024 * 1024
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
bearer = HTTPBearer(auto_error=False)

app = FastAPI(title="Hidden Emotion & Intent Detection API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:3000").split(","),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class LoginRequest(BaseModel):
    identity: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=8, max_length=128)


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    username: str = Field(min_length=3, max_length=40, pattern=r"^[a-zA-Z0-9_.-]+$")
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    role: str = Field(default="user", pattern=r"^(user|analyst|admin)$")


class TextAnalysisRequest(BaseModel):
    text: str = Field(min_length=4, max_length=1_000_000)
    title: str | None = Field(default=None, max_length=200)


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def load_store() -> dict[str, Any]:
    mongo_url = os.getenv("MONGODB_URL")
    if mongo_url:
        try:
            from pymongo import MongoClient
            client = MongoClient(mongo_url, serverSelectionTimeoutMS=1500)
            document = client[os.getenv("DATABASE_NAME", "hidden_emotion_db")].state.find_one({"_id": "application"})
            client.close()
            if document:
                return {"users": document.get("users", []), "analyses": document.get("analyses", [])}
        except Exception:
            pass
    if not DATA_PATH.exists():
        return {"users": [], "analyses": []}
    return json.loads(DATA_PATH.read_text(encoding="utf-8"))


def save_store(store: dict[str, Any]) -> None:
    mongo_url = os.getenv("MONGODB_URL")
    if mongo_url:
        try:
            from pymongo import MongoClient
            client = MongoClient(mongo_url, serverSelectionTimeoutMS=1500)
            client[os.getenv("DATABASE_NAME", "hidden_emotion_db")].state.replace_one(
                {"_id": "application"}, {"_id": "application", **store}, upsert=True
            )
            client.close()
            return
        except Exception:
            pass
    DATA_PATH.write_text(json.dumps(store, indent=2), encoding="utf-8")


def create_token(user_id: str) -> str:
    expiry = utcnow() + timedelta(minutes=ACCESS_TOKEN_MINUTES)
    return jwt.encode({"sub": user_id, "exp": expiry}, SECRET_KEY, algorithm=ALGORITHM)


def current_user(credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]) -> dict[str, Any]:
    if credentials is None:
        raise HTTPException(status_code=401, detail="Authentication required")
    try:
        user_id = jwt.decode(credentials.credentials, SECRET_KEY, algorithms=[ALGORITHM]).get("sub")
    except JWTError as error:
        raise HTTPException(status_code=401, detail="Invalid authentication token") from error
    user = next((item for item in load_store()["users"] if item["id"] == user_id), None)
    if user is None:
        raise HTTPException(status_code=401, detail="User not found")
    return user


def public_user(user: dict[str, Any]) -> dict[str, Any]:
    return {key: user[key] for key in ("id", "name", "username", "email", "role", "createdAt")}


def sentences(text: str) -> list[str]:
    return [part.strip() for part in re.split(r"(?<=[.!?])\s+", text) if len(part.strip()) > 3]


def chunks(text: str, size: int = 250, overlap: int = 50) -> list[str]:
    words = text.split()
    if not words:
        return []
    step = max(1, size - overlap)
    return [" ".join(words[index:index + size]) for index in range(0, len(words), step)]


def keyword_score(text: str, terms: dict[str, int]) -> int:
    return sum(weight * len(re.findall(rf"\b{re.escape(term)}\b", text, flags=re.I)) for term, weight in terms.items())


EMOTIONS = {
    "Joy": {"happy": 3, "joy": 3, "delighted": 3, "grateful": 2, "proud": 2, "success": 2},
    "Anger": {"angry": 3, "outrage": 3, "unacceptable": 3, "frustrated": 2, "betrayal": 3, "complaint": 1},
    "Sadness": {"sad": 3, "grief": 3, "loss": 2, "disappointed": 2, "pain": 2},
    "Fear / Anxiety": {"anxious": 3, "worried": 2, "fear": 3, "urgent": 2, "risk": 1, "uncertain": 2},
    "Neutral": {},
}
DOMAINS = {
    "Education": ["scholarship", "tuition", "student", "university", "college", "curriculum"],
    "Medical & Health": ["patient", "doctor", "symptom", "medical", "treatment", "diagnosis"],
    "Customer Support": ["outage", "refund", "support", "service", "account", "billing"],
    "HR & Workplace": ["employee", "manager", "salary", "workplace", "harassment", "performance"],
    "Legal & Contract": ["contract", "breach", "notice", "arbitration", "legal", "clause"],
    "Banking & Finance": ["bank", "transaction", "fraud", "account", "charge", "payment"],
    "Housing & Real Estate": ["tenant", "landlord", "rent", "lease", "apartment", "repair"],
    "Travel & Transportation": ["flight", "airline", "baggage", "airport", "travel", "delay"],
    "Community Development": ["community", "volunteer", "library", "park", "cleanup", "donation"],
}


def extract_keywords(text: str) -> list[str]:
    words = re.findall(r"[a-zA-Z]{4,}", text.lower())
    stopwords = {"this", "that", "with", "from", "have", "were", "their", "they", "into", "about", "would", "there", "which", "will"}
    counts: dict[str, int] = {}
    for word in words:
        if word not in stopwords:
            counts[word] = counts.get(word, 0) + 1
    return [word for word, _ in sorted(counts.items(), key=lambda entry: (-entry[1], entry[0]))[:20]]


def analyze_text(text: str, title: str | None, user_id: str) -> dict[str, Any]:
    clean_text = re.sub(r"\s+", " ", text).strip()
    if len(clean_text.split()) < 4:
        raise HTTPException(status_code=422, detail="Enter at least four words for analysis")
    domain_scores = {name: sum(clean_text.lower().count(token) for token in tokens) for name, tokens in DOMAINS.items()}
    domain = max(domain_scores, key=domain_scores.get) if max(domain_scores.values()) else "General Communication"
    emotion_scores = {name: keyword_score(clean_text, terms) for name, terms in EMOTIONS.items()}
    emotion = max(emotion_scores, key=emotion_scores.get) if max(emotion_scores.values()) else "Neutral"
    ordered_emotions = [name for name, _ in sorted(emotion_scores.items(), key=lambda entry: entry[1], reverse=True)]
    intent = {
        "Education": "Requesting educational support or information",
        "Medical & Health": "Seeking medical assistance or clarification",
        "Customer Support": "Reporting a service issue and requesting resolution",
        "HR & Workplace": "Requesting workplace review or action",
        "Legal & Contract": "Raising a contractual or legal concern",
        "Banking & Finance": "Requesting financial investigation or correction",
        "Housing & Real Estate": "Requesting property or tenancy support",
        "Travel & Transportation": "Requesting travel-related resolution",
        "Community Development": "Describing or requesting community action",
    }.get(domain, "Communicating a request or concern")
    text_sentences = sentences(clean_text)
    phases = ["Beginning", "Middle", "Peak", "Ending"]
    timeline = []
    for index, phase in enumerate(phases):
        excerpt = text_sentences[min(index * max(1, len(text_sentences) // 4), max(0, len(text_sentences) - 1))] if text_sentences else clean_text
        timeline.append({"phase": phase, "label": phase, "dominantEmotion": emotion, "intensity": min(100, 45 + emotion_scores[emotion] * 10), "excerpt": excerpt})
    document_id = f"doc_{secrets.token_hex(8)}"
    summary_source = " ".join(text_sentences[:3]) or clean_text
    result = {
        "id": document_id,
        "document_id": document_id,
        "title": title or clean_text[:60] + ("..." if len(clean_text) > 60 else ""),
        "domain": domain,
        "detected_domain": domain,
        "wordCount": len(clean_text.split()),
        "originalText": clean_text,
        "detectedEmotion": emotion,
        "dominant_emotion": emotion,
        "secondary_emotions": ordered_emotions[1:3],
        "emotionConfidence": min(95, 55 + emotion_scores[emotion] * 8),
        "hiddenEmotion": "Underlying concern" if emotion in {"Neutral", "Joy"} else emotion,
        "hidden_emotion": "Underlying concern" if emotion in {"Neutral", "Joy"} else emotion,
        "overallTone": "Supportive" if emotion == "Joy" else "Concerned" if emotion == "Fear / Anxiety" else "Direct",
        "sentimentSplit": {"positive": 25 if emotion == "Joy" else 10, "neutral": 55, "negative": 20 if emotion == "Joy" else 35},
        "detectedIntent": intent,
        "global_intent": intent,
        "intentConfidence": min(95, 60 + domain_scores.get(domain, 0) * 8),
        "shortSummary": summary_source[:600],
        "keySupportingSentences": text_sentences[:3],
        "trajectory": timeline,
        "emotion_trajectory": timeline,
        "keywords": extract_keywords(clean_text),
        "chunks": len(chunks(clean_text)),
        "analysisMethod": "Transformer models when installed; deterministic NLP fallback otherwise",
        "analyzedAt": utcnow().isoformat(),
        "userId": user_id,
    }
    # "auto" loads the trained/pretrained transformer stack when available.
    # "rules" keeps development usable without downloaded model files.
    if os.getenv("NLP_MODE", "auto").lower() != "rules":
        try:
            model_result = engine.analyze(clean_text)
            result.update({
                "detectedEmotion": model_result.emotion,
                "dominant_emotion": model_result.emotion,
                "emotionConfidence": model_result.emotion_confidence,
                "hiddenEmotion": model_result.hidden_emotion,
                "hidden_emotion": model_result.hidden_emotion,
                "hiddenEmotionReasoning": model_result.hidden_reasoning,
                "detectedIntent": model_result.intent,
                "global_intent": model_result.intent,
                "intentConfidence": model_result.intent_confidence,
                "trajectory": model_result.timeline,
                "emotion_trajectory": model_result.timeline,
                "chunks": model_result.chunks,
                "analysisMethod": "DistilRoBERTa emotion classification and MiniLM semantic intent matching",
            })
        except Exception as error:
            result["analysisMethod"] = f"Deterministic fallback used because model loading failed: {type(error).__name__}"
    store = load_store()
    store["analyses"].append(result)
    save_store(store)
    return result


async def parse_upload(file: UploadFile) -> str:
    content = await file.read()
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Maximum upload size is 10 MB")
    suffix = Path(file.filename or "").suffix.lower()
    if suffix in {".txt", ".md"}:
        return content.decode("utf-8", errors="replace")
    if suffix == ".pdf":
        from pypdf import PdfReader
        return "\n".join(page.extract_text() or "" for page in PdfReader(io.BytesIO(content)).pages)
    if suffix in {".docx", ".doc"}:
        from docx import Document
        return "\n".join(paragraph.text for paragraph in Document(io.BytesIO(content)).paragraphs)
    raise HTTPException(status_code=415, detail="Upload a PDF, DOCX, TXT, or Markdown file")


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "storage": "mongodb" if os.getenv("MONGODB_URL") else "local-json"}


@app.post("/api/auth/register", status_code=201)
def register(credentials: RegisterRequest) -> dict[str, Any]:
    store = load_store()
    normalized_username = credentials.username.lower()
    if any(user["email"].lower() == credentials.email.lower() for user in store["users"]):
        raise HTTPException(status_code=409, detail="An account with this email already exists")
    if any(user.get("username", "").lower() == normalized_username for user in store["users"]):
        raise HTTPException(status_code=409, detail="This username is already in use")
    user = {"id": f"usr_{secrets.token_hex(8)}", "name": credentials.name.strip(), "username": normalized_username, "email": credentials.email.lower(), "role": credentials.role, "passwordHash": pwd_context.hash(credentials.password), "createdAt": utcnow().isoformat()}
    store["users"].append(user)
    save_store(store)
    return {"access_token": create_token(user["id"]), "token_type": "bearer", "user": public_user(user)}


@app.post("/api/auth/login")
def login(credentials: LoginRequest) -> dict[str, Any]:
    identity = credentials.identity.strip().lower()
    user = next((item for item in load_store()["users"] if item["email"].lower() == identity or item.get("username", "").lower() == identity), None)
    if user is None or not pwd_context.verify(credentials.password, user["passwordHash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    return {"access_token": create_token(user["id"]), "token_type": "bearer", "user": public_user(user)}


@app.post("/api/analyses/text")
def analyze_manual(request: TextAnalysisRequest, user: Annotated[dict[str, Any], Depends(current_user)]) -> dict[str, Any]:
    return analyze_text(request.text, request.title, user["id"])


@app.post("/api/analyses/upload")
async def analyze_upload(file: Annotated[UploadFile, File(...)], user: Annotated[dict[str, Any], Depends(current_user)], title: Annotated[str | None, Form()] = None) -> dict[str, Any]:
    return analyze_text(await parse_upload(file), title or Path(file.filename or "Document").stem, user["id"])


@app.get("/api/analyses")
def history(user: Annotated[dict[str, Any], Depends(current_user)]) -> list[dict[str, Any]]:
    return [item for item in reversed(load_store()["analyses"]) if item["userId"] == user["id"]]


@app.get("/api/analyses/{analysis_id}/export/{format}")
def export_analysis(analysis_id: str, format: str, user: Annotated[dict[str, Any], Depends(current_user)]):
    analysis = next((item for item in load_store()["analyses"] if item["id"] == analysis_id and item["userId"] == user["id"]), None)
    if analysis is None:
        raise HTTPException(status_code=404, detail="Analysis not found")
    if format == "json":
        return StreamingResponse(io.BytesIO(json.dumps(analysis, indent=2).encode()), media_type="application/json", headers={"Content-Disposition": f"attachment; filename={analysis_id}.json"})
    if format == "csv":
        buffer = io.StringIO(); writer = csv.writer(buffer); writer.writerow(["title", "domain", "emotion", "intent", "summary"]); writer.writerow([analysis["title"], analysis["domain"], analysis["detectedEmotion"], analysis["detectedIntent"], analysis["shortSummary"]])
        return StreamingResponse(iter([buffer.getvalue()]), media_type="text/csv", headers={"Content-Disposition": f"attachment; filename={analysis_id}.csv"})
    if format == "pdf":
        buffer = io.BytesIO(); pdf = canvas.Canvas(buffer, pagesize=A4); pdf.setTitle("Emotion and Intent Analysis Report"); y = 800
        for line in ["Emotion and Intent Analysis Report", f"Title: {analysis['title']}", f"Domain: {analysis['domain']}", f"Emotion: {analysis['detectedEmotion']}", f"Intent: {analysis['detectedIntent']}", "Summary:"] + [analysis["shortSummary"][index:index + 90] for index in range(0, len(analysis["shortSummary"]), 90)]:
            pdf.drawString(45, y, line); y -= 18
            if y < 45: pdf.showPage(); y = 800
        pdf.save(); buffer.seek(0)
        return StreamingResponse(buffer, media_type="application/pdf", headers={"Content-Disposition": f"attachment; filename={analysis_id}.pdf"})
    raise HTTPException(status_code=404, detail="Supported formats are pdf, csv, and json")
