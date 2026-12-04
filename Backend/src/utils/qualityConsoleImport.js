import XLSX from "@e965/xlsx";

export const MAX_QUALITY_CONSOLE_ROWS = 100_000;

const HEADER_FIELDS = new Map([
  ["employeecode", "employeeCode"],
  ["ra", "ra"],
  ["date", "date"],
  ["campaign", "campaign"],
  ["emailaddress", "emailAddress"],
  ["linkedinprofilelink", "linkedinProfileLink"],
  ["leadtype", "leadType"],
  ["callnotes", "callNotes"],
  ["status", "status"],
  ["primaryreason", "primaryReason"],
  ["qacomment", "qaComment"],
  ["ebbstatus", "ebbStatus"],
  ["auditorname", "auditorName"],
  ["auditdate", "auditDate"],
  ["originalauditedemail", "originalAuditedEmail"],
]);
const REQUIRED_HEADERS = [
  ["employeeCode", "Employee Code"],
  ["ra", "RA"],
  ["date", "Date"],
  ["campaign", "Campaign"],
  ["emailAddress", "Email Address"],
  ["linkedinProfileLink", "LinkedIn Profile Link"],
  ["leadType", "Lead Type"],
  ["callNotes", "Call Notes"],
  ["status", "Status"],
  ["primaryReason", "Primary Reason"],
  ["qaComment", "QA Comment"],
  ["ebbStatus", "EBB Status"],
  ["auditorName", "Auditor Name"],
  ["auditDate", "Audit Date"],
  ["originalAuditedEmail", "Original Audited Email"],
];

const QUALITY_FIELDS = [
  "callNotes",
  "status",
  "primaryReason",
  "qaComment",
  "ebbStatus",
  "auditorName",
  "auditDate",
  "originalAuditedEmail",
];

const normalizeHeader = (value) =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const cellValue = (value) => {
  if (value == null) return "";
  if (value instanceof Date) return value;
  if (typeof value === "object") {
    if ("result" in value) return cellValue(value.result);
    if (Array.isArray(value.richText)) {
      return value.richText.map((item) => item.text || "").join("");
    }
    if ("text" in value) return value.text;
  }
  return value;
};

const cellText = (value) => {
  const resolved = cellValue(value);
  if (resolved instanceof Date) return resolved.toISOString().slice(0, 10);
  return String(resolved ?? "").trim();
};

const parseDate = (value) => {
  const resolved = cellValue(value);
  if (resolved === "") return { blank: true, value: null };
  if (resolved instanceof Date && !Number.isNaN(resolved.getTime())) {
    return {
      blank: false,
      value: new Date(
        Date.UTC(
          resolved.getUTCFullYear(),
          resolved.getUTCMonth(),
          resolved.getUTCDate(),
        ),
      ),
    };
  }
  if (typeof resolved === "number") {
    const parts = XLSX.SSF.parse_date_code(resolved);
    if (parts) {
      return {
        blank: false,
        value: new Date(
          Date.UTC(parts.y, parts.m - 1, parts.d, parts.H, parts.M, parts.S),
        ),
      };
    }
    return { blank: false, value: null };
  }
  const text = String(resolved).trim();
  const isoDate = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text);
  if (isoDate) {
    const [, year, month, day] = isoDate.map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    ) {
      return { blank: false, value: date };
    }
    return { blank: false, value: null };
  }
  const date = new Date(text);
  return {
    blank: false,
    value: Number.isNaN(date.getTime()) ? null : date,
  };
};

export const normalizeEmailAddress = (value) =>
  String(value ?? "").trim().toLowerCase();

export const normalizeLinkedInProfileLink = (value) =>
  String(value ?? "")
    .trim()
    .replace(/[?#].*$/, "")
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .replace(/\/+$/, "")
    .toLowerCase();

const isValidLinkedInProfileLink = (value) =>
  /^(?:[a-z0-9-]+\.)*linkedin\.com\/.+$/.test(
    normalizeLinkedInProfileLink(value),
  );

export const escapeRegex = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const buildQualityConsoleRows = (buffer) => {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    const error = new Error("The uploaded workbook is empty or invalid.");
    error.status = 400;
    throw error;
  }

  let workbook;
  try {
    workbook = XLSX.read(buffer, {
      type: "buffer",
      cellDates: true,
      cellFormula: false,
      sheetRows: MAX_QUALITY_CONSOLE_ROWS + 2,
    });
  } catch (cause) {
    const error = new Error(
      "Could not read the workbook. Re-save it as a valid .xlsx or .xls file and try again.",
      { cause },
    );
    error.status = 400;
    throw error;
  }
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    const error = new Error("The workbook has no worksheets.");
    error.status = 400;
    throw error;
  }

  let sheetRows;
  try {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) throw new Error("The first worksheet is missing.");
    sheetRows = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      defval: "",
      raw: true,
      blankrows: true,
    });
  } catch (cause) {
    const error = new Error(
      "Could not read the first worksheet. Check that the workbook is not damaged or password-protected.",
      { cause },
    );
    error.status = 400;
    throw error;
  }
  if (!Array.isArray(sheetRows)) {
    const error = new Error("Could not read rows from the first worksheet.");
    error.status = 400;
    throw error;
  }
  if (!sheetRows.length) {
    const error = new Error("The worksheet is empty.");
    error.status = 400;
    throw error;
  }

  const headerIndexes = new Map();
  const headers = Array.isArray(sheetRows[0]) ? sheetRows[0] : [];
  headers.forEach((header, index) => {
    const field = HEADER_FIELDS.get(normalizeHeader(cellText(header)));
    if (field && !headerIndexes.has(field)) headerIndexes.set(field, index);
  });
  const missingHeaders = REQUIRED_HEADERS.filter(
    ([field]) => !headerIndexes.has(field),
  );
  if (missingHeaders.length) {
    const error = new Error(
      `Missing required column(s): ${missingHeaders.map(([, label]) => label).join(", ")}.`,
    );
    error.status = 400;
    throw error;
  }

  const worksheetRows = sheetRows.slice(1);
  if (worksheetRows.length > MAX_QUALITY_CONSOLE_ROWS) {
    const error = new Error(
      `The worksheet exceeds the ${MAX_QUALITY_CONSOLE_ROWS.toLocaleString()} row limit.`,
    );
    error.status = 400;
    throw error;
  }

  const rows = [];
  worksheetRows.forEach((rowCells, index) => {
    const cells = Array.isArray(rowCells) ? rowCells : [];
    const source = {};
    for (const [field, columnIndex] of headerIndexes) {
      source[field] = cellValue(cells[columnIndex]);
    }
    if (!Object.values(source).some((value) => cellText(value) !== "")) return;

    const leadType = cellText(source.leadType).toUpperCase();
    const emailAddress = cellText(source.emailAddress);
    const linkedinProfileLink = cellText(source.linkedinProfileLink);
    const rowData = Object.fromEntries(
      Object.entries(source).map(([field, value]) => [field, cellText(value)]),
    );
    const errors = [];
    if (!["CDQA", "CD"].includes(leadType)) {
      errors.push("Lead Type must be CDQA or CD.");
    }
    if (!emailAddress) errors.push("Email Address is required.");
    if (!linkedinProfileLink) errors.push("LinkedIn Profile Link is required.");
    if (
      emailAddress &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
        normalizeEmailAddress(emailAddress),
      )
    ) {
      errors.push("Email Address must be valid.");
    }
    if (
      linkedinProfileLink &&
      !isValidLinkedInProfileLink(linkedinProfileLink)
    ) {
      errors.push("LinkedIn Profile Link must be valid.");
    }
    if (
      !QUALITY_FIELDS.some(
        (field) =>
          field !== "auditDate" && cellText(source[field]) !== "",
      ) &&
      !cellText(source.auditDate)
    ) {
      errors.push("At least one quality field must contain a value.");
    }

    let update = {};
    for (const field of QUALITY_FIELDS) {
      const value = source[field];
      if (field === "auditDate") {
        const parsed = parseDate(value);
        if (!parsed.blank && !parsed.value) {
          errors.push("Audit Date must contain a valid date.");
        } else if (!parsed.blank) {
          update.auditDate = parsed.value;
        }
      } else {
        const text = cellText(value);
        if (text) update[field] = text;
      }
    }

    rows.push({
      rowNumber: index + 2,
      leadType,
      emailAddress,
      linkedinProfileLink,
      normalizedEmail: normalizeEmailAddress(emailAddress),
      normalizedLinkedIn: normalizeLinkedInProfileLink(linkedinProfileLink),
      update,
      errors: [...new Set(errors)],
      source: rowData,
    });
  });

  return rows;
};

export const getQualityConsolePreview = (rows) => {
  if (!Array.isArray(rows)) {
    throw new TypeError("Workbook parser did not return a valid row list.");
  }
  return {
    totalRows: rows.length,
    cdqaRows: rows.filter((row) => row.leadType === "CDQA").length,
    cdRows: rows.filter((row) => row.leadType === "CD").length,
    invalidRows: rows.filter((row) => row.errors.length > 0).length,
    invalidDetails: rows
      .filter((row) => row.errors.length)
      .slice(0, 100)
      .map(({ rowNumber, errors }) => ({ rowNumber, reason: errors.join(" ") })),
  };
};

export const isQualityConsoleParserResponse = (message) =>
  message?.type === "quality-console-parse-result" ||
  Boolean(
    message &&
      typeof message === "object" &&
      message.type == null &&
      (Array.isArray(message.rows) || message.error),
  );

export const makeEmailRegex = (normalizedEmail) =>
  new RegExp(`^\\s*${escapeRegex(normalizedEmail)}\\s*$`, "i");

export const makeLinkedInRegex = (normalizedLinkedIn) => {
  const parts = normalizedLinkedIn.split("/");
  const host = parts.shift();
  const path = parts.join("/");
  const hostPattern =
    host === "linkedin.com"
      ? "(?:www\\.)?linkedin\\.com"
      : escapeRegex(host);
  const pathPattern = path ? `/${escapeRegex(path)}` : "";
  return new RegExp(
    `^\\s*(?:(?:https?:)?\\/\\/)?${hostPattern}${pathPattern}\\/?(?:[?#].*)?\\s*$`,
    "i",
  );
};

export const classifyQualityConsoleMatch = (row, documents) => {
  const emailMatches = documents.filter(
    (document) =>
      normalizeEmailAddress(document.emailAddress) === row.normalizedEmail,
  );
  const linkedinMatches = documents.filter(
    (document) =>
      normalizeLinkedInProfileLink(document.linkedinProfileLink) ===
      row.normalizedLinkedIn,
  );
  const emailIds = new Set(emailMatches.map((document) => String(document._id)));
  const linkedinIds = new Set(
    linkedinMatches.map((document) => String(document._id)),
  );
  const intersection = emailMatches.filter((document) =>
    linkedinIds.has(String(document._id)),
  );

  if (emailIds.size > 1 || linkedinIds.size > 1 || intersection.length > 1) {
    return {
      result: "duplicate",
      reason:
        "Multiple database records match the supplied email address or LinkedIn profile link.",
    };
  }
  if (
    emailMatches.length === 1 &&
    linkedinMatches.length === 1 &&
    String(emailMatches[0]._id) === String(linkedinMatches[0]._id)
  ) {
    return { result: "matched", document: emailMatches[0] };
  }
  if (emailMatches.length || linkedinMatches.length) {
    return {
      result: "mismatch",
      reason:
        "Email Address and LinkedIn Profile Link do not identify the same record; manual review is required.",
    };
  }
  return {
    result: "notFound",
    reason: "No record matches both Email Address and LinkedIn Profile Link.",
  };
};
