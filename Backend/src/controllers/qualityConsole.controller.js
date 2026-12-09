import ExcelJS from "exceljs";
import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import mongoose from "mongoose";
import path from "node:path";
import { Worker } from "node:worker_threads";
import Cdqa from "../models/Cdqa.js";
import Cd from "../models/Cd.js";
import User from "../models/User.js";
import QualityConsoleImport from "../models/QualityConsoleImport.js";
import QualityConsoleImportRow from "../models/QualityConsoleImportRow.js";
import { getMonthlyOverview } from "../services/productivity.service.js";
import { logUserActivity } from "../services/userActivity.service.js";
import { getProductivityVisibleUsers } from "../utils/productivityAccess.js";
import { hasPermission } from "../utils/permissions.js";
import { getUtcCalendarMonthRange } from "../utils/recordUpdates.js";
import { buildQualityConsoleStatusSummary } from "../utils/qualityConsoleSummary.js";
import {
  calculateResearchQualityPercentage,
  isResearchKpiDesignation,
} from "../utils/researchKpi.js";
import {
  classifyQualityConsoleMatch,
  escapeRegex,
  getQualityConsolePreview,
  isQualityConsoleParserResponse,
  makeEmailRegex,
  makeLinkedInRegex,
} from "../utils/qualityConsoleImport.js";

const MATCH_BATCH_SIZE = 100;
const REPORT_BATCH_SIZE = 500;
const ORIGINAL_FILES_DIRECTORY = path.resolve("uploads/quality-console");
const REPORT_FIELDS = [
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
const REPORT_TYPE_FILTERS = {
  updated: ["updated"],
  notFound: ["notFound"],
  mismatch: ["mismatch"],
  duplicate: ["duplicate"],
  invalidFailed: ["invalid", "failed"],
};

const MAX_ACTIVE_PARSERS = 2;
let activeParsers = 0;
const parseQueue = [];

const startNextParser = () => {
  if (activeParsers >= MAX_ACTIVE_PARSERS || !parseQueue.length) return;
  const task = parseQueue.shift();
  activeParsers += 1;
  task().then(
    () => {
      activeParsers -= 1;
      startNextParser();
    },
    () => {
      activeParsers -= 1;
      startNextParser();
    },
  );
};

const parseWorkbookInWorker = (buffer) =>
  new Promise((resolve, reject) => {
    parseQueue.push(
      () => {
        const workerPromise = new Promise((complete, fail) => {
          const worker = new Worker(
            new URL("../workers/qualityConsoleParse.worker.js", import.meta.url),
            {
              workerData: { buffer: Uint8Array.from(buffer) },
              execArgv: [],
            },
          );
          let settled = false;
          worker.on("message", (message) => {
            if (settled) return;
            if (!isQualityConsoleParserResponse(message)) return;

            settled = true;
            if (message.error) {
              const error = new Error(message.error.message);
              error.status = message.error.status;
              fail(error);
            } else if (!Array.isArray(message.rows)) {
              const error = new Error(
                "The workbook parser returned an invalid row list. Please retry the upload.",
              );
              error.status = 500;
              fail(error);
            } else {
              complete(message.rows);
            }
          });
          worker.once("error", (error) => {
            settled = true;
            error.status = 500;
            fail(error);
          });
          worker.once("exit", (code) => {
            if (code !== 0 && !settled) {
              const error = new Error(
                `Excel parser worker exited with code ${code}.`,
              );
              error.status = 500;
              fail(error);
            } else if (!settled) {
              const error = new Error(
                "Excel parser worker exited without a result.",
              );
              error.status = 500;
              fail(error);
            }
          });
        });
        return workerPromise.then(resolve, reject);
      },
    );
    startNextParser();
  });

const uploadFileRequired = async (req) => {
  if (!req.file?.buffer) {
    const error = new Error("Choose an .xlsx or .xls file.");
    error.status = 400;
    throw error;
  }
  try {
    return await parseWorkbookInWorker(req.file.buffer);
  } catch (error) {
    if (!error.status) error.status = 500;
    throw error;
  }
};

export const previewQualityConsoleUpload = async (req, res, next) => {
  try {
    const rows = await uploadFileRequired(req);
    return res.json(getQualityConsolePreview(rows));
  } catch (error) {
    return next(error);
  }
};

export const downloadQualityConsoleTemplate = async (_req, res, next) => {
  try {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Quality Console";
    const sheet = workbook.addWorksheet("Quality Data");
    const headers = REPORT_FIELDS.map(([, label]) => label);
    sheet.addRow(headers);
    sheet.addRow(Array(headers.length).fill(""));
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: headers.length },
    };
    sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    sheet.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF4F46E5" },
    };
    sheet.columns = headers.map((header) => ({
      width: Math.min(Math.max(header.length + 3, 16), 32),
    }));
    sheet.getColumn(3).numFmt = "dd-mmm-yy";
    sheet.getColumn(14).numFmt = "dd-mmm-yy";

    const instructions = workbook.addWorksheet("Instructions");
    instructions.addRows([
      ["Quality Console Excel Import Instructions"],
      ["Keep the required column headers in the first worksheet unchanged."],
      ["Enter one CDQA or CD record per row."],
      [
        "Date is required and must exactly match the existing CDQA/CD record's Date. Use a valid Excel date, DD-MMM-YY (for example 21-Oct-26), DD/MM/YYYY, or YYYY-MM-DD. This Date column also controls the month/year filter.",
      ],
      [
        "Audit Date is optional. If provided, it must also be a valid date in one of the formats above.",
      ],
      [
        "Blank or invalid Date values are flagged during preview. Correct them before importing.",
      ],
      [
        "Email Address and LinkedIn Profile Link are required to match an existing record.",
      ],
    ]);
    instructions.getRow(1).font = { bold: true, size: 14 };
    instructions.getColumn(1).width = 110;
    instructions.eachRow((row) => {
      row.alignment = { vertical: "top", wrapText: true };
    });

    const buffer = await workbook.xlsx.writeBuffer();
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="Quality_Console_Import_Template.xlsx"',
    );
    return res.send(Buffer.from(buffer));
  } catch (error) {
    return next(error);
  }
};

const qualityStatusAggregation = (employeeCodes, userIds, dateRange) => {
  const identityFilters = [
    ...(employeeCodes.length
      ? [
          {
            employeeCode: {
              $in: employeeCodes.map(
                (code) => new RegExp(`^\\s*${escapeRegex(code)}\\s*$`, "i"),
              ),
            },
          },
        ]
      : []),
    { uploadedBy: { $in: userIds } },
  ];

  return [
    {
      $match: {
        $or: identityFilters,
        ...(dateRange
          ? {
              date: {
                $gte: dateRange.start,
                $lt: dateRange.end,
              },
            }
          : {}),
      },
    },
    {
      $project: {
        employeeCode: {
          $toUpper: {
            $trim: { input: { $ifNull: ["$employeeCode", ""] } },
          },
        },
        uploadedBy: 1,
        normalizedStatus: {
          $toLower: {
            $trim: { input: { $ifNull: ["$status", ""] } },
          },
        },
      },
    },
    {
      $group: {
        _id: { employeeCode: "$employeeCode", uploadedBy: "$uploadedBy" },
        total: { $sum: 1 },
        qualified: {
          $sum: { $cond: [{ $eq: ["$normalizedStatus", "qualified"] }, 1, 0] },
        },
        disqualified: {
          $sum: {
            $cond: [{ $eq: ["$normalizedStatus", "disqualified"] }, 1, 0],
          },
        },
      },
    },
  ];
};

const parseQualityConsoleMonthRange = ({ month, year }) => {
  if (month == null && year == null) return null;
  if (
    typeof month !== "string" ||
    typeof year !== "string" ||
    !/^\d{1,2}$/.test(month) ||
    !/^\d{4}$/.test(year)
  ) {
    const error = new Error("Provide both a valid month and year.");
    error.status = 400;
    throw error;
  }

  const monthNumber = Number(month);
  const yearNumber = Number(year);
  if (monthNumber < 1 || monthNumber > 12 || yearNumber < 1000) {
    const error = new Error("Provide both a valid month and year.");
    error.status = 400;
    throw error;
  }
  return getUtcCalendarMonthRange(yearNumber, monthNumber);
};

export const getQualityConsoleStatusSummary = async (req, res, next) => {
  try {
    const dateRange = parseQualityConsoleMonthRange(req.query);
    const adminAccess =
      String(req.user?.role?.name || "").toLowerCase() === "admin";
    let users;
    if (adminAccess || hasPermission(req.user, "productivity", "team")) {
      const allUsers = await User.find(
        adminAccess ? {} : { managerId: req.user._id },
      )
        .select("_id name username email employeeCode designation profilePhoto managerId")
        .lean();
      users = getProductivityVisibleUsers(
        allUsers,
        req.user._id,
        adminAccess,
      );
    } else {
      users = [
        {
          _id: req.user._id,
          name: req.user.name,
          username: req.user.username,
          email: req.user.email,
          employeeCode: req.user.employeeCode,
          designation: req.user.designation,
          profilePhoto: req.user.profilePhoto,
        },
      ];
    }

    if (!users.length) return res.json([]);

    const employeeCodes = [
      ...new Set(users.map((user) => String(user.employeeCode || "").trim()).filter(Boolean)),
    ];
    const userIds = users.map((user) => user._id);
    const [cdqaRows, cdRows] = await Promise.all([
      Cdqa.aggregate(
        qualityStatusAggregation(employeeCodes, userIds, dateRange),
      ),
      Cd.aggregate(
        qualityStatusAggregation(employeeCodes, userIds, dateRange),
      ),
    ]);

    const summary = buildQualityConsoleStatusSummary(users, cdqaRows, cdRows);
    if (dateRange) {
      const researchUsers = users.filter((user) =>
        isResearchKpiDesignation(user.designation),
      );
      if (researchUsers.length) {
        const overview = await getMonthlyOverview({
          users: researchUsers,
          month: Number(req.query.month),
          year: Number(req.query.year),
        });
        const reportsByEmployeeId = new Map(
          overview.employeeReports.map((report) => [
            String(report.employeeId),
            report,
          ]),
        );
        for (const employee of summary) {
          if (!isResearchKpiDesignation(employee.designation)) continue;
          const report = reportsByEmployeeId.get(employee.employeeId);
          const overallCDQA = Number(report?.overallCDQA) || 0;
          employee.overallCDQA = overallCDQA;
          employee.overallQualityPercentage =
            calculateResearchQualityPercentage({
              overallCDQA,
              cdqaDisqualified: employee.cdqaDisqualified,
              cdDisqualifiedConverted: employee.cdDisqualifiedConverted,
            });
        }
      }
    }

    return res.json(summary);
  } catch (error) {
    return next(error);
  }
};

const createOutcome = (row, result, reason = "", changedFields = []) => ({
  rowNumber: row.rowNumber,
  result,
  leadType: row.leadType,
  emailAddress: row.emailAddress,
  linkedinProfileLink: row.linkedinProfileLink,
  reason,
  changedFields,
  source: row.source,
});

const incrementSummary = (summary, outcome) => {
  if (outcome.result === "updated") {
    summary.updatedCount += 1;
    if (outcome.leadType === "CDQA") summary.cdqaUpdated += 1;
    if (outcome.leadType === "CD") summary.cdUpdated += 1;
    return;
  }
  if (outcome.result === "notFound") summary.notFoundCount += 1;
  else if (outcome.result === "mismatch") summary.mismatchCount += 1;
  else if (outcome.result === "duplicate") summary.duplicateCount += 1;
  else if (outcome.result === "invalid") summary.invalidCount += 1;
  else if (outcome.result === "failed") summary.failedCount += 1;
};

const persistOutcomes = async (importId, outcomes, summary) => {
  if (!outcomes.length) return;
  for (const outcome of outcomes) incrementSummary(summary, outcome);
  await QualityConsoleImportRow.insertMany(
    outcomes.map((outcome) => ({ importId, ...outcome })),
    { ordered: true },
  );
};

const findMatchingRecords = async (Model, rows) => {
  const filters = rows.flatMap((row) => [
    { emailAddress: makeEmailRegex(row.normalizedEmail) },
    { linkedinProfileLink: makeLinkedInRegex(row.normalizedLinkedIn) },
  ]);
  return Model.find({ $or: filters })
    .select("_id emailAddress linkedinProfileLink date")
    .lean();
};

const bulkUpdateRows = async (Model, rows) => {
  const operations = rows.map(({ document, row }) => ({
    updateOne: {
      filter: { _id: document._id },
      update: { $set: row.update },
    },
  }));
  try {
    await Model.bulkWrite(operations, {
      ordered: false,
      runValidators: true,
    });
    return new Map();
  } catch (error) {
    if (!Array.isArray(error.writeErrors)) {
      throw error;
    }
    const failures = new Map(
      error.writeErrors.map((writeError) => [
        writeError.index,
        writeError.errmsg || writeError.message || "Database update failed.",
      ]),
    );
    if (error.writeConcernErrors?.length || error.writeConcernError) {
      for (let index = 0; index < rows.length; index += 1) {
        if (!failures.has(index)) {
          failures.set(
            index,
            "The database did not confirm the update; verify the record before retrying.",
          );
        }
      }
    }
    return failures;
  }
};

export const importQualityConsoleUpload = async (req, res, next) => {
  let importRecord;
  let summary;
  try {
    const rows = await uploadFileRequired(req);
    const preview = getQualityConsolePreview(rows);
    const uploaderName =
      req.user.name || req.user.username || req.user.email || "Unknown";
    const extension = path.extname(req.file.originalname).toLowerCase();
    const originalFileKey = `${randomUUID()}${extension}`;
    const originalFilePath = path.join(
      ORIGINAL_FILES_DIRECTORY,
      originalFileKey,
    );
    await mkdir(ORIGINAL_FILES_DIRECTORY, { recursive: true });
    await writeFile(originalFilePath, req.file.buffer, { flag: "wx" });
    try {
      importRecord = await QualityConsoleImport.create({
        uploadedBy: req.user._id,
        uploadedByName: uploaderName,
        fileName: req.file.originalname,
        originalFileKey,
        status: "processing",
        totalRows: preview.totalRows,
        cdqaRows: preview.cdqaRows,
        cdRows: preview.cdRows,
        invalidCount: preview.invalidRows,
      });
    } catch (error) {
      await unlink(originalFilePath).catch((cleanupError) => {
        console.error("Could not remove unreferenced Quality Console file:", cleanupError);
      });
      throw error;
    }

    summary = {
      ...preview,
      updatedCount: 0,
      cdqaUpdated: 0,
      cdUpdated: 0,
      notFoundCount: 0,
      mismatchCount: 0,
      duplicateCount: 0,
      invalidCount: 0,
      failedCount: 0,
    };
    const outcomeBuffer = [];
    const flush = async () => {
      if (!outcomeBuffer.length) return;
      const current = outcomeBuffer.splice(0, outcomeBuffer.length);
      await persistOutcomes(importRecord._id, current, summary);
    };

    const seenPairs = new Set();
    const pendingRows = [];
    for (const row of rows) {
      if (row.errors.length) {
        outcomeBuffer.push(
          createOutcome(row, "invalid", row.errors.join(" ")),
        );
      } else {
        const pairKey = [
          row.leadType,
          row.date.toISOString().slice(0, 10),
          row.normalizedEmail,
          row.normalizedLinkedIn,
        ].join("\u0000");
        if (seenPairs.has(pairKey)) {
          outcomeBuffer.push(
            createOutcome(
              row,
              "duplicate",
              "This email and LinkedIn pair appears more than once in the uploaded file.",
            ),
          );
        } else {
          seenPairs.add(pairKey);
          pendingRows.push(row);
        }
      }
      if (outcomeBuffer.length >= REPORT_BATCH_SIZE) await flush();
    }
    await flush();

    for (const leadType of ["CDQA", "CD"]) {
      const Model = leadType === "CDQA" ? Cdqa : Cd;
      const leadRows = pendingRows.filter((row) => row.leadType === leadType);
      for (let offset = 0; offset < leadRows.length; offset += MATCH_BATCH_SIZE) {
        const batch = leadRows.slice(offset, offset + MATCH_BATCH_SIZE);
        let documents;
        try {
          documents = await findMatchingRecords(Model, batch);
        } catch (error) {
          const outcomes = batch.map((row) =>
            createOutcome(
              row,
              "failed",
              `Could not search the ${leadType} collection: ${error.message}`,
            ),
          );
          await persistOutcomes(importRecord._id, outcomes, summary);
          continue;
        }

        const updates = [];
        for (const row of batch) {
          const match = classifyQualityConsoleMatch(row, documents);
          if (match.result === "matched") {
            updates.push({ document: match.document, row });
          } else {
            outcomeBuffer.push(
              createOutcome(row, match.result, match.reason),
            );
          }
        }

        let writeErrors;
        if (updates.length) {
          try {
            writeErrors = await bulkUpdateRows(Model, updates);
          } catch (error) {
            const outcomes = updates.map(({ row }) =>
              createOutcome(
                row,
                "failed",
                `Could not update the ${leadType} record: ${error.message}`,
              ),
            );
            await persistOutcomes(importRecord._id, outcomes, summary);
            await flush();
            continue;
          }
          updates.forEach(({ row }, index) =>
            outcomeBuffer.push(
              writeErrors.has(index)
                ? createOutcome(row, "failed", writeErrors.get(index))
                : createOutcome(row, "updated", "", Object.keys(row.update)),
            ),
          );
        }
        if (outcomeBuffer.length) await flush();
      }
    }

    await importRecord.updateOne({
      $set: {
        status: "completed",
        updatedCount: summary.updatedCount,
        cdqaUpdated: summary.cdqaUpdated,
        cdUpdated: summary.cdUpdated,
        notFoundCount: summary.notFoundCount,
        mismatchCount: summary.mismatchCount,
        duplicateCount: summary.duplicateCount,
        invalidCount: summary.invalidCount,
        failedCount: summary.failedCount,
      },
    });
    await logUserActivity(req, {
      action: "QUALITY_CONSOLE_IMPORT_COMPLETED",
      description: `Quality Console imported ${summary.totalRows} row(s) from ${req.file.originalname}`,
      resource: "qualityConsole",
      resourceId: importRecord._id.toString(),
      metadata: {
        fileName: req.file.originalname,
        ...summary,
      },
    });

    return res.json({
      importId: importRecord._id,
      fileName: req.file.originalname,
      ...summary,
    });
  } catch (error) {
    if (importRecord) {
      await QualityConsoleImport.updateOne(
        { _id: importRecord._id },
        {
          $set: {
            status: "failed",
            ...(summary
              ? {
                  updatedCount: summary.updatedCount,
                  cdqaUpdated: summary.cdqaUpdated,
                  cdUpdated: summary.cdUpdated,
                  notFoundCount: summary.notFoundCount,
                  mismatchCount: summary.mismatchCount,
                  duplicateCount: summary.duplicateCount,
                  invalidCount: summary.invalidCount,
                  failedCount: summary.failedCount,
                }
              : {}),
          },
        },
      ).catch((updateError) => {
        console.error("Could not mark Quality Console import failed:", updateError);
      });
    }
    if (!error.status) error.status = 500;
    return next(error);
  }
};

export const getQualityConsoleImportHistory = async (req, res, next) => {
  try {
    const parseDate = (value, label, inclusiveEnd = false) => {
      if (!value) return null;
      if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        const error = new Error(`${label} must use YYYY-MM-DD format.`);
        error.status = 400;
        throw error;
      }
      const [year, month, day] = value.split("-").map(Number);
      const utcDay = Date.UTC(year, month - 1, day);
      const checkDate = new Date(utcDay);
      if (
        checkDate.getUTCFullYear() !== year ||
        checkDate.getUTCMonth() !== month - 1 ||
        checkDate.getUTCDate() !== day
      ) {
        const error = new Error(`${label} is not a valid date.`);
        error.status = 400;
        throw error;
      }
      const startOfIstDay = utcDay - 5.5 * 60 * 60 * 1000;
      return new Date(
        startOfIstDay + (inclusiveEnd ? 24 * 60 * 60 * 1000 : 0),
      );
    };
    const { from, to } = req.query;
    const createdAt = {};
    const startDate = parseDate(from, "Start date");
    const endDate = parseDate(to, "End date", true);
    if (from && to && from > to) {
      return res.status(400).json({
        message: "Start date must be on or before end date.",
      });
    }
    if (startDate) createdAt.$gte = startDate;
    if (endDate) createdAt.$lt = endDate;
    const query = Object.keys(createdAt).length ? { createdAt } : {};

    const imports = await QualityConsoleImport.find(query)
      .sort({ createdAt: -1 })
      .limit(500)
      .populate("uploadedBy", "name username email")
      .lean();
    return res.json(
      imports.map(({ originalFileKey, ...item }) => ({
        ...item,
        hasOriginalFile: Boolean(originalFileKey),
        uploadedByName:
          item.uploadedBy?.name ||
          item.uploadedBy?.username ||
          item.uploadedBy?.email ||
          item.uploadedByName,
        uploadedBy: item.uploadedBy?._id || item.uploadedBy,
      })),
    );
  } catch (error) {
    return next(error);
  }
};

export const downloadQualityConsoleOriginalFile = async (req, res, next) => {
  try {
    const { importId } = req.params;
    if (!mongoose.isValidObjectId(importId)) {
      return res.status(400).json({ message: "Import ID is invalid." });
    }
    const importRecord = await QualityConsoleImport.findById(importId)
      .select("fileName originalFileKey")
      .lean();
    if (!importRecord) {
      return res.status(404).json({ message: "Import history not found." });
    }
    const { originalFileKey } = importRecord;
    if (
      !originalFileKey ||
      path.basename(originalFileKey) !== originalFileKey ||
      !/^[0-9a-f-]{36}\.xlsx?$/i.test(originalFileKey)
    ) {
      return res.status(404).json({
        message: "The original workbook is not available for this import.",
      });
    }

    const originalFilePath = path.join(
      ORIGINAL_FILES_DIRECTORY,
      originalFileKey,
    );
    const safeFileName = importRecord.fileName.replace(/[\r\n"]/g, "_");
    const fallbackFileName =
      safeFileName.replace(/[^\w.-]+/g, "_") || "quality-console-import.xlsx";
    const encodedFileName = encodeURIComponent(safeFileName).replace(
      /[!'()*]/g,
      (character) =>
        `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
    );
    const mimeType = originalFileKey.toLowerCase().endsWith(".xls")
      ? "application/vnd.ms-excel"
      : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    res.setHeader("Content-Type", mimeType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${fallbackFileName}"; filename*=UTF-8''${encodedFileName}`,
    );
    const fileStream = createReadStream(originalFilePath);
    fileStream.once("error", (error) => {
      if (res.headersSent) return res.destroy(error);
      if (error.code === "ENOENT") {
        return res.status(404).json({
          message: "The original workbook is no longer available.",
        });
      }
      return next(error);
    });
    fileStream.pipe(res);
  } catch (error) {
    return next(error);
  }
};

export const downloadQualityConsoleImportReport = async (req, res, next) => {
  try {
    const { importId, type } = req.params;
    if (!mongoose.isValidObjectId(importId)) {
      return res.status(400).json({ message: "Import ID is invalid." });
    }
    const results = REPORT_TYPE_FILTERS[type];
    if (!results) {
      return res.status(400).json({ message: "Report type is invalid." });
    }
    const importRecord = await QualityConsoleImport.findById(importId).lean();
    if (!importRecord) {
      return res.status(404).json({ message: "Import history not found." });
    }

    const reportName = `${type}-${importRecord.fileName.replace(/[^\w.-]+/g, "_")}.xlsx`;
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${reportName}"`,
    );
    const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
      stream: res,
      useStyles: true,
      useSharedStrings: false,
    });
    const worksheet = workbook.addWorksheet("Import report", {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    worksheet.columns = [
      { header: "Excel Row", key: "rowNumber", width: 12 },
      { header: "Result", key: "result", width: 14 },
      { header: "Reason", key: "reason", width: 70 },
      { header: "Changed Fields", key: "changedFields", width: 35 },
      ...REPORT_FIELDS.map(([key, header]) => ({
        header,
        key: `source_${key}`,
        width: Math.min(35, Math.max(header.length + 3, 18)),
      })),
    ];
    worksheet.getRow(1).font = { bold: true };
    const rows = QualityConsoleImportRow.find({
      importId,
      result: { $in: results },
    })
      .sort({ rowNumber: 1 })
      .lean()
      .cursor();
    for await (const row of rows) {
      worksheet.addRow({
        rowNumber: row.rowNumber,
        result: row.result,
        reason: row.reason,
        changedFields: row.changedFields.join(", "),
        ...Object.fromEntries(
          REPORT_FIELDS.map(([key]) => [
            `source_${key}`,
            row.source?.[key] ?? "",
          ]),
        ),
      }).commit();
    }
    worksheet.commit();
    await workbook.commit();
    return;
  } catch (error) {
    if (res.headersSent) {
      return res.destroy(error);
    }
    return next(error);
  }
};

