"""Deterministic ReportLab PDF generator for EXAVYA Examination Result & Incident Reports."""

from __future__ import annotations

import hashlib
import io
from dataclasses import dataclass
from datetime import datetime
from typing import Any
from xml.sax.saxutils import escape

from PIL import Image as PILImage
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    Image,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

MAX_REPORT_EVIDENCE_IMAGES = 12
MAX_PDF_BYTES = 15 * 1024 * 1024  # 15 MiB safety cap

NAVY = colors.HexColor("#172B4D")
COBALT = colors.HexColor("#1877F2")
TEAL = colors.HexColor("#14B8A6")
SLATE = colors.HexColor("#5B6779")
ICE = colors.HexColor("#F5F8FF")
BORDER = colors.HexColor("#E2E7EF")
AMBER_BG = colors.HexColor("#FFFBEB")
GREEN_BG = colors.HexColor("#ECFDF5")
RED_BG = colors.HexColor("#FEF2F2")


@dataclass(frozen=True)
class PdfIncidentRow:
    incident_ref: str
    event_type: str
    timestamp: datetime
    warning_number: int | None
    ai_description: str
    camera_source: str
    evidence_status: str
    staff_review_result: str


@dataclass(frozen=True)
class PdfEvidenceItem:
    evidence_id: str
    event_id: str | None
    captured_at: datetime | None
    camera_source: str
    label: str
    staff_decision: str
    image_bytes: bytes | None
    unavailable_reason: str | None = None


@dataclass(frozen=True)
class PdfReportInput:
    report_id: str
    report_version: int
    report_status: str
    generated_at: datetime
    # Section A
    candidate_name: str
    candidate_identifier: str
    institution_name: str | None
    assessment_title: str
    subject_name: str
    attempt_id: str
    assessment_date: datetime
    submission_date: datetime | None
    # Section B
    submission_status: str
    release_status: str | None
    score: float | None
    max_score: float | None
    correct_count: int | None
    incorrect_count: int | None
    unanswered_count: int | None
    released_at: datetime | None
    # Section C & D
    incidents: list[PdfIncidentRow]
    evidences: list[PdfEvidenceItem]
    # Section E
    final_review_decision: str
    staff_explanation: str | None
    review_completed_at: datetime | None
    final_outcome_note: str
    # Section F
    appeal_available: bool
    appeal_route: str


def _fmt_dt(value: datetime | None) -> str:
    if value is None:
        return "N/A"
    return value.strftime("%Y-%m-%d %H:%M UTC")


def _safe(text: Any) -> str:
    if text is None:
        return "N/A"
    return escape(str(text))


def _prepare_rl_image(raw_bytes: bytes) -> Image | None:
    """Validate image bytes with Pillow and scale cleanly preserving aspect ratio."""
    try:
        with PILImage.open(io.BytesIO(raw_bytes)) as img:
            rgb = img.convert("RGB")
            w, h = rgb.size
            if w <= 0 or h <= 0:
                return None
            buf = io.BytesIO()
            rgb.save(buf, format="JPEG", quality=85)
            buf.seek(0)
            max_w = 145 * mm
            max_h = 85 * mm
            scale = min(max_w / w, max_h / h, 1.0)
            return Image(buf, width=w * scale, height=h * scale)
    except Exception:
        return None


def build_candidate_report_pdf(data: PdfReportInput) -> tuple[bytes, str]:
    """Generate deterministic EXAVYA PDF bytes and SHA-256 hex digest."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=16 * mm,
        rightMargin=16 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
        title="EXAVYA — Examination Result & Incident Report",
        author="EXAVYA Assessment Platform",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "ExavyaTitle",
        parent=styles["Heading1"],
        fontName="Helvetica-Bold",
        fontSize=16,
        leading=20,
        textColor=NAVY,
        spaceAfter=4,
    )
    subtitle_style = ParagraphStyle(
        "ExavyaSubtitle",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9,
        leading=12,
        textColor=SLATE,
        spaceAfter=10,
    )
    section_style = ParagraphStyle(
        "ExavyaSection",
        parent=styles["Heading2"],
        fontName="Helvetica-Bold",
        fontSize=11.5,
        leading=15,
        textColor=COBALT,
        spaceBefore=12,
        spaceAfter=6,
    )
    body_style = ParagraphStyle(
        "ExavyaBody",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9.2,
        leading=13,
        textColor=NAVY,
    )
    muted_style = ParagraphStyle(
        "ExavyaMuted",
        parent=styles["Normal"],
        fontName="Helvetica-Oblique",
        fontSize=8.5,
        leading=11.5,
        textColor=SLATE,
    )

    story: list[Any] = []

    # Header Banner
    story.append(Paragraph("EXAVYA — Examination Result &amp; Incident Report", title_style))
    story.append(
        Paragraph(
            f"Official Examination Record &bull; Report ID: {_safe(data.report_id)} "
            f"&bull; Version: v{data.report_version} &bull; Status: {_safe(data.report_status)} "
            f"&bull; Generated: {_fmt_dt(data.generated_at)}",
            subtitle_style,
        )
    )

    # Section A — Candidate Information
    story.append(Paragraph("Section A — Candidate Information", section_style))
    sec_a_rows = [
        [
            "Candidate Name",
            _safe(data.candidate_name),
            "Candidate Identifier",
            _safe(data.candidate_identifier),
        ],
        [
            "Institution",
            _safe(data.institution_name or "Not recorded"),
            "Subject",
            _safe(data.subject_name),
        ],
        ["Assessment Title", _safe(data.assessment_title), "Attempt ID", _safe(data.attempt_id)],
        [
            "Assessment Date",
            _fmt_dt(data.assessment_date),
            "Submission Date",
            _fmt_dt(data.submission_date),
        ],
        ["Report ID", _safe(data.report_id), "Report Version", f"v{data.report_version}"],
    ]
    sec_a_table = Table(sec_a_rows, colWidths=[32 * mm, 57 * mm, 34 * mm, 55 * mm])
    sec_a_table.setStyle(
        TableStyle(
            [
                ("FONTNAME", (0, 0), (-1, -1), "Helvetica"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
                ("BACKGROUND", (0, 0), (0, -1), ICE),
                ("BACKGROUND", (2, 0), (2, -1), ICE),
                ("TEXTCOLOR", (0, 0), (-1, -1), NAVY),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(sec_a_table)

    # Section B — Assessment Result
    story.append(Paragraph("Section B — Assessment Result", section_style))
    if data.release_status == "RELEASED" and data.score is not None and data.max_score is not None:
        sec_b_rows = [
            [
                "Result Status",
                "OFFICIALLY RELEASED",
                "Score",
                f"{data.score:g} / {data.max_score:g}",
            ],
            [
                "Correct / Incorrect / Unanswered",
                f"{data.correct_count or 0} / "
                f"{data.incorrect_count or 0} / {data.unanswered_count or 0}",
                "Official Release Date",
                _fmt_dt(data.released_at),
            ],
            [
                "Submission Status",
                _safe(data.submission_status),
                "Grading Basis",
                "Server-Authoritative",
            ],
        ]
        sec_b_table = Table(sec_b_rows, colWidths=[42 * mm, 47 * mm, 36 * mm, 53 * mm])
        sec_b_table.setStyle(
            TableStyle(
                [
                    ("FONTNAME", (0, 0), (-1, -1), "Helvetica"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                    ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                    ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
                    ("BACKGROUND", (0, 0), (-1, 0), GREEN_BG),
                    ("TEXTCOLOR", (0, 0), (-1, -1), NAVY),
                    ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.append(sec_b_table)
    else:
        pending_box = Table(
            [
                [
                    Paragraph(
                        f"<b>Submission Status:</b> {_safe(data.submission_status)}<br/>"
                        "<b>Result Status:</b> Pending Official Release. Scores and answer "
                        "summaries are withheld until authorized for official release.",
                        body_style,
                    )
                ]
            ],
            colWidths=[178 * mm],
        )
        pending_box.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), AMBER_BG),
                    ("BOX", (0, 0), (-1, -1), 0.6, BORDER),
                    ("TOPPADDING", (0, 0), (-1, -1), 7),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
                    ("LEFTPADDING", (0, 0), (-1, -1), 8),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ]
            )
        )
        story.append(pending_box)

    # Section C — Proctoring Incident Summary
    story.append(Paragraph("Section C — Proctoring Incident Summary", section_style))
    story.append(
        Paragraph(
            "Automated AI detections are advisory signals only and are separated below from "
            "human staff review findings. An AI detection does not constitute proven misconduct.",
            muted_style,
        )
    )
    story.append(Spacer(1, 4))

    if not data.incidents:
        story.append(
            Paragraph("No proctoring incidents were recorded during this attempt.", body_style)
        )
    else:
        inc_rows: list[list[Any]] = [
            [
                Paragraph("<b>Ref</b>", body_style),
                Paragraph("<b>Type / AI Advisory Signal</b>", body_style),
                Paragraph("<b>Timestamp</b>", body_style),
                Paragraph("<b>Warn #</b>", body_style),
                Paragraph("<b>Camera</b>", body_style),
                Paragraph("<b>Evidence</b>", body_style),
                Paragraph("<b>Staff Review</b>", body_style),
            ]
        ]
        for inc in data.incidents:
            inc_rows.append(
                [
                    Paragraph(_safe(inc.incident_ref), body_style),
                    Paragraph(
                        f"<b>{_safe(inc.event_type)}</b><br/>{_safe(inc.ai_description)}",
                        body_style,
                    ),
                    Paragraph(_fmt_dt(inc.timestamp), body_style),
                    Paragraph(
                        str(inc.warning_number) if inc.warning_number is not None else "-",
                        body_style,
                    ),
                    Paragraph(_safe(inc.camera_source), body_style),
                    Paragraph(_safe(inc.evidence_status), body_style),
                    Paragraph(_safe(inc.staff_review_result), body_style),
                ]
            )
        inc_table = Table(
            inc_rows,
            colWidths=[18 * mm, 55 * mm, 30 * mm, 13 * mm, 20 * mm, 20 * mm, 22 * mm],
            repeatRows=1,
        )
        inc_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), ICE),
                    ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story.append(inc_table)

    # Section D — Evidence Photographs
    story.append(Paragraph("Section D — Staff-Selected Evidence Photographs", section_style))
    if not data.evidences:
        story.append(
            Paragraph(
                "No evidence photographs were selected for disclosure in this report.", body_style
            )
        )
    else:
        for idx, ev in enumerate(data.evidences[:MAX_REPORT_EVIDENCE_IMAGES], start=1):
            caption = Paragraph(
                f"<b>Evidence #{idx}</b> (ID: {_safe(ev.evidence_id[:8])}) &bull; "
                f"Event: {_safe(ev.event_id[:8] if ev.event_id else 'N/A')} &bull; "
                f"Captured: {_fmt_dt(ev.captured_at)} &bull; Source: {_safe(ev.camera_source)}<br/>"
                f"<b>Classification:</b> {_safe(ev.label)} &bull; "
                f"<b>Staff Decision:</b> {_safe(ev.staff_decision)}",
                body_style,
            )
            story.append(caption)
            story.append(Spacer(1, 3))
            if ev.image_bytes:
                rl_img = _prepare_rl_image(ev.image_bytes)
                if rl_img is not None:
                    story.append(rl_img)
                else:
                    story.append(
                        Paragraph(
                            "<i>Evidence photograph unavailable (image decoding failed).</i>",
                            muted_style,
                        )
                    )
            else:
                reason = ev.unavailable_reason or "Evidence photograph unavailable."
                story.append(Paragraph(f"<i>{_safe(reason)}</i>", muted_style))
            story.append(Spacer(1, 8))

    # Section E — Final Human Review
    story.append(Paragraph("Section E — Final Human Review", section_style))
    sec_e_rows: list[list[Any]] = [
        ["Final Review Decision", _safe(data.final_review_decision)],
        ["Review Completion Date", _fmt_dt(data.review_completed_at)],
        [
            "Candidate-Safe Explanation",
            Paragraph(
                _safe(data.staff_explanation or "No additional explanation recorded."), body_style
            ),
        ],
        ["Final Examination Outcome", Paragraph(_safe(data.final_outcome_note), body_style)],
    ]
    sec_e_table = Table(sec_e_rows, colWidths=[48 * mm, 130 * mm])
    sec_e_table.setStyle(
        TableStyle(
            [
                ("FONTNAME", (0, 0), (-1, -1), "Helvetica"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.8),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("BACKGROUND", (0, 0), (0, -1), ICE),
                ("TEXTCOLOR", (0, 0), (-1, -1), NAVY),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(sec_e_table)

    # Section F — Appeal Instructions
    story.append(Paragraph("Section F — Appeal Instructions", section_style))
    appeal_avail = "Available" if data.appeal_available else "Not required / Closed"
    appeal_text = (
        f"<b>Appeal Availability:</b> {appeal_avail}<br/>"
        f"<b>Official Submission Route:</b> Candidate Portal &rarr; "
        f"Appeals &amp; Reviews ({_safe(data.appeal_route)})<br/>"
        "Candidates may submit a written appeal referencing the Attempt ID and Report ID above "
        "through the authenticated Candidate Portal."
    )
    story.append(Paragraph(appeal_text, body_style))

    def _draw_footer(canvas_obj: Any, doc_obj: Any) -> None:
        canvas_obj.saveState()
        canvas_obj.setFont("Helvetica", 7.5)
        canvas_obj.setFillColor(SLATE)
        canvas_obj.drawString(
            16 * mm,
            10 * mm,
            f"EXAVYA Official Examination Report | {data.report_id} | v{data.report_version}",
        )
        canvas_obj.drawRightString(
            A4[0] - 16 * mm,
            10 * mm,
            f"Page {doc_obj.page}",
        )
        canvas_obj.restoreState()

    doc.build(story, onFirstPage=_draw_footer, onLaterPages=_draw_footer)
    pdf_bytes = buf.getvalue()
    if len(pdf_bytes) > MAX_PDF_BYTES:
        raise ValueError("Generated PDF exceeds maximum allowed size.")
    sha256_hex = hashlib.sha256(pdf_bytes).hexdigest()
    return pdf_bytes, sha256_hex
