import secrets

from fastapi import Header, HTTPException

from .config import ai_internal_key


def require_internal_key(x_internal_key: str | None = Header(default=None, alias="X-Internal-Key")) -> None:
    expected = ai_internal_key()
    if not expected or not x_internal_key or not secrets.compare_digest(x_internal_key, expected):
        raise HTTPException(status_code=401, detail="Thiếu hoặc sai X-Internal-Key")
