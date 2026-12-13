# StreamSphere Media Intelligence (FastAPI)

A stateless bounded service for media inspection, transcode planning, thumbnail
generation, recommendations and analytics summaries. It owns no persistent
business data; PostgreSQL remains the system of record in the Express API.

## Run

```bash
python -m venv .venv
.venv\Scripts\activate        # Windows
pip install -r requirements.txt
uvicorn app.main:app --port 8001 --reload
# or from repo root:
npm run dev:python
```

Docs: `http://localhost:8001/docs` · OpenAPI: `/openapi.json` · Health: `/health`.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Liveness |
| POST | `/media/inspect` | Validate and describe a synthetic asset (container, duration, bitrate, warnings) |
| POST | `/transcode/plan` | Choose a rendition ladder; 4K only for sources ≥ 8 MiB |
| POST | `/thumbnail` | Generate a real 320×180 PNG title card (Pillow) |
| POST | `/recommendations` | Genre-affinity ranking, completion weighting, cold-start fallback |
| POST | `/analytics/summary` | Starts, completions, rates, top titles |

All request models use Pydantic v2 with `extra="forbid"` and bounded fields.
Invalid MIME types, oversized payloads and unknown event types return `422`.

## Tests and benchmark

```bash
python -m pytest tests -q        # 13 tests
python -m app.benchmark          # latency percentiles
```

13 tests cover health, inspection, MIME/size rejection, ladder scaling, image
rejection, real PNG output, deterministic cold start, affinity ranking and watched
exclusion, validation, all-watched fallback, analytics rates, unknown events, and
performance budgets.

Measured locally (500 titles, 40 history items, 200 iterations): p50 3.338 ms,
p95 5.396 ms, max 18.898 ms; 5,000 analytics events in 7.469 ms.

## Integration and failure behaviour

The Express API calls these endpoints with a 1.5-second timeout and a
deterministic local fallback for transcode plans and recommendations. The UI and
API labels fallback results, so a degraded Python service is visible rather than
silently misrepresented.

## Simulation disclosure

No bytes are transcoded and no HLS segments are produced: `ffmpeg` is not
available in the assessment environment. Inspection metadata is derived
deterministically from size/type, and thumbnails are generated title cards rather
than extracted frames. The contracts match a real `ffprobe`/`ffmpeg` adapter, and
this limitation is recorded in `../../docs/limitations.md`.
