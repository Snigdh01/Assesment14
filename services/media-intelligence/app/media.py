"""Media inspection, transcode planning and thumbnail generation.

Transcoding execution is intentionally a *documented simulation*: the assessment
requires test media and a sandbox pipeline, so no real ffmpeg transcode is run.
The plan, validation and thumbnail generation are real and deterministic.
"""
from __future__ import annotations

import base64
import hashlib
import io
import textwrap

from PIL import Image, ImageDraw

RENDITION_LADDER = [
    ("480p", 800),
    ("720p", 2500),
    ("1080p", 5000),
    ("2160p", 12000),
]


def inspect_asset(asset_id: str, size_bytes: int, mime_type: str) -> dict:
    """Extract deterministic metadata for a test asset.

    Duration/bitrate are derived from size because sandbox uploads are synthetic
    fixtures; the contract matches what a real ffprobe adapter would return.
    """
    container = {
        "video/mp4": "mp4",
        "video/webm": "webm",
        "video/quicktime": "mov",
        "image/png": "png",
        "image/jpeg": "jpeg",
    }[mime_type]
    assumed_bitrate_kbps = 5000 if mime_type.startswith("video/") else 1000
    duration = max(1, int((size_bytes * 8) / (assumed_bitrate_kbps * 1000)))
    warnings: list[str] = []
    if size_bytes < 1024:
        warnings.append("Source is smaller than 1 KiB; treated as a synthetic fixture")
    if mime_type.startswith("image/"):
        warnings.append("Image asset: transcode ladder is not applicable")
    return {
        "container": container,
        "profile": "synthetic-sandbox",
        "sizeBytes": size_bytes,
        "estimatedDurationSeconds": duration,
        "estimatedBitrateKbps": assumed_bitrate_kbps,
        "hasAudio": mime_type.startswith("video/"),
        "source": "test-asset-analyser",
        "_assetId": asset_id,
        "_warnings": warnings,
    }


def transcode_plan(asset_id: str, size_bytes: int, mime_type: str) -> dict:
    """Choose a renditions ladder; large sources also get a 4K rendition."""
    max_index = len(RENDITION_LADDER) - 1 if size_bytes >= 8 * 1024 * 1024 else len(RENDITION_LADDER) - 2
    renditions = [
        {"resolution": name, "bitrateKbps": bitrate, "codec": "h264", "audioKbps": 128, "segmentSeconds": 6}
        for name, bitrate in RENDITION_LADDER[: max_index + 1]
    ]
    # Rough CPU estimate: 0.12 s per MiB per rendition on the sandbox worker.
    estimated = max(2, int((size_bytes / (1024 * 1024)) * 0.12 * len(renditions)))
    return {
        "assetId": asset_id,
        "renditions": renditions,
        "estimatedSeconds": estimated,
        "packaging": "hls",
        "drm": "none-sandbox",
    }


def _palette(seed: str) -> tuple[tuple[int, int, int], tuple[int, int, int]]:
    digest = hashlib.sha256(seed.encode("utf-8")).digest()
    dark = (30 + digest[0] % 60, 30 + digest[1] % 60, 45 + digest[2] % 70)
    light = (120 + digest[3] % 100, 60 + digest[4] % 120, 140 + digest[5] % 100)
    return dark, light


def generate_thumbnail(asset_id: str, title_id: str, title_text: str) -> dict:
    """Generate a real 320x180 PNG gradient card with the title burned in."""
    width, height = 320, 180
    dark, light = _palette(f"{asset_id}:{title_id}")
    image = Image.new("RGB", (width, height), dark)
    draw = ImageDraw.Draw(image)
    for y in range(height):
        ratio = y / max(1, height - 1)
        colour = tuple(int(dark[i] + (light[i] - dark[i]) * ratio) for i in range(3))
        draw.line([(0, y), (width, y)], fill=colour)
    for x in range(0, width, 40):
        draw.line([(x, 0), (x + 60, height)], fill=(255, 255, 255), width=1)
    draw.rectangle([12, 12, width - 12, height - 12], outline=(255, 255, 255), width=2)
    text = "\n".join(textwrap.wrap(title_text, width=22)[:3])
    draw.multiline_text((24, 44), text, fill=(255, 255, 255), spacing=6)
    draw.text((24, height - 30), "STREAMSPHERE", fill=(235, 235, 235))
    buffer = io.BytesIO()
    image.save(buffer, format="PNG", optimize=True)
    payload = buffer.getvalue()
    return {
        "thumbnailKey": f"thumbnails/{title_id}/{asset_id}.png",
        "width": width,
        "height": height,
        "contentType": "image/png",
        "base64": base64.b64encode(payload).decode("ascii"),
        "bytes": len(payload),
    }
