from fastapi.testclient import TestClient

from app.main import app


def test_health_tra_ve_status_ok_khong_can_khoa(monkeypatch):
    monkeypatch.setenv("AI_INTERNAL_KEY", "secret")
    monkeypatch.setenv("AI_MOCK", "1")

    response = TestClient(app).get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_health_khong_tra_header_mock_khi_tat_mock(monkeypatch):
    monkeypatch.setenv("AI_INTERNAL_KEY", "secret")
    monkeypatch.setenv("AI_MOCK", "0")

    response = TestClient(app).get("/health")

    assert response.status_code == 200
    assert "X-AI-Mock" not in response.headers
