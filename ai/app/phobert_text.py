"""Tách từ cho PhoBERT bằng VnCoreNLP, dùng chung cho huấn luyện và suy luận.

Theo `docs/ai-spec.md`: PhoBERT dùng `vinai/phobert-base`, tách từ bằng
VnCoreNLP, tối đa 256 token. Thư mục model VnCoreNLP lấy từ biến môi trường
`VNCORENLP_DIR` (mặc định `ai/models/vncorenlp`, không commit).
"""
from __future__ import annotations

import os
import threading
from pathlib import Path

PHOBERT_MAX_LENGTH = 256
DEFAULT_VNCORENLP_DIR = Path(__file__).resolve().parent.parent / "models" / "vncorenlp"

_segmenter = None
_segmenter_lock = threading.Lock()


class PhobertTextError(RuntimeError):
    """Không thể tách từ cho PhoBERT (thiếu thư viện, Java hoặc model VnCoreNLP)."""


def vncorenlp_dir() -> Path:
    configured = os.getenv("VNCORENLP_DIR")
    return Path(configured) if configured else DEFAULT_VNCORENLP_DIR


def _load_segmenter():
    global _segmenter
    if _segmenter is not None:
        return _segmenter
    with _segmenter_lock:
        if _segmenter is not None:
            return _segmenter
        model_dir = vncorenlp_dir()
        if not model_dir.is_dir():
            raise PhobertTextError(
                f"Không tìm thấy thư mục model VnCoreNLP tại {model_dir}. "
                "Cần tải model VnCoreNLP vào thư mục này hoặc đặt VNCORENLP_DIR."
            )
        try:
            import py_vncorenlp
        except ImportError as exc:
            raise PhobertTextError(
                "Chưa cài py_vncorenlp để tách từ cho PhoBERT. "
                "Cài bằng: pip install -r ai/requirements-ml.txt"
            ) from exc
        try:
            _segmenter = py_vncorenlp.VnCoreNLP(
                annotators=["wseg"],
                save_dir=str(model_dir.resolve()),
            )
        except Exception as exc:
            raise PhobertTextError(
                f"Không nạp được VnCoreNLP tại {model_dir} (cần Java 11+): {exc}"
            ) from exc
        return _segmenter


def _get_segmenter():
    return _load_segmenter()


def ensure_available() -> None:
    """Kiểm tra VnCoreNLP dùng được; ném `PhobertTextError` nếu thiếu."""
    _load_segmenter()


def clear_segmenter_cache() -> None:
    global _segmenter
    with _segmenter_lock:
        _segmenter = None


def segment_texts(texts: list[str]) -> list[str]:
    """Tách từ từng văn bản bằng VnCoreNLP, ghép các câu bằng dấu cách."""
    if not texts:
        return []
    segmenter = _get_segmenter()
    segmented: list[str] = []
    try:
        for text in texts:
            result = segmenter.word_segment(text)
            if isinstance(result, (list, tuple)):
                segmented.append(" ".join(str(part) for part in result))
            else:
                segmented.append(str(result))
    except PhobertTextError:
        raise
    except Exception as exc:
        raise PhobertTextError(f"Lỗi tách từ VnCoreNLP: {exc}") from exc
    return segmented
