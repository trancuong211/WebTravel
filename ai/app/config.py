import os


def ai_mock_enabled() -> bool:
    return os.getenv("AI_MOCK", "0") == "1"


def ai_internal_key() -> str:
    return os.getenv("AI_INTERNAL_KEY", "")
