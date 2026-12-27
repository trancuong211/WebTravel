"""Nạp mô hình thật cho dịch vụ AI.

Các phụ thuộc nặng (scikit-learn, torch, transformers, sentence-transformers)
chỉ cần khi chạy AI thật; chế độ AI_MOCK=1 không import các thư viện này.
"""

from __future__ import annotations

import json
import os
import threading
from pathlib import Path
from typing import Any

from .phobert_text import PHOBERT_MAX_LENGTH, segment_texts


class ModelUnavailable(RuntimeError):
    """Không tìm thấy mô hình hoặc thiếu thư viện suy luận."""


BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_ARTIFACT_DIR = BASE_DIR / "artifacts"
EMBEDDING_DIM = 768

_lock = threading.Lock()
_cache: dict[str, Any] = {}


def artifact_dir() -> Path:
    return Path(os.getenv("AI_ARTIFACT_DIR", str(DEFAULT_ARTIFACT_DIR)))


def _joblib():
    try:
        import joblib
    except ImportError as exc:  # pragma: no cover - phụ thuộc môi trường
        raise ModelUnavailable("Chưa cài joblib/scikit-learn cho mô hình thật") from exc
    return joblib


def _load_bundle(name: str, env_var: str) -> dict[str, Any]:
    with _lock:
        if name in _cache:
            return _cache[name]
        configured = os.getenv(env_var)
        if not configured:
            raise ModelUnavailable(f"Chưa cấu hình {env_var} cho mô hình thật")
        path = Path(configured)
        if not path.exists():
            raise ModelUnavailable(f"Không tìm thấy mô hình {path}")
        bundle = _joblib().load(path)
        if not isinstance(bundle, dict) or "vectorizer" not in bundle or "classifier" not in bundle:
            raise ModelUnavailable(f"Tệp mô hình {path} không đúng định dạng")
        _cache[name] = bundle
        return bundle


def _transformer_dir(env_var: str, fallback_name: str) -> Path | None:
    configured = os.getenv(env_var)
    path = Path(configured) if configured else artifact_dir() / fallback_name
    # Chỉ dùng thư mục PhoBERT khi được cấu hình rõ ràng hoặc đã có sẵn trong artifacts.
    if configured and path.exists() and (path / "config.json").exists():
        return path
    return None


def _load_transformer(path: Path):
    try:
        import torch
        from transformers import AutoModelForSequenceClassification, AutoTokenizer
    except ImportError as exc:  # pragma: no cover
        raise ModelUnavailable("Chưa cài torch/transformers cho mô hình PhoBERT") from exc
    try:
        tokenizer = AutoTokenizer.from_pretrained(str(path))
        model = AutoModelForSequenceClassification.from_pretrained(str(path))
    except Exception as exc:
        raise ModelUnavailable(f"Không tải được mô hình PhoBERT tại {path}: {exc}") from exc
    model.eval()
    return tokenizer, model, torch


def _segment_for_phobert(text: str) -> str:
    try:
        return segment_texts([text])[0]
    except Exception as exc:
        raise ModelUnavailable(f"Không tách từ được cho PhoBERT: {exc}") from exc


def _model_labels(config) -> list[str]:
    raw = getattr(config, "id2label", {}) or {}
    num_labels = getattr(config, "num_labels", None) or len(raw)
    labels: list[str] = []
    for index in range(int(num_labels)):
        value = raw.get(index, raw.get(str(index), str(index)))
        labels.append(str(value))
    return labels


def _load_tag_thresholds(model_dir: Path, labels: list[str]) -> dict[str, float]:
    fallback = float(os.getenv("AI_TAG_THRESHOLD", "0.5"))
    thresholds = {label: fallback for label in labels}
    thresholds_path = model_dir / "thresholds.json"
    if not thresholds_path.exists():
        return thresholds
    try:
        payload = json.loads(thresholds_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return thresholds
    if not isinstance(payload, dict):
        return thresholds
    values = payload.get("thresholds")
    names = payload.get("labels")
    if isinstance(values, list) and isinstance(names, list) and len(values) == len(names):
        pairs = list(zip(names, values))
    elif isinstance(values, dict):
        pairs = list(values.items())
    else:
        return thresholds
    for name, value in pairs:
        try:
            thresholds[str(name)] = float(value)
        except (TypeError, ValueError):
            continue
    return thresholds


def _numpy():
    try:
        import numpy as np
    except ImportError as exc:  # pragma: no cover - phụ thuộc môi trường
        raise ModelUnavailable("Chưa cài numpy cho mô hình thật") from exc
    return np


def _softmax(values):
    np = _numpy()
    values = values - np.max(values)
    exp = np.exp(values)
    return exp / exp.sum()


def _phobert_runtime_device(torch):
    cuda = getattr(torch, "cuda", None)
    if cuda is not None and cuda.is_available():
        return torch.device("cuda")
    return None


def _move_model_for_phobert(model, torch):
    device = _phobert_runtime_device(torch)
    if device is not None:
        model.to(device)
    return device


def _move_encoded_for_phobert(encoded, device):
    if device is None:
        return encoded
    return {key: value.to(device) for key, value in encoded.items()}


def predict_tags(text: str) -> list[dict[str, Any]]:
    np = _numpy()
    transformer = _transformer_dir("AI_TAG_MODEL_DIR", "phobert_tags")
    if transformer:
        tokenizer, model, torch = _load_transformer(transformer)
        device = _move_model_for_phobert(model, torch)
        labels = _model_labels(model.config)
        segmented = _segment_for_phobert(text)
        encoded = tokenizer(
            [segmented], truncation=True, max_length=PHOBERT_MAX_LENGTH, return_tensors="pt",
        )
        encoded = _move_encoded_for_phobert(encoded, device)
        with torch.no_grad():
            logits = model(**encoded).logits[0]
        scores = torch.sigmoid(logits).tolist()
        thresholds = _load_tag_thresholds(transformer, labels)
        result = [
            {"slug": label, "score": float(score)}
            for label, score in zip(labels, scores)
            if float(score) >= thresholds.get(label, 0.5)
        ]
        result.sort(key=lambda item: item["score"], reverse=True)
        return result

    bundle = _load_bundle("tags", "AI_TAG_MODEL")
    vectorizer = bundle["vectorizer"]
    classifier = bundle["classifier"]
    labels = list(bundle["labels"])
    thresholds = list(bundle.get("thresholds") or [0.5] * len(labels))
    matrix = vectorizer.transform([text])
    if hasattr(classifier, "predict_proba"):
        scores = classifier.predict_proba(matrix)[0]
    else:  # pragma: no cover - SVM không xác suất
        scores = 1 / (1 + np.exp(-np.asarray(classifier.decision_function(matrix))[0]))
    result = [
        {"slug": label, "score": float(score)}
        for label, score, threshold in zip(labels, scores, thresholds)
        if float(score) >= float(threshold)
    ]
    result.sort(key=lambda item: item["score"], reverse=True)
    return result


def predict_sentiment(text: str) -> dict[str, Any]:
    np = _numpy()
    transformer = _transformer_dir("AI_SENTIMENT_MODEL_DIR", "phobert_sentiment")
    if transformer:
        tokenizer, model, torch = _load_transformer(transformer)
        device = _move_model_for_phobert(model, torch)
        segmented = _segment_for_phobert(text)
        encoded = tokenizer(
            [segmented], truncation=True, max_length=PHOBERT_MAX_LENGTH, return_tensors="pt",
        )
        encoded = _move_encoded_for_phobert(encoded, device)
        with torch.no_grad():
            logits = model(**encoded).logits[0]
        probabilities = torch.softmax(logits, dim=-1).tolist()
        index = int(np.argmax(probabilities))
        labels = _model_labels(model.config)
        label = labels[index] if index < len(labels) else model.config.id2label[index]
        return {"label": label, "score": float(probabilities[index])}

    bundle = _load_bundle("sentiment", "AI_SENTIMENT_MODEL")
    vectorizer = bundle["vectorizer"]
    classifier = bundle["classifier"]
    labels = list(bundle["labels"])
    matrix = vectorizer.transform([text])
    if hasattr(classifier, "predict_proba"):
        scores = classifier.predict_proba(matrix)[0]
    else:  # pragma: no cover
        scores = _softmax(np.asarray(classifier.decision_function(matrix)[0], dtype=float))
    index = int(np.argmax(scores))
    return {"label": labels[index], "score": float(scores[index])}


def embed(text: str, kind: str) -> list[float]:
    np = _numpy()
    with _lock:
        model = _cache.get("embedding")
        if model is None:
            model_name = os.getenv("AI_EMBEDDING_MODEL", "intfloat/multilingual-e5-base")
            try:
                from sentence_transformers import SentenceTransformer
            except ImportError as exc:  # pragma: no cover
                raise ModelUnavailable("Chưa cài sentence-transformers cho embedding") from exc
            try:
                model = SentenceTransformer(model_name)
            except Exception as exc:  # pragma: no cover - lỗi tải mô hình
                raise ModelUnavailable(f"Không tải được mô hình embedding {model_name}") from exc
            _cache["embedding"] = model

    prefix = "query: " if kind == "query" else "passage: "
    vector = model.encode([prefix + text], normalize_embeddings=True)[0]
    values = np.asarray(vector, dtype=float).tolist()
    if len(values) != EMBEDDING_DIM:
        raise ModelUnavailable(
            f"Mô hình embedding trả {len(values)} chiều, cần {EMBEDDING_DIM}"
        )
    return values


def model_status() -> dict[str, bool]:
    """Trạng thái có thể dùng cho health/debug, không làm hỏng /health."""
    status = {"tags": False, "sentiment": False, "embedding": False}
    for key, env_var, folder in (
        ("tags", "AI_TAG_MODEL", "phobert_tags"),
        ("sentiment", "AI_SENTIMENT_MODEL", "phobert_sentiment"),
    ):
        try:
            if _transformer_dir(f"{env_var}_DIR", folder):
                status[key] = True
            else:
                _load_bundle(key, env_var)
                status[key] = True
        except Exception:
            status[key] = False
    try:
        import sentence_transformers  # noqa: F401
        status["embedding"] = True
    except Exception:
        status["embedding"] = False
    return status


def clear_cache() -> None:
    with _lock:
        _cache.clear()
