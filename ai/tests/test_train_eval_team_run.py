"""Test chạy trọn train_eval.py --no-phobert với dữ liệu team giả trong thư mục tạm."""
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


def write_team_data(data_dir: Path, place_count: int = 14) -> None:
    places: list[dict[str, object]] = []
    reviews: list[dict[str, object]] = []
    labels = ["positive", "neutral", "negative"]
    phrases = {
        "positive": "rất đáng ghé thăm và nên quay lại",
        "neutral": "bình thường, phù hợp dạo chơi ngắn",
        "negative": "khá thất vọng vì đông và bẩn",
    }
    review_id = 0
    for index in range(1, place_count + 1):
        tags = "di-tich;pho-co" if index % 2 else "check-in;ngoai-troi"
        places.append({
            "id": str(index),
            "name": f"Địa điểm team thử nghiệm {index}",
            "description": (
                f"Mô tả riêng của địa điểm team thử nghiệm số {index} "
                f"với không gian {'cổ kính' if index % 2 else 'hiện đại'} để huấn luyện thử."
            ),
            "tags": tags,
            "source": f"team:place:{index}",
            "license": "unknown",
            "origin": "team",
        })
        for offset in range(3):
            review_id += 1
            label = labels[(index + offset) % 3]
            reviews.append({
                "id": str(review_id),
                "place_id": str(index),
                "text": (
                    f"Trải nghiệm {phrases[label]} tại địa điểm team thử nghiệm số {index} "
                    f"lần ghé thứ {offset + 1}"
                ),
                "label": label,
                "source": f"team:review:{review_id}",
                "license": "unknown",
                "annotator": "tester",
                "origin": "team",
            })
    write_csv(data_dir / "places.csv", PLACE_HEADER, places)
    write_csv(data_dir / "reviews.csv", REVIEW_HEADER, reviews)


def test_train_eval_chay_tron_no_phobert_voi_du_lieu_team_tam(
    tmp_path: Path, monkeypatch, capfd
):
    import train_eval

    data_dir = tmp_path / "data"
    splits_dir = tmp_path / "splits"
    reports_dir = tmp_path / "reports"
    artifacts_dir = tmp_path / "artifacts"
    sources = tmp_path / "SOURCES.md"
    sources.write_text(
        "# Nguồn dữ liệu\n\n## nhóm tự thu\n- origin: team\n- Giấy phép: unknown\n",
        encoding="utf-8",
    )
    write_team_data(data_dir)

    monkeypatch.setattr(train_eval, "DATA_DIR", data_dir)
    monkeypatch.setattr(train_eval, "SPLITS_DIR", splits_dir)
    monkeypatch.setattr(train_eval, "REPORTS_DIR", reports_dir)
    monkeypatch.setattr(train_eval, "ARTIFACTS_DIR", artifacts_dir)
    monkeypatch.setenv("AI_MOCK", "0")
    monkeypatch.setattr(
        sys,
        "argv",
        ["train_eval.py", "--no-phobert", "--sources-file", str(sources)],
    )

    code = train_eval.main()
    output = capfd.readouterr().out

    assert code == 0
    assert "origin=team" in output
    assert "demo tổng hợp" not in output.lower()

    # Split và báo cáo/artifact được ghi vào thư mục tạm; không đụng thư mục split chính thức.
    assert not splits_dir.exists()
    metrics_path = reports_dir / "metrics.json"
    comparison_path = reports_dir / "model_comparison.md"
    error_path = reports_dir / "error_analysis.md"
    assert metrics_path.exists() and comparison_path.exists() and error_path.exists()

    metrics = json.loads(metrics_path.read_text(encoding="utf-8"))
    assert metrics["origin"] == "team"
    assert metrics["origin_counts"] == {"team": 56}
    assert "warning" not in metrics
    assert metrics["phobert"]["status"] == "skipped"
    assert metrics["data"]["origin"] == "team"
    assert metrics["data"]["split_frozen"] is False
    assert metrics["data"]["places_train"] > 0
    assert metrics["data"]["places_val"] > 0
    assert metrics["data"]["places_test"] > 0
    assert metrics["data"]["reviews_test"] > 0
    assert "lr" in metrics["sentiment"] and "svm" in metrics["sentiment"]
    assert "lr" in metrics["tags"] and "svm" in metrics["tags"]

    comparison = comparison_path.read_text(encoding="utf-8")
    error_analysis = error_path.read_text(encoding="utf-8")
    for text in (comparison, error_analysis):
        assert "origin=team" in text
        assert "demo tổng hợp" not in text.lower()

    baseline_dir = artifacts_dir / "baseline"
    for filename in ("sentiment.joblib", "tags.joblib", "sentiment_svm.joblib", "tags_svm.joblib"):
        assert (baseline_dir / filename).exists()
    metadata = json.loads((baseline_dir / "METADATA.json").read_text(encoding="utf-8"))
    assert metadata["origin"] == "team"
    assert "warning" not in metadata
    assert all(item["origin"] == "team" for item in metadata["artifacts"].values())


def test_train_eval_freeze_ghi_split_chinh_thuc(tmp_path: Path, monkeypatch, capfd):
    import train_eval

    data_dir = tmp_path / "data"
    splits_dir = tmp_path / "official-splits"
    reports_dir = tmp_path / "reports"
    artifacts_dir = tmp_path / "artifacts"
    sources = tmp_path / "SOURCES.md"
    sources.write_text(
        "# Nguồn dữ liệu\n\n## nhóm tự thu\n- origin: team\n- Giấy phép: unknown\n",
        encoding="utf-8",
    )
    write_team_data(data_dir)

    monkeypatch.setattr(train_eval, "DATA_DIR", data_dir)
    monkeypatch.setattr(train_eval, "SPLITS_DIR", splits_dir)
    monkeypatch.setattr(train_eval, "REPORTS_DIR", reports_dir)
    monkeypatch.setattr(train_eval, "ARTIFACTS_DIR", artifacts_dir)
    monkeypatch.setenv("AI_MOCK", "0")
    monkeypatch.setattr(
        sys,
        "argv",
        ["train_eval.py", "--no-phobert", "--freeze", "--sources-file", str(sources)],
    )

    assert train_eval.main() == 0
    assert "origin=team" in capfd.readouterr().out
    assert (splits_dir / "split_ids.json").exists()
    assert (splits_dir / "places_test.csv").exists()
    meta = json.loads((splits_dir / "split_ids.meta.json").read_text(encoding="utf-8"))
    assert meta["frozen"] is True
    metrics = json.loads((reports_dir / "metrics.json").read_text(encoding="utf-8"))
    assert metrics["origin"] == "team"
    assert metrics["data"]["split_frozen"] is True
    assert metrics["data"]["split_source"].endswith("ai/data/splits/split_ids.json") or "official-splits" in metrics["data"]["split_source"]


def test_train_eval_doc_split_frozen_canh_bao_du_lieu_nguon_chua_nam_trong_split(
    tmp_path: Path, monkeypatch, capfd
):
    import train_eval

    data_dir = tmp_path / "data"
    splits_dir = tmp_path / "official-splits"
    sources = tmp_path / "SOURCES.md"
    sources.write_text(
        "# Nguồn dữ liệu\n\n## nhóm tự thu\n- origin: team\n- Giấy phép: unknown\n",
        encoding="utf-8",
    )
    write_team_data(data_dir, place_count=14)

    monkeypatch.setattr(train_eval, "DATA_DIR", data_dir)
    monkeypatch.setattr(train_eval, "SPLITS_DIR", splits_dir)
    monkeypatch.setattr(train_eval, "REPORTS_DIR", tmp_path / "reports-1")
    monkeypatch.setattr(train_eval, "ARTIFACTS_DIR", tmp_path / "artifacts-1")
    monkeypatch.setenv("AI_MOCK", "0")
    monkeypatch.setattr(
        sys,
        "argv",
        ["train_eval.py", "--no-phobert", "--freeze", "--sources-file", str(sources)],
    )
    assert train_eval.main() == 0
    output_after_freeze = capfd.readouterr().out
    assert "chưa nằm trong split" not in output_after_freeze.lower()

    # Dữ liệu nguồn có thêm 1 địa điểm + 3 đánh giá của địa điểm mới, chưa nằm trong split đã freeze.
    write_team_data(data_dir, place_count=15)
    monkeypatch.setattr(train_eval, "REPORTS_DIR", tmp_path / "reports-2")
    monkeypatch.setattr(train_eval, "ARTIFACTS_DIR", tmp_path / "artifacts-2")
    monkeypatch.setattr(
        sys,
        "argv",
        ["train_eval.py", "--no-phobert", "--sources-file", str(sources)],
    )

    assert train_eval.main() == 0
    output = capfd.readouterr().out
    assert "chưa nằm trong split" in output.lower()
    assert "4 dòng" in output
    assert "1 địa điểm" in output
    assert "3 đánh giá" in output


def test_train_eval_khong_freeze_doc_dung_split_chinh_thuc_da_co(tmp_path: Path, monkeypatch, capfd):
    import train_eval

    data_dir = tmp_path / "data"
    splits_dir = tmp_path / "official-splits"
    sources = tmp_path / "SOURCES.md"
    sources.write_text(
        "# Nguồn dữ liệu\n\n## nhóm tự thu\n- origin: team\n- Giấy phép: unknown\n",
        encoding="utf-8",
    )
    write_team_data(data_dir, place_count=14)

    monkeypatch.setattr(train_eval, "DATA_DIR", data_dir)
    monkeypatch.setattr(train_eval, "SPLITS_DIR", splits_dir)
    monkeypatch.setattr(train_eval, "REPORTS_DIR", tmp_path / "reports-1")
    monkeypatch.setattr(train_eval, "ARTIFACTS_DIR", tmp_path / "artifacts-1")
    monkeypatch.setenv("AI_MOCK", "0")
    monkeypatch.setattr(
        sys,
        "argv",
        ["train_eval.py", "--no-phobert", "--freeze", "--sources-file", str(sources)],
    )
    assert train_eval.main() == 0
    capfd.readouterr()

    split_ids_before = (splits_dir / "split_ids.json").read_bytes()
    places_train_before = (splits_dir / "places_train.csv").read_bytes()
    places_test_before = (splits_dir / "places_test.csv").read_bytes()
    official_files = sorted(path.name for path in splits_dir.iterdir())

    # Thêm địa điểm team mới vào dữ liệu; nếu chia lại sẽ thành 10/2/3 thay vì 9/2/3.
    write_team_data(data_dir, place_count=15)
    reports_2 = tmp_path / "reports-2"
    artifacts_2 = tmp_path / "artifacts-2"
    monkeypatch.setattr(train_eval, "REPORTS_DIR", reports_2)
    monkeypatch.setattr(train_eval, "ARTIFACTS_DIR", artifacts_2)
    monkeypatch.setattr(
        sys,
        "argv",
        ["train_eval.py", "--no-phobert", "--sources-file", str(sources)],
    )

    assert train_eval.main() == 0
    output = capfd.readouterr().out
    assert "split chính thức" in output.lower()

    # Không ghi đè/không đụng split chính thức và dùng đúng split đã khóa.
    assert (splits_dir / "split_ids.json").read_bytes() == split_ids_before
    assert (splits_dir / "places_train.csv").read_bytes() == places_train_before
    assert (splits_dir / "places_test.csv").read_bytes() == places_test_before
    assert sorted(path.name for path in splits_dir.iterdir()) == official_files

    metrics = json.loads((reports_2 / "metrics.json").read_text(encoding="utf-8"))
    assert metrics["data"]["split_frozen"] is True
    assert metrics["data"]["places_train"] == 9
    assert metrics["data"]["places_val"] == 2
    assert metrics["data"]["places_test"] == 3


def write_synthetic_data(data_dir: Path, place_count: int = 14) -> None:
    places: list[dict[str, object]] = []
    reviews: list[dict[str, object]] = []
    labels = ["positive", "neutral", "negative"]
    phrases = {
        "positive": "rất đáng ghé thăm và nên quay lại",
        "neutral": "bình thường, phù hợp dạo chơi ngắn",
        "negative": "khá thất vọng vì đông và bẩn",
    }
    review_id = 0
    for index in range(1, place_count + 1):
        tags = "di-tich;pho-co" if index % 2 else "check-in;ngoai-troi"
        places.append({
            "id": str(index),
            "name": f"Địa điểm tổng hợp thử nghiệm {index}",
            "description": f"Mô tả tổng hợp của địa điểm thử nghiệm số {index} để huấn luyện thử.",
            "tags": tags,
            "source": f"seed-demo:place:{index}",
            "license": "CC0-1.0",
            "origin": "synthetic",
        })
        for offset in range(3):
            review_id += 1
            label = labels[(index + offset) % 3]
            reviews.append({
                "id": str(review_id),
                "place_id": str(index),
                "text": (
                    f"Trải nghiệm tổng hợp {phrases[label]} tại địa điểm thử nghiệm số {index} "
                    f"lần ghé thứ {offset + 1}"
                ),
                "label": label,
                "source": f"seed-demo:review:{review_id}",
                "license": "CC0-1.0",
                "annotator": "synthetic-demo",
                "origin": "synthetic",
            })
    write_csv(data_dir / "places.csv", PLACE_HEADER, places)
    write_csv(data_dir / "reviews.csv", REVIEW_HEADER, reviews)


def test_train_eval_chay_tren_synthetic_co_allow_synthetic_va_ghi_bao_cao_ky_thuat(
    tmp_path: Path, monkeypatch, capfd
):
    import train_eval

    data_dir = tmp_path / "data"
    splits_dir = tmp_path / "splits"
    reports_dir = tmp_path / "reports"
    artifacts_dir = tmp_path / "artifacts"
    sources = tmp_path / "SOURCES.md"
    sources.write_text(
        "# Nguồn dữ liệu\n\n## synthetic-demo\n- origin: synthetic\n- Giấy phép: CC0-1.0\n",
        encoding="utf-8",
    )
    write_synthetic_data(data_dir)

    monkeypatch.setattr(train_eval, "DATA_DIR", data_dir)
    monkeypatch.setattr(train_eval, "SPLITS_DIR", splits_dir)
    monkeypatch.setattr(train_eval, "REPORTS_DIR", reports_dir)
    monkeypatch.setattr(train_eval, "ARTIFACTS_DIR", artifacts_dir)
    monkeypatch.setenv("AI_MOCK", "0")
    monkeypatch.setattr(
        sys,
        "argv",
        [
            "train_eval.py", "--no-phobert", "--allow-synthetic",
            "--sources-file", str(sources),
        ],
    )

    code = train_eval.main()
    output = capfd.readouterr().out

    assert code == 0
    assert "origin=synthetic" in output
    assert "báo cáo kỹ thuật" in output.lower()
    assert "không được trình bày như dữ liệu người dùng thật" in output.lower()
    assert not splits_dir.exists()

    metrics = json.loads((reports_dir / "metrics.json").read_text(encoding="utf-8"))
    assert metrics["origin"] == "synthetic"
    assert metrics["data"]["places_train"] > 0
    assert metrics["data"]["places_val"] > 0
    assert metrics["data"]["places_test"] > 0
    assert metrics["data"]["reviews_test"] > 0
    assert "báo cáo kỹ thuật" in metrics["warning"].lower()
    assert "không được trình bày như dữ liệu người dùng thật" in metrics["warning"].lower()

    comparison = (reports_dir / "model_comparison.md").read_text(encoding="utf-8")
    error_analysis = (reports_dir / "error_analysis.md").read_text(encoding="utf-8")
    for text in (comparison, error_analysis):
        assert "origin=synthetic" in text
        assert "báo cáo kỹ thuật" in text.lower()
        assert "không dùng làm kết quả báo cáo" not in text.lower()

    metadata = json.loads((artifacts_dir / "baseline" / "METADATA.json").read_text(encoding="utf-8"))
    assert metadata["origin"] == "synthetic"
    assert "báo cáo kỹ thuật" in metadata["warning"].lower()
    assert all(item["origin"] == "synthetic" for item in metadata["artifacts"].values())
