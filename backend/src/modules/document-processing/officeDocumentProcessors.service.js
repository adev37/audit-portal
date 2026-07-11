import ExcelJS from "exceljs";
import mammoth from "mammoth";
import { parse } from "csv-parse/sync";
import { DOCUMENT_ERROR_CODES, DocumentProcessingError } from "./documentProcessing.errors.js";
import { validateOcrV2Response } from "./ocrResponse.schema.js";

const OFFICE_LIMITS = Object.freeze({ maxSheets: 100, maxRows: 20_000, maxCells: 100_000, maxColumns: 1_000, maxRecordBytes: 1_000_000 });

const decodeHtml = (value) => String(value)
  .replace(/<br\s*\/?>/gi, "\n")
  .replace(/<\/p>|<\/h[1-6]>|<\/tr>/gi, "\n")
  .replace(/<\/td>/gi, "\t")
  .replace(/<[^>]+>/g, "")
  .replace(/&nbsp;/g, " ")
  .replace(/&amp;/g, "&")
  .replace(/&lt;/g, "<")
  .replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"')
  .replace(/\n{3,}/g, "\n\n")
  .trim();

const logicalResult = ({ strategy, text, blocks, processor, metadata = {} }) => {
  const safeText = String(text || "").slice(0, 200_000);
  const safeBlocks = blocks.slice(0, 5_000);
  const truncated = safeText.length < String(text || "").length || safeBlocks.length < blocks.length;
  return validateOcrV2Response({
  schemaVersion: "ocr-v2",
  document: {
    pageCount: 1,
    detectedLanguage: "und",
    processingStrategy: strategy,
    overallConfidence: safeText ? 1 : 0,
    confidenceSource: "native_parser",
    qualityScore: safeText ? 1 : 0,
    requiresReview: !safeText || truncated,
    evidenceType: "logical_document_structure"
  },
  pages: [{
    pageNumber: 1,
    width: 0,
    height: 0,
    rotation: 0,
    strategy: "logical_structure",
    text: safeText,
    confidence: safeText ? 1 : 0,
    confidenceSource: "native_parser",
    qualityScore: safeText ? 1 : 0,
    blocks: safeBlocks,
    words: [],
    qualityIssues: safeText ? [] : [{ code: "empty_page", severity: "high", message: "The document contains no readable structured text." }],
    preprocessing: {}
  }],
  warnings: truncated ? [{ code: "OFFICE_OUTPUT_TRUNCATED", message: "Structured output exceeded safe persistence limits." }] : [],
  errors: [],
  processorMetadata: { processor, coordinateSystem: "logical references only; no physical page coordinates", ...metadata }
  });
};

const evidenceBlock = (text, type, metadata) => ({
  type,
  text: String(text),
  confidence: 1,
  confidenceSource: "native_parser",
  boundingBox: null,
  metadata
});

export const processDocx = async (buffer) => {
  try {
    const [raw, html] = await Promise.all([
      mammoth.extractRawText({ buffer }),
      mammoth.convertToHtml({ buffer })
    ]);
    const text = raw.value.trim();
    const headings = [...html.value.matchAll(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi)].map((match) => ({ level: Number(match[1]), text: decodeHtml(match[2]) }));
    const tableRows = [...html.value.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((match, index) => ({ row: index + 1, text: decodeHtml(match[1]) }));
    const paragraphs = text.split(/\n+/).map((value) => value.trim()).filter(Boolean);
    const blocks = [
      ...headings.map((heading) => evidenceBlock(heading.text, "heading", { level: heading.level, logicalReference: `heading:${heading.level}` })),
      ...tableRows.map((row) => evidenceBlock(row.text, "table_row", { logicalReference: `table-row:${row.row}` })),
      ...paragraphs.slice(0, 5_000).map((paragraph, index) => evidenceBlock(paragraph, "paragraph", { logicalReference: `paragraph:${index + 1}` }))
    ];
    return logicalResult({ strategy: "docx_native_structure", text, blocks, processor: "mammoth", metadata: { warnings: raw.messages.map((message) => message.type) } });
  } catch (error) {
    throw new DocumentProcessingError({ statusCode: 422, code: DOCUMENT_ERROR_CODES.OFFICE_PARSE_FAILED, message: "The DOCX file could not be parsed." });
  }
};

const cellText = (cell) => {
  if (cell.isMerged && cell.master && cell.master.address !== cell.address) return "";
  const value = cell.value;
  if (value === null || value === undefined) return "";
  if (value && typeof value === "object" && "formula" in value) return value.result ?? value.formula;
  if (value && typeof value === "object" && Array.isArray(value.richText)) return value.richText.map((part) => part.text).join("");
  return typeof value === "object" ? String(value.text || value.result || "") : String(value);
};

export const processXlsx = async (buffer, fileName = "workbook.xlsx") => {
  try {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    if (workbook.worksheets.length > OFFICE_LIMITS.maxSheets) throw new Error("workbook limit");
    const blocks = [];
    const textLines = [];
    let rowCount = 0;
    let cellCount = 0;
    for (const worksheet of workbook.worksheets) {
      blocks.push(evidenceBlock(worksheet.name, "sheet", { sheetName: worksheet.name, logicalReference: `sheet:${worksheet.name}` }));
      worksheet.eachRow({ includeEmpty: false }, (row) => {
        rowCount += 1;
        if (rowCount > OFFICE_LIMITS.maxRows) throw new Error("row limit");
        row.eachCell({ includeEmpty: false }, (cell) => {
          cellCount += 1;
          if (cellCount > OFFICE_LIMITS.maxCells || cell.col > OFFICE_LIMITS.maxColumns) throw new Error("cell limit");
          const value = cellText(cell);
          if (value === "") return;
          const text = `${cell.address}: ${value}`;
          textLines.push(`[${worksheet.name}] ${text}`);
          blocks.push(evidenceBlock(text, "cell", {
            sheetName: worksheet.name,
            cell: cell.address,
            logicalReference: `${worksheet.name}!${cell.address}`,
            formula: cell.value?.formula || null,
            calculatedValue: cell.value?.result ?? null
          }));
        });
      });
      for (const range of worksheet.model.merges || []) {
        blocks.push(evidenceBlock(range, "merged_range", { sheetName: worksheet.name, range, logicalReference: `${worksheet.name}!${range}` }));
      }
    }
    return logicalResult({ strategy: "xlsx_native_structure", text: textLines.join("\n"), blocks, processor: "exceljs", metadata: { workbookName: fileName, sheetNames: workbook.worksheets.map((sheet) => sheet.name), rowCount, cellCount } });
  } catch {
    throw new DocumentProcessingError({ statusCode: 422, code: DOCUMENT_ERROR_CODES.OFFICE_PARSE_FAILED, message: "The XLSX file could not be parsed." });
  }
};

const detectEncoding = (buffer) => {
  if (buffer.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))) return { encoding: "utf-8-bom", text: buffer.subarray(3).toString("utf8") };
  try {
    return { encoding: "utf-8", text: new TextDecoder("utf-8", { fatal: true }).decode(buffer) };
  } catch {
    return { encoding: "latin1", text: buffer.toString("latin1") };
  }
};

const detectDelimiter = (text) => {
  const candidates = [",", ";", "\t", "|"];
  const lines = text.split(/\r?\n/).filter(Boolean).slice(0, 10);
  return candidates.map((delimiter) => ({ delimiter, score: lines.reduce((sum, line) => sum + line.split(delimiter).length - 1, 0) }))
    .sort((left, right) => right.score - left.score)[0]?.delimiter || ",";
};

export const processCsv = async (buffer) => {
  try {
    const decoded = detectEncoding(buffer);
    const delimiter = detectDelimiter(decoded.text);
    const records = parse(decoded.text, {
      delimiter,
      bom: true,
      relax_column_count: true,
      skip_empty_lines: true,
      to_line: OFFICE_LIMITS.maxRows,
      max_record_size: OFFICE_LIMITS.maxRecordBytes
    });
    if (records.some((row) => row.length > OFFICE_LIMITS.maxColumns)) throw new Error("column limit");
    const headers = records[0] || [];
    const blocks = records.slice(0, 20_000).map((row, index) => evidenceBlock(
      row.map((value, column) => `${headers[column] || `column_${column + 1}`}=${value}`).join(" | "),
      index === 0 ? "csv_header" : "csv_row",
      { rowNumber: index + 1, logicalReference: `row:${index + 1}` }
    ));
    const text = records.map((row, index) => `${index + 1}: ${row.join(" | ")}`).join("\n");
    return logicalResult({ strategy: "csv_native_structure", text, blocks, processor: "csv-parse", metadata: { headers, rowCount: records.length, delimiter, encoding: decoded.encoding } });
  } catch {
    throw new DocumentProcessingError({ statusCode: 422, code: DOCUMENT_ERROR_CODES.OFFICE_PARSE_FAILED, message: "The CSV file could not be parsed." });
  }
};
