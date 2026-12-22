#!/usr/bin/env python3
"""Tính Cohen's kappa cho hai người gán nhãn cảm xúc.

Cách dùng:
  python ai/scripts/compute_kappa.py --input ai/data/annotation/reviews_to_label.csv

Tệp đầu vào cần các cột: label_annotator_a, label_annotator_b
(giá trị positive|neutral|negative) và origin. Chỉ tính trên các dòng đã điền đủ cả hai.
Dừng nếu dữ liệu có origin=synthetic, trừ khi có --allow-synthetic.
"""
from __future__ import annotations

import argparse
import csv
import sys
from collections import Counter
from pathlib import Path

import provenance

LABELS = {"positive", "neutral", "negative"}


def cohen_kappa(first: list[str], second: list[str]) -> float:
    if not first:
        raise ValueError("Chưa có dòng nào được gán nhãn bởi cả hai người")
    total = len(first)
    observed = sum(1 for a, b in zip(first, second) if a == b) / total
    count_a = Counter(first)
    count_b = Counter(second)
    expected = sum((count_a[label] / total) * (count_b[label] / total) for label in LABELS)
    if expected == 1:
        return 1.0
    return (observed - expected) / (1 - expected)


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--input",
        type=Path,
        default=Path(__file__).resolve().parent.parent / "data" / "annotation" / "reviews_to_label.csv",
    )
    parser.add_argument("--min-samples", type=int, default=200)
    parser.add_argument("--min-kappa", type=float, default=0.7)
    parser.add_argument("--allow-synthetic", action="store_true")
    parser.add_argument("--sources-file", type=Path, default=provenance.DEFAULT_SOURCES_PATH)
    args = parser.parse_args()

    with args.input.open("r", encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle))

    try:
        counts = provenance.origin_counts(rows, args.input.name)
        provenance.ensure_sources_covered(counts.keys(), args.sources_file)
        provenance.guard_not_synthetic(counts, args.allow_synthetic, args.input.name)
    except provenance.ProvenanceError as exc:
        message = str(exc)
        print(message if message.startswith("DỪNG") else f"DỪNG: {message}")
        return 2

    first: list[str] = []
    second: list[str] = []
    invalid = 0
    for row in rows:
        a = (row.get("label_annotator_a") or "").strip().lower()
        b = (row.get("label_annotator_b") or "").strip().lower()
        if not a or not b:
            continue
        if a not in LABELS or b not in LABELS:
            invalid += 1
            continue
        first.append(a)
        second.append(b)

    summary = provenance.origin_summary(counts)
    print(provenance.format_provenance_line(str(summary["origin"]), provenance.utc_now_iso()))
    print(f"Tổng số dòng: {len(rows)}; đã gán bởi cả hai: {len(first)}; dòng nhãn sai: {invalid}")
    if len(first) < args.min_samples:
        print(
            f"CHƯA ĐỦ: cần tối thiểu {args.min_samples} dòng được hai người gán nhãn "
            "trước khi dùng dữ liệu để báo cáo chính thức."
        )
        return 2
    kappa = cohen_kappa(first, second)
    agreement = sum(1 for a, b in zip(first, second) if a == b) / len(first)
    print(f"Đồng thuận thô: {agreement:.4f}")
    print(f"Cohen's kappa: {kappa:.4f}")
    if kappa < args.min_kappa:
        print(f"CHƯA ĐẠT: kappa dưới {args.min_kappa}.")
        return 1
    print(f"ĐẠT: kappa >= {args.min_kappa}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
