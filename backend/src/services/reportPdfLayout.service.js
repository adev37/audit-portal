import PDFDocument from "pdfkit";

const COLORS = {
  ink: "#0f172a",
  muted: "#64748b",
  light: "#f8fafc",
  line: "#dbe4ee",
  brand: "#155e75",
  brandDark: "#0f3f4d",
  good: "#059669",
  warn: "#d97706",
  danger: "#dc2626",
  critical: "#7f1d1d",
  slate: "#475569",
  white: "#ffffff"
};

const PAGE = {
  left: 48,
  right: 547,
  top: 88,
  bottom: 760,
  width: 499
};

export const createReportPdfDocument = () =>
  new PDFDocument({
    size: "A4",
    margin: 48,
    bufferPages: true,
    autoFirstPage: true
  });

export const safeValue = (value) => {
  if (value === null || value === undefined || value === "") return "Not available";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
};

export const formatDate = (value = new Date()) => {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return "Not available";
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(date);
};

export const formatPercent = (value) => {
  const number = Number(value || 0);
  if (number <= 1) return `${Math.round(number * 100)}%`;
  return `${Math.round(number)}%`;
};

export const truncateText = (value, max = 140) => {
  const text = safeValue(value).replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
};

export const compactJson = (value, max = 160) => truncateText(typeof value === "string" ? value : JSON.stringify(value || {}), max);

const statusColor = (value = "") => {
  const normalized = String(value).toLowerCase();
  if (normalized.includes("clean") || normalized.includes("completed") || normalized.includes("pass")) return COLORS.good;
  if (normalized.includes("critical")) return COLORS.critical;
  if (normalized.includes("high") || normalized.includes("failed")) return COLORS.danger;
  if (normalized.includes("medium") || normalized.includes("objection") || normalized.includes("issue")) return COLORS.warn;
  return COLORS.slate;
};

export const drawBadge = (doc, text, x, y, width = 78, color = statusColor(text)) => {
  doc.roundedRect(x, y, width, 18, 5).fill(color);
  doc.font("Helvetica-Bold").fontSize(7).fillColor(COLORS.white).text(truncateText(text, 18), x + 5, y + 5, {
    width: width - 10,
    align: "center",
    ellipsis: true
  });
};

export const drawLogoPlaceholder = (doc, x = 48, y = 42) => {
  doc.roundedRect(x, y, 86, 34, 6).strokeColor("#94a3b8").lineWidth(1).stroke();
  doc.font("Helvetica-Bold").fontSize(8).fillColor(COLORS.white).text("COMPANY", x, y + 9, { width: 86, align: "center" });
  doc.font("Helvetica").fontSize(6).fillColor("#cbd5e1").text("LOGO", x, y + 20, { width: 86, align: "center" });
};

export const drawCoverPage = ({ doc, title, subtitle, status, details = [] }) => {
  doc.rect(0, 0, doc.page.width, 155).fill(COLORS.ink);
  drawLogoPlaceholder(doc, 48, 40);
  doc.font("Helvetica-Bold").fontSize(24).fillColor(COLORS.white).text(title, 48, 92, { width: 335 });
  doc.font("Helvetica").fontSize(10).fillColor("#cbd5e1").text(subtitle, 48, 122, { width: 335 });
  drawBadge(doc, status || "Generated", 410, 58, 124);

  doc.y = 190;
  doc.font("Helvetica-Bold").fontSize(14).fillColor(COLORS.ink).text("Audit Details");
  doc.moveTo(PAGE.left, doc.y + 8).lineTo(PAGE.right, doc.y + 8).strokeColor(COLORS.line).stroke();
  doc.y += 28;

  drawKeyValueGrid(doc, details, 2);

  doc.roundedRect(48, 650, PAGE.width, 68, 8).fill("#f1f5f9");
  doc.font("Helvetica-Bold").fontSize(10).fillColor(COLORS.ink).text("Generated Report Package", 68, 670);
  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor(COLORS.muted)
    .text("This PDF is generated from stored audit data, OCR results, corrected fields, and active company rules.", 68, 688, {
      width: 455
    });
};

export const startSectionPage = (doc, reportTitle, auditId, sectionTitle) => {
  doc.rect(0, 0, doc.page.width, 64).fill(COLORS.ink);
  doc.font("Helvetica-Bold").fontSize(11).fillColor(COLORS.white).text(reportTitle, 48, 22, { width: 270 });
  doc.font("Helvetica").fontSize(8).fillColor("#cbd5e1").text(auditId, 420, 24, { width: 127, align: "right" });
  doc.font("Helvetica-Bold").fontSize(16).fillColor(COLORS.ink).text(sectionTitle, PAGE.left, 92);
  doc.moveTo(PAGE.left, 119).lineTo(PAGE.right, 119).strokeColor(COLORS.line).stroke();
  doc.y = 138;
};

export const drawKeyValueGrid = (doc, items, columns = 2) => {
  const gap = 18;
  const cellWidth = (PAGE.width - gap * (columns - 1)) / columns;
  let x = PAGE.left;
  let y = doc.y;

  items.forEach((item, index) => {
    x = PAGE.left + (index % columns) * (cellWidth + gap);
    if (index > 0 && index % columns === 0) y += 52;

    doc.font("Helvetica-Bold").fontSize(7).fillColor(COLORS.muted).text(String(item.label || "").toUpperCase(), x, y, {
      width: cellWidth
    });
    doc.font("Helvetica").fontSize(10).fillColor(COLORS.ink).text(safeValue(item.value), x, y + 13, {
      width: cellWidth,
      height: 30,
      ellipsis: true
    });
  });

  doc.y = y + 58;
};

export const drawMetricCards = (doc, metrics, columns = 4) => {
  const gap = 10;
  const width = (PAGE.width - gap * (columns - 1)) / columns;
  let x = PAGE.left;
  let y = doc.y;

  metrics.forEach((metric, index) => {
    x = PAGE.left + (index % columns) * (width + gap);
    if (index > 0 && index % columns === 0) y += 78;

    doc.roundedRect(x, y, width, 62, 7).fill(metric.fill || COLORS.light).strokeColor(COLORS.line).stroke();
    doc.font("Helvetica-Bold").fontSize(7).fillColor(COLORS.muted).text(String(metric.label || "").toUpperCase(), x + 10, y + 11, {
      width: width - 20
    });
    doc.font("Helvetica-Bold").fontSize(14).fillColor(metric.color || COLORS.ink).text(safeValue(metric.value), x + 10, y + 28, {
      width: width - 20,
      height: 18,
      ellipsis: true
    });
  });

  doc.y = y + 82;
};

export const drawParagraph = (doc, title, text) => {
  doc.font("Helvetica-Bold").fontSize(11).fillColor(COLORS.ink).text(title);
  doc.moveDown(0.35);
  doc.font("Helvetica").fontSize(10).fillColor(COLORS.slate).text(safeValue(text), {
    width: PAGE.width,
    lineGap: 4
  });
  doc.moveDown(0.9);
};

export const drawTable = (doc, columns, rows, emptyMessage, options = {}) => {
  const rowHeight = options.rowHeight || 36;
  const headerHeight = 24;
  const startX = PAGE.left;
  let y = doc.y;

  doc.roundedRect(startX, y, PAGE.width, headerHeight, 4).fill(COLORS.brand);
  let x = startX;
  columns.forEach((column) => {
    doc.font("Helvetica-Bold").fontSize(7).fillColor(COLORS.white).text(String(column.label || "").toUpperCase(), x + 6, y + 8, {
      width: column.width - 10,
      height: headerHeight - 8,
      ellipsis: true
    });
    x += column.width;
  });
  y += headerHeight;

  if (!rows.length) {
    doc.rect(startX, y, PAGE.width, 44).fill(COLORS.light).strokeColor(COLORS.line).stroke();
    doc.font("Helvetica").fontSize(9).fillColor(COLORS.muted).text(emptyMessage, startX + 10, y + 15, { width: PAGE.width - 20 });
    doc.y = y + 58;
    return;
  }

  const maxRows = Math.max(1, Math.floor((PAGE.bottom - y - 34) / rowHeight));
  const visibleRows = rows.slice(0, maxRows);

  visibleRows.forEach((row, index) => {
    doc.rect(startX, y, PAGE.width, rowHeight).fill(index % 2 === 0 ? COLORS.white : COLORS.light).strokeColor(COLORS.line).stroke();
    x = startX;
    columns.forEach((column) => {
      const value = safeValue(row[column.key]);
      if (column.badge) {
        drawBadge(doc, value, x + 6, y + 9, Math.min(column.width - 12, 72), statusColor(value));
      } else {
        doc.font("Helvetica").fontSize(column.fontSize || 7.5).fillColor(COLORS.ink).text(value, x + 6, y + 7, {
          width: column.width - 10,
          height: rowHeight - 11,
          ellipsis: true
        });
      }
      x += column.width;
    });
    y += rowHeight;
  });

  if (rows.length > visibleRows.length) {
    doc.font("Helvetica").fontSize(8).fillColor(COLORS.muted).text(`Showing ${visibleRows.length} of ${rows.length} rows. Export Excel for the full table.`, startX, y + 8, {
      width: PAGE.width
    });
    y += 24;
  }

  doc.y = y + 12;
};

export const addPageFooter = (doc) => {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i += 1) {
    doc.switchToPage(i);
    doc.moveTo(PAGE.left, 768).lineTo(PAGE.right, 768).strokeColor(COLORS.line).stroke();
    doc.font("Helvetica").fontSize(8).fillColor("#94a3b8").text("AI Audit Report Generator", PAGE.left, 780, {
      width: 240,
      lineBreak: false
    });
    doc.text(`Page ${i + 1} of ${range.count}`, 400, 780, {
      width: 147,
      align: "right",
      lineBreak: false
    });
  }
};

export const severitySummary = (findings = []) => ({
  critical: findings.filter((finding) => (finding.severity || finding.riskLevel) === "Critical").length,
  high: findings.filter((finding) => (finding.severity || finding.riskLevel) === "High").length,
  medium: findings.filter((finding) => (finding.severity || finding.riskLevel) === "Medium").length,
  low: findings.filter((finding) => (finding.severity || finding.riskLevel) === "Low").length
});
