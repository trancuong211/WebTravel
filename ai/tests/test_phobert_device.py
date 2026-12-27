"""Test PhoBERT dùng CUDA khi có GPU, fallback CPU và giữ nguyên cấu hình khi OOM.

Không tải trọng số thật và không huấn luyện thật; torch/transformers được giả lập.
"""
from __future__ import annotations

import json
import sys
import types
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest

import app.models as models

SCRIPTS_DIR = Path(__file__).resolve().parents[1] / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))
import train_eval  # noqa: E402


# ---------------------------------------------------------------------------
# Giả lập torch/transformers cho train_eval


class TrainTensor:
    def __init__(self, value, device="cpu", moves=None):
        self.value = value
        self.device = device
        self.moves = moves if moves is not None else []

    def to(self, device):
        self.moves.append(device)
        return TrainTensor(self.value, device=device, moves=self.moves)

    def tolist(self):
        return list(self.value)


class TrainLogits:
    def __init__(self, rows: int, cols: int):
        self.rows = rows
        self.cols = cols

    def cpu(self):
        return self

    def numpy(self):
        return np.zeros((self.rows, self.cols), dtype=float)


class TrainArgmax:
    def __init__(self, rows: int):
        self.rows = rows

    def tolist(self):
        return [0] * self.rows


class TrainLoss:
    def __init__(self, logits):
        self.logits = logits
        self.backward_called = False

    def backward(self):
        self.backward_called = True


class TrainGenerator:
    def manual_seed(self, seed):
        return self


class TrainCuda:
    def __init__(self, available: bool, calls: dict):
        self.available = available
        self.calls = calls

    def is_available(self):
        return self.available

    def manual_seed(self, seed):
        self.calls["cuda_manual_seed"].append(seed)

    def manual_seed_all(self, seed):
        self.calls["cuda_manual_seed_all"].append(seed)


class TrainOptimizer:
    def __init__(self, params, **kwargs):
        self.params = params
        self.kwargs = kwargs
        self.zero_grad_calls = 0
        self.step_calls = 0

    def zero_grad(self):
        self.zero_grad_calls += 1

    def step(self):
        self.step_calls += 1


class TrainTensorDataset:
    def __init__(self, *tensors):
        self.tensors = tensors


class TrainDataLoader:
    def __init__(self, dataset, batch_size=1, shuffle=False, generator=None):
        self.dataset = dataset
        self.batch_size = batch_size
        self.shuffle = shuffle
        self.generator = generator
        TrainFakeModules.loaders.append(self)

    def __iter__(self):
        # Đủ để kiểm tra thiết bị/batch size; mỗi epoch trả một batch.
        yield tuple(self.dataset.tensors)


class TrainTorch:
    long = "long"
    float32 = "float32"

    def __init__(self, cuda_available: bool, calls: dict, loaders: list):
        self.cuda = TrainCuda(cuda_available, calls)
        self.calls = calls
        self.loaders = loaders
        self.nn = SimpleNamespace(
            BCEWithLogitsLoss=lambda: (lambda logits, targets: TrainLoss(logits)),
            utils=SimpleNamespace(
                clip_grad_norm_=lambda params, max_norm: calls["clip_grad"].append(max_norm)
            ),
        )
        self.optim = SimpleNamespace(AdamW=lambda params, **kwargs: TrainOptimizer(params, **kwargs))
        self.utils = SimpleNamespace(data=SimpleNamespace(
            DataLoader=TrainDataLoader,
            TensorDataset=TrainTensorDataset,
        ))

    def device(self, name):
        return name

    def manual_seed(self, seed):
        self.calls["manual_seed"].append(seed)

    def tensor(self, value, dtype=None):
        if isinstance(value, TrainTensor):
            return TrainTensor(value.value, value.device, value.moves)
        return TrainTensor(value)

    def Generator(self):
        return TrainGenerator()

    def no_grad(self):
        class NoGrad:
            def __enter__(self):
                return None

            def __exit__(self, *args):
                return False

        return NoGrad()

    def argmax(self, logits, dim=-1):
        return TrainArgmax(logits.rows)


class FakeSequenceModel:
    created: list = []

    def __init__(self, name, num_labels, fail_forward=False):
        self.name = name
        self.num_labels = num_labels
        self.fail_forward = fail_forward
        self.config = SimpleNamespace(id2label={}, label2id={})
        self.to_calls: list[str] = []
        self.forward_calls = 0
        self.forward_device_calls: list[dict[str, str]] = []
        FakeSequenceModel.created.append(self)

    def to(self, device):
        self.to_calls.append(device)
        return self

    def parameters(self):
        return []

    def train(self):
        return self

    def eval(self):
        return self

    def __call__(self, **encoded):
        self.forward_calls += 1
        self.forward_device_calls.append({
            key: getattr(value, "device", None) for key, value in encoded.items()
        })
        if self.fail_forward:
            raise RuntimeError("CUDA out of memory. Tried to allocate 20.00 MiB")
        input_ids = encoded["input_ids"]
        rows = len(input_ids.value) if hasattr(input_ids.value, "__len__") else 1
        logits = TrainLogits(rows, self.num_labels)
        return SimpleNamespace(logits=logits, loss=TrainLoss(logits))


class FakeTrainTokenizer:
    def __init__(self):
        self.calls: list[dict] = []

    @classmethod
    def from_pretrained(cls, name):
        tokenizer = cls()
        tokenizer.name = name
        return tokenizer

    def __call__(self, texts, **kwargs):
        self.calls.append({"texts": texts, **kwargs})
        rows = len(texts)
        return {
            "input_ids": TrainTensor([[1, 2] for _ in range(rows)]),
            "attention_mask": TrainTensor([[1, 1] for _ in range(rows)]),
        }


class FakeSequenceModelFactory:
    fail_forward = False

    @classmethod
    def from_pretrained(cls, name, num_labels=None):
        return FakeSequenceModel(name, num_labels or 1, fail_forward=cls.fail_forward)


class TrainFakeModules:
    loaders: list[TrainDataLoader] = []

    @classmethod
    def install(cls, monkeypatch, *, cuda_available: bool, fail_forward: bool = False):
        cls.loaders = []
        FakeSequenceModel.created = []
        FakeSequenceModelFactory.fail_forward = fail_forward
        calls = {
            "manual_seed": [],
            "cuda_manual_seed": [],
            "cuda_manual_seed_all": [],
            "clip_grad": [],
        }
        fake_torch = TrainTorch(cuda_available, calls, cls.loaders)
        data_module = fake_torch.utils.data
        torch_module = types.ModuleType("torch")
        torch_module.__dict__.update(fake_torch.__dict__)
        torch_module.cuda = fake_torch.cuda
        torch_module.nn = fake_torch.nn
        torch_module.optim = fake_torch.optim
        torch_module.manual_seed = fake_torch.manual_seed
        torch_module.tensor = fake_torch.tensor
        torch_module.Generator = fake_torch.Generator
        torch_module.no_grad = fake_torch.no_grad
        torch_module.argmax = fake_torch.argmax
        torch_module.long = TrainTorch.long
        torch_module.float32 = TrainTorch.float32
        torch_module.device = fake_torch.device
        torch_module.Tensor = type("Tensor", (), {})
        utils_module = types.ModuleType("torch.utils")
        utils_module.data = data_module
        torch_module.utils = utils_module
        nn_utils_module = types.ModuleType("torch.nn.utils")
        nn_utils_module.clip_grad_norm_ = fake_torch.nn.utils.clip_grad_norm_
        mono_nn_module = types.ModuleType("torch.nn")
        mono_nn_module.BCEWithLogitsLoss = fake_torch.nn.BCEWithLogitsLoss
        mono_nn_module.utils = nn_utils_module
        torch_module.nn = mono_nn_module
        torch_module.optim = types.ModuleType("torch.optim")
        torch_module.optim.AdamW = fake_torch.optim.AdamW

        transformers_module = types.ModuleType("transformers")
        transformers_module.AutoTokenizer = FakeTrainTokenizer
        transformers_module.AutoModelForSequenceClassification = FakeSequenceModelFactory

        for name, module in {
            "torch": torch_module,
            "torch.utils": utils_module,
            "torch.utils.data": data_module,
            "torch.nn": mono_nn_module,
            "torch.nn.utils": nn_utils_module,
            "torch.optim": torch_module.optim,
            "transformers": transformers_module,
        }.items():
            monkeypatch.setitem(sys.modules, name, module)

        monkeypatch.setattr(train_eval, "phobert_segment", lambda texts: list(texts))
        return {
            "calls": calls,
            "loaders": cls.loaders,
            "models": FakeSequenceModel.created,
            "torch": fake_torch,
        }


def sentiment_data() -> dict:
    return {
        "reviews_train": [
            {"text": "rất đẹp", "label": "positive"},
            {"text": "khá tệ", "label": "negative"},
        ],
        "reviews_test": [{"text": "bình thường", "label": "positive"}],
    }


def tag_data() -> dict:
    return {
        "places_train": [{"name": "A", "description": "mô tả", "tags": "an-uong"}],
        "places_val": [{"name": "B", "description": "mô tả", "tags": "an-uong"}],
        "places_test": [{"name": "C", "description": "mô tả", "tags": "an-uong"}],
    }


def test_chon_thiet_bi_va_seed_cuda_khi_co_gpu():
    class FakeCuda:
        def __init__(self):
            self.calls = []

        def is_available(self):
            return True

        def manual_seed(self, seed):
            self.calls.append(("manual", seed))

        def manual_seed_all(self, seed):
            self.calls.append(("all", seed))

    class FakeTorch:
        def __init__(self):
            self.cuda = FakeCuda()
            self.manual = []

        def device(self, name):
            return name

        def manual_seed(self, seed):
            self.manual.append(seed)

    fake = FakeTorch()
    assert train_eval.phobert_device(fake) == "cuda"
    train_eval.seed_phobert(fake, 43)
    assert fake.manual == [43]
    assert ("manual", 43) in fake.cuda.calls
    assert ("all", 43) in fake.cuda.calls


def test_chon_thiet_bi_va_seed_cpu_khi_khong_co_gpu():
    class FakeCuda:
        def __init__(self):
            self.calls = []

        def is_available(self):
            return False

        def manual_seed(self, seed):
            self.calls.append(("manual", seed))

        def manual_seed_all(self, seed):
            self.calls.append(("all", seed))

    class FakeTorch:
        def __init__(self):
            self.cuda = FakeCuda()
            self.manual = []

        def device(self, name):
            return name

        def manual_seed(self, seed):
            self.manual.append(seed)

    fake = FakeTorch()
    assert train_eval.phobert_device(fake) == "cpu"
    train_eval.seed_phobert(fake, 44)
    assert fake.manual == [44]
    assert fake.cuda.calls == []


def test_phobert_train_sentiment_dung_cuda_va_batch_size_8(monkeypatch):
    records = TrainFakeModules.install(monkeypatch, cuda_available=True)
    result = train_eval.phobert_train_sentiment(sentiment_data(), seed=42)

    assert records["models"][0].to_calls == ["cuda"]
    assert records["calls"]["manual_seed"] == [42]
    assert records["calls"]["cuda_manual_seed"] == [42]
    assert records["calls"]["cuda_manual_seed_all"] == [42]
    assert records["loaders"][0].batch_size == 8
    assert records["models"][0].forward_device_calls
    for call in records["models"][0].forward_device_calls:
        assert set(call.values()) == {"cuda"}
    assert result["metrics"]["macro_f1"] >= 0.0


def test_phobert_train_sentiment_cpu_khi_khong_co_gpu(monkeypatch):
    records = TrainFakeModules.install(monkeypatch, cuda_available=False)
    result = train_eval.phobert_train_sentiment(sentiment_data(), seed=42)

    assert records["models"][0].to_calls == ["cpu"]
    assert records["calls"]["manual_seed"] == [42]
    assert records["calls"]["cuda_manual_seed"] == []
    assert records["calls"]["cuda_manual_seed_all"] == []
    assert records["loaders"][0].batch_size == 8
    for call in records["models"][0].forward_device_calls:
        assert set(call.values()) == {"cpu"}
    assert result["metrics"]["macro_f1"] >= 0.0


def test_phobert_train_tags_dung_cuda_va_khong_tu_doi_khi_oom(monkeypatch):
    records = TrainFakeModules.install(monkeypatch, cuda_available=True, fail_forward=True)
    with pytest.raises(RuntimeError, match="CUDA out of memory"):
        train_eval.phobert_train_tags(tag_data(), seed=42)

    assert records["models"][0].to_calls == ["cuda"]
    assert records["calls"]["cuda_manual_seed_all"] == [42]
    assert len(records["loaders"]) == 1
    assert records["loaders"][0].batch_size == 8
    assert records["models"][0].forward_calls == 1


def test_phobert_train_tags_predictions_json_serializable(monkeypatch):
    TrainFakeModules.install(monkeypatch, cuda_available=True)
    result = train_eval.phobert_train_tags(tag_data(), seed=42)

    assert isinstance(result["predictions"], list)
    cleaned = {
        key: value for key, value in result.items()
        if key not in ("model", "tokenizer")
    }
    json.dumps(cleaned, ensure_ascii=False)


def test_load_phobert_sequence_model_fallback_checkpoint_pickle_cu(monkeypatch, tmp_path):
    calls = {}
    legacy_error = RuntimeError(
        "Cannot use ``weights_only=True`` with a checkpoint that is not in the zipfile format"
    )

    class FakeModel:
        def __init__(self):
            self.loaded_state = None

        def load_state_dict(self, state_dict, strict=False):
            self.loaded_state = state_dict
            return SimpleNamespace(
                missing_keys=["classifier.out_proj.bias"],
                unexpected_keys=[],
            )

    class FakeAutoModel:
        @classmethod
        def from_pretrained(cls, name, num_labels=None):
            calls["from_pretrained"] = (name, num_labels)
            raise legacy_error

        @classmethod
        def from_config(cls, config):
            calls["from_config"] = config
            return FakeModel()

    class FakeAutoConfig:
        @classmethod
        def from_pretrained(cls, name, num_labels=None):
            calls["config"] = (name, num_labels)
            return "fake-config"

    fake_transformers = types.ModuleType("transformers")
    fake_transformers.AutoModelForSequenceClassification = FakeAutoModel
    fake_transformers.AutoConfig = FakeAutoConfig
    checkpoint = tmp_path / "pytorch_model.bin"
    checkpoint.write_bytes(b"legacy")
    fake_hub = types.ModuleType("huggingface_hub")

    def fake_hf_hub_download(repo_id, filename):
        calls["download"] = (repo_id, filename)
        return str(checkpoint)

    fake_hub.hf_hub_download = fake_hf_hub_download
    fake_torch = types.ModuleType("torch")

    def fake_load(path, map_location=None, weights_only=None):
        calls["torch_load"] = (Path(path), map_location, weights_only)
        return {"weight": 1}

    fake_torch.load = fake_load
    monkeypatch.setitem(sys.modules, "torch", fake_torch)
    monkeypatch.setitem(sys.modules, "transformers", fake_transformers)
    monkeypatch.setitem(sys.modules, "huggingface_hub", fake_hub)
    monkeypatch.setattr(train_eval, "PHOBERT_NAME", "vinai/phobert-base")

    model = train_eval.load_phobert_sequence_model(3)

    assert calls["from_pretrained"] == ("vinai/phobert-base", 3)
    assert calls["download"] == ("vinai/phobert-base", "pytorch_model.bin")
    assert calls["torch_load"] == (checkpoint, "cpu", False)
    assert calls["config"] == ("vinai/phobert-base", 3)
    assert model.loaded_state == {"weight": 1}


def test_load_phobert_sequence_model_khong_che_loi_khac(monkeypatch):
    class FakeAutoModel:
        @classmethod
        def from_pretrained(cls, name, num_labels=None):
            raise RuntimeError("lỗi mạng khác")

    fake_transformers = types.ModuleType("transformers")
    fake_transformers.AutoModelForSequenceClassification = FakeAutoModel
    fake_transformers.AutoConfig = object
    monkeypatch.setitem(sys.modules, "transformers", fake_transformers)
    monkeypatch.setattr(train_eval, "PHOBERT_NAME", "vinai/phobert-base")

    with pytest.raises(RuntimeError, match="lỗi mạng khác"):
        train_eval.load_phobert_sequence_model(3)


# ---------------------------------------------------------------------------
# Giả lập suy luận trong app.models


class InferenceTensor:
    def __init__(self, values, device="cpu", moves=None):
        self.values = values
        self.device = device
        self.moves = moves if moves is not None else []

    def to(self, device):
        self.moves.append(device)
        return InferenceTensor(self.values, device=device, moves=self.moves)

    def tolist(self):
        return list(self.values)


class InferenceLogits:
    def __init__(self, rows: int, cols: int):
        self.rows = rows
        self.cols = cols

    def __getitem__(self, index):
        assert index == 0
        return InferenceTensor([0.0] * self.cols)


class InferenceModel:
    def __init__(self, id2label):
        self.config = SimpleNamespace(id2label=id2label, num_labels=len(id2label))
        self.to_calls: list[str] = []

    def to(self, device):
        self.to_calls.append(device)
        return self

    def __call__(self, **_encoded):
        return SimpleNamespace(logits=InferenceLogits(1, self.config.num_labels))


class InferenceTokenizer:
    def __init__(self, moves: list):
        self.moves = moves

    def __call__(self, texts, **kwargs):
        return {
            "input_ids": InferenceTensor([[1, 2]], moves=self.moves),
            "attention_mask": InferenceTensor([[1, 1]], moves=self.moves),
        }


class InferenceTorch:
    def __init__(self, cuda_available: bool):
        self.cuda = SimpleNamespace(is_available=lambda: cuda_available)

    def device(self, name):
        return name

    def no_grad(self):
        class NoGrad:
            def __enter__(self):
                return None

            def __exit__(self, *args):
                return False

        return NoGrad()

    @staticmethod
    def sigmoid(values):
        return InferenceTensor([0.5] * len(values.values))

    @staticmethod
    def softmax(values, dim=-1):
        total = len(values.values)
        return InferenceTensor([1.0 / total] * total)


@pytest.fixture
def inference_fake(monkeypatch, tmp_path):
    def setup(cuda_available: bool):
        moves: list[str] = []
        created_models: list[InferenceModel] = []
        tokenizer = InferenceTokenizer(moves)
        fake_torch = InferenceTorch(cuda_available)

        def load_transformer(_path):
            model = InferenceModel({0: "negative", 1: "neutral", 2: "positive"})
            created_models.append(model)
            return tokenizer, model, fake_torch

        monkeypatch.setattr(models, "_transformer_dir", lambda *_args, **_kwargs: tmp_path)
        monkeypatch.setattr(models, "_load_transformer", load_transformer)
        monkeypatch.setattr(models, "segment_texts", lambda texts: list(texts))
        models.clear_cache()
        return moves, created_models

    yield setup
    models.clear_cache()


def test_predict_phobert_dung_cuda_khi_co_gpu(inference_fake, monkeypatch):
    moves, created_models = inference_fake(True)
    monkeypatch.setenv("AI_TAG_THRESHOLD", "0.5")

    tags = models.predict_tags("Hồ Gươm")
    sentiment = models.predict_sentiment("Hồ Gươm")

    assert len(tags) >= 1
    assert sentiment["label"] in {"negative", "neutral", "positive"}
    assert [model.to_calls for model in created_models] == [["cuda"], ["cuda"]]
    assert moves == ["cuda", "cuda", "cuda", "cuda"]


def test_predict_phobert_cpu_khi_khong_co_gpu(inference_fake, monkeypatch):
    moves, created_models = inference_fake(False)
    monkeypatch.setenv("AI_TAG_THRESHOLD", "0.5")

    tags = models.predict_tags("Hồ Gươm")
    sentiment = models.predict_sentiment("Hồ Gươm")

    assert len(tags) >= 1
    assert sentiment["label"] in {"negative", "neutral", "positive"}
    assert [model.to_calls for model in created_models] == [[], []]
    assert moves == []
