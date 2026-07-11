import PDFDocument from "pdfkit";

export const streamAuditReportPdf = (report, res) => {
  const doc = new PDFDocument({ margin: 48, size: "A4" });
  const safeTitle = report.title.replace(/[^a-z0-9]/gi, "-").toLowerCase();

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${safeTitle || "audit-report"}.pdf"`);

  doc.pipe(res);
  doc.fontSize(20).text("AI Audit Report Generator", { align: "center" });
  doc.moveDown(0.5);
  doc.fontSize(15).text(report.title, { align: "center" });
  doc.moveDown(1.5);

  const rows = [
    ["Audit Type", report.type],
    ["Department", report.department],
    ["Period", report.period],
    ["Status", report.status],
    ["Risk Rating", report.riskRating],
    ["Generated On", new Date().toLocaleDateString("en-IN")]
  ];

  rows.forEach(([label, value]) => {
    doc.fontSize(11).fillColor("#475569").text(label, { continued: true, width: 140 });
    doc.fillColor("#0f172a").text(`  ${value}`);
  });

  doc.moveDown(1.5);
  doc.fontSize(13).fillColor("#0f172a").text("Executive Summary");
  doc.moveDown(0.4);
  doc.fontSize(11).fillColor("#334155").text(report.summary || "No summary available.", {
    align: "left",
    lineGap: 4
  });

  doc.moveDown(1.5);
  doc.fontSize(13).fillColor("#0f172a").text("Observations");
  doc.moveDown(0.4);
  [
    "Sample objectionable entries were reviewed against the configured policy framework.",
    "Supporting documentation is pending for selected transactions.",
    "Final recommendations should be reviewed by the assigned auditor before report generation."
  ].forEach((item) => {
    doc.fontSize(11).fillColor("#334155").text(`- ${item}`, { lineGap: 3 });
  });

  doc.end();
};
