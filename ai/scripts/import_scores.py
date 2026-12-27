#!/usr/bin/env python3
"""Nhập điểm của hai người chấm và tính Precision@5, NDCG@5 cho ablation A–E.

Cách dùng:
    python ai/scripts/import_scores.py

Đọc:
- ai/data/evaluation/hidden_mapping.json
- ai/data/evaluation/scoring_sheet_annotator_a.csv
- ai/data/evaluation/scoring_sheet_annotator_b.csv

Quy ước tính (ghi rõ trong báo cáo):
- Mỗi ứng viên có điểm người A và người B (0, 1, 2); điểm hợp nhất = trung bình hai người.
- Precision@5: trong 5 kết quả đầu của cấu hình, tỷ lệ kết quả có điểm hợp nhất >= 1.
- NDCG@5: gain = điểm hợp nhất (0..2), DCG = sum(gain_i / log2(rank+1)); IDCG lấy từ
  tối đa 5 ứng viên có điểm hợp nhất cao nhất trong tập ứng viên của truy vấn.
- Chỉ báo cáo trên nửa truy vấn sau (`half == "report"`). Nửa đầu chỉ dùng để điều chỉnh
  trọng số (chẩn đoán, không đưa vào bảng báo cáo chính).
- Dừng nếu AI_MOCK=1. Không tự bịa điểm.
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import provenance

AI_DIR = Path(__file__).resolve().parent.parent
EVAL_DIR = AI_DIR / "data" / "evaluation"
REPORTS_DIR = AI_DIR / "reports"
VALID_SCORES = {0.0, 1.0, 2.0}
CONFIGS = ["A", "B", "C", "D", "E"]
CONFIG_LABELS = {
    "A": "A. TF-IDF theo từ khóa",
    "B": "B. Embedding",
    "C": "C. Embedding + thẻ",
    "D": "D. Embedding + thẻ + cảm xúc",
    "E": "E. Embedding + thẻ + cảm xúc + khoảng cách",
}


def setup_stdout() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def check_not_mock() -> None:
    if os.getenv("AI_MOCK") == "1":
        print("DỪNG: AI_MOCK=1. Không tính/ báo cáo chỉ số đánh giá từ mock.")
        raise SystemExit(2)


def read_scores(path: Path) -> tuple[dict[tuple[str, str], float], dict[tuple[str, str], str], list[str], int]:
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle))
    scores: dict[tuple[str, str], float] = {}
    notes: dict[tuple[str, str], str] = {}
    missing: list[str] = []
    invalid = 0
    for row in rows:
        query_id = (row.get("query_id") or "").strip()
        place_id = (row.get("place_id") or "").strip()
        key = (query_id, place_id)
        if not query_id or not place_id:
            invalid += 1
            continue
        raw = (row.get("score") or "").strip()
        if raw == "":
            missing.append(f"truy vấn {query_id} / địa điểm {place_id}")
            continue
        try:
            value = float(raw.replace(",", "."))
        except ValueError:
            invalid += 1
            missing.append(f"truy vấn {query_id} / địa điểm {place_id} (giá trị không phải số: {raw!r})")
            continue
        if value not in VALID_SCORES:
            invalid += 1
            missing.append(f"truy vấn {query_id} / địa điểm {place_id} (điểm {raw!r} ngoài 0/1/2)")
            continue
        scores[key] = value
        notes[key] = (row.get("note") or "").strip()
    return scores, notes, missing, invalid


def dcg(gains: list[float]) -> float:
    return sum(gain / math.log2(rank + 1) for rank, gain in enumerate(gains, start=1))


def data_scope_note(origin: str, query_count: int) -> str:
    if origin in ("synthetic", "mixed"):
        return (
            f"**Phạm vi dữ liệu:** kết quả trên bộ dữ liệu tổng hợp "
            f"({provenance.dataset_label(origin)}) với {query_count} truy vấn trong "
            "`ai/data/queries.csv` do hai người chấm thủ công; "
            "chỉ dùng cho train, validation/test và báo cáo kỹ thuật; "
            "không đại diện cho người dùng thật và không được trình bày như "
            "dữ liệu người dùng thật hay kết quả chính thức trên người dùng thật."
        )
    return (
        f"**Phạm vi dữ liệu:** kết quả trên bộ dữ liệu {provenance.dataset_label(origin).lower()} "
        f"({query_count} truy vấn trong `ai/data/queries.csv`) do hai người chấm thủ công; "
        "cần diễn giải trong phạm vi bộ truy vấn này."
    )


def precision_at_5(ranking: list[str], relevance: dict[str, float]) -> float:
    top5 = ranking[:5]
    if not top5:
        return 0.0
    relevant = sum(1 for place_id in top5 if relevance.get(place_id, 0.0) >= 1.0)
    return relevant / 5.0


def ndcg_at_5(ranking: list[str], relevance: dict[str, float], candidate_ids: list[str]) -> float:
    gains = [relevance.get(place_id, 0.0) for place_id in ranking[:5]]
    ideal = sorted((relevance.get(place_id, 0.0) for place_id in candidate_ids), reverse=True)[:5]
    ideal_dcg = dcg(ideal)
    if ideal_dcg == 0:
        return 0.0
    return dcg(gains) / ideal_dcg


def evaluate(
    queries: dict[str, Any],
    merged: dict[tuple[str, str], float],
    half: str,
) -> dict[str, Any] | None:
    selected = [query_id for query_id, info in queries.items() if info.get("half") == half]
    if not selected:
        return None
    totals: dict[str, dict[str, float]] = {
        config: {"precision_sum": 0.0, "ndcg_sum": 0.0, "queries": 0.0}
        for config in CONFIGS
    }
    for query_id in selected:
        info = queries[query_id]
        candidate_ids = info.get("candidate_ids") or []
        relevance = {
            place_id: merged.get((query_id, place_id))
            for place_id in candidate_ids
            if merged.get((query_id, place_id)) is not None
        }
        for config in CONFIGS:
            ranking = info.get("rankings", {}).get(config) or []
            if not ranking:
                continue
            totals[config]["precision_sum"] += precision_at_5(ranking, relevance)
            totals[config]["ndcg_sum"] += ndcg_at_5(ranking, relevance, candidate_ids)
            totals[config]["queries"] += 1.0

    result: dict[str, Any] = {"query_count": len(selected), "configs": {}}
    for config in CONFIGS:
        block = totals[config]
        count = int(block["queries"])
        result["configs"][config] = {
            "label": CONFIG_LABELS[config],
            "precision_at_5": (block["precision_sum"] / count) if count else None,
            "ndcg_at_5": (block["ndcg_sum"] / count) if count else None,
            "query_count": count,
        }
    return result


def write_incomplete_report(
    reports_dir: Path,
    mapping: dict[str, Any],
    total_rows: int,
    scores_a: dict[tuple[str, str], float],
    scores_b: dict[tuple[str, str], float],
    missing_a: list[str],
    missing_b: list[str],
    invalid_a: int,
    invalid_b: int,
    origin_info: dict[str, Any],
    generated_at: str,
) -> None:
    origin = str(origin_info.get("origin", ""))
    warning = provenance.warning_text(origin)
    lines = [
        "# Báo cáo ablation gợi ý và tìm kiếm",
        "",
        f"Cập nhật lúc {generated_at} bởi `ai/scripts/import_scores.py`.",
        "",
        *provenance.markdown_provenance_block(origin, generated_at),
        f"- Ngày tạo: {generated_at}",
        f"- Dữ liệu: {origin} — {origin_info.get('origin_counts', {})}",
        "",
        "## Trạng thái",
        "",
        "**CHƯA ĐỦ ĐIỂM NGƯỜI CHẤM — chưa tính Precision@5 / NDCG@5 chính thức.**",
        "",
        f"- Tổng số dòng mỗi bảng: {total_rows}.",
        f"- Người A đã chấm: {len(scores_a)}/{total_rows}; còn thiếu/sai: {len(missing_a)} (giá trị không hợp lệ: {invalid_a}).",
        f"- Người B đã chấm: {len(scores_b)}/{total_rows}; còn thiếu/sai: {len(missing_b)} (giá trị không hợp lệ: {invalid_b}).",
        f"- Nguồn dữ liệu: `ai/data/queries.csv` ({len(mapping.get('queries', {}))} truy vấn), "
        f"origin={origin}."
        + (" " + warning if warning else ""),
    ]
    if warning:
        lines.append(f"- Cảnh báo: {warning}")
    lines.extend([
        "",
        "Hướng dẫn: hai người chấm độc lập điền cột `score` (0, 1 hoặc 2) vào "
        "`ai/data/evaluation/scoring_sheet_annotator_a.csv` và "
        "`ai/data/evaluation/scoring_sheet_annotator_b.csv`, rồi chạy lại:",
        "",
        "```bash",
        "python ai/scripts/import_scores.py",
        "```",
        "",
        "Chỉ sau khi đủ 100% dòng của cả hai người mới có bảng ablation chính thức trên nửa truy vấn sau.",
        "",
    ])
    if missing_a[:5] or missing_b[:5]:
        lines.append("Ví dụ dòng còn thiếu:")
        for item in missing_a[:5]:
            lines.append(f"- Người A: {item}")
        for item in missing_b[:5]:
            lines.append(f"- Người B: {item}")
        lines.append("")
    reports_dir.mkdir(parents=True, exist_ok=True)
    (reports_dir / "ablation.md").write_text("\n".join(lines), encoding="utf-8")


def format_metric(value: float | None) -> str:
    return "—" if value is None else f"{value:.3f}"


def main() -> int:
    setup_stdout()
    check_not_mock()

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--eval-dir", type=Path, default=EVAL_DIR)
    parser.add_argument("--reports-dir", type=Path, default=REPORTS_DIR)
    parser.add_argument("--allow-synthetic", action="store_true")
    parser.add_argument("--sources-file", type=Path, default=provenance.DEFAULT_SOURCES_PATH)
    args = parser.parse_args()

    mapping_path = args.eval_dir / "hidden_mapping.json"
    if not mapping_path.exists():
        print("Thiếu ai/data/evaluation/hidden_mapping.json. Chạy trước: python ai/scripts/ablation_eval.py")
        return 2
    mapping = json.loads(mapping_path.read_text(encoding="utf-8"))
    sheet_a = args.eval_dir / "scoring_sheet_annotator_a.csv"
    sheet_b = args.eval_dir / "scoring_sheet_annotator_b.csv"
    if not sheet_a.exists() or not sheet_b.exists():
        print("Thiếu bảng chấm điểm. Chạy trước: python ai/scripts/ablation_eval.py")
        return 2

    generated_at = provenance.utc_now_iso()
    try:
        mapping_origin = provenance.validate_origin(mapping.get("origin"), "hidden_mapping.json")
        counts_a = provenance.read_csv_origins(sheet_a)
        counts_b = provenance.read_csv_origins(sheet_b)
        combined = provenance.combine_origins(counts_a, counts_b, {mapping_origin: 1})
        provenance.ensure_sources_covered(combined.keys(), args.sources_file)
        provenance.guard_not_synthetic(
            combined,
            args.allow_synthetic,
            "hidden_mapping.json / scoring_sheet_annotator_a.csv / scoring_sheet_annotator_b.csv",
        )
    except provenance.ProvenanceError as exc:
        message = str(exc)
        print(message if message.startswith("DỪNG") else f"DỪNG: {message}")
        return 2
    origin_info = provenance.origin_summary(counts_a if counts_a else {mapping_origin: 1})
    origin = str(origin_info["origin"])
    warning = provenance.warning_text(origin)

    scores_a, _notes_a, missing_a, invalid_a = read_scores(sheet_a)
    scores_b, _notes_b, missing_b, invalid_b = read_scores(sheet_b)
    queries: dict[str, Any] = mapping.get("queries", {})
    expected_keys = {
        (query_id, place_id)
        for query_id, info in queries.items()
        for place_id in info.get("candidate_ids", [])
    }
    total_rows = len(expected_keys)

    # Phát hiện khóa không khớp hoặc thiếu so với ánh xạ kín.
    for label, scores in (("A", scores_a), ("B", scores_b)):
        unknown = set(scores) - expected_keys
        if unknown:
            print(f"Bảng người {label} có {len(unknown)} dòng không thuộc hidden_mapping; kiểm tra lại tệp chấm.")
            return 2

    # Các khóa chỉ có điểm một người cũng tính là chưa đủ.
    missing_combined = sorted(expected_keys - (set(scores_a) & set(scores_b)))
    if missing_combined:
        missing_a = sorted(set(missing_a) | {f"truy vấn {q} / địa điểm {p}" for q, p in (expected_keys - set(scores_a))})
        missing_b = sorted(set(missing_b) | {f"truy vấn {q} / địa điểm {p}" for q, p in (expected_keys - set(scores_b))})

    merged: dict[tuple[str, str], float] = {
        key: (scores_a[key] + scores_b[key]) / 2.0
        for key in expected_keys
        if key in scores_a and key in scores_b
    }

    if missing_combined or invalid_a or invalid_b:
        write_incomplete_report(
            args.reports_dir, mapping, total_rows, scores_a, scores_b, missing_a, missing_b,
            invalid_a, invalid_b, origin_info, generated_at,
        )
        print(provenance.format_provenance_line(origin, generated_at))
        print(
            f"CHƯA ĐỦ ĐIỂM: người A {len(scores_a)}/{total_rows}, người B {len(scores_b)}/{total_rows}. "
            "Chưa tính Precision@5/NDCG@5 chính thức."
        )
        print("Đã ghi trạng thái chờ điểm vào ai/reports/ablation.md.")
        return 2

    # Độ đồng thuận giữa hai người chấm.
    keys = sorted(expected_keys)
    exact = sum(1 for key in keys if scores_a[key] == scores_b[key])
    agreement = exact / len(keys) if keys else 0.0
    mean_abs_gap = sum(abs(scores_a[key] - scores_b[key]) for key in keys) / len(keys) if keys else 0.0

    report_half = evaluate(queries, merged, "report")
    tune_half = evaluate(queries, merged, "tune")

    lines = [
        "# Báo cáo ablation gợi ý và tìm kiếm",
        "",
        f"Cập nhật lúc {generated_at} bởi `ai/scripts/import_scores.py`.",
        "",
        provenance.format_provenance_line(origin, generated_at),
        "",
        *provenance.markdown_provenance_block(origin, generated_at),
        "",
        f"> {data_scope_note(origin, len(queries))}",
        "",
        "## Phương pháp chấm",
        "",
        "- Hai người chấm độc lập mỗi ứng viên 0 (không liên quan), 1 (liên quan một phần), 2 (rất phù hợp); "
        "không biết cấu hình nào sinh ra kết quả; không dùng trùng thẻ làm tiêu chí.",
        "- Điểm hợp nhất = trung bình cộng điểm hai người.",
        "- Precision@5 = tỷ lệ kết quả trong top 5 có điểm hợp nhất >= 1.",
        "- NDCG@5: gain = điểm hợp nhất (0–2); DCG = Σ gain / log2(thứ hạng + 1); "
        "IDCG lấy từ tối đa 5 ứng viên có điểm hợp nhất cao nhất trong tập ứng viên của truy vấn.",
        "- Chia nửa: nửa đầu dùng để điều chỉnh trọng số (không báo cáo chính thức); "
        "**bảng dưới đây chỉ tính trên nửa truy vấn sau (chỉ để báo cáo)**.",
        f"- Số dòng chấm mỗi người: {total_rows}/{total_rows}; đồng thuận tuyệt đối: {agreement:.1%}; "
        f"chênh lệch tuyệt đối trung bình: {mean_abs_gap:.3f} điểm.",
        "",
        "## Bảng ablation (nửa truy vấn sau, chỉ báo cáo)",
        "",
        "| Cấu hình | Precision@5 | NDCG@5 | Số truy vấn |",
        "|---|---|---|---|",
    ]
    if report_half:
        for config in CONFIGS:
            block = report_half["configs"][config]
            lines.append(
                f"| {block['label']} | {format_metric(block['precision_at_5'])} | "
                f"{format_metric(block['ndcg_at_5'])} | {block['query_count']} |"
            )
        full = report_half["configs"]["E"]["precision_at_5"]
        lines.append("")
        if full is not None:
            if full >= 0.7:
                lines.append(f"- Mục tiêu Precision@5 >= 0,7 cho cấu hình đầy đủ E: **đạt** ({full:.3f}).")
            else:
                lines.append(f"- Mục tiêu Precision@5 >= 0,7 cho cấu hình đầy đủ E: **chưa đạt** ({full:.3f}); báo cáo đúng kết quả.")
    else:
        lines.append("| — | — | — | 0 |")
    lines.extend([
        "",
        provenance.table_provenance(origin, generated_at),
        "",
        "## Hạn chế",
        "",
        f"- Bộ truy vấn và địa điểm là {provenance.dataset_label(origin)}, cỡ mẫu nhỏ ({len(queries)} truy vấn); "
        f"chỉ {sum(1 for info in queries.values() if info.get('half') == 'report')} truy vấn nằm trong nửa báo cáo.",
        "- Không dùng việc trùng thẻ làm tiêu chí chấm; tuy nhiên tập ứng viên chỉ gồm top 10 hợp nhất nên "
        "điểm số phụ thuộc vào việc cấu hình có đưa được ứng viên tốt vào top 10 hay không.",
        "- Chưa có khảo sát người dùng so sánh danh sách B và E; bước này cần 5–10 người thật và chưa thực hiện.",
        "- Trọng số hiện dùng mặc định từ `docs/ai-spec.md`; chưa điều chỉnh trên nửa đầu vì chỉ có một lượt chấm. "
        "Khi chấm xong, có thể dùng nửa đầu để thử trọng số rồi chấm/đánh giá lại cấu hình trên nửa sau.",
        "",
    ])

    if tune_half:
        lines.append("## Chẩn đoán nửa đầu (chỉnh trọng số — không dùng để báo cáo)")
        lines.append("")
        lines.append("| Cấu hình | Precision@5 | NDCG@5 |")
        lines.append("|---|---|---|")
        for config in CONFIGS:
            block = tune_half["configs"][config]
            lines.append(
                f"| {block['label']} | {format_metric(block['precision_at_5'])} | "
                f"{format_metric(block['ndcg_at_5'])} |"
            )
        lines.append("")
        lines.append(provenance.table_provenance(origin, generated_at))
        lines.append("")

    args.reports_dir.mkdir(parents=True, exist_ok=True)
    (args.reports_dir / "ablation.md").write_text("\n".join(lines), encoding="utf-8")
    result = {
        "generated_at": generated_at,
        "origin": origin,
        "origin_counts": origin_info["origin_counts"],
        "dataset_note": mapping.get("dataset_note", ""),
        "rows_per_annotator": total_rows,
        "annotator_agreement": {
            "exact_agreement": agreement,
            "mean_absolute_difference": mean_abs_gap,
        },
        "report_half": report_half,
        "tune_half_diagnostic_only": tune_half,
    }
    if warning:
        result["warning"] = warning
    (args.reports_dir / "ablation.json").write_text(
        json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8",
    )

    print(provenance.format_provenance_line(origin, generated_at))
    if warning:
        print(f"CẢNH BÁO: {warning}")
    print(f"Đã tính trên nửa báo cáo ({report_half['query_count'] if report_half else 0} truy vấn):")
    if report_half:
        for config in CONFIGS:
            block = report_half["configs"][config]
            print(
                f"  {block['label']}: Precision@5={format_metric(block['precision_at_5'])}, "
                f"NDCG@5={format_metric(block['ndcg_at_5'])}"
            )
    print("Đã ghi: ai/reports/ablation.md, ai/reports/ablation.json")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
