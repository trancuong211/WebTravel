"""Test công cụ tạo dữ liệu AI tự thu (origin=team).

Các test dùng thư mục tạm; không ghi đè dữ liệu thật trong `ai/data/`.
"""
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


def read_header(path: Path) -> list[str]:
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle).fieldnames or [])


def read_rows(path: Path) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def make_places(count: int = 30, origin: str = "team") -> list[dict[str, object]]:
    return [
        {
            "id": str(index),
            "name": f"Địa điểm {index}",
            "description": f"Mô tả thực tế về địa điểm du lịch Hà Nội số {index}.",
            "tags": "di-tich;pho-co" if index % 2 else "tam-linh;kien-truc",
            "source": f"team:place:{index}",
            "license": "unknown",
            "origin": origin,
            "created_at": "2026-12-24",
        }
        for index in range(1, count + 1)
    ]


def make_reviews(count: int = 1000, place_count: int = 30) -> list[dict[str, object]]:
    labels = ["positive", "neutral", "negative"]
    return [
        {
            "id": str(index),
            "place_id": str((index - 1) % place_count + 1),
            "text": f"Đánh giá thực tế số {index} tại một địa điểm du lịch Hà Nội.",
            "label": labels[index % 3],
            "source": f"team:review:{index}",
            "license": "unknown",
            "annotator": "nguoi-gan-1",
            "origin": "team",
            "created_at": "2026-12-24",
        }
        for index in range(1, count + 1)
    ]


def make_queries(count: int = 50) -> list[dict[str, object]]:
    return [
        {
            "id": str(index),
            "text": f"truy vấn du lịch hà nội {index}",
            "lat": "21.0285" if index % 2 else "",
            "lng": "105.8542" if index % 2 else "",
            "origin": "team",
            "created_at": "2026-12-24",
        }
        for index in range(1, count + 1)
    ]


def write_dataset(
    data_dir: Path,
    places: list[dict[str, object]] | None = None,
    reviews: list[dict[str, object]] | None = None,
    queries: list[dict[str, object]] | None = None,
) -> None:
    write_csv(data_dir / "places.csv", team_data.PLACE_FIELDS, places or make_places())
    write_csv(data_dir / "reviews.csv", team_data.REVIEW_FIELDS, reviews or make_reviews())
    write_csv(data_dir / "queries.csv", team_data.QUERY_FIELDS, queries or make_queries())


def write_sources(tmp_path: Path) -> Path:
    path = tmp_path / "SOURCES.md"
    path.write_text("# Nguồn dữ liệu\n\n## nhóm tự thu\n- origin: team\n", encoding="utf-8")
    return path


def test_templates_header_khop_voi_script():
    templates = Path(__file__).resolve().parents[1] / "data" / "team_templates"
    assert read_header(templates / "places.template.csv") == team_data.PLACE_FIELDS
    assert read_header(templates / "reviews.template.csv") == team_data.REVIEW_FIELDS
    assert read_header(templates / "queries.template.csv") == team_data.QUERY_FIELDS
    assert read_header(templates / "form_responses.template.csv") == team_data.FORM_FIELDS


def test_normalize_key_bo_dau_va_khoang_trang():
    assert team_data.normalize_key("  Đền Ngọc Sơn - Hà Nội ") == "den ngoc son ha noi"


def test_import_responses_ghep_dia_diem_va_loc_du_lieu(tmp_path: Path):
    places_path = tmp_path / "places.csv"
    write_csv(
        places_path,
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
                "created_at": "2026-12-24",
            },
            {
                "id": "2",
                "name": "Hồ Gươm",
                "description": "Hồ ở trung tâm Hà Nội.",
                "tags": "di-tich;check-in",
                "source": "team:place:2",
                "license": "unknown",
                "origin": "team",
                "created_at": "2026-12-24",
            },
        ],
    )
    responses_path = tmp_path / "form_responses.csv"
    write_csv(
        responses_path,
        team_data.FORM_FIELDS,
        [
            {"response_id": "R1", "place_name": "den ngoc son", "text": "Không gian yên tĩnh, đáng tham quan.", "consent": "Có", "created_at": "2026-12-24"},
            {"response_id": "R2", "place_name": "Hồ Gươm", "text": "Không đồng ý sử dụng.", "consent": "false", "created_at": "2026-12-24"},
            {"response_id": "R3", "place_name": "Địa điểm lạ", "text": "Nội dung hợp lệ.", "consent": "true", "created_at": "2026-12-24"},
            {"response_id": "R4", "place_name": "Hồ Gươm", "text": "Liên hệ 0912345678 để biết thêm.", "consent": "true", "created_at": "2026-12-24"},
            {"response_id": "R5", "place_name": "Đền Ngọc Sơn", "text": "khong gian yen tinh dang tham quan", "consent": "true", "created_at": "2026-12-24"},
            {"response_id": "R6", "place_name": "Hồ Gươm", "text": "Buổi sáng mát mẻ, thích hợp đi bộ.", "consent": "true", "created_at": "2026-12-24"},
            {"response_id": "R7", "place_name": "Hồ Gươm", "text": "", "consent": "true", "created_at": "2026-12-24"},
        ],
    )
    out_path = tmp_path / "reviews_draft.csv"

    summary = team_data.import_responses(
        places_path,
        responses_path,
        out_path,
        license_value="unknown",
        created_at="2026-12-24",
    )

    assert summary["total"] == 7
    assert summary["imported"] == 2
    assert summary["skipped_consent"] == 1
    assert summary["skipped_unknown_place"] == 1
    assert summary["skipped_pii"] == 1
    assert summary["skipped_duplicate"] == 1
    assert summary["skipped_invalid"] == 1

    rows = read_rows(out_path)
    assert len(rows) == 2
    assert rows[0]["id"] == "R1"
    assert rows[0]["place_id"] == "1"
    assert rows[0]["label"] == ""
    assert rows[0]["annotator"] == ""
    assert rows[0]["source"] == "team:form:R1"
    assert rows[0]["license"] == "unknown"
    assert rows[0]["origin"] == "team"
    assert rows[0]["created_at"] == "2026-12-24"
    assert rows[1]["id"] == "R6"
    assert rows[1]["place_id"] == "2"


def test_import_responses_tu_choi_places_synthetic(tmp_path: Path):
    places_path = tmp_path / "places.csv"
    write_csv(places_path, team_data.PLACE_FIELDS, make_places(count=2, origin="synthetic"))
    responses_path = tmp_path / "form_responses.csv"
    write_csv(
        responses_path,
        team_data.FORM_FIELDS,
        [{"response_id": "R1", "place_name": "Địa điểm 1", "text": "Nội dung hợp lệ.", "consent": "true", "created_at": "2026-12-24"}],
    )
    out_path = tmp_path / "reviews_draft.csv"

    with pytest.raises(ValueError, match="team"):
        team_data.import_responses(places_path, responses_path, out_path)

    assert not out_path.exists()


def test_load_team_places_tu_choi_origin_khac_va_the_la(tmp_path: Path):
    bad_origin = tmp_path / "places_origin.csv"
    write_csv(bad_origin, team_data.PLACE_FIELDS, make_places(count=2, origin="public"))
    with pytest.raises(ValueError, match="team"):
        team_data.load_team_places(bad_origin)

    bad_tag = tmp_path / "places_tag.csv"
    rows = make_places(count=2)
    rows[0]["tags"] = "di-tich;the-khong-ton-tai"
    write_csv(bad_tag, team_data.PLACE_FIELDS, rows)
    with pytest.raises(ValueError, match="thẻ"):
        team_data.load_team_places(bad_tag)


def test_make_annotation_sample_tao_dung_mau_va_tat_dinh(tmp_path: Path):
    input_path = tmp_path / "reviews_draft.csv"
    write_csv(
        input_path,
        team_data.REVIEW_FIELDS,
        [
            {
                "id": f"R{index}",
                "place_id": "1",
                "text": f"Đánh giá thật số {index}.",
                "label": "",
                "source": f"team:form:R{index}",
                "license": "unknown",
                "annotator": "",
                "origin": "team",
                "created_at": "2026-12-24",
            }
            for index in range(1, 7)
        ],
    )
    out_a = tmp_path / "annotation_a.csv"
    out_b = tmp_path / "annotation_b.csv"

    summary = team_data.make_annotation_sample(input_path, out_a, count=3, seed=42, created_at="2026-12-24")
    team_data.make_annotation_sample(input_path, out_b, count=3, seed=42, created_at="2026-12-24")

    assert summary["sample_size"] == 3
    assert read_header(out_a) == team_data.ANNOTATION_FIELDS
    rows_a = read_rows(out_a)
    rows_b = read_rows(out_b)
    assert [row["id"] for row in rows_a] == [row["id"] for row in rows_b]
    assert len(rows_a) == 3
    for row in rows_a:
        assert row["label_annotator_a"] == ""
        assert row["label_annotator_b"] == ""
        assert row["note"] == ""
        assert row["origin"] == "team"
        assert row["created_at"] == "2026-12-24"


def test_make_annotation_sample_tu_choi_synthetic_va_thieu_mau(tmp_path: Path):
    synthetic_path = tmp_path / "reviews_synthetic.csv"
    write_csv(
        synthetic_path,
        team_data.REVIEW_FIELDS,
        [
            {
                "id": "1",
                "place_id": "1",
                "text": "Đánh giá tổng hợp.",
                "label": "",
                "source": "seed-demo:review:1",
                "license": "CC0-1.0",
                "annotator": "",
                "origin": "synthetic",
                "created_at": "2026-12-24",
            }
        ],
    )
    with pytest.raises(ValueError, match="team"):
        team_data.make_annotation_sample(synthetic_path, tmp_path / "out.csv", count=1)
    assert not (tmp_path / "out.csv").exists()

    short_path = tmp_path / "reviews_short.csv"
    write_csv(
        short_path,
        team_data.REVIEW_FIELDS,
        [
            {
                "id": "1",
                "place_id": "1",
                "text": "Đánh giá thật.",
                "label": "",
                "source": "team:form:1",
                "license": "unknown",
                "annotator": "",
                "origin": "team",
                "created_at": "2026-12-24",
            }
        ],
    )
    with pytest.raises(ValueError, match="Cần 200"):
        team_data.make_annotation_sample(short_path, tmp_path / "out2.csv", count=200)


def test_check_team_data_pass_voi_bo_day_du(tmp_path: Path):
    data_dir = tmp_path / "team"
    write_dataset(data_dir)
    sources = write_sources(tmp_path)

    errors, summary = team_data.check_team_data(data_dir, sources_path=sources)

    assert errors == []
    assert summary["places"] == 30
    assert summary["reviews"] == 1000
    assert summary["queries"] == 50
    assert summary["class_counts"] == {"positive": 333, "neutral": 334, "negative": 333}
    assert summary["queries_with_location"] == 25


def test_check_team_data_bao_loi_origin_va_pii(tmp_path: Path):
    data_dir = tmp_path / "team"
    places = make_places()
    reviews = make_reviews()
    reviews[0]["origin"] = "synthetic"
    reviews[1]["text"] = "Liên hệ email test@example.com để biết thêm."
    write_dataset(data_dir, places=places, reviews=reviews)

    errors, _ = team_data.check_team_data(data_dir, sources_path=write_sources(tmp_path))

    joined = "\n".join(errors).lower()
    assert "team" in joined
    assert "thông tin cá nhân" in joined


def test_check_team_data_bao_loi_ty_le_lop(tmp_path: Path):
    data_dir = tmp_path / "team"
    reviews = make_reviews()
    for row in reviews:
        row["label"] = "positive"
    write_dataset(data_dir, reviews=reviews)

    errors, _ = team_data.check_team_data(data_dir, sources_path=write_sources(tmp_path))

    joined = "\n".join(errors).lower()
    assert "20%" in joined
    assert "neutral" in joined
    assert "negative" in joined


def test_check_team_data_bao_loi_so_luong_va_toa_do(tmp_path: Path):
    data_dir = tmp_path / "team"
    queries = make_queries()
    queries[0]["lng"] = ""
    queries = queries[:49]
    write_dataset(data_dir, places=make_places(count=29), queries=queries)

    errors, _ = team_data.check_team_data(data_dir, sources_path=write_sources(tmp_path))

    joined = "\n".join(errors).lower()
    assert "30" in joined and "50" in joined
    assert "50" in joined and "100" in joined
    assert "lat" in joined or "lng" in joined or "tọa độ" in joined


def test_cli_import_reviews_chan_ghi_de_neu_thieu_force(tmp_path: Path, monkeypatch):
    places_path = tmp_path / "places.csv"
    write_csv(places_path, team_data.PLACE_FIELDS, make_places(count=2))
    responses_path = tmp_path / "form_responses.csv"
    write_csv(
        responses_path,
        team_data.FORM_FIELDS,
        [{"response_id": "R1", "place_name": "Địa điểm 1", "text": "Nội dung hợp lệ.", "consent": "true", "created_at": "2026-12-24"}],
    )
    out_path = tmp_path / "reviews_draft.csv"
    out_path.write_text("old", encoding="utf-8")

    base_argv = [
        "team_data.py",
        "import-reviews",
        "--places", str(places_path),
        "--responses", str(responses_path),
        "--out", str(out_path),
        "--license", "unknown",
    ]
    monkeypatch.setattr(sys, "argv", base_argv)
    assert team_data.main() == 2
    assert out_path.read_text(encoding="utf-8") == "old"

    monkeypatch.setattr(sys, "argv", base_argv + ["--force"])
    assert team_data.main() == 0
    assert read_header(out_path) == team_data.REVIEW_FIELDS
    assert len(read_rows(out_path)) == 1
