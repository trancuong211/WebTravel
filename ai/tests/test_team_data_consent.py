"""Test câu đồng ý của phản hồi nhập tay (origin=team)."""
from __future__ import annotations

import csv
import sys
from pathlib import Path

import pytest

SCRIPTS_DIR = Path(__file__).resolve().parents[1] / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import team_data  # noqa: E402


def write_csv(path: Path, header: list[str], rows: list[dict[str, object]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=header)
        writer.writeheader()
        writer.writerows(rows)


def read_rows(path: Path) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def write_places(path: Path) -> None:
    write_csv(
        path,
        team_data.PLACE_FIELDS,
        [
            {
                "id": "1",
                "name": "Đền Ngọc Sơn",
                "description": "Đền trên đảo Ngọc.",
                "tags": "tam-linh;di-tich",
                "source": "team:place:1",
                "license": "unknown",
                "origin": "team",
                "created_at": "2026-12-26",
            }
        ],
    )


@pytest.mark.parametrize(
    "value",
    [
        "Tôi đồng ý và muốn tiếp tục trả lời.",
        "  tôi đồng ý và muốn tiếp tục trả lời  ",
        "Tôi đồng ý và muốn tiếp tục trả lời",
    ],
)
def test_chap_nhan_cau_dong_y(value: str):
    assert team_data._is_true_consent(value) is True


@pytest.mark.parametrize(
    "value",
    [
        "",
        "   ",
        "false",
        "Không đồng ý",
        "Tôi không đồng ý và muốn dừng tại đây.",
        "Tôi chưa đồng ý.",
    ],
)
def test_tu_choi_hoac_o_trong_khong_duoc_chap_nhan(value: str):
    assert team_data._is_true_consent(value) is False


def test_import_responses_bo_dong_tu_choi_va_o_trong(tmp_path: Path):
    places_path = tmp_path / "places.csv"
    write_places(places_path)
    responses_path = tmp_path / "form_responses.csv"
    write_csv(
        responses_path,
        team_data.FORM_FIELDS,
        [
            {
                "response_id": "R1",
                "place_name": "Đền Ngọc Sơn",
                "text": "Không gian yên tĩnh, đáng tham quan.",
                "consent": "Tôi đồng ý và muốn tiếp tục trả lời.",
                "created_at": "2026-12-26",
            },
            {
                "response_id": "R2",
                "place_name": "Đền Ngọc Sơn",
                "text": "Tôi không muốn đóng góp đánh giá này.",
                "consent": "Tôi không đồng ý và muốn dừng tại đây.",
                "created_at": "2026-12-26",
            },
            {
                "response_id": "R3",
                "place_name": "Đền Ngọc Sơn",
                "text": "Nội dung chưa có lời đồng ý.",
                "consent": "",
                "created_at": "2026-12-26",
            },
        ],
    )
    out_path = tmp_path / "reviews_draft.csv"

    summary = team_data.import_responses(
        places_path,
        responses_path,
        out_path,
        license_value="unknown",
        created_at="2026-12-26",
    )

    assert summary["total"] == 3
    assert summary["imported"] == 1
    assert summary["skipped_consent"] == 2
    rows = read_rows(out_path)
    assert [row["id"] for row in rows] == ["R1"]
    assert rows[0]["origin"] == "team"
    assert rows[0]["label"] == ""
