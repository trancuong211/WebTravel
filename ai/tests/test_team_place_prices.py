"""Test hỗ trợ khoảng giá VNĐ trong bộ dữ liệu tự thu (origin=team)."""
from __future__ import annotations

import csv
import sys
from pathlib import Path

import pytest

SCRIPTS_DIR = Path(__file__).resolve().parents[1] / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import team_data  # noqa: E402

LEGACY_PLACE_HEADER = [
    "id", "name", "description", "tags", "source", "license", "origin", "created_at",
]


def write_csv(path: Path, header: list[str], rows: list[dict[str, object]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=header)
        writer.writeheader()
        writer.writerows(rows)


def read_header(path: Path) -> list[str]:
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle).fieldnames or [])


def make_place(index: int = 1, **overrides: object) -> dict[str, object]:
    row: dict[str, object] = {
        "id": str(index),
        "name": f"Địa điểm thực tế {index}",
        "description": f"Mô tả thực tế về địa điểm Hà Nội số {index}.",
        "tags": "di-tich;pho-co",
        "price_min": "",
        "price_max": "",
        "source": f"team:place:{index}",
        "license": "unknown",
        "origin": "team",
        "created_at": "2026-12-24",
    }
    row.update(overrides)
    return row


def test_place_fields_va_mau_co_cot_gia_khop_script():
    template = Path(__file__).resolve().parents[1] / "data" / "team_templates" / "places.template.csv"
    assert "price_min" in team_data.PLACE_FIELDS
    assert "price_max" in team_data.PLACE_FIELDS
    assert read_header(template) == team_data.PLACE_FIELDS


def test_load_team_places_doc_duoc_file_cu_khong_co_cot_gia(tmp_path: Path):
    path = tmp_path / "places_legacy.csv"
    legacy_row = {key: make_place()[key] for key in LEGACY_PLACE_HEADER}
    write_csv(path, LEGACY_PLACE_HEADER, [legacy_row])

    places = team_data.load_team_places(path)

    assert len(places) == 1
    assert places[0]["price_min"] == ""
    assert places[0]["price_max"] == ""


def test_load_team_places_nhan_cap_gia_hop_le_va_de_trong(tmp_path: Path):
    path = tmp_path / "places.csv"
    write_csv(
        path,
        team_data.PLACE_FIELDS,
        [
            make_place(1, price_min="0", price_max="0"),
            make_place(2, price_min="50000", price_max="120000"),
            make_place(3),
        ],
    )

    places = team_data.load_team_places(path)

    assert [(p["price_min"], p["price_max"]) for p in places] == [
        ("0", "0"),
        ("50000", "120000"),
        ("", ""),
    ]


@pytest.mark.parametrize(
    ("price_min", "price_max", "pattern"),
    [
        ("50000", "", "cả hai"),
        ("", "50000", "cả hai"),
        ("50000", " ", "cả hai"),
        ("-1", "1000", "không âm|số nguyên"),
        ("0", "-1000", "không âm|số nguyên"),
        ("1000.5", "2000", "số nguyên"),
        ("1000", "2000.5", "số nguyên"),
        ("1000", "abc", "số nguyên"),
        ("200000", "100000", "lớn hơn"),
    ],
)
def test_load_team_places_tu_choi_gia_sai(
    tmp_path: Path,
    price_min: str,
    price_max: str,
    pattern: str,
):
    path = tmp_path / "places.csv"
    write_csv(
        path,
        team_data.PLACE_FIELDS,
        [make_place(1, price_min=price_min, price_max=price_max)],
    )

    with pytest.raises(ValueError, match=pattern):
        team_data.load_team_places(path)


def test_check_team_data_bao_loi_gia_khong_hop_le(tmp_path: Path):
    data_dir = tmp_path / "team"
    rows = [make_place(index) for index in range(1, 31)]
    rows[0]["price_min"] = "50000"
    rows[0]["price_max"] = ""
    rows[1]["price_min"] = "200000"
    rows[1]["price_max"] = "100000"
    rows[2]["price_min"] = "-1"
    rows[2]["price_max"] = "1000"
    write_csv(data_dir / "places.csv", team_data.PLACE_FIELDS, rows)

    errors, _ = team_data.check_team_data(data_dir)

    joined = "\n".join(errors).lower()
    assert "giá" in joined or "price" in joined
    assert "cả hai" in joined
    assert "lớn hơn" in joined
    assert "không âm" in joined or "số nguyên" in joined
