from datetime import datetime, timezone
import io
from typing import Any, Dict, List

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def generate_survey_pdf_bytes(
    *,
    survey_title: str,
    survey_description: str | None,
    survey_status: str,
    total_responses: int,
    gps_responses: int,
    completion_rate: float,
    question_summaries: List[Dict[str, Any]],
    date_series: List[Dict[str, Any]],
) -> bytes:
    """Generate a formatted PDF survey analytics report using ReportLab."""
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        rightMargin=1.8 * cm,
        leftMargin=1.8 * cm,
        topMargin=1.8 * cm,
        bottomMargin=1.8 * cm,
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "ReportTitle",
        parent=styles["Heading1"],
        fontSize=18,
        textColor=colors.HexColor("#1e293b"),
        spaceAfter=6,
    )
    h2_style = ParagraphStyle(
        "SectionHeading",
        parent=styles["Heading2"],
        fontSize=13,
        textColor=colors.HexColor("#4f46e5"),
        spaceBefore=14,
        spaceAfter=6,
    )
    body_style = styles["Normal"]

    elements = []
    elements.append(Paragraph(f"Survey Report: {survey_title}", title_style))
    elements.append(
        Paragraph(
            f"Generated on {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')} | Status: {survey_status.upper()}",
            body_style,
        )
    )
    if survey_description:
        elements.append(Spacer(1, 6))
        elements.append(Paragraph(survey_description, body_style))

    elements.append(Spacer(1, 12))
    summary_data = [
        ["Metric", "Value"],
        ["Total Responses", str(total_responses)],
        ["GPS-Tagged Responses", str(gps_responses)],
        ["Assignment Completion Rate", f"{completion_rate:.1f}%"],
    ]
    summary_table = Table(summary_data, colWidths=[8 * cm, 8 * cm])
    summary_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#4f46e5")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                ("PADDING", (0, 0), (-1, -1), 7),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f8fafc")]),
            ]
        )
    )
    elements.append(summary_table)

    elements.append(Paragraph("Question-Level Breakdown", h2_style))
    if not question_summaries:
        elements.append(Paragraph("No questions or answers recorded for this survey.", body_style))
    else:
        q_rows = [["#", "Question", "Type", "Responses", "Top / Summary"]]
        for idx, q in enumerate(question_summaries, start=1):
            q_rows.append(
                [
                    str(idx),
                    Paragraph(q["question_text"][:120], body_style),
                    q["question_type"],
                    str(q["answer_count"]),
                    Paragraph(q["summary"][:100], body_style),
                ]
            )
        q_table = Table(q_rows, colWidths=[1 * cm, 6 * cm, 3 * cm, 2.2 * cm, 4.8 * cm])
        q_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f172a")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 9),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("PADDING", (0, 0), (-1, -1), 6),
                ]
            )
        )
        elements.append(q_table)

    if date_series:
        elements.append(Paragraph("Date-Wise Response Volume", h2_style))
        d_rows = [["Date", "Responses"]] + [[d["date"], str(d["count"])] for d in date_series]
        d_table = Table(d_rows, colWidths=[8 * cm, 8 * cm])
        d_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#334155")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                    ("PADDING", (0, 0), (-1, -1), 6),
                ]
            )
        )
        elements.append(d_table)

    doc.build(elements)
    pdf_bytes = buffer.getvalue()
    buffer.close()
    return pdf_bytes
