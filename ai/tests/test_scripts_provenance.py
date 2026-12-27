"""Test quy tắc provenance cho dữ liệu và các script sinh/chia/đánh giá.

Các test dùng thư mục tạm; không ghi đè dữ liệu thật trong `ai/data/` hay `ai/reports/`.
"""
from __future__ import annotations

import csv
import json
import sys
from pathlib import Path
from typing import Any

import pytest

SCRIPTS_DIR = Path(__file__).resolve().parents[1] / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import provenance  # noqa: E402


def write_csv(path: Path, header: list[str], rows: list[dict[str, object]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=header)
        writer.writeheader()
        writer.writerows(rows)


def read_csv(path: Path) -> tuple[list[str], list[dict[str, str]]]:
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        return list(reader.fieldnames or []), list(reader)


def make_places(count: int = 10, origin: str = "synthetic", with_origin: bool = True) -> list[dict[str, object]]:
    rows = []
    for index in range(1, count + 1):
        row: dict[str, object] = {
            "id": str(index),
            "name": f"Địa điểm {index}",
            "description": f"Mô tả địa điểm {index}",
            "tags": "di-tich;pho-co",
            "source": f"test:place:{index}",
            "license": "CC0-1.0",
        }
        if with_origin:
            row["origin"] = origin
        rows.append(row)
    return rows


def make_reviews(count: int, origin: str = "synthetic", with_origin: bool = True) -> list[dict[str, object]]:
    rows = []
    for index in range(1, count + 1):
        row: dict[str, object] = {
            "id": str(index),
            "place_id": str(index),
            "text": f"Đánh giá thử nghiệm {index}",
            "label": "positive",
            "source": f"test:review:{index}",
            "license": "CC0-1.0",
            "annotator": "tester",
        }
        if with_origin:
            row["origin"] = origin
        rows.append(row)
    return rows


# ---------------------------------------------------------------------------
# Helper provenance
# ---------------------------------------------------------------------------


def test_guard_synthetic_khong_co_co_thi_dung_va_bao_ro(capsys):
    with pytest.raises(provenance.ProvenanceError) as excinfo:
        provenance.guard_not_synthetic(
            {"synthetic": 3},
            allow_synthetic=False,
            label="places.csv",
        )

    message = str(excinfo.value)
    assert "origin=synthetic" in message
    assert "--allow-synthetic" in message
    assert "báo cáo kỹ thuật" in message
    assert "places.csv" in message
    assert "DỪNG" in message


def test_guard_synthetic_co_co_thi_cho_qua_va_canh_bao(capsys):
    allowed = provenance.guard_not_synthetic(
        {"synthetic": 3},
        allow_synthetic=True,
        label="places.csv",
    )

    assert allowed is True
    output = capsys.readouterr().out
    assert "origin=synthetic" in output
    assert "--allow-synthetic" in output
    assert "báo cáo kỹ thuật" in output
    assert "không được trình bày như dữ liệu người dùng thật" in output


def test_guard_du_lieu_team_va_public_khong_bi_chan():
    assert provenance.guard_not_synthetic({"team": 5}, allow_synthetic=False, label="x") is False
    assert provenance.guard_not_synthetic({"public": 2, "team": 1}, allow_synthetic=False, label="x") is False


def test_origin_counts_tu_choi_thieu_hoac_sai_origin():
    with pytest.raises(provenance.ProvenanceError, match="thiếu origin"):
        provenance.origin_counts([{"origin": ""}], "places.csv")
    with pytest.raises(provenance.ProvenanceError, match="không hợp lệ"):
        provenance.origin_counts([{"origin": "unknown"}], "places.csv")


def test_origin_summary_tra_origin_va_so_luong():
    summary = provenance.origin_summary({"synthetic": 4, "team": 2})

    assert summary["origin"] == "mixed"
    assert summary["origin_counts"] == {"synthetic": 4, "team": 2}
    assert provenance.origin_summary({"synthetic": 4})["origin"] == "synthetic"


def test_check_sources_md_bao_khi_thieu_muc_nguon(tmp_path: Path):
    sources = tmp_path / "SOURCES.md"
    sources.write_text(
        "# Nguồn dữ liệu\n\n## synthetic-demo\n- origin: synthetic\n",
        encoding="utf-8",
    )

    provenance.ensure_sources_covered({"synthetic"}, sources)
    with pytest.raises(provenance.ProvenanceError, match="team"):
        provenance.ensure_sources_covered({"synthetic", "team"}, sources)


def test_utc_date_va_provenance_line_dung_dinh_dang():
    now = provenance.utc_date()
    assert len(now) == 10 and now[4] == "-" and now[7] == "-"

    line = provenance.table_provenance("synthetic", "2026-12-20T01:02:03+00:00")
    assert "origin=synthetic" in line
    assert "2026-12-20" in line


# ---------------------------------------------------------------------------
# prepare_data.py
# ---------------------------------------------------------------------------


def run_prepare(monkeypatch, data_dir: Path, out_dir: Path, extra: list[str] | None = None) -> int:
    import prepare_data

    argv = [
        "prepare_data.py",
        "--data-dir", str(data_dir),
        "--out-dir", str(out_dir),
    ]
    if extra:
        argv.extend(extra)
    monkeypatch.setattr(sys, "argv", argv)
    return prepare_data.main()


def test_prepare_data_giu_origin_va_ghi_ngay_tao(tmp_path: Path, monkeypatch, capsys):
    # Val/test chỉ chứa origin=team khi có team, hoặc origin=synthetic khi không có
    # team; public luôn chỉ vào train (xem test_split_rules.py).
    data_dir = tmp_path / "data"
    out_dir = tmp_path / "splits"
    write_csv(
        data_dir / "places.csv",
        ["id", "name", "description", "tags", "source", "license", "origin"],
        make_places(origin="team"),
    )
    write_csv(
        data_dir / "reviews.csv",
        ["id", "place_id", "text", "label", "source", "license", "annotator", "origin"],
        make_reviews(10, origin="team"),
    )

    code = run_prepare(monkeypatch, data_dir, out_dir)

    assert code == 0
    for split in ("train", "val", "test"):
        place_header, place_rows = read_csv(out_dir / f"places_{split}.csv")
        review_header, review_rows = read_csv(out_dir / f"reviews_{split}.csv")
        assert "origin" in place_header and "created_at" in place_header
        assert "origin" in review_header and "created_at" in review_header
        assert all(row["origin"] == "team" for row in place_rows)
        assert all(row["origin"] == "team" for row in review_rows)
        assert all(len(row["created_at"]) == 10 for row in place_rows)
        assert all(len(row["created_at"]) == 10 for row in review_rows)

    # Không địa điểm nào nằm ở hai tập.
    split_ids = json.loads((out_dir / "split_ids.json").read_text(encoding="utf-8"))
    sets = {name: set(values) for name, values in split_ids.items()}
    assert not (sets["train"] & sets["val"])
    assert not (sets["train"] & sets["test"])
    assert not (sets["val"] & sets["test"])

    report = json.loads((out_dir / "split_report.json").read_text(encoding="utf-8"))
    assert report["origin"] == "team"
    assert report["origin_counts"] == {"team": 20}
    assert "generated_at" in report

    meta = json.loads((out_dir / "split_ids.meta.json").read_text(encoding="utf-8"))
    assert meta["origin"] == "team"
    assert meta["origin_counts"] == {"team": 20}
    assert "generated_at" in meta


def test_prepare_data_giu_origin_team_va_created_at_da_co(tmp_path: Path, monkeypatch):
    data_dir = tmp_path / "data"
    out_dir = tmp_path / "splits"
    places = make_places(origin="team")
    for row in places:
        row["created_at"] = "2026-12-01"
    write_csv(
        data_dir / "places.csv",
        ["id", "name", "description", "tags", "source", "license", "origin", "created_at"],
        places,
    )
    write_csv(
        data_dir / "reviews.csv",
        ["id", "place_id", "text", "label", "source", "license", "annotator", "origin"],
        make_reviews(10, origin="team"),
    )

    assert run_prepare(monkeypatch, data_dir, out_dir) == 0

    _, place_rows = read_csv(out_dir / "places_train.csv")
    _, all_places = read_csv(out_dir / "places_test.csv")
    assert any(row["origin"] == "team" for row in place_rows + all_places)
    assert all(row["created_at"] == "2026-12-01" for row in place_rows + all_places)
    report = json.loads((out_dir / "split_report.json").read_text(encoding="utf-8"))
    assert report["origin"] == "team"
    assert report["origin_counts"] == {"team": 20}


def test_prepare_data_dung_khi_thieu_origin_va_khong_ghi_split(tmp_path: Path, monkeypatch, capsys):
    data_dir = tmp_path / "data"
    out_dir = tmp_path / "splits"
    write_csv(
        data_dir / "places.csv",
        ["id", "name", "description", "tags", "source", "license"],
        make_places(with_origin=False),
    )
    write_csv(
        data_dir / "reviews.csv",
        ["id", "place_id", "text", "label", "source", "license", "annotator", "origin"],
        make_reviews(10),
    )

    code = run_prepare(monkeypatch, data_dir, out_dir)

    assert code == 2
    assert "origin" in capsys.readouterr().out
    assert list(out_dir.glob("*.csv")) == []


def test_prepare_data_dung_khi_origin_khong_co_trong_sources(tmp_path: Path, monkeypatch, capsys):
    data_dir = tmp_path / "data"
    out_dir = tmp_path / "splits"
    sources = tmp_path / "SOURCES.md"
    sources.write_text("# Nguồn dữ liệu\n", encoding="utf-8")
    write_csv(
        data_dir / "places.csv",
        ["id", "name", "description", "tags", "source", "license", "origin"],
        make_places(),
    )
    write_csv(
        data_dir / "reviews.csv",
        ["id", "place_id", "text", "label", "source", "license", "annotator", "origin"],
        make_reviews(10),
    )

    code = run_prepare(monkeypatch, data_dir, out_dir, ["--sources-file", str(sources)])

    assert code == 2
    output = capsys.readouterr().out
    assert "SOURCES.md" in output or "nguồn" in output.lower()
    assert list(out_dir.glob("*.csv")) == []


# ---------------------------------------------------------------------------
# compute_kappa.py
# ---------------------------------------------------------------------------


def make_annotation_rows(count: int = 1, origin: str | None = "synthetic") -> list[dict[str, object]]:
    rows = []
    for index in range(1, count + 1):
        row: dict[str, object] = {
            "id": str(index),
            "text": f"Đánh giá {index}",
            "label_annotator_a": "positive",
            "label_annotator_b": "positive",
            "note": "",
        }
        if origin is not None:
            row["origin"] = origin
        rows.append(row)
    return rows


def run_kappa(monkeypatch, input_path: Path, extra: list[str] | None = None) -> int:
    import compute_kappa

    argv = ["compute_kappa.py", "--input", str(input_path), "--min-samples", "1"]
    if extra:
        argv.extend(extra)
    monkeypatch.setattr(sys, "argv", argv)
    return compute_kappa.main()


def test_compute_kappa_dung_voi_du_lieu_synthetic_khong_co_co(tmp_path: Path, monkeypatch, capsys):
    input_path = tmp_path / "reviews_to_label.csv"
    write_csv(
        input_path,
        ["id", "text", "label_annotator_a", "label_annotator_b", "note", "origin"],
        make_annotation_rows(3),
    )

    code = run_kappa(monkeypatch, input_path)

    assert code == 2
    output = capsys.readouterr().out
    assert "origin=synthetic" in output
    assert "--allow-synthetic" in output


def test_compute_kappa_chay_voi_co_allow_synthetic_va_in_provenance(tmp_path: Path, monkeypatch, capsys):
    input_path = tmp_path / "reviews_to_label.csv"
    write_csv(
        input_path,
        ["id", "text", "label_annotator_a", "label_annotator_b", "note", "origin"],
        make_annotation_rows(3),
    )

    code = run_kappa(monkeypatch, input_path, ["--allow-synthetic"])

    assert code == 0
    output = capsys.readouterr().out
    assert "origin=synthetic" in output
    assert "Ngày tạo" in output or "ngày tạo" in output


def test_compute_kappa_dung_khi_thieu_origin(tmp_path: Path, monkeypatch, capsys):
    input_path = tmp_path / "reviews_to_label.csv"
    write_csv(
        input_path,
        ["id", "text", "label_annotator_a", "label_annotator_b", "note"],
        make_annotation_rows(2, origin=None),
    )

    code = run_kappa(monkeypatch, input_path, ["--allow-synthetic"])

    assert code == 2
    assert "origin" in capsys.readouterr().out


# ---------------------------------------------------------------------------
# import_scores.py
# ---------------------------------------------------------------------------


def make_ablation_fixture(eval_dir: Path, *, with_origin: bool = True) -> None:
    eval_dir.mkdir(parents=True, exist_ok=True)
    configs = ["A", "B", "C", "D", "E"]
    mapping = {
        "generated_at": "2026-12-20T01:02:03+00:00",
        "dataset_note": "Dữ liệu demo tổng hợp.",
        "configs": configs,
        "queries": {
            "1": {
                "text": "hồ gươm",
                "lat": None,
                "lng": None,
                "half": "report",
                "candidate_ids": ["1", "2"],
                "rankings": {config: ["1", "2"] for config in configs},
            }
        },
    }
    if with_origin:
        mapping["origin"] = "synthetic"
        mapping["origin_counts"] = {"synthetic": 2}
    (eval_dir / "hidden_mapping.json").write_text(
        json.dumps(mapping, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    rows = []
    for query_id, info in mapping["queries"].items():
        for order, place_id in enumerate(info["candidate_ids"], start=1):
            row = {
                "query_id": query_id,
                "query_text": info["text"],
                "item_order": str(order),
                "place_id": place_id,
                "place_name": f"Địa điểm {place_id}",
                "place_description": "Mô tả",
                "score": "2",
                "note": "",
            }
            if with_origin:
                row["origin"] = "synthetic"
                row["created_at"] = "2026-12-20"
            rows.append(row)
    header = [
        "query_id", "query_text", "item_order", "place_id",
        "place_name", "place_description", "score", "note",
    ]
    if with_origin:
        header += ["origin", "created_at"]
    for annotator in ("a", "b"):
        write_csv(eval_dir / f"scoring_sheet_annotator_{annotator}.csv", header, rows)


def run_import_scores(monkeypatch, eval_dir: Path, reports_dir: Path, extra: list[str] | None = None) -> int:
    import import_scores

    argv = [
        "import_scores.py",
        "--eval-dir", str(eval_dir),
        "--reports-dir", str(reports_dir),
    ]
    if extra:
        argv.extend(extra)
    monkeypatch.setattr(sys, "argv", argv)
    return import_scores.main()


def test_import_scores_dung_voi_synthetic_khong_co_co_va_khong_ghi_bao_cao(tmp_path: Path, monkeypatch, capsys):
    eval_dir = tmp_path / "evaluation"
    reports_dir = tmp_path / "reports"
    make_ablation_fixture(eval_dir)

    code = run_import_scores(monkeypatch, eval_dir, reports_dir)

    assert code == 2
    output = capsys.readouterr().out
    assert "origin=synthetic" in output
    assert "--allow-synthetic" in output
    assert not (reports_dir / "ablation.md").exists()
    assert not (reports_dir / "ablation.json").exists()


def test_import_scores_co_allow_synthetic_ghi_bao_cao_co_provenance(tmp_path: Path, monkeypatch, capsys):
    eval_dir = tmp_path / "evaluation"
    reports_dir = tmp_path / "reports"
    make_ablation_fixture(eval_dir)

    code = run_import_scores(monkeypatch, eval_dir, reports_dir, ["--allow-synthetic"])

    assert code == 0
    report_json = json.loads((reports_dir / "ablation.json").read_text(encoding="utf-8"))
    assert report_json["origin"] == "synthetic"
    assert report_json["origin_counts"] == {"synthetic": 2}
    assert "generated_at" in report_json
    assert "warning" in report_json

    report_md = (reports_dir / "ablation.md").read_text(encoding="utf-8")
    assert "origin=synthetic" in report_md
    assert "Ngày tạo" in report_md or "ngày tạo" in report_md
    assert "báo cáo kỹ thuật" in report_md
    assert "không được trình bày như dữ liệu người dùng thật" in report_md
    assert report_md.count("Nguồn dữ liệu:") >= 2

    output = capsys.readouterr().out
    assert "origin=synthetic" in output
    assert "Ngày tạo" in output or "ngày tạo" in output


def test_import_scores_dung_khi_thieu_origin_trong_mapping(tmp_path: Path, monkeypatch, capsys):
    eval_dir = tmp_path / "evaluation"
    reports_dir = tmp_path / "reports"
    make_ablation_fixture(eval_dir, with_origin=False)

    code = run_import_scores(monkeypatch, eval_dir, reports_dir, ["--allow-synthetic"])

    assert code == 2
    assert "origin" in capsys.readouterr().out
    assert not (reports_dir / "ablation.json").exists()


# ---------------------------------------------------------------------------
# ablation_eval.py
# ---------------------------------------------------------------------------


def make_ablation_data(data_dir: Path, *, with_origin: bool = True) -> None:
    places = make_places(count=2)
    for index, row in enumerate(places, start=1):
        row["name"] = f"Địa điểm {index}"
    reviews = make_reviews(2)
    queries = []
    for index in range(1, 51):
        row = {
            "id": str(index),
            "text": f"truy vấn {index}",
            "lat": "",
            "lng": "",
        }
        if with_origin:
            row["origin"] = "synthetic"
            row["created_at"] = "2026-12-20"
        queries.append(row)
    place_header = ["id", "name", "description", "tags", "source", "license"]
    review_header = ["id", "place_id", "text", "label", "source", "license", "annotator"]
    query_header = ["id", "text", "lat", "lng"]
    if with_origin:
        place_header += ["origin", "created_at"]
        review_header += ["origin", "created_at"]
        query_header += ["origin", "created_at"]
    write_csv(data_dir / "places.csv", place_header, places)
    write_csv(data_dir / "reviews.csv", review_header, reviews)
    write_csv(data_dir / "queries.csv", query_header, queries)


def test_ablation_eval_dung_voi_synthetic_khong_co_co_va_khong_ghi(tmp_path: Path, monkeypatch, capsys):
    import ablation_eval

    data_dir = tmp_path / "data"
    eval_dir = tmp_path / "eval"
    reports_dir = tmp_path / "reports"
    artifacts_dir = tmp_path / "artifacts"
    make_ablation_data(data_dir)
    monkeypatch.setattr(
        sys,
        "argv",
        [
            "ablation_eval.py",
            "--data-dir", str(data_dir),
            "--eval-dir", str(eval_dir),
            "--reports-dir", str(reports_dir),
            "--artifacts-dir", str(artifacts_dir),
        ],
    )

    code = ablation_eval.main()

    assert code == 2
    output = capsys.readouterr().out
    assert "origin=synthetic" in output
    assert "--allow-synthetic" in output
    assert not (eval_dir / "hidden_mapping.json").exists()
    assert not (reports_dir / "ablation.md").exists()


def test_ablation_eval_co_allow_synthetic_xuat_du_origin_va_ngay_tao(tmp_path: Path, monkeypatch, capsys):
    import numpy as np
    import ablation_eval

    data_dir = tmp_path / "data"
    eval_dir = tmp_path / "eval"
    reports_dir = tmp_path / "reports"
    artifacts_dir = tmp_path / "artifacts"
    make_ablation_data(data_dir)
    monkeypatch.setattr(ablation_eval, "tfidf_similarities", lambda places, queries: np.ones((len(queries), len(places))))
    monkeypatch.setattr(ablation_eval, "embedding_similarities", lambda places, queries: np.ones((len(queries), len(places))))
    monkeypatch.setattr(ablation_eval, "predict_query_tags", lambda queries, *args, **kwargs: [set() for _ in queries])
    monkeypatch.setattr(
        ablation_eval,
        "place_locations",
        lambda *args, **kwargs: {"1": (21.0, 105.0), "2": (21.0, 105.0)},
    )
    monkeypatch.setattr(
        sys,
        "argv",
        [
            "ablation_eval.py",
            "--data-dir", str(data_dir),
            "--eval-dir", str(eval_dir),
            "--reports-dir", str(reports_dir),
            "--artifacts-dir", str(artifacts_dir),
            "--allow-synthetic",
        ],
    )

    code = ablation_eval.main()

    assert code == 0
    for annotator in ("a", "b"):
        header, rows = read_csv(eval_dir / f"scoring_sheet_annotator_{annotator}.csv")
        assert header[-2:] == ["origin", "created_at"]
        assert rows and all(row["origin"] == "synthetic" for row in rows)
        assert all(len(row["created_at"]) == 10 for row in rows)

    mapping = json.loads((eval_dir / "hidden_mapping.json").read_text(encoding="utf-8"))
    assert mapping["origin"] == "synthetic"
    assert mapping["origin_counts"]["synthetic"] == 54
    assert "generated_at" in mapping

    report_md = (reports_dir / "ablation.md").read_text(encoding="utf-8")
    assert "origin=synthetic" in report_md
    assert "Ngày tạo" in report_md or "ngày tạo" in report_md
    assert "báo cáo kỹ thuật" in report_md
    assert "không được trình bày như dữ liệu người dùng thật" in report_md
    output = capsys.readouterr().out
    assert "origin=synthetic" in output
    assert "Ngày tạo" in output or "ngày tạo" in output


# ---------------------------------------------------------------------------
# train_eval.py
# ---------------------------------------------------------------------------


def make_train_minimal_summary(origin: str = "synthetic") -> dict[str, Any]:
    metric_block = {
        "metrics.macro_f1": {"mean": 0.5, "std": 0.01},
        "metrics.accuracy": {"mean": 0.5, "std": 0.01},
        "metrics.per_class.positive.f1": {"mean": 0.5, "std": 0.01},
        "metrics.per_class.neutral.f1": {"mean": 0.5, "std": 0.01},
        "metrics.per_class.negative.f1": {"mean": 0.5, "std": 0.01},
        "latency_ms_per_sample": {"mean": 1.0, "std": 0.1},
    }
    tag_block = {
        "metrics.macro_f1": {"mean": 0.5, "std": 0.01},
        "metrics.micro_f1": {"mean": 0.5, "std": 0.01},
        "metrics.micro_precision": {"mean": 0.5, "std": 0.01},
        "metrics.micro_recall": {"mean": 0.5, "std": 0.01},
        "metrics.exact_match": {"mean": 0.5, "std": 0.01},
        "latency_ms_per_sample": {"mean": 1.0, "std": 0.1},
    }
    warning = provenance.warning_text(origin)
    summary: dict[str, Any] = {
        "generated_at": "2026-12-20T01:02:03+00:00",
        "origin": origin,
        "origin_counts": {origin: 10},
        "dataset_note": "Dữ liệu demo tổng hợp.",
        "data": {
            "places_train": 4, "places_val": 2, "places_test": 2,
            "reviews_train": 10, "reviews_val": 5, "reviews_test": 5,
        },
        "seeds": [42, 43, 44],
        "phobert": {"status": "unavailable", "model": "vinai/phobert-base", "reason": "test"},
        "sentiment": {
            "lr": {
                "label": "TF-IDF + Logistic Regression",
                "seeds": [{
                    "seed": 42,
                    "metrics": {"confusion_matrix": [[1, 0, 0], [0, 1, 0], [0, 0, 1]], "confusion_labels": ["negative", "neutral", "positive"]},
                }],
                "aggregate": metric_block,
            }
        },
        "tags": {
            "lr": {
                "label": "TF-IDF + Logistic Regression (OvR)",
                "labels": ["di-tich"],
                "seeds": [{
                    "seed": 42,
                    "metrics": {"per_tag": {"di-tich": {"f1": 0.5, "support": 2}}},
                }],
                "aggregate": tag_block,
            }
        },
    }
    if warning:
        summary["warning"] = warning
    return summary


def test_train_eval_dung_voi_synthetic_khong_co_co_va_khong_chay_buoc_sau(tmp_path: Path, monkeypatch, capsys):
    import train_eval

    data_dir = tmp_path / "data"
    splits_dir = tmp_path / "splits"
    reports_dir = tmp_path / "reports"
    artifacts_dir = tmp_path / "artifacts"
    write_csv(
        data_dir / "places.csv",
        ["id", "name", "description", "tags", "source", "license", "origin"],
        make_places(count=2),
    )
    write_csv(
        data_dir / "reviews.csv",
        ["id", "place_id", "text", "label", "source", "license", "annotator", "origin"],
        make_reviews(2),
    )
    calls: list[object] = []
    monkeypatch.setattr(train_eval, "DATA_DIR", data_dir)
    monkeypatch.setattr(train_eval, "SPLITS_DIR", splits_dir)
    monkeypatch.setattr(train_eval, "REPORTS_DIR", reports_dir)
    monkeypatch.setattr(train_eval, "ARTIFACTS_DIR", artifacts_dir)
    monkeypatch.setattr(train_eval.subprocess, "run", lambda *a, **k: calls.append(a))
    monkeypatch.setattr(sys, "argv", ["train_eval.py"])

    code = train_eval.main()

    assert code == 2
    output = capsys.readouterr().out
    assert "origin=synthetic" in output
    assert "--allow-synthetic" in output
    assert calls == []
    assert not reports_dir.exists()
    assert not artifacts_dir.exists()
    assert not splits_dir.exists()


def test_train_eval_dung_khi_thieu_origin(tmp_path: Path, monkeypatch, capsys):
    import train_eval

    data_dir = tmp_path / "data"
    splits_dir = tmp_path / "splits"
    reports_dir = tmp_path / "reports"
    artifacts_dir = tmp_path / "artifacts"
    write_csv(
        data_dir / "places.csv",
        ["id", "name", "description", "tags", "source", "license"],
        make_places(count=2, with_origin=False),
    )
    write_csv(
        data_dir / "reviews.csv",
        ["id", "place_id", "text", "label", "source", "license", "annotator", "origin"],
        make_reviews(2),
    )
    monkeypatch.setattr(train_eval, "DATA_DIR", data_dir)
    monkeypatch.setattr(train_eval, "SPLITS_DIR", splits_dir)
    monkeypatch.setattr(train_eval, "REPORTS_DIR", reports_dir)
    monkeypatch.setattr(train_eval, "ARTIFACTS_DIR", artifacts_dir)
    monkeypatch.setattr(sys, "argv", ["train_eval.py", "--allow-synthetic"])

    code = train_eval.main()

    assert code == 2
    assert "origin" in capsys.readouterr().out
    assert not reports_dir.exists()
    assert not artifacts_dir.exists()


def test_train_eval_metadata_va_builder_bao_cao_co_provenance_va_canh_bao():
    import train_eval

    summary = make_train_minimal_summary()
    comparison = train_eval.build_model_comparison_markdown(summary)
    assert "origin=synthetic" in comparison
    assert "Ngày tạo" in comparison or "ngày tạo" in comparison
    assert "báo cáo kỹ thuật" in comparison
    assert "không được trình bày như dữ liệu người dùng thật" in comparison
    assert comparison.count("Nguồn dữ liệu:") >= 2

    error_report = {
        "sentiment": {"grouped": {}, "breakdown": {}, "both_baselines_wrong": [], "groups_order": []},
        "tags": {},
    }
    error_md = train_eval.build_error_analysis_markdown(summary, error_report)
    assert "origin=synthetic" in error_md
    assert "Ngày tạo" in error_md or "ngày tạo" in error_md
    assert "báo cáo kỹ thuật" in error_md
    assert "không được trình bày như dữ liệu người dùng thật" in error_md

    metadata = train_eval.build_artifact_metadata(
        summary,
        algorithm="logistic_regression",
        seed=42,
        data_info=summary["data"],
    )
    assert metadata["origin"] == "synthetic"
    assert metadata["origin_counts"] == {"synthetic": 10}
    assert metadata["generated_at"] == summary["generated_at"]
    assert "warning" in metadata


def test_train_eval_dung_khi_nguon_khong_co_trong_sources(tmp_path: Path, monkeypatch, capsys):
    import train_eval

    data_dir = tmp_path / "data"
    reports_dir = tmp_path / "reports"
    artifacts_dir = tmp_path / "artifacts"
    sources = tmp_path / "SOURCES.md"
    sources.write_text("# Nguồn dữ liệu\n", encoding="utf-8")
    write_csv(
        data_dir / "places.csv",
        ["id", "name", "description", "tags", "source", "license", "origin"],
        make_places(count=2),
    )
    write_csv(
        data_dir / "reviews.csv",
        ["id", "place_id", "text", "label", "source", "license", "annotator", "origin"],
        make_reviews(2),
    )
    monkeypatch.setattr(train_eval, "DATA_DIR", data_dir)
    monkeypatch.setattr(train_eval, "SPLITS_DIR", tmp_path / "splits")
    monkeypatch.setattr(train_eval, "REPORTS_DIR", reports_dir)
    monkeypatch.setattr(train_eval, "ARTIFACTS_DIR", artifacts_dir)
    monkeypatch.setattr(
        sys, "argv",
        ["train_eval.py", "--allow-synthetic", "--sources-file", str(sources)],
    )

    code = train_eval.main()

    assert code == 2
    assert "nguồn" in capsys.readouterr().out.lower()
    assert not reports_dir.exists()
