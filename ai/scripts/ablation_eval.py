#!/usr/bin/env python3
"""Chạy các cấu hình ablation A–E và xuất bảng chấm điểm mù cho hai người.

Cách dùng:
    python ai/scripts/ablation_eval.py

Đầu ra:
- ai/data/evaluation/scoring_sheet_annotator_a.csv
- ai/data/evaluation/scoring_sheet_annotator_b.csv
  (cùng thứ tự ứng viên, KHÔNG chứa thông tin cấu hình; cột score để trống cho người chấm)
- ai/data/evaluation/hidden_mapping.json
  (ánh xạ kín query -> cấu hình -> thứ hạng top 10, dùng cho import_scores.py)
- ai/reports/ablation.md (trạng thái chờ người chấm điểm)

Cấu hình (docs/evaluation.md):
  A. TF-IDF theo từ khóa (mốc cơ sở)
  B. Embedding đa ngôn ngữ (multilingual-e5-base)
  C. B + thẻ
  D. C + cảm xúc
  E. D + khoảng cách

Trọng số mặc định lấy từ docs/ai-spec.md; mỗi cấu hình chỉ gồm các tín hiệu
tương ứng và chuẩn hóa lại tổng trọng số:
  A: tfidf (1.0)
  B: sim (1.0)                          [0,5/0,5]
  C: sim 0,5/0,7 + tag 0,2/0,7
  D: sim 0,5/0,9 + tag 0,2/0,9 + senti 0,2/0,9
  E: như D + near 0,1 (có vị trí); không có vị trí thì bằng D (bỏ near, chia 0,9)

Dừng nếu AI_MOCK=1. Không tự bịa điểm người chấm hay số liệu.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import os
import random
import sys
import unicodedata
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np

import provenance

AI_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = AI_DIR / "data"
EVAL_DIR = DATA_DIR / "evaluation"
REPORTS_DIR = AI_DIR / "reports"
ARTIFACTS_DIR = AI_DIR / "artifacts"
EMBEDDING_MODEL = os.getenv("AI_EMBEDDING_MODEL", "intfloat/multilingual-e5-base")
TOP_K = 10
SHUFFLE_SEED = 42
CONFIGS = ["A", "B", "C", "D", "E"]
CONFIG_LABELS = {
    "A": "A. TF-IDF theo từ khóa",
    "B": "B. Embedding",
    "C": "C. Embedding + thẻ",
    "D": "D. Embedding + thẻ + cảm xúc",
    "E": "E. Embedding + thẻ + cảm xúc + khoảng cách",
}
# Tên thẻ tham chiếu theo migration 0001_init.js để đưa tên thẻ vào văn bản embedding/TF-IDF.
TAG_NAMES = {
    "di-tich": "Di tích",
    "bao-tang": "Bảo tàng",
    "tam-linh": "Tâm linh",
    "thien-nhien": "Thiên nhiên",
    "am-thuc": "Ẩm thực",
    "ca-phe": "Cà phê",
    "lang-nghe": "Làng nghề",
    "gia-dinh": "Vui chơi gia đình",
    "check-in": "Check-in",
    "ve-dem": "Về đêm",
    "mua-sam": "Mua sắm",
    "nghe-thuat": "Nghệ thuật",
    "kien-truc": "Kiến trúc",
    "ngoai-troi": "Hoạt động ngoài trời",
    "pho-co": "Phố cổ",
    "luu-tru": "Lưu trú",
}
SENTIMENT_VALUE = {"positive": 1.0, "neutral": 0.5, "negative": 0.0}


def setup_stdout() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def check_not_mock() -> None:
    if os.getenv("AI_MOCK") == "1":
        print("DỪNG: AI_MOCK=1. Không chạy đánh giá/ablation và không báo cáo số liệu từ mock.")
        raise SystemExit(2)


def normalize_text(text: str) -> str:
    return " ".join(unicodedata.normalize("NFC", text or "").lower().split())


def read_csv(path: Path) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def write_csv(path: Path, fields: list[str], rows: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)


def load_places(data_dir: Path = DATA_DIR) -> list[dict[str, Any]]:
    rows = read_csv(data_dir / "places.csv")
    places = []
    for row in rows:
        tags = [tag.strip() for tag in (row.get("tags") or "").split(";") if tag.strip()]
        if not row.get("id") or not row.get("name") or not row.get("description"):
            raise SystemExit(f"Dữ liệu places.csv thiếu trường bắt buộc ở id={row.get('id')!r}")
        places.append({
            "id": row["id"],
            "name": row["name"].strip(),
            "description": row["description"].strip(),
            "tags": tags,
            "tag_names": [TAG_NAMES.get(tag, tag.replace("-", " ")) for tag in tags],
        })
    places.sort(key=lambda item: (int(item["id"]) if item["id"].isdigit() else float("inf"), item["id"]))
    return places


def load_queries(data_dir: Path = DATA_DIR) -> list[dict[str, Any]]:
    rows = read_csv(data_dir / "queries.csv")
    queries: list[dict[str, Any]] = []
    seen: set[str] = set()
    for row in rows:
        query_id = (row.get("id") or "").strip()
        text = (row.get("text") or "").strip()
        if not query_id or not text:
            raise SystemExit(f"queries.csv thiếu id hoặc text ở dòng {row}")
        if query_id in seen:
            raise SystemExit(f"queries.csv trùng id {query_id}")
        seen.add(query_id)
        lat_raw = (row.get("lat") or "").strip()
        lng_raw = (row.get("lng") or "").strip()
        if bool(lat_raw) != bool(lng_raw):
            raise SystemExit(f"queries.csv id={query_id}: lat và lng phải cùng có hoặc cùng trống")
        lat = float(lat_raw) if lat_raw else None
        lng = float(lng_raw) if lng_raw else None
        queries.append({"id": query_id, "text": text, "lat": lat, "lng": lng})
    if not (50 <= len(queries) <= 100):
        raise SystemExit(f"queries.csv cần 50–100 truy vấn theo docs/evaluation.md, hiện có {len(queries)}")
    queries.sort(key=lambda item: (int(item["id"]) if item["id"].isdigit() else float("inf"), item["id"]))
    return queries


def place_text(place: dict[str, Any]) -> str:
    tag_names = ", ".join(place["tag_names"])
    return f"{place['name']}. {place['description']}" + (f". {tag_names}" if tag_names else "")


def normalize_vector(matrix: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(matrix, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    return matrix / norms


def tfidf_similarities(places: list[dict[str, Any]], queries: list[dict[str, Any]]) -> np.ndarray:
    from sklearn.feature_extraction.text import TfidfVectorizer

    vectorizer = TfidfVectorizer(
        ngram_range=(1, 2), sublinear_tf=True, min_df=1, lowercase=True,
        token_pattern=r"(?u)\b\w+\b",
    )
    place_texts = [normalize_text(place_text(place)) for place in places]
    query_texts = [normalize_text(query["text"]) for query in queries]
    place_matrix = vectorizer.fit_transform(place_texts)
    query_matrix = vectorizer.transform(query_texts)
    return (query_matrix @ place_matrix.T).toarray()


def embedding_similarities(places: list[dict[str, Any]], queries: list[dict[str, Any]]) -> np.ndarray:
    try:
        from sentence_transformers import SentenceTransformer
    except Exception as exc:  # pragma: no cover - phụ thuộc môi trường
        raise SystemExit(
            "Không import được sentence-transformers. Cài requirements-ml.txt để chạy cấu hình B–E. "
            f"Chi tiết: {exc}"
        ) from exc
    try:
        model = SentenceTransformer(EMBEDDING_MODEL)
    except Exception as exc:  # pragma: no cover - lỗi tải mô hình
        raise SystemExit(f"Không tải được mô hình embedding {EMBEDDING_MODEL}: {exc}") from exc

    place_inputs = [f"passage: {place_text(place)}" for place in places]
    query_inputs = [f"query: {query['text']}" for query in queries]
    place_vectors = model.encode(
        place_inputs, batch_size=16, normalize_embeddings=True, show_progress_bar=False,
    )
    query_vectors = model.encode(
        query_inputs, batch_size=16, normalize_embeddings=True, show_progress_bar=False,
    )
    place_vectors = normalize_vector(np.asarray(place_vectors, dtype=float))
    query_vectors = normalize_vector(np.asarray(query_vectors, dtype=float))
    return query_vectors @ place_vectors.T


def predict_query_tags(
    queries: list[dict[str, Any]],
    artifacts_dir: Path = ARTIFACTS_DIR,
) -> list[set[str]]:
    """Dùng mô hình thẻ cơ sở (TF-IDF + LR) đã huấn luyện để dự đoán thẻ cho câu truy vấn."""
    path = artifacts_dir / "baseline" / "tags.joblib"
    if not path.exists():
        raise SystemExit(
            f"Không thấy mô hình thẻ {path}. Chạy trước: python ai/scripts/train_eval.py"
        )
    try:
        import joblib
    except Exception as exc:  # pragma: no cover
        raise SystemExit(f"Không import được joblib: {exc}") from exc
    bundle = joblib.load(path)
    vectorizer = bundle["vectorizer"]
    classifier = bundle["classifier"]
    labels = list(bundle["labels"])
    thresholds = list(bundle.get("thresholds") or [0.5] * len(labels))
    matrix = vectorizer.transform([normalize_text(query["text"]) for query in queries])
    if hasattr(classifier, "predict_proba"):
        score_matrix = np.asarray(classifier.predict_proba(matrix), dtype=float)
    else:
        values = np.asarray(classifier.decision_function(matrix), dtype=float)
        score_matrix = 1.0 / (1.0 + np.exp(-np.clip(values, -40, 40)))
    predicted: list[set[str]] = []
    for row in score_matrix:
        selected = {
            label for label, score, threshold in zip(labels, row, thresholds)
            if float(score) >= float(threshold)
        }
        predicted.append(selected)
    return predicted


def place_sentiment_values(
    places: list[dict[str, Any]],
    data_dir: Path = DATA_DIR,
) -> list[float]:
    reviews = read_csv(data_dir / "reviews.csv")
    values_by_place: dict[str, list[float]] = defaultdict(list)
    for row in reviews:
        label = (row.get("label") or "").strip()
        if label in SENTIMENT_VALUE:
            values_by_place[row.get("place_id", "")].append(SENTIMENT_VALUE[label])
    values = []
    for place in places:
        label_values = values_by_place.get(place["id"], [])
        # Công thức docs/ai-spec: (tổng giá trị + 5) / (n + 10), chưa có đánh giá = 0,5.
        values.append((sum(label_values) + 5.0) / (len(label_values) + 10.0))
    return values


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    radius = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    return radius * 2 * math.asin(math.sqrt(min(1.0, max(0.0, a))))


def jaccard(first: set[str], second: set[str]) -> float:
    union = first | second
    if not union:
        return 0.0
    return len(first & second) / len(union)


def place_locations(demo_path: Path | None = None) -> dict[str, tuple[float, float]]:
    """places.csv không có tọa độ; đọc từ web/backend/data/demo.json (nguồn demo) nếu có."""
    demo_path = demo_path or (AI_DIR.parent / "web" / "backend" / "data" / "demo.json")
    if not demo_path.exists():
        raise SystemExit(
            f"Không tìm thấy {demo_path} để lấy tọa độ địa điểm cho cấu hình E. "
            "Cần đưa tọa độ vào places.csv hoặc giữ web/backend/data/demo.json."
        )
    demo = json.loads(demo_path.read_text(encoding="utf-8"))
    locations = {}
    for place in demo.get("places", []):
        if place.get("id") is not None and "lat" in place and "lng" in place:
            locations[str(place["id"])] = (float(place["lat"]), float(place["lng"]))
    return locations


def build_config_scores(
    queries: list[dict[str, Any]],
    places: list[dict[str, Any]],
    tfidf_scores: np.ndarray,
    embed_scores: np.ndarray,
    predicted_tags: list[set[str]],
    sentiments: list[float],
    locations: dict[str, tuple[float, float]],
) -> dict[str, list[list[float]]]:
    """Trả về điểm từng cấu hình cho từng truy vấn: scores[config][query_index][place_index]."""
    place_tags = [set(place["tags"]) for place in places]
    config_scores: dict[str, list[list[float]]] = {name: [] for name in CONFIGS}
    for query_index, query in enumerate(queries):
        sim = np.clip(embed_scores[query_index], 0.0, 1.0)
        tag_values = np.array([jaccard(tags, predicted_tags[query_index]) for tags in place_tags])
        senti_values = np.asarray(sentiments, dtype=float)
        base_d = np.clip((0.5 * sim + 0.2 * tag_values + 0.2 * senti_values) / 0.9, 0.0, 1.0)
        config_scores["A"].append(np.clip(tfidf_scores[query_index], 0.0, 1.0).tolist())
        config_scores["B"].append(sim.tolist())
        config_scores["C"].append(np.clip((0.5 * sim + 0.2 * tag_values) / 0.7, 0.0, 1.0).tolist())
        config_scores["D"].append(base_d.tolist())
        if query.get("lat") is not None and query.get("lng") is not None:
            near_values = []
            for place in places:
                location = locations.get(str(place["id"]))
                if location is None:
                    raise SystemExit(f"Thiếu tọa độ cho địa điểm id={place['id']} để tính cấu hình E")
                distance = haversine_km(query["lat"], query["lng"], location[0], location[1])
                near_values.append(1.0 / (1.0 + distance / 5.0))
            near_values = np.asarray(near_values, dtype=float)
            full = 0.5 * sim + 0.2 * tag_values + 0.2 * senti_values + 0.1 * near_values
            config_scores["E"].append(np.clip(full, 0.0, 1.0).tolist())
        else:
            config_scores["E"].append(base_d.tolist())
    return config_scores


def stable_seed(query_id: str) -> int:
    digest = hashlib.sha256(f"{SHUFFLE_SEED}:{query_id}".encode("utf-8")).hexdigest()
    return int(digest[:8], 16)


def dataset_note_for(origin: str) -> str:
    if origin in ("synthetic", "mixed"):
        return (
            f"{provenance.dataset_label(origin)} "
            "(ai/data/places.csv, reviews.csv, queries.csv); "
            "chỉ dùng cho train, validation/test và báo cáo kỹ thuật, "
            "không phải dữ liệu người dùng thật và không được trình bày như "
            "kết quả chính thức trên người dùng thật."
        )
    return (
        f"{provenance.dataset_label(origin)} "
        "(ai/data/places.csv, reviews.csv, queries.csv)."
    )


def write_pending_report(
    info: dict[str, Any],
    *,
    reports_dir: Path = REPORTS_DIR,
    origin: str = "",
    generated_at: str = "",
) -> None:
    data_note = dataset_note_for(origin)
    warnings = [line for line in provenance.markdown_provenance_block(origin, generated_at)]
    if origin in ("synthetic", "mixed"):
        data_summary_line = (
            f"- **{provenance.dataset_label(origin)}**, không phải dữ liệu người dùng thật; "
            "điểm người chấm cũng chưa có."
        )
    else:
        data_summary_line = (
            f"- {provenance.dataset_label(origin)}; Ngày tạo: {generated_at}; "
            "điểm người chấm chưa có."
        )
    lines = [
        "# Báo cáo ablation gợi ý và tìm kiếm",
        "",
        f"Sinh lúc {generated_at} bởi `ai/scripts/ablation_eval.py`.",
        "",
        provenance.format_provenance_line(origin, generated_at),
        "",
        *warnings,
        "",
        "## Trạng thái",
        "",
        "**Chưa có điểm người chấm.** Bảng chấm điểm mù đã được xuất; chưa thể tính Precision@5 / NDCG@5 "
        "cho tới khi hai người chấm điền điểm 0/1/2 vào hai tệp và chạy `python ai/scripts/import_scores.py`.",
        "",
        "## Bộ truy vấn và tập dữ liệu",
        "",
        f"- Nguồn: `ai/data/queries.csv` — {info['query_count']} truy vấn "
        f"({info['location_query_count']} truy vấn có vị trí), origin={origin}.",
        f"- Địa điểm: `ai/data/places.csv` — {info['place_count']} địa điểm; "
        f"{info['decided_place_count']} địa điểm chỉ số cảm xúc khác 0,5 do có đánh giá.",
        f"- Nguồn dữ liệu: {data_note}",
        "- Chia nửa: nửa đầu (chỉnh trọng số) gồm "
        f"{info['tune_count']} truy vấn id {info['tune_ids'][0]}–{info['tune_ids'][-1]}; "
        f"nửa sau (chỉ báo cáo) gồm {info['report_count']} truy vấn id "
        f"{info['report_ids'][0]}–{info['report_ids'][-1]}.",
        data_summary_line,
        "",
        "## Cấu hình và trọng số mặc định",
        "",
        "| Cấu hình | Tín hiệu / trọng số (đã chuẩn hóa) |",
        "|---|---|",
        "| A. TF-IDF theo từ khóa | TF-IDF word (1–2 gram) cosine = 1,0 |",
        "| B. Embedding | embedding `intfloat/multilingual-e5-base` cosine = 1,0 |",
        "| C. B + thẻ | embedding 0,5/0,7 + Jaccard thẻ 0,2/0,7 |",
        "| D. C + cảm xúc | embedding 0,5/0,9 + thẻ 0,2/0,9 + cảm xúc 0,2/0,9 |",
        "| E. D + khoảng cách | embedding 0,5 + thẻ 0,2 + cảm xúc 0,2 + gần 0,1 (có vị trí); không có vị trí = D |",
        "",
        provenance.table_provenance(origin, generated_at),
        "",
        "Thẻ dự đoán cho truy vấn lấy từ mô hình cơ sở `ai/artifacts/baseline/tags.joblib` (TF-IDF + Logistic Regression).",
        "Giá trị cảm xúc địa điểm = (tổng giá trị + 5)/(n + 10) từ nhãn cảm xúc trong `ai/data/reviews.csv`.",
        "Tọa độ địa điểm đọc từ `web/backend/data/demo.json`.",
        "",
        "## Bảng chấm điểm",
        "",
        "- `ai/data/evaluation/scoring_sheet_annotator_a.csv` — người A chấm độc lập, điền cột `score` (0, 1 hoặc 2).",
        "- `ai/data/evaluation/scoring_sheet_annotator_b.csv` — người B chấm độc lập, điền cột `score` (0, 1 hoặc 2).",
        "- `ai/data/evaluation/hidden_mapping.json` — ánh xạ kín cấu hình/thứ hạng, **không đưa cho người chấm**.",
        "",
        "Cách chấm: 0 = không liên quan; 1 = liên quan một phần/phù hợp; 2 = rất phù hợp. "
        "Không dùng việc trùng thẻ làm tiêu chí. Sau khi chấm xong chạy:",
        "",
        "```bash",
        "python ai/scripts/import_scores.py",
        "```",
        "",
        "Script sẽ tính Precision@5 (điểm trung bình hai người ≥ 1 là phù hợp), NDCG@5 và ghi đè báo cáo này "
        "trên **nửa truy vấn sau (chỉ báo cáo)**.",
        "",
    ]
    reports_dir.mkdir(parents=True, exist_ok=True)
    (reports_dir / "ablation.md").write_text("\n".join(lines), encoding="utf-8")


def main() -> int:
    setup_stdout()
    check_not_mock()

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, default=DATA_DIR)
    parser.add_argument("--eval-dir", type=Path, default=EVAL_DIR)
    parser.add_argument("--reports-dir", type=Path, default=REPORTS_DIR)
    parser.add_argument("--artifacts-dir", type=Path, default=ARTIFACTS_DIR)
    parser.add_argument("--allow-synthetic", action="store_true")
    parser.add_argument("--sources-file", type=Path, default=provenance.DEFAULT_SOURCES_PATH)
    args = parser.parse_args()

    generated_at = provenance.utc_now_iso()
    today = provenance.utc_date()
    try:
        origin_counters = []
        for name in ("places.csv", "reviews.csv", "queries.csv"):
            origin_counters.append(provenance.read_csv_origins(args.data_dir / name))
        all_counts = provenance.combine_origins(*origin_counters)
        provenance.ensure_sources_covered(all_counts.keys(), args.sources_file)
        provenance.guard_not_synthetic(
            all_counts, args.allow_synthetic, "ai/data/places.csv, reviews.csv, queries.csv",
        )
    except provenance.ProvenanceError as exc:
        message = str(exc)
        print(message if message.startswith("DỪNG") else f"DỪNG: {message}")
        return 2
    origin_info = provenance.origin_summary(all_counts)
    origin = str(origin_info["origin"])

    places = load_places(args.data_dir)
    queries = load_queries(args.data_dir)
    locations = place_locations()

    print(f"1/5 Nạp {len(places)} địa điểm, {len(queries)} truy vấn...")
    print(provenance.format_provenance_line(origin, generated_at))
    print("2/5 Tính TF-IDF và embedding (multilingual-e5-base)...")
    tfidf = tfidf_similarities(places, queries)
    embed = embedding_similarities(places, queries)
    predicted_tags = predict_query_tags(queries, args.artifacts_dir)
    sentiments = place_sentiment_values(places, args.data_dir)
    print(
        f"    Đã dự đoán thẻ cho {sum(1 for tags in predicted_tags if tags)}/{len(queries)} truy vấn; "
        f"{sum(1 for q in queries if q['lat'] is not None)} truy vấn có vị trí."
    )

    print("3/5 Chấm điểm 5 cấu hình và lấy top 10...")
    config_scores = build_config_scores(queries, places, tfidf, embed, predicted_tags, sentiments, locations)
    ranking_by_query: dict[str, dict[str, list[str]]] = {}
    for query_index, query in enumerate(queries):
        rankings: dict[str, list[str]] = {}
        for config in CONFIGS:
            scores = config_scores[config][query_index]
            order = sorted(
                range(len(places)),
                key=lambda index: (-scores[index], _id_sort_key(places[index]["id"])),
            )
            rankings[config] = [places[index]["id"] for index in order[:TOP_K]]
        ranking_by_query[query["id"]] = rankings

    print("4/5 Xuất bảng chấm điểm mù cho hai người...")
    args.eval_dir.mkdir(parents=True, exist_ok=True)
    place_by_id = {place["id"]: place for place in places}
    rows_by_annotator: dict[str, list[dict[str, Any]]] = {"a": [], "b": []}
    hidden: dict[str, Any] = {
        "generated_at": generated_at,
        "origin": origin,
        "origin_counts": origin_info["origin_counts"],
        "dataset_note": dataset_note_for(origin),
        "embedding_model": EMBEDDING_MODEL,
        "top_k": TOP_K,
        "shuffle_seed": SHUFFLE_SEED,
        "configs": CONFIGS,
        "weights": {
            "A": {"tfidf": 1.0},
            "B": {"sim": 1.0},
            "C": {"sim": 0.5 / 0.7, "tag": 0.2 / 0.7},
            "D": {"sim": 0.5 / 0.9, "tag": 0.2 / 0.9, "senti": 0.2 / 0.9},
            "E": {"sim": 0.5, "tag": 0.2, "senti": 0.2, "near": 0.1, "no_location": "như D"},
        },
        "queries": {},
    }
    warning = provenance.warning_text(origin)
    if warning:
        hidden["warning"] = warning
    half = (len(queries) + 1) // 2
    for index, query in enumerate(queries):
        rankings = ranking_by_query[query["id"]]
        union_ids = sorted({
            place_id for config in CONFIGS for place_id in rankings[config]
        }, key=_id_sort_key)
        shuffled = list(union_ids)
        random.Random(stable_seed(query["id"])).shuffle(shuffled)
        hidden["queries"][query["id"]] = {
            "text": query["text"],
            "lat": query["lat"],
            "lng": query["lng"],
            "half": "tune" if index < half else "report",
            "candidate_ids": shuffled,
            "rankings": rankings,
        }
        for annotator in ("a", "b"):
            for order_index, place_id in enumerate(shuffled, start=1):
                place = place_by_id[place_id]
                rows_by_annotator[annotator].append({
                    "query_id": query["id"],
                    "query_text": query["text"],
                    "item_order": order_index,
                    "place_id": place_id,
                    "place_name": place["name"],
                    "place_description": place["description"],
                    "score": "",
                    "note": "",
                    "origin": origin,
                    "created_at": today,
                })

    fields = [
        "query_id", "query_text", "item_order", "place_id",
        "place_name", "place_description", "score", "note",
        "origin", "created_at",
    ]
    for annotator in ("a", "b"):
        write_csv(args.eval_dir / f"scoring_sheet_annotator_{annotator}.csv", fields, rows_by_annotator[annotator])
    (args.eval_dir / "hidden_mapping.json").write_text(
        json.dumps(hidden, ensure_ascii=False, indent=2) + "\n", encoding="utf-8",
    )

    print("5/5 Ghi báo cáo trạng thái chờ điểm...")
    tune_queries = [query for index, query in enumerate(queries) if index < half]
    report_queries = [query for index, query in enumerate(queries) if index >= half]
    write_pending_report({
        "query_count": len(queries),
        "location_query_count": sum(1 for query in queries if query["lat"] is not None),
        "place_count": len(places),
        "decided_place_count": sum(1 for value in sentiments if abs(value - 0.5) > 1e-9),
        "tune_count": len(tune_queries),
        "report_count": len(report_queries),
        "tune_ids": [query["id"] for query in tune_queries],
        "report_ids": [query["id"] for query in report_queries],
    }, reports_dir=args.reports_dir, origin=origin, generated_at=generated_at)

    total_rows = len(rows_by_annotator["a"])
    print(f"Đã xuất {total_rows} dòng/người × 2 bảng chấm điểm vào ai/data/evaluation/.")
    print("Báo cáo: ai/reports/ablation.md (chưa có điểm người chấm — chạy import_scores.py sau khi chấm).")
    print(provenance.format_provenance_line(origin, generated_at))
    return 0


def _id_sort_key(value: str) -> tuple[int, int | str]:
    return (0, int(value)) if str(value).isdigit() else (1, str(value))


if __name__ == "__main__":
    raise SystemExit(main())
