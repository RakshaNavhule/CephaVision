"""Generate a printable, evidence-labeled PDF for a saved analysis."""
from __future__ import annotations

from io import BytesIO
from pathlib import Path
from xml.sax.saxutils import escape

from PIL import Image, ImageDraw
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Image as PdfImage, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


PURPLE = colors.HexColor("#7965df")
INK = colors.HexColor("#201d2c")
MUTED = colors.HexColor("#6f6a7c")
LINE = colors.HexColor("#dedbe7")


def _annotated_image(path: Path, points: list[dict]) -> BytesIO:
    with Image.open(path) as source:
        image = source.convert("RGB")
    draw = ImageDraw.Draw(image)
    radius = max(3, round(min(image.size) / 180))
    for point in points:
        x, y = round(float(point["x"])), round(float(point["y"]))
        if 0 <= x < image.width and 0 <= y < image.height:
            draw.ellipse((x-radius, y-radius, x+radius, y+radius), fill="#e75a67", outline="white", width=max(1, radius // 2))
    output = BytesIO()
    image.save(output, format="JPEG", quality=88)
    output.seek(0)
    return output


def build_analysis_report(analysis: dict, image_path: Path, patients: list[dict],
                         include_landmarks: bool = True, include_measurements: bool = True) -> bytes:
    if not image_path.is_file():
        raise FileNotFoundError(image_path)
    patient = next((item for item in patients if item["id"] == analysis.get("patient_id")), None)
    patient_name = patient["name"] if patient else "Unassigned study"
    buffer = BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=letter, rightMargin=0.58*inch, leftMargin=0.58*inch,
                            topMargin=0.68*inch, bottomMargin=0.62*inch, title=f"CephaVision analysis {analysis['id']}",
                            author="CephaVision")
    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle(name="CVTitle", parent=styles["Title"], fontName="Helvetica-Bold", fontSize=22,
                              leading=27, textColor=INK, alignment=0, spaceAfter=4))
    styles.add(ParagraphStyle(name="CVSection", parent=styles["Heading2"], fontName="Helvetica-Bold", fontSize=12,
                              leading=15, textColor=PURPLE, spaceBefore=14, spaceAfter=6, keepWithNext=True))
    styles.add(ParagraphStyle(name="CVBody", parent=styles["BodyText"], fontName="Helvetica", fontSize=9,
                              leading=13, textColor=INK))
    styles.add(ParagraphStyle(name="CVSmall", parent=styles["BodyText"], fontName="Helvetica", fontSize=8,
                              leading=10, textColor=MUTED))
    styles.add(ParagraphStyle(name="CVCell", parent=styles["BodyText"], fontName="Helvetica", fontSize=7.5,
                              leading=9, textColor=INK))
    styles.add(ParagraphStyle(name="CVNotice", parent=styles["BodyText"], fontName="Helvetica", fontSize=8,
                              leading=11, textColor=INK, backColor=colors.HexColor("#f2efff"),
                              borderColor=colors.HexColor("#ded7fb"), borderWidth=0.5, borderPadding=7,
                              spaceBefore=5, spaceAfter=8))
    story = [Paragraph("CEPHAVISION  /  ANALYSIS REPORT", styles["CVSmall"]), Spacer(1, 7),
             Paragraph("Cephalometric landmark review", styles["CVTitle"]),
             Paragraph("Research workflow · clinician review required", styles["CVSmall"]), Spacer(1, 13)]

    metadata = [["Patient", patient_name, "Analysis ID", analysis["id"]],
                ["Source image", analysis["image"].get("filename", "—"), "Image size", f"{analysis['image'].get('width', 0)} × {analysis['image'].get('height', 0)} px"],
                ["Created", analysis.get("created_at", "—")[:19].replace("T", " "), "Review items", str(analysis.get("validation", {}).get("warning_count", 0))]]
    meta = Table(metadata, colWidths=[0.82*inch, 2.62*inch, 0.8*inch, 2.2*inch])
    meta.setStyle(TableStyle([("BACKGROUND", (0,0), (-1,-1), colors.HexColor("#f5f3fa")),
        ("TEXTCOLOR", (0,0), (0,-1), MUTED), ("TEXTCOLOR", (2,0), (2,-1), MUTED),
        ("FONTNAME", (0,0), (-1,-1), "Helvetica"), ("FONTSIZE", (0,0), (-1,-1), 8),
        ("FONTNAME", (1,0), (1,-1), "Helvetica-Bold"), ("FONTNAME", (3,0), (3,-1), "Helvetica-Bold"),
        ("GRID", (0,0), (-1,-1), 0.4, LINE), ("VALIGN", (0,0), (-1,-1), "MIDDLE"),
        ("LEFTPADDING", (0,0), (-1,-1), 7), ("RIGHTPADDING", (0,0), (-1,-1), 7),
        ("TOPPADDING", (0,0), (-1,-1), 7), ("BOTTOMPADDING", (0,0), (-1,-1), 7)]))
    story.append(meta)
    if include_landmarks:
        annotated = _annotated_image(image_path, analysis.get("landmarks", []))
        with Image.open(annotated) as image:
            width, height = image.size
        scale = min(6.4*inch/width, 3.1*inch/height)
        story.extend([Paragraph("Detected landmarks", styles["CVSection"]),
                      PdfImage(annotated, width=width*scale, height=height*scale, kind="proportional"), Spacer(1, 5),
                      Paragraph("Red points show current saved landmark locations; verify each point against the source image.", styles["CVSmall"])])
    validation = analysis.get("validation", {})
    if include_measurements:
        story.append(Paragraph("Geometric estimates", styles["CVSection"]))
        metrics = analysis.get("measurements", {}).get("metrics", {})
        metric_rows = [["Measure", "Estimate", "Basis"]]
        for name, value in metrics.items():
            metric_rows.append([name, "—" if value is None else f"{value:.1f}°", "Pixel-derived; protocol review pending"])
        metric_table = Table(metric_rows, colWidths=[1.25*inch, 1.0*inch, 4.2*inch], repeatRows=1)
        metric_table.setStyle(TableStyle([("BACKGROUND", (0,0), (-1,0), colors.HexColor("#eeeafb")),
            ("TEXTCOLOR", (0,0), (-1,0), INK), ("FONTNAME", (0,0), (-1,0), "Helvetica-Bold"),
            ("FONTSIZE", (0,0), (-1,-1), 8), ("GRID", (0,0), (-1,-1), 0.4, LINE),
            ("ROWBACKGROUNDS", (0,1), (-1,-1), [colors.white, colors.HexColor("#faf9fc")]),
            ("VALIGN", (0,0), (-1,-1), "MIDDLE"), ("TOPPADDING", (0,0), (-1,-1), 6),
            ("BOTTOMPADDING", (0,0), (-1,-1), 6)]))
        story.append(metric_table)
        story.extend([Paragraph("Review checks", styles["CVSection"]),
                      Paragraph(f"{validation.get('warning_count', 0)} item(s) flagged for review.", styles["CVBody"])])
        warnings = validation.get("warnings", [])
        for warning in warnings or [{"message": "No geometric flags were raised. Confirm anatomical findings against the image."}]:
            if warning.get("code") == "LOW_CONFIDENCE":
                ids = ", ".join(map(str, warning.get("landmark_ids", [])))
                note = f"Review landmark placement on the image for points {ids}."
            else:
                note = str(warning.get("message", "Review flag"))
            story.append(Paragraph("• " + escape(note), styles["CVBody"]))
    story.extend([Spacer(1, 5), Paragraph("Important limitation: These are uncalibrated pixel-derived research estimates, not a diagnosis or treatment recommendation. A qualified clinician must verify the image, landmarks, measurements, and protocol.", styles["CVNotice"])])
    if include_landmarks:
        story.append(Paragraph("Landmark coordinates", styles["CVSection"]))
        coordinate_rows = [["ID", "Landmark", "Symbol", "X (px)", "Y (px)"]]
        for point in analysis.get("landmarks", []):
            coordinate_rows.append([str(point.get("id", "")), escape(str(point.get("name", ""))),
                                    escape(str(point.get("symbol", ""))), f"{float(point.get('x', 0)):.1f}",
                                    f"{float(point.get('y', 0)):.1f}"])
        coordinate_table = Table(coordinate_rows, colWidths=[0.45*inch, 3.0*inch, 0.7*inch, 0.9*inch, 0.9*inch], repeatRows=1)
        coordinate_table.setStyle(TableStyle([("BACKGROUND", (0,0), (-1,0), colors.HexColor("#eeeafb")),
            ("FONTNAME", (0,0), (-1,0), "Helvetica-Bold"), ("FONTSIZE", (0,0), (-1,0), 7.5),
            ("GRID", (0,0), (-1,-1), 0.35, LINE), ("ROWBACKGROUNDS", (0,1), (-1,-1), [colors.white, colors.HexColor("#faf9fc")]),
            ("FONTNAME", (0,1), (-1,-1), "Helvetica"), ("FONTSIZE", (0,1), (-1,-1), 7.2),
            ("TOPPADDING", (0,0), (-1,-1), 4), ("BOTTOMPADDING", (0,0), (-1,-1), 4),
            ("VALIGN", (0,0), (-1,-1), "MIDDLE")]))
        story.append(coordinate_table)
    story.append(Spacer(1, 12))

    def page_chrome(canvas, document):
        canvas.saveState()
        canvas.setStrokeColor(LINE)
        canvas.line(0.58*inch, 0.48*inch, letter[0]-0.58*inch, 0.48*inch)
        canvas.setFont("Helvetica", 7.5)
        canvas.setFillColor(MUTED)
        canvas.drawString(0.58*inch, 0.32*inch, "CephaVision · Local research workspace · Review required")
        canvas.drawRightString(letter[0]-0.58*inch, 0.32*inch, f"Page {document.page}")
        canvas.restoreState()

    doc.build(story, onFirstPage=page_chrome, onLaterPages=page_chrome)
    return buffer.getvalue()
