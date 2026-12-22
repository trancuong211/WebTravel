from typing import Literal

from fastapi import Depends, FastAPI, HTTPException, Request
from pydantic import BaseModel, Field

from .config import ai_mock_enabled
from .mock import mock_embed, mock_sentiment, mock_tags
from .models import ModelUnavailable, embed as real_embed, predict_sentiment as real_sentiment, predict_tags as real_tags
from .security import require_internal_key

app = FastAPI(title="AI nội bộ du lịch Hà Nội", version="0.1.0")


@app.middleware("http")
async def add_mock_header(request: Request, call_next):
    response = await call_next(request)
    if ai_mock_enabled():
        response.headers["X-AI-Mock"] = "1"
    return response


class PredictTextRequest(BaseModel):
    text: str = Field(min_length=1)


class EmbedRequest(BaseModel):
    text: str = Field(min_length=1)
    kind: Literal["query", "passage"]


def unavailable(exc: ModelUnavailable) -> HTTPException:
    return HTTPException(status_code=503, detail=str(exc))


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/predict/tags", dependencies=[Depends(require_internal_key)])
def predict_tags(payload: PredictTextRequest) -> dict:
    if ai_mock_enabled():
        return mock_tags()
    try:
        return {"tags": real_tags(payload.text)}
    except ModelUnavailable as exc:
        raise unavailable(exc) from exc


@app.post("/predict/sentiment", dependencies=[Depends(require_internal_key)])
def predict_sentiment(payload: PredictTextRequest) -> dict:
    if ai_mock_enabled():
        return mock_sentiment()
    try:
        return real_sentiment(payload.text)
    except ModelUnavailable as exc:
        raise unavailable(exc) from exc


@app.post("/embed", dependencies=[Depends(require_internal_key)])
def embed(payload: EmbedRequest) -> dict:
    if ai_mock_enabled():
        return mock_embed()
    try:
        return {"vector": real_embed(payload.text, payload.kind)}
    except ModelUnavailable as exc:
        raise unavailable(exc) from exc
