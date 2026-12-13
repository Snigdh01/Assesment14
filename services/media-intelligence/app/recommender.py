"""Personalized ranking from synthetic watch history with a cold-start fallback."""
from __future__ import annotations

from collections import Counter
from datetime import datetime, timezone

from .models import AnalyticsEvent, RecommendationItem, RecommendationRequest


def recommend(request: RecommendationRequest) -> tuple[list[RecommendationItem], str]:
    catalog = {item.id: item for item in request.catalog}
    watched = {h.titleId for h in request.history if h.titleId in catalog}
    genres_by_title = {item.id: set(item.genres) for item in request.catalog}

    if not request.history:
        # Cold start: deterministic, explainable popularity/freshness ordering.
        ranked = sorted(
            request.catalog,
            key=lambda item: (-item.releaseYear, item.id),
        )
        return (
            [
                RecommendationItem(titleId=item.id, score=float(item.releaseYear), reason="Popular with new viewers")
                for item in ranked[: request.limit]
            ],
            "cold-start-popularity",
        )

    affinity: Counter[str] = Counter()
    for history in request.history:
        weight = 1.0 + (0.5 if history.completed else 0.0) + history.completionRatio
        for genre in genres_by_title.get(history.titleId, set()):
            affinity[genre] += weight

    items: list[RecommendationItem] = []
    for item in request.catalog:
        if item.id in watched:
            continue
        genre_score = sum(affinity.get(genre, 0.0) for genre in item.genres)
        freshness = max(0.0, item.releaseYear - 2020) * 0.15
        score = round(genre_score * 10 + freshness + (0.5 if item.accessTier == "free" else 0.0), 3)
        top_genre = max(item.genres, key=lambda g: affinity.get(g, 0), default=None)
        reason = f"Because you watch {top_genre}" if top_genre and affinity.get(top_genre) else "Trending on StreamSphere"
        items.append(RecommendationItem(titleId=item.id, score=score, reason=reason))

    items.sort(key=lambda i: (-i.score, i.titleId))
    if not items:
        # Every catalogue title has been watched: fall back to freshness.
        items = [
            RecommendationItem(titleId=item.id, score=float(item.releaseYear), reason="More from the catalogue")
            for item in sorted(request.catalog, key=lambda i: (-i.releaseYear, i.id))
        ]
    return items[: request.limit], "genre-affinity-v1"


def summarise(events: list[AnalyticsEvent], top: int) -> dict:
    starts = sum(1 for e in events if e.type in ("playback_started", "watch_started", "watch_progress"))
    completions = sum(1 for e in events if e.type == "watch_completed")
    per_title: dict[str, dict[str, int]] = {}
    ratios: list[float] = []
    for event in events:
        bucket = per_title.setdefault(event.titleId, {"starts": 0, "completions": 0})
        if event.type in ("playback_started", "watch_started"):
            bucket["starts"] += 1
        if event.type == "watch_completed":
            bucket["completions"] += 1
        if event.durationSeconds > 0:
            ratios.append(min(1.0, event.positionSeconds / event.durationSeconds))

    ranked = sorted(
        (
            {
                "titleId": title_id,
                "starts": stats["starts"],
                "completions": stats["completions"],
                "completionRate": round(stats["completions"] / stats["starts"], 3) if stats["starts"] else 0.0,
            }
            for title_id, stats in per_title.items()
        ),
        key=lambda row: (-row["starts"], -row["completions"], row["titleId"]),
    )
    return {
        "totalStarts": starts,
        "totalCompletions": completions,
        "completionRate": round(completions / starts, 3) if starts else 0.0,
        "uniqueTitles": len(per_title),
        "averageCompletionRatio": round(sum(ratios) / len(ratios), 3) if ratios else 0.0,
        "topTitles": ranked[:top],
    }


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()
