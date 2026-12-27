"""Test nội dung báo cáo theo origin: không hard-code "demo tổng hợp" cho dữ liệu team."""
from __future__ import annotations

import sys
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parents[1] / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import provenance  # noqa: E402


def test_dataset_label_theo_origin():
    assert "tổng hợp" in provenance.dataset_label("synthetic")
    assert "tổng hợp" in provenance.dataset_label("mixed")
    team = provenance.dataset_label("team")
    assert "team" in team and "tổng hợp" not in team
    public = provenance.dataset_label("public")
    assert "public" in public and "tổng hợp" not in public


def make_ablation_info():
    return {
        "query_count": 60,
        "location_query_count": 30,
        "place_count": 44,
        "decided_place_count": 40,
        "tune_count": 30,
        "report_count": 30,
        "tune_ids": ["1", "30"],
        "report_ids": ["31", "60"],
    }


def test_ablation_report_theo_origin_team_va_synthetic(tmp_path: Path):
    import ablation_eval

    team_note = ablation_eval.dataset_note_for("team")
    assert "team" in team_note
    assert "demo tổng hợp" not in team_note
    synthetic_note = ablation_eval.dataset_note_for("synthetic")
    assert "origin=synthetic" in synthetic_note
    assert "tổng hợp" in synthetic_note
    assert "báo cáo kỹ thuật" in synthetic_note
    assert "không phải dữ liệu người dùng thật" in synthetic_note
    mixed_note = ablation_eval.dataset_note_for("mixed")
    assert "origin=mixed" in mixed_note
    assert "tổng hợp" in mixed_note
    assert "báo cáo kỹ thuật" in mixed_note
    assert "không phải dữ liệu người dùng thật" in mixed_note

    team_dir = tmp_path / "team"
    ablation_eval.write_pending_report(
        make_ablation_info(),
        reports_dir=team_dir,
        origin="team",
        generated_at="2026-12-21T10:00:00+00:00",
    )
    team_md = (team_dir / "ablation.md").read_text(encoding="utf-8")
    assert "origin=team" in team_md
    assert "Ngày tạo" in team_md
    assert "demo tổng hợp" not in team_md.lower()
    assert "dữ liệu tổng hợp" not in team_md.lower()

    synthetic_dir = tmp_path / "synthetic"
    ablation_eval.write_pending_report(
        make_ablation_info(),
        reports_dir=synthetic_dir,
        origin="synthetic",
        generated_at="2026-12-21T10:00:00+00:00",
    )
    synthetic_md = (synthetic_dir / "ablation.md").read_text(encoding="utf-8")
    assert "origin=synthetic" in synthetic_md
    assert "tổng hợp" in synthetic_md.lower()
    assert "báo cáo kỹ thuật" in synthetic_md
    assert "không được trình bày như dữ liệu người dùng thật" in synthetic_md


def make_train_summary(origin: str) -> dict:
    return {
        "generated_at": "2026-12-21T10:00:00+00:00",
        "origin": origin,
        "origin_counts": {origin: 10},
        "sentiment": {},
        "tags": {},
        "phobert": {"status": "unavailable", "reason": "test"},
        "data": {
            "reviews_test": 0,
            "places_test": 0,
            "reviews_train": 0,
            "places_train": 0,
            "reviews_val": 0,
            "places_val": 0,
        },
    }


def make_empty_error_report() -> dict:
    return {
        "sentiment": {
            "grouped": {},
            "breakdown": {},
            "both_baselines_wrong": [],
            "groups_order": [],
        },
        "tags": {},
    }


def test_train_eval_report_theo_origin_team_va_synthetic():
    import train_eval

    team_note = train_eval.dataset_note_for("team")
    assert "team" in team_note
    assert "demo tổng hợp" not in team_note.lower()
    synthetic_note = train_eval.dataset_note_for("synthetic")
    assert "origin=synthetic" in synthetic_note
    assert "báo cáo kỹ thuật" in synthetic_note
    assert "không phải dữ liệu người dùng thật" in synthetic_note
    mixed_note = train_eval.dataset_note_for("mixed")
    assert "origin=mixed" in mixed_note
    assert "báo cáo kỹ thuật" in mixed_note
    assert "không phải dữ liệu người dùng thật" in mixed_note

    team_summary = make_train_summary("team")
    team_comparison = train_eval.build_model_comparison_markdown(team_summary)
    assert "origin=team" in team_comparison
    assert "Ngày tạo" in team_comparison or "ngày tạo" in team_comparison
    assert "demo tổng hợp" not in team_comparison.lower()
    assert "tổng hợp" not in team_comparison.lower()

    team_error = train_eval.build_error_analysis_markdown(team_summary, make_empty_error_report())
    assert "origin=team" in team_error
    assert "Ngày tạo" in team_error or "ngày tạo" in team_error
    assert "demo tổng hợp" not in team_error.lower()
    assert "dữ liệu tổng hợp" not in team_error.lower()
    assert "nhãn tổng hợp" not in team_error.lower()
    assert "báo cáo kỹ thuật" not in team_error.lower()

    synthetic_summary = make_train_summary("synthetic")
    synthetic_comparison = train_eval.build_model_comparison_markdown(synthetic_summary)
    assert "origin=synthetic" in synthetic_comparison
    assert "báo cáo kỹ thuật" in synthetic_comparison
    assert "không được trình bày như dữ liệu người dùng thật" in synthetic_comparison
    assert "tổng hợp" in synthetic_comparison.lower()

    synthetic_error = train_eval.build_error_analysis_markdown(
        synthetic_summary, make_empty_error_report()
    )
    assert "origin=synthetic" in synthetic_error
    assert "báo cáo kỹ thuật" in synthetic_error
    assert "không được trình bày như dữ liệu người dùng thật" in synthetic_error
    assert "tổng hợp" in synthetic_error.lower()


def test_import_scores_scope_note_theo_origin():
    import import_scores

    team_note = import_scores.data_scope_note("team", 60)
    assert "team" in team_note
    assert "demo tổng hợp" not in team_note.lower()
    assert "tổng hợp" not in team_note.lower()

    synthetic_note = import_scores.data_scope_note("synthetic", 60)
    assert "origin=synthetic" in synthetic_note
    assert "demo tổng hợp" in synthetic_note.lower()
    assert "báo cáo kỹ thuật" in synthetic_note
    assert "không được trình bày như dữ liệu người dùng thật" in synthetic_note

    mixed_note = import_scores.data_scope_note("mixed", 60)
    assert "origin=mixed" in mixed_note
    assert "tổng hợp" in mixed_note.lower()
    assert "báo cáo kỹ thuật" in mixed_note
    assert "không được trình bày như dữ liệu người dùng thật" in mixed_note
