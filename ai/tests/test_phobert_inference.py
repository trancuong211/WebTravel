"""Test đồng bộ PhoBERT: tách từ VnCoreNLP, tối đa 256 token, ngưỡng từng thẻ.

Không gọi mạng và không tải trọng số PhoBERT thật; tokenizer/model được giả lập.
"""
from __future__ import annotations

import math
from pathlib import Path

import pytest

import app.models as models
from app import phobert_text


class FakeNoGrad:
    def __enter__(self):
        return None

    def __exit__(self, *_args):
        return False


class FakeTensor:
    def __init__(self, data):
        self.data = data

    def __getitem__(self, index):
        return FakeTensor(self.data[index])

    def tolist(self):
        return list(self.data)


class FakeTorch:
    @staticmethod
    def no_grad():
        return FakeNoGrad()

    @staticmethod
    def sigmoid(values):
        data = values.tolist() if hasattr(values, "tolist") else list(values)
        return FakeTensor([1.0 / (1.0 + math.exp(-float(v))) for v in data])

    @staticmethod
    def softmax(values, dim=-1):
        data = values.tolist() if hasattr(values, "tolist") else list(values)
        highest = max(data)
        exps = [math.exp(float(v) - highest) for v in data]
        total = sum(exps)
        return FakeTensor([value / total for value in exps])


class FakeConfig:
    def __init__(self, id2label):
        self.id2label = id2label
        self.num_labels = len(id2label)


class FakeBatchEncoding(dict):
    pass


class FakeTokenizer:
    def __init__(self):
        self.calls = []

    def __call__(self, texts, **kwargs):
        self.calls.append({"texts": texts, **kwargs})
        return FakeBatchEncoding(
            {
                "input_ids": FakeTensor([[1, 2]]),
                "attention_mask": FakeTensor([[1, 1]]),
            }
        )


class FakeModel:
    def __init__(self, id2label, logits):
        self.config = FakeConfig(id2label)
        self.logits = logits

    def __call__(self, **_encoded):
        class Output:
            pass

        output = Output()
        output.logits = FakeTensor([self.logits])
        return output


@pytest.fixture(autouse=True)
def reset_phobert_cache(monkeypatch):
    monkeypatch.setattr(phobert_text, "_segmenter", None)
    models.clear_cache()
    yield
    models.clear_cache()


def make_transformer_dir(tmp_path: Path, name: str) -> Path:
    path = tmp_path / name
    path.mkdir(parents=True, exist_ok=True)
    (path / "config.json").write_text("{}", encoding="utf-8")
    return path


def setup_fake_transformer(monkeypatch, path: Path, model: FakeModel, tokenizer: FakeTokenizer):
    monkeypatch.setattr(models, "_transformer_dir", lambda *_args, **_kwargs: path)
    monkeypatch.setattr(
        models,
        "_load_transformer",
        lambda *_args, **_kwargs: (tokenizer, model, FakeTorch),
    )


def test_predict_tags_phobert_tach_tu_max_length_va_nguong_tung_the(tmp_path: Path, monkeypatch):
    path = make_transformer_dir(tmp_path, "phobert_tags")
    # Thứ tự trong thresholds.json khác thứ tự id2label của model: phải map theo tên thẻ.
    (path / "thresholds.json").write_text(
        '{"labels": ["an-uong", "di-tich"], "thresholds": [0.2, 0.8]}',
        encoding="utf-8",
    )
    tokenizer = FakeTokenizer()
    model = FakeModel(id2label={0: "di-tich", 1: "an-uong"}, logits=[0.0, 0.0])
    setup_fake_transformer(monkeypatch, path, model, tokenizer)
    seen: list[str] = []
    monkeypatch.setattr(
        models,
        "segment_texts",
        lambda texts: seen.extend(texts) or [f"SEG|{text}" for text in texts],
    )

    result = models.predict_tags("Hồ Gươm")

    assert seen == ["Hồ Gươm"]
    assert tokenizer.calls[0]["texts"] == ["SEG|Hồ Gươm"]
    assert tokenizer.calls[0]["max_length"] == 256
    assert tokenizer.calls[0]["truncation"] is True
    # di-tich: 0.5 < 0.8 (loại); an-uong: 0.5 >= 0.2 (giữ).
    assert [item["slug"] for item in result] == ["an-uong"]
    assert result[0]["score"] == pytest.approx(0.5)


def test_predict_tags_phobert_thieu_thresholds_dung_mac_dinh(tmp_path: Path, monkeypatch):
    path = make_transformer_dir(tmp_path, "phobert_tags")
    tokenizer = FakeTokenizer()
    model = FakeModel(id2label={0: "an-uong", 1: "di-tich"}, logits=[0.0, 0.0])
    setup_fake_transformer(monkeypatch, path, model, tokenizer)
    monkeypatch.setattr(models, "segment_texts", lambda texts: list(texts))
    monkeypatch.delenv("AI_TAG_THRESHOLD", raising=False)

    result = models.predict_tags("Hồ Gươm")

    assert {item["slug"] for item in result} == {"an-uong", "di-tich"}
    assert all(item["score"] == pytest.approx(0.5) for item in result)


def test_predict_sentiment_phobert_tach_tu_va_max_length(tmp_path: Path, monkeypatch):
    path = make_transformer_dir(tmp_path, "phobert_sentiment")
    tokenizer = FakeTokenizer()
    model = FakeModel(
        id2label={0: "negative", 1: "neutral", 2: "positive"},
        logits=[0.0, 0.0, 2.0],
    )
    setup_fake_transformer(monkeypatch, path, model, tokenizer)
    monkeypatch.setattr(
        models,
        "segment_texts",
        lambda texts: [f"SEG|{text}" for text in texts],
    )

    result = models.predict_sentiment("Không gian rất đẹp")

    assert tokenizer.calls[0]["texts"] == ["SEG|Không gian rất đẹp"]
    assert tokenizer.calls[0]["max_length"] == 256
    assert result["label"] == "positive"
    assert result["score"] > 0.5


def test_predict_phobert_loi_tach_tu_thanh_model_unavailable(tmp_path: Path, monkeypatch):
    path = make_transformer_dir(tmp_path, "phobert_tags")
    model = FakeModel(id2label={0: "an-uong"}, logits=[0.0])
    setup_fake_transformer(monkeypatch, path, model, FakeTokenizer())

    def broken_segment(_texts):
        raise phobert_text.PhobertTextError("Không nạp được VnCoreNLP (cần Java 11+)")

    monkeypatch.setattr(models, "segment_texts", broken_segment)

    with pytest.raises(models.ModelUnavailable, match="VnCoreNLP"):
        models.predict_tags("Hồ Gươm")

    with pytest.raises(models.ModelUnavailable, match="VnCoreNLP"):
        models.predict_sentiment("Hồ Gươm")


def test_phobert_text_loi_khi_thieu_thu_vien_hoac_model(tmp_path: Path, monkeypatch):
    # Không có thư mục model VnCoreNLP -> báo lỗi tiếng Việt rõ ràng.
    monkeypatch.setenv("VNCORENLP_DIR", str(tmp_path / "khong-co"))
    with pytest.raises(phobert_text.PhobertTextError, match="VnCoreNLP"):
        phobert_text.segment_texts(["Hồ Gươm"])

    # Có thư mục model nhưng thiếu py_vncorenlp -> báo lỗi tiếng Việt.
    model_dir = tmp_path / "vncorenlp"
    model_dir.mkdir()
    monkeypatch.setenv("VNCORENLP_DIR", str(model_dir))
    monkeypatch.setitem(__import__("sys").modules, "py_vncorenlp", None)
    with pytest.raises(phobert_text.PhobertTextError, match="py_vncorenlp"):
        phobert_text.segment_texts(["Hồ Gươm"])


def test_segment_texts_dung_vncorenlp_va_ghep_cau(monkeypatch):
    class FakeSegmenter:
        def word_segment(self, text):
            return ["Hồ_Gươm", f"đẹp_{len(text.split())}"]

    monkeypatch.setattr(phobert_text, "_get_segmenter", lambda: FakeSegmenter())

    assert phobert_text.segment_texts(["Hồ Gươm đẹp"]) == ["Hồ_Gươm đẹp_3"]
    assert phobert_text.segment_texts([]) == []


def test_train_eval_dung_chung_max_length_va_tach_tu_vncore_nlp(monkeypatch):
    import sys

    SCRIPTS_DIR = Path(__file__).resolve().parents[1] / "scripts"
    if str(SCRIPTS_DIR) not in sys.path:
        sys.path.insert(0, str(SCRIPTS_DIR))
    import train_eval

    assert train_eval.PHOBERT_MAX_LENGTH == 256
    assert phobert_text.PHOBERT_MAX_LENGTH == 256

    class FakeSegmenter:
        def word_segment(self, text):
            return [f"VN|{text}"]

    monkeypatch.setattr(phobert_text, "_get_segmenter", lambda: FakeSegmenter())
    assert train_eval.phobert_segment(["Hồ Gươm"]) == ["VN|Hồ Gươm"]


def test_train_eval_bao_unavailable_khi_thieu_tach_tu(monkeypatch):
    import sys
    import types

    SCRIPTS_DIR = Path(__file__).resolve().parents[1] / "scripts"
    if str(SCRIPTS_DIR) not in sys.path:
        sys.path.insert(0, str(SCRIPTS_DIR))
    import train_eval

    # Giả lập torch/transformers luôn có mặt để test không phụ thuộc máy đang cài gì;
    # mục tiêu là kiểm tra bước tách từ được gọi và lỗi của nó được báo đúng.
    monkeypatch.setitem(sys.modules, "torch", types.ModuleType("torch"))
    monkeypatch.setitem(sys.modules, "transformers", types.ModuleType("transformers"))

    def broken():
        raise phobert_text.PhobertTextError("Chưa cài py_vncorenlp để tách từ cho PhoBERT")

    monkeypatch.setattr(phobert_text, "ensure_available", broken)
    reason = train_eval.phobert_available_reason()

    assert reason is not None
    assert "py_vncorenlp" in reason or "tách từ" in reason


def test_requirements_ml_co_vncorenlp_va_khong_phu_thuoc_pyvi():
    requirements = (Path(__file__).resolve().parents[1] / "requirements-ml.txt").read_text(
        encoding="utf-8"
    )
    assert "py_vncorenlp" in requirements
    assert "pyvi" not in requirements
