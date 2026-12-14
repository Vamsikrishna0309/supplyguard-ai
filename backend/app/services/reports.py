"""One-page-plus executive PDF (ReportLab, no external services)."""
from __future__ import annotations

import io
from datetime import datetime

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy.orm import Session

from . import analytics

NAVY = colors.HexColor("#0f2a4a")


def _table(data, widths):
    t = Table(data, colWidths=widths, repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), NAVY), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"), ("FONTSIZE", (0, 0), (-1, -1), 8),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f1f5f9")]),
        ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#cbd5e1")), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
    ]))
    return t


def executive_pdf(db: Session, prepared_for: str) -> bytes:
    s = analytics.summary(db)
    k = s["kpis"]
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=letter, leftMargin=0.6 * inch, rightMargin=0.6 * inch, topMargin=0.6 * inch,
                            bottomMargin=0.6 * inch, title="Supply Continuity Risk Brief")
    st = getSampleStyleSheet()
    h = ParagraphStyle("h", parent=st["Heading1"], textColor=NAVY, fontSize=16)
    small = ParagraphStyle("s", parent=st["Normal"], fontSize=8, textColor=colors.HexColor("#475569"))
    story = [Paragraph("SupplyGuard AI - Supply Continuity Risk Brief", h),
             Paragraph(f"Generated {datetime.now():%Y-%m-%d %H:%M} for {prepared_for}. Model {s['model_version']}. "
                       "SYNTHETIC DEMONSTRATION DATA - not company data.", small), Spacer(1, 10)]
    kp = [["Metric", "Value"],
          ["SKUs scored", f"{k['skus_total']}"],
          ["High / medium risk SKUs (8-week stock-out)", f"{k['high_risk']} / {k['medium_risk']}"],
          ["Projected stock-outs within 4 weeks", f"{k['projected_stockouts_4w']}"],
          ["Revenue at risk, 12 weeks (expected path)", f"${k['revenue_at_risk_12w']:,.0f}"],
          ["Probability-weighted exposure, 12 weeks", f"${k['expected_exposure_12w']:,.0f}"],
          ["Fill rate, last 13 weeks (prior 13)", f"{k['fill_rate_13w']:.1f}% ({k['fill_rate_prev_13w']:.1f}%)"],
          ["High-risk CMOs", f"{k['cmos_high_risk']} of {k['cmos_total']}"],
          ["Mitigation actions awaiting approval", f"{k['pending_approvals']}"]]
    story += [_table(kp, [4.2 * inch, 2.6 * inch]), Spacer(1, 14), Paragraph("Top 10 SKUs by exposure", st["Heading3"])]
    rows = [["SKU", "Product", "P(stock-out)", "WoS", "Stock-out wk", "Exposure", "Main driver"]]
    for r in s["top_risks"]:
        rows.append([r["sku_code"], Paragraph(f"{r['name']} x{r['pack_size']}", small), f"{r['prob_backorder']:.0%}",
                     f"{r['weeks_of_supply']:.1f}", r["projected_stockout_week"] + 1 if r["projected_stockout_week"] is not None else "-",
                     f"${r['expected_exposure']:,.0f}", Paragraph(r["top_driver"] or "-", small)])
    story += [_table(rows, [0.75 * inch, 1.7 * inch, 0.75 * inch, 0.5 * inch, 0.75 * inch, 0.85 * inch, 1.7 * inch]),
              Spacer(1, 14), Paragraph("CMO risk ranking", st["Heading3"])]
    rows = [["CMO", "Location", "Risk index", "OTIF 26w", "Avg delay (wk)", "Critical events 26w", "Inspection"]]
    for c in s["cmo_risk"]:
        rows.append([c["name"], f"{c['city']}, {c['country']}", f"{c['risk_index']:.0f}",
                     f"{(c['otif_26w'] or 0) * 100:.0f}%", f"{c['avg_delay_weeks']:.1f}", c["critical_events_26w"], c["inspection_outcome"]])
    story += [_table(rows, [1.0 * inch, 1.5 * inch, 0.8 * inch, 0.8 * inch, 0.9 * inch, 1.1 * inch, 0.9 * inch]), Spacer(1, 12),
              Paragraph("Method: calibrated gradient-boosted classifier (temporal validation) estimates 8-week stock-out probability; "
                        "a 12-week inventory projection under expected and adverse paths converts it to dollars "
                        "(lost gross margin + failure-to-supply penalties). All mitigation actions require human approval. "
                        "Decision-support prototype; not a validated GxP system.", small)]
    doc.build(story)
    return buf.getvalue()
