import ExcelJS from "exceljs";
import Cdqa from "../models/Cdqa.js";
import Cd from "../models/Cd.js";
import { emitImportCompleted } from "../utils/importNotifications.js";
import {
  getShiftDate,
  stampShiftUploadRecord,
} from "../utils/shiftDate.js";
import { isCallVerifiedMissing } from "../utils/callVerified.js";
import { restrictToUploader } from "../utils/recordAccess.js";

const CDQA_FIELDS = [
  "employeeCode",
  "employeeName",
  "uploadedByName",
  "date",
  "campaign",
  "firstName",
  "lastName",
  "companyName",
  "emailAddress",
  "specificTitle",
  "jobLevel",
  "jobRole",
  "phoneNumber",
  "address1",
  "address2",
  "city",
  "state",
  "zipcode",
  "country",
  "mainIndustry",
  "industry",
  "companyEmployeeCount",
  "employeeSize",
  "exactRevenue",
  "competitors",
  "companyDomain",
  "website",
  "companyLinkedinUrl",
  "linkedinProfileLink",
  "linkedinProfileLinkSN",
  "revenueLink",
  "sicCode",
  "naicsCode",
  "prospectTenure",
  "raComment",
  "addressLink",
  "callNotes",
  "dispositions",
  "note1",
  "note2",
  "note3",
  "call_verified",
];
const HEADER_ALIASES = new Map([
  ["employeesizerange", "employeeSize"],
]);
const DATE_FIELDS = new Set(["date"]);
const EXCEL_DATE_EPOCH = Date.UTC(1899, 11, 30);
const MAX_EXCEL_DATE_SERIAL = 2958465;
const EMPTY_DATE_VALUES = new Set(["na", "n/a", "null", "none", "-", "—"]);
const LOOKUP_CHUNK_SIZE = 1000;
const FIELD_BY_HEADER = new Map(
  CDQA_FIELDS.map((field) => [
    field.toLowerCase().replace(/[^a-z0-9]/g, ""),
    field,
  ]),
);
HEADER_ALIASES.forEach((field, header) => FIELD_BY_HEADER.set(header, field));
const CDQA_CONFIG = {
  Model: Cdqa,
  label: "CDQA",
  notificationType: "cdqa",
  requireCallVerified: true,
};
const CD_CONFIG = {
  Model: Cd,
  label: "CD",
  notificationType: "cd",
  requireCallVerified: false,
};

const normalizeEmail = (value) => String(value ?? "").trim().toLowerCase();
const normalizeLinkedIn = (value) =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\/+$/, "");
const normalizeHeader = (value) =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const excelColumnLabel = (columnNumber) => {
  let label = "";
  let remaining = columnNumber;
  while (remaining > 0) {
    remaining -= 1;
    label = String.fromCharCode(65 + (remaining % 26)) + label;
    remaining = Math.floor(remaining / 26);
  }
  return label;
};
const HEADER_LABELS = new Map([
  ["employeeSize", "Employee Size Range"],
]);
const headerLabel = (field) =>
  HEADER_LABELS.get(field) ||
  field
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([a-zA-Z])([0-9])/g, "$1 $2")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
    .replace(/\bLinkedin\b/g, "LinkedIn")
    .replace(/\bSic\b/g, "SIC")
    .replace(/\bNaics\b/g, "NAICS")
    .replace(/\bRa\b/g, "RA")
    .replace(/\bUrl\b/g, "URL");
const chunk = (items, size) => {
  const chunks = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
};

const readCell = (cell) => {
  const value = cell.value;
  if (value == null) return "";
  if (value instanceof Date) return value;
  if (typeof value === "object") {
    if (value.hyperlink) return value.hyperlink;
    if (value.richText) return value.richText.map((part) => part.text).join("");
    if (value.text != null) return value.text;
    if (value.result != null) return value.result;
    return "";
  }
  return value;
};

const parseDateValue = (raw) => {
  if (raw instanceof Date) return raw;
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw >= 0 && raw <= MAX_EXCEL_DATE_SERIAL
      ? new Date(EXCEL_DATE_EPOCH + raw * 24 * 60 * 60 * 1000)
      : new Date(Number.NaN);
  }

  const value = String(raw).trim();
  if (!value || EMPTY_DATE_VALUES.has(value.toLowerCase())) return null;

  if (/^\d{5}(?:\.\d+)?$/.test(value)) {
    const serial = Number(value);
    if (serial <= MAX_EXCEL_DATE_SERIAL) {
      return new Date(EXCEL_DATE_EPOCH + serial * 24 * 60 * 60 * 1000);
    }
  }

  const dayFirst = value.match(
    /^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})(?:[ T].*)?$/,
  );
  if (dayFirst) {
    const first = Number(dayFirst[1]);
    const second = Number(dayFirst[2]);
    let year = Number(dayFirst[3]);
    if (dayFirst[3].length === 2) year += year < 50 ? 2000 : 1900;
    const day = first > 12 ? first : second > 12 ? second : first;
    const month = first > 12 ? second : second > 12 ? first : second;
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return new Date(Number.NaN);
    }
    return date;
  }

  return new Date(value);
};

const normalizeRecord = (source, { ignoreDate = false } = {}) => {
  const record = {};
  for (const field of CDQA_FIELDS) {
    if (field === "date" && ignoreDate) continue;
    if (source[field] === undefined || source[field] === null) continue;
    const raw = source[field];
    if (DATE_FIELDS.has(field)) {
      const date = parseDateValue(raw);
      if (date === null) continue;
      if (Number.isNaN(date.getTime())) {
        throw new Error(`Invalid date value for ${field}.`);
      }
      record[field] = date;
    } else {
      record[field] = String(raw).trim();
    }
  }
  if (record.emailAddress) {
    record.emailAddress = normalizeEmail(record.emailAddress);
  }
  if (record.linkedinProfileLink) {
    record.linkedinProfileLink = normalizeLinkedIn(record.linkedinProfileLink);
  }
  return record;
};

const findExistingByKeys = async (Model, rows) => {
  const emails = [
    ...new Set(rows.map((row) => row.emailAddress).filter(Boolean)),
  ];
  const linkedinLinks = [
    ...new Set(rows.map((row) => row.linkedinProfileLink).filter(Boolean)),
  ];
  if (!emails.length && !linkedinLinks.length) return [];

  const existingById = new Map();
  for (const part of chunk(emails, LOOKUP_CHUNK_SIZE)) {
    const matches = await Model.find(
      { emailAddress: { $in: part } },
      { emailAddress: 1, linkedinProfileLink: 1, firstName: 1, lastName: 1 },
    ).lean();
    matches.forEach((row) => existingById.set(String(row._id), row));
  }
  for (const part of chunk(linkedinLinks, LOOKUP_CHUNK_SIZE)) {
    const matches = await Model.find(
      { linkedinProfileLink: { $in: part } },
      { emailAddress: 1, linkedinProfileLink: 1, firstName: 1, lastName: 1 },
    ).lean();
    matches.forEach((row) => existingById.set(String(row._id), row));
  }
  return [...existingById.values()];
};

const findDuplicateKeys = (rows, existing) => {
  const existingEmails = new Set(
    existing.map((row) => normalizeEmail(row.emailAddress)).filter(Boolean),
  );
  const existingLinks = new Set(
    existing
      .map((row) => normalizeLinkedIn(row.linkedinProfileLink))
      .filter(Boolean),
  );
  const seenEmails = new Set();
  const seenLinks = new Set();

  return rows.map(({ record, rowNumber }) => {
    const email = normalizeEmail(record.emailAddress);
    const linkedin = normalizeLinkedIn(record.linkedinProfileLink);
    const reasons = [];

    if (email && existingEmails.has(email)) reasons.push("Email already exists");
    if (linkedin && existingLinks.has(linkedin)) {
      reasons.push("LinkedIn profile already exists");
    }
    if (email && seenEmails.has(email)) reasons.push("Email repeats in this file");
    if (linkedin && seenLinks.has(linkedin)) {
      reasons.push("LinkedIn profile repeats in this file");
    }

    if (email) seenEmails.add(email);
    if (linkedin) seenLinks.add(linkedin);

    return {
      rowNumber,
      record,
      duplicate: reasons.length > 0,
      reason: reasons.join("; "),
    };
  });
};

const createRecord = async (config, req, res, next) => {
  try {
    const source = req.body && typeof req.body === "object" ? req.body : {};
    const uploadedAt = new Date();
    const shiftDate = getShiftDate(uploadedAt);
    const record = stampShiftUploadRecord(
      normalizeRecord(source, { ignoreDate: shiftDate !== null }),
      uploadedAt,
      shiftDate,
    );
    record.uploadedByName = getUploaderName(req);
    record.uploadedBy = req.user?._id || null;
    const verified = String(record.call_verified ?? "").trim();
    if (
      config.requireCallVerified &&
      isCallVerifiedMissing(verified)
    ) {
      return res.status(400).json({
        message: "Call Verified is required and cannot be blank, NA, or -.",
      });
    }
    record.call_verified = verified;

    const existing = await findExistingByKeys(config.Model, [{ ...record }]);
    const duplicate = findDuplicateKeys([{ record, rowNumber: null }], existing)[0];
    if (duplicate.duplicate) {
      return res.status(409).json({
        message: `Duplicate ${config.label} record: ${duplicate.reason}.`,
        duplicateFields: {
          emailAddress:
            duplicate.reason.includes("Email") && Boolean(record.emailAddress),
          linkedinProfileLink:
            duplicate.reason.includes("LinkedIn") &&
            Boolean(record.linkedinProfileLink),
        },
      });
    }

    const saved = await new config.Model(record).save({ timestamps: false });
    await publishUploadNotification(req, config, 1);
    return res.status(201).json(saved);
  } catch (error) {
    if (error.message?.startsWith("Invalid date value")) {
      return res.status(400).json({ message: error.message });
    }
    return next(error);
  }
};

const updateRecord = async (config, req, res, next) => {
  try {
    const current = await config.Model.findOne(
      restrictToUploader({ _id: req.params.id }, req.user),
    );
    if (!current) {
      return res
        .status(404)
        .json({ message: `${config.label} record not found.` });
    }

    const source = req.body && typeof req.body === "object" ? req.body : {};
    const record = normalizeRecord({ ...current.toObject(), ...source });
    record.uploadedByName = current.uploadedByName || getUploaderName(req);
    record.uploadedBy = current.uploadedBy || null;
    const verified = String(record.call_verified ?? "").trim();
    if (
      config.requireCallVerified &&
      isCallVerifiedMissing(verified)
    ) {
      return res.status(400).json({
        message: "Call Verified is required and cannot be blank, NA, or -.",
      });
    }
    record.call_verified = verified;

    const existing = await findExistingByKeys(config.Model, [record]);
    const duplicate = findDuplicateKeys(
      [{ record, rowNumber: null }],
      existing.filter((row) => String(row._id) !== String(current._id)),
    )[0];
    if (duplicate.duplicate) {
      return res.status(409).json({
        message: `Duplicate ${config.label} record: ${duplicate.reason}.`,
        duplicateFields: {
          emailAddress:
            duplicate.reason.includes("Email") && Boolean(record.emailAddress),
          linkedinProfileLink:
            duplicate.reason.includes("LinkedIn") &&
            Boolean(record.linkedinProfileLink),
        },
      });
    }

    Object.assign(current, record);
    await current.save();
    return res.json(current);
  } catch (error) {
    if (error.message?.startsWith("Invalid date value")) {
      return res.status(400).json({ message: error.message });
    }
    return next(error);
  }
};

const importExcel = async (config, req, res, next) => {
  if (!req.file?.buffer) {
    return res.status(400).json({ message: "Choose an .xlsx file to import." });
  }
  const uploadedAt = new Date();
  const shiftDate = getShiftDate(uploadedAt);

  let workbook;
  try {
    workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(req.file.buffer);
  } catch (error) {
    return res.status(400).json({
      message: `Could not read the Excel file: ${error.message}`,
    });
  }

  const sheet = workbook.worksheets[0];
  if (!sheet) {
    return res.status(400).json({ message: "The workbook has no worksheets." });
  }

  const columns = [];
  sheet.getRow(1).eachCell({ includeEmpty: false }, (cell, columnNumber) => {
    const field = FIELD_BY_HEADER.get(normalizeHeader(readCell(cell)));
    if (field) columns.push({ columnNumber, field });
  });
  if (!columns.length) {
    return res.status(400).json({
      message: `No recognized ${config.label} column headers were found in the first row.`,
    });
  }
  if (!columns.some(({ field }) => field === "call_verified")) {
    return res.status(400).json({
      message: "The Call Verified column is required in the Excel file.",
    });
  }
  const callVerifiedColumn = columns.reduce(
    (columnNumber, column) =>
      column.field === "call_verified" ? column.columnNumber : columnNumber,
    0,
  );

  const parsedRows = [];
  const invalidRows = [];
  let blankRowCount = 0;
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return;
    const source = {};
    let hasData = false;
    for (const { columnNumber, field } of columns) {
      const value = readCell(row.getCell(columnNumber));
      if (value !== "" && value != null) hasData = true;
      if (value !== "" && value != null) source[field] = value;
    }
    if (!hasData) {
      blankRowCount += 1;
      return;
    }

    try {
      const record = stampShiftUploadRecord(
        normalizeRecord(source, { ignoreDate: shiftDate !== null }),
        uploadedAt,
        shiftDate,
      );
      record.uploadedByName = getUploaderName(req);
      record.uploadedBy = req.user?._id || null;
      const verified = String(record.call_verified ?? "").trim();
      if (
        config.requireCallVerified &&
        isCallVerifiedMissing(verified)
      ) {
        invalidRows.push({
          rowNumber,
          message: `Call Verified is required and cannot be blank, NA, or - (cell ${excelColumnLabel(callVerifiedColumn)}${rowNumber}).`,
        });
        return;
      }
      record.call_verified = verified;
      parsedRows.push({ record, rowNumber });
    } catch (error) {
      invalidRows.push({ rowNumber, message: error.message });
    }
  });

  if (invalidRows.length) {
    return res.status(400).json({
      message: "Some Excel rows contain invalid data.",
      invalidRows,
    });
  }

  try {
    const existing = await findExistingByKeys(
      config.Model,
      parsedRows.map(({ record }) => record),
    );
    const checkedRows = findDuplicateKeys(parsedRows, existing);
    const uniqueRows = checkedRows.filter((row) => !row.duplicate);
    const duplicates = checkedRows
      .filter((row) => row.duplicate)
      .map(({ rowNumber, record, reason }) => ({
        rowNumber,
        firstName: record.firstName || "",
        lastName: record.lastName || "",
        emailAddress: record.emailAddress || "",
        linkedinProfileLink: record.linkedinProfileLink || "",
        reason,
      }));

    if (uniqueRows.length) {
      await config.Model.insertMany(
        uniqueRows.map(({ record }) => record),
        { ordered: true, timestamps: false },
      );
      await publishUploadNotification(req, config, uniqueRows.length);
    }

    return res.json({
      importedCount: uniqueRows.length,
      duplicateCount: duplicates.length,
      blankRowCount,
      duplicates,
    });
  } catch (error) {
    return next(error);
  }
};

const downloadImportTemplate = async (config, req, res, next) => {
  try {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = config.label;
    const sheet = workbook.addWorksheet(`${config.label} Import`);
    sheet.addRow(CDQA_FIELDS.map(headerLabel));
    sheet.addRow(CDQA_FIELDS.map(() => ""));
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    sheet.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF4F46E5" },
    };
    sheet.columns = CDQA_FIELDS.map((field) => ({
      width: Math.min(Math.max(headerLabel(field).length + 3, 16), 32),
    }));
    const uploadedByIndex = CDQA_FIELDS.indexOf("uploadedByName") + 1;
    sheet.getColumn(uploadedByIndex).hidden = true;

    const instructions = workbook.addWorksheet("Instructions");
    instructions.addRows([
      [`${config.label} Excel Import Instructions`],
      ["Use the headers in the first worksheet and enter one record per row."],
      [
        "Date is assigned automatically from the upload time during the 6:30 PM to 3:30 AM Asia/Kolkata shift.",
      ],
      ["Uploaded By Name is assigned automatically from the logged-in user."],
      [
        config.requireCallVerified
          ? "Call Verified is required for every data row; blank, NA, or - values are rejected."
          : "Include the Call Verified column. Its values may be blank or NA.",
      ],
      [
        "Rows with a duplicate Email Address or LinkedIn Profile Link are skipped and reported.",
      ],
    ]);
    instructions.getRow(1).font = { bold: true, size: 14 };
    instructions.getColumn(1).width = 95;

    const buffer = await workbook.xlsx.writeBuffer();
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${config.label}_Import_Template.xlsx"`,
    );
    return res.send(Buffer.from(buffer));
  } catch (error) {
    return next(error);
  }
};

function getUploaderName(req) {
  const user = req.user || {};
  return String(
    user.name || user.fullName || user.employeeName || user.username || user.email || "",
  ).trim();
}

async function publishUploadNotification(req, config, importedCount) {
  const uploaderName = getUploaderName(req) || "A user";
  try {
    await emitImportCompleted(req.app.get("io"), {
      type: config.notificationType,
      uploaderName,
      totalImported: importedCount,
      message: `${uploaderName} uploaded ${importedCount} ${config.label} record${importedCount === 1 ? "" : "s"}.`,
    });
  } catch (error) {
    console.error(`Failed to save ${config.label} upload notification:`, error);
  }
}

export const createCdqa = (req, res, next) =>
  createRecord(CDQA_CONFIG, req, res, next);
export const updateCdqa = (req, res, next) =>
  updateRecord(CDQA_CONFIG, req, res, next);
export const importCdqaExcel = (req, res, next) =>
  importExcel(CDQA_CONFIG, req, res, next);
export const downloadCdqaImportTemplate = (req, res, next) =>
  downloadImportTemplate(CDQA_CONFIG, req, res, next);

export const createCd = (req, res, next) =>
  createRecord(CD_CONFIG, req, res, next);
export const updateCd = (req, res, next) =>
  updateRecord(CD_CONFIG, req, res, next);
export const importCdExcel = (req, res, next) =>
  importExcel(CD_CONFIG, req, res, next);
export const downloadCdImportTemplate = (req, res, next) =>
  downloadImportTemplate(CD_CONFIG, req, res, next);
