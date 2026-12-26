"""Test chẩn đoán khi prepare_data.py thất bại trong train_eval.py."""
from __future__ import annotations

import csv
import subprocess
import sys
from pathlib import Path

import pytest

SCRIPTS_DIR = Path(__file__).resolve().parents[1] / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

PLACE_HEADER = ["id", "name", "description", "tags", "source", "license", "origin"]
REVIEW_HEADER = [
    "id", "place_id", "text", "label", "source", "license", "annotator", "origin",
]


def write_csv(path: Path, header: list[str], rows: list[dict[str, str]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=header)
        writer.writeheader()
        writer.writerows(rows)


def write_minimal_team_data(data_dir: Path) -> None:
    write_csv(
        data_dir / "places.csv",
        PLACE_HEADER,
        [
            {
                "id": "1",
                "name": "Địa điểm team thử nghiệm",
                "description": "Mô tả team thử nghiệm",
                "tags": "di-tich",
                "source": "team:place:1",
                "license": "unknown",
                "origin": "team",
            }
        ],
    )
    write_csv(
        data_dir / "reviews.csv",
        REVIEW_HEADER,
        [
            {
                "id": "1",
                "place_id": "1",
                "text": "Đánh giá team thử nghiệm",
                "label": "positive",
                "source": "team:review:1",
                "license": "unknown",
                "annotator": "tester",
                "origin": "team",
            }
        ],
    )


@pytest.mark.parametrize("extra_args", [[], ["--freeze"]], ids=["tam", "freeze"])
def test_train_eval_bao_ma_thoat_va_output_khi_prepare_data_that_bai(
    tmp_path: Path, monkeypatch, capsys, extra_args: list[str]
):
    import train_eval

    data_dir = tmp_path / "data"
    sources = tmp_path / "SOURCES.md"
    sources.write_text(
        "# Nguồn dữ liệu\n\n## nhóm tự thu\n- origin: team\n- Giấy phép: unknown\n",
        encoding="utf-8",
    )
    write_minimal_team_data(data_dir)

    monkeypatch.setattr(train_eval, "DATA_DIR", data_dir)
    monkeypatch.setattr(train_eval, "SPLITS_DIR", tmp_path / "splits")
    monkeypatch.setattr(train_eval, "REPORTS_DIR", tmp_path / "reports")
    monkeypatch.setattr(train_eval, "ARTIFACTS_DIR", tmp_path / "artifacts")
    monkeypatch.setenv("AI_MOCK", "0")

    calls: list[tuple[list[str], dict[str, object]]] = []

    def fake_run(args, **kwargs):
        calls.append((args, kwargs))
        return subprocess.CompletedProcess(
            args,
            returncode=7,
            stdout="stdout chuẩn thử\n",
            stderr="stderr chuẩn thử\n",
        )

    monkeypatch.setattr(train_eval.subprocess, "run", fake_run)
    monkeypatch.setattr(
        sys,
        "argv",
        [
            "train_eval.py",
            "--no-phobert",
            *extra_args,
            "--sources-file",
            str(sources),
        ],
    )

    code = train_eval.main()
    output = capsys.readouterr().out

    assert code == 2
    assert len(calls) == 1
    _, kwargs = calls[0]
    assert kwargs.get("capture_output") is True
    assert kwargs.get("text") is True
    assert kwargs.get("stdin") is subprocess.DEVNULL
    assert "mã thoát 7" in output
    assert "stdout chuẩn thử" in output
    assert "stderr chuẩn thử" in output
    assert not (tmp_path / "reports").exists()
    assert not (tmp_path / "artifacts").exists()
