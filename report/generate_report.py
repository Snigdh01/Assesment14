"""Generate the StreamSphere project report PDF with ReportLab.

Run from the repository root:
    python report/generate_report.py
"""

from __future__ import annotations

import datetime as dt
import html
import os
import re
import textwrap
from pathlib import Path

from PIL import Image as PILImage
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm, mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas as pdfcanvas
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    Image,
    KeepTogether,
    NextPageTemplate,
    PageBreak,
    PageTemplate,
    Paragraph,
    Preformatted,
    Spacer,
    Table,
    TableStyle,
)
from reportlab.platypus.tableofcontents import TableOfContents

ROOT = Path(__file__).resolve().parent.parent
REPORT_DIR = ROOT / "report"
ASSETS = REPORT_DIR / "assets"
EVIDENCE = ROOT / "docs" / "evidence"
SHOTS = EVIDENCE / "screenshots"

OUTPUTS = [
    ROOT.parent / "StreamSphere_Project_Report.pdf",
    Path("C:/Users/KIIT/Downloads/Assesment11/StreamSphere_Project_Report.pdf"),
]

# ---------------------------------------------------------------------------
# Fonts and palette
# ---------------------------------------------------------------------------
FONT_DIR = Path("C:/Windows/Fonts")
pdfmetrics.registerFont(TTFont("Segoe", str(FONT_DIR / "segoeui.ttf")))
pdfmetrics.registerFont(TTFont("Segoe-Bold", str(FONT_DIR / "segoeuib.ttf")))
pdfmetrics.registerFont(TTFont("Segoe-It", str(FONT_DIR / "segoeuii.ttf")))
pdfmetrics.registerFont(TTFont("Segoe-BoldIt", str(FONT_DIR / "segoeuiz.ttf")))
pdfmetrics.registerFont(TTFont("Consolas", str(FONT_DIR / "consola.ttf")))
pdfmetrics.registerFont(TTFont("Consolas-Bold", str(FONT_DIR / "consolab.ttf")))
from reportlab.pdfbase.pdfmetrics import registerFontFamily

registerFontFamily("Segoe", normal="Segoe", bold="Segoe-Bold", italic="Segoe-It", boldItalic="Segoe-BoldIt")
registerFontFamily("Consolas", normal="Consolas", bold="Consolas-Bold", italic="Consolas", boldItalic="Consolas-Bold")

INK = colors.HexColor("#0F172A")
NAVY = colors.HexColor("#0B1220")
MUTED = colors.HexColor("#475569")
TEAL = colors.HexColor("#0D9488")
TEAL_LIGHT = colors.HexColor("#CCFBF1")
VIOLET = colors.HexColor("#6D28D9")
VIOLET_LIGHT = colors.HexColor("#EDE9FE")
AMBER = colors.HexColor("#B45309")
AMBER_LIGHT = colors.HexColor("#FEF3C7")
ROSE = colors.HexColor("#BE123C")
ROSE_LIGHT = colors.HexColor("#FFE4E6")
BLUE = colors.HexColor("#1D4ED8")
BLUE_LIGHT = colors.HexColor("#DBEAFE")
PAPER = colors.HexColor("#F8FAFC")
RULE = colors.HexColor("#CBD5E1")
GREEN = colors.HexColor("#15803D")

PAGE_W, PAGE_H = A4
LEFT = RIGHT = 20 * mm
TOP = 22 * mm
BOTTOM = 20 * mm
CONTENT_W = PAGE_W - LEFT - RIGHT

# ---------------------------------------------------------------------------
# Styles
# ---------------------------------------------------------------------------
styles = getSampleStyleSheet()
S = {}
S["Body"] = ParagraphStyle(
    "Body", fontName="Segoe", fontSize=9.7, leading=14.4, textColor=INK, alignment=TA_JUSTIFY,
    spaceAfter=6.5,
)
S["BodyLeft"] = ParagraphStyle("BodyLeft", parent=S["Body"], alignment=TA_LEFT)
S["Small"] = ParagraphStyle("Small", parent=S["Body"], fontSize=8.3, leading=11.5, textColor=MUTED, alignment=TA_LEFT)
S["Caption"] = ParagraphStyle("Caption", fontName="Segoe-It", fontSize=8.2, leading=11, textColor=MUTED, alignment=TA_CENTER, spaceBefore=3, spaceAfter=10)
S["H1"] = ParagraphStyle("H1", fontName="Segoe-Bold", fontSize=20, leading=25, textColor=NAVY, spaceBefore=6, spaceAfter=4)
S["H2"] = ParagraphStyle("H2", fontName="Segoe-Bold", fontSize=13.2, leading=17, textColor=TEAL, spaceBefore=14, spaceAfter=6)
S["H3"] = ParagraphStyle("H3", fontName="Segoe-Bold", fontSize=10.8, leading=14, textColor=VIOLET, spaceBefore=9, spaceAfter=3.5)
S["Kicker"] = ParagraphStyle("Kicker", fontName="Segoe-Bold", fontSize=8.5, leading=10, textColor=TEAL, spaceAfter=2)
S["Bullet"] = ParagraphStyle(
    "Bullet", parent=S["Body"], leftIndent=12, bulletIndent=2, spaceAfter=2.6, bulletFontName="Segoe", bulletFontSize=9,
)
S["Code"] = ParagraphStyle(
    "Code", fontName="Consolas", fontSize=7.2, leading=9.4, textColor=colors.HexColor("#E2E8F0"),
    leftIndent=0, spaceBefore=0, spaceAfter=0,
)
S["TableHead"] = ParagraphStyle("TableHead", fontName="Segoe-Bold", fontSize=8, leading=10, textColor=colors.white)
S["TableCell"] = ParagraphStyle("TableCell", fontName="Segoe", fontSize=7.9, leading=10.2, textColor=INK)
S["TableCellSmall"] = ParagraphStyle("TableCellSmall", parent=S["TableCell"], fontSize=7.2, leading=9.4)
S["TOC1"] = ParagraphStyle("TOC1", fontName="Segoe-Bold", fontSize=10, leading=16, textColor=NAVY, leftIndent=0, firstLineIndent=0)
S["TOC2"] = ParagraphStyle("TOC2", fontName="Segoe", fontSize=8.8, leading=13, textColor=MUTED, leftIndent=14, firstLineIndent=0)
S["TOC3"] = ParagraphStyle("TOC3", fontName="Segoe", fontSize=8, leading=11, textColor=MUTED, leftIndent=28, firstLineIndent=0)
S["CoverKicker"] = ParagraphStyle("CoverKicker", fontName="Segoe-Bold", fontSize=10, leading=12, textColor=colors.HexColor("#5EEAD4"))
S["CoverTitle"] = ParagraphStyle("CoverTitle", fontName="Segoe-Bold", fontSize=54, leading=58, textColor=colors.white)
S["CoverSub"] = ParagraphStyle("CoverSub", fontName="Segoe", fontSize=18, leading=24, textColor=colors.HexColor("#CBD5E1"))
S["CoverMeta"] = ParagraphStyle("CoverMeta", fontName="Segoe", fontSize=9, leading=14, textColor=colors.HexColor("#94A3B8"), alignment=TA_CENTER)

# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------
def esc(value) -> str:
    return html.escape(str(value), quote=False)


def p(text: str, style: str = "Body") -> Paragraph:
    return Paragraph(text, S[style])


def bullet(items: list[str], style: str = "Bullet") -> list[Paragraph]:
    return [Paragraph(f"&bull;&nbsp;&nbsp;{item}", S[style]) for item in items]


def bullets(items: list[str]) -> list[Paragraph]:
    return bullet(items)


def h1(text: str):
    return Paragraph(esc(text), S["H1"])


def h2(text: str):
    return Paragraph(esc(text), S["H2"])


def h3(text: str):
    return Paragraph(esc(text), S["H3"])


def rule(color=RULE, thickness=0.6, space=4):
    t = Table([[""]], colWidths=[CONTENT_W], rowHeights=[0.1])
    t.setStyle(TableStyle([("LINEABOVE", (0, 0), (-1, 0), thickness, color)]))
    return [Spacer(1, space), t, Spacer(1, space)]


def table(headers, rows, widths=None, font_size=7.9, header_color=VIOLET, zebra=True, align="LEFT"):
    if widths is None:
        widths = [CONTENT_W / len(headers)] * len(headers)
    data = [[Paragraph(esc(h), S["TableHead"]) for h in headers]]
    cell_style = S["TableCell"] if font_size >= 7.8 else S["TableCellSmall"]
    for row in rows:
        data.append([Paragraph(esc(cell), cell_style) for cell in row])
    t = Table(data, colWidths=widths, repeatRows=1, hAlign=align)
    cmds = [
        ("BACKGROUND", (0, 0), (-1, 0), header_color),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#CBD5E1")),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 3.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
    ]
    if zebra:
        for i in range(1, len(data)):
            if i % 2 == 0:
                cmds.append(("BACKGROUND", (0, i), (-1, i), colors.HexColor("#F1F5F9")))
    t.setStyle(TableStyle(cmds))
    return t


def image_flowable(path: Path, width_cm: float, caption: str | None = None):
    with PILImage.open(path) as im:
        w, h = im.size
    width = width_cm * cm
    height = width * h / w
    flow = [Image(str(path), width=width, height=height)]
    if caption:
        flow.append(Paragraph(esc(caption), S["Caption"]))
    return flow


def code_block(text: str, max_lines: int | None = None):
    text = text.strip("\n")
    if max_lines:
        lines = text.splitlines()
        if len(lines) > max_lines:
            text = "\n".join(lines[:max_lines]) + "\n... (truncated for the report)"
    wrapped: list[str] = []
    for line in text.splitlines():
        if len(line) <= 106:
            wrapped.append(line)
        else:
            wrapped.extend(textwrap.wrap(
                line, width=106, subsequent_indent="    ", replace_whitespace=False,
                drop_whitespace=False, break_long_words=True,
            ))
    pre = Preformatted("\n".join(wrapped), S["Code"])
    t = Table([[pre]], colWidths=[CONTENT_W], hAlign="LEFT")
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#111827")),
        ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#334155")),
        ("LEFTPADDING", (0, 0), (-1, -1), 8),
        ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))
    return KeepTogether([t, Spacer(1, 7)])


def read(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8", errors="replace")


def evidence_excerpt(name: str, last: int = 8) -> str:
    text = (EVIDENCE / name).read_text(encoding="utf-8", errors="replace")
    text = re.sub(r"\x1b\[[0-9;]*m", "", text)
    lines = [ln.rstrip() for ln in text.splitlines() if ln.strip()]
    return "\n".join(lines[-last:])


def note(text: str, color=TEAL_LIGHT, border=TEAL):
    t = Table([[Paragraph(text, S["Body"])]], colWidths=[CONTENT_W])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), color),
        ("BOX", (0, 0), (-1, -1), 0.8, border),
        ("LEFTPADDING", (0, 0), (-1, -1), 9),
        ("RIGHTPADDING", (0, 0), (-1, -1), 9),
        ("TOPPADDING", (0, 0), (-1, -1), 7),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    return t


# ---------------------------------------------------------------------------
# Page decoration
# ---------------------------------------------------------------------------
def cover_page(c: pdfcanvas.Canvas, doc):
    c.saveState()
    c.setFillColor(NAVY)
    c.rect(0, 0, PAGE_W, PAGE_H, fill=1, stroke=0)
    # subtle grid
    c.setStrokeColor(colors.HexColor("#1E293B"))
    c.setLineWidth(0.4)
    for x in range(0, int(PAGE_W), 24):
        c.line(x, 0, x, PAGE_H)
    for y in range(0, int(PAGE_H), 24):
        c.line(0, y, PAGE_W, y)
    # accents
    c.setFillColor(colors.HexColor("#0D9488"))
    c.rect(0, PAGE_H - 14, PAGE_W, 14, fill=1, stroke=0)
    c.setFillColor(colors.HexColor("#6D28D9"))
    c.rect(0, PAGE_H - 20, PAGE_W * 0.62, 6, fill=1, stroke=0)
    c.setFillColor(colors.HexColor("#B45309"))
    c.rect(0, PAGE_H - 20, PAGE_W * 0.24, 6, fill=1, stroke=0)

    c.setFont("Segoe-Bold", 10)
    c.setFillColor(colors.HexColor("#5EEAD4"))
    c.drawString(22 * mm, PAGE_H - 42 * mm, "PROJECT 14  -  MEDIA & ENTERTAINMENT / OTT STREAMING")
    c.setFillColor(colors.white)
    c.setFont("Segoe-Bold", 54)
    c.drawString(22 * mm, PAGE_H - 70 * mm, "StreamSphere")
    c.setFont("Segoe", 18)
    c.setFillColor(colors.HexColor("#CBD5E1"))
    c.drawString(22 * mm, PAGE_H - 82 * mm, "Video content, playback entitlements and subscription platform")
    c.setFont("Segoe", 11)
    c.setFillColor(colors.HexColor("#94A3B8"))
    c.drawString(22 * mm, PAGE_H - 92 * mm, "Implementation report and evidence for 15 mandatory assessments")

    # capability panel
    c.setFillColor(colors.HexColor("#111C2E"))
    c.roundRect(22 * mm, 78 * mm, PAGE_W - 44 * mm, 66 * mm, 4 * mm, fill=1, stroke=0)
    c.setFillColor(colors.HexColor("#5EEAD4"))
    c.setFont("Segoe-Bold", 9)
    c.drawString(30 * mm, 133 * mm, "WHAT THIS SUBMISSION CONTAINS")
    c.setFont("Segoe", 9.5)
    c.setFillColor(colors.HexColor("#E2E8F0"))
    rows = [
        "Next.js 15 storefront and role-gated studio, with 13 captured UI states",
        "Express + TypeScript API: catalogue, media, playback, billing, playlists, analytics",
        "FastAPI / Pydantic media intelligence: inspect, transcode plan, thumbnails, ranking",
        "PostgreSQL canonical schema, Docker Compose stack, nginx TLS and CI workflow",
        "73 automated tests, benchmark, backup/restore drill and incident runbook",
    ]
    y = 123 * mm
    for line in rows:
        c.setFillColor(colors.HexColor("#5EEAD4"))
        c.circle(31 * mm, y + 1.2 * mm, 0.9 * mm, fill=1, stroke=0)
        c.setFillColor(colors.HexColor("#E2E8F0"))
        c.drawString(34 * mm, y, line)
        y -= 8.2 * mm

    c.setFont("Segoe", 8.5)
    c.setFillColor(colors.HexColor("#94A3B8"))
    c.drawString(22 * mm, 52 * mm, "Prepared: 13 December 2026")
    c.drawString(22 * mm, 46 * mm, "Runtime verified on Windows with Node.js 22+, Python 3.12, SQLite adapter")
    c.drawString(22 * mm, 40 * mm, "Synthetic data only - no PII, no real payments, no copyrighted media")
    c.setFont("Segoe-Bold", 8.5)
    c.setFillColor(colors.HexColor("#5EEAD4"))
    c.drawRightString(PAGE_W - 22 * mm, 46 * mm, "ASSESSMENT SUBMISSION")
    c.restoreState()


def content_page(c: pdfcanvas.Canvas, doc):
    c.saveState()
    # header
    c.setStrokeColor(RULE)
    c.setLineWidth(0.5)
    c.line(LEFT, PAGE_H - 14 * mm, PAGE_W - RIGHT, PAGE_H - 14 * mm)
    c.setFont("Segoe-Bold", 7.6)
    c.setFillColor(NAVY)
    c.drawString(LEFT, PAGE_H - 11.5 * mm, "StreamSphere - Project 14")
    c.setFont("Segoe", 7.4)
    c.setFillColor(MUTED)
    c.drawRightString(PAGE_W - RIGHT, PAGE_H - 11.5 * mm, "Implementation report and evidence")
    # footer
    c.setStrokeColor(RULE)
    c.line(LEFT, 13 * mm, PAGE_W - RIGHT, 13 * mm)
    c.setFont("Segoe", 7.2)
    c.setFillColor(MUTED)
    c.drawString(LEFT, 9 * mm, "Synthetic assessment data only. No secrets, PII or copyrighted media.")
    c.setFont("Segoe-Bold", 8)
    c.setFillColor(TEAL)
    c.drawRightString(PAGE_W - RIGHT, 9 * mm, str(doc.page))
    c.restoreState()


class ReportDoc(BaseDocTemplate):
    def __init__(self, filename, **kwargs):
        super().__init__(filename, **kwargs)
        self._heading_seq = 0
        cover_frame = Frame(0, 0, PAGE_W, PAGE_H, id="cover")
        normal_frame = Frame(LEFT, BOTTOM, CONTENT_W, PAGE_H - TOP - BOTTOM, id="normal")
        self.addPageTemplates([
            PageTemplate(id="Cover", frames=[cover_frame], onPage=cover_page),
            PageTemplate(id="Normal", frames=[normal_frame], onPage=content_page),
        ])

    def afterFlowable(self, flowable):
        style = getattr(flowable, "style", None)
        if style is None or style.name not in {"H1", "H2", "H3"}:
            return
        level = {"H1": 0, "H2": 1, "H3": 2}[style.name]
        text = flowable.getPlainText()
        self._heading_seq += 1
        key = f"h{self._heading_seq}"
        self.canv.bookmarkPage(key)
        self.canv.addOutlineEntry(text, key, level, 0)
        self.notify("TOCEntry", (level, text, self.page, key))


# ---------------------------------------------------------------------------
# Content
# ---------------------------------------------------------------------------
def cover_and_front_matter(story):
    story.append(NextPageTemplate("Normal"))
    story.append(PageBreak())

    story.append(Paragraph("DOCUMENT CONTROL", S["Kicker"]))
    story.append(h1("Submission record"))
    story.append(p(
        "This document accompanies the StreamSphere repository and explains what was built, how the "
        "business rules are enforced, which tests prove the behaviour, and where the implementation stops. "
        "It is written to be read alongside the source code; every claim maps to a file, a command or a "
        "captured evidence artifact."
    ))
    story.append(table(
        ["Field", "Value"],
        [
            ["Project", "Project 14 - Video Content, Playback Entitlements & Subscription Platform"],
            ["Product", "StreamSphere OTT sandbox"],
            ["Assessment scope", "15 mandatory assessments plus the domain-specific capstone challenge"],
            ["Repository", "Assesment14/StreamSphere (monorepo)"],
            ["Runtime", "Node.js 22+ / Next.js 15 / Express 4 / Python 3.12 / FastAPI"],
            ["Data store", "PostgreSQL 16 canonical DDL; SQLite adapter for local execution"],
            ["Report date", "13 December 2026"],
            ["Test result at submission", "45 API + 15 web + 13 Python = 73 passing; typechecks and production build green"],
            ["External integrations", "Sandbox payment, CDN and transcoder adapters, clearly labelled"],
        ],
        widths=[4.2 * cm, CONTENT_W - 4.2 * cm],
        header_color=NAVY,
    ))
    story.append(Spacer(1, 8))
    story.append(note(
        "<b>Declaration.</b> All users, titles, watch history, media bytes and payment events in this "
        "submission are synthetic. No real personal data, card data, DRM keys or copyrighted media are "
        "included. Payments, transcoding and CDN delivery are sandbox simulations and are never presented "
        "as live third-party integrations."
    ))
    story.append(Spacer(1, 6))
    story.append(h2("How to read the evidence"))
    for item in bullets([
        "<b>Code</b> - paths are relative to the repository root and match the submitted tree.",
        "<b>Tests</b> - the suite name and the behaviour it proves are named together; raw output is in "
        "<font name='Consolas'>docs/evidence/</font>.",
        "<b>Commands</b> - every command in this report was executed locally unless marked otherwise.",
        "<b>Screenshots</b> - captured from the running production web build against the live API.",
        "<b>Honest gaps</b> - limitations are stated explicitly in Section 13 and are not hidden behind "
        "status labels.",
    ]):
        story.append(item)

    story.append(PageBreak())
    story.append(Paragraph("CONTENTS", S["Kicker"]))
    story.append(h1("Table of contents"))
    contents = [
        ("1. Executive summary", "What was built, the capstone result, and the verification headline."),
        ("2. Brief, scope and delivery strategy", "The 15 assessments, delivery map and definition of done."),
        ("3. Solution architecture", "Runtime topology, component ownership, request lifecycle and trade-offs."),
        ("4. Media and billing data model", "Entities, invariants, indexes and the canonical PostgreSQL schema."),
        ("5. Security and the playback guarantee", "Auth, RBAC, token design, replay denial, upload and webhook controls."),
        ("6. Media processing and retry safety", "Upload lifecycle, job state machine, FastAPI contracts and fallbacks."),
        ("7. Storefront and studio experience", "Routes, accessibility, API client behaviour and 13 UI screenshots."),
        ("8. API design and documentation", "Conventions, error codes, endpoint inventory and a worked playback request."),
        ("9. Assessment-by-assessment evidence", "All 15 assessments plus the capstone matrix, each with proof and status."),
        ("10. Testing strategy and results", "Five test layers, 73 tests, benchmark charts and raw evidence excerpts."),
        ("11. CI/CD and Git workflow", "Pipeline jobs, review checklist, release process and versioning."),
        ("12. Deployment, monitoring and recovery", "Compose stack, alerts, backup/restore drill and incident RCAs."),
        ("13. Known limitations", "Honest gaps, production follow-ups and explicit non-claims."),
        ("14. Conclusion and responsible use", "Closing assessment and synthetic-data statement."),
        ("Appendix A. Commands and demo accounts", "Local setup, test commands, credentials and seed identifiers."),
        ("Appendix B. Repository map", "Where every deliverable lives in the submitted tree."),
        ("Appendix C. Assessment sign-off checklist", "One-line evidence summary per assessment and final statement."),
    ]
    story.append(table(
        ["Section", "Focus"],
        [[a, b] for a, b in contents],
        widths=[7.0 * cm, CONTENT_W - 7.0 * cm],
        header_color=NAVY,
    ))
    story.append(Spacer(1, 10))
    story.append(note(
        "Reading guide: Sections 1-9 explain the design and the 15 assessments. Sections 10-12 contain "
        "the test, CI and operations evidence. Section 13 is the honest limitations list. Appendices hold "
        "commands, demo accounts, raw evidence excerpts and a sign-off checklist. The PDF outline pane "
        "provides clickable navigation; the current page number is in the footer.",
        colors.HexColor("#F1F5F9"), RULE,
    ))

    story.append(PageBreak())
    story.append(Paragraph("EXECUTIVE SUMMARY", S["Kicker"]))
    story.append(h1("1. Executive summary"))
    story.append(p(
        "StreamSphere is a working, end-to-end OTT platform built for the assessment brief. A viewer can "
        "register, browse a published catalogue, search and filter it, open a title, start a playback "
        "session, receive a short-lived signed manifest URL, stream a sandbox manifest, and synchronize "
        "watch progress. A content editor can create and publish titles. A media operator can upload an "
        "asset, watch processing jobs run, and recover a failed job. Subscription support can inspect an "
        "entitlement read-only. An administrator sees analytics, the catalogue, the job queue and an "
        "append-only audit trail."
    ))
    story.append(p(
        "The differentiating requirement is the capstone: <b>expired subscribers must not be able to replay "
        "old playback links, playback authorization must be checked server-side, and media processing jobs "
        "must be retry-safe.</b> The implementation treats the playback URL as a hint, never as authority. "
        "Every manifest request re-verifies the signed token, the stored token hash, token expiry and "
        "revocation, session status and expiry, current subscription entitlement, and the title's access "
        "tier. The subscription sweeper and an immediate cancellation both revoke sessions and tokens. "
        "A captured URL stops working the moment entitlement lapses. Dedicated tests prove the deny path."
    ))
    story.append(p(
        "The system is split into a Next.js client, an Express business API that owns all authoritative "
        "state, and a stateless FastAPI media intelligence service. PostgreSQL is the production system of "
        "record; because Docker and PostgreSQL are unavailable in this environment, the executable runtime "
        "uses a SQLite adapter with matching table names and invariants, while the canonical PostgreSQL DDL "
        "and Compose stack are included and documented. This trade-off is recorded as a limitation rather "
        "than hidden."
    ))
    story.append(Spacer(1, 4))
    story.append(table(
        ["Result", "Evidence"],
        [
            ["73 automated tests passing", "7 API Supertest suites (45), 3 web suites (15), 13 pytest tests"],
            ["Type safety", "API and web `tsc --noEmit` both exit 0"],
            ["Production build", "Next.js builds 13 routes successfully"],
            ["Media service performance", "p95 ranking 5.396 ms; 5,000 analytics events 7.469 ms"],
            ["Backup and restore", "Drill PASS: integrity, foreign keys and all row counts match"],
            ["UI demonstration", "13 screenshots across viewer, account, playlists and studio"],
        ],
        widths=[5.4 * cm, CONTENT_W - 5.4 * cm],
        header_color=TEAL,
    ))

    story.append(PageBreak())
    story.append(Paragraph("SCOPE", S["Kicker"]))
    story.append(h1("2. Brief, scope and delivery strategy"))
    story.append(h2("2.1 The 15 mandatory assessments"))
    story.append(p(
        "The brief asks for a streaming frontend, backend APIs, a media database, streaming security, Python "
        "media processing, FastAPI recommendations, a playback session engine, media integrations, Docker "
        "infrastructure, a Git media workflow, CI/CD, testing, API documentation, deployment and an incident "
        "simulation. The table below is the delivery map; Section 9 walks through each one with its "
        "implementation and evidence."
    ))
    story.append(table(
        ["#", "Assessment", "Primary delivery"],
        [
            ["01", "Streaming frontend", "Next.js storefront, player, playlists, account, studio"],
            ["02", "Streaming backend APIs", "Express routes and services under /api/v1"],
            ["03", "Media database", "PostgreSQL DDL + SQLite mirror, constraints and indexes"],
            ["04", "Streaming security", "JWT rotation, RBAC, signed playback tokens, HMAC webhooks"],
            ["05", "Python media processing", "FastAPI inspect, plan, thumbnails, validation"],
            ["06", "FastAPI recommendations", "Ranking, cold start, analytics, local fallback"],
            ["07", "Playback session engine", "Sessions, devices, heartbeat, tokens, progress"],
            ["08", "Media integrations", "Storage, CDN builder, payments, media-service client"],
            ["09", "Docker media infrastructure", "Dockerfiles, Compose, PostgreSQL, Redis, MinIO, nginx"],
            ["10", "Git media workflow", "Versioned DDL, review checklist, release notes"],
            ["11", "Streaming CI/CD", "GitHub Actions typecheck, tests, build, images"],
            ["12", "Streaming testing", "73 tests across five layers with failure paths"],
            ["13", "Streaming API documentation", "OpenAPI 3.0, Swagger UI, Postman"],
            ["14", "Streaming deployment", "TLS nginx, secrets, monitoring, backup drill"],
            ["15", "Streaming incident simulation", "Runbook, five worked RCAs, regression tests"],
        ],
        widths=[1.0 * cm, 5.0 * cm, CONTENT_W - 6.0 * cm],
        header_color=VIOLET,
    ))
    story.append(Spacer(1, 8))
    story.append(h2("2.2 Delivery principles"))
    for item in bullets([
        "<b>Server-side truth.</b> The UI never decides whether playback or an admin action is allowed. "
        "It may hide controls, but the API repeats every check.",
        "<b>Small bounded services.</b> The API owns business state; FastAPI owns deterministic computation; "
        "PostgreSQL owns relational truth. No service duplicates another's authoritative data.",
        "<b>Failure is a first-class path.</b> Every feature has a tested invalid-input, authorization and "
        "failure path, not only a happy path.",
        "<b>Runs anywhere.</b> The assessment machine has no Docker, PostgreSQL or ffmpeg. The project "
        "therefore keeps a runnable local adapter while shipping production-shaped artifacts.",
        "<b>No hidden simulations.</b> Sandbox payments, CDN, transcoding and email are labelled in the "
        "README, docs and this report.",
    ]):
        story.append(item)
    story.append(Spacer(1, 6))
    story.append(h2("2.3 Definition of done"))
    story.append(p(
        "A feature is done when the backend enforces the rule, the UI remains a client, tests cover success, "
        "invalid input, authorization and failure, setup is documented, and evidence is captured. The suite "
        "includes refresh replay, tampered tokens, spoofed uploads and cross-user access."
    ))


def architecture_section(story):
    story.append(PageBreak())
    story.append(Paragraph("SYSTEM DESIGN", S["Kicker"]))
    story.append(h1("3. Solution architecture"))
    story.append(p(
        "StreamSphere uses a three-tier shape: a browser client, a business API, and a set of data and "
        "compute dependencies. The diagram below shows the runtime path (solid) and the sandbox or optional "
        "integrations (dashed). The API is the only writer of business state; FastAPI is stateless and can "
        "be scaled or restarted without data loss."
    ))
    for f in image_flowable(ASSETS / "architecture.png", 17.0,
                            "Figure 1 - Runtime topology. nginx terminates TLS; the API owns business state; "
                            "FastAPI performs deterministic media computation; PostgreSQL is the production "
                            "system of record."):
        story.append(f)
    story.append(h2("3.1 Component responsibilities"))
    story.append(table(
        ["Component", "Owns", "Explicitly does not own"],
        [
            ["apps/web", "Presentation, client cache, accessibility, navigation", "Any authorization decision"],
            ["apps/api", "Catalogue, metadata, assets, jobs, subscriptions, entitlements, sessions, progress, playlists, audit, analytics", "Transcode execution or recommendation scoring"],
            ["media-intelligence", "Inspection, ladder planning, thumbnails, ranking, summary statistics", "Persistent business records"],
            ["PostgreSQL", "Authoritative relational state, constraints, partial indexes", "Application logic"],
            ["Redis", "Optional cache and queue acceleration", "System of record"],
            ["Object storage", "Encoded media and thumbnails", "Metadata"],
        ],
        widths=[3.4 * cm, 8.0 * cm, CONTENT_W - 11.4 * cm],
        header_color=TEAL,
    ))
    story.append(Spacer(1, 6))
    story.append(h2("3.2 Request lifecycle"))
    story.append(p(
        "Every request passes through a predictable chain: request id and security headers, CORS allow-list, "
        "Helmet, JSON parsing with the raw body retained for webhook HMAC, auth-sensitive rate limiting, "
        "JWT authentication, coarse RBAC, Zod validation, then the service layer. Services run multi-write "
        "invariants inside a transaction and return through a single response envelope. Errors are mapped "
        "to stable codes; stack traces, SQL and secrets never reach the client."
    ))
    story.append(code_block(
        """// Success
{ "data": { ... }, "meta": { "page": 1, "limit": 12, "total": 10 } }

// Error
{ "error": { "code": "ENTITLEMENT_REQUIRED", "message": "An active subscription is required to play this title" },
  "requestId": "req_01J..." }"""
    ))
    story.append(h2("3.3 Technology choices"))
    story.append(table(
        ["Layer", "Choice", "Why"],
        [
            ["Web", "Next.js 15 App Router, React 19, Tailwind, TanStack Query", "Assessment requires App Router; server-state cache and accessible components"],
            ["API", "Express 4 + TypeScript + Zod", "Small, explicit REST surface; runtime validation with stable error codes"],
            ["Database", "PostgreSQL 16 canonical; node:sqlite adapter locally", "Production-shaped relational model while remaining runnable without Docker"],
            ["Media service", "FastAPI + Pydantic v2 + Pillow", "Typed contracts, fast validation, real PNG generation"],
            ["Jobs", "Inline runner with BullMQ-compatible semantics", "Deterministic CI without Redis; documented production queue path"],
            ["Auth", "HS256 access JWT + hashed rotating refresh tokens", "Short access TTL, revocable refresh families, simple deployment"],
            ["Infra", "Docker Compose, nginx, GitHub Actions", "One-command local stack and a realistic CI/CD pipeline"],
        ],
        widths=[2.4 * cm, 7.2 * cm, CONTENT_W - 9.6 * cm],
        header_color=VIOLET,
    ))
    story.append(Spacer(1, 8))
    story.append(h2("3.4 Consistency and concurrency"))
    for item in bullets([
        "<b>Transactions.</b> Subscription events, session creation, upload finalization and playlist mutations "
        "use write transactions. SQLite uses <font name='Consolas'>BEGIN IMMEDIATE</font>; PostgreSQL uses "
        "READ COMMITTED plus row locks and partial unique indexes.",
        "<b>Uniqueness as control.</b> One active subscription per user is a partial unique index. One job per "
        "type + asset is a unique idempotency key. Tokens are unique by hash.",
        "<b>Idempotency.</b> Webhooks dedupe on the provider event id; upload finalize returns "
        "<font name='Consolas'>idempotent: true</font>; job retries reuse the same key.",
        "<b>Clock discipline.</b> All timestamps are UTC ISO-8601 and every expiry decision uses server time.",
    ]):
        story.append(item)

    story.append(PageBreak())
    story.append(h2("3.5 Trade-offs"))
    story.append(table(
        ["Decision", "Benefit", "Cost / follow-up"],
        [
            ["SQLite runtime adapter; PostgreSQL canonical DDL", "Project runs on the assessment machine with no Docker or PostgreSQL", "PostgreSQL DDL is not executed by the local suite; a pg adapter and service-container CI run remain"],
            ["Inline job runner with deterministic fallback", "Reproducible tests without Redis or ffmpeg", "Not a real transcode; BullMQ wiring is documented but not exercised"],
            ["Stateless FastAPI scoring", "Simple scaling and deterministic tests", "No model persistence, online learning or offline training"],
            ["Manual SQL instead of an ORM", "Explicit indexes, partial constraints and explainable queries", "More SQL to maintain and review"],
            ["Short-lived opaque playback tokens", "Immediate revocation, unlike long-lived signed CDN cookies", "One API hop per manifest refresh"],
            ["localStorage tokens in the sandbox", "Simple demo flow", "Production should use httpOnly cookies with CSRF protection"],
        ],
        widths=[4.8 * cm, 6.2 * cm, CONTENT_W - 11.0 * cm],
        header_color=AMBER,
    ))
    story.append(Spacer(1, 8))
    story.append(note(
        "<b>Design invariant.</b> A playback URL is never sufficient on its own. The API may hand the edge a "
        "signed reference, but the edge asks the API to revalidate before serving a manifest. This is the "
        "single most important architectural decision in the submission."
    ))


def data_section(story):
    story.append(PageBreak())
    story.append(Paragraph("DATA MODEL", S["Kicker"]))
    story.append(h1("4. Media and billing data model"))
    story.append(p(
        "The canonical schema is <font name='Consolas'>database/migrations/001_init.sql</font> for PostgreSQL; "
        "the local mirror is <font name='Consolas'>apps/api/src/db/schema.ts</font>. Both use the same table "
        "and column names. IDs are text (so seeds and tests are readable), timestamps are timezone-aware, and "
        "JSON payloads use jsonb in PostgreSQL."
    ))
    for f in image_flowable(ASSETS / "er.png", 17.0,
                            "Figure 2 - Core entities. The full schema also includes episodes, genres, title_genres, "
                            "devices, renditions, playlists, playlist_items, audit_log, analytics_events, schema_versions "
                            "and the outbox."):
        story.append(f)
    story.append(h2("4.1 Entity groups"))
    story.append(table(
        ["Group", "Tables", "Purpose"],
        [
            ["Identity", "users, refresh_tokens, devices", "Accounts, rotating sessions, device fingerprints"],
            ["Catalogue", "titles, episodes, genres, title_genres", "Published content, series structure, tagging"],
            ["Media", "media_assets, renditions, processing_jobs", "Source assets, delivery renditions, retry-safe work"],
            ["Billing", "plans, subscriptions, payment_events", "Plans, entitlement periods, idempotent provider events"],
            ["Playback", "playback_sessions, playback_tokens", "Concurrency, heartbeats, short-lived authorization"],
            ["Engagement", "watch_progress, playlists, playlist_items", "Resume state, user curation"],
            ["Operations", "audit_log, analytics_events, schema_versions, outbox", "Audit, dashboards, migrations, integration hand-off"],
        ],
        widths=[2.6 * cm, 7.0 * cm, CONTENT_W - 9.6 * cm],
        header_color=VIOLET,
    ))
    story.append(Spacer(1, 7))
    story.append(h2("4.2 Invariants enforced by the database"))
    story.append(table(
        ["Invariant", "Enforcement"],
        [
            ["Email and title slug uniqueness", "UNIQUE constraints"],
            ["One active subscription per user", "Partial unique index on user_id where status in (trialing, active, past_due)"],
            ["One processing job per type + asset", "processing_jobs.idempotency_key UNIQUE"],
            ["Payment replay safety", "payment_events.provider_event_id UNIQUE"],
            ["One playlist entry per title", "UNIQUE(playlist_id, title_id)"],
            ["Progress uniqueness", "PRIMARY KEY(user_id, title_id, episode_id)"],
            ["Session and token integrity", "Foreign keys, status checks, token_hash UNIQUE"],
            ["Valid catalogue state", "CHECK on kind, status and access tier"],
        ],
        widths=[6.0 * cm, CONTENT_W - 6.0 * cm],
        header_color=TEAL,
    ))
    story.append(Spacer(1, 6))
    story.append(h2("4.3 Indexes and read model"))
    story.append(p(
        "Indexes are chosen for the actual access paths: published catalogue filters, due-job polling, active "
        "sessions per user, analytics by type/title, audit by time, and progress by user. View counts are "
        "computed from <font name='Consolas'>analytics_events</font> rather than stored as a denormalized column, "
        "so the read model cannot drift. A materialized view for popular titles is a documented production "
        "follow-up."
    ))
    story.append(code_block(
        """CREATE UNIQUE INDEX IF NOT EXISTS uq_active_subscription
  ON subscriptions (user_id)
  WHERE status IN ('trialing', 'active', 'past_due');

CREATE UNIQUE INDEX IF NOT EXISTS uq_job_idempotency
  ON processing_jobs (idempotency_key);

CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_event
  ON payment_events (provider_event_id);"""
    ))
    story.append(note(
        "The SQLite mirror reproduces these constraints with partial indexes and unique indexes. "
        "The local tests exercise the same behaviours; only the engine differs."
    ))


def security_section(story):
    story.append(PageBreak())
    story.append(Paragraph("SECURITY & ENTITLEMENTS", S["Kicker"]))
    story.append(h1("5. Security and the playback guarantee"))
    story.append(p(
        "The threat model focuses on the assets that matter in an OTT platform: playback rights, subscription "
        "state, accounts, catalogue visibility, uploads and user data. The controls below are enforced in the "
        "API, not only in the UI."
    ))
    story.append(table(
        ["Asset", "Threat", "Control"],
        [
            ["Playback rights", "Expired subscriber replays a captured manifest URL", "Revalidate token, session, entitlement and tier on every stream request"],
            ["Subscription state", "Forged or replayed payment webhook", "HMAC over the raw body + unique provider event id"],
            ["Accounts", "Credential stuffing, token theft", "bcrypt, generic errors, auth rate limit, short access TTL, refresh rotation and family revocation"],
            ["Catalogue", "Draft content leak", "status = 'published' on every public query; drafts are admin-only"],
            ["Media", "Malicious or spoofed upload", "Role gate, size cap, MIME allow-list, magic bytes, checksum, quarantine"],
            ["User data", "Horizontal privilege escalation", "Ownership checks on playlists, progress and sessions; role checks on studio routes"],
            ["Infrastructure", "Header injection, clickjacking", "Helmet, nginx headers, CORS allow-list, nosniff, frame options"],
            ["Secrets", "Leakage in git or logs", ".env ignored, placeholders in .env.example, redacted structured logs"],
        ],
        widths=[2.7 * cm, 5.6 * cm, CONTENT_W - 8.3 * cm],
        header_color=ROSE,
    ))
    story.append(Spacer(1, 7))
    story.append(h2("5.1 Authentication and refresh rotation"))
    story.append(p(
        "Passwords use bcrypt with per-user salts. Login performs a constant-work comparison even for unknown "
        "emails and always returns the same generic error. Access tokens are 15-minute HS256 JWTs. Refresh "
        "tokens are 256-bit random values stored only as SHA-256 hashes, rotated on every use and grouped by "
        "family. Presenting a consumed token revokes the entire family, so a stolen token cannot outlive the "
        "legitimate user's next refresh. Logout revokes the family."
    ))
    story.append(h2("5.2 Role-based access control"))
    story.append(table(
        ["Capability", "viewer", "editor", "media ops", "support", "admin"],
        [
            ["Browse published catalogue", "Yes", "Yes", "Yes", "Yes", "Yes"],
            ["Play own sessions / sync progress", "Yes", "Yes", "Yes", "Yes", "Yes"],
            ["Manage own playlists", "Yes", "Yes", "Yes", "Yes", "Yes"],
            ["Create / edit / publish titles", "-", "Yes", "-", "-", "Yes"],
            ["Upload and process media", "-", "-", "Yes", "-", "Yes"],
            ["View / retry job queue", "-", "-", "Yes", "-", "Yes"],
            ["Inspect any entitlement", "-", "-", "-", "Yes", "Yes"],
            ["Analytics overview", "-", "Yes", "-", "-", "Yes"],
            ["Audit log, users, synthetic history", "-", "-", "-", "-", "Yes"],
        ],
        widths=[7.4 * cm, 1.7 * cm, 1.5 * cm, 1.9 * cm, 1.8 * cm, 1.5 * cm],
        header_color=VIOLET,
    ))
    story.append(Spacer(1, 5))
    story.append(p(
        "Coarse role checks are middleware; resource checks live in services. Playlist reads and mutations "
        "verify ownership and return 404 on mismatch to avoid enumeration. Playback operations verify the "
        "session belongs to the caller. Support lookup is read-only. Admin writes record actor id and request "
        "id in the audit log. Draft and archived titles are excluded at query level, not hidden in React."
    ))

    story.append(PageBreak())
    story.append(h2("5.3 The playback authorization flow"))
    for f in image_flowable(ASSETS / "playback.png", 17.0,
                            "Figure 3 - Playback authorization and replay denial. The replay step is the capstone test: "
                            "a URL that was valid before expiry must fail after entitlement lapses."):
        story.append(f)
    story.append(p(
        "Starting a session checks entitlement and the plan's concurrent-stream limit. Issuing a token "
        "re-evaluates entitlement and writes only the SHA-256 hash of a 120-second token bound to the session "
        "and title. The stream handler verifies the signature, looks up the hash, checks expiry and revocation, "
        "checks that the session is active and unexpired, reloads the subscription, and re-checks the title "
        "tier. This happens on <b>every manifest request</b>, not only at issuance."
    ))
    story.append(code_block(
        """export function authorizeStream(db: Db, signedToken: string) {
  const claims = verifyPlaybackToken(signedToken);              // signature + exp
  const row = db.prepare('SELECT * FROM playback_tokens WHERE id = ? AND token_hash = ?')
    .get(claims.jti, sha256(signedToken));
  if (!row || row.revoked_at) throw errors.forbidden('Playback token has been revoked', 'TOKEN_REVOKED');
  if (new Date(row.expires_at) <= new Date()) throw errors.forbidden('Playback token expired', 'TOKEN_EXPIRED');

  const session = db.prepare('SELECT * FROM playback_sessions WHERE id = ? AND user_id = ?')
    .get(claims.sid, claims.sub);
  if (!session || session.status !== 'active' || new Date(session.expires_at) <= new Date())
    throw errors.sessionExpired();

  const title = db.prepare('SELECT access_tier FROM titles WHERE id = ?').get(session.title_id);
  const entitlement = evaluateEntitlement(db, session.user_id); // current period, status, clock
  if (title.access_tier === 'premium' && !entitlement.active) {
    revokeSessionAndTokens(db, session.id);                      // fail closed, immediately
    throw errors.entitlement();
  }
  if (session.title_id !== claims.tid) throw errors.forbidden('Token scope mismatch', 'TOKEN_SCOPE_MISMATCH');
  return { session, title, entitlement, claims };
}""", max_lines=28))
    story.append(h2("5.4 What makes the guarantee hold"))
    for item in bullets([
        "<b>Hash at rest.</b> A database read cannot mint a usable URL; only the hash is stored.",
        "<b>Short TTL.</b> Tokens live 120 seconds and are scoped to one session and one title.",
        "<b>Immediate revocation.</b> Ending a session, immediate cancellation, or a lapsed subscription revokes "
        "tokens. Natural expiry is handled by a sweeper every 15 seconds.",
        "<b>No edge trust.</b> The CDN/edge revalidates with the API; a cached or captured URL is not authority.",
        "<b>Fail closed.</b> If entitlement evaluation fails or the subscription lapses, playback is denied and "
        "the session is revoked, not silently extended.",
    ]):
        story.append(item)

    story.append(PageBreak())
    story.append(h2("5.5 Upload and webhook controls"))
    story.append(p(
        "Uploads use a signed init/finalize flow: the operator declares title, file name, MIME type and size; "
        "the API validates role, size and MIME allow-list; the client PUTs bytes to a signed URL; finalize "
        "verifies the actual size, magic bytes and SHA-256 checksum. A mismatch marks the asset quarantined "
        "and returns a safe <font name='Consolas'>UPLOAD_REJECTED</font> error. Only a valid asset queues "
        "processing jobs."
    ))
    story.append(p(
        "Payment webhooks are verified before parsing: HMAC-SHA256 over the raw body is compared in constant "
        "time, only allow-listed event types are accepted, and the provider event id is the idempotency key. "
        "A duplicate delivery returns a duplicate acknowledgement without changing state. The sandbox "
        "checkout helper is disabled when NODE_ENV is production."
    ))
    story.append(h2("5.6 Validation and safe errors"))
    story.append(table(
        ["Control", "Implementation"],
        [
            ["Request validation", "Zod schemas on every body and query; Pydantic with extra='forbid' in Python"],
            ["SQL safety", "Prepared statements with bound parameters everywhere"],
            ["Pagination bounds", "limit capped at 50 to avoid unbounded scans"],
            ["Error envelope", "Stable code + safe message + request id; no stack traces, SQL or secrets"],
            ["Logging", "JSON lines with request id, route, status, duration; no passwords, tokens or card data"],
            ["Headers", "Helmet plus nginx HSTS, CSP-adjacent headers, nosniff and frame options"],
            ["Rate limiting", "Auth-sensitive limiter in-process; nginx limit_req at the edge"],
            ["Dependencies", "Lockfiles committed; CI gates container builds on green tests"],
        ],
        widths=[4.4 * cm, CONTENT_W - 4.4 * cm],
        header_color=TEAL,
    ))
    story.append(Spacer(1, 6))
    story.append(note(
        "<b>Security evidence:</b> <font name='Consolas'>apps/api/src/tests/security.test.ts</font> covers role "
        "escalation, metadata validation, publish gating, playlist ownership, unsafe webhooks, oversized and "
        "spoofed uploads, and audit entries. <font name='Consolas'>playback.test.ts</font> covers tampered and "
        "ended-session tokens. Raw output: <font name='Consolas'>docs/evidence/api-tests.txt</font>.",
        ROSE_LIGHT, ROSE,
    ))


def media_section(story):
    story.append(PageBreak())
    story.append(Paragraph("MEDIA PIPELINE", S["Kicker"]))
    story.append(h1("6. Media processing and retry safety"))
    story.append(p(
        "The media path is deliberately small but realistic in its failure semantics. An upload becomes an "
        "asset, an asset queues idempotent jobs, a worker calls the FastAPI service with a hard timeout, and a "
        "successful job writes renditions. Failures back off, exhaust, and stop in a dead-letter state that "
        "requires an explicit operator retry."
    ))
    for f in image_flowable(ASSETS / "jobs.png", 17.0,
                            "Figure 4 - Upload and processing pipeline. The idempotency key is type + asset, so "
                            "repeated uploads or retries cannot duplicate renditions."):
        story.append(f)
    story.append(h2("6.1 Job state machine"))
    story.append(table(
        ["State", "Meaning", "Transition"],
        [
            ["queued", "Waiting for its next attempt", "Worker claim -> running"],
            ["running", "Claimed by a worker", "Success -> succeeded; error -> failed"],
            ["failed", "Attempt failed, retry scheduled", "attempts < 3 -> queued with 2^n seconds backoff"],
            ["dead", "Attempt cap exhausted", "Operator retry -> queued, or explicit reprocess"],
            ["succeeded", "Renditions written", "Terminal; idempotent replacement on retry"],
        ],
        widths=[2.4 * cm, 6.0 * cm, CONTENT_W - 8.4 * cm],
        header_color=AMBER,
    ))
    story.append(Spacer(1, 6))
    story.append(code_block(
        """export function createJob(db: Db, assetId: string, type: JobType) {
  const key = `${type}:${assetId}`;                       // deterministic idempotency key
  const existing = db.prepare('SELECT * FROM processing_jobs WHERE idempotency_key = ?').get(key);
  if (existing) return serializeJob(existing);            // repeated upload is a no-op
  db.prepare(`INSERT INTO processing_jobs
    (id, asset_id, type, status, attempts, max_attempts, idempotency_key, next_attempt_at, ...)
    VALUES (?, ?, ?, 'queued', 0, 3, ?, ?, ...)`).run(uuid(), assetId, type, key, nowIso());
}

// On failure: attempt < 3 -> queued with exponential backoff; otherwise -> dead.
const delaySeconds = Math.min(300, 2 ** job.attempts);
db.prepare(`UPDATE processing_jobs SET status = 'queued', next_attempt_at = ? WHERE id = ?`)...""", max_lines=21))
    story.append(h2("6.2 FastAPI media intelligence"))
    story.append(table(
        ["Endpoint", "Purpose", "Validation / behaviour"],
        [
            ["POST /media/inspect", "Container, duration, bitrate, warnings", "Allow-listed MIME, bounded size"],
            ["POST /transcode/plan", "Rendition ladder", "4K only for sources >= 8 MiB; images rejected"],
            ["POST /thumbnail", "Real 320x180 PNG title card", "Pillow; deterministic key"],
            ["POST /recommendations", "Ranked titles", "Genre affinity, completion weighting, cold start, watched exclusion"],
            ["POST /analytics/summary", "Starts, completions, rates, top titles", "Unknown event types rejected"],
        ],
        widths=[4.2 * cm, 5.4 * cm, CONTENT_W - 9.6 * cm],
        header_color=TEAL,
    ))
    story.append(Spacer(1, 6))
    story.append(p(
        "The Express API calls the service with a 1.5-second timeout. If FastAPI is slow or unavailable, the "
        "API uses a deterministic fallback plan (480p, 720p, 1080p) or a local genre/freshness ranking, and "
        "labels the result as a fallback. Degradation is visible, not silent. This is tested both in the "
        "Python suite and in <font name='Consolas'>catalog.test.ts</font> ('falls back locally when the media "
        "service is offline')."
    ))
    story.append(Spacer(1, 3))
    story.append(note(
        "<b>Simulation disclosure.</b> No bytes are transcoded and no HLS segments are produced because ffmpeg "
        "is unavailable in this environment. Inspection metadata is derived deterministically from size and "
        "type, and thumbnails are generated title cards rather than extracted frames. The orchestration, "
        "retries, idempotency and dead-letter path are real and tested."
    ))


def frontend_section(story):
    story.append(PageBreak())
    story.append(Paragraph("FRONTEND", S["Kicker"]))
    story.append(h1("7. Storefront and studio experience"))
    story.append(p(
        "The web app is a Next.js 15 App Router application with React 19, Tailwind and TanStack Query. It has "
        "a dark cinema-style storefront and a role-gated studio. The UI is a client of the API, never a trust "
        "boundary: route gates are convenience, and the API repeats every authorization check."
    ))
    story.append(h2("7.1 Routes"))
    story.append(table(
        ["Route", "Purpose", "Role gate"],
        [
            ["/", "Featured hero, continue watching, popular and personalized rails", "Public; personalization when signed in"],
            ["/browse", "Search, genre/format/sort filters, pagination, empty and error states", "Public"],
            ["/titles/[slug]", "Detail, episodes, renditions, playability, add to playlist, resume", "Public"],
            ["/watch/[slug]", "Sandbox player, session and token flow, manifest preview, progress sync", "Signed-in viewer"],
            ["/login, /register", "Auth forms with demo shortcuts and safe errors", "Public"],
            ["/playlists", "Create, delete, public toggle, item counts", "Signed-in viewer"],
            ["/account", "Membership, entitlement, sandbox checkout, cancel/resume", "Signed-in viewer"],
            ["/admin", "Analytics overview", "Editor / admin"],
            ["/admin/titles", "Create drafts, publish, archive", "Editor / admin"],
            ["/admin/jobs", "Job queue, drain, retry", "Media ops / admin"],
            ["/admin/audit", "Append-only audit trail", "Admin"],
        ],
        widths=[3.5 * cm, 10.0 * cm, CONTENT_W - 13.5 * cm],
        header_color=VIOLET,
    ))
    story.append(Spacer(1, 6))
    story.append(h2("7.2 Accessibility and UX"))
    for item in bullets([
        "Skip-to-content link, visible focus rings, labelled form controls, aria-current navigation.",
        "aria-busy loading regions, role=alert errors, live status regions, accessible progress labels.",
        "Keyboard-operable controls and responsive grids; horizontal rails with no-scrollbar overflow.",
        "Loading skeletons, empty states with actions, and retry buttons for recoverable failures.",
        "The sign-in screen lists all five demo roles and fills credentials in one click for review.",
    ]):
        story.append(item)
    story.append(h2("7.3 API client behaviour"))
    story.append(p(
        "The client attaches the bearer token, unwraps the { data } envelope, maps errors to a typed ApiError, "
        "and performs exactly one refresh-and-retry on 401. If the refresh fails, it clears the stored session. "
        "This is covered by four unit tests, including the refresh-retry path and session clearing."
    ))

    story.append(PageBreak())
    story.append(h2("7.4 Screenshot evidence"))
    story.append(p(
        "The following screens were captured from the running production build against the live API. The "
        "playback screen is the result of a real entitlement check and token issuance, not a mocked state."
    ))
    shots = [
        ("01-home.jpeg", "Anonymous home: hero, rails and sign-in entry point."),
        ("02-login.jpeg", "Sign-in with one-click demo account shortcuts."),
        ("04-home-viewer.jpeg", "Signed-in home with personalized and continue-watching rails."),
        ("05-browse.jpeg", "Browse with search, filters, sort and pagination."),
        ("06-title-detail.jpeg", "Title detail with episodes and playback availability."),
        ("07-player-authorized.jpeg", "Sandbox player after server-side authorization; manifest preview."),
        ("08-account.jpeg", "Membership, entitlement, plan checkout and cancellation."),
        ("09-playlists.jpeg", "Playlist management with item counts and visibility."),
        ("10-admin-overview.jpeg", "Studio analytics overview for an administrator."),
        ("11-admin-titles.jpeg", "Studio catalogue with create, publish and archive actions."),
        ("12-admin-jobs.jpeg", "Media processing queue after a successful upload."),
        ("13-admin-audit.jpeg", "Append-only audit trail with actor and request context."),
    ]
    for i in range(0, len(shots), 2):
        if i > 0 and (i // 2) % 3 == 0:
            story.append(PageBreak())
        pair = shots[i:i + 2]
        cells = []
        for name, caption in pair:
            cells.append([Image(str(SHOTS / name), width=8.1 * cm, height=8.1 * cm * 9 / 16)])
        while len(cells) < 2:
            cells.append([""])
        t = Table([[cells[0][0], cells[1][0]]], colWidths=[8.2 * cm, 8.2 * cm])
        t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 4)]))
        story.append(t)
        cap = " &nbsp;&nbsp; ".join(f"<b>{esc(c[0].split('-')[0])}</b> {esc(c[1])}" for c in pair)
        story.append(Paragraph(cap, S["Caption"]))


def api_section(story):
    story.append(PageBreak())
    story.append(Paragraph("API DESIGN", S["Kicker"]))
    story.append(h1("8. API design and documentation"))
    story.append(p(
        "All routes live under <font name='Consolas'>/api/v1</font>. The OpenAPI 3.0 document is generated in "
        "<font name='Consolas'>apps/api/src/openapi.ts</font> and served at "
        "<font name='Consolas'>/api/v1/openapi.json</font> and <font name='Consolas'>/api/v1/docs</font> "
        "(Swagger UI). A Postman collection with pre-request and test scripts is included."
    ))
    story.append(h2("8.1 Conventions"))
    story.append(table(
        ["Concern", "Convention"],
        [
            ["Success", "{ data: ..., meta?: { page, limit, total } }"],
            ["Error", "{ error: { code, message }, requestId }"],
            ["Auth", "Authorization: Bearer <accessToken>; refresh token for rotation"],
            ["Pagination", "?page=1&limit=12 (limit capped at 50)"],
            ["Timestamps", "UTC ISO-8601; money is integer cents"],
            ["Versioning", "Additive fields allowed in v1; breaking changes require /v2"],
            ["Docs", "Swagger UI, OpenAPI JSON, Postman collection, docs/api.md"],
        ],
        widths=[3.6 * cm, CONTENT_W - 3.6 * cm],
        header_color=TEAL,
    ))
    story.append(Spacer(1, 6))
    story.append(h2("8.2 Error codes"))
    story.append(table(
        ["Code", "HTTP", "Meaning"],
        [
            ["VALIDATION_ERROR", "400", "Body or query failed schema validation"],
            ["UNAUTHORIZED", "401", "Missing/expired token or bad credentials"],
            ["TOKEN_REUSED", "401", "Refresh replay; the whole family is revoked"],
            ["FORBIDDEN", "403", "Role not permitted"],
            ["ENTITLEMENT_REQUIRED", "403", "Subscription required for this title"],
            ["DEVICE_LIMIT_REACHED", "403", "Concurrent stream limit reached"],
            ["SESSION_EXPIRED", "403", "Session ended, expired or revoked"],
            ["NOT_FOUND", "404", "Unknown resource or ownership mismatch"],
            ["CONFLICT / DUPLICATE", "409", "Unique constraint or duplicate event"],
            ["UPLOAD_REJECTED", "400", "Size, MIME, magic-byte or checksum mismatch"],
            ["RATE_LIMITED", "429", "Too many requests"],
            ["DEPENDENCY_UNAVAILABLE", "503", "Required downstream unavailable"],
        ],
        widths=[4.0 * cm, 1.5 * cm, CONTENT_W - 5.5 * cm],
        header_color=ROSE,
    ))

    story.append(PageBreak())
    story.append(h2("8.3 Endpoint inventory"))
    endpoints = [
        ("Auth", "POST /auth/register", "public", "Create viewer; returns user + tokens"),
        ("Auth", "POST /auth/login", "public", "Exchange credentials for tokens"),
        ("Auth", "POST /auth/refresh", "refresh", "Rotate; reuse revokes the family"),
        ("Auth", "POST /auth/logout", "refresh", "Revoke the token family"),
        ("Auth", "GET /auth/me", "bearer", "Profile, permissions, entitlement"),
        ("Catalog", "GET /catalog/titles", "public", "Published list; q, genre, kind, sort, page, limit"),
        ("Catalog", "GET /catalog/titles/{slug}", "public", "Detail, episodes, renditions, playability"),
        ("Catalog", "GET /catalog/home", "public", "Featured and rails; continue watching when signed in"),
        ("Catalog", "GET /catalog/genres", "public", "Genres with published counts"),
        ("Catalog", "GET /catalog/recommendations", "bearer", "Python ranking with local fallback"),
        ("Playback", "POST /playback/sessions", "bearer", "Entitlement and device check; open session"),
        ("Playback", "POST /playback/sessions/{id}/heartbeat", "bearer", "Keep session alive"),
        ("Playback", "POST /playback/sessions/{id}/token", "bearer", "Mint 120 s signed token"),
        ("Playback", "POST /playback/sessions/{id}/end", "bearer", "End and revoke tokens"),
        ("Playback", "GET /playback/stream", "token", "Edge revalidation and sandbox manifest"),
        ("Playback", "POST /playback/progress", "bearer", "Idempotent progress upsert"),
        ("Playback", "GET /playback/history", "bearer", "Watch history"),
        ("Playlists", "GET/POST /playlists", "bearer", "List and create; ownership scoped"),
        ("Playlists", "PATCH/DELETE /playlists/{id}", "bearer", "Update or delete own playlist"),
        ("Playlists", "POST/DELETE /playlists/{id}/items", "bearer", "Add, deduplicate, remove items"),
        ("Billing", "GET /plans", "public", "Available plans"),
        ("Billing", "GET /subscriptions/me", "bearer", "Subscription and computed entitlement"),
        ("Billing", "POST /subscriptions/checkout", "bearer", "Create sandbox checkout"),
        ("Billing", "POST /subscriptions/checkout/complete", "bearer", "Sandbox-only helper"),
        ("Billing", "POST /subscriptions/me/cancel", "bearer", "Schedule or immediate cancellation"),
        ("Billing", "POST /subscriptions/me/resume", "bearer", "Undo scheduled cancellation"),
        ("Billing", "POST /webhooks/payments", "HMAC", "Idempotent provider webhook"),
        ("Billing", "GET /support/subscriptions/{userId}", "support/admin", "Read-only entitlement lookup"),
        ("Media", "POST /media/uploads", "media_ops/admin", "Create asset and signed upload URL"),
        ("Media", "PUT /media/uploads/{id}/content", "signature", "Raw bytes; validates size, MIME, checksum, magic bytes"),
        ("Media", "GET /media/assets/{id}", "ops/editor/admin", "Asset status and renditions"),
        ("Jobs", "GET /admin/jobs", "media_ops/admin", "Job list with status filter"),
        ("Jobs", "POST /admin/jobs/{id}/retry", "media_ops/admin", "Controlled retry"),
        ("Jobs", "POST /admin/jobs/run", "media_ops/admin", "Drain due jobs (demo)"),
        ("Studio", "GET/POST /admin/titles", "editor/admin", "List all or create draft"),
        ("Studio", "PATCH /admin/titles/{id}", "editor/admin", "Update metadata"),
        ("Studio", "POST /admin/titles/{id}/publish", "editor/admin", "Publish; requires a ready rendition"),
        ("Studio", "POST /admin/titles/{id}/archive", "editor/admin", "Archive"),
        ("Studio", "POST /admin/titles/{id}/episodes", "editor/admin", "Add episode to a series"),
        ("Studio", "GET /admin/analytics/overview", "editor/admin", "KPIs, top titles, plan mix"),
        ("Studio", "GET /admin/audit", "admin", "Append-only audit trail"),
        ("Ops", "GET /health, /ready, /metrics", "public", "Liveness, readiness, in-process metrics"),
    ]
    story.append(table(
        ["Area", "Method and path", "Access", "Purpose"],
        [[a, b, c, d] for a, b, c, d in endpoints],
        widths=[1.7 * cm, 5.9 * cm, 2.9 * cm, CONTENT_W - 10.5 * cm],
        font_size=7.0,
        header_color=NAVY,
    ))
    story.append(Spacer(1, 7))
    story.append(h2("8.4 Worked playback request"))
    story.append(code_block(
        """BASE=http://localhost:4000/api/v1
# login
TOKENS=$(curl -s -X POST "$BASE/auth/login" -H 'content-type: application/json' \\
  -d '{"email":"viewer@streamsphere.dev","password":"StreamSphere@2026"}')
ACCESS=$(echo "$TOKENS" | python -c "import sys,json;print(json.load(sys.stdin)['data']['tokens']['accessToken'])")

# open a session for the seeded premium title
SESSION=$(curl -s -X POST "$BASE/playback/sessions" -H "authorization: Bearer $ACCESS" \\
  -H 'content-type: application/json' -d '{"titleId":"title_001","deviceName":"CLI","fingerprint":"cli-1"}')
SID=$(echo "$SESSION" | python -c "import sys,json;print(json.load(sys.stdin)['data']['session']['id'])")

# mint a 120-second token and fetch the manifest
TOKEN=$(curl -s -X POST "$BASE/playback/sessions/$SID/token" -H "authorization: Bearer $ACCESS" \\
  | python -c "import sys,json;print(json.load(sys.stdin)['data']['token'])")
curl -s "$BASE/playback/stream?token=$TOKEN" | head

# capstone demo: cancel immediately, then replay the same URL -> 403 SESSION_EXPIRED
curl -s -X POST "$BASE/subscriptions/me/cancel" -H "authorization: Bearer $ACCESS" \\
  -H 'content-type: application/json' -d '{"immediate":true}'
curl -s "$BASE/playback/stream?token=$TOKEN" """, max_lines=30))


def assessments_section(story):
    story.append(PageBreak())
    story.append(Paragraph("ASSESSMENT EVIDENCE", S["Kicker"]))
    story.append(h1("9. Assessment-by-assessment evidence"))
    story.append(p(
        "Each assessment is presented with its requirement, the implementation, the proof, and a status. "
        "Status vocabulary: <b>Complete</b> means implemented and tested here; <b>Simulated</b> means implemented "
        "with a sandbox adapter and labelled; <b>Documented</b> means the artifact is provided but cannot be "
        "executed in this environment."
    ))

    story.append(h2("9.1 Assessment detail"))
    items = [
        ("01", "Streaming frontend",
         "Build a responsive storefront and playback experience with browse, search, detail, player, playlists and account management.",
         "apps/web/src/app contains the home, browse, detail, watch, login, register, playlists and account routes, plus a role-gated studio. Tailwind provides the dark cinematic UI. TanStack Query owns server state; the player uses real session/token/progress calls.",
         "15 web tests, production build of 13 routes, and screenshots 01-09.",
         "Complete"),
        ("02", "Streaming backend APIs",
         "REST APIs for the catalogue, media, playback, subscriptions, playlists, progress and analytics with validation and consistent errors.",
         "apps/api/src/routes and services implement 40+ endpoints under /api/v1. Zod validates input; services own business rules; the response envelope is { data, meta } and errors are { error, requestId }.",
         "45 Supertest tests, OpenAPI 3.0, Postman collection, docs/api.md.",
         "Complete"),
        ("03", "Media database",
         "Model content, assets, renditions, jobs, billing, sessions and engagement with constraints and indexes.",
         "database/migrations/001_init.sql is the canonical PostgreSQL DDL; apps/api/src/db/schema.ts mirrors it for the runnable SQLite adapter. Partial unique indexes, checks, foreign keys and access-path indexes are defined.",
         "docs/er-diagram.md, schema source, and the backup drill which verifies foreign keys and all row counts.",
         "Complete (PostgreSQL not executed here)"),
        ("04", "Streaming security",
         "Enforce server-side authorization, secure tokens, RBAC, upload safety and webhook authenticity.",
         "Playback revalidation on every stream request, 120 s session-bound tokens stored as hashes, refresh rotation with family revocation, RBAC plus resource ownership, Zod validation, Helmet/CORS, HMAC webhooks and magic-byte upload checks.",
         "security.test.ts (7), playback.test.ts (7), subscriptions.test.ts (6), docs/security.md.",
         "Complete"),
        ("05", "Python media processing",
         "Validate media, inspect it, plan renditions, generate thumbnails and expose typed contracts.",
         "services/media-intelligence exposes /media/inspect, /transcode/plan and /thumbnail. Pydantic v2 forbids extra fields; Pillow generates a real PNG; the ladder scales with source size and rejects images.",
         "13 pytest tests, a performance benchmark, and docs/evidence/python-tests.txt.",
         "Complete (transcoding simulated)"),
        ("06", "FastAPI recommendations",
         "Recommend titles using viewing history and rank them, including cold start and degradation.",
         "/recommendations scores genre affinity and completion, weights freshness, excludes watched titles, and falls back to popularity for cold start. /analytics/summary computes rates and top titles. The API falls back locally if the service is offline.",
         "pytest ranking, cold-start, all-watched and analytics tests; catalog.test.ts offline fallback test.",
         "Complete"),
        ("07", "Playback session engine",
         "Manage concurrent streams, heartbeats, session expiry, token issuance and progress.",
         "Sessions are per device/title, limited by the plan's max_streams, reused on the same device/title, expired after 4 hours or a 120 s stale heartbeat. Ending a session revokes tokens. Progress is an idempotent upsert keyed by user/title/episode.",
         "playback.test.ts (7), subscriptions immediate-cancel test, and the signed manifest screenshot.",
         "Complete"),
        ("08", "Media integrations",
         "Integrate storage, CDN, payments, media processing and notifications with safe adapters.",
         "Signed upload init/finalize with local or S3-compatible storage, CDN URL builder, sandbox payment provider with HMAC webhook, media-service client with timeout and deterministic fallback, outbox table and audit log. Email is modelled but not wired to a provider.",
         "media.test.ts (6), subscriptions.test.ts (6), data-flow.md.",
         "Mostly complete; email partial"),
        ("09", "Docker media infrastructure",
         "Containerize the services and provide a realistic local stack with PostgreSQL, Redis, object storage and TLS.",
         "Multi-stage non-root Dockerfiles for API, web and FastAPI; docker-compose.yml with PostgreSQL 16, Redis 7, MinIO, nginx TLS, healthchecks, volumes and dependencies; deploy/nginx/nginx.conf with HSTS and rate limits.",
         "Dockerfiles and Compose committed; builds are exercised by CI configuration but not on this machine because Docker is unavailable.",
         "Documented / not run"),
        ("10", "Git media workflow",
         "Version schema and processing changes, protect branches, review media security and keep release notes.",
         "Forward-only numbered migrations plus schema_versions, a PR template, review checklist with media-security items, CODEOWNERS-style ownership, branch/commit conventions, release procedure and CHANGELOG.",
         "docs/git-workflow.md, .github/pull_request_template.md, CHANGELOG.md, docs/codeowners.md.",
         "Complete"),
        ("11", "Streaming CI/CD",
         "Automate typecheck, tests, coverage, build and container image checks.",
         "GitHub Actions runs API typecheck + tests + coverage, web typecheck + tests + production build, pytest + benchmark, then container builds. Artifacts are uploaded and the workflow uses least-privilege permissions and concurrency.",
         ".github/workflows/ci.yml; the same commands were executed locally and captured.",
         "Complete (not run on GitHub here)"),
        ("12", "Streaming testing",
         "Cover success, invalid input, authorization/boundary and failure paths at multiple layers.",
         "45 API integration tests, 15 web unit/component tests, 13 Python tests, two typechecks and a production build. Failure cases include refresh replay, expired-subscriber link replay, device limits, tampered tokens, spoofed uploads, duplicate/dead jobs, webhook tampering, malformed JSON and cross-user access.",
         "docs/evidence/api-tests.txt, web-tests.txt, python-tests.txt, typechecks, web-build.txt.",
         "Complete"),
        ("13", "Streaming API documentation",
         "Publish interactive and portable API documentation with examples.",
         "OpenAPI 3.0 in src/openapi.ts served at /api/v1/docs and /openapi.json, plus a Postman collection with auth, playback, upload and billing requests and test scripts.",
         "Swagger UI, Postman collection, docs/api.md, endpoint inventory in this report.",
         "Complete"),
        ("14", "Streaming deployment",
         "Provide deployable infrastructure, secrets policy, monitoring, backups and recovery.",
         "Compose stack with TLS nginx, required secrets, health/readiness/metrics, graceful shutdown, worker limits, and a backup/restore procedure with committed scripts and an executed, verified drill.",
         "docs/operations.md, deploy/nginx/nginx.conf, backup-restore.txt/.json, database/scripts.",
         "Complete as reference; no live cloud URL"),
        ("15", "Streaming incident simulation",
         "Provide an incident runbook and demonstrate diagnosis and recovery for realistic failures.",
         "Runbook covers failed transcoding, playback interruption, entitlement mismatch, high CDN/API latency and storage outage, each with checks, mitigation, a worked RCA and a regression test. The job dead-letter retry and local recommendation fallback are real recovery paths.",
         "docs/operations.md section 6; media, playback and catalog regression tests.",
         "Complete"),
    ]
    for number, title, requirement, implementation, proof, status in items:
        story.append(h3(f"{number}. {title}"))
        story.append(Paragraph(f"<b>Requirement.</b> {esc(requirement)}", S["Body"]))
        story.append(Paragraph(f"<b>Implementation.</b> {esc(implementation)}", S["Body"]))
        story.append(Paragraph(f"<b>Proof and evidence.</b> {esc(proof)}", S["Body"]))
        status_color = TEAL if status.startswith("Complete") or status.startswith("Mostly") else AMBER
        story.append(Paragraph(f"<b>Status.</b> <font color='#{status_color.hexval()[-6:]}'>{esc(status)}</font>", S["Body"]))
        story.append(Spacer(1, 2))

    story.append(PageBreak())
    story.append(h2("9.2 Capstone challenge matrix"))
    story.append(p(
        "The brief's domain-specific capstone has three clauses. Each is enforced in code and proven by a "
        "test, not by a UI state."
    ))
    story.append(table(
        ["Requirement", "Where enforced", "Where proven"],
        [
            ["Server-side playback authorization", "playbackService.issueToken and authorizeStream", "playback.test.ts success, deny and tampered-token cases"],
            ["No replay after expiry", "Every stream request re-checks token hash, expiry/revocation, session status, subscription status and title tier", "'blocks an expired subscriber from replaying an old signed playback URL'"],
            ["Immediate revocation on cancellation", "cancelSubscription(immediate) revokes sessions and tokens", "'revokes live playback immediately on an immediate cancellation'"],
            ["Natural lapse is handled", "expireLapsedSubscriptions revokes sessions and tokens; sweeper runs every 15 s", "Subscriptions suite plus server boot and tick"],
            ["Retry-safe media jobs", "Unique idempotency key, exponential backoff, attempt cap, dead state, explicit retry", "'handles duplicate processing jobs...' and 'moves a failing job to the dead-letter state...'"],
            ["Retry-safe payments", "payment_events.provider_event_id UNIQUE", "'creates a sandbox checkout... through an idempotent webhook'"],
        ],
        widths=[4.6 * cm, 7.2 * cm, CONTENT_W - 11.8 * cm],
        header_color=ROSE,
    ))
    story.append(Spacer(1, 8))
    story.append(note(
        "<b>Demonstration script.</b> Sign in as the viewer, open Orbital Drift, authorize playback and copy "
        "the manifest URL. Then cancel the subscription immediately from Account and reload the captured URL. "
        "The API returns 403 SESSION_EXPIRED even though the token has not reached its 120-second TTL. This is "
        "the capstone behaviour in one minute."
    ))


def testing_section(story):
    story.append(PageBreak())
    story.append(Paragraph("VERIFICATION", S["Kicker"]))
    story.append(h1("10. Testing strategy and results"))
    story.append(p(
        "Testing is organised in five layers. Every feature has at least one success path, one invalid-input "
        "path, one authorization or boundary path, and one failure path. The total at submission is 73 "
        "automated tests."
    ))
    for f in image_flowable(ASSETS / "test-counts.png", 15.5,
                            "Figure 5 - Test distribution. The API layer carries most tests because business rules, "
                            "authorization and concurrency live there."):
        story.append(f)
    story.append(table(
        ["Layer", "Tool", "Count", "Focus"],
        [
            ["API integration", "Vitest + Supertest", "45", "HTTP contracts, auth, entitlements, concurrency, failure recovery"],
            ["Web unit/component", "Vitest + React Testing Library", "15", "Rendering, accessibility, API client refresh/error handling, formatting"],
            ["Python service", "pytest + FastAPI TestClient", "13", "Validation, planning, thumbnails, ranking, analytics, performance budgets"],
            ["Static checks", "TypeScript tsc --noEmit", "2 workspaces", "Type safety"],
            ["Production build", "Next.js", "1", "13 routes compile and prerender"],
        ],
        widths=[3.4 * cm, 4.2 * cm, 2.0 * cm, CONTENT_W - 9.6 * cm],
        header_color=VIOLET,
    ))
    story.append(Spacer(1, 6))
    story.append(h2("10.1 API suites"))
    story.append(table(
        ["Suite", "Tests", "Notable coverage"],
        [
            ["auth.test.ts", "6", "Strong/weak password, duplicate and wrong credentials without leakage, refresh rotation and family revocation, logout, profile, safe errors"],
            ["catalog.test.ts", "9", "Published-only listing, pagination clamp, search, filters, detail, 404, home rails, offline recommendation fallback, auth required"],
            ["playback.test.ts", "7", "Authorized manifest, entitlement denial, expired-subscriber replay denial, device limit, session reuse, tampered and ended tokens, cross-user isolation, progress idempotency"],
            ["media.test.ts", "6", "Role and format rejection, signed upload validation, spoofed/oversized bytes, duplicate job idempotency, dead-letter retry, queue authorization"],
            ["subscriptions.test.ts", "6", "Plans, checkout and idempotent webhook, bad signature, cancel-at-period-end, immediate cancellation revocation, support lookup"],
            ["playlists.test.ts", "4", "CRUD validation, add/deduplicate/remove and compaction, ownership isolation, authentication"],
            ["security.test.ts", "7", "Editor-only title creation, metadata validation, publish requires rendition, audit entry, episodes only for series, analytics shape, health/openapi, safe errors"],
        ],
        widths=[3.3 * cm, 1.4 * cm, CONTENT_W - 4.7 * cm],
        header_color=TEAL,
    ))
    story.append(Spacer(1, 7))
    story.append(h2("10.2 Web and Python suites"))
    story.append(table(
        ["Suite", "Tests", "Coverage"],
        [
            ["format.test.ts", "5", "Duration, clock, money, percent, initials and date edge cases"],
            ["api.test.ts", "4", "Bearer attachment, single refresh-and-retry, typed ApiError with request id, session clear on failed refresh"],
            ["components.test.tsx", "6", "Poster link and badges, accessible progress, error retry, empty state action, loading aria-busy, auth-required links"],
            ["Python service", "13", "Health, inspect, MIME/size rejection, ladder scaling, image rejection, real PNG dimensions, cold start, affinity ranking, validation, all-watched fallback, analytics rates, unknown events, performance budgets"],
        ],
        widths=[3.6 * cm, 1.4 * cm, CONTENT_W - 5.0 * cm],
        header_color=TEAL,
    ))
    story.append(Spacer(1, 7))
    story.append(h2("10.3 Performance benchmark"))
    for f in image_flowable(ASSETS / "latency.png", 15.0,
                            "Figure 6 - FastAPI benchmark: 500 titles, 40 history items, 200 iterations."):
        story.append(f)
    story.append(p(
        "The recommendation path stays in single-digit milliseconds at p95 for a 500-title catalogue with 40 "
        "history items. The 5,000-event analytics summary completes in 7.469 ms. These are local workstation "
        "numbers, not a capacity claim; they demonstrate that the pure-Python scoring path is not a latency "
        "risk compared with network and database calls."
    ))

    story.append(PageBreak())
    story.append(h2("10.4 Raw evidence excerpts"))
    story.append(p("Each block below is copied from the captured output file; ANSI colour codes were stripped for print."))
    story.append(h3("API integration tests"))
    story.append(code_block(evidence_excerpt("api-tests.txt", 12), max_lines=14))
    story.append(h3("Web tests and production build"))
    story.append(code_block(evidence_excerpt("web-tests.txt", 8), max_lines=10))
    story.append(code_block(evidence_excerpt("web-build.txt", 16), max_lines=17))
    story.append(h3("Python tests and benchmark"))
    story.append(code_block(evidence_excerpt("python-tests.txt", 4), max_lines=6))
    story.append(code_block(evidence_excerpt("python-benchmark.txt", 9), max_lines=10))
    story.append(h3("Backup and restore drill"))
    story.append(code_block(evidence_excerpt("backup-restore.txt", 18), max_lines=19))
    story.append(h2("10.5 Playwright end-to-end specifications"))
    story.append(p(
        "Two browser journeys are committed in <font name='Consolas'>e2e/streamsphere.spec.ts</font>: a viewer "
        "signs in, opens a premium title, authorizes playback and sees the signed manifest and progress; an "
        "editor creates a draft and sees it in the studio catalogue. A third negative journey confirms a viewer "
        "cannot use the studio. The configuration starts both servers and targets Chromium."
    ))
    story.append(code_block(
        """test('signs in, opens a premium title and receives an authorized manifest', async ({ page }) => {
  await signIn(page, 'viewer@streamsphere.dev');
  await page.goto('/browse');
  await page.getByRole('link', { name: /Orbital Drift/ }).first().click();
  await page.getByRole('link', { name: /Play|Resume/ }).first().click();
  await page.getByRole('button', { name: /Authorize & play/ }).click();
  await expect(page.getByText(/Authorized as/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Manifest preview' })).toBeVisible();
});""", max_lines=12))
    story.append(note(
        "<b>Not claimed as executed.</b> Chromium binaries are not installed in this environment, so the "
        "Playwright specs are provided and reviewed but their execution is not presented as evidence. The "
        "same journeys were exercised manually and captured in the screenshot set."
    ))
    story.append(h2("10.6 Why no coverage percentage is claimed"))
    story.append(p(
        "Coverage tooling is configured (<font name='Consolas'>npm --prefix apps/api run coverage</font>) and CI "
        "uploads the artifact, but a single percentage would not express what matters here: the brief requires "
        "specific failure paths. Behavioural coverage of those paths is documented suite by suite. A production "
        "team should set a threshold after the codebase stabilizes; 80% line coverage is a reasonable starting "
        "policy, not a substitute for the scenario matrix."
    ))


def cicd_section(story):
    story.append(PageBreak())
    story.append(Paragraph("DELIVERY PROCESS", S["Kicker"]))
    story.append(h1("11. CI/CD and Git workflow"))
    story.append(p(
        "The CI workflow mirrors the local verification sequence. It is designed so a pull request cannot merge "
        "with a broken typecheck, failing tests, a failed production build or unbuildable container definitions."
    ))
    story.append(table(
        ["Job", "Steps", "Gating"],
        [
            ["API", "npm ci, typecheck, Vitest with coverage, upload artifact", "Any failure blocks merge"],
            ["Web", "npm ci, typecheck, Vitest, next build, upload artifact", "Any failure blocks merge"],
            ["Python", "pip install, pytest, benchmark", "Any failure blocks merge"],
            ["Containers", "Build API, web and media images", "Build failure blocks merge"],
        ],
        widths=[2.5 * cm, 9.0 * cm, CONTENT_W - 11.5 * cm],
        header_color=VIOLET,
    ))
    story.append(Spacer(1, 6))
    story.append(p(
        "The Git workflow protects main, uses short-lived feature branches and conventional commits, and "
        "requires review for database, billing, playback, auth, CI and deployment changes. Schema changes are "
        "forward-only and ship with the code that needs them. Processing changes (ladder, idempotency key shape, "
        "backoff policy) are treated as versioned contracts so old queued jobs remain processable."
    ))
    story.append(h2("11.1 Review checklist (media security focus)"))
    for item in [
        "Entitlement and authorization enforced server-side, not in the UI.",
        "New SQL uses bound parameters; no string interpolation of input.",
        "Partial unique indexes and idempotency keys preserved for jobs and billing.",
        "Upload checks declared size, actual size, MIME, magic bytes and checksum; quarantine path intact.",
        "Playback token TTL, hash-at-rest and revocation semantics unchanged.",
        "Webhook signature verified over the raw body and event id deduplicated.",
        "Errors safe; logs redacted; no secrets, PII or copyrighted media added.",
        "Tests updated for success, invalid input, authorization and failure paths.",
        "Docs and CHANGELOG updated; migration and rollback note present.",
    ]:
        story.append(Paragraph("&#9744;&nbsp;&nbsp;" + item, S["Bullet"]))
    story.append(Spacer(1, 6))
    story.append(note(
        "<b>Local execution.</b> GitHub Actions has not run on github.com in this environment. The workflow is "
        "complete and uses the same commands that were executed locally; all outputs are captured in "
        "docs/evidence. Container builds are defined but not executed because Docker is unavailable."
    ))


def operations_section(story):
    story.append(PageBreak())
    story.append(Paragraph("OPERATIONS", S["Kicker"]))
    story.append(h1("12. Deployment, monitoring and recovery"))
    story.append(p(
        "The Compose stack is the reference deployment: nginx terminates TLS and rate-limits, the web app and "
        "API run as non-root containers, PostgreSQL/Redis/MinIO have healthchecks and named volumes, and the "
        "FastAPI service is stateless. Secrets are injected from the environment and are never baked into images."
    ))
    story.append(h2("12.1 Stack and entry points"))
    story.append(table(
        ["Service", "Port", "Responsibility", "Health"],
        [
            ["nginx", "443 / 80", "TLS 1.2/1.3, redirect, HSTS, rate limit, proxy", "upstream checks"],
            ["web", "3000", "Next.js storefront and studio", "HTTP 200"],
            ["api", "4000", "Business API, sweeper, job tick", "/health and /ready"],
            ["media-intelligence", "8001", "Stateless media compute", "/health"],
            ["postgres", "5432", "System of record", "pg_isready"],
            ["redis", "6379", "Cache and queue backend", "redis-cli ping"],
            ["minio", "9000/9001", "Object storage and console", "live endpoint"],
        ],
        widths=[3.4 * cm, 2.0 * cm, 7.6 * cm, CONTENT_W - 13.0 * cm],
        header_color=TEAL,
    ))
    story.append(Spacer(1, 6))
    story.append(h2("12.2 Monitoring and alerting"))
    story.append(table(
        ["Signal", "Endpoint or mechanism", "Suggested alert"],
        [
            ["Liveness", "GET /api/v1/health", "2 consecutive failures -> page"],
            ["Readiness", "GET /api/v1/ready (DB + media status)", "3 failures -> remove from load balancer"],
            ["Metrics", "GET /api/v1/metrics (totals, latency, errors)", "p95 > 500 ms for 5 minutes"],
            ["Logs", "JSON lines with requestId, status, durationMs", "Error rate > 2%"],
            ["Jobs", "GET /api/v1/admin/jobs?status=dead", "Any dead job -> ticket"],
            ["Backup", "Nightly dump + restore drill", "Drill failure -> page"],
            ["Sweeper", "Server interval logs every 15 s", "Missed sweep > 2 minutes"],
        ],
        widths=[2.6 * cm, 8.0 * cm, CONTENT_W - 10.6 * cm],
        header_color=AMBER,
    ))
    story.append(Spacer(1, 6))
    story.append(p(
        "Production should replace the in-process metrics registry with Prometheus scraping, forward JSON logs "
        "to the platform aggregator, and add OpenTelemetry tracing at the API -> Python boundary first, because "
        "it is the most likely latency contributor. The readiness/liveness split prevents restart storms when a "
        "dependency is down."
    ))

    story.append(PageBreak())
    story.append(h2("12.3 Backup and restore"))
    story.append(p(
        "PostgreSQL production procedure: run <font name='Consolas'>database/scripts/pg-backup.sh</font> nightly "
        "to produce a compressed custom-format dump, a SHA-256 manifest and a row-count snapshot. Restore with "
        "<font name='Consolas'>pg-restore.sh</font>, which verifies the checksum, recreates a clean database, "
        "restores, and compares schema, row counts and foreign keys. Retention: 7 nightly, 4 weekly, 12 monthly; "
        "store off-host and encrypted. Suggested RPO 24 hours (1 hour with WAL archiving), RTO under 30 minutes "
        "for this data size."
    ))
    story.append(h2("12.4 Executed drill evidence"))
    story.append(p(
        "Because PostgreSQL is unavailable here, the executed drill uses the SQLite adapter and performs the "
        "equivalent consistency checks: VACUUM INTO snapshot, PRAGMA integrity_check, restore into a clean file, "
        "row-count comparison, canonical checksum comparison, foreign-key check and functional spot checks."
    ))
    story.append(table(
        ["Check", "Result"],
        [
            ["Backup integrity_check", "ok"],
            ["Restore integrity_check", "ok"],
            ["Foreign keys after restore", "clean"],
            ["Canonical checksum", "source = restored (76c09ad6...)"],
            ["Row counts", "users 5, titles 10, episodes 24, assets 1, plans 4, subscriptions 1, progress 1, playlists 1, audit 18, analytics 18 - all equal"],
            ["Overall", "PASS (13 December 2026)"],
        ],
        widths=[6.0 * cm, CONTENT_W - 6.0 * cm],
        header_color=TEAL,
    ))
    story.append(Spacer(1, 6))
    story.append(code_block(evidence_excerpt("backup-restore.txt", 20), max_lines=20))
    story.append(note(
        "<b>Honest scope.</b> This drill proves the backup/restore logic and data-integrity checks against the "
        "runtime adapter. A PostgreSQL restore drill remains to be run in a PostgreSQL-enabled environment; the "
        "scripts are provided for exactly that."
    ))

    story.append(PageBreak())
    story.append(h2("12.5 Incident runbook and worked RCAs"))
    scenarios = [
        ("Failed transcoding",
         "Asset stuck in processing; job failed repeatedly; title cannot be published.",
         "Inspect failed jobs and last_error, media-service health, and the upload checksum. Fix the source or MIME, retry the job (idempotency prevents duplicate renditions), or process synchronously.",
         "A 0-byte fixture was accepted because the client-declared size was trusted. The job failed validation and moved to dead after three attempts. Fix: server verifies actual bytes and magic bytes at finalize; regression test covers spoofed uploads."),
        ("Playback interruption",
         "Viewers report 'Playback session expired' mid-stream.",
         "Check heartbeat age (>120 s stale), expires_at, sweeper logs and clock skew. Resume creates a new session when the device/title pair has no active one.",
         "A background tab was throttled and stopped heartbeats; sessions expired after four hours. Fix: heartbeat on visibility change and before resume; stale sessions are expired rather than silently extended."),
        ("Entitlement mismatch",
         "An active subscriber is denied, or an expired subscriber can play.",
         "Check support lookup, payment event log, current_period_end against server time, provider ref and sweeper last run. Replay the idempotent webhook to reconcile; never hand-edit without an audit entry.",
         "A sandbox webhook delivered periodEnd in the past. Root cause: trusting a provider timestamp without bounds. Fix: clamp and log the applied period; regression tests cover lapsed vs active periods."),
        ("High CDN/API latency",
         "p95 manifest latency above one second; client rebuffering.",
         "Check metrics p95, per-route timing, slow queries, media-service timeout rate, cache hit ratio and origin latency. Increase edge TTL within token lifetime, add a read replica, shed load at nginx.",
         "Recommendation calls blocked home rendering when FastAPI was slow. Fix: 1.5-2 s timeout, deterministic local fallback, and a visible strategy label; home renders when Python is down."),
        ("Media storage outage",
         "Uploads fail; playback may continue from edge cache.",
         "Check MinIO/S3 health, credentials, bucket policy and disk. Fail uploads closed with 503, keep serving from edge cache, retry later with the same idempotency key; never mark an asset ready before checksum verification.",
         "Expired access keys caused upload 403s. Fix: short-lived credentials via instance role, storage healthcheck, and a runbook step to verify credentials before declaring an outage."),
    ]
    for title, symptom, checks, rca in scenarios:
        story.append(h3(title))
        story.append(Paragraph(f"<b>Symptom.</b> {esc(symptom)}", S["Body"]))
        story.append(Paragraph(f"<b>Checks and mitigation.</b> {esc(checks)}", S["Body"]))
        story.append(Paragraph(f"<b>Worked RCA.</b> {esc(rca)}", S["Body"]))
    story.append(note(
        "Each RCA ends in a regression test or an operational guard. The runbook is deliberately written for "
        "the person on call, not for the author: first mitigate, then diagnose, then record timeline, blast "
        "radius, detection gap and follow-ups."
    ))


def limitations_section(story):
    story.append(PageBreak())
    story.append(Paragraph("HONEST SCOPE", S["Kicker"]))
    story.append(h1("13. Known limitations and production follow-ups"))
    story.append(p(
        "The brief requires partial or mocked implementations to be identified. The list below is explicit; none "
        "of these are presented as complete in the assessment matrix."
    ))
    limit_rows = [
        ("Database", "SQLite runtime adapter; PostgreSQL DDL is canonical but not executed by the local suite.", "Implement a pg adapter behind the existing Db boundary; run migrations in CI against a PostgreSQL service container; port partial-index and jsonb behaviour.", "High"),
        ("Database", "Single-node writer; SQLite serialises writes with BEGIN IMMEDIATE.", "Move to PostgreSQL with row-locking tests; add read replicas for catalogue reads.", "Medium"),
        ("Media", "Transcoding is simulated; no bytes or HLS segments are produced because ffmpeg is unavailable.", "Add an ffmpeg worker, probe real media, generate segments and validate playable output.", "High"),
        ("Media", "Thumbnails are stylised title cards, not extracted frames.", "Extract keyframes with ffmpeg and store multiple sizes.", "Low"),
        ("Media", "The stream manifest is a sandbox HLS-like document.", "Integrate a real packager and DRM (Widevine/FairPlay/PlayReady) with key management.", "High"),
        ("Storage", "Local directory is the default; presigned S3 uploads are configured but not exercised.", "Run MinIO/S3 integration tests and credential rotation drills.", "Medium"),
        ("Queue", "Jobs run inside the API process on a timer; BullMQ/Redis wiring is documented, not executed.", "Move to a real worker deployment with visibility timeouts, distributed locks and per-tenant concurrency.", "High"),
        ("Cache", "No Redis cache in the demo; TanStack Query caches on the client only.", "Cache home rails and recommendations with explicit invalidation.", "Medium"),
        ("Payments", "Sandbox checkout and HMAC webhook only; no Stripe/Adyen SDK, invoices, refunds or dunning.", "Integrate a provider in test mode, add reconciliation and refund flows.", "High"),
        ("Notifications", "Email is part of the assessment brief but no provider is wired; the outbox table exists.", "Add a signed outbox consumer and a transactional email provider.", "Medium"),
        ("CDN", "No real CDN; signed URL and edge revalidation semantics are demonstrated against the API.", "Integrate a CDN with signed cookies/URLs and origin shielding.", "Medium"),
        ("Frontend", "The player is a simulated sandbox player, not an HLS.js video element.", "Add a real player, buffering metrics and error recovery.", "Medium"),
        ("Frontend", "Catalogue pages are client components; personalized data is not server-rendered.", "Add SSR/streaming for SEO and first paint; keep authorization server-side.", "Low"),
        ("Frontend", "No i18n or subtitle UI; subtitle assets are modelled but not rendered.", "Add locale routing and WebVTT rendering.", "Low"),
        ("Testing", "Playwright specs are committed but browsers are not installed here.", "Install Chromium in CI and publish the E2E report as an artifact.", "Medium"),
        ("Security", "Access tokens cannot be revoked before their 15-minute expiry.", "Add a token denylist or switch to short-lived opaque sessions for critical mutations.", "Medium"),
        ("Security", "No MFA, SSO, CAPTCHA or account recovery; no WAF or bot management.", "Add MFA for studio roles, SSO for staff, and edge bot protection.", "Medium"),
        ("Observability", "Metrics are in-process; no Prometheus, tracing, dashboards or paging integration is deployed.", "Add OpenTelemetry, Prometheus, Grafana and alert routing.", "Medium"),
        ("Operations", "TLS certificates in Compose are self-signed; no live cloud URL is provided.", "Use managed certificates and deploy to a staging environment.", "Low"),
        ("Operations", "Audit log is append-only by convention, not by database permissions or a trigger.", "Revoke UPDATE/DELETE from the application role; add a trigger or WORM storage.", "Medium"),
        ("CI", "GitHub Actions has not run on github.com here; container builds are defined but not executed.", "Enable the workflow in the repository and publish build artifacts.", "Low"),
        ("Backup", "The executed drill uses SQLite; PostgreSQL restore remains to be run.", "Run pg-backup/pg-restore in a PostgreSQL environment and attach the output.", "Medium"),
        ("Data", "All data is synthetic; time zones and DST are handled in UTC only.", "Add locale-aware scheduling if regional release windows are required.", "Low"),
    ]
    story.append(table(
        ["Area", "Limitation", "Production follow-up", "Priority"],
        [[a, b, c, d] for a, b, c, d in limit_rows],
        widths=[1.9 * cm, 7.2 * cm, 6.0 * cm, CONTENT_W - 15.1 * cm],
        font_size=6.9,
        header_color=ROSE,
    ))
    story.append(Spacer(1, 7))
    story.append(h2("13.1 Explicit non-claims"))
    for item in bullets([
        "This is not a production-ready streaming service.",
        "The sandbox payment, CDN and transcoder must not be presented as live third-party integrations.",
        "The 73 passing tests evidence the implemented behaviour; they do not prove production scale, availability or resistance to a determined attacker.",
        "No coverage percentage, uptime SLA or capacity number is claimed.",
    ]):
        story.append(item)
    story.append(Spacer(1, 4))
    story.append(note(
        "<b>Why this section exists.</b> An assessment is more credible when its boundaries are stated. The "
        "project deliberately chooses a runnable local core over unverifiable production dependencies, and "
        "records the cost of that choice."
    ))


def conclusion_section(story):
    story.append(PageBreak())
    story.append(Paragraph("CLOSING", S["Kicker"]))
    story.append(h1("14. Conclusion and responsible use"))
    story.append(p(
        "StreamSphere implements the full assessment surface: a usable OTT frontend, a well-factored business "
        "API, a normalized media and billing model, a stateless Python media service, retry-safe processing, "
        "server-side playback authorization, deployment and operations artifacts, and a test suite that "
        "deliberately exercises failure and abuse paths."
    ))
    story.append(p(
        "The capstone is treated as an architectural constraint rather than a feature checkbox. Playback "
        "authorization is re-evaluated on every manifest request, tokens are hashed at rest and revoked "
        "immediately, session and subscription state are checked against server time, and a captured URL stops "
        "working when entitlement lapses. Media jobs are idempotent by construction and recover through a "
        "controlled dead-letter path. Both behaviours are covered by tests that would fail if the guarantees "
        "regressed."
    ))
    story.append(p(
        "The main engineering trade-off is the SQLite runtime adapter. It keeps the submission runnable on a "
        "machine without Docker or PostgreSQL while preserving the production schema, constraints and semantics. "
        "The PostgreSQL DDL, Compose stack, nginx configuration and backup scripts are included so the gap is a "
        "deployment step, not a redesign. This and every other simulation are stated in Section 13."
    ))
    story.append(h2("Responsible use"))
    story.append(p(
        "All users, titles, watch history, media bytes and payment events are synthetic. No real personal data, "
        "card data, DRM keys or copyrighted media are included. The payment provider, CDN and transcoder are "
        "sandbox adapters and must not be presented as live integrations. The project is submitted for "
        "assessment purposes under the MIT license."
    ))
    story.append(Spacer(1, 12))
    story.append(note(
        "<b>Review invitation.</b> The most useful review path is: run npm test, open the app with the viewer "
        "account, authorize playback, cancel the subscription immediately, and replay the captured manifest URL. "
        "Then open the studio as the editor or media operator and create or retry a job. The behaviour under "
        "review is enforced by the API, so it can also be demonstrated entirely with curl using the commands in "
        "Section 8.4.",
        colors.HexColor("#F1F5F9"), RULE,
    ))


def appendices(story):
    story.append(PageBreak())
    story.append(Paragraph("APPENDICES", S["Kicker"]))
    story.append(h1("Appendix A. Commands and demo accounts"))
    story.append(h2("A.1 Local setup"))
    story.append(code_block(
        """# prerequisites: Node.js 22+ (node:sqlite), Python 3.12
npm run install:all
npm run dev:api            # http://localhost:4000/api/v1
npm run dev:python         # http://localhost:8001/docs
npm run dev:web            # http://localhost:3000

# verification
npm test                   # API (45) + web (15) + Python (13)
npm --prefix apps/api run typecheck
npm --prefix apps/web run typecheck
npm --prefix apps/web run build
npm --prefix apps/api run backup:drill

# Docker reference stack (requires Docker)
cp .env.example .env       # replace every placeholder secret
mkdir -p deploy/certs      # self-signed local TLS
docker compose up --build
curl -k https://localhost/api/v1/health""", max_lines=22))
    story.append(h2("A.2 Demo accounts"))
    story.append(table(
        ["Role", "Email", "Password"],
        [
            ["viewer", "viewer@streamsphere.dev", "StreamSphere@2026"],
            ["content_editor", "editor@streamsphere.dev", "StreamSphere@2026"],
            ["media_ops", "mediaops@streamsphere.dev", "StreamSphere@2026"],
            ["subscription_support", "support@streamsphere.dev", "StreamSphere@2026"],
            ["admin", "admin@streamsphere.dev", "StreamSphere@2026"],
        ],
        widths=[4.4 * cm, 7.0 * cm, CONTENT_W - 11.4 * cm],
        header_color=TEAL,
    ))
    story.append(Spacer(1, 6))
    story.append(h2("A.3 Seed data"))
    story.append(table(
        ["Entity", "Identifier", "Purpose"],
        [
            ["Premium title", "title_001 / orbital-drift", "Published, premium, asset_0001 with renditions"],
            ["Free title", "title_002", "Published, free; proves entitlement is tier-aware"],
            ["Draft title", "title_010", "Excluded from public catalogue; used by studio demos"],
            ["Subscription", "sub_0001", "Seeded active subscription for the viewer"],
            ["Playlist", "playlist_0001", "Seeded playlist with items"],
        ],
        widths=[3.2 * cm, 6.2 * cm, CONTENT_W - 9.4 * cm],
        header_color=VIOLET,
    ))

    story.append(PageBreak())
    story.append(h1("Appendix B. Repository map"))
    story.append(code_block(
        """StreamSphere/
  apps/
    api/                       Express + TypeScript business API
      src/routes/              auth, catalog, playback, media, playlists,
                               subscriptions, admin, ops
      src/services/            business rules and transactions
      src/db/                  SQLite adapter, mirror DDL, synthetic seed
      src/tests/               7 Supertest suites (45 tests)
      src/openapi.ts           OpenAPI 3.0 document
    web/                       Next.js 15 App Router + Tailwind
      src/app/                 home, browse, detail, watch, login,
                               register, playlists, account, studio
      src/lib/api.ts           API client with refresh-and-retry
    services/media-intelligence/
      app/                     FastAPI, Pydantic, Pillow, benchmark
      tests/                   13 pytest tests
  database/
    migrations/001_init.sql    Canonical PostgreSQL DDL
    scripts/                   pg-backup.sh, pg-restore.sh
  deploy/
    nginx/nginx.conf           TLS, HSTS, rate limits, proxy
    certs/                     Local TLS instructions
  docs/
    architecture.md            boundaries and runtime topology
    er-diagram.md              entity model and invariants
    data-flow.md               sequence diagrams
    assessments.md             1:1 coverage matrix
    security.md                threat model and RBAC
    operations.md              deploy, monitor, backup, runbook
    test-plan.md               test inventory and rationale
    limitations.md             honest gaps
    evidence/                  command output, benchmark, screenshots
  e2e/                         Playwright journeys
  postman/                     Postman collection
  .github/workflows/ci.yml     CI pipeline""", max_lines=38))

    story.append(PageBreak())
    story.append(h1("Appendix C. Assessment sign-off checklist"))
    checks = [
        ("01 Streaming frontend", "Routes, player, playlists, account and studio are implemented and screenshotted."),
        ("02 Streaming backend APIs", "40+ endpoints with validation, envelopes, pagination and versioning."),
        ("03 Media database", "Canonical PostgreSQL DDL, mirror schema, constraints, indexes, ER diagram."),
        ("04 Streaming security", "Entitlement revalidation, token hashing, RBAC, upload and webhook controls."),
        ("05 Python media processing", "Inspect, plan, thumbnail, validation, 13 tests and benchmark."),
        ("06 FastAPI recommendations", "Ranking, cold start, analytics, local fallback and tests."),
        ("07 Playback session engine", "Device limits, heartbeat, expiry, tokens, progress and revocation."),
        ("08 Media integrations", "Storage, CDN, payments, media client, outbox; email partial and stated."),
        ("09 Docker media infrastructure", "Three Dockerfiles, Compose stack, nginx and healthchecks."),
        ("10 Git media workflow", "Versioned migrations, PR checklist, ownership and release notes."),
        ("11 Streaming CI/CD", "Typecheck, tests, coverage, builds and container jobs."),
        ("12 Streaming testing", "73 tests across five layers with failure paths and evidence."),
        ("13 Streaming API documentation", "OpenAPI, Swagger UI, Postman and endpoint guide."),
        ("14 Streaming deployment", "TLS, secrets, monitoring, graceful shutdown, backup drill."),
        ("15 Streaming incident simulation", "Runbook, five RCAs and regression coverage."),
        ("Capstone", "Expired replay denied, server-side revalidation, retry-safe jobs and payments."),
    ]
    rows = [["[x]", name, note] for name, note in checks]
    story.append(table(
        ["Done", "Assessment", "Evidence summary"],
        rows,
        widths=[1.2 * cm, 6.2 * cm, CONTENT_W - 7.4 * cm],
        header_color=GREEN,
    ))
    story.append(Spacer(1, 10))
    story.append(h2("C.1 Final verification statement"))
    story.append(p(
        "At the time of submission the following were true on the assessment machine: API tests 45/45, web "
        "tests 15/15, Python tests 13/13, API and web typechecks exit 0, Next.js production build succeeds for "
        "13 routes, the benchmark completes within budget, and the backup/restore drill reports PASS with "
        "matching checksums and row counts. The evidence files in docs/evidence are the captured output of "
        "those runs."
    ))
    story.append(Spacer(1, 18))
    story.append(table(
        ["Prepared by", "Date", "Signature"],
        [["Candidate submission", "13 December 2026", "StreamSphere v1.0.0"]],
        widths=[6.0 * cm, 5.0 * cm, CONTENT_W - 11.0 * cm],
        header_color=NAVY,
    ))
    story.append(Spacer(1, 6))
    story.append(Paragraph(
        "End of report. The repository is the authoritative source; this document is the guided evidence index.",
        S["Caption"],
    ))


def build():
    story = []
    cover_and_front_matter(story)
    architecture_section(story)
    data_section(story)
    security_section(story)
    media_section(story)
    frontend_section(story)
    api_section(story)
    assessments_section(story)
    testing_section(story)
    cicd_section(story)
    operations_section(story)
    limitations_section(story)
    conclusion_section(story)
    appendices(story)

    primary = OUTPUTS[0]
    doc = ReportDoc(
        str(primary),
        pagesize=A4,
        leftMargin=LEFT,
        rightMargin=RIGHT,
        topMargin=TOP,
        bottomMargin=BOTTOM,
        title="StreamSphere - Project 14 Implementation Report",
        author="StreamSphere assessment submission",
        subject="OTT platform, playback entitlements and subscription platform",
        creator="StreamSphere report generator",
    )
    doc.build(story)
    for target in OUTPUTS[1:]:
        target.parent.mkdir(parents=True, exist_ok=True)
        import shutil
        shutil.copyfile(primary, target)
    print("wrote:", primary)
    for target in OUTPUTS[1:]:
        print("copy :", target)
    try:
        import pymupdf
        with pymupdf.open(primary) as pdf:
            print("pages:", pdf.page_count)
    except Exception as exc:  # pragma: no cover
        print("page count unavailable:", exc)


if __name__ == "__main__":
    build()

