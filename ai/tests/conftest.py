import pytest
from fastapi.testclient import TestClient

from app.main import app

INTERNAL_KEY = "test-internal-key"


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("AI_INTERNAL_KEY", INTERNAL_KEY)
    monkeypatch.setenv("AI_MOCK", "1")
    return TestClient(app)


@pytest.fixture
def auth_headers():
    return {"X-Internal-Key": INTERNAL_KEY}
