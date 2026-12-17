import ExcelJS from "exceljs";
import Abm from "../models/Abm.js";
import { emitImportCompleted } from "../utils/importNotifications.js";
import {
  getShiftDate,
  isEmailMarketingUser,
  stampShiftUploadRecord,
} from "../utils/shiftDate.js";
import {
  getChangedFieldNames,
  isCurrentIstMonth,
  isRecordOwnedBy,
  matchAbmRecords,
  resolveUniqueMatch,
} from "../utils/recordUpdates.js";
import {
  checkAbmDuplicates,
  normalizeAbmDomain,
  normalizeAbmName,
} from "../utils/abmDuplicates.js";
import { resolveUploaderEmployeeCode } from "../utils/uploaderEmployeeCode.js";

const ABM_FIELDS = [
  "companyName",
  "domain",
  "disposition",
  "employeeCode",
  "employeeName",
  "date",
];
const HEADER_FIELDS = new Map([
  ["company", "companyName"],
  ["companyname", "companyName"],
  ["domain", "domain"],
  ["disposition", "disposition"],
  ["employee", "employeeCode"],
  ["employeecode", "employeeCode"],
  ["employeeid", "employeeCode"],
  ["employeename", "employeeName"],
  ["date", "date"],
]);
const normalizeHeader = (value) =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const getUploaderName = (req) => {
  const user = req.user || {};
  return String(
    user.name ||
      user.fullName ||
      user.employeeName ||
      user.username ||
      user.email ||
      "",
  ).trim();
};
const publishUploadNotification = async (req, importedCount) => {
  const uploaderName = getUploaderName(req) || "A user";
  try {
    await emitImportCompleted(req.app.get("io"), {
      type: "abm",
      uploaderName,
      totalImported: importedCount,
      message: `${uploaderName} uploaded ${importedCount} ABM record${importedCount === 1 ? "" : "s"}.`,
    });
  } catch (error) {
    console.error("Failed to save ABM upload notification:", error);
  }
};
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
  return String(value).trim();
};
const parseDateValue = (raw) => {
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
  if (typeof raw === "number") {
    const date = new Date(Date.UTC(1899, 11, 30) + raw * 24 * 60 * 60 * 1000);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const value = String(raw ?? "").trim();
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};
const normalizeRecord = (source, req) => {
  const record = {};
  for (const field of ABM_FIELDS) {
    record[field] =
      field === "date"
        ? parseDateValue(source[field])
        : String(source[field] ?? "").trim();
  }
  if (!record.companyName && !record.domain) {
    throw new Error("Company Name or Domain is required.");
  }
  for (const field of ["disposition", "employeeCode", "employeeName"]) {
    if (!record[field]) throw new Error(`${field} is required.`);
  }
  record.employeeCode = resolveUploaderEmployeeCode(
    record.employeeCode,
    req.user,
  );
  record.companyNameKey = normalizeAbmName(record.companyName);
  record.domain = normalizeAbmDomain(record.domain);
  record.domainKey = record.domain;
  record.uploadedByName = getUploaderName(req);
  record.uploadedBy = req.user?._id || null;
  if (!record.uploadedByName) {
    throw new Error("Could not identify the logged-in user.");
  }
  return record;
};

const findExisting = async (rows) => {
  const names = [
    ...new Set(rows.map((row) => row.companyNameKey).filter(Boolean)),
  ];
  const domains = [...new Set(rows.map((row) => row.domainKey).filter(Boolean))];
  if (!names.length && !domains.length) return [];

  const existingById = new Map();
  for (const part of chunk(names, 1000)) {
    const matches = await Abm.find(
      { companyNameKey: { $in: part } },
      {
        uploadedBy: 1,
        uploadedByName: 1,
        createdAt: 1,
        recordEditHistory: 1,
        companyName: 1,
        companyNameKey: 1,
        domain: 1,
        domainKey: 1,
        disposition: 1,
        employeeCode: 1,
        employeeName: 1,
      },
    ).lean();
    matches.forEach((row) => existingById.set(String(row._id), row));
  }
  for (const part of chunk(domains, 1000)) {
    const matches = await Abm.find(
      { domainKey: { $in: part } },
      {
        uploadedBy: 1,
        uploadedByName: 1,
        createdAt: 1,
        recordEditHistory: 1,
        companyName: 1,
        companyNameKey: 1,
        domain: 1,
        domainKey: 1,
        disposition: 1,
        employeeCode: 1,
        employeeName: 1,
      },
    ).lean();
    matches.forEach((row) => existingById.set(String(row._id), row));
  }
  return [...existingById.values()];
};

const duplicateDetails = ({ rowNumber, record, reason }) => ({
  rowNumber,
  companyName: record.companyName,
  domain: record.domain,
  disposition: record.disposition,
  employeeCode: record.employeeCode,
  employeeName: record.employeeName,
  reason,
});

export const createAbm = async (req, res, next) => {
  try {
    const uploadedAt = new Date();
    const shiftDate = isEmailMarketingUser(req.user)
      ? null
      : getShiftDate(uploadedAt);
    const record = stampShiftUploadRecord(
      normalizeRecord(req.body || {}, req),
      uploadedAt,
      shiftDate,
    );
    const existing = await findExisting([record]);
    const duplicate = checkAbmDuplicates([{ record }], existing)[0];
    if (duplicate.duplicate) {
      return res.status(409).json({
        message: `Duplicate ABM record: ${duplicate.reason}.`,
        duplicate: duplicateDetails(duplicate),
      });
    }
    const saved = await new Abm(record).save({ timestamps: false });
    await publishUploadNotification(req, 1);
    return res.status(201).json(saved);
  } catch (error) {
    if (
      error.status === 400 ||
      error.message?.includes("is required") ||
      error.message === "Company Name or Domain is required." ||
      error.message === "Could not identify the logged-in user."
    ) {
      return res.status(400).json({ message: error.message });
    }
    return next(error);
  }
};

export const updateAbm = async (req, res, next) => {
  try {
    const current = await Abm.findById(req.params.id);
    if (!current) return res.status(404).json({ message: "ABM record not found." });
    if (!isRecordOwnedBy(current, req.user)) {
      return res.status(404).json({ message: "ABM record not found." });
    }
    const editedAt = new Date();
    if (!isCurrentIstMonth(current.createdAt, editedAt)) {
      return res.status(403).json({
        message: "Uploaded records can only be updated during their upload month.",
      });
    }
    const record = normalizeRecord(
      { ...current.toObject(), ...(req.body || {}) },
      req,
    );
    const shiftDate = isEmailMarketingUser(req.user)
      ? null
      : getShiftDate(editedAt);
    if (shiftDate) {
      record.date = new Date(`${shiftDate}T00:00:00.000Z`);
    }
    record.uploadedByName = current.uploadedByName || getUploaderName(req);
    record.uploadedBy = current.uploadedBy || null;
    const existing = await findExisting([record]);
    const duplicate = checkAbmDuplicates(
      [{ record }],
      existing.filter((row) => String(row._id) !== String(current._id)),
    )[0];
    if (duplicate.duplicate) {
      return res.status(409).json({
        message: `Duplicate ABM record: ${duplicate.reason}.`,
        duplicate: duplicateDetails(duplicate),
      });
    }
    const changedFields = getChangedFieldNames(current, record).filter(
      (field) =>
        !["companyNameKey", "domainKey", "uploadedBy", "uploadedByName"].includes(field),
    );
    if (changedFields.length) {
      current.recordEditHistory.push({
        editedBy: req.user?._id || req.user?.id,
        editedByName: getUploaderName(req),
        editedAt,
        changedFields,
      });
    }
    Object.assign(current, record);
    await current.save();
    return res.json(current);
  } catch (error) {
    if (
      error.status === 400 ||
      error.message?.includes("is required") ||
      error.message === "Company Name or Domain is required." ||
      error.message === "Could not identify the logged-in user."
    ) {
      return res.status(400).json({ message: error.message });
    }
    return next(error);
  }
};

export const importAbmExcel = async (req, res, next) => {
  if (!req.file?.buffer) {
    return res.status(400).json({ message: "Choose an .xlsx file to import." });
  }
  const uploadedAt = new Date();
  const shiftDate = isEmailMarketingUser(req.user)
    ? null
    : getShiftDate(uploadedAt);

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(req.file.buffer);
  } catch (error) {
    return res.status(400).json({
      message: `Could not read the Excel file: ${error.message}`,
    });
  }
  const sheet = workbook.worksheets[0];
  if (!sheet) return res.status(400).json({ message: "The workbook has no worksheets." });

  const columns = [];
  sheet.getRow(1).eachCell({ includeEmpty: false }, (cell, columnNumber) => {
    const field = HEADER_FIELDS.get(normalizeHeader(readCell(cell)));
    if (field) columns.push({ field, columnNumber });
  });
  const missingHeaders = [
    ["disposition", "Disposition"],
    ["employeeCode", "Employee Code"],
    ["employeeName", "Employee Name"],
  ].filter(([field]) => !columns.some((column) => column.field === field));
  if (missingHeaders.length) {
    return res.status(400).json({
      message: `Missing required Excel columns: ${missingHeaders.map(([, label]) => label).join(", ")}.`,
    });
  }
  if (
    !columns.some((column) => column.field === "companyName") &&
    !columns.some((column) => column.field === "domain")
  ) {
    return res.status(400).json({
      message: "Include a Company Name column, a Domain column, or both.",
    });
  }

  const parsedRows = [];
  const invalidRows = [];
  let blankRowCount = 0;
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return;
    const source = {};
    for (const { field, columnNumber } of columns) {
      source[field] = readCell(row.getCell(columnNumber));
    }
    if (ABM_FIELDS.every((field) => !String(source[field] ?? "").trim())) {
      blankRowCount += 1;
      return;
    }
    try {
      const normalized = normalizeRecord(source, req);
      parsedRows.push({
        record: stampShiftUploadRecord(normalized, uploadedAt, shiftDate),
        rowNumber,
      });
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
    const existing = await findExisting(parsedRows.map(({ record }) => record));
    const insertRows = [];
    const duplicates = [];
    for (const result of checkAbmDuplicates(parsedRows, existing)) {
      if (result.duplicate) {
        duplicates.push(duplicateDetails({
          rowNumber: result.rowNumber,
          record: result.record,
          reason: result.reason,
        }));
      } else {
        insertRows.push({
          record: result.record,
          rowNumber: result.rowNumber,
        });
      }
    }

    if (insertRows.length) {
      await Abm.insertMany(
        insertRows.map(({ record }) => record),
        { ordered: true, timestamps: false },
      );
      await publishUploadNotification(req, insertRows.length);
    }
    return res.json({
      importedCount: insertRows.length,
      duplicateCount: duplicates.length,
      blankRowCount,
      duplicates,
    });
  } catch (error) {
    return next(error);
  }
};

export const downloadAbmImportTemplate = async (req, res, next) => {
  try {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("ABM Import");
    sheet.addRow([
      "Company Name",
      "Domain",
      "Disposition",
      "Employee Code",
      "Employee Name",
    ]);
    sheet.addRow(["", "", "", "", ""]);
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    sheet.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF4F46E5" },
    };
    sheet.columns = [
      { width: 30 },
      { width: 30 },
      { width: 24 },
      { width: 20 },
      { width: 26 },
    ];
    const instructions = workbook.addWorksheet("Instructions");
    instructions.addRows([
      ["ABM Excel Import Instructions"],
      ["Enter one record per row. Company Name or Domain is required; you may provide either or both."],
      ["Disposition, Employee Code, and Employee Name are required for every row."],
      [
        "Date is assigned automatically from the upload time during the 6:30 PM to 5:00 AM Asia/Kolkata shift.",
      ],
      ["Uploaded By Name is assigned automatically from the logged-in user."],
      ["Company names or domains matching an existing record with the same disposition are skipped as duplicates."],
      ["Edit existing records directly in the table when you are the uploader and have edit permission."],
    ]);
    instructions.getRow(1).font = { bold: true, size: 14 };
    instructions.getColumn(1).width = 110;

    const buffer = await workbook.xlsx.writeBuffer();
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="ABM_Import_Template.xlsx"',
    );
    return res.send(Buffer.from(buffer));
  } catch (error) {
    return next(error);
  }
};
