#!/usr/bin/env python3
"""Công cụ tạo bộ dữ liệu AI tự thu (`origin=team`).

Ba lệnh:
- `import-reviews`: chuyển phản hồi biểu mẫu thành bản nháp đánh giá team
  (chưa gán nhãn), ghép tên địa điểm với `places.csv`, bỏ dòng không đồng ý,
  địa điểm lạ, trùng lặp hoặc có email/số điện thoại.
- `make-annotation`: chọn mẫu gán nhãn thử (mặc định 200 mẫu) từ đánh giá team.
- `check`: kiểm tra bộ dữ liệu team trước khi khóa split chính thức.

Script không bao giờ nhận dữ liệu ngoài `origin=team` và không tự đụng dữ liệu
tổng hợp trong `ai/data/` hay `ai/data/synthetic_demo/`.
"""
from __future__ import annotations

import argparse
import csv
import random
import re
import sys
import unicodedata
from collections import Counter
from pathlib import Path

import provenance

AI_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = AI_DIR / "data"
TEAM_DIR = DATA_DIR / "team"

PLACE_FIELDS = [
    "id", "name", "description", "tags", "price_min", "price_max",
    "source", "license", "origin", "created_at",
]
REVIEW_FIELDS = [
    "id", "place_id", "text", "label", "source", "license", "annotator", "origin", "created_at",
]
QUERY_FIELDS = ["id", "text", "lat", "lng", "origin", "created_at"]
FORM_FIELDS = ["response_id", "place_name", "text", "consent", "created_at"]
ANNOTATION_FIELDS = [
    "id", "text", "label_annotator_a", "label_annotator_b", "note", "origin", "created_at",
]

ALLOWED_TAGS = {
    "di-tich", "bao-tang", "tam-linh", "thien-nhien", "am-thuc", "ca-phe",
    "lang-nghe", "gia-dinh", "check-in", "ve-dem", "mua-sam", "nghe-thuat",
    "kien-truc", "ngoai-troi", "pho-co", "luu-tru",
}
ALLOWED_LABELS = ("positive", "neutral", "negative")
REQUIRED_PLACE_FIELDS = ["id", "name", "description", "tags", "source", "license", "origin", "created_at"]
REQUIRED_REVIEW_FIELDS = [
    "id", "place_id", "text", "label", "source", "license", "annotator", "origin", "created_at",
]
REQUIRED_QUERY_FIELDS = ["id", "text", "lat", "lng", "origin", "created_at"]
REQUIRED_FORM_FIELDS = ["response_id", "place_name", "text", "consent"]
ANNOTATION_SAMPLE_SIZE = 200
MIN_PLACES, MAX_PLACES = 30, 50
MIN_REVIEWS, MAX_REVIEWS = 1000, 2000
MAX_CLASS_SHARE = 0.20  # mỗi lớp phải chiếm tối thiểu 20%
MIN_QUERIES, MAX_QUERIES = 50, 100

TRUE_CONSENT = {
    "true", "yes", "1", "co", "dong y", "x", "checked", "tick",
    "toi dong y va muon tiep tuc tra loi",
}
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
# Số Việt Nam 10 chữ số (0 + 9 số) hoặc +84 + 9 số, cho phép khoảng trắng/chấm/gạch.
PHONE_RE = re.compile(r"(?<!\d)(?:\+?84|0)(?:[ .-]?\d){9}(?!\d)")


def normalize_key(text: str) -> str:
    """Chuẩn hóa tên để ghép/so trùng: bỏ dấu, chữ thường, bỏ ký tự đặc biệt."""
    raw = str(text or "").replace("đ", "d").replace("Đ", "D")
    plain = "".join(
        char for char in unicodedata.normalize("NFD", raw)
        if unicodedata.category(char) != "Mn"
    )
    cleaned = re.sub(r"[^a-z0-9\s]", " ", plain.lower())
    return " ".join(cleaned.split())


def _read_csv(path: Path) -> tuple[list[str], list[dict[str, str]]]:
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        return list(reader.fieldnames or []), list(reader)


def _write_csv(path: Path, fields: list[str], rows: list[dict[str, object]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)


def _has_pii(text: str) -> bool:
    return bool(EMAIL_RE.search(text) or PHONE_RE.search(text))


def _is_true_consent(value: str) -> bool:
    return normalize_key(value) in TRUE_CONSENT


def _price_error(price_min: object, price_max: object) -> str | None:
    """Kiểm tra cặp giá VNĐ tùy chọn; trả về thông báo lỗi hoặc None."""
    min_text = str(price_min or "").strip()
    max_text = str(price_max or "").strip()
    if bool(min_text) != bool(max_text):
        return "Giá tối thiểu và giá tối đa phải có đủ cả hai hoặc để trống cả hai"
    if not min_text and not max_text:
        return None
    for label, text in (("Giá tối thiểu", min_text), ("Giá tối đa", max_text)):
        if not re.fullmatch(r"[0-9]+", text):
            return f"{label} phải là số nguyên không âm"
        if int(text) > 2147483647:
            return f"{label} phải là số nguyên không âm trong giới hạn cho phép"
    if int(min_text) > int(max_text):
        return "Giá tối thiểu không được lớn hơn giá tối đa"
    return None


def load_team_places(path: Path) -> list[dict[str, str]]:
    """Đọc và kiểm tra danh sách địa điểm team."""
    if not path.exists():
        raise ValueError(f"Không tìm thấy file địa điểm: {path}")
    fields, rows = _read_csv(path)
    missing_columns = [field for field in REQUIRED_PLACE_FIELDS if field not in fields]
    if missing_columns:
        raise ValueError(f"{path.name}: thiếu cột {', '.join(missing_columns)}")

    places: list[dict[str, str]] = []
    seen_ids: set[str] = set()
    seen_names: set[str] = set()
    for line, row in enumerate(rows, start=2):
        clean = {field: (row.get(field) or "").strip() for field in PLACE_FIELDS}
        if clean["origin"] != "team":
            raise ValueError(
                f"{path.name} dòng {line}: chỉ nhận địa điểm origin=team "
                f"(gặp {clean['origin']!r})"
            )
        missing = [field for field in REQUIRED_PLACE_FIELDS if not clean[field]]
        if missing:
            raise ValueError(f"{path.name} dòng {line}: thiếu {', '.join(missing)}")
        tags = [tag.strip() for tag in clean["tags"].split(";") if tag.strip()]
        if not tags:
            raise ValueError(f"{path.name} dòng {line}: cần ít nhất một thẻ")
        invalid_tags = [tag for tag in tags if tag not in ALLOWED_TAGS]
        if invalid_tags:
            raise ValueError(
                f"{path.name} dòng {line}: thẻ không hợp lệ {', '.join(invalid_tags)}"
            )
        price_error = _price_error(clean["price_min"], clean["price_max"])
        if price_error:
            raise ValueError(f"{path.name} dòng {line}: {price_error}")
        name_key = normalize_key(clean["name"])
        if clean["id"] in seen_ids:
            raise ValueError(f"{path.name} dòng {line}: trùng id {clean['id']!r}")
        if name_key in seen_names:
            raise ValueError(f"{path.name} dòng {line}: trùng tên địa điểm {clean['name']!r}")
        seen_ids.add(clean["id"])
        seen_names.add(name_key)
        places.append(clean)

    if not places:
        raise ValueError(f"{path.name}: chưa có địa điểm team nào")
    return places


def import_responses(
    places_path: Path,
    responses_path: Path,
    out_path: Path,
    license_value: str = "unknown",
    created_at: str | None = None,
) -> dict[str, object]:
    """Chuyển phản hồi biểu mẫu thành bản nháp đánh giá team chưa gán nhãn."""
    places = load_team_places(places_path)
    by_name = {normalize_key(place["name"]): place["id"] for place in places}
    if not responses_path.exists():
        raise ValueError(f"Không tìm thấy file phản hồi: {responses_path}")
    fields, rows = _read_csv(responses_path)
    missing_columns = [field for field in REQUIRED_FORM_FIELDS if field not in fields]
    if missing_columns:
        raise ValueError(f"{responses_path.name}: thiếu cột {', '.join(missing_columns)}")

    default_date = created_at or provenance.utc_date()
    license_text = (license_value or "unknown").strip() or "unknown"
    stats: dict[str, int] = {
        "total": 0,
        "imported": 0,
        "skipped_invalid": 0,
        "skipped_consent": 0,
        "skipped_unknown_place": 0,
        "skipped_pii": 0,
        "skipped_duplicate": 0,
    }
    seen_response_ids: set[str] = set()
    seen_reviews: set[tuple[str, str]] = set()
    output_rows: list[dict[str, str]] = []

    for row in rows:
        stats["total"] += 1
        response_id = (row.get("response_id") or "").strip()
        place_name = (row.get("place_name") or "").strip()
        text = (row.get("text") or "").strip()
        consent = (row.get("consent") or "").strip()
        if not response_id or not place_name or not text:
            stats["skipped_invalid"] += 1
            continue
        if response_id in seen_response_ids:
            stats["skipped_duplicate"] += 1
            continue
        if not _is_true_consent(consent):
            stats["skipped_consent"] += 1
            continue
        place_id = by_name.get(normalize_key(place_name))
        if place_id is None:
            stats["skipped_unknown_place"] += 1
            continue
        if _has_pii(text):
            stats["skipped_pii"] += 1
            continue
        review_key = (place_id, normalize_key(text))
        if review_key in seen_reviews:
            stats["skipped_duplicate"] += 1
            continue
        seen_response_ids.add(response_id)
        seen_reviews.add(review_key)
        row_date = (row.get("created_at") or "").strip() or default_date
        output_rows.append(
            {
                "id": response_id,
                "place_id": place_id,
                "text": text,
                "label": "",
                "source": f"team:form:{response_id}",
                "license": license_text,
                "annotator": "",
                "origin": "team",
                "created_at": row_date,
            }
        )
        stats["imported"] += 1

    _write_csv(out_path, REVIEW_FIELDS, output_rows)
    return stats


def make_annotation_sample(
    input_path: Path,
    out_path: Path,
    count: int = ANNOTATION_SAMPLE_SIZE,
    seed: int = 42,
    created_at: str | None = None,
) -> dict[str, object]:
    """Chọn mẫu gán nhãn thử từ đánh giá team (chỉ nhận origin=team)."""
    if not input_path.exists():
        raise ValueError(f"Không tìm thấy file đánh giá: {input_path}")
    fields, rows = _read_csv(input_path)
    missing_columns = [field for field in ("id", "text", "origin") if field not in fields]
    if missing_columns:
        raise ValueError(f"{input_path.name}: thiếu cột {', '.join(missing_columns)}")

    unique_rows: list[dict[str, str]] = []
    seen_ids: set[str] = set()
    seen_texts: set[str] = set()
    for line, row in enumerate(rows, start=2):
        origin = (row.get("origin") or "").strip()
        if origin != "team":
            raise ValueError(
                f"{input_path.name} dòng {line}: chỉ nhận dữ liệu origin=team "
                f"(gặp {origin!r})"
            )
        review_id = (row.get("id") or "").strip()
        text = (row.get("text") or "").strip()
        if not review_id or not text:
            raise ValueError(f"{input_path.name} dòng {line}: thiếu id hoặc text")
        text_key = normalize_key(text)
        if review_id in seen_ids or text_key in seen_texts:
            continue
        seen_ids.add(review_id)
        seen_texts.add(text_key)
        unique_rows.append({"id": review_id, "text": text})

    if len(unique_rows) < count:
        raise ValueError(
            f"Cần {count} mẫu gán nhãn nhưng chỉ có {len(unique_rows)} đánh giá team hợp lệ."
        )

    date_text = created_at or provenance.utc_date()
    chosen = random.Random(seed).sample(unique_rows, count)
    output_rows = [
        {
            "id": row["id"],
            "text": row["text"],
            "label_annotator_a": "",
            "label_annotator_b": "",
            "note": "",
            "origin": "team",
            "created_at": date_text,
        }
        for row in chosen
    ]
    _write_csv(out_path, ANNOTATION_FIELDS, output_rows)
    return {"sample_size": len(output_rows), "candidates": len(unique_rows), "seed": seed}


def check_team_data(
    data_dir: Path,
    sources_path: Path | None = None,
) -> tuple[list[str], dict[str, object]]:
    """Kiểm tra bộ dữ liệu team trước khi đưa vào `ai/data/` chính thức."""
    errors: list[str] = []
    summary: dict[str, object] = {
        "places": 0,
        "reviews": 0,
        "queries": 0,
        "class_counts": {label: 0 for label in ALLOWED_LABELS},
        "queries_with_location": 0,
    }
    sources = sources_path or provenance.DEFAULT_SOURCES_PATH
    try:
        provenance.ensure_sources_covered(["team"], sources)
    except provenance.ProvenanceError as exc:
        errors.append(str(exc))

    # --- places.csv ---
    places_path = data_dir / "places.csv"
    place_ids: set[str] = set()
    if not places_path.exists():
        errors.append(f"Thiếu file {places_path.name} trong {data_dir}.")
    else:
        fields, rows = _read_csv(places_path)
        summary["places"] = len(rows)
        missing_columns = [field for field in REQUIRED_PLACE_FIELDS if field not in fields]
        if missing_columns:
            errors.append(f"places.csv: thiếu cột {', '.join(missing_columns)}.")
        else:
            origins = Counter((row.get("origin") or "").strip() for row in rows)
            if set(origins) != {"team"}:
                errors.append(
                    "places.csv: mọi dòng phải có origin=team; "
                    f"hiện có {dict(origins)}."
                )
            if not MIN_PLACES <= len(rows) <= MAX_PLACES:
                errors.append(
                    f"Số địa điểm phải từ {MIN_PLACES} đến {MAX_PLACES} (hiện có {len(rows)})."
                )
            seen_names: set[str] = set()
            for line, row in enumerate(rows, start=2):
                row_id = (row.get("id") or "").strip()
                missing = [
                    field for field in REQUIRED_PLACE_FIELDS
                    if not (row.get(field) or "").strip()
                ]
                if missing:
                    errors.append(f"places.csv dòng {line}: thiếu {', '.join(missing)}.")
                    continue
                if row_id in place_ids:
                    errors.append(f"places.csv dòng {line}: trùng id {row_id!r}.")
                place_ids.add(row_id)
                name_key = normalize_key(row["name"])
                if name_key in seen_names:
                    errors.append(f"places.csv dòng {line}: trùng tên địa điểm.")
                seen_names.add(name_key)
                tags = [tag.strip() for tag in row["tags"].split(";") if tag.strip()]
                bad_tags = [tag for tag in tags if tag not in ALLOWED_TAGS]
                if bad_tags:
                    errors.append(
                        f"places.csv dòng {line}: thẻ không hợp lệ {', '.join(bad_tags)}."
                    )
                price_error = _price_error(row.get("price_min"), row.get("price_max"))
                if price_error:
                    errors.append(f"places.csv dòng {line}: {price_error}.")
                if _has_pii(" ".join((row.get(field) or "") for field in ("name", "description"))):
                    errors.append(
                        f"places.csv dòng {line}: phát hiện thông tin cá nhân (email/số điện thoại)."
                    )

    # --- reviews.csv ---
    reviews_path = data_dir / "reviews.csv"
    class_counts = {label: 0 for label in ALLOWED_LABELS}
    if not reviews_path.exists():
        errors.append(f"Thiếu file {reviews_path.name} trong {data_dir}.")
    else:
        fields, rows = _read_csv(reviews_path)
        summary["reviews"] = len(rows)
        missing_columns = [field for field in REQUIRED_REVIEW_FIELDS if field not in fields]
        if missing_columns:
            errors.append(f"reviews.csv: thiếu cột {', '.join(missing_columns)}.")
        else:
            origins = Counter((row.get("origin") or "").strip() for row in rows)
            if set(origins) != {"team"}:
                errors.append(
                    "reviews.csv: mọi dòng phải có origin=team; "
                    f"hiện có {dict(origins)}."
                )
            if not MIN_REVIEWS <= len(rows) <= MAX_REVIEWS:
                errors.append(
                    f"Số đánh giá phải từ {MIN_REVIEWS} đến {MAX_REVIEWS} (hiện có {len(rows)})."
                )
            seen_ids: set[str] = set()
            seen_reviews: set[tuple[str, str]] = set()
            for line, row in enumerate(rows, start=2):
                clean = {field: (row.get(field) or "").strip() for field in REVIEW_FIELDS}
                missing = [field for field in REQUIRED_REVIEW_FIELDS if not clean[field]]
                if missing:
                    errors.append(f"reviews.csv dòng {line}: thiếu {', '.join(missing)}.")
                    continue
                if clean["id"] in seen_ids:
                    errors.append(f"reviews.csv dòng {line}: trùng id {clean['id']!r}.")
                seen_ids.add(clean["id"])
                if place_ids and clean["place_id"] not in place_ids:
                    errors.append(
                        f"reviews.csv dòng {line}: place_id {clean['place_id']!r} "
                        "không có trong places.csv."
                    )
                label = clean["label"].lower()
                if label not in ALLOWED_LABELS:
                    errors.append(
                        f"reviews.csv dòng {line}: nhãn không hợp lệ {clean['label']!r}."
                    )
                else:
                    class_counts[label] += 1
                if normalize_key(clean["annotator"]) == "synthetic demo":
                    errors.append(
                        f"reviews.csv dòng {line}: annotator không được là dữ liệu tổng hợp."
                    )
                if _has_pii(clean["text"]):
                    errors.append(
                        f"reviews.csv dòng {line}: phát hiện thông tin cá nhân "
                        "(email/số điện thoại)."
                    )
                review_key = (clean["place_id"], normalize_key(clean["text"]))
                if review_key in seen_reviews:
                    errors.append(f"reviews.csv dòng {line}: trùng nội dung đánh giá.")
                seen_reviews.add(review_key)

            if rows:
                for label in ALLOWED_LABELS:
                    share = class_counts[label] / len(rows)
                    if share < MAX_CLASS_SHARE:
                        errors.append(
                            f"reviews.csv: lớp {label} chỉ chiếm {share:.1%}, "
                            "dưới 20% (mỗi lớp cần tối thiểu 20%)."
                        )
        summary["class_counts"] = class_counts

    # --- queries.csv ---
    queries_path = data_dir / "queries.csv"
    if not queries_path.exists():
        errors.append(f"Thiếu file {queries_path.name} trong {data_dir}.")
    else:
        fields, rows = _read_csv(queries_path)
        summary["queries"] = len(rows)
        missing_columns = [field for field in REQUIRED_QUERY_FIELDS if field not in fields]
        if missing_columns:
            errors.append(f"queries.csv: thiếu cột {', '.join(missing_columns)}.")
        else:
            origins = Counter((row.get("origin") or "").strip() for row in rows)
            if set(origins) != {"team"}:
                errors.append(
                    "queries.csv: mọi dòng phải có origin=team; "
                    f"hiện có {dict(origins)}."
                )
            if not MIN_QUERIES <= len(rows) <= MAX_QUERIES:
                errors.append(
                    f"Số truy vấn phải từ {MIN_QUERIES} đến {MAX_QUERIES} (hiện có {len(rows)})."
                )
            seen_ids = set()
            with_location = 0
            for line, row in enumerate(rows, start=2):
                clean = {field: (row.get(field) or "").strip() for field in QUERY_FIELDS}
                missing = [field for field in ("id", "text", "origin", "created_at") if not clean[field]]
                if missing:
                    errors.append(f"queries.csv dòng {line}: thiếu {', '.join(missing)}.")
                    continue
                if clean["id"] in seen_ids:
                    errors.append(f"queries.csv dòng {line}: trùng id {clean['id']!r}.")
                seen_ids.add(clean["id"])
                if _has_pii(clean["text"]):
                    errors.append(
                        f"queries.csv dòng {line}: phát hiện thông tin cá nhân "
                        "(email/số điện thoại)."
                    )
                lat_text, lng_text = clean["lat"], clean["lng"]
                if bool(lat_text) != bool(lng_text):
                    errors.append(
                        f"queries.csv dòng {line}: phải có đủ cả lat và lng hoặc để trống cả hai."
                    )
                    continue
                if lat_text and lng_text:
                    try:
                        lat, lng = float(lat_text), float(lng_text)
                    except ValueError:
                        errors.append(f"queries.csv dòng {line}: lat/lng không phải số.")
                        continue
                    if not (-90 <= lat <= 90 and -180 <= lng <= 180):
                        errors.append(f"queries.csv dòng {line}: lat/lng ngoài miền hợp lệ.")
                        continue
                    with_location += 1
            if rows and with_location == 0:
                errors.append("queries.csv: cần ít nhất một truy vấn có tọa độ lat/lng.")
            summary["queries_with_location"] = with_location

    return errors, summary


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Công cụ tạo dữ liệu AI tự thu (origin=team).")
    subparsers = parser.add_subparsers(dest="command", required=True)

    import_cmd = subparsers.add_parser("import-reviews", help="Chuyển phản hồi biểu mẫu thành bản nháp đánh giá.")
    import_cmd.add_argument("--places", type=Path, default=TEAM_DIR / "places.csv")
    import_cmd.add_argument("--responses", type=Path, default=TEAM_DIR / "form_responses.csv")
    import_cmd.add_argument("--out", type=Path, default=TEAM_DIR / "reviews_draft.csv")
    import_cmd.add_argument("--license", dest="license_value", default="unknown")
    import_cmd.add_argument("--force", action="store_true", help="Cho phép ghi đè file đích đã tồn tại.")

    annotation_cmd = subparsers.add_parser("make-annotation", help="Tạo mẫu gán nhãn thử từ đánh giá team.")
    annotation_cmd.add_argument("--input", type=Path, default=TEAM_DIR / "reviews_draft.csv")
    annotation_cmd.add_argument("--out", type=Path, default=TEAM_DIR / "annotation_pilot.csv")
    annotation_cmd.add_argument("--count", type=int, default=ANNOTATION_SAMPLE_SIZE)
    annotation_cmd.add_argument("--seed", type=int, default=42)
    annotation_cmd.add_argument("--force", action="store_true", help="Cho phép ghi đè file đích đã tồn tại.")

    check_cmd = subparsers.add_parser("check", help="Kiểm tra bộ dữ liệu team trước khi khóa split.")
    check_cmd.add_argument("--data-dir", type=Path, default=TEAM_DIR)
    check_cmd.add_argument("--sources-file", type=Path, default=provenance.DEFAULT_SOURCES_PATH)
    return parser


def _guard_output(path: Path, force: bool, action: str) -> bool:
    if path.exists() and not force:
        print(
            f"DỪNG: file đích đã tồn tại ({path}); không ghi đè khi chưa có --force. "
            f"Dùng --force nếu thực sự muốn {action}."
        )
        return False
    return True


def main(argv: list[str] | None = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    parser = _build_parser()
    args = parser.parse_args(argv)

    if args.command == "import-reviews":
        if not _guard_output(args.out, args.force, "ghi đè bản nháp"):
            return 2
        try:
            stats = import_responses(
                args.places,
                args.responses,
                args.out,
                license_value=args.license_value,
            )
        except ValueError as exc:
            print(f"DỪNG: {exc}")
            return 2
        print(
            f"Nguồn dữ liệu: origin=team | Đã nhập {stats['imported']}/{stats['total']} phản hồi "
            f"vào {args.out}."
        )
        print(
            "Bỏ qua: không đồng ý "
            f"{stats['skipped_consent']}, địa điểm lạ {stats['skipped_unknown_place']}, "
            f"PII {stats['skipped_pii']}, trùng {stats['skipped_duplicate']}, "
            f"thiếu dữ liệu {stats['skipped_invalid']}."
        )
        return 0

    if args.command == "make-annotation":
        if not _guard_output(args.out, args.force, "ghi đè file mẫu gán nhãn"):
            return 2
        try:
            summary = make_annotation_sample(
                args.input,
                args.out,
                count=args.count,
                seed=args.seed,
            )
        except ValueError as exc:
            print(f"DỪNG: {exc}")
            return 2
        print(
            f"Nguồn dữ liệu: origin=team | Đã tạo {summary['sample_size']} mẫu gán nhãn "
            f"(seed {summary['seed']}) vào {args.out}."
        )
        return 0

    errors, summary = check_team_data(args.data_dir, args.sources_file)
    if errors:
        print("DỪNG: bộ dữ liệu team chưa sẵn sàng:")
        for error in errors:
            print(f" - {error}")
        return 2
    print(
        "OK: bộ dữ liệu team hợp lệ "
        f"({summary['places']} địa điểm, {summary['reviews']} đánh giá, "
        f"{summary['queries']} truy vấn)."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
