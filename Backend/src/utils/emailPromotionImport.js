import XLSX from "@e965/xlsx";

export const MAX_EMAIL_PROMOTION_ROWS = 100_000;

const normalizeHeader = (value) =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const cellValue = (value) => {
  if (value == null) return "";
  if (typeof value === "object") {
    if ("result" in value) return cellValue(value.result);
    if (Array.isArray(value.richText)) {
      return value.richText.map((item) => item.text || "").join("");
    }
    if ("text" in value) return value.text;
  }
  return value;
};

const isNonEmptyRow = (row) =>
  Array.isArray(row) &&
  row.some((value) => String(cellValue(value) ?? "").trim() !== "");

const toDateKey = (year, month, day) => {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() + 1 !== month ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
};

const parseDateValue = (value) => {
  const normalized = cellValue(value);
  if (normalized instanceof Date && Number.isFinite(normalized.getTime())) {
    return toDateKey(
      normalized.getUTCFullYear(),
      normalized.getUTCMonth() + 1,
      normalized.getUTCDate(),
    );
  }
  if (typeof normalized === "number" && Number.isFinite(normalized)) {
    const parts = XLSX.SSF.parse_date_code(normalized);
    return parts ? toDateKey(parts.y, parts.m, parts.d) : null;
  }
  if (typeof normalized !== "string") return null;

  const text = normalized.trim();
  const isoDate = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:T.*)?$/.exec(text);
  if (isoDate) {
    return toDateKey(Number(isoDate[1]), Number(isoDate[2]), Number(isoDate[3]));
  }
  const localDate = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text);
  if (localDate) {
    return toDateKey(Number(localDate[3]), Number(localDate[2]), Number(localDate[1]));
  }
  return null;
};

const cellDisplayValue = (value) => {
  const normalized = cellValue(value);
  if (normalized == null) return "";
  if (normalized instanceof Date && Number.isFinite(normalized.getTime())) {
    return normalized.toISOString();
  }
  return String(normalized).trim();
};

export const parseEmailPromotionWorkbook = (buffer, expectedShiftDate) => {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    const error = new Error("The uploaded promotion workbook is empty or invalid.");
    error.status = 400;
    throw error;
  }

  let workbook;
  try {
    workbook = XLSX.read(buffer, {
      type: "buffer",
      cellFormula: false,
      sheetRows: MAX_EMAIL_PROMOTION_ROWS + 2,
    });
  } catch (cause) {
    const error = new Error(
      "Could not read the workbook. Re-save it as a valid .xlsx or .xls file and try again.",
      { cause },
    );
    error.status = 400;
    throw error;
  }

  const firstSheetName = workbook.SheetNames[0];
  const sheet = firstSheetName && workbook.Sheets[firstSheetName];
  if (!sheet) {
    const error = new Error("The workbook has no worksheets.");
    error.status = 400;
    throw error;
  }

  const rows = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: "",
    raw: true,
    blankrows: true,
  });
  if (!Array.isArray(rows) || rows.length < 2) {
    const error = new Error("The workbook must contain a header and promotion rows.");
    error.status = 400;
    throw error;
  }

  const headers = rows[0].map(normalizeHeader);
  const dateIndex = headers.indexOf("date");
  const emailIndex = headers.indexOf("emailaddress");
  if (dateIndex < 0 || emailIndex < 0) {
    const error = new Error(
      "The promotion workbook must include Date and Email Address columns.",
    );
    error.status = 400;
    throw error;
  }

  const dataRows = rows.slice(1);
  if (dataRows.length > MAX_EMAIL_PROMOTION_ROWS) {
    const error = new Error(
      `The workbook exceeds the ${MAX_EMAIL_PROMOTION_ROWS.toLocaleString()} row limit.`,
    );
    error.status = 400;
    throw error;
  }
  const records = [];
  const dateErrors = [];
  const emailErrors = [];
  const seenEmails = new Set();
  dataRows.forEach((row, index) => {
    if (!isNonEmptyRow(row)) return;
    const rowNumber = index + 2;
    const emailAddress = cellDisplayValue(row[emailIndex]).toLowerCase();
    if (!emailAddress) {
      emailErrors.push(`row ${rowNumber} is missing Email Address`);
    } else if (seenEmails.has(emailAddress)) {
      emailErrors.push(`row ${rowNumber} repeats Email Address ${emailAddress}`);
    } else {
      seenEmails.add(emailAddress);
    }

    const date = parseDateValue(row[dateIndex]);
    if (!date) {
      dateErrors.push(`row ${rowNumber} has a missing or invalid Date`);
      return;
    }
    if (date !== expectedShiftDate) {
      dateErrors.push(`row ${rowNumber} has Date ${date}`);
      return;
    }
    records.push({
      rowNumber,
      emailAddress,
      values: rows[0].map((_, columnIndex) =>
        columnIndex === dateIndex
          ? date
          : cellDisplayValue(row[columnIndex]),
      ),
    });
  });
  if (dateErrors.length) {
    const examples = dateErrors.slice(0, 5).join("; ");
    const remaining = dateErrors.length - 5;
    const error = new Error(
      `Every non-empty row must have Date ${expectedShiftDate}, matching the required CDQA shift date (Asia/Kolkata). ${examples}${remaining > 0 ? `; and ${remaining} more row(s)` : ""}.`,
    );
    error.status = 400;
    throw error;
  }
  if (emailErrors.length) {
    const examples = emailErrors.slice(0, 5).join("; ");
    const remaining = emailErrors.length - 5;
    const error = new Error(
      `Every non-empty row must have a unique Email Address within the workbook. ${examples}${remaining > 0 ? `; and ${remaining} more row(s)` : ""}.`,
    );
    error.status = 400;
    throw error;
  }
  if (records.length === 0) {
    const error = new Error("No non-empty promotion rows were found.");
    error.status = 400;
    throw error;
  }

  return {
    columns: rows[0].map((header) => String(cellValue(header) ?? "").trim()),
    records,
    rowCount: records.length,
  };
};
