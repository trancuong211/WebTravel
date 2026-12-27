#!/usr/bin/env python3
"""Huấn luyện và đánh giá mô hình cảm xúc + đa nhãn thẻ trên cùng tập test.

Một lệnh:
    python ai/scripts/train_eval.py

- Chạy lại prepare_data.py để bảo đảm chia tập 70/15/15 (seed 42) không đổi test.
  Dữ liệu tổng hợp được phép dùng cho train/validation/test và báo cáo kỹ thuật khi
  có `--allow-synthetic`; luôn ghi rõ origin/ngày tạo, không trình bày như dữ liệu
  người dùng thật hay kết quả chính thức trên người dùng thật.
- Mặc định chỉ ghi split ra thư mục tạm; cần `--freeze` để ghi split chính thức.
  Khi đã có split chính thức (đã freeze), script đọc đúng split đó và không ghi đè.
- Mô hình cơ sở: TF-IDF + Logistic Regression và TF-IDF + Linear SVM.
- PhoBERT: tự thử nếu môi trường có transformers + torch; repo vinai/phobert-base
  đang gated nên cần đăng nhập Hugging Face đã được cấp quyền. Nếu không tải
  được, báo cáo ghi rõ lý do và KHÔNG bịa số liệu.
- 3 seed (42, 43, 44), báo cáo trung bình ± độ lệch chuẩn.
- Dừng ngay nếu AI_MOCK=1.
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import os
import random
import re
import shutil
import subprocess
import sys
import tempfile
import time
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np

import provenance

AI_DIR = Path(__file__).resolve().parent.parent
if str(AI_DIR) not in sys.path:
    sys.path.insert(0, str(AI_DIR))
from app import phobert_text  # noqa: E402

DATA_DIR = AI_DIR / "data"
SPLITS_DIR = DATA_DIR / "splits"
REPORTS_DIR = AI_DIR / "reports"
ARTIFACTS_DIR = AI_DIR / "artifacts"
SEEDS = [42, 43, 44]
SENTIMENT_LABELS = ["negative", "neutral", "positive"]
PHOBERT_NAME = os.getenv("PHOBERT_MODEL", "vinai/phobert-base")
PHOBERT_MAX_LENGTH = phobert_text.PHOBERT_MAX_LENGTH
# Giữ batch nhỏ cho GPU 6GB; không tự giảm khi hết bộ nhớ.
PHOBERT_BATCH_SIZE = 8


def setup_stdout() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def check_not_mock() -> None:
    if os.getenv("AI_MOCK") == "1":
        print("DỪNG: AI_MOCK=1. Không huấn luyện/đánh giá và không báo cáo số liệu từ mock.")
        raise SystemExit(2)


def build_artifact_metadata(
    summary: dict[str, Any],
    *,
    algorithm: str,
    seed: int,
    data_info: dict[str, Any],
) -> dict[str, Any]:
    origin = str(summary.get("origin", ""))
    metadata: dict[str, Any] = {
        "trained_at": summary.get("generated_at"),
        "generated_at": summary.get("generated_at"),
        "origin": origin,
        "origin_counts": dict(summary.get("origin_counts", {})),
        "train_rows": {"places": data_info["places_train"], "reviews": data_info["reviews_train"]},
        "test_rows": {"places": data_info["places_test"], "reviews": data_info["reviews_test"]},
        "dataset_note": data_info.get("dataset_note", summary.get("dataset_note", "")),
        "seed": seed,
        "algorithm": algorithm,
    }
    warning = summary.get("warning") or provenance.warning_text(origin)
    if warning:
        metadata["warning"] = warning
    return metadata


def dataset_note_for(origin: str) -> str:
    if origin in ("synthetic", "mixed"):
        return (
            f"{provenance.dataset_label(origin)} "
            "(seed-demo:*, synthetic-demo); chỉ dùng cho train, validation/test và "
            "báo cáo kỹ thuật, không phải dữ liệu người dùng thật và không được "
            "trình bày như kết quả chính thức trên người dùng thật."
        )
    return f"{provenance.dataset_label(origin)}; kết quả chỉ tính trên dữ liệu nhóm tự thu."


def build_model_comparison_markdown(summary: dict[str, Any]) -> str:
    generated_at = str(summary.get("generated_at", ""))
    origin = str(summary.get("origin", ""))
    if origin in ("synthetic", "mixed"):
        scope_line = (
            f"Sinh lúc {generated_at}. Dữ liệu: **demo tổng hợp** "
            f"(origin={origin}), không phải dữ liệu thực tế."
        )
    else:
        scope_line = (
            f"Sinh lúc {generated_at}. Dữ liệu: **{provenance.dataset_label(origin)}**; "
            f"Ngày tạo: {generated_at}."
        )
    lines = [
        "# Bảng so sánh mô hình phân loại",
        "",
        scope_line,
        "",
        provenance.format_provenance_line(origin, generated_at),
        "",
        *provenance.markdown_provenance_block(origin, generated_at),
        "",
        report_model_tables(summary),
        "",
        "Ghi chú: số liệu đầy đủ theo từng seed nằm trong `ai/reports/metrics.json`; phân tích lỗi trong `ai/reports/error_analysis.md`.",
        "",
    ]
    return "\n".join(lines)


def set_seed(seed: int) -> None:
    random.seed(seed)
    np.random.seed(seed)


def phobert_device(torch) -> Any:
    return torch.device("cuda" if torch.cuda.is_available() else "cpu")


def seed_phobert(torch, seed: int) -> None:
    set_seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed(seed)
        torch.cuda.manual_seed_all(seed)


def move_batch_to_device(batch: dict[str, Any], device: Any) -> dict[str, Any]:
    return {key: value.to(device) for key, value in batch.items()}


def strip_diacritics(text: str) -> str:
    text = text.replace("đ", "d").replace("Đ", "D")
    normalized = unicodedata.normalize("NFD", text)
    return "".join(char for char in normalized if unicodedata.category(char) != "Mn")


def normalize_text(text: str) -> str:
    return " ".join(unicodedata.normalize("NFC", text or "").lower().split())


def read_csv(path: Path) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def official_split_ready(splits_dir: Path | None = None) -> bool:
    """Chỉ coi là split chính thức khi đã --freeze và val/test cùng toàn team hoặc toàn synthetic."""
    base = splits_dir if splits_dir is not None else SPLITS_DIR
    ids_path = base / "split_ids.json"
    meta_path = base / "split_ids.meta.json"
    if not ids_path.exists() or not meta_path.exists():
        return False
    try:
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        split_ids = json.loads(ids_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return False
    if not isinstance(meta, dict) or meta.get("frozen") is not True:
        return False
    if not isinstance(split_ids, dict):
        return False
    for split in ("train", "val", "test"):
        if not isinstance(split_ids.get(split), list):
            return False
        if not (base / f"places_{split}.csv").exists():
            return False
        if not (base / f"reviews_{split}.csv").exists():
            return False
    try:
        track_origin: str | None = None
        for split in ("val", "test"):
            place_rows = read_csv(base / f"places_{split}.csv")
            review_rows = read_csv(base / f"reviews_{split}.csv")
            if not place_rows:
                return False
            place_origins = {row.get("origin") for row in place_rows}
            if len(place_origins) != 1:
                return False
            split_origin = next(iter(place_origins))
            if split_origin not in ("team", "synthetic"):
                return False
            if any(row.get("origin") != split_origin for row in review_rows):
                return False
            if track_origin is None:
                track_origin = split_origin
            elif track_origin != split_origin:
                return False
    except (OSError, csv.Error):
        return False
    return True


def warn_source_rows_outside_frozen_split(
    splits_dir: Path, data_dir: Path | None = None
) -> None:
    """Cảnh báo khi dữ liệu nguồn có dòng chưa nằm trong split đã freeze."""
    source_dir = data_dir if data_dir is not None else DATA_DIR
    split_ids: dict[str, set[str]] = {"places": set(), "reviews": set()}
    for split in ("train", "val", "test"):
        for kind in ("places", "reviews"):
            path = splits_dir / f"{kind}_{split}.csv"
            if path.exists():
                split_ids[kind].update(
                    row.get("id", "") for row in read_csv(path)
                )
    missing_places = sum(
        1 for row in read_csv(source_dir / "places.csv")
        if row.get("id", "") not in split_ids["places"]
    )
    missing_reviews = sum(
        1 for row in read_csv(source_dir / "reviews.csv")
        if row.get("id", "") not in split_ids["reviews"]
    )
    total = missing_places + missing_reviews
    if total > 0:
        print(
            f"CẢNH BÁO: dữ liệu nguồn có {total} dòng chưa nằm trong split đã freeze "
            f"({missing_places} địa điểm, {missing_reviews} đánh giá). "
            "Chạy lại prepare_data.py --freeze (hoặc train_eval.py --freeze) "
            "nếu muốn cập nhật split."
        )


def load_splits(splits_dir: Path | None = None) -> dict[str, Any]:
    base = splits_dir if splits_dir is not None else SPLITS_DIR
    ids_path = base / "split_ids.json"
    if not ids_path.exists():
        raise SystemExit(f"DỪNG: chưa có split tại {ids_path}")
    split_ids = json.loads(ids_path.read_text(encoding="utf-8"))
    # Đọc trực tiếp các file CSV của từng tập để giữ cả review public không có
    # place_id (chỉ có trong train) và không làm rò rỉ địa điểm giữa các tập.
    data: dict[str, Any] = {"ids": split_ids}
    for split in ("train", "val", "test"):
        data[f"places_{split}"] = read_csv(base / f"places_{split}.csv")
        data[f"reviews_{split}"] = read_csv(base / f"reviews_{split}.csv")
    return data


def split_tags(value: str) -> list[str]:
    return [item.strip() for item in (value or "").split(";") if item.strip()]


def place_text(row: dict[str, str]) -> str:
    return f"{row['name']}. {row['description']}"


def make_vectorizer():
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.pipeline import FeatureUnion

    return FeatureUnion([
        ("word", TfidfVectorizer(
            ngram_range=(1, 2), sublinear_tf=True, min_df=1, lowercase=True,
            token_pattern=r"(?u)\b\w+\b",
        )),
        ("char", TfidfVectorizer(
            analyzer="char_wb", ngram_range=(2, 4), sublinear_tf=True,
            min_df=1, lowercase=True,
        )),
    ])


def sigmoid(values: np.ndarray) -> np.ndarray:
    clipped = np.clip(values, -40, 40)
    return 1.0 / (1.0 + np.exp(-clipped))


def decision_scores(classifier, matrix) -> np.ndarray:
    if hasattr(classifier, "decision_function"):
        scores = np.asarray(classifier.decision_function(matrix), dtype=float)
        if scores.ndim == 1:
            scores = scores.reshape(-1, 1)
        return scores
    proba = np.asarray(classifier.predict_proba(matrix), dtype=float)
    if proba.ndim == 1:
        proba = proba.reshape(-1, 1)
    return proba


def tune_thresholds(true_matrix: np.ndarray, score_matrix: np.ndarray) -> tuple[list[float], dict[str, Any]]:
    from sklearn.metrics import f1_score

    n_labels = true_matrix.shape[1]
    thresholds: list[float] = []
    details: dict[str, Any] = {}
    candidates = [round(0.05 + 0.05 * index, 2) for index in range(19)]
    for index in range(n_labels):
        y_true = true_matrix[:, index]
        if y_true.sum() == 0:
            thresholds.append(0.5)
            details[str(index)] = {"threshold": 0.5, "val_f1": None, "note": "không có mẫu dương trong val"}
            continue
        best_threshold = 0.5
        best_f1 = -1.0
        best_distance = 1.0
        for threshold in candidates:
            y_pred = (score_matrix[:, index] >= threshold).astype(int)
            f1 = f1_score(y_true, y_pred, zero_division=0)
            distance = abs(threshold - 0.5)
            if f1 > best_f1 + 1e-9 or (abs(f1 - best_f1) <= 1e-9 and distance < best_distance):
                best_f1 = f1
                best_threshold = threshold
                best_distance = distance
        thresholds.append(best_threshold)
        details[str(index)] = {"threshold": best_threshold, "val_f1": float(best_f1)}
    return thresholds, details


def sentiment_metrics(y_true: list[str], y_pred: list[str]) -> dict[str, Any]:
    from sklearn.metrics import confusion_matrix, precision_recall_fscore_support

    precision, recall, f1, support = precision_recall_fscore_support(
        y_true, y_pred, labels=SENTIMENT_LABELS, zero_division=0,
    )
    matrix = confusion_matrix(y_true, y_pred, labels=SENTIMENT_LABELS)
    macro_f1 = float(np.mean(f1))
    total_support = int(sum(support))
    weighted_f1 = float(sum(f * s for f, s in zip(f1, support)) / total_support) if total_support else 0.0
    accuracy = float(sum(1 for a, b in zip(y_true, y_pred) if a == b) / len(y_true)) if y_true else 0.0
    return {
        "macro_f1": macro_f1,
        "weighted_f1": weighted_f1,
        "accuracy": accuracy,
        "per_class": {
            label: {
                "precision": float(precision[i]),
                "recall": float(recall[i]),
                "f1": float(f1[i]),
                "support": int(support[i]),
            }
            for i, label in enumerate(SENTIMENT_LABELS)
        },
        "confusion_matrix": matrix.tolist(),
        "confusion_labels": SENTIMENT_LABELS,
    }


def tag_metrics(true_matrix: np.ndarray, pred_matrix: np.ndarray, labels: list[str]) -> dict[str, Any]:
    from sklearn.metrics import f1_score, precision_recall_fscore_support

    precision, recall, f1, support = precision_recall_fscore_support(
        true_matrix, pred_matrix, average=None, zero_division=0, labels=list(range(len(labels))),
    )
    micro_precision, micro_recall, micro_f1, _ = precision_recall_fscore_support(
        true_matrix, pred_matrix, average="micro", zero_division=0, labels=list(range(len(labels))),
    )
    macro_f1 = float(np.mean(f1)) if len(f1) else 0.0
    exact_match = float(np.mean(np.all(true_matrix == pred_matrix, axis=1))) if len(true_matrix) else 0.0
    return {
        "macro_f1": macro_f1,
        "micro_f1": float(micro_f1),
        "micro_precision": float(micro_precision),
        "micro_recall": float(micro_recall),
        "exact_match": exact_match,
        "per_tag": {
            label: {
                "precision": float(precision[i]),
                "recall": float(recall[i]),
                "f1": float(f1[i]),
                "support": int(support[i]),
            }
            for i, label in enumerate(labels)
        },
    }


def aggregate_seeds(seed_results: list[dict[str, Any]], paths: list[tuple[str, ...]]) -> dict[str, Any]:
    aggregate: dict[str, Any] = {}
    for path in paths:
        values: list[float] = []
        for result in seed_results:
            current: Any = result
            for key in path:
                current = current[key]
            values.append(float(current))
        key = ".".join(path)
        mean = float(np.mean(values))
        std = float(np.std(values, ddof=0))
        aggregate[key] = {"mean": mean, "std": std, "values": values}
    return aggregate


def measure_inference_ms(predict_fn, rows: list[Any], repeats: int = 5) -> float:
    predict_fn(rows)  # warmup
    timings: list[float] = []
    for _ in range(repeats):
        started = time.perf_counter()
        predict_fn(rows)
        timings.append((time.perf_counter() - started) * 1000.0 / max(1, len(rows)))
    return float(np.median(timings))


# ---------------------------------------------------------------------------
# Mô hình cơ sở


def train_baseline_sentiment(data: dict[str, Any], seed: int) -> dict[str, Any]:
    from sklearn.linear_model import LogisticRegression
    from sklearn.svm import LinearSVC

    set_seed(seed)
    train_texts = [row["text"] for row in data["reviews_train"]]
    train_labels = [row["label"] for row in data["reviews_train"]]
    test_texts = [row["text"] for row in data["reviews_test"]]
    test_labels = [row["label"] for row in data["reviews_test"]]

    vectorizer = make_vectorizer()
    train_matrix = vectorizer.fit_transform(train_texts)
    test_matrix = vectorizer.transform(test_texts)

    lr = LogisticRegression(max_iter=3000, class_weight="balanced", random_state=seed)
    lr.fit(train_matrix, train_labels)
    lr_scores = lr.predict_proba(test_matrix)
    lr_pred = [lr.classes_[int(index)] for index in np.argmax(lr_scores, axis=1)]

    svm = LinearSVC(class_weight="balanced", random_state=seed)
    svm.fit(train_matrix, train_labels)
    svm_scores = svm.decision_function(test_matrix)
    svm_pred = [str(svm.classes_[int(index)]) for index in np.argmax(np.asarray(svm_scores), axis=1)]

    def predict_lr(texts: list[str]) -> list[str]:
        matrix = vectorizer.transform(texts)
        return [lr.classes_[int(index)] for index in np.argmax(lr.predict_proba(matrix), axis=1)]

    def predict_svm(texts: list[str]) -> list[str]:
        matrix = vectorizer.transform(texts)
        scores = np.asarray(svm.decision_function(matrix))
        return [str(svm.classes_[int(index)]) for index in np.argmax(scores, axis=1)]

    return {
        "lr": {
            "metrics": sentiment_metrics(test_labels, lr_pred),
            "latency_ms_per_sample": measure_inference_ms(predict_lr, test_texts),
            "predictions": lr_pred,
            "model": {"vectorizer": vectorizer, "classifier": lr, "labels": [str(x) for x in lr.classes_]},
        },
        "svm": {
            "metrics": sentiment_metrics(test_labels, svm_pred),
            "latency_ms_per_sample": measure_inference_ms(predict_svm, test_texts),
            "predictions": svm_pred,
            "model": {"vectorizer": vectorizer, "classifier": svm, "labels": [str(x) for x in svm.classes_]},
        },
    }


def multi_hot(rows: list[dict[str, str]], labels: list[str]) -> np.ndarray:
    index = {label: i for i, label in enumerate(labels)}
    matrix = np.zeros((len(rows), len(labels)), dtype=int)
    for row_index, row in enumerate(rows):
        for tag in split_tags(row["tags"]):
            if tag in index:
                matrix[row_index, index[tag]] = 1
    return matrix


def train_baseline_tags(data: dict[str, Any], seed: int) -> dict[str, Any]:
    from sklearn.linear_model import LogisticRegression
    from sklearn.multiclass import OneVsRestClassifier
    from sklearn.svm import LinearSVC

    set_seed(seed)
    labels = sorted({
        tag for row in data["places_train"] for tag in split_tags(row["tags"])
    })
    train_texts = [place_text(row) for row in data["places_train"]]
    val_texts = [place_text(row) for row in data["places_val"]]
    test_texts = [place_text(row) for row in data["places_test"]]
    train_matrix_y = multi_hot(data["places_train"], labels)
    val_matrix_y = multi_hot(data["places_val"], labels)
    test_matrix_y = multi_hot(data["places_test"], labels)

    vectorizer = make_vectorizer()
    train_matrix = vectorizer.fit_transform(train_texts)
    val_matrix = vectorizer.transform(val_texts)
    test_matrix = vectorizer.transform(test_texts)

    lr = OneVsRestClassifier(
        LogisticRegression(max_iter=3000, class_weight="balanced", random_state=seed),
    )
    lr.fit(train_matrix, train_matrix_y)
    val_scores_lr = sigmoid(decision_scores(lr, val_matrix))
    thresholds_lr, threshold_details_lr = tune_thresholds(val_matrix_y, val_scores_lr)
    test_scores_lr = sigmoid(decision_scores(lr, test_matrix))
    test_pred_lr = (test_scores_lr >= np.asarray(thresholds_lr)).astype(int)

    svm = OneVsRestClassifier(LinearSVC(class_weight="balanced", random_state=seed))
    svm.fit(train_matrix, train_matrix_y)
    val_scores_svm = sigmoid(decision_scores(svm, val_matrix))
    thresholds_svm, threshold_details_svm = tune_thresholds(val_matrix_y, val_scores_svm)
    test_scores_svm = sigmoid(decision_scores(svm, test_matrix))
    test_pred_svm = (test_scores_svm >= np.asarray(thresholds_svm)).astype(int)

    def predict_lr(texts: list[str]) -> np.ndarray:
        matrix = vectorizer.transform(texts)
        scores = sigmoid(decision_scores(lr, matrix))
        return (scores >= np.asarray(thresholds_lr)).astype(int)

    def predict_svm(texts: list[str]) -> np.ndarray:
        matrix = vectorizer.transform(texts)
        scores = sigmoid(decision_scores(svm, matrix))
        return (scores >= np.asarray(thresholds_svm)).astype(int)

    # F1 trên test nếu dùng ngưỡng mặc định 0.5, để so sánh với ngưỡng chỉnh trên val.
    default_pred_lr = (test_scores_lr >= 0.5).astype(int)
    default_pred_svm = (test_scores_svm >= 0.5).astype(int)

    return {
        "labels": labels,
        "lr": {
            "metrics": tag_metrics(test_matrix_y, test_pred_lr, labels),
            "latency_ms_per_sample": measure_inference_ms(predict_lr, test_texts),
            "thresholds": thresholds_lr,
            "threshold_details": threshold_details_lr,
            "default_05_macro_f1": tag_metrics(test_matrix_y, default_pred_lr, labels)["macro_f1"],
            "predictions": test_pred_lr,
            "model": {
                "vectorizer": vectorizer, "classifier": lr, "labels": labels,
                "thresholds": thresholds_lr,
            },
        },
        "svm": {
            "metrics": tag_metrics(test_matrix_y, test_pred_svm, labels),
            "latency_ms_per_sample": measure_inference_ms(predict_svm, test_texts),
            "thresholds": thresholds_svm,
            "threshold_details": threshold_details_svm,
            "default_05_macro_f1": tag_metrics(test_matrix_y, default_pred_svm, labels)["macro_f1"],
            "predictions": test_pred_svm,
            "model": {
                "vectorizer": vectorizer, "classifier": svm, "labels": labels,
                "thresholds": thresholds_svm,
            },
        },
        "test_true": test_matrix_y,
        "val_true": val_matrix_y,
    }


# ---------------------------------------------------------------------------
# PhoBERT (tùy chọn, cần quyền truy cập repo)


def phobert_available_reason() -> str | None:
    try:
        import torch  # noqa: F401
        import transformers  # noqa: F401
    except Exception as exc:  # pragma: no cover - phụ thuộc môi trường
        return f"Thiếu thư viện PhoBERT ({exc.__class__.__name__}: {exc})"
    try:
        phobert_text.ensure_available()
    except Exception as exc:
        return str(exc)
    return None


def phobert_segment(texts: list[str]) -> list[str]:
    return phobert_text.segment_texts(texts)


def load_phobert_sequence_model(num_labels: int) -> Any:
    """Tải PhoBERT, có fallback cho checkpoint .bin dạng pickle cũ của vinai/phobert-base."""
    from transformers import AutoModelForSequenceClassification

    try:
        return AutoModelForSequenceClassification.from_pretrained(
            PHOBERT_NAME, num_labels=num_labels
        )
    except Exception as exc:
        message = str(exc)
        legacy_checkpoint = (
            "weights_only=True" in message and "not in the zipfile format" in message
        )
        if not legacy_checkpoint:
            raise

    # transformers 5.x không truyền weights_only=False khi nạp checkpoint .bin cũ.
    # Đây là trọng số chính thức từ repo gated vinai/phobert-base nên nạp thủ công
    # bằng torch.load(weights_only=False), sau đó kiểm tra khóa bất thường.
    import torch
    from huggingface_hub import hf_hub_download
    from transformers import AutoConfig

    model_path = Path(PHOBERT_NAME)
    if model_path.is_dir():
        checkpoint_path = model_path / "pytorch_model.bin"
    else:
        checkpoint_path = Path(hf_hub_download(PHOBERT_NAME, "pytorch_model.bin"))
    state_dict = torch.load(checkpoint_path, map_location="cpu", weights_only=False)
    config = AutoConfig.from_pretrained(PHOBERT_NAME, num_labels=num_labels)
    model = AutoModelForSequenceClassification.from_config(config)
    incompatible = model.load_state_dict(state_dict, strict=False)

    allowed_missing = ("classifier.",)
    allowed_unexpected = ("lm_head.", "roberta.pooler.", "bert.pooler.")
    bad_missing = [
        key for key in incompatible.missing_keys
        if not key.startswith(allowed_missing)
    ]
    bad_unexpected = [
        key for key in incompatible.unexpected_keys
        if key != "roberta.embeddings.position_ids"
        and not key.startswith(allowed_unexpected)
    ]
    if bad_missing or bad_unexpected:
        raise RuntimeError(
            "Không khớp trọng số PhoBERT: "
            f"thiếu={bad_missing}, thừa={bad_unexpected}"
        )
    return model


def phobert_train_sentiment(data: dict[str, Any], seed: int) -> dict[str, Any]:
    import torch
    from torch.utils.data import DataLoader, TensorDataset
    from transformers import AutoTokenizer

    device = phobert_device(torch)
    seed_phobert(torch, seed)
    tokenizer = AutoTokenizer.from_pretrained(PHOBERT_NAME)
    model = load_phobert_sequence_model(3)
    model.to(device)
    label_to_index = {label: index for index, label in enumerate(SENTIMENT_LABELS)}
    model.config.id2label = {index: label for index, label in enumerate(SENTIMENT_LABELS)}
    model.config.label2id = label_to_index

    train_rows = data["reviews_train"]
    test_rows = data["reviews_test"]
    train_texts = phobert_segment([row["text"] for row in train_rows])
    train_labels = [label_to_index[row["label"]] for row in train_rows]
    encoded = tokenizer(train_texts, padding=True, truncation=True, max_length=PHOBERT_MAX_LENGTH)
    dataset = TensorDataset(
        torch.tensor(encoded["input_ids"]),
        torch.tensor(encoded["attention_mask"]),
        torch.tensor(train_labels, dtype=torch.long),
    )
    generator = torch.Generator().manual_seed(seed)
    loader = DataLoader(dataset, batch_size=PHOBERT_BATCH_SIZE, shuffle=True, generator=generator)
    optimizer = torch.optim.AdamW(model.parameters(), lr=2e-5, weight_decay=0.01)
    model.train()
    for _ in range(3):
        for input_ids, attention_mask, labels in loader:
            # Không bắt OOM để tự đổi batch size/cấu hình.
            input_ids = input_ids.to(device)
            attention_mask = attention_mask.to(device)
            labels = labels.to(device)
            optimizer.zero_grad()
            outputs = model(input_ids=input_ids, attention_mask=attention_mask, labels=labels)
            outputs.loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
    model.eval()

    def predict(texts: list[str]) -> tuple[list[str], float]:
        segmented = phobert_segment(texts)
        encoded_test = tokenizer(
            segmented, padding=True, truncation=True, max_length=PHOBERT_MAX_LENGTH, return_tensors="pt",
        )
        encoded_test = move_batch_to_device(encoded_test, device)
        started = time.perf_counter()
        with torch.no_grad():
            logits = model(**encoded_test).logits
        elapsed = (time.perf_counter() - started) * 1000.0 / max(1, len(texts))
        indices = torch.argmax(logits, dim=-1).tolist()
        return [SENTIMENT_LABELS[int(i)] for i in indices], float(elapsed)

    test_texts = [row["text"] for row in test_rows]
    pred, latency = predict(test_texts)
    # đo lại trung bình 3 lần
    latencies = []
    for _ in range(3):
        pred, measured = predict(test_texts)
        latencies.append(measured)
    metrics = sentiment_metrics([row["label"] for row in test_rows], pred)
    return {
        "metrics": metrics,
        "latency_ms_per_sample": float(np.median(latencies)),
        "predictions": pred,
        "model": model,
        "tokenizer": tokenizer,
    }


def phobert_train_tags(data: dict[str, Any], seed: int) -> dict[str, Any]:
    import torch
    from torch.utils.data import DataLoader, TensorDataset
    from transformers import AutoTokenizer

    device = phobert_device(torch)
    seed_phobert(torch, seed)
    labels = sorted({
        tag for row in data["places_train"] for tag in split_tags(row["tags"])
    })
    num_labels = len(labels)
    tokenizer = AutoTokenizer.from_pretrained(PHOBERT_NAME)
    model = load_phobert_sequence_model(num_labels)
    model.to(device)
    model.config.id2label = {index: label for index, label in enumerate(labels)}
    model.config.label2id = {label: index for index, label in enumerate(labels)}

    def encode_rows(rows: list[dict[str, str]]):
        texts = phobert_segment([place_text(row) for row in rows])
        encoded = tokenizer(
            texts, padding=True, truncation=True, max_length=PHOBERT_MAX_LENGTH, return_tensors="pt",
        )
        return encoded

    train_rows = data["places_train"]
    val_rows = data["places_val"]
    test_rows = data["places_test"]
    train_y = multi_hot(train_rows, labels)
    val_y = multi_hot(val_rows, labels)
    test_y = multi_hot(test_rows, labels)

    train_enc = encode_rows(train_rows)
    dataset = TensorDataset(
        train_enc["input_ids"], train_enc["attention_mask"],
        torch.tensor(train_y, dtype=torch.float32),
    )
    generator = torch.Generator().manual_seed(seed)
    loader = DataLoader(dataset, batch_size=PHOBERT_BATCH_SIZE, shuffle=True, generator=generator)
    optimizer = torch.optim.AdamW(model.parameters(), lr=2e-5, weight_decay=0.01)
    loss_fn = torch.nn.BCEWithLogitsLoss()
    model.train()
    for _ in range(5):
        for input_ids, attention_mask, targets in loader:
            # Không bắt OOM để tự đổi batch size/cấu hình.
            input_ids = input_ids.to(device)
            attention_mask = attention_mask.to(device)
            targets = targets.to(device)
            optimizer.zero_grad()
            logits = model(input_ids=input_ids, attention_mask=attention_mask).logits
            loss = loss_fn(logits, targets)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
    model.eval()

    def scores_for(rows: list[dict[str, str]]) -> np.ndarray:
        encoded = encode_rows(rows)
        encoded = move_batch_to_device(encoded, device)
        with torch.no_grad():
            logits = model(**encoded).logits
        return sigmoid(logits.cpu().numpy())

    val_scores = scores_for(val_rows)
    thresholds, threshold_details = tune_thresholds(val_y, val_scores)
    test_scores = scores_for(test_rows)
    test_pred = (test_scores >= np.asarray(thresholds)).astype(int)

    def predict(rows: list[dict[str, str]]) -> tuple[np.ndarray, float]:
        started = time.perf_counter()
        scores = scores_for(rows)
        elapsed = (time.perf_counter() - started) * 1000.0 / max(1, len(rows))
        return (scores >= np.asarray(thresholds)).astype(int), float(elapsed)

    _, latency = predict(test_rows)
    latencies = [predict(test_rows)[1] for _ in range(3)]
    metrics = tag_metrics(test_y, test_pred, labels)
    return {
        "labels": labels,
        "metrics": metrics,
        "latency_ms_per_sample": float(np.median(latencies)),
        "thresholds": thresholds,
        "threshold_details": threshold_details,
        "predictions": test_pred.tolist(),
        "model": model,
        "tokenizer": tokenizer,
    }


def try_phobert(data: dict[str, Any]) -> dict[str, Any]:
    reason = phobert_available_reason()
    if reason:
        return {"status": "unavailable", "model": PHOBERT_NAME, "reason": reason}
    # Kiểm tra quyền tải trọng số trước khi chạy để tránh lỗi giữa chừng khó đọc.
    try:
        from transformers import AutoConfig, AutoTokenizer
        AutoConfig.from_pretrained(PHOBERT_NAME)
        AutoTokenizer.from_pretrained(PHOBERT_NAME)
    except Exception as exc:
        snippet = str(exc).splitlines()[0][:300]
        return {
            "status": "unavailable", "model": PHOBERT_NAME,
            "reason": f"Không tải được {PHOBERT_NAME}: {snippet}",
        }

    result: dict[str, Any] = {"status": "trained", "model": PHOBERT_NAME}
    for task, trainer in (("sentiment", phobert_train_sentiment), ("tags", phobert_train_tags)):
        runs = []
        first_model = None
        first_tokenizer = None
        for seed in SEEDS:
            print(f"  PhoBERT {task} seed={seed}...")
            run = trainer(data, seed)
            if first_model is None:
                first_model = run.pop("model")
                first_tokenizer = run.pop("tokenizer")
            else:
                run.pop("model", None)
                run.pop("tokenizer", None)
            runs.append({"seed": seed, **run})
        artifact = ARTIFACTS_DIR / f"phobert_{task}"
        artifact.mkdir(parents=True, exist_ok=True)
        first_model.save_pretrained(str(artifact))
        first_tokenizer.save_pretrained(str(artifact))
        if task == "tags":
            thresholds_path = artifact / "thresholds.json"
            thresholds_path.write_text(
                json.dumps(
                    {
                        "thresholds": runs[0]["thresholds"],
                        "labels": runs[0]["labels"],
                        "segmentation": "VnCoreNLP",
                        "max_length": PHOBERT_MAX_LENGTH,
                    },
                    ensure_ascii=False,
                    indent=2,
                ) + "\n",
                encoding="utf-8",
            )
        result[task] = {"runs": runs}
    return result


# ---------------------------------------------------------------------------
# Phân tích lỗi


def error_groups_for_text(text: str) -> list[str]:
    lowered = text.lower()
    groups: list[str] = []
    if re.search(r"\b(không|chưa|chẳng|chả|đừng|chớ|chưa hề|không hề)\b", lowered):
        groups.append("phủ định")
    if re.search(r"(hay thật|tuyệt thật|giỏi thật|xịn thật|tận hưởng thật|thật đáng|đúng là|ghê thật|hay nhỉ)", lowered):
        groups.append("mỉa mai")
    positive_cues = ["đẹp", "thích", "tuyệt", "đáng", "tốt", "vui", "ngon", "thoải mái", "hài lòng", "thân thiện", "mát"]
    negative_cues = ["nhưng", "hơi", "tuy nhiên", "tuy vậy", "điểm trừ", "thất vọng", "kém", "ồn", "đông", "chật", "nóng", "đắt", "xa", "chưa xứng", "khó", "cũ", "thiếu", "hạn chế"]
    has_pos = any(cue in lowered for cue in positive_cues)
    has_neg = any(cue in lowered for cue in negative_cues)
    if has_pos and has_neg:
        groups.append("vừa khen vừa chê")
    word_count = len(lowered.split())
    if word_count <= 8:
        groups.append("câu ngắn")
    if normalize_text(text) == normalize_text(strip_diacritics(text)):
        groups.append("không dấu")
    slang = ["xịn", "chill", "cực", "hết nước chấm", "sang chảnh", "vãi", "slay", "okela", "bruh", "xả stress", "flex"]
    if any(cue in lowered for cue in slang):
        groups.append("tiếng lóng")
    return groups or ["khác"]


def analyze_sentiment_errors(
    test_rows: list[dict[str, str]],
    predictions: dict[str, list[str]],
) -> dict[str, Any]:
    errors_by_model: dict[str, list[dict[str, Any]]] = {}
    groups = ["phủ định", "mỉa mai", "vừa khen vừa chê", "câu ngắn", "không dấu", "tiếng lóng", "khác"]
    grouped: dict[str, dict[str, Any]] = {}
    for model_name, preds in predictions.items():
        errors = []
        group_counts: Counter[str] = Counter()
        group_examples: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for row, pred in zip(test_rows, preds):
            if row["label"] == pred:
                continue
            item = {
                "id": row["id"], "place_id": row["place_id"], "text": row["text"],
                "true_label": row["label"], "predicted": pred,
                "length_words": len(row["text"].split()),
                "has_diacritics": normalize_text(row["text"]) != normalize_text(strip_diacritics(row["text"])),
                "source": row.get("source", ""),
            }
            errors.append(item)
            for group in error_groups_for_text(row["text"]):
                group_counts[group] += 1
                if len(group_examples[group]) < 5:
                    group_examples[group].append(item)
        errors_by_model[model_name] = errors
        grouped[model_name] = {
            "total_errors": len(errors),
            "groups": {
                group: {"count": group_counts.get(group, 0), "examples": group_examples.get(group, [])}
                for group in groups
            },
        }

    # Chia điểm theo độ dài, có dấu hay không, nguồn dữ liệu.
    breakdown: dict[str, dict[str, Any]] = {}
    for model_name, preds in predictions.items():
        by_length: dict[str, list[int]] = {"ngắn (<=8 từ)": [], "trung bình (9-20 từ)": [], "dài (>20 từ)": []}
        by_diacritics: dict[str, list[int]] = {"có dấu": [], "không dấu": []}
        by_source: dict[str, list[int]] = defaultdict(list)
        for row, pred in zip(test_rows, preds):
            correct = int(row["label"] == pred)
            length = len(row["text"].split())
            key = "ngắn (<=8 từ)" if length <= 8 else ("trung bình (9-20 từ)" if length <= 20 else "dài (>20 từ)")
            by_length[key].append(correct)
            has_d = normalize_text(row["text"]) != normalize_text(strip_diacritics(row["text"]))
            by_diacritics["có dấu" if has_d else "không dấu"].append(correct)
            raw_source = row.get("source", "không rõ")
            source_group = raw_source.split(":")[0]
            if source_group == "seed-demo":
                source_group = "seed-demo (nhóm tự soạn)"
            by_source[source_group].append(correct)
        breakdown[model_name] = {
            "by_length": {key: {"correct": sum(v), "total": len(v), "accuracy": (sum(v) / len(v)) if v else None} for key, v in by_length.items()},
            "by_diacritics": {key: {"correct": sum(v), "total": len(v), "accuracy": (sum(v) / len(v)) if v else None} for key, v in by_diacritics.items()},
            "by_source": {key: {"correct": sum(v), "total": len(v), "accuracy": (sum(v) / len(v)) if v else None} for key, v in by_source.items()},
        }

    both_correct: list[dict[str, Any]] = []
    both_wrong: list[dict[str, Any]] = []
    baseline_models = [name for name in predictions if name in ("lr", "svm")]
    if len(baseline_models) >= 2:
        first, second = baseline_models[0], baseline_models[1]
        for index, row in enumerate(test_rows):
            if preds_correct(predictions[first][index], row["label"]) and preds_correct(predictions[second][index], row["label"]):
                both_correct.append({"id": row["id"]})
            if (not preds_correct(predictions[first][index], row["label"])
                    and not preds_correct(predictions[second][index], row["label"])):
                both_wrong.append({
                    "id": row["id"], "text": row["text"], "true_label": row["label"],
                    f"{first}_pred": predictions[first][index],
                    f"{second}_pred": predictions[second][index],
                })
    return {
        "errors_by_model": errors_by_model,
        "grouped": grouped,
        "breakdown": breakdown,
        "both_baselines_correct_count": len(both_correct),
        "both_baselines_wrong": both_wrong,
        "groups_order": groups,
    }


def preds_correct(predicted: str, truth: str) -> bool:
    return predicted == truth


def analyze_tag_errors(data: dict[str, Any], baseline: dict[str, Any]) -> dict[str, Any]:
    labels = baseline["labels"]
    test_rows = data["places_test"]
    val_rows = data["places_val"]
    result: dict[str, Any] = {}
    for model_name in ("lr", "svm"):
        pred_matrix = baseline[model_name]["predictions"]
        true_matrix = baseline["test_true"]
        pair_counts: Counter[tuple[str, str]] = Counter()
        false_positive: Counter[str] = Counter()
        false_negative: Counter[str] = Counter()
        for row_index in range(len(test_rows)):
            true_set = {labels[i] for i in range(len(labels)) if true_matrix[row_index, i] == 1}
            pred_set = {labels[i] for i in range(len(labels)) if pred_matrix[row_index, i] == 1}
            missing = sorted(true_set - pred_set)
            extra = sorted(pred_set - true_set)
            for tag in missing:
                false_negative[tag] += 1
            for tag in extra:
                false_positive[tag] += 1
            for missed in missing:
                for added in extra:
                    pair_counts[(missed, added)] += 1
        thresholds = baseline[model_name]["thresholds"]
        threshold_details = baseline[model_name]["threshold_details"]
        result[model_name] = {
            "thresholds": {
                labels[i]: {
                    "threshold": float(thresholds[i]),
                    "val_f1": threshold_details[str(i)]["val_f1"],
                    "note": threshold_details[str(i)].get("note"),
                    "test_f1": baseline[model_name]["metrics"]["per_tag"][labels[i]]["f1"],
                    "test_support": baseline[model_name]["metrics"]["per_tag"][labels[i]]["support"],
                }
                for i in range(len(labels))
            },
            "default_05_macro_f1": baseline[model_name]["default_05_macro_f1"],
            "tuned_macro_f1": baseline[model_name]["metrics"]["macro_f1"],
            "false_positive": dict(false_positive),
            "false_negative": dict(false_negative),
            "top_confusion_pairs": [
                {"missed_tag": missed, "predicted_instead": added, "count": count}
                for (missed, added), count in pair_counts.most_common(10)
            ],
        }
    return result


def format_pm(mean: float, std: float) -> str:
    return f"{mean:.3f} ± {std:.3f}"


def report_model_tables(summary: dict[str, Any]) -> str:
    origin = str(summary.get("origin", ""))
    generated_at = str(summary.get("generated_at", ""))
    prov_line = (
        provenance.table_provenance(origin, generated_at)
        if origin and generated_at else ""
    )
    lines: list[str] = []
    lines.append("### 1. Cảm xúc")
    lines.append("")
    lines.append("| Mô hình | Macro-F1 | Accuracy | F1 positive | F1 neutral | F1 negative | Thời gian (ms/câu) |")
    lines.append("|---|---|---|---|---|---|---|")
    for name in ("lr", "svm", "phobert"):
        block = summary.get("sentiment", {}).get(name)
        if not block:
            continue
        agg = block["aggregate"]
        lines.append(
            "| {name} | {macro} | {acc} | {pos} | {neu} | {neg} | {lat} |".format(
                name=block["label"],
                macro=format_pm(agg["metrics.macro_f1"]["mean"], agg["metrics.macro_f1"]["std"]),
                acc=format_pm(agg["metrics.accuracy"]["mean"], agg["metrics.accuracy"]["std"]),
                pos=format_pm(agg["metrics.per_class.positive.f1"]["mean"], agg["metrics.per_class.positive.f1"]["std"]),
                neu=format_pm(agg["metrics.per_class.neutral.f1"]["mean"], agg["metrics.per_class.neutral.f1"]["std"]),
                neg=format_pm(agg["metrics.per_class.negative.f1"]["mean"], agg["metrics.per_class.negative.f1"]["std"]),
                lat=format_pm(agg["latency_ms_per_sample"]["mean"], agg["latency_ms_per_sample"]["std"]),
            )
        )
    if not summary.get("sentiment", {}).get("phobert"):
        status = summary.get("phobert", {})
        lines.append(f"\n> PhoBERT cảm xúc: **chưa có số liệu** ({status.get('status')}: {status.get('reason', '')}).")
    lines.append("")
    if prov_line:
        lines.append(prov_line)
        lines.append("")

    lines.append("#### Ma trận nhầm lẫn (seed 42, hàng = nhãn đúng, cột = dự đoán)")
    lines.append("")
    for name in ("lr", "svm", "phobert"):
        block = summary.get("sentiment", {}).get(name)
        if not block:
            continue
        seed_run = next(run for run in block["seeds"] if run["seed"] == SEEDS[0])
        matrix = seed_run["metrics"]["confusion_matrix"]
        labels = seed_run["metrics"]["confusion_labels"]
        lines.append(f"**{block['label']}**")
        lines.append("")
        lines.append("| Thực \\ Dự đoán | " + " | ".join(labels) + " |")
        lines.append("|---|" + "---|" * len(labels))
        for label, row in zip(labels, matrix):
            lines.append(f"| {label} | " + " | ".join(str(value) for value in row) + " |")
        lines.append("")
        if prov_line:
            lines.append(prov_line)
            lines.append("")

    lines.append("### 2. Thẻ đa nhãn")
    lines.append("")
    lines.append("| Mô hình | Macro-F1 | Micro-F1 | Micro Precision | Micro Recall | Exact match | Thời gian (ms/địa điểm) |")
    lines.append("|---|---|---|---|---|---|---|")
    for name in ("lr", "svm", "phobert"):
        block = summary.get("tags", {}).get(name)
        if not block:
            continue
        agg = block["aggregate"]
        lines.append(
            "| {name} | {macro} | {micro} | {mp} | {mr} | {em} | {lat} |".format(
                name=block["label"],
                macro=format_pm(agg["metrics.macro_f1"]["mean"], agg["metrics.macro_f1"]["std"]),
                micro=format_pm(agg["metrics.micro_f1"]["mean"], agg["metrics.micro_f1"]["std"]),
                mp=format_pm(agg["metrics.micro_precision"]["mean"], agg["metrics.micro_precision"]["std"]),
                mr=format_pm(agg["metrics.micro_recall"]["mean"], agg["metrics.micro_recall"]["std"]),
                em=format_pm(agg["metrics.exact_match"]["mean"], agg["metrics.exact_match"]["std"]),
                lat=format_pm(agg["latency_ms_per_sample"]["mean"], agg["latency_ms_per_sample"]["std"]),
            )
        )
    if not summary.get("tags", {}).get("phobert"):
        lines.append(f"\n> PhoBERT thẻ: **chưa có số liệu** ({summary.get('phobert', {}).get('status')}).")
    lines.append("")
    if prov_line:
        lines.append(prov_line)
        lines.append("")

    lines.append("#### F1 từng thẻ (seed 42)")
    lines.append("")
    models = [name for name in ("lr", "svm", "phobert") if name in summary.get("tags", {})]
    if models:
        lines.append("| Thẻ | " + " | ".join(f"{summary['tags'][name]['label']} F1" for name in models) + " | Số mẫu test |")
        lines.append("|---|" + "---|" * (len(models) + 1))
        labels = summary["tags"][models[0]]["labels"]
        for label in labels:
            cells = []
            support = 0
            for name in models:
                seed_run = summary["tags"][name]["seeds"][0]
                metrics = seed_run["metrics"]["per_tag"][label]
                cells.append(f"{metrics['f1']:.3f}")
                support = metrics["support"]
            lines.append(f"| {label} | " + " | ".join(cells) + f" | {support} |")
        lines.append("")
        if prov_line:
            lines.append(prov_line)
            lines.append("")
    return "\n".join(lines)


def build_error_analysis_markdown(summary: dict[str, Any], error_report: dict[str, Any]) -> str:
    generated_at = str(summary.get("generated_at", ""))
    origin = str(summary.get("origin", ""))
    prov_line = (
        provenance.table_provenance(origin, generated_at)
        if origin and generated_at else ""
    )
    lines: list[str] = []
    lines.append("# Phân tích lỗi mô hình phân loại")
    lines.append("")
    lines.append(f"Nguồn số liệu: `ai/reports/metrics.json` (sinh lúc {generated_at}).")
    lines.append("")
    lines.append(provenance.format_provenance_line(origin, generated_at))
    lines.append("")
    if origin in ("synthetic", "mixed"):
        lines.append(
            "> **Cảnh báo về dữ liệu:** Bộ dữ liệu hiện tại là **dữ liệu tổng hợp do nhóm tự soạn** "
            "(`source=seed-demo:*`, `license=CC0-1.0`, `annotator=synthetic-demo`), chưa được hai người "
            "gán nhãn độc lập và chưa đạt kiểm định Cohen's kappa. Vì vậy mọi chỉ số dưới đây chỉ dùng "
            "cho train, validation/test và báo cáo kỹ thuật, **không đại diện cho dữ liệu du lịch "
            "thực tế** và không được trình bày như kết quả chính thức trên người dùng thật."
        )
    else:
        lines.append(
            f"> **Nguồn dữ liệu:** {provenance.dataset_label(origin)}; Ngày tạo: {generated_at}. "
            "Kết quả chỉ tính trên bộ dữ liệu này; nhãn cảm xúc cần được kiểm định độ đồng thuận "
            "giữa hai người gán nhãn trước khi dùng làm kết luận chính thức."
        )
    lines.append("")
    lines.extend(provenance.markdown_provenance_block(origin, generated_at))
    lines.append("")
    data_info = summary["data"]
    lines.append(
        f"- Tập test: {data_info['reviews_test']} đánh giá / {data_info['places_test']} địa điểm; "
        f"train {data_info['reviews_train']} đánh giá / {data_info['places_train']} địa điểm; "
        f"val {data_info['reviews_val']} đánh giá / {data_info['places_val']} địa điểm."
    )
    lines.append(f"- 3 seed: {', '.join(str(seed) for seed in SEEDS)}; báo cáo trung bình ± độ lệch chuẩn (ddof=0).")
    lines.append(f"- Trạng thái PhoBERT: `{summary['phobert'].get('status')}` — {summary['phobert'].get('reason', 'đã chạy')}")
    lines.append("")

    lines.append("## Tóm tắt chỉ số")
    lines.append("")
    lines.append(report_model_tables(summary))
    lines.append("")

    lines.append("## 1. Nhóm lỗi cảm xúc kèm số lượng và ví dụ")
    lines.append("")
    for model_name in ("lr", "svm", "phobert"):
        error_block = error_report["sentiment"]["grouped"].get(model_name)
        if not error_block:
            continue
        label = summary["sentiment"][model_name]["label"]
        lines.append(f"### {label}")
        lines.append("")
        lines.append(
            f"Tổng số câu sai trên tập test: **{error_block['total_errors']} / {data_info['reviews_test']}**."
        )
        lines.append("")
        lines.append("| Nhóm lỗi | Số câu | Ví dụ |")
        lines.append("|---|---|---|")
        for group in error_report["sentiment"]["groups_order"]:
            entry = error_block["groups"][group]
            examples = entry["examples"]
            if examples:
                ex_text = "; ".join(
                    f"#{item['id']} \"{item['text'][:90]}\" (đúng: {item['true_label']}, đoán: {item['predicted']})"
                    for item in examples[:2]
                )
            else:
                ex_text = "—"
            lines.append(f"| {group} | {entry['count']} | {ex_text} |")
        lines.append("")
        if prov_line:
            lines.append(prov_line)
            lines.append("")
    if origin in ("synthetic", "mixed"):
        lines.append(
            f"* Lưu ý về nhóm lỗi: chỉ có {summary['data']['reviews_test']} câu trong tập test. "
            "Yêu cầu 50–100 câu sai chỉ có thể đáp ứng khi bộ dữ liệu thật đủ lớn; ở dữ liệu tổng hợp này "
            "số câu sai ít hơn và không được bịa thêm để đủ chỉ tiêu. Các nhóm không xuất hiện được ghi 0."
        )
    else:
        lines.append(
            f"* Lưu ý về nhóm lỗi: chỉ có {summary['data']['reviews_test']} câu trong tập test. "
            "Yêu cầu 50–100 câu sai chỉ có thể đáp ứng khi tập test đủ lớn; số câu sai ít hơn không được "
            "bịa thêm để đủ chỉ tiêu. Các nhóm không xuất hiện được ghi 0."
        )
    lines.append("")

    lines.append("### Chia điểm theo độ dài, dấu tiếng Việt và nguồn dữ liệu (seed 42)")
    lines.append("")
    for model_name in ("lr", "svm", "phobert"):
        if model_name not in error_report["sentiment"]["breakdown"]:
            continue
        block = error_report["sentiment"]["breakdown"][model_name]
        label = summary["sentiment"][model_name]["label"]
        lines.append(f"**{label}**")
        lines.append("")
        lines.append("| Chiều | Nhóm | Đúng / Tổng | Accuracy |")
        lines.append("|---|---|---|---|")
        for section_name, section_label in (("by_length", "Độ dài"), ("by_diacritics", "Dấu"), ("by_source", "Nguồn")):
            for key, value in block[section_name].items():
                acc = "—" if value["accuracy"] is None else f"{value['accuracy']:.3f}"
                lines.append(f"| {section_label} | {key} | {value['correct']} / {value['total']} | {acc} |")
        lines.append("")
        if prov_line:
            lines.append(prov_line)
            lines.append("")

    lines.append("### Cặp nhãn cảm xúc hay nhầm (seed 42)")
    lines.append("")
    labels = SENTIMENT_LABELS
    for model_name in ("lr", "svm", "phobert"):
        block = summary.get("sentiment", {}).get(model_name)
        if not block:
            continue
        seed_run = block["seeds"][0]
        matrix = seed_run["metrics"]["confusion_matrix"]
        pairs = []
        for i, true_label in enumerate(labels):
            for j, pred_label in enumerate(labels):
                if i != j and matrix[i][j] > 0:
                    pairs.append((matrix[i][j], true_label, pred_label))
        pairs.sort(reverse=True)
        label = block["label"]
        pair_text = ", ".join(f"{truth} → {pred}: {count}" for count, truth, pred in pairs) or "không có"
        lines.append(f"- **{label}**: {pair_text}")
    lines.append("")

    lines.append("### PhoBERT so với mô hình cơ sở (seed 42)")
    lines.append("")
    if summary.get("phobert", {}).get("status") != "trained":
        lines.append(
            "PhoBERT chưa được huấn luyện trong môi trường hiện tại vì "
            f"{summary['phobert'].get('reason', 'không khả dụng')}. "
            "Do đó chưa có danh sách câu mô hình cơ sở đúng mà PhoBERT sai. Script đã có nhánh "
            "`try_phobert` và sẽ tự động điền mục này khi có quyền truy cập repo (xem README)."
        )
        lines.append("")
    else:
        lines.append("Danh sách câu cần đối chiếu lại nhãn được so sánh tự động giữa PhoBERT và mô hình cơ sở:")
        lines.append("")
        # So sánh PhoBERT với LR; danh sách cụ thể nằm trong metrics.json.
        lines.append("- Xem `error_analysis` trong `ai/reports/metrics.json` để lấy danh sách id câu.")
        lines.append("")

    lines.append("### Câu cả hai mô hình cơ sở cùng sai (cần người đối chiếu lại nhãn)")
    lines.append("")
    both_wrong = error_report["sentiment"]["both_baselines_wrong"]
    if not both_wrong:
        lines.append("Không có câu nào cả LR và SVM cùng sai trên tập test.")
    else:
        if origin in ("synthetic", "mixed"):
            both_wrong_note = (
                f"Có **{len(both_wrong)}** câu cả hai mô hình cơ sở cùng sai. "
                "Nhãn dưới đây là nhãn tổng hợp từ mẫu câu, **chưa được người đối chiếu lại**:"
            )
        else:
            both_wrong_note = (
                f"Có **{len(both_wrong)}** câu cả hai mô hình cơ sở cùng sai. "
                "Nhãn dưới đây là nhãn cảm xúc của bộ dữ liệu nhóm tự thu, **chưa được người đối chiếu lại**:"
            )
        lines.append(both_wrong_note)
        lines.append("")
        lines.append("| ID | Câu | Nhãn hiện tại | LR đoán | SVM đoán |")
        lines.append("|---|---|---|---|---|")
        for item in both_wrong[:20]:
            text = item["text"][:160].replace("|", "\\|")
            lines.append(
                f"| {item['id']} | {text} | {item['true_label']} | {item.get('lr_pred', '—')} | {item.get('svm_pred', '—')} |"
            )
        if prov_line:
            lines.append("")
            lines.append(prov_line)
    lines.append("")

    lines.append("## 2. Thẻ: cặp thẻ hay nhầm và ngưỡng từng thẻ")
    lines.append("")
    for model_name in ("lr", "svm", "phobert"):
        if model_name not in error_report["tags"]:
            continue
        tag_report = error_report["tags"][model_name]
        label = summary["tags"][model_name]["label"]
        lines.append(f"### {label}")
        lines.append("")
        lines.append(
            f"- Macro-F1 ngưỡng 0,5 mặc định: {tag_report['default_05_macro_f1']:.3f}; "
            f"sau khi chỉnh ngưỡng trên val: {tag_report['tuned_macro_f1']:.3f} "
            f"(thay đổi {tag_report['tuned_macro_f1'] - tag_report['default_05_macro_f1']:+.3f})."
        )
        positives = [t for t, d in tag_report["thresholds"].items() if d["val_f1"] is not None]
        no_val = [t for t, d in tag_report["thresholds"].items() if d["val_f1"] is None]
        weird = [t for t, d in tag_report["thresholds"].items() if d["val_f1"] is not None and (d["threshold"] <= 0.2 or d["threshold"] >= 0.8)]
        lines.append(
            f"- Ngưỡng hợp lý (0,2 < ngưỡng < 0,8): "
            + (", ".join(t for t in positives if t not in weird) or "không có")
            + f". Ngưỡng lệch xa 0,5: {', '.join(weird) or 'không có'}; "
            + f"thẻ không có mẫu dương trong val (dùng 0,5): {', '.join(no_val) or 'không có'}. "
            + "Ngưỡng chỉnh trên val rất nhỏ (6 địa điểm) nên dễ quá khớp; cần val lớn hơn."
        )
        pairs = tag_report["top_confusion_pairs"]
        if not pairs:
            lines.append("- Không có cặp thẻ nào bị nhầm (bỏ sót thẻ này và dự đoán nhầm thẻ khác).")
        else:
            lines.append("- Cặp thẻ hay nhầm (bỏ sót → dự đoán nhầm):")
            lines.append("")
            lines.append("| Bỏ sót | Dự đoán nhầm | Số lần |")
            lines.append("|---|---|---|")
            for pair in pairs:
                lines.append(f"| {pair['missed_tag']} | {pair['predicted_instead']} | {pair['count']} |")
            if prov_line:
                lines.append("")
                lines.append(prov_line)
        lines.append("")
        lines.append("| Thẻ | Ngưỡng | F1 trên val (chỉnh) | F1 test | Số mẫu dương test | Ghi chú |")
        lines.append("|---|---|---|---|---|---|")
        for tag, detail in tag_report["thresholds"].items():
            val_f1 = "—" if detail["val_f1"] is None else f"{detail['val_f1']:.3f}"
            note = detail.get("note") or ""
            lines.append(
                f"| {tag} | {detail['threshold']:.2f} | {val_f1} | {detail['test_f1']:.3f} | {detail['test_support']} | {note} |"
            )
        lines.append("")
        if prov_line:
            lines.append(prov_line)
            lines.append("")

    lines.append("## 3. Mô hình không làm được gì / hạn chế")
    lines.append("")
    lines.append(
        "- **Chưa có PhoBERT thật trong báo cáo này:** repo `vinai/phobert-base` trên Hugging Face đang gated; "
        "cần tài khoản được cấp quyền (hoặc token) mới tải được. Script đã hỗ trợ sẵn nhánh huấn luyện PhoBERT "
        "và tự chuyển sang báo cáo `unavailable` nếu không tải được, không bịa số liệu."
    )
    if origin in ("synthetic", "mixed"):
        lines.append(
            "- **Không học được kiến thức thực tế về du lịch Hà Nội:** 30 địa điểm / 168 đánh giá train đều là "
            "dữ liệu tổng hợp theo mẫu câu; mô hình chỉ phản ánh quy luật của mẫu câu đó."
        )
        lines.append(
            "- **Điểm cảm xúc 1,000 không có giá trị thực tế:** các mẫu câu tổng hợp dùng chung cụm từ giữa train và test "
            "(rò rỉ mẫu câu), nên TF-IDF đạt hoàn hảo trên tập test tổng hợp; không được suy ra chất lượng trên đánh giá thật. "
            "Khi có dữ liệu thật, cần đánh giá lại."
        )
    else:
        lines.append(
            f"- **Giới hạn cỡ mẫu:** báo cáo chỉ tính trên {summary['data']['places_test']} địa điểm / "
            f"{summary['data']['reviews_test']} đánh giá test thuộc bộ dữ liệu nhóm tự thu; "
            "kết quả có thể thay đổi khi bổ sung thêm dữ liệu."
        )
    lines.append(
        "- **Nhóm lỗi hiếm chưa đủ mẫu:** không có câu mỉa mai, tiếng lóng, câu không dấu trong tập test; "
        "các nhóm phủ định/vừa khen vừa chê có rất ít mẫu. Vì vậy chưa thể kết luận mô hình xử lý tốt các hiện tượng này."
    )
    lines.append(
        "- **Thẻ mới do admin thêm không được dự đoán:** từ vựng/thẻ của mô hình cố định theo tập train; "
        "admin thêm thẻ mới phải tự chọn tay (ghi trong docs/decisions.md #11)."
    )
    lines.append(
        "- **Thẻ hiếm / mất cân bằng:** nhiều thẻ chỉ có 1–3 địa điểm dương trong train/test, F1 từng thẻ "
        "dao động mạnh và dễ bằng 0 nếu thẻ không xuất hiện trong train."
    )
    if origin in ("synthetic", "mixed"):
        lines.append(
            "- **Chưa đạt kiểm định nhãn:** nhãn cảm xúc là nhãn tổng hợp, chưa có 200 mẫu hai người gán nhãn "
            "với Cohen's kappa ≥ 0,7; mọi kết luận về chất lượng nhãn là chưa xác nhận."
        )
        lines.append(
            "- **Không có số liệu trên dữ liệu người dùng thật:** sau khi có dữ liệu thật (có nguồn/giấy phép, "
            "đã gán nhãn kiểm định), cần chạy lại cùng một lệnh để có báo cáo chính thức."
        )
    else:
        lines.append(
            "- **Chất lượng nhãn cần kiểm định:** cần đủ 200 mẫu hai người gán nhãn độc lập đạt Cohen's kappa ≥ 0,7 "
            "trước khi dùng nhãn và chỉ số để công bố."
        )
        lines.append(
            "- **Phạm vi kết quả:** chỉ đại diện cho bộ dữ liệu nhóm tự thu tại thời điểm báo cáo; "
            "cần chạy lại khi bổ sung dữ liệu hoặc thêm địa điểm mới."
        )
    lines.append("")
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Điều phối


def aggregate_model_block(runs: list[dict[str, Any]], label: str, metric_keys: list[list[str]]) -> dict[str, Any]:
    return {
        "label": label,
        "seeds": runs,
        "aggregate": aggregate_seeds(runs, [tuple(keys) for keys in metric_keys]),
    }


SENTIMENT_METRIC_PATHS = [
    ["metrics", "macro_f1"],
    ["metrics", "weighted_f1"],
    ["metrics", "accuracy"],
    ["metrics", "per_class", "positive", "f1"],
    ["metrics", "per_class", "neutral", "f1"],
    ["metrics", "per_class", "negative", "f1"],
    ["latency_ms_per_sample"],
]

TAG_METRIC_PATHS = [
    ["metrics", "macro_f1"],
    ["metrics", "micro_f1"],
    ["metrics", "micro_precision"],
    ["metrics", "micro_recall"],
    ["metrics", "exact_match"],
    ["latency_ms_per_sample"],
]


def strip_model_fields(run: dict[str, Any]) -> dict[str, Any]:
    cleaned = dict(run)
    cleaned.pop("model", None)
    cleaned.pop("tokenizer", None)
    return cleaned


def save_bundle(path: Path, model: dict[str, Any], metadata: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    bundle = {
        "vectorizer": model["vectorizer"],
        "classifier": model["classifier"],
        "labels": model["labels"],
    }
    if "thresholds" in model:
        bundle["thresholds"] = model["thresholds"]
    bundle["metadata"] = metadata
    joblib.dump(bundle, path)


def print_prepare_failure(result: subprocess.CompletedProcess[str]) -> None:
    print(
        "DỪNG: prepare_data.py thất bại "
        f"(mã thoát {result.returncode}); không huấn luyện và không ghi báo cáo."
    )
    if result.stdout:
        print("STDOUT prepare_data.py:")
        print(result.stdout.rstrip())
    if result.stderr:
        print("STDERR prepare_data.py:")
        print(result.stderr.rstrip())


def main() -> int:
    setup_stdout()
    check_not_mock()

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--no-phobert", action="store_true", help="Bỏ qua PhoBERT, chỉ chạy mô hình cơ sở")
    parser.add_argument("--allow-synthetic", action="store_true")
    parser.add_argument(
        "--freeze",
        action="store_true",
        help="Ghi split chính thức vào ai/data/splits (mặc định chỉ ghi thư mục tạm)",
    )
    parser.add_argument("--sources-file", type=Path, default=provenance.DEFAULT_SOURCES_PATH)
    args = parser.parse_args()

    generated_at = provenance.utc_now_iso()
    try:
        place_counts = provenance.read_csv_origins(DATA_DIR / "places.csv")
        review_counts = provenance.read_csv_origins(DATA_DIR / "reviews.csv")
        all_counts = provenance.combine_origins(place_counts, review_counts)
        provenance.ensure_sources_covered(all_counts.keys(), args.sources_file)
        provenance.guard_not_synthetic(
            all_counts, args.allow_synthetic, "ai/data/places.csv, ai/data/reviews.csv",
        )
    except provenance.ProvenanceError as exc:
        message = str(exc)
        print(message if message.startswith("DỪNG") else f"DỪNG: {message}")
        return 2
    summary_origin = provenance.origin_summary(all_counts)
    origin = str(summary_origin["origin"])
    origin_counts = dict(summary_origin["origin_counts"])
    warning = provenance.warning_text(origin)

    temp_dir: Path | None = None
    use_official_split = False
    if args.freeze:
        print("1/4 Chuẩn bị dữ liệu, chia tập và ghi split chính thức (--freeze)...")
        prepare_result = subprocess.run(
            [
                sys.executable,
                str(Path(__file__).with_name("prepare_data.py")),
                "--data-dir", str(DATA_DIR),
                "--out-dir", str(SPLITS_DIR),
                "--sources-file", str(args.sources_file),
                "--freeze",
            ],
            check=False,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        if prepare_result.returncode != 0:
            print_prepare_failure(prepare_result)
            return 2
        splits_dir = SPLITS_DIR
        use_official_split = True
    elif official_split_ready(SPLITS_DIR):
        print(f"1/4 Đọc split chính thức đã có tại {SPLITS_DIR}...")
        splits_dir = SPLITS_DIR
        use_official_split = True
    else:
        print(
            "1/4 Chuẩn bị dữ liệu và chia tập (chưa có --freeze: ghi thư mục tạm, "
            "không đụng split chính thức)..."
        )
        temp_dir = Path(tempfile.mkdtemp(prefix="hanoi-train-eval-split-"))
        print(f"    Thư mục split tạm: {temp_dir}")
        prepare_result = subprocess.run(
            [
                sys.executable,
                str(Path(__file__).with_name("prepare_data.py")),
                "--data-dir", str(DATA_DIR),
                "--out-dir", str(temp_dir),
                "--sources-file", str(args.sources_file),
            ],
            check=False,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        if prepare_result.returncode != 0:
            shutil.rmtree(temp_dir, ignore_errors=True)
            print_prepare_failure(prepare_result)
            return 2
        splits_dir = temp_dir

    data = load_splits(splits_dir)
    if temp_dir is not None:
        shutil.rmtree(temp_dir, ignore_errors=True)
        temp_dir = None
    if not data["places_val"] or not data["places_test"] or not data["reviews_test"]:
        print(
            "DỪNG: tập val hoặc test rỗng (val/test chỉ chứa origin=team, hoặc "
            "origin=synthetic khi không có dữ liệu team). Cần chạy prepare_data.py "
            "trên dữ liệu team/synthetic hợp lệ trước khi huấn luyện."
        )
        return 2
    use_official_split = use_official_split and splits_dir == SPLITS_DIR
    if use_official_split:
        warn_source_rows_outside_frozen_split(SPLITS_DIR, DATA_DIR)
    data_info = {
        "places_train": len(data["places_train"]),
        "places_val": len(data["places_val"]),
        "places_test": len(data["places_test"]),
        "reviews_train": len(data["reviews_train"]),
        "reviews_val": len(data["reviews_val"]),
        "reviews_test": len(data["reviews_test"]),
        "origin": origin,
        "origin_counts": origin_counts,
        "split_source": (
            "ai/data/splits/split_ids.json" if use_official_split else "temporary"
        ),
        "split_frozen": use_official_split,
        "dataset_note": dataset_note_for(origin),
    }
    print("   ", data_info)
    print(provenance.format_provenance_line(origin, generated_at))

    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)

    print("2/4 Huấn luyện mô hình cơ sở (LR, SVM) với 3 seed...")
    sentiment_runs: dict[str, list[dict[str, Any]]] = {"lr": [], "svm": []}
    tag_runs: dict[str, list[dict[str, Any]]] = {"lr": [], "svm": []}
    saved_models: dict[str, Any] = {}
    tag_labels: list[str] = []
    for seed in SEEDS:
        print(f"  seed={seed}")
        sent = train_baseline_sentiment(data, seed)
        tags = train_baseline_tags(data, seed)
        tag_labels = tags["labels"]
        for name in ("lr", "svm"):
            sentiment_runs[name].append({"seed": seed, **strip_model_fields(sent[name])})
            tag_runs[name].append({
                "seed": seed,
                "metrics": tags[name]["metrics"],
                "latency_ms_per_sample": tags[name]["latency_ms_per_sample"],
                "thresholds": tags[name]["thresholds"],
                "threshold_details": tags[name]["threshold_details"],
                "default_05_macro_f1": tags[name]["default_05_macro_f1"],
            })
            if seed == SEEDS[0]:
                saved_models[f"sentiment_{name}"] = sent[name]["model"]
                saved_models[f"tags_{name}"] = tags[name]["model"]
        if seed == SEEDS[0]:
            baseline_test_predictions = {
                "lr": sent["lr"]["predictions"],
                "svm": sent["svm"]["predictions"],
            }
            baseline_tag_analysis = tags

    print("3/4 Lưu mô hình cơ sở...")
    meta_source = {
        "generated_at": generated_at,
        "origin": origin,
        "origin_counts": origin_counts,
        "warning": warning,
        "dataset_note": data_info["dataset_note"],
    }
    baseline_dir = ARTIFACTS_DIR / "baseline"
    baseline_dir.mkdir(parents=True, exist_ok=True)
    artifact_files = {
        "sentiment.joblib": ("logistic_regression", "sentiment_lr"),
        "tags.joblib": ("logistic_regression", "tags_lr"),
        "sentiment_svm.joblib": ("linear_svm", "sentiment_svm"),
        "tags_svm.joblib": ("linear_svm", "tags_svm"),
    }
    artifact_metadata: dict[str, Any] = {}
    for filename, (algorithm, model_key) in artifact_files.items():
        metadata = build_artifact_metadata(
            meta_source, algorithm=algorithm, seed=SEEDS[0], data_info=data_info,
        )
        save_bundle(baseline_dir / filename, saved_models[model_key], metadata)
        artifact_metadata[filename] = {
            "algorithm": algorithm,
            "origin": metadata["origin"],
            "origin_counts": metadata["origin_counts"],
            "generated_at": metadata["generated_at"],
            "train_rows": metadata["train_rows"],
            "test_rows": metadata["test_rows"],
        }
        if "warning" in metadata:
            artifact_metadata[filename]["warning"] = metadata["warning"]
    metadata_index = {
        "generated_at": generated_at,
        "origin": origin,
        "origin_counts": origin_counts,
        "dataset_note": data_info["dataset_note"],
        "artifacts": artifact_metadata,
    }
    if warning:
        metadata_index["warning"] = warning
    (baseline_dir / "METADATA.json").write_text(
        json.dumps(metadata_index, ensure_ascii=False, indent=2) + "\n", encoding="utf-8",
    )

    print("4/4 (Tùy chọn) Thử PhoBERT...")
    if args.no_phobert:
        phobert_status: dict[str, Any] = {"status": "skipped", "model": PHOBERT_NAME, "reason": "Người chạy truyền --no-phobert"}
    else:
        phobert_status = try_phobert(data)
    print("   PhoBERT:", phobert_status.get("status"), phobert_status.get("reason", ""))

    sentiment_summary: dict[str, Any] = {
        "lr": aggregate_model_block(sentiment_runs["lr"], "TF-IDF + Logistic Regression", SENTIMENT_METRIC_PATHS),
        "svm": aggregate_model_block(sentiment_runs["svm"], "TF-IDF + Linear SVM", SENTIMENT_METRIC_PATHS),
    }
    tags_summary: dict[str, Any] = {}
    for name in ("lr", "svm"):
        label = (
            "TF-IDF + Logistic Regression (OvR)" if name == "lr"
            else "TF-IDF + Linear SVM (OvR)"
        )
        block = aggregate_model_block(tag_runs[name], label, TAG_METRIC_PATHS)
        tags_summary[name] = {
            "label": label,
            "labels": tag_labels,
            "seeds": block["seeds"],
            "aggregate": block["aggregate"],
        }

    if phobert_status.get("status") == "trained":
        for task_name, summary_dict, metric_paths, label in (
            ("sentiment", sentiment_summary, SENTIMENT_METRIC_PATHS, "PhoBERT (vinai/phobert-base)"),
            ("tags", tags_summary, TAG_METRIC_PATHS, "PhoBERT (vinai/phobert-base, multi-label)"),
        ):
            runs = []
            for run in phobert_status[task_name]["runs"]:
                cleaned = {key: value for key, value in run.items() if key not in ("model", "tokenizer")}
                runs.append(cleaned)
            summary_dict["phobert"] = {
                "label": label,
                "seeds": runs,
                **aggregate_model_block(runs, label, metric_paths),
            }
        phobert_for_summary = {"status": "trained", "model": PHOBERT_NAME}
    else:
        phobert_for_summary = {
            "status": phobert_status.get("status"),
            "model": phobert_status.get("model", PHOBERT_NAME),
            "reason": phobert_status.get("reason", ""),
        }

    predictions_for_analysis = dict(baseline_test_predictions)
    if phobert_status.get("status") == "trained":
        predictions_for_analysis["phobert"] = phobert_status["sentiment"]["runs"][0]["predictions"]
        baseline_tag_analysis["phobert"] = {
            "labels": phobert_status["tags"]["runs"][0]["labels"],
            "predictions": phobert_status["tags"]["runs"][0]["predictions"],
            "metrics": phobert_status["tags"]["runs"][0]["metrics"],
            "thresholds": phobert_status["tags"]["runs"][0]["thresholds"],
            "threshold_details": phobert_status["tags"]["runs"][0]["threshold_details"],
            "default_05_macro_f1": 0.0,
        }

    test_rows_sentiment = data["reviews_test"]
    test_rows_places = data["places_test"]
    error_report = {
        "sentiment": analyze_sentiment_errors(test_rows_sentiment, predictions_for_analysis),
        "tags": analyze_tag_errors(data, baseline_tag_analysis),
    }

    summary: dict[str, Any] = {
        "generated_at": generated_at,
        "origin": origin,
        "origin_counts": origin_counts,
        "dataset_note": data_info["dataset_note"],
        "data": data_info,
        "seeds": SEEDS,
        "phobert": phobert_for_summary,
        "sentiment": sentiment_summary,
        "tags": tags_summary,
        "error_analysis": {
            "sentiment": {
                "grouped": error_report["sentiment"]["grouped"],
                "breakdown": error_report["sentiment"]["breakdown"],
                "both_baselines_wrong": error_report["sentiment"]["both_baselines_wrong"],
            },
            "tags": error_report["tags"],
        },
        "artifacts": {
            "baseline_sentiment": "ai/artifacts/baseline/sentiment.joblib",
            "baseline_tags": "ai/artifacts/baseline/tags.joblib",
            "baseline_sentiment_svm": "ai/artifacts/baseline/sentiment_svm.joblib",
            "baseline_tags_svm": "ai/artifacts/baseline/tags_svm.joblib",
            "baseline_metadata": "ai/artifacts/baseline/METADATA.json",
        },
    }
    if warning:
        summary["warning"] = warning

    (REPORTS_DIR / "metrics.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8",
    )
    (REPORTS_DIR / "error_analysis.md").write_text(
        build_error_analysis_markdown(summary, error_report), encoding="utf-8",
    )
    comparison = build_model_comparison_markdown(summary)
    (REPORTS_DIR / "model_comparison.md").write_text(comparison, encoding="utf-8")

    # In bảng tóm tắt ra màn hình.
    print(f"\n=== TÓM TẮT ({provenance.dataset_label(origin)}) ===")
    for task_name in ("sentiment", "tags"):
        for name in ("lr", "svm", "phobert"):
            block = summary[task_name].get(name)
            if not block:
                continue
            agg = block["aggregate"]
            if task_name == "sentiment":
                print(
                    f"{task_name:9s} {name:8s} macro_f1={agg['metrics.macro_f1']['mean']:.3f}±{agg['metrics.macro_f1']['std']:.3f} "
                    f"acc={agg['metrics.accuracy']['mean']:.3f}±{agg['metrics.accuracy']['std']:.3f} "
                    f"ms/cau={agg['latency_ms_per_sample']['mean']:.3f}"
                )
            else:
                print(
                    f"{task_name:9s} {name:8s} macro_f1={agg['metrics.macro_f1']['mean']:.3f}±{agg['metrics.macro_f1']['std']:.3f} "
                    f"micro_f1={agg['metrics.micro_f1']['mean']:.3f}±{agg['metrics.micro_f1']['std']:.3f} "
                    f"ms/dia_diem={agg['latency_ms_per_sample']['mean']:.3f}"
                )
    print(f"PhoBERT: {phobert_for_summary['status']} — {phobert_for_summary.get('reason', '')}")
    print(provenance.format_provenance_line(origin, generated_at))
    if warning:
        print(f"CẢNH BÁO: {warning}")
    print("Đã ghi: ai/reports/model_comparison.md, ai/reports/error_analysis.md, ai/reports/metrics.json")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
