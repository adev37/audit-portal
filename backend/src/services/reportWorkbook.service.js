import ExcelJS from "exceljs";

const HEADER_FILL = { type: "pattern", pattern: "solid", fgColor: { argb: "FF155E75" } };
const HEADER_FONT = { color: { argb: "FFFFFFFF" }, bold: true };
const TOTAL_FILL = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
const BORDER = {
  top: { style: "thin", color: { argb: "FFE2E8F0" } },
  left: { style: "thin", color: { argb: "FFE2E8F0" } },
  bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
  right: { style: "thin", color: { argb: "FFE2E8F0" } }
};

export const XLSX_MIME_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const CURRENCY_FORMAT = '"INR" #,##0';
export const DATE_FORMAT = "dd-mmm-yyyy";

export const safeCell = (value) => {
  if (value === null || value === undefined || value === "") return "";
  if (value instanceof Date) return value;
  if (typeof value === "object") return JSON.stringify(value);
  return value;
};

export const toExcelDate = (value) => {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date;
};

export const compactJson = (value) => {
  if (!value) return "";
  if (typeof value === "string") return value;
  return JSON.stringify(value);
};

export const createWorkbook = ({ title, subject }) => {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "AI Audit Report Generator";
  workbook.created = new Date();
  workbook.modified = new Date();
  workbook.properties = {
    title,
    subject,
    company: "AI Audit Report Generator"
  };
  return workbook;
};

const formatCell = (cell, column) => {
  cell.border = BORDER;
  cell.alignment = { vertical: "top", wrapText: true };

  if (column.type === "currency") {
    cell.numFmt = CURRENCY_FORMAT;
  }

  if (column.type === "date") {
    cell.numFmt = DATE_FORMAT;
  }
};

const autoFitColumns = (worksheet, columns) => {
  columns.forEach((column, index) => {
    const excelColumn = worksheet.getColumn(index + 1);
    let maxLength = String(column.header || "").length;

    excelColumn.eachCell({ includeEmpty: true }, (cell) => {
      const value = cell.value instanceof Date ? cell.value.toISOString().slice(0, 10) : String(cell.value || "");
      maxLength = Math.max(maxLength, value.length);
    });

    excelColumn.width = Math.min(Math.max(column.width || maxLength + 2, maxLength + 2, 10), column.maxWidth || 45);
  });
};

const addTotalsRow = (worksheet, columns, rows) => {
  if (!columns.some((column) => column.total)) return;

  const totalRow = {};
  const firstColumn = columns[0]?.key;
  if (firstColumn) totalRow[firstColumn] = "Total";

  columns.forEach((column) => {
    if (column.total) {
      totalRow[column.key] = rows.reduce((total, row) => total + Number(row[column.key] || 0), 0);
    }
  });

  const row = worksheet.addRow(totalRow);
  row.font = { bold: true };
  row.fill = TOTAL_FILL;
  row.eachCell((cell, index) => formatCell(cell, columns[index - 1] || {}));
};

export const addWorksheet = (workbook, name, columns, rows = [], options = {}) => {
  const worksheet = workbook.addWorksheet(name);
  worksheet.views = [{ state: "frozen", ySplit: 1 }];
  worksheet.columns = columns.map((column) => ({
    header: column.header,
    key: column.key,
    width: column.width || 16
  }));

  const headerRow = worksheet.getRow(1);
  headerRow.height = 22;
  headerRow.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = HEADER_FONT;
    cell.alignment = { vertical: "middle", wrapText: true };
    cell.border = BORDER;
  });

  rows.forEach((row) => {
    const worksheetRow = worksheet.addRow(
      columns.reduce((payload, column) => {
        const value = row[column.key];
        payload[column.key] = column.type === "date" ? toExcelDate(value) : safeCell(value);
        return payload;
      }, {})
    );
    worksheetRow.eachCell((cell, index) => formatCell(cell, columns[index - 1] || {}));
  });

  addTotalsRow(worksheet, columns, rows);

  worksheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, worksheet.rowCount), column: columns.length }
  };

  if (options.currencyColumns) {
    options.currencyColumns.forEach((columnNumber) => {
      worksheet.getColumn(columnNumber).numFmt = CURRENCY_FORMAT;
    });
  }

  autoFitColumns(worksheet, columns);
  return worksheet;
};

export const streamWorkbook = async (workbook, res, filename) => {
  res.setHeader("Content-Type", XLSX_MIME_TYPE);
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  await workbook.xlsx.write(res);
  res.end();
};
