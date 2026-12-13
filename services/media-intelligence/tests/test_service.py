from __future__ import annotations

import base64
import time

from fastapi.testclient import TestClient

from app.main import app
from app.models import AnalyticsEvent, CatalogItem, HistoryItem, RecommendationRequest
from app.recommender import recommend, summarise

client = TestClient(app)


def test_health():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_inspect_video_asset():
    response = client.post("/media/inspect", json={"assetId": "asset_1", "bytes": 5_242_880, "mimeType": "video/mp4"})
    assert response.status_code == 200
    metadata = response.json()["metadata"]
    assert metadata["container"] == "mp4"
    assert metadata["estimatedDurationSeconds"] > 0
    assert metadata["source"] == "test-asset-analyser"


def test_inspect_rejects_unsupported_mime_and_oversized_file():
    bad_type = client.post("/media/inspect", json={"assetId": "asset_1", "bytes": 1024, "mimeType": "application/pdf"})
    assert bad_type.status_code == 422

    too_big = client.post("/media/inspect", json={"assetId": "asset_1", "bytes": 100 * 1024 * 1024, "mimeType": "video/mp4"})
    assert too_big.status_code == 422


def test_transcode_plan_scales_with_source_size():
    small = client.post("/transcode/plan", json={"assetId": "a", "bytes": 2_000_000, "mimeType": "video/mp4"}).json()
    large = client.post("/transcode/plan", json={"assetId": "a", "bytes": 20_000_000, "mimeType": "video/mp4"}).json()
    assert [r["resolution"] for r in small["renditions"]] == ["480p", "720p", "1080p"]
    assert [r["resolution"] for r in large["renditions"]] == ["480p", "720p", "1080p", "2160p"]
    assert small["packaging"] == "hls"


def test_transcode_rejects_image_sources():
    response = client.post("/transcode/plan", json={"assetId": "a", "bytes": 2048, "mimeType": "image/png"})
    assert response.status_code == 422


def test_thumbnail_is_a_real_png():
    response = client.post("/thumbnail", json={"assetId": "asset_1", "titleId": "title_1", "titleText": "Orbital Drift"})
    assert response.status_code == 200
    body = response.json()
    raw = base64.b64decode(body["base64"])
    assert raw.startswith(b"\x89PNG\r\n\x1a\n")
    assert body["width"] == 320 and body["height"] == 180
    assert body["thumbnailKey"] == "thumbnails/title_1/asset_1.png"


def test_recommendations_cold_start_is_deterministic():
    response = client.post(
        "/recommendations",
        json={
            "userId": "new-user",
            "limit": 2,
            "history": [],
            "catalog": [
                {"id": "t2", "genres": ["Drama"], "accessTier": "premium", "releaseYear": 2023},
                {"id": "t1", "genres": ["Sci-Fi"], "accessTier": "free", "releaseYear": 2026},
            ],
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["strategy"] == "cold-start-popularity"
    assert [i["titleId"] for i in body["items"]] == ["t1", "t2"]


def test_recommendations_rank_genre_affinity_and_exclude_watched():
    response = client.post(
        "/recommendations",
        json={
            "userId": "viewer",
            "limit": 5,
            "history": [{"titleId": "watched", "completed": True, "completionRatio": 1.0}],
            "catalog": [
                {"id": "watched", "genres": ["Sci-Fi"], "releaseYear": 2020},
                {"id": "scifi", "genres": ["Sci-Fi"], "releaseYear": 2024},
                {"id": "comedy", "genres": ["Comedy"], "releaseYear": 2024},
            ],
        },
    )
    body = response.json()
    assert body["strategy"] == "genre-affinity-v1"
    ids = [i["titleId"] for i in body["items"]]
    assert "watched" not in ids
    assert ids[0] == "scifi"
    assert "Sci-Fi" in body["items"][0]["reason"]


def test_recommendations_validate_limit_and_empty_catalog():
    small = client.post("/recommendations", json={"userId": "u", "limit": 0, "catalog": [{"id": "a", "genres": [], "releaseYear": 2024}]})
    assert small.status_code == 422
    empty = client.post("/recommendations", json={"userId": "u", "catalog": []})
    assert empty.status_code == 422


def test_recommendation_falls_back_when_all_titles_watched():
    request = RecommendationRequest(
        userId="u",
        limit=3,
        history=[HistoryItem(titleId="a", completed=True, completionRatio=1.0), HistoryItem(titleId="b")],
        catalog=[
            CatalogItem(id="a", genres=["Drama"], releaseYear=2022),
            CatalogItem(id="b", genres=["Drama"], releaseYear=2024),
        ],
    )
    items, strategy = recommend(request)
    assert strategy == "genre-affinity-v1"
    assert len(items) == 2


def test_analytics_summary_computes_rates():
    response = client.post(
        "/analytics/summary",
        json={
            "events": [
                {"type": "playback_started", "titleId": "t1"},
                {"type": "watch_completed", "titleId": "t1", "positionSeconds": 2400, "durationSeconds": 2400},
                {"type": "watch_started", "titleId": "t2"},
                {"type": "watch_progress", "titleId": "t2", "positionSeconds": 600, "durationSeconds": 1200},
            ],
            "top": 2,
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["totalStarts"] == 3
    assert body["totalCompletions"] == 1
    assert 0 < body["completionRate"] < 1
    assert body["uniqueTitles"] == 2
    assert body["topTitles"][0]["titleId"] in {"t1", "t2"}


def test_analytics_rejects_unknown_event_type():
    response = client.post("/analytics/summary", json={"events": [{"type": "drop_table", "titleId": "t1"}]})
    assert response.status_code == 422


def test_recommendation_performance_budget():
    catalog = [CatalogItem(id=f"t{i}", genres=["Drama" if i % 2 else "Sci-Fi"], releaseYear=2020 + (i % 6)) for i in range(200)]
    history = [HistoryItem(titleId="t1", completed=True, completionRatio=1.0), HistoryItem(titleId="t3")]
    request = RecommendationRequest(userId="u", limit=10, history=history, catalog=catalog)
    started = time.perf_counter()
    for _ in range(50):
        recommend(request)
    elapsed = time.perf_counter() - started
    assert elapsed < 2.0, f"recommendation ranking too slow: {elapsed:.2f}s"

    events = [
        AnalyticsEvent(type="watch_progress", titleId=f"t{i % 50}", positionSeconds=100, durationSeconds=1000)
        for i in range(1000)
    ]
    started = time.perf_counter()
    summary = summarise(events, 5)
    assert time.perf_counter() - started < 1.0
    assert summary["uniqueTitles"] == 50
