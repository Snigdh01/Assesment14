"""Pydantic contracts for the StreamSphere media intelligence service."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

SUPPORTED_MIME = {
    "video/mp4",
    "video/webm",
    "video/quicktime",
    "image/png",
    "image/jpeg",
}

RESOLUTIONS = ["480p", "720p", "1080p", "2160p"]


class InspectRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    assetId: str = Field(min_length=1, max_length=64)
    bytes: int = Field(gt=0, le=25 * 1024 * 1024)
    mimeType: str

    @field_validator("mimeType")
    @classmethod
    def supported(cls, value: str) -> str:
        if value not in SUPPORTED_MIME:
            raise ValueError(f"Unsupported mime type: {value}")
        return value


class MediaMetadata(BaseModel):
    container: str
    profile: str
    sizeBytes: int
    estimatedDurationSeconds: int
    estimatedBitrateKbps: int
    hasAudio: bool
    source: str = "test-asset-analyser"


class InspectResponse(BaseModel):
    metadata: MediaMetadata
    warnings: list[str] = Field(default_factory=list)


class TranscodeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    assetId: str = Field(min_length=1, max_length=64)
    bytes: int = Field(gt=0, le=25 * 1024 * 1024)
    mimeType: str

    @field_validator("mimeType")
    @classmethod
    def video_only(cls, value: str) -> str:
        if not value.startswith("video/"):
            raise ValueError("Transcoding requires a video source")
        if value not in SUPPORTED_MIME:
            raise ValueError(f"Unsupported mime type: {value}")
        return value


class Rendition(BaseModel):
    resolution: str
    bitrateKbps: int
    codec: str = "h264"
    audioKbps: int = 128
    segmentSeconds: int = 6


class TranscodePlan(BaseModel):
    assetId: str
    renditions: list[Rendition]
    estimatedSeconds: int
    packaging: Literal["hls"] = "hls"
    drm: Literal["none-sandbox"] = "none-sandbox"


class ThumbnailRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    assetId: str = Field(min_length=1, max_length=64)
    titleId: str = Field(min_length=1, max_length=64)
    titleText: str = Field(default="StreamSphere", max_length=80)


class ThumbnailResponse(BaseModel):
    thumbnailKey: str
    width: int
    height: int
    contentType: Literal["image/png"] = "image/png"
    base64: str
    bytes: int


class HistoryItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    titleId: str
    completed: bool = False
    completionRatio: float = Field(default=0.0, ge=0.0, le=1.0)


class CatalogItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    genres: list[str] = Field(default_factory=list, max_length=10)
    accessTier: Literal["free", "premium"] = "premium"
    releaseYear: int = Field(default=2024, ge=1900, le=2100)


class RecommendationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    userId: str = Field(min_length=1, max_length=64)
    limit: int = Field(default=8, ge=1, le=50)
    history: list[HistoryItem] = Field(default_factory=list, max_length=1000)
    catalog: list[CatalogItem] = Field(min_length=1, max_length=500)


class RecommendationItem(BaseModel):
    titleId: str
    score: float
    reason: str


class RecommendationResponse(BaseModel):
    items: list[RecommendationItem]
    strategy: Literal["cold-start-popularity", "genre-affinity-v1"]
    generatedAt: str


class AnalyticsEvent(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["playback_started", "watch_started", "watch_progress", "watch_completed"]
    titleId: str
    positionSeconds: float = Field(default=0, ge=0)
    durationSeconds: float = Field(default=0, ge=0)


class AnalyticsRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    events: list[AnalyticsEvent] = Field(min_length=1, max_length=5000)
    top: int = Field(default=5, ge=1, le=50)


class TitleStat(BaseModel):
    titleId: str
    starts: int
    completions: int
    completionRate: float


class AnalyticsResponse(BaseModel):
    totalStarts: int
    totalCompletions: int
    completionRate: float
    uniqueTitles: int
    averageCompletionRatio: float
    topTitles: list[TitleStat]
