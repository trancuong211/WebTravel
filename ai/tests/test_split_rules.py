"""Test quy tắc chia tập: val/test chỉ chứa team hoặc synthetic (khi không có team),
lọc ID cũ, không rò rỉ theo địa điểm.

Các test dùng thư mục tạm; không ghi đè dữ liệu thật trong `ai/data/`.
"""
from __future__ import annotations

import csv
import json
import sys
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parents[1] / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

PLACE_HEADER = ["id", "name", "description", "tags", "source", "license", "origin"]
REVIEW_HEADER = [
    "id", "place_id", "text", "label", "source", "license", "annotator", "origin",
]


def write_csv(path: Path, header: list[str], rows: list[dict[str, object]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=header)
        writer.writeheader()
        writer.writerows(rows)


def read_csv(path: Path) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def make_place(index: int, origin: str = "team") -> dict[str, object]:
    return {
        "id": str(index),
        "name": f"Địa điểm {index}",
        "description": f"Mô tả địa điểm {index}",
        "tags": "di-tich;pho-co",
        "source": f"test:place:{index}",
        "license": "unknown" if origin == "team" else "CC0-1.0",
        "origin": origin,
    }


def make_review(
    index: int,
    place_id: str,
    origin: str = "team",
    text: str | None = None,
) -> dict[str, object]:
    return {
        "id": str(index),
        "place_id": place_id,
        "text": text or f"Đánh giá thử nghiệm {index}",
        "label": "positive",
        "source": f"test:review:{index}",
        "license": "unknown" if origin == "team" else "CC0-1.0",
        "annotator": "tester",
        "origin": origin,
    }


def write_sources(tmp_path: Path) -> Path:
    sources = tmp_path / "SOURCES.md"
    sources.write_text(
        "# Nguồn dữ liệu\n\n"
        "## synthetic-demo\n- origin: synthetic\n\n"
        "## nhóm tự thu\n- origin: team\n\n"
        "## public-test\n- origin: public\n",
        encoding="utf-8",
    )
    return sources


def write_standard_data(
    data_dir: Path,
    places: list[dict[str, object]],
    reviews: list[dict[str, object]],
) -> None:
    write_csv(data_dir / "places.csv", PLACE_HEADER, places)
    write_csv(data_dir / "reviews.csv", REVIEW_HEADER, reviews)


def run_prepare(
    monkeypatch,
    data_dir: Path,
    out_dir: Path,
    sources_file: Path,
    extra: list[str] | None = None,
) -> int:
    import prepare_data

    argv = [
        "prepare_data.py",
        "--data-dir", str(data_dir),
        "--out-dir", str(out_dir),
        "--sources-file", str(sources_file),
    ]
    if extra:
        argv.extend(extra)
    monkeypatch.setattr(sys, "argv", argv)
    return prepare_data.main()


def read_all_split_ids(out_dir: Path) -> dict[str, list[str]]:
    return json.loads((out_dir / "split_ids.json").read_text(encoding="utf-8"))


def test_team_chia_70_15_15_va_test_chi_team(tmp_path: Path, monkeypatch):
    data_dir = tmp_path / "data"
    out_dir = tmp_path / "splits"
    places = [make_place(index) for index in range(1, 21)]
    reviews = [make_review(index, str(index)) for index in range(1, 21)]
    write_standard_data(data_dir, places, reviews)

    code = run_prepare(monkeypatch, data_dir, out_dir, write_sources(tmp_path))

    assert code == 0
    splits = read_all_split_ids(out_dir)
    assert {name: len(ids) for name, ids in splits.items()} == {"train": 14, "val": 3, "test": 3}
    sets = {name: set(ids) for name, ids in splits.items()}
    assert not (sets["train"] & sets["val"])
    assert not (sets["train"] & sets["test"])
    assert not (sets["val"] & sets["test"])
    assert sets["train"] | sets["val"] | sets["test"] == {str(i) for i in range(1, 21)}

    for split in ("train", "val", "test"):
        place_rows = read_csv(out_dir / f"places_{split}.csv")
        review_rows = read_csv(out_dir / f"reviews_{split}.csv")
        assert place_rows
        assert review_rows
        if split in ("val", "test"):
            assert all(row["origin"] == "team" for row in place_rows)
            assert all(row["origin"] == "team" for row in review_rows)

    report = json.loads((out_dir / "split_report.json").read_text(encoding="utf-8"))
    assert report["origin_counts"] == {"team": 40}
    assert report["test_origins"] == ["team"]
    assert "generated_at" in report


def test_synthetic_khong_co_team_duoc_chia_70_15_15(tmp_path: Path, monkeypatch):
    data_dir = tmp_path / "data"
    out_dir = tmp_path / "splits"
    places = [make_place(index, origin="synthetic") for index in range(1, 21)]
    reviews = [
        make_review(index, str(index), origin="synthetic")
        for index in range(1, 21)
    ]
    write_standard_data(data_dir, places, reviews)

    assert run_prepare(monkeypatch, data_dir, out_dir, write_sources(tmp_path)) == 0

    splits = read_all_split_ids(out_dir)
    assert {name: len(ids) for name, ids in splits.items()} == {"train": 14, "val": 3, "test": 3}
    sets = {name: set(ids) for name, ids in splits.items()}
    assert not (sets["train"] & sets["val"])
    assert not (sets["train"] & sets["test"])
    assert not (sets["val"] & sets["test"])
    assert sets["train"] | sets["val"] | sets["test"] == {str(i) for i in range(1, 21)}

    place_split = {pid: split for split, ids in splits.items() for pid in ids}
    for split in ("train", "val", "test"):
        place_rows = read_csv(out_dir / f"places_{split}.csv")
        review_rows = read_csv(out_dir / f"reviews_{split}.csv")
        assert place_rows and review_rows
        assert all(row["origin"] == "synthetic" for row in place_rows)
        assert all(row["origin"] == "synthetic" for row in review_rows)
        split_place_ids = {row["id"] for row in place_rows}
        assert all(review["place_id"] in split_place_ids for review in review_rows)
        assert all(place_split[review["place_id"]] == split for review in review_rows)

    report = json.loads((out_dir / "split_report.json").read_text(encoding="utf-8"))
    assert report["origin"] == "synthetic"
    assert report["origin_counts"] == {"synthetic": 40}
    assert report["test_origins"] == ["synthetic"]
    meta = json.loads((out_dir / "split_ids.meta.json").read_text(encoding="utf-8"))
    assert meta["origin"] == "synthetic"
    assert meta["test_origins"] == ["synthetic"]
    assert "generated_at" in report and "generated_at" in meta


def test_khong_ro_ri_review_theo_dia_diem(tmp_path: Path, monkeypatch):
    data_dir = tmp_path / "data"
    out_dir = tmp_path / "splits"
    places = [make_place(index) for index in range(1, 11)]
    reviews = [
        make_review(index * 10 + offset, str(index))
        for index in range(1, 11)
        for offset in range(2)
    ]
    write_standard_data(data_dir, places, reviews)

    assert run_prepare(monkeypatch, data_dir, out_dir, write_sources(tmp_path)) == 0

    splits = read_all_split_ids(out_dir)
    place_split = {pid: split for split, ids in splits.items() for pid in ids}
    for split in ("train", "val", "test"):
        place_ids = {row["id"] for row in read_csv(out_dir / f"places_{split}.csv")}
        assert place_ids == set(splits[split])
        for review in read_csv(out_dir / f"reviews_{split}.csv"):
            assert review["place_id"] in place_ids
            assert place_split[review["place_id"]] == split


def test_public_khong_place_id_duoc_giu_va_chi_vao_train(tmp_path: Path, monkeypatch):
    data_dir = tmp_path / "data"
    out_dir = tmp_path / "splits"
    places = [make_place(index) for index in range(1, 11)]
    places.append(make_place(100, origin="synthetic"))
    reviews = [make_review(index, str(index)) for index in range(1, 11)]
    reviews.append(make_review(1000, "", origin="public", text="Đánh giá công khai không có địa điểm"))
    reviews.append(make_review(1001, "100", origin="synthetic"))
    write_standard_data(data_dir, places, reviews)

    code = run_prepare(monkeypatch, data_dir, out_dir, write_sources(tmp_path))

    assert code == 0
    train_reviews = read_csv(out_dir / "reviews_train.csv")
    assert any(row["id"] == "1000" and row["place_id"] == "" and row["origin"] == "public" for row in train_reviews)
    for split in ("val", "test"):
        for row in read_csv(out_dir / f"places_{split}.csv"):
            assert row["origin"] == "team"
        for row in read_csv(out_dir / f"reviews_{split}.csv"):
            assert row["origin"] == "team"
    train_places = {row["id"] for row in read_csv(out_dir / "places_train.csv")}
    assert "100" in train_places
    report = json.loads((out_dir / "split_report.json").read_text(encoding="utf-8"))
    assert report["public_without_place_id"] == 1
    assert report["kept_rows"]["reviews"] == 12


def test_review_team_thieu_place_id_bi_loai(tmp_path: Path, monkeypatch):
    data_dir = tmp_path / "data"
    out_dir = tmp_path / "splits"
    places = [make_place(index) for index in range(1, 11)]
    reviews = [make_review(index, str(index)) for index in range(1, 11)]
    reviews.append(make_review(1000, "", origin="team", text="Đánh giá team thiếu địa điểm"))
    write_standard_data(data_dir, places, reviews)

    code = run_prepare(monkeypatch, data_dir, out_dir, write_sources(tmp_path))

    assert code == 0
    all_rows = [
        row
        for split in ("train", "val", "test")
        for row in read_csv(out_dir / f"reviews_{split}.csv")
    ]
    assert all(row["id"] != "1000" for row in all_rows)
    report = json.loads((out_dir / "split_report.json").read_text(encoding="utf-8"))
    assert any("place_id" in issue for issue in report["issues"])


def test_chay_lai_giu_test_team_va_loc_id_cu(tmp_path: Path, monkeypatch):
    data_dir = tmp_path / "data"
    out_dir = tmp_path / "splits"
    places = [make_place(index) for index in range(1, 21)]
    reviews = [make_review(index, str(index)) for index in range(1, 21)]
    write_standard_data(data_dir, places, reviews)

    assert run_prepare(monkeypatch, data_dir, out_dir, write_sources(tmp_path)) == 0
    first = read_all_split_ids(out_dir)
    removed_test_id = first["test"][0]

    places = [
        make_place(index) for index in range(1, 21) if str(index) != removed_test_id
    ]
    places.append(make_place(21))
    places.append(make_place(100, origin="synthetic"))
    reviews = [
        make_review(index, str(index))
        for index in range(1, 21)
        if str(index) != removed_test_id
    ]
    reviews.append(make_review(21, "21"))
    reviews.append(make_review(1001, "100", origin="synthetic"))
    write_standard_data(data_dir, places, reviews)

    legacy = read_all_split_ids(out_dir)
    legacy["test"].extend(["9999", "garbage"])
    legacy["val"].append("8888")
    (out_dir / "split_ids.json").write_text(
        json.dumps(legacy, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    assert run_prepare(monkeypatch, data_dir, out_dir, write_sources(tmp_path)) == 0
    second = read_all_split_ids(out_dir)

    assert removed_test_id not in second["test"]
    assert set(second["test"]) == set(first["test"]) - {removed_test_id}
    assert set(second["val"]) == set(first["val"])
    assert "21" in second["train"]
    assert "21" not in second["val"] and "21" not in second["test"]
    assert "100" in second["train"]
    all_ids = set(second["train"] + second["val"] + second["test"])
    assert "9999" not in all_ids and "garbage" not in all_ids and "8888" not in all_ids


def test_split_cu_toan_synthetic_khong_khoa_split_team(tmp_path: Path, monkeypatch):
    data_dir = tmp_path / "data"
    out_dir = tmp_path / "splits"
    places = [make_place(index) for index in range(1, 11)]
    places.append(make_place(100, origin="synthetic"))
    reviews = [make_review(index, str(index)) for index in range(1, 11)]
    write_standard_data(data_dir, places, reviews)
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "split_ids.json").write_text(
        json.dumps({"train": ["100"], "val": ["101"], "test": ["102"]}),
        encoding="utf-8",
    )

    assert run_prepare(monkeypatch, data_dir, out_dir, write_sources(tmp_path)) == 0
    splits = read_all_split_ids(out_dir)

    assert set(splits["train"] + splits["val"] + splits["test"]) == {
        *{str(i) for i in range(1, 11)}, "100"
    }
    assert splits["val"] and splits["test"]
    assert "101" not in splits["val"] and "102" not in splits["test"]
    for split in ("val", "test"):
        ids = set(splits[split])
        assert ids <= {str(i) for i in range(1, 11)}
        for row in read_csv(out_dir / f"places_{split}.csv"):
            assert row["origin"] == "team"


def test_dung_ro_rang_khi_val_hoac_test_rong(tmp_path: Path, monkeypatch, capsys):
    sources = write_sources(tmp_path)

    # Chỉ có public: không có team lẫn synthetic nên val/test rỗng.
    data_dir = tmp_path / "data-public"
    out_dir = tmp_path / "splits-public"
    write_standard_data(
        data_dir,
        [make_place(index, origin="public") for index in range(1, 6)],
        [make_review(index, str(index), origin="public") for index in range(1, 6)],
    )
    assert run_prepare(monkeypatch, data_dir, out_dir, sources) == 2
    output = capsys.readouterr().out
    assert "rỗng" in output.lower() or "team" in output.lower()
    assert not (out_dir / "split_ids.json").exists()
    assert list(out_dir.glob("*.csv")) == []

    # Một địa điểm team (dù có thêm synthetic): không thể có đủ val và test team.
    data_dir = tmp_path / "data-one-team"
    out_dir = tmp_path / "splits-one-team"
    write_standard_data(
        data_dir,
        [make_place(1, origin="team"), make_place(2, origin="synthetic")],
        [make_review(1, "1", origin="team")],
    )
    assert run_prepare(monkeypatch, data_dir, out_dir, sources) == 2
    assert "rỗng" in capsys.readouterr().out.lower()
    assert not (out_dir / "split_ids.json").exists()
    assert list(out_dir.glob("*.csv")) == []


def test_khong_dia_diem_nao_o_val_test_co_dong_trong_train(tmp_path: Path, monkeypatch):
    data_dir = tmp_path / "data"
    out_dir = tmp_path / "splits"
    sources = write_sources(tmp_path)
    places = [make_place(index) for index in range(1, 21)]
    places.append(make_place(100, origin="synthetic"))
    reviews = [
        make_review(index * 10 + offset, str(index))
        for index in range(1, 21)
        for offset in (1, 2)
    ]
    reviews.append(make_review(1001, "100", origin="synthetic"))
    reviews.append(make_review(1000, "", origin="public", text="Đánh giá công khai không địa điểm"))
    write_standard_data(data_dir, places, reviews)

    assert run_prepare(monkeypatch, data_dir, out_dir, sources) == 0

    def assert_no_place_of_val_test_in_train() -> tuple[dict[str, list[dict[str, str]]], dict[str, list[dict[str, str]]]]:
        place_rows = {
            split: read_csv(out_dir / f"places_{split}.csv")
            for split in ("train", "val", "test")
        }
        review_rows = {
            split: read_csv(out_dir / f"reviews_{split}.csv")
            for split in ("train", "val", "test")
        }
        train_place_ids = {row["id"] for row in place_rows["train"]}
        train_review_place_ids = {
            row["place_id"] for row in review_rows["train"] if row["place_id"]
        }
        train_review_ids = {row["id"] for row in review_rows["train"]}
        # Mọi dòng train (bảng places và bảng reviews) không được tham chiếu địa điểm
        # đang nằm ở val/test.
        for split in ("val", "test"):
            split_place_ids = {row["id"] for row in place_rows[split]}
            assert split_place_ids
            assert not (split_place_ids & train_place_ids)
            assert not (split_place_ids & train_review_place_ids)
            split_review_place_ids = {
                row["place_id"] for row in review_rows[split] if row["place_id"]
            }
            assert split_review_place_ids <= split_place_ids
            assert not (split_review_place_ids & train_place_ids)
            assert not ({row["id"] for row in review_rows[split]} & train_review_ids)
        assert not (
            {row["id"] for row in place_rows["val"]}
            & {row["id"] for row in place_rows["test"]}
        )
        return place_rows, review_rows

    place_rows, _ = assert_no_place_of_val_test_in_train()
    test_place_id = sorted(place_rows["test"], key=lambda row: int(row["id"]))[0]["id"]

    # Review public gắn vào địa điểm team đang ở tập test không được đẩy vào train
    # (nếu đẩy vào train thì địa điểm test xuất hiện trong dữ liệu train).
    reviews.append(
        make_review(
            2000,
            test_place_id,
            origin="public",
            text="Đánh giá công khai gắn với địa điểm team thuộc tập test",
        )
    )
    write_standard_data(data_dir, places, reviews)

    assert run_prepare(monkeypatch, data_dir, out_dir, sources) == 0
    assert_no_place_of_val_test_in_train()
    all_split_reviews = [
        row
        for split in ("train", "val", "test")
        for row in read_csv(out_dir / f"reviews_{split}.csv")
    ]
    assert all(row["id"] != "2000" for row in all_split_reviews)
    report = json.loads((out_dir / "split_report.json").read_text(encoding="utf-8"))
    assert any("tránh rò rỉ" in issue for issue in report["issues"])
    assert report["kept_rows"]["reviews"] == len(all_split_reviews)


def test_prepare_khong_freeze_ghi_thu_muc_tam_khong_dung_split_chinh_thuc(
    tmp_path: Path, monkeypatch, capsys
):
    import prepare_data
    import tempfile

    data_dir = tmp_path / "data"
    official_dir = tmp_path / "official-splits"
    temp_dir = tmp_path / "temp-splits"
    sources = write_sources(tmp_path)
    places = [make_place(index) for index in range(1, 11)]
    reviews = [make_review(index, str(index)) for index in range(1, 11)]
    write_standard_data(data_dir, places, reviews)

    official_dir.mkdir(parents=True)
    sentinel = official_dir / "keep.txt"
    sentinel.write_text("không được đụng", encoding="utf-8")

    monkeypatch.setattr(prepare_data, "DEFAULT_DATA_DIR", data_dir)
    monkeypatch.setattr(prepare_data, "DEFAULT_OUT_DIR", official_dir)
    monkeypatch.setattr(tempfile, "mkdtemp", lambda **kwargs: str(temp_dir))
    monkeypatch.setattr(
        sys, "argv", ["prepare_data.py", "--sources-file", str(sources)]
    )

    assert prepare_data.main() == 0
    output = capsys.readouterr().out
    assert "thư mục tạm" in output.lower()
    assert (temp_dir / "split_ids.json").exists()
    assert (temp_dir / "places_val.csv").exists()
    meta = json.loads((temp_dir / "split_ids.meta.json").read_text(encoding="utf-8"))
    assert meta["frozen"] is False
    assert sorted(path.name for path in official_dir.iterdir()) == ["keep.txt"]
    assert sentinel.read_text(encoding="utf-8") == "không được đụng"

    # Truyền thẳng --out-dir là thư mục chính thức nhưng thiếu --freeze cũng phải
    # chuyển sang thư mục tạm và không ghi vào thư mục chính thức.
    temp_dir_2 = tmp_path / "temp-splits-2"
    monkeypatch.setattr(tempfile, "mkdtemp", lambda **kwargs: str(temp_dir_2))
    monkeypatch.setattr(
        sys,
        "argv",
        [
            "prepare_data.py",
            "--sources-file", str(sources),
            "--out-dir", str(official_dir),
        ],
    )
    assert prepare_data.main() == 0
    output = capsys.readouterr().out
    assert "thư mục tạm" in output.lower()
    assert (temp_dir_2 / "split_ids.json").exists()
    assert sorted(path.name for path in official_dir.iterdir()) == ["keep.txt"]
    assert sentinel.read_text(encoding="utf-8") == "không được đụng"


def test_prepare_freeze_ghi_split_chinh_thuc(tmp_path: Path, monkeypatch):
    import prepare_data

    data_dir = tmp_path / "data"
    official_dir = tmp_path / "official-splits"
    sources = write_sources(tmp_path)
    places = [make_place(index) for index in range(1, 11)]
    reviews = [make_review(index, str(index)) for index in range(1, 11)]
    write_standard_data(data_dir, places, reviews)

    monkeypatch.setattr(prepare_data, "DEFAULT_DATA_DIR", data_dir)
    monkeypatch.setattr(prepare_data, "DEFAULT_OUT_DIR", official_dir)
    monkeypatch.setattr(
        sys,
        "argv",
        ["prepare_data.py", "--sources-file", str(sources), "--freeze"],
    )

    assert prepare_data.main() == 0
    assert (official_dir / "split_ids.json").exists()
    assert (official_dir / "split_ids.meta.json").exists()
    assert (official_dir / "places_test.csv").exists()
    meta = json.loads((official_dir / "split_ids.meta.json").read_text(encoding="utf-8"))
    assert meta["frozen"] is True
    for split in ("val", "test"):
        for row in read_csv(official_dir / f"places_{split}.csv"):
            assert row["origin"] == "team"


def test_prepare_freeze_khong_ghi_khi_val_test_rong(tmp_path: Path, monkeypatch, capsys):
    import prepare_data

    data_dir = tmp_path / "data"
    official_dir = tmp_path / "official-splits"
    sources = write_sources(tmp_path)
    write_standard_data(
        data_dir,
        [make_place(index, origin="public") for index in range(1, 6)],
        [make_review(index, str(index), origin="public") for index in range(1, 6)],
    )
    official_dir.mkdir(parents=True)
    sentinel = official_dir / "keep.txt"
    sentinel.write_text("giữ nguyên", encoding="utf-8")

    monkeypatch.setattr(prepare_data, "DEFAULT_DATA_DIR", data_dir)
    monkeypatch.setattr(prepare_data, "DEFAULT_OUT_DIR", official_dir)
    monkeypatch.setattr(
        sys,
        "argv",
        ["prepare_data.py", "--sources-file", str(sources), "--freeze"],
    )

    assert prepare_data.main() == 2
    assert "rỗng" in capsys.readouterr().out.lower()
    assert sorted(path.name for path in official_dir.iterdir()) == ["keep.txt"]
    assert sentinel.read_text(encoding="utf-8") == "giữ nguyên"


def test_freeze_lai_giu_nguyen_val_test_cap_nhat_chi_train(tmp_path: Path, monkeypatch):
    data_dir = tmp_path / "data"
    out_dir = tmp_path / "splits"
    sources = write_sources(tmp_path)
    places = [make_place(index) for index in range(1, 21)]
    reviews = [make_review(index, str(index)) for index in range(1, 21)]
    write_standard_data(data_dir, places, reviews)

    assert run_prepare(monkeypatch, data_dir, out_dir, sources, ["--freeze"]) == 0
    splits_before = read_all_split_ids(out_dir)
    val_text_before = {
        name: (out_dir / name).read_text(encoding="utf-8")
        for name in ("places_val.csv", "reviews_val.csv", "places_test.csv", "reviews_test.csv")
    }
    test_place_id = splits_before["test"][0]
    val_place_id = splits_before["val"][0]

    # Thêm địa điểm team mới + review của nó, và review team mới cho địa điểm val/test.
    places.append(make_place(21))
    reviews.append(make_review(2100, "21"))
    reviews.append(make_review(2000, test_place_id, text="Review mới cho địa điểm test đã freeze"))
    reviews.append(make_review(2001, val_place_id, text="Review mới cho địa điểm val đã freeze"))
    write_standard_data(data_dir, places, reviews)

    assert run_prepare(monkeypatch, data_dir, out_dir, sources, ["--freeze"]) == 0
    splits_after = read_all_split_ids(out_dir)

    assert splits_after["val"] == splits_before["val"]
    assert splits_after["test"] == splits_before["test"]
    assert "21" in splits_after["train"]
    assert "21" not in splits_after["val"] and "21" not in splits_after["test"]
    assert splits_after["train"] == sorted(
        set(splits_before["train"]) | {"21"}, key=lambda value: int(value)
    )

    # Các dòng trong val/test giữ nguyên từng chữ sau khi freeze lại.
    for name, before_text in val_text_before.items():
        assert (out_dir / name).read_text(encoding="utf-8") == before_text

    reviews_train = read_csv(out_dir / "reviews_train.csv")
    all_review_ids = {
        row["id"]
        for split in ("train", "val", "test")
        for row in read_csv(out_dir / f"reviews_{split}.csv")
    }
    assert any(row["id"] == "2100" and row["place_id"] == "21" for row in reviews_train)
    assert "2000" not in {row["id"] for row in reviews_train}
    assert "2001" not in {row["id"] for row in reviews_train}
    assert "2000" not in all_review_ids
    assert "2001" not in all_review_ids
    report = json.loads((out_dir / "split_report.json").read_text(encoding="utf-8"))
    assert any("freeze" in issue for issue in report["issues"])
    meta = json.loads((out_dir / "split_ids.meta.json").read_text(encoding="utf-8"))
    assert meta["frozen"] is True


def test_synthetic_freeze_lai_giu_nguyen_val_test_cap_nhat_chi_train(tmp_path: Path, monkeypatch):
    data_dir = tmp_path / "data"
    out_dir = tmp_path / "splits"
    sources = write_sources(tmp_path)
    places = [make_place(index, origin="synthetic") for index in range(1, 21)]
    reviews = [make_review(index, str(index), origin="synthetic") for index in range(1, 21)]
    write_standard_data(data_dir, places, reviews)

    assert run_prepare(monkeypatch, data_dir, out_dir, sources, ["--freeze"]) == 0
    splits_before = read_all_split_ids(out_dir)
    val_text_before = {
        name: (out_dir / name).read_text(encoding="utf-8")
        for name in ("places_val.csv", "reviews_val.csv", "places_test.csv", "reviews_test.csv")
    }
    test_place_id = splits_before["test"][0]
    val_place_id = splits_before["val"][0]

    places.append(make_place(21, origin="synthetic"))
    reviews.append(make_review(2100, "21", origin="synthetic"))
    reviews.append(make_review(
        2000, test_place_id, origin="synthetic", text="Review mới cho địa điểm test synthetic đã freeze",
    ))
    reviews.append(make_review(
        2001, val_place_id, origin="synthetic", text="Review mới cho địa điểm val synthetic đã freeze",
    ))
    write_standard_data(data_dir, places, reviews)

    assert run_prepare(monkeypatch, data_dir, out_dir, sources, ["--freeze"]) == 0
    splits_after = read_all_split_ids(out_dir)

    assert splits_after["val"] == splits_before["val"]
    assert splits_after["test"] == splits_before["test"]
    assert "21" in splits_after["train"]
    assert "21" not in splits_after["val"] and "21" not in splits_after["test"]
    for name, before_text in val_text_before.items():
        assert (out_dir / name).read_text(encoding="utf-8") == before_text

    reviews_train = read_csv(out_dir / "reviews_train.csv")
    all_review_ids = {
        row["id"]
        for split in ("train", "val", "test")
        for row in read_csv(out_dir / f"reviews_{split}.csv")
    }
    assert any(row["id"] == "2100" and row["place_id"] == "21" for row in reviews_train)
    assert "2000" not in all_review_ids and "2001" not in all_review_ids
    report = json.loads((out_dir / "split_report.json").read_text(encoding="utf-8"))
    assert any("freeze" in issue for issue in report["issues"])
    assert report["test_origins"] == ["synthetic"]
    meta = json.loads((out_dir / "split_ids.meta.json").read_text(encoding="utf-8"))
    assert meta["frozen"] is True and meta["origin"] == "synthetic"


def test_official_split_ready_chap_nhan_split_synthetic_da_freeze(tmp_path: Path, monkeypatch):
    import train_eval

    data_dir = tmp_path / "data"
    splits_dir = tmp_path / "splits"
    places = [make_place(index, origin="synthetic") for index in range(1, 21)]
    reviews = [make_review(index, str(index), origin="synthetic") for index in range(1, 21)]
    write_standard_data(data_dir, places, reviews)

    assert run_prepare(monkeypatch, data_dir, splits_dir, write_sources(tmp_path), ["--freeze"]) == 0
    assert train_eval.official_split_ready(splits_dir) is True

    # Nếu trộn origin trong val/test thì không được coi là split chính thức.
    test_path = splits_dir / "places_test.csv"
    rows = read_csv(test_path)
    rows[0]["origin"] = "public"
    write_csv(test_path, PLACE_HEADER + ["created_at"], rows)
    assert train_eval.official_split_ready(splits_dir) is False


def test_train_eval_load_splits_giu_review_public_khong_place_id(tmp_path: Path, monkeypatch):
    import train_eval

    data_dir = tmp_path / "data"
    splits_dir = tmp_path / "splits"
    places = [make_place(index) for index in range(1, 11)]
    reviews = [make_review(index, str(index)) for index in range(1, 11)]
    reviews.append(make_review(1000, "", origin="public", text="Đánh giá công khai"))
    write_standard_data(data_dir, places, reviews)
    assert run_prepare(monkeypatch, data_dir, splits_dir, write_sources(tmp_path)) == 0

    monkeypatch.setattr(train_eval, "DATA_DIR", data_dir)
    monkeypatch.setattr(train_eval, "SPLITS_DIR", splits_dir)
    data = train_eval.load_splits()

    assert any(row["id"] == "1000" and row["place_id"] == "" for row in data["reviews_train"])
    assert data["places_test"] and all(row["origin"] == "team" for row in data["places_test"])
    assert data["reviews_test"] and all(row["origin"] == "team" for row in data["reviews_test"])


def test_train_eval_dung_ro_khi_prepare_that_bai(tmp_path: Path, monkeypatch, capsys):
    import train_eval

    data_dir = tmp_path / "data"
    places = [make_place(index, origin="public") for index in range(1, 6)]
    reviews = [make_review(index, str(index), origin="public") for index in range(1, 6)]
    write_standard_data(data_dir, places, reviews)
    monkeypatch.setattr(train_eval, "DATA_DIR", data_dir)
    monkeypatch.setattr(train_eval, "SPLITS_DIR", tmp_path / "splits")
    monkeypatch.setattr(train_eval, "REPORTS_DIR", tmp_path / "reports")
    monkeypatch.setattr(train_eval, "ARTIFACTS_DIR", tmp_path / "artifacts")
    monkeypatch.setattr(
        sys,
        "argv",
        [
            "train_eval.py",
            "--allow-synthetic",
            "--sources-file", str(write_sources(tmp_path)),
        ],
    )

    code = train_eval.main()

    assert code == 2
    output = capsys.readouterr().out
    assert "rỗng" in output.lower() or "prepare_data" in output.lower()
    assert not (tmp_path / "splits").exists()
    assert not (tmp_path / "reports").exists()
