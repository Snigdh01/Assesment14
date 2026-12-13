"""Small, repeatable correctness/performance benchmark for the ranking and analytics logic.

Run: python -m app.benchmark
"""
from __future__ import annotations

import statistics
import time

from .models import AnalyticsEvent, CatalogItem, HistoryItem, RecommendationRequest
from .recommender import recommend, summarise


def build_catalog(size: int = 500) -> list[CatalogItem]:
    genres = ["Drama", "Sci-Fi", "Comedy", "Documentary", "Thriller"]
    return [CatalogItem(id=f"title_{i}", genres=[genres[i % len(genres)], genres[(i + 1) % len(genres)]], releaseYear=2015 + i % 11) for i in range(size)]


def main() -> None:
    catalog = build_catalog()
    history = [HistoryItem(titleId=f"title_{i}", completed=i % 3 == 0, completionRatio=(i % 10) / 10) for i in range(40)]
    request = RecommendationRequest(userId="bench", limit=20, history=history, catalog=catalog)

    samples = []
    for _ in range(200):
        started = time.perf_counter()
        recommend(request)
        samples.append((time.perf_counter() - started) * 1000)
    samples.sort()

    events = [
        AnalyticsEvent(type="watch_progress" if i % 4 else "watch_completed", titleId=f"title_{i % 100}", positionSeconds=i % 1000, durationSeconds=1000)
        for i in range(5000)
    ]
    started = time.perf_counter()
    summary = summarise(events, 10)
    analytics_ms = (time.perf_counter() - started) * 1000

    print("StreamSphere recommendation benchmark")
    print(f"  catalog size ............. {len(catalog)}")
    print(f"  history size ............. {len(history)}")
    print(f"  p50 ranking latency ...... {statistics.median(samples):.3f} ms")
    print(f"  p95 ranking latency ...... {samples[int(len(samples) * 0.95)]:.3f} ms")
    print(f"  max ranking latency ...... {max(samples):.3f} ms")
    print(f"  analytics 5,000 events ... {analytics_ms:.3f} ms")
    print(f"  unique titles ........... {summary['uniqueTitles']}")


if __name__ == "__main__":
    main()
