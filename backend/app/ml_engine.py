"""Model-backed long-document emotion and semantic-intent analysis.

Models load lazily on the first request. If the host cannot download or load them,
the API caller can use the existing deterministic fallback instead.
"""
from __future__ import annotations

import os
import re
from dataclasses import dataclass
from typing import Any


INTENT_PROTOTYPES = {
    "Requesting educational support or information": "A student requests scholarship, tuition assistance, admission, or educational support.",
    "Seeking medical assistance or clarification": "A patient describes symptoms and seeks diagnosis, treatment, or specialist medical care.",
    "Reporting a service issue and requesting resolution": "A customer reports a product or service failure and requests support, refund, or remediation.",
    "Requesting workplace review or action": "An employee reports a workplace issue and requests a fair review or action from human resources.",
    "Raising a contractual or legal concern": "A party reports breach of contract, legal notice, non-performance, or arbitration concern.",
    "Requesting financial investigation or correction": "A customer reports a banking transaction, fraud, charge, or payment discrepancy.",
    "Requesting property or tenancy support": "A tenant reports a housing, lease, landlord, maintenance, or repair concern.",
    "Requesting travel-related resolution": "A traveler reports a flight, airline, baggage, delay, cancellation, or refund concern.",
    "Describing or requesting community action": "A person describes community volunteers, donations, a local project, cleanup, library, or park.",
    "Communicating a request or concern": "The author communicates a general request, concern, or update.",
}


def split_into_chunks(text: str, chunk_words: int = 250, overlap_words: int = 50) -> list[str]:
    """Split by sentence where possible, retaining overlap between word windows."""
    words = text.split()
    if len(words) <= chunk_words:
        return [text]
    step = chunk_words - overlap_words
    return [" ".join(words[start:start + chunk_words]) for start in range(0, len(words), step) if words[start:start + chunk_words]]


@dataclass
class TransformerAnalysis:
    emotion: str
    emotion_confidence: float
    hidden_emotion: str
    hidden_reasoning: str
    intent: str
    intent_confidence: float
    timeline: list[dict[str, Any]]
    chunks: int


class LongDocumentModelEngine:
    def __init__(self) -> None:
        self._emotion_pipeline = None
        self._embedder = None
        self._intent_vectors = None

    def _load(self) -> None:
        if self._emotion_pipeline is not None:
            return
        from sentence_transformers import SentenceTransformer
        from transformers import pipeline

        device = 0 if os.getenv("USE_CUDA", "false").lower() == "true" else -1
        self._emotion_pipeline = pipeline(
            "text-classification",
            model=os.getenv("EMOTION_MODEL", "j-hartmann/emotion-english-distilroberta-base"),
            top_k=None,
            truncation=True,
            max_length=512,
            device=device,
        )
        self._embedder = SentenceTransformer(os.getenv("EMBEDDING_MODEL", "all-MiniLM-L6-v2"))
        self._intent_vectors = self._embedder.encode(list(INTENT_PROTOTYPES.values()), normalize_embeddings=True)

    def analyze(self, text: str) -> TransformerAnalysis:
        self._load()
        chunks = split_into_chunks(text)
        outputs = self._emotion_pipeline(chunks)
        emotion_totals: dict[str, float] = {}
        chunk_top: list[tuple[str, float]] = []
        for output in outputs:
            scores = {item["label"].replace("_", " ").title(): float(item["score"]) for item in output}
            for label, score in scores.items():
                emotion_totals[label] = emotion_totals.get(label, 0.0) + score
            label, score = max(scores.items(), key=lambda item: item[1])
            chunk_top.append((label, score))
        average = {label: score / len(chunks) for label, score in emotion_totals.items()}
        emotion, confidence = max(average.items(), key=lambda item: item[1])

        document_vector = self._embedder.encode([text[:12000]], normalize_embeddings=True)[0]
        similarities = self._intent_vectors @ document_vector
        intent_index = int(similarities.argmax())
        intent = list(INTENT_PROTOTYPES)[intent_index]
        intent_confidence = max(0.0, min(100.0, float(similarities[intent_index]) * 100.0))

        phases = ["Beginning", "Middle", "Peak", "Ending"]
        timeline = []
        for index, phase in enumerate(phases):
            chunk_index = min(len(chunks) - 1, round(index * (len(chunks) - 1) / 3))
            label, score = chunk_top[chunk_index]
            timeline.append({"phase": phase, "label": phase, "dominantEmotion": label, "intensity": round(score * 100, 1), "sentimentScore": round(score * 2 - 1, 3), "excerpt": chunks[chunk_index][:360]})

        ending_emotion = timeline[-1]["dominantEmotion"]
        if ending_emotion != emotion and timeline[-1]["intensity"] >= 45:
            hidden_emotion = ending_emotion
            reasoning = "The ending section has a different high-confidence emotion from the document-level average, suggesting an indirect or emerging concern."
        else:
            hidden_emotion = emotion
            reasoning = "The model found no strong divergence between the document-level emotion and its later sections."
        return TransformerAnalysis(emotion, round(confidence * 100, 1), hidden_emotion, reasoning, intent, round(intent_confidence, 1), timeline, len(chunks))


engine = LongDocumentModelEngine()
