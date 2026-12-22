"""Kết quả giả cố định cho AI_MOCK=1 (chỉ dùng khi phát triển và test)."""

import math

EMBED_DIM = 768

# Chỉ gồm thẻ có thật trong bảng tags; các task mô hình sẽ thay bằng suy luận thật.
MOCK_TAGS = [
    {"slug": "di-tich", "score": 0.9},
    {"slug": "pho-co", "score": 0.8},
]
MOCK_SENTIMENT = {"label": "positive", "score": 0.9}


def mock_tags() -> dict:
    return {"tags": [dict(item) for item in MOCK_TAGS]}


def mock_sentiment() -> dict:
    return dict(MOCK_SENTIMENT)


def mock_embed() -> dict:
    # Vector đơn vị đều nhau, chuẩn hóa L2.
    value = 1.0 / math.sqrt(EMBED_DIM)
    return {"vector": [value] * EMBED_DIM}
