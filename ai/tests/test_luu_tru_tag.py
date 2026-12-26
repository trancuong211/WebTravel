"""Test thẻ lưu trú được chấp nhận trong công cụ dữ liệu team và ablation."""
from __future__ import annotations

import csv
import sys
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parents[1] / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import ablation_eval  # noqa: E402
import team_data  # noqa: E402


def write_places(path: Path, tags: str) -> None:
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=team_data.PLACE_FIELDS)
        writer.writeheader()
        writer.writerow({
            "id": "1",
            "name": "Địa điểm lưu trú",
            "description": "Mô tả địa điểm lưu trú.",
            "tags": tags,
            "price_min": "",
            "price_max": "",
            "source": "team:place:1",
            "license": "unknown",
            "origin": "team",
            "created_at": "2026-12-26",
        })


def test_team_data_chap_nhan_the_luu_tru(tmp_path: Path):
    places_path = tmp_path / "places.csv"
    write_places(places_path, "luu-tru")

    assert "luu-tru" in team_data.ALLOWED_TAGS
    places = team_data.load_team_places(places_path)
    assert places[0]["tags"] == "luu-tru"


def test_team_data_tu_choi_the_khong_ton_tai(tmp_path: Path):
    places_path = tmp_path / "places.csv"
    write_places(places_path, "luu-tru;the-khong-ton-tai")

    try:
        team_data.load_team_places(places_path)
    except ValueError as exc:
        assert "thẻ không hợp lệ" in str(exc)
    else:
        raise AssertionError("Phải từ chối thẻ không hợp lệ")


def test_ablation_co_ten_the_luu_tru():
    assert ablation_eval.TAG_NAMES["luu-tru"] == "Lưu trú"


def test_readme_huong_dan_liet_ke_du_cac_the_hop_le():
    readme_path = (
        Path(__file__).resolve().parents[1]
        / "data"
        / "team_templates"
        / "README.md"
    )
    readme = readme_path.read_text(encoding="utf-8")

    missing = [
        slug for slug in sorted(team_data.ALLOWED_TAGS)
        if f"`{slug}`" not in readme
    ]
    assert not missing, f"Hướng dẫn còn thiếu thẻ: {', '.join(missing)}"
    assert "**Lưu trú**" in readme
