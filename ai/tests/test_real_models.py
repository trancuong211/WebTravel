"""Test hợp đồng API nội bộ khi dùng mô hình thật (AI_MOCK=0).

Các test này dùng mô hình cơ sở đã lưu trong `ai/artifacts/baseline/`
(sinh bởi `python ai/scripts/train_eval.py`). Chúng không phụ thuộc PhoBERT
hay mô hình embedding tải từ mạng.
"""
import pytest
from fastapi.testclient import TestClient

import app.models as models
from app.main import app

INTERNAL_KEY = "test-internal-key"
BASELINE_DIR = models.DEFAULT_ARTIFACT_DIR / "baseline"


@pytest.fixture
def real_client(monkeypatch):
    monkeypatch.setenv("AI_INTERNAL_KEY", INTERNAL_KEY)
    monkeypatch.setenv("AI_MOCK", "0")
    monkeypatch.delenv("AI_TAG_MODEL_DIR", raising=False)
    monkeypatch.delenv("AI_SENTIMENT_MODEL_DIR", raising=False)
    monkeypatch.delenv("AI_ARTIFACT_DIR", raising=False)
    monkeypatch.setenv("AI_TAG_MODEL", str(BASELINE_DIR / "tags.joblib"))
    monkeypatch.setenv("AI_SENTIMENT_MODEL", str(BASELINE_DIR / "sentiment.joblib"))
    models.clear_cache()
    yield TestClient(app)
    models.clear_cache()


def require_baseline():
    for name in ("tags.joblib", "sentiment.joblib"):
        if not (BASELINE_DIR / name).exists():
            pytest.skip(
                f"Thiếu {BASELINE_DIR / name}; chạy python ai/scripts/train_eval.py để kiểm thử mô hình thật."
            )


def test_predict_tags_voi_mo_hinh_that(real_client):
    require_baseline()
    response = real_client.post(
        "/predict/tags",
        json={"text": "Hồ Hoàn Kiếm là di tích lịch sử và phố cổ Hà Nội"},
        headers={"X-Internal-Key": INTERNAL_KEY},
    )

    assert response.status_code == 200
    assert "X-AI-Mock" not in response.headers
    tags = response.json()["tags"]
    assert isinstance(tags, list)
    assert len(tags) > 0
    for item in tags:
        assert isinstance(item["slug"], str) and item["slug"]
        assert 0.0 <= item["score"] <= 1.0


def test_predict_sentiment_voi_mo_hinh_that(real_client):
    require_baseline()
    response = real_client.post(
        "/predict/sentiment",
        json={"text": "Không gian rất đẹp và thoải mái, tôi rất thích"},
        headers={"X-Internal-Key": INTERNAL_KEY},
    )

    assert response.status_code == 200
    assert "X-AI-Mock" not in response.headers
    body = response.json()
    assert body["label"] in {"positive", "neutral", "negative"}
    assert 0.0 <= body["score"] <= 1.0


def test_thieu_mo_hinh_that_tra_503(real_client, monkeypatch, tmp_path):
    monkeypatch.setenv("AI_TAG_MODEL", str(tmp_path / "khong-ton-tai.joblib"))
    monkeypatch.setenv("AI_SENTIMENT_MODEL", str(tmp_path / "khong-ton-tai.joblib"))
    models.clear_cache()

    tags = real_client.post(
        "/predict/tags",
        json={"text": "hồ gươm"},
        headers={"X-Internal-Key": INTERNAL_KEY},
    )
    sentiment = real_client.post(
        "/predict/sentiment",
        json={"text": "rất đẹp"},
        headers={"X-Internal-Key": INTERNAL_KEY},
    )

    assert tags.status_code == 503
    assert sentiment.status_code == 503
    assert "X-AI-Mock" not in tags.headers


def test_embed_khong_co_mo_hinh_that_tra_503(real_client, monkeypatch):
    class MissingModel:
        def __init__(self, *_args, **_kwargs):
            raise RuntimeError("không tải được mô hình trong môi trường test")

    monkeypatch.setenv("AI_EMBEDDING_MODEL", "khong-co-mo-hinh-nay")
    import sys
    import types

    fake_module = types.ModuleType("sentence_transformers")

    class SentenceTransformer:
        def __init__(self, name):
            raise RuntimeError(f"không tải được {name}")

    fake_module.SentenceTransformer = SentenceTransformer
    monkeypatch.setitem(sys.modules, "sentence_transformers", fake_module)
    models.clear_cache()

    response = real_client.post(
        "/embed",
        json={"text": "hồ gươm", "kind": "query"},
        headers={"X-Internal-Key": INTERNAL_KEY},
    )

    assert response.status_code == 503
    assert "X-AI-Mock" not in response.headers
