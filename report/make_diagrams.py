"""Generate report diagrams with Pillow (no graphviz/matplotlib available)."""

from __future__ import annotations

import os
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / "assets"
ASSETS.mkdir(exist_ok=True)

FONT_DIR = Path("C:/Windows/Fonts")
BOLD = str(FONT_DIR / "segoeuib.ttf")
SEMI = str(FONT_DIR / "segoeuisb.ttf") if (FONT_DIR / "segoeuisb.ttf").exists() else BOLD
REG = str(FONT_DIR / "segoeui.ttf")
MONO = str(FONT_DIR / "consola.ttf")

INK = "#0F172A"
MUTED = "#475569"
LINE = "#94A3B8"
TEAL = "#0D9488"
TEAL_L = "#CCFBF1"
VIOLET = "#6D28D9"
VIOLET_L = "#EDE9FE"
AMBER = "#B45309"
AMBER_L = "#FEF3C7"
BLUE = "#1D4ED8"
BLUE_L = "#DBEAFE"
ROSE = "#BE123C"
ROSE_L = "#FFE4E6"
SLATE_L = "#F1F5F9"
WHITE = "#FFFFFF"


def font(path: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(path, size)


def text(draw: ImageDraw.ImageDraw, xy, value, f, fill=INK, anchor="la", spacing=6):
    draw.multiline_text(xy, value, font=f, fill=fill, anchor=anchor, spacing=spacing, align="center")


def box(draw, x, y, w, h, title, subtitle="", fill=WHITE, outline=LINE, title_color=INK,
        subtitle_color=MUTED, radius=18, title_size=30, subtitle_size=21, width=3):
    draw.rounded_rectangle([x, y, x + w, y + h], radius=radius, fill=fill, outline=outline, width=width)
    if subtitle:
        lines = subtitle.count("\n") + 1
        title_y = y + h / 2 - 12 - (lines - 1) * 11
        sub_y = y + h / 2 + 22 + (lines - 1) * 13
        text(draw, (x + w / 2, title_y), title, font(BOLD, title_size), title_color, "mm")
        text(draw, (x + w / 2, sub_y), subtitle, font(REG, subtitle_size), subtitle_color, "mm")
    else:
        text(draw, (x + w / 2, y + h / 2), title, font(BOLD, title_size), title_color, "mm")


def arrow(draw, start, end, color=LINE, width=5, head=16, dashed=False, label=None, label_offset=(0, -30)):
    x1, y1 = start
    x2, y2 = end
    if dashed:
        total = ((x2 - x1) ** 2 + (y2 - y1) ** 2) ** 0.5
        segments = int(total // 22)
        for i in range(segments):
            if i % 2 == 0:
                t1, t2 = i / segments, min((i + 1) / segments, 1)
                draw.line([x1 + (x2 - x1) * t1, y1 + (y2 - y1) * t1,
                           x1 + (x2 - x1) * t2, y1 + (y2 - y1) * t2], fill=color, width=width)
    else:
        draw.line([x1, y1, x2, y2], fill=color, width=width)
    import math
    angle = math.atan2(y2 - y1, x2 - x1)
    p1 = (x2 - head * math.cos(angle - 0.42), y2 - head * math.sin(angle - 0.42))
    p2 = (x2 - head * math.cos(angle + 0.42), y2 - head * math.sin(angle + 0.42))
    draw.polygon([ (x2, y2), p1, p2 ], fill=color)
    if label:
        lx, ly = (x1 + x2) / 2 + label_offset[0], (y1 + y2) / 2 + label_offset[1]
        draw.rounded_rectangle([lx - 12, ly - 18, lx + 12 + draw.textlength(label, font=font(REG, 20)), ly + 18],
                               radius=8, fill=WHITE)
        text(draw, (lx, ly), label, font(REG, 20), MUTED, "lm")


def canvas(w, h, title, subtitle=""):
    img = Image.new("RGB", (w, h), "#F8FAFC")
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, w, 90], fill="#0B1220")
    d.rectangle([0, 88, w, 94], fill=TEAL)
    text(d, (48, 44), title, font(BOLD, 38), WHITE, "lm")
    if subtitle:
        text(d, (w - 48, 46), subtitle, font(REG, 22), "#94A3B8", "rm")
    return img, d


def architecture():
    img, d = canvas(1800, 1180, "StreamSphere runtime architecture", "solid = runtime path; dashed = sandbox / optional")
    # Client / edge
    box(d, 60, 160, 300, 150, "Next.js 15 web", "storefront + studio", BLUE_L, BLUE)
    box(d, 60, 420, 300, 150, "Browser", "React 19 / TanStack", SLATE_L, "#64748B")
    box(d, 430, 250, 300, 230, "nginx", "TLS 1.2/1.3\nrate limit\nsecurity headers", "#ECFDF5", TEAL)
    # Core
    box(d, 810, 190, 330, 170, "Express API", "TypeScript / Zod / JWT\nbusiness system owner", VIOLET_L, VIOLET)
    box(d, 810, 470, 330, 160, "Job runner", "inline tick or\nBullMQ-compatible", VIOLET_L, VIOLET)
    box(d, 810, 790, 330, 170, "FastAPI service", "Pydantic / Pillow\nstateless compute", AMBER_L, AMBER)
    # Data
    box(d, 1250, 150, 300, 140, "PostgreSQL 16", "system of record", "#DCFCE7", "#15803D")
    box(d, 1250, 340, 300, 130, "Redis 7", "cache + queue", "#FEE2E2", ROSE)
    box(d, 1250, 520, 300, 140, "MinIO / S3", "media + thumbnails", "#E0F2FE", "#0369A1")
    # Sandboxes
    box(d, 60, 720, 330, 130, "Payment sandbox", "HMAC webhooks only", AMBER_L, AMBER)
    box(d, 60, 930, 330, 130, "CDN edge (sandbox)", "manifest revalidation", AMBER_L, AMBER)

    # arrows
    arrow(d, (360, 495), (430, 420), "#334155")
    arrow(d, (360, 235), (430, 300), "#334155")
    arrow(d, (730, 340), (810, 290), "#334155", label="HTTPS JSON", label_offset=(-10, -30))
    arrow(d, (1140, 260), (1250, 225), "#334155", label="SQL", label_offset=(-10, -30))
    arrow(d, (1140, 300), (1250, 390), "#334155", label="cache", label_offset=(-6, 18))
    arrow(d, (1140, 330), (1250, 570), "#334155", label="objects", label_offset=(-20, 20))
    arrow(d, (975, 360), (975, 470), "#334155", label="claim due jobs", label_offset=(120, 0))
    arrow(d, (975, 630), (975, 790), "#334155", label="HTTP 1.5s timeout", label_offset=(135, 0))
    # sandbox paths routed clear of the nginx box
    d.line([390, 785, 770, 785, 770, 360], fill=AMBER, width=5)
    arrow(d, (770, 420), (810, 380), AMBER, dashed=True, label="signed webhook", label_offset=(50, 40))
    d.line([390, 995, 750, 995, 750, 440], fill=AMBER, width=5)
    arrow(d, (750, 440), (810, 400), AMBER, dashed=True, label="signed manifest URL -> API", label_offset=(120, 55))
    # legend
    text(d, (1460, 920), "Synthetic / sandbox integrations\nare labelled and replaceable.", font(REG, 22), MUTED, "la")
    img.save(ASSETS / "architecture.png", quality=95)


def playback_sequence():
    img, d = canvas(1800, 1460, "Playback authorization and replay denial", "every manifest request is revalidated server-side")
    lanes = [
        ("Viewer", 170, BLUE),
        ("Express API", 470, VIOLET),
        ("Database", 770, "#15803D"),
        ("Sweeper", 1060, AMBER),
        ("Edge / CDN", 1370, "#0369A1"),
        ("Subscription", 1630, ROSE),
    ]
    for name, x, color in lanes:
        d.rounded_rectangle([x - 100, 120, x + 100, 180], radius=10, fill=color)
        text(d, (x, 150), name, font(BOLD, 23), WHITE, "mm")
        d.line([x, 180, x, 1160], fill="#CBD5E1", width=3)
    steps = [
        (250, 170, 470, "POST /playback/sessions", "start"),
        (250, 470, 770, "entitlement + active sessions", "check"),
        (250, 770, 470, "session allowed / device limit", "return"),
        (250, 470, 770, "issue token: hash at rest, 120 s", "write"),
        (250, 470, 170, "signed token + manifest URL", "return"),
        (250, 170, 1370, "GET manifest?token=...", "request"),
        (250, 1370, 470, "revalidate token, session, entitlement", "verify"),
        (250, 470, 1060, "sweeper expires lapsed subscription", "async"),
        (250, 1060, 770, "revoke sessions + tokens", "write"),
        (250, 170, 1370, "replay captured URL (after expiry)", "attack"),
        (250, 1370, 470, "revalidate -> now fails", "verify"),
        (250, 470, 170, "403 PLAYBACK_DENIED", "deny"),
    ]
    y = 240
    for x1, x2, x3, label, kind in steps:
        color = {"deny": ROSE, "attack": ROSE, "verify": TEAL, "write": "#15803D", "check": VIOLET,
                 "start": BLUE, "return": "#334155", "request": BLUE, "async": AMBER}[kind]
        dashed = kind in {"async", "attack"}
        arrow(d, (x1, y), (x3, y), color, dashed=dashed, head=14)
        text(d, ((x1 + x3) / 2, y - 18), label, font(REG, 20), "#334155", "mb")
        d.ellipse([x2 - 9, y - 9, x2 + 9, y + 9], fill=color)
        d.ellipse([x1 - 6, y - 6, x1 + 6, y + 6], fill=color)
        y += 76
    # highlight box
    d.rounded_rectangle([70, 1200, 1730, 1350], radius=18, fill="#FFF1F2", outline=ROSE, width=3)
    text(d, (100, 1235), "Capstone guarantee", font(BOLD, 26), ROSE, "la")
    text(d, (100, 1275), "A link captured before expiry fails after entitlement lapses because the API re-checks\n"
                          "token signature + hash, token expiry/revocation, session status, subscription status and title tier.",
         font(REG, 21), INK, "la")
    img.save(ASSETS / "playback.png", quality=95)


def er_diagram():
    img, d = canvas(1800, 1260, "Entity relationship model (simplified)", "canonical PostgreSQL DDL mirrors the runtime schema")
    def table(x, y, w, title, rows, color=VIOLET, fill=VIOLET_L):
        h = 52 + len(rows) * 30
        d.rounded_rectangle([x, y, x + w, y + h], radius=12, fill=fill, outline=color, width=3)
        d.rectangle([x, y, x + w, y + 44], fill=color)
        text(d, (x + 14, y + 22), title, font(BOLD, 24), WHITE, "lm")
        for i, row in enumerate(rows):
            text(d, (x + 14, y + 44 + 15 + i * 30), row, font(MONO, 17), "#334155", "lm")
        return (x, y, w, h)

    users = table(80, 200, 300, "users", ["id PK", "email UNIQUE", "password_hash", "role", "created_at"], BLUE, BLUE_L)
    plans = table(80, 500, 300, "plans", ["id PK", "code UNIQUE", "price_cents", "max_streams"], TEAL, "#ECFDF5")
    subs = table(80, 780, 330, "subscriptions", ["id PK", "user_id FK", "plan_id FK", "status", "current_period_end"], TEAL, "#ECFDF5")
    payments = table(80, 1060, 350, "payment_events", ["id PK", "provider_event_id UNIQUE", "type", "payload jsonb"], TEAL, "#ECFDF5")
    titles = table(660, 200, 350, "titles", ["id PK", "slug UNIQUE", "status", "access_tier", "published_at"], VIOLET, VIOLET_L)
    assets = table(660, 520, 350, "media_assets", ["id PK", "title_id FK", "storage_key", "checksum", "status"], AMBER, AMBER_L)
    jobs = table(660, 850, 350, "processing_jobs", ["id PK", "asset_id FK", "type", "idempotency_key UNIQUE", "status"], AMBER, AMBER_L)
    sessions = table(1300, 200, 410, "playback_sessions", ["id PK", "user_id FK", "title_id FK", "device_id FK", "status / expires_at"], ROSE, ROSE_L)
    tokens = table(1300, 500, 410, "playback_tokens", ["id PK", "session_id FK", "token_hash UNIQUE", "expires_at", "revoked_at"], ROSE, ROSE_L)
    progress = table(1300, 800, 410, "watch_progress", ["user_id PK", "title_id PK", "episode_id PK", "position_seconds", "completed"], BLUE, BLUE_L)

    # clean orthogonal relationships where a straight line would cross a table
    d.line([230, 200, 230, 160, 1505, 160, 1505, 200], fill="#94A3B8", width=3)
    d.polygon([(1505, 200), (1495, 182), (1515, 182)], fill="#94A3B8")
    text(d, (860, 138), "users 1:n playback_sessions", font(REG, 18), MUTED, "mm")

    arrow(d, (230, 402), (230, 500), "#94A3B8", width=3, head=10)
    arrow(d, (230, 672), (230, 780), "#94A3B8", width=3, head=10)
    arrow(d, (230, 982), (230, 1060), "#94A3B8", width=3, head=10)
    text(d, (248, 450), "1:n", font(REG, 17), MUTED, "lm")
    text(d, (248, 728), "1:n", font(REG, 17), MUTED, "lm")
    text(d, (248, 1020), "1:n", font(REG, 17), MUTED, "lm")

    arrow(d, (835, 402), (835, 520), "#94A3B8", width=3, head=10)
    arrow(d, (835, 722), (835, 850), "#94A3B8", width=3, head=10)
    text(d, (853, 460), "1:n", font(REG, 17), MUTED, "lm")
    text(d, (853, 785), "1:n", font(REG, 17), MUTED, "lm")

    arrow(d, (1505, 402), (1505, 500), "#94A3B8", width=3, head=10)
    text(d, (1523, 450), "1:n", font(REG, 17), MUTED, "lm")

    arrow(d, (1010, 300), (1300, 300), "#94A3B8", width=3, head=10)
    text(d, (1130, 282), "titles 1:n sessions", font(REG, 18), MUTED, "mm")

    text(d, (470, 1180), "Foreign keys also link users and titles to playback_sessions, watch_progress and playlists.",
         font(REG, 19), MUTED, "la")
    text(d, (470, 1215), "Partial unique index: one active subscription per user. Unique idempotency key: one job per type + asset.",
         font(REG, 19), MUTED, "la")
    img.save(ASSETS / "er.png", quality=95)


def job_pipeline():
    img, d = canvas(1800, 1000, "Retry-safe media processing", "idempotent jobs, exponential backoff, dead-letter recovery")
    boxes = [
        (60, 180, 260, 150, "Upload init", "role + size + MIME", BLUE_L, BLUE),
        (390, 180, 280, 150, "Finalize", "magic bytes + checksum", BLUE_L, BLUE),
        (740, 180, 260, 150, "Jobs queued", "unique type:assetId", VIOLET_L, VIOLET),
        (1080, 180, 260, 150, "Worker tick", "claim due jobs", VIOLET_L, VIOLET),
        (1420, 180, 300, 150, "FastAPI", "inspect / plan / thumbnail", AMBER_L, AMBER),
        (1420, 470, 300, 150, "Renditions", "idempotent rows", "#ECFDF5", TEAL),
    ]
    for b in boxes:
        box(d, *b)
    arrow(d, (320, 255), (390, 255), "#334155")
    arrow(d, (670, 255), (740, 255), "#334155")
    arrow(d, (1000, 255), (1080, 255), "#334155")
    arrow(d, (1340, 255), (1420, 255), "#334155")
    arrow(d, (1570, 330), (1570, 470), "#334155", label="success", label_offset=(65, 0))
    # retry loop
    d.rounded_rectangle([1080, 470, 1340, 630], radius=14, fill="#FEF2F2", outline=ROSE, width=3)
    text(d, (1210, 515), "failed", font(BOLD, 26), ROSE, "mm")
    text(d, (1210, 560), "attempts < 3", font(REG, 20), MUTED, "mm")
    text(d, (1210, 592), "backoff 2^n s", font(REG, 20), MUTED, "mm")
    arrow(d, (1420, 550), (1340, 550), ROSE)
    arrow(d, (1080, 550), (1010, 330), ROSE, dashed=True, label="retry", label_offset=(-30, 20))
    # dead letter
    d.rounded_rectangle([1080, 690, 1340, 810], radius=14, fill="#FFE4E6", outline=ROSE, width=3)
    text(d, (1210, 728), "dead", font(BOLD, 28), ROSE, "mm")
    text(d, (1210, 770), "attempts >= 3", font(REG, 20), MUTED, "mm")
    arrow(d, (1210, 630), (1210, 690), ROSE)
    arrow(d, (1080, 750), (1010, 330), "#94A3B8", dashed=True, label="operator retry", label_offset=(-60, 40))
    text(d, (60, 470), "Guarantees", font(BOLD, 24), INK, "la")
    text(d, (60, 512), "1. Repeated uploads reuse the same idempotency key.\n"
                        "2. A retry cannot create duplicate renditions.\n"
                        "3. Exhausted jobs stop and require an explicit, auditable retry.\n"
                        "4. Python timeouts fall back to a deterministic plan, so the queue never stalls.",
         font(REG, 21), MUTED, "la")
    img.save(ASSETS / "jobs.png", quality=95)


def bar_chart(name, title, subtitle, labels, values, unit, max_value=None, color=TEAL):
    w, h = 1600, 760
    img = Image.new("RGB", (w, h), "#FFFFFF")
    d = ImageDraw.Draw(img)
    text(d, (60, 60), title, font(BOLD, 36), INK, "la")
    text(d, (60, 110), subtitle, font(REG, 22), MUTED, "la")
    left, top, bottom, right = 300, 190, 650, 1520
    max_value = max_value or max(values) * 1.15
    # grid
    for i in range(5):
        x = left + (right - left) * i / 4
        d.line([x, top, x, bottom], fill="#E2E8F0", width=2)
        text(d, (x, bottom + 22), f"{max_value * i / 4:.0f}", font(REG, 20), MUTED, "ma")
    for i, (label, value) in enumerate(zip(labels, values)):
        y = top + (i + 0.5) * (bottom - top) / len(labels)
        bar_h = 34
        d.rounded_rectangle([left, y - bar_h / 2, left + (right - left) * value / max_value, y + bar_h / 2],
                            radius=8, fill=color)
        text(d, (left - 22, y), label, font(REG, 22), "#334155", "rm")
        text(d, (left + (right - left) * value / max_value + 16, y), f"{value:g}{unit}", font(BOLD, 21), "#334155", "lm")
    img.save(ASSETS / name, quality=95)


def charts():
    bar_chart("test-counts.png", "Automated tests by layer", "73 passing tests across five layers",
              ["API integration", "Web unit/component", "Python service", "Typecheck workspaces", "Production build"],
              [45, 15, 13, 2, 1], "", max_value=50, color=VIOLET)
    bar_chart("latency.png", "Media intelligence latency", "500 titles, 40 history items, 200 iterations",
              ["p50 ranking", "p95 ranking", "max ranking", "analytics 5,000 events"],
              [3.338, 5.396, 18.898, 7.469], " ms", max_value=20, color=AMBER)


def main():
    architecture()
    playback_sequence()
    er_diagram()
    job_pipeline()
    charts()
    print("diagrams:", sorted(p.name for p in ASSETS.glob("*.png")))


if __name__ == "__main__":
    main()
