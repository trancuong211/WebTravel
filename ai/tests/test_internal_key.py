import pytest

ENDPOINTS = [
    ("/predict/tags", {"text": "hồ gươm"}),
    ("/predict/sentiment", {"text": "rất đẹp"}),
    ("/embed", {"text": "hồ gươm", "kind": "query"}),
]


@pytest.mark.parametrize("path, body", ENDPOINTS)
def test_thieu_khoa_noi_bo_tra_401(client, path, body):
    response = client.post(path, json=body)

    assert response.status_code == 401


@pytest.mark.parametrize("path, body", ENDPOINTS)
def test_sai_khoa_noi_bo_tra_401(client, path, body):
    response = client.post(path, json=body, headers={"X-Internal-Key": "sai-khoa"})

    assert response.status_code == 401


@pytest.mark.parametrize("path, body", ENDPOINTS)
def test_dung_khoa_noi_bo_duoc_phep(client, auth_headers, path, body):
    response = client.post(path, json=body, headers=auth_headers)

    assert response.status_code == 200


def test_chua_cau_hinh_khoa_noi_bo_thi_tu_choi(monkeypatch, auth_headers):
    monkeypatch.delenv("AI_INTERNAL_KEY", raising=False)
    from fastapi.testclient import TestClient
    from app.main import app

    response = TestClient(app).post(
        "/predict/tags",
        json={"text": "hồ gươm"},
        headers={"X-Internal-Key": ""},
    )

    assert response.status_code == 401
