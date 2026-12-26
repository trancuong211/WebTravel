import math

TAG_SLUGS = {
    "di-tich", "bao-tang", "tam-linh", "thien-nhien", "am-thuc", "ca-phe",
    "lang-nghe", "gia-dinh", "check-in", "ve-dem", "mua-sam", "nghe-thuat",
    "kien-truc", "ngoai-troi", "pho-co", "luu-tru",
}


def test_predict_tags_tra_kq_co_dinh_va_co_header_mock(client, auth_headers):
    first = client.post("/predict/tags", json={"text": "hồ gươm"}, headers=auth_headers)
    second = client.post("/predict/tags", json={"text": "phố cổ"}, headers=auth_headers)

    assert first.status_code == 200
    assert first.headers.get("X-AI-Mock") == "1"
    assert first.json() == second.json()
    for item in first.json()["tags"]:
        assert item["slug"] in TAG_SLUGS
        assert 0.0 <= item["score"] <= 1.0


def test_predict_sentiment_tra_kq_co_dinh(client, auth_headers):
    response = client.post("/predict/sentiment", json={"text": "rất đẹp"}, headers=auth_headers)

    assert response.status_code == 200
    assert response.headers.get("X-AI-Mock") == "1"
    body = response.json()
    assert body["label"] in {"positive", "neutral", "negative"}
    assert 0.0 <= body["score"] <= 1.0


def test_embed_tra_vector_768_chieu_chuan_hoa_l2(client, auth_headers):
    for kind in ("query", "passage"):
        response = client.post(
            "/embed",
            json={"text": "hồ gươm", "kind": kind},
            headers=auth_headers,
        )

        assert response.status_code == 200
        assert response.headers.get("X-AI-Mock") == "1"
        vector = response.json()["vector"]
        assert len(vector) == 768
        norm = math.sqrt(sum(value * value for value in vector))
        assert math.isclose(norm, 1.0, rel_tol=1e-6)


def test_embed_tu_choi_kind_khong_hop_le(client, auth_headers):
    response = client.post(
        "/embed",
        json={"text": "hồ gươm", "kind": "khac"},
        headers=auth_headers,
    )

    assert response.status_code == 422


def test_khong_bat_mock_thi_tra_503_cho_du_dung_khoa(client, auth_headers, monkeypatch):
    monkeypatch.setenv("AI_MOCK", "0")

    response = client.post("/predict/tags", json={"text": "hồ gươm"}, headers=auth_headers)

    assert response.status_code == 503
    assert "X-AI-Mock" not in response.headers
