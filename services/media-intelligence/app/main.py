"""StreamSphere media intelligence service (FastAPI).

Responsibilities (bounded context):
  * validate uploaded media and extract deterministic test-asset metadata
  * produce a transcode ladder and thumbnail for the media worker
  * rank personalized recommendations from synthetic watch history
  * summarise viewing analytics

The service owns no authoritative business data: it reads a request payload and
returns a result. PostgreSQL remains the system of record in the Express API.
"""
from __future__ import annotations

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from .media import generate_thumbnail, inspect_asset, transcode_plan
from .models import (
    AnalyticsRequest,
    AnalyticsResponse,
    InspectRequest,
    InspectResponse,
    RecommendationRequest,
    RecommendationResponse,
    ThumbnailRequest,
    ThumbnailResponse,
    TranscodePlan,
    TranscodeRequest,
)
from .recommender import now_iso, recommend, summarise

app = FastAPI(
    title="StreamSphere Media Intelligence",
    version="1.0.0",
    description="Bounded FastAPI service for media inspection, transcode planning, thumbnails, recommendations and analytics.",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:4000"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


@app.get("/health", tags=["ops"])
def health() -> dict:
    return {"status": "ok", "service": "streamsphere-media-intelligence", "time": now_iso()}


@app.post("/media/inspect", response_model=InspectResponse, tags=["media"])
def inspect(payload: InspectRequest) -> InspectResponse:
    result = inspect_asset(payload.assetId, payload.bytes, payload.mimeType)
    warnings = result.pop("_warnings")
    result.pop("_assetId", None)
    return InspectResponse(metadata=result, warnings=warnings)


@app.post("/transcode/plan", response_model=TranscodePlan, tags=["media"])
def plan(payload: TranscodeRequest) -> TranscodePlan:
    return TranscodePlan(**transcode_plan(payload.assetId, payload.bytes, payload.mimeType))


@app.post("/thumbnail", response_model=ThumbnailResponse, tags=["media"])
def thumbnail(payload: ThumbnailRequest) -> ThumbnailResponse:
    try:
        return ThumbnailResponse(**generate_thumbnail(payload.assetId, payload.titleId, payload.titleText))
    except Exception as exc:  # pragma: no cover - defensive
        raise HTTPException(status_code=500, detail="Thumbnail generation failed") from exc


@app.post("/recommendations", response_model=RecommendationResponse, tags=["recommendations"])
def recommendations(payload: RecommendationRequest) -> RecommendationResponse:
    items, strategy = recommend(payload)
    return RecommendationResponse(items=items, strategy=strategy, generatedAt=now_iso())


@app.post("/analytics/summary", response_model=AnalyticsResponse, tags=["analytics"])
def analytics(payload: AnalyticsRequest) -> AnalyticsResponse:
    return AnalyticsResponse(**summarise(payload.events, payload.top))
