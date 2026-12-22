#!/usr/bin/env python3
"""Làm sạch, khử trùng lặp và chia dữ liệu theo `docs/ai-spec.md`.

- Mỗi dòng phải có nguồn (source), giấy phép (license) và origin hợp lệ.
- Chỉ dữ liệu `team` được chia 70/15/15 (seed 42) theo địa điểm; `val`/`test`
  chỉ chứa `team` và không có địa điểm nào nằm ở hai tập.
- Dữ liệu `public`/`synthetic` chỉ vào `train`; review `public` được để trống
  `place_id`.
- Nếu đã có split team hợp lệ (có cả val và test team) thì giữ tập test/val cũ;
  id team mới chỉ thêm vào train. ID cũ không còn hợp lệ bị lọc bỏ.
- Nếu `val` hoặc `test` rỗng thì dừng rõ ràng, không ghi split.
- Mặc định chỉ ghi split ra thư mục tạm; cần cờ `--freeze` để ghi split chính
  thức vào `ai/data/splits/`.
- Ghi kèm origin, ngày tạo trong từng dòng dữ liệu và trong báo cáo/metadata.
"""
from __future__ import annotations

import argparse
import csv
import json
import random
import sys
import tempfile
import unicodedata
from collections import Counter
from pathlib import Path

import provenance

AI_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DATA_DIR = AI_DIR / "data"
DEFAULT_OUT_DIR = DEFAULT_DATA_DIR / "splits"
SEED = 42
VALID_LABELS = {"positive", "neutral", "negative"}
REQUIRED_PLACE_FIELDS = ["id", "name", "description", "tags", "source", "license", "origin"]
REQUIRED_REVIEW_FIELDS = [
    "id", "place_id", "text", "label", "source", "license", "annotator", "origin",
]
PLACE_FIELDS = REQUIRED_PLACE_FIELDS + ["created_at"]
REVIEW_FIELDS = REQUIRED_REVIEW_FIELDS + ["created_at"]


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFC", text or "")
    return " ".join(text.lower().split())


def read_csv(path: Path) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def write_csv(path: Path, fields: list[str], rows: list[dict[str, str]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)


def validate_and_clean(
    places: list[dict[str, str]],
    reviews: list[dict[str, str]],
    created_at: str,
):
    issues: list[str] = []
    fatal_issues: list[str] = []
    clean_places: list[dict[str, str]] = []
    seen_places: set[tuple[str, str]] = set()
    seen_ids: set[str] = set()

    for index, row in enumerate(places, start=2):
        origin = (row.get("origin") or "").strip()
        if not origin or origin not in provenance.ALLOWED_ORIGINS:
            fatal_issues.append(
                f"places.csv dòng {index}: thiếu hoặc sai origin {origin!r} "
                f"(chỉ nhận {', '.join(provenance.ALLOWED_ORIGINS)})"
            )
            continue
        missing = [field for field in REQUIRED_PLACE_FIELDS if not (row.get(field) or "").strip()]
        if missing:
            issues.append(f"places.csv dòng {index}: thiếu {', '.join(missing)}")
            continue
        key = (normalize(row["name"]), normalize(row["description"]))
        if row["id"] in seen_ids or key in seen_places:
            continue
        seen_ids.add(row["id"])
        seen_places.add(key)
        clean_row = {field: (row.get(field) or "").strip() for field in REQUIRED_PLACE_FIELDS}
        clean_row["created_at"] = (row.get("created_at") or "").strip() or created_at
        clean_places.append(clean_row)

    place_ids = {row["id"] for row in clean_places}
    clean_reviews: list[dict[str, str]] = []
    seen_reviews: set[tuple[str, str]] = set()
    seen_review_ids: set[str] = set()
    for index, row in enumerate(reviews, start=2):
        origin = (row.get("origin") or "").strip()
        if not origin or origin not in provenance.ALLOWED_ORIGINS:
            fatal_issues.append(
                f"reviews.csv dòng {index}: thiếu hoặc sai origin {origin!r} "
                f"(chỉ nhận {', '.join(provenance.ALLOWED_ORIGINS)})"
            )
            continue
        place_id = (row.get("place_id") or "").strip()
        missing = [
            field for field in REQUIRED_REVIEW_FIELDS
            if field != "place_id" and not (row.get(field) or "").strip()
        ]
        if missing:
            issues.append(f"reviews.csv dòng {index}: thiếu {', '.join(missing)}")
            continue
        if row["label"] not in VALID_LABELS:
            issues.append(f"reviews.csv dòng {index}: nhãn không hợp lệ {row['label']}")
            continue
        if not place_id:
            if origin != "public":
                issues.append(
                    f"reviews.csv dòng {index}: thiếu place_id "
                    "(chỉ origin=public được để trống)"
                )
                continue
        elif place_id not in place_ids:
            issues.append(f"reviews.csv dòng {index}: place_id {place_id} không có trong places.csv")
            continue
        key = (place_id, normalize(row["text"]))
        if row["id"] in seen_review_ids or key in seen_reviews:
            continue
        seen_review_ids.add(row["id"])
        seen_reviews.add(key)
        clean_row = {field: (row.get(field) or "").strip() for field in REQUIRED_REVIEW_FIELDS}
        clean_row["place_id"] = place_id
        clean_row["created_at"] = (row.get("created_at") or "").strip() or created_at
        clean_reviews.append(clean_row)

    return clean_places, clean_reviews, issues, fatal_issues


def id_sort_key(value: str) -> tuple[int, object]:
    return (0, int(value)) if value.isdigit() else (1, value)


def _locked_team_split(
    existing_path: Path, team_ids: list[str]
) -> tuple[set[str], set[str], set[str]] | None:
    """Đọc split team cũ nếu cả val và test đều có id team hợp lệ."""
    if not existing_path.exists():
        return None
    try:
        previous = json.loads(existing_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    if not isinstance(previous, dict):
        return None
    team_set = set(team_ids)
    previous_test = {
        str(item) for item in previous.get("test", [])
        if isinstance(item, (str, int)) and str(item) in team_set
    }
    previous_val = {
        str(item) for item in previous.get("val", [])
        if isinstance(item, (str, int)) and str(item) in team_set
    } - previous_test
    # Chỉ coi split cũ là đã có tập test/val team khi cả hai đều hợp lệ.
    if not previous_test or not previous_val:
        return None
    used = previous_test | previous_val
    previous_train = {
        str(item) for item in previous.get("train", [])
        if isinstance(item, (str, int)) and str(item) in team_set
    } - used
    return previous_val, previous_test, previous_train


def split_team_ids(team_ids: list[str], existing_path: Path) -> dict[str, list[str]]:
    all_ids = sorted(set(team_ids), key=id_sort_key)
    team_set = set(all_ids)
    locked = _locked_team_split(existing_path, team_ids)
    if locked is not None:
        previous_val, previous_test, previous_train = locked
        used = previous_test | previous_val
        train = previous_train | (team_set - used)
        return {
            "train": sorted(train, key=id_sort_key),
            "val": sorted(previous_val, key=id_sort_key),
            "test": sorted(previous_test, key=id_sort_key),
        }

    shuffled = all_ids[:]
    random.Random(SEED).shuffle(shuffled)
    total = len(shuffled)
    train_count = int(total * 0.7)
    val_count = int(total * 0.15)
    if total >= 3:
        train_count = max(1, train_count)
        val_count = max(1, val_count)
        if train_count + val_count >= total:
            train_count = total - 2
    return {
        "train": sorted(shuffled[:train_count], key=id_sort_key),
        "val": sorted(shuffled[train_count:train_count + val_count], key=id_sort_key),
        "test": sorted(shuffled[train_count + val_count:], key=id_sort_key),
    }


def split_places(
    clean_places: list[dict[str, str]],
    existing_path: Path,
) -> dict[str, list[str]]:
    team_ids = [row["id"] for row in clean_places if row["origin"] == "team"]
    non_team_ids = [row["id"] for row in clean_places if row["origin"] != "team"]
    team_splits = split_team_ids(team_ids, existing_path)
    train = set(team_splits["train"]) | set(non_team_ids)
    return {
        "train": sorted(train, key=id_sort_key),
        "val": sorted(team_splits["val"], key=id_sort_key),
        "test": sorted(team_splits["test"], key=id_sort_key),
    }


def _is_inside_official_splits(path: Path) -> bool:
    try:
        path.resolve().relative_to(DEFAULT_OUT_DIR.resolve())
        return True
    except ValueError:
        return False


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-dir", type=Path, default=DEFAULT_DATA_DIR)
    parser.add_argument("--out-dir", type=Path, default=None)
    parser.add_argument("--sources-file", type=Path, default=provenance.DEFAULT_SOURCES_PATH)
    parser.add_argument(
        "--freeze",
        action="store_true",
        help="Ghi split chính thức vào thư mục mặc định (ai/data/splits)",
    )
    args = parser.parse_args()

    if args.freeze:
        out_dir = args.out_dir if args.out_dir is not None else DEFAULT_OUT_DIR
    else:
        if args.out_dir is None or _is_inside_official_splits(args.out_dir):
            out_dir = Path(tempfile.mkdtemp(prefix="hanoi-split-"))
        else:
            out_dir = args.out_dir
        print(f"Chưa có --freeze: ghi split ra thư mục tạm: {out_dir}")

    generated_at = provenance.utc_now_iso()
    today = provenance.utc_date()

    places = read_csv(args.data_dir / "places.csv")
    reviews = read_csv(args.data_dir / "reviews.csv")
    clean_places, clean_reviews, issues, fatal_issues = validate_and_clean(places, reviews, today)

    if fatal_issues:
        print("DỪNG: dữ liệu thiếu hoặc sai origin; không ghi split.")
        for issue in fatal_issues[:20]:
            print(" -", issue)
        return 2

    place_counts = provenance.origin_counts(clean_places, "places")
    review_counts = provenance.origin_counts(clean_reviews, "reviews")
    all_counts = provenance.combine_origins(place_counts, review_counts)
    try:
        provenance.ensure_sources_covered(all_counts.keys(), args.sources_file)
    except provenance.ProvenanceError as exc:
        message = str(exc)
        print(message if message.startswith("DỪNG") else f"DỪNG: {message}")
        return 2

    splits_path = out_dir / "split_ids.json"
    team_ids = [row["id"] for row in clean_places if row["origin"] == "team"]
    locked_before = _locked_team_split(splits_path, team_ids) is not None
    # Khi freeze lại: giữ nguyên các review đã nằm trong val/test trước đó; review
    # mới trỏ vào địa điểm đã khóa ở val/test không được thêm vào tập hay đưa vào train.
    previous_review_ids: dict[str, set[str]] = {"val": set(), "test": set()}
    previous_created_at: dict[tuple[str, str], dict[str, str]] = {
        "places": {"val": {}, "test": {}},
        "reviews": {"val": {}, "test": {}},
    }
    if locked_before:
        for kind, filename in (("places", "places"), ("reviews", "reviews")):
            for split_name in ("val", "test"):
                prev_path = out_dir / f"{filename}_{split_name}.csv"
                if prev_path.exists():
                    try:
                        prev_rows = read_csv(prev_path)
                    except (OSError, csv.Error):
                        prev_rows = []
                    previous_created_at[kind][split_name] = {
                        row.get("id", ""): row.get("created_at", "")
                        for row in prev_rows
                        if row.get("id")
                    }
                    if kind == "reviews":
                        previous_review_ids[split_name] = {
                            row["id"] for row in prev_rows if row.get("id")
                        }
    splits = split_places(clean_places, splits_path)

    overlap = (
        (set(splits["train"]) & set(splits["val"]))
        | (set(splits["train"]) & set(splits["test"]))
        | (set(splits["val"]) & set(splits["test"]))
    )
    if overlap:
        print("DỪNG: có địa điểm nằm ở nhiều tập:", sorted(overlap))
        return 2

    if not splits["val"] or not splits["test"]:
        print(
            "DỪNG: tập val hoặc test rỗng. Cần đủ dữ liệu origin=team để chia "
            "70/15/15 (val và test chỉ chứa team); không ghi split."
        )
        return 2

    place_by_id = {row["id"]: row for row in clean_places}
    for split_name in ("val", "test"):
        non_team = sorted(
            place_id for place_id in splits[split_name]
            if place_by_id[place_id]["origin"] != "team"
        )
        if non_team:
            print(
                f"DỪNG: tập {split_name} chỉ được chứa origin=team; "
                f"id không hợp lệ: {', '.join(non_team)}"
            )
            return 2

    place_split = {
        place_id: split_name
        for split_name in ("train", "val", "test")
        for place_id in splits[split_name]
    }

    # Bảo đảm không địa điểm nào ở val/test xuất hiện trong train: review không phải
    # team nhưng gắn place_id của địa điểm team thuộc val/test phải bị loại thay vì
    # đẩy vào train (tránh rò rỉ địa điểm giữa các tập).
    filtered_reviews: list[dict[str, str]] = []
    for row in clean_reviews:
        target_split = place_split.get(row["place_id"]) if row["place_id"] else None
        if row["origin"] != "team" and row["place_id"] and target_split in ("val", "test"):
            issues.append(
                f"reviews.csv id {row['id']}: origin={row['origin']} gắn place_id "
                f"{row['place_id']} thuộc tập {target_split}; loại để tránh rò rỉ địa điểm"
            )
            continue
        if (
            locked_before
            and target_split in ("val", "test")
            and row["id"] not in previous_review_ids[target_split]
        ):
            issues.append(
                f"reviews.csv id {row['id']}: review mới cho địa điểm {row['place_id']} "
                f"thuộc tập {target_split} đã freeze; không thêm vào {target_split} và "
                "không đưa vào train"
            )
            continue
        filtered_reviews.append(row)
    clean_reviews = filtered_reviews

    def review_split(review: dict[str, str]) -> str:
        # Dữ liệu không phải team (kể cả public thiếu place_id) chỉ vào train.
        if review["origin"] != "team" or not review["place_id"]:
            return "train"
        return place_split[review["place_id"]]

    reviews_by_split = {
        split_name: [row for row in clean_reviews if review_split(row) == split_name]
        for split_name in ("train", "val", "test")
    }
    for split_name in ("val", "test"):
        if any(row["origin"] != "team" for row in reviews_by_split[split_name]):
            print(f"DỪNG: tập {split_name} có đánh giá không phải origin=team.")
            return 2

    out_dir.mkdir(parents=True, exist_ok=True)
    def preserve_created_at(
        kind: str, split_name: str, row: dict[str, str]
    ) -> dict[str, str]:
        if kind in ("places", "reviews") and split_name in ("val", "test"):
            old_value = previous_created_at[kind][split_name].get(row["id"])
            if old_value:
                row = dict(row)
                row["created_at"] = old_value
        return row

    for split_name in ("train", "val", "test"):
        ids = set(splits[split_name])
        write_csv(
            out_dir / f"places_{split_name}.csv",
            PLACE_FIELDS,
            [
                preserve_created_at("places", split_name, row)
                for row in clean_places if row["id"] in ids
            ],
        )
        write_csv(
            out_dir / f"reviews_{split_name}.csv",
            REVIEW_FIELDS,
            [
                preserve_created_at("reviews", split_name, row)
                for row in reviews_by_split[split_name]
            ],
        )

    splits_path.write_text(json.dumps(splits, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    place_counts = provenance.origin_counts(clean_places, "places")
    review_counts = provenance.origin_counts(clean_reviews, "reviews")
    all_counts = provenance.combine_origins(place_counts, review_counts)
    summary_origin = provenance.origin_summary(all_counts)
    warning = provenance.warning_text(str(summary_origin["origin"]))
    split_origins: dict[str, dict[str, int]] = {}
    for split_name in ("train", "val", "test"):
        rows = [place_by_id[pid] for pid in splits[split_name]] + reviews_by_split[split_name]
        split_origins[split_name] = dict(sorted(Counter(row["origin"] for row in rows).items()))
    public_without_place_id = sum(
        1 for row in clean_reviews
        if row["origin"] == "public" and not row["place_id"]
    )
    meta = {
        "source": "ai/data/splits/split_ids.json",
        "frozen": bool(args.freeze),
        "origin": summary_origin["origin"],
        "origin_counts": summary_origin["origin_counts"],
        "split_origins": split_origins,
        "test_origins": sorted(split_origins["test"].keys()),
        "public_without_place_id": public_without_place_id,
        "generated_at": generated_at,
    }
    if warning:
        meta["warning"] = warning
    (out_dir / "split_ids.meta.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    summary = {
        "source_rows": {"places": len(places), "reviews": len(reviews)},
        "kept_rows": {"places": len(clean_places), "reviews": len(clean_reviews)},
        "frozen": bool(args.freeze),
        "origin": summary_origin["origin"],
        "origin_counts": summary_origin["origin_counts"],
        "generated_at": generated_at,
        "splits": {
            name: {
                "places": len(splits[name]),
                "reviews": len(reviews_by_split[name]),
            }
            for name in ("train", "val", "test")
        },
        "split_origins": split_origins,
        "test_origins": sorted(split_origins["test"].keys()),
        "public_without_place_id": public_without_place_id,
        "review_labels": dict(Counter(row["label"] for row in clean_reviews)),
        "issues": issues,
        "seed": SEED,
    }
    if warning:
        summary["warning"] = warning
    (out_dir / "split_report.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )

    print(f"Đã làm sạch: {len(clean_places)} địa điểm, {len(clean_reviews)} đánh giá.")
    print(
        "Chia tập: "
        + ", ".join(f"{name}={summary['splits'][name]['places']} địa điểm" for name in ("train", "val", "test"))
        + "."
    )
    print(f"Nguồn dữ liệu: origin={summary['origin']} | Ngày tạo: {generated_at}")
    if issues:
        print(f"Có {len(issues)} cảnh báo dữ liệu:")
        for issue in issues[:20]:
            print(" -", issue)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
