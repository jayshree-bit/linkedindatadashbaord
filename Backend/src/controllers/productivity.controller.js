import ExcelJS from "exceljs";
import XLSX from "@e965/xlsx";
import { createHash, randomUUID } from "node:crypto";
import { access, mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import mongoose from "mongoose";
import path from "node:path";
import EmailMarketingEvidence from "../models/EmailMarketingEvidence.js";
import EmailPromotionImport from "../models/EmailPromotionImport.js";
import EmailPromotionRecord from "../models/EmailPromotionRecord.js";
import ProductivityMonthlyApproval from "../models/ProductivityMonthlyApproval.js";
import ProductivityMonthlyAdjustment from "../models/ProductivityMonthlyAdjustment.js";
import ProductivityMonthlyScore from "../models/ProductivityMonthlyScore.js";
import ProductivityPointSetting from "../models/ProductivityPointSetting.js";
import SmeAdhocTask from "../models/SmeAdhocTask.js";
import ProductivityAttendanceRecord from "../models/ProductivityAttendanceRecord.js";
import QualityNewsletterHandoff from "../models/QualityNewsletterHandoff.js";
import User from "../models/User.js";
import * as productivity from "../services/productivity.service.js";
import * as productivityScores from "../services/productivityScore.service.js";
import { hasPermission } from "../utils/permissions.js";
import {
  getAttendanceBonus,
  getAttendanceDayUnits,
} from "../utils/attendance.js";
import { getMonthLifecycle } from "../utils/productivityReview.js";
import { getProductivityVisibleUsers } from "../utils/productivityAccess.js";
import { parseAttendanceCsv } from "../utils/attendanceImport.js";
import { emitAdjustmentNotification } from "../utils/adjustmentNotifications.js";
import {
  isResearchDesignation,
  isResearchKpiDesignation,
} from "../utils/researchKpi.js";
import {
  calculateSmeDeliveryPercentage,
  isEligibleSmeTeamMember,
  isSmeDesignation,
} from "../utils/smeKpi.js";
import {
  calculateIncentivePoints,
  getCompletedMonths,
} from "../utils/productivityIncentive.js";
import { calculateMonthlyScore } from "../utils/productivityScore.js";
import {
  getDefaultPointSetting,
  resolvePointSetting,
  validatePointSetting,
} from "../utils/productivityPointSettings.js";
import { SME_TASK_UPLOAD_DIRECTORY } from "../middleware/smeTaskUpload.js";
import { isEmailMarketingDesignation } from "../utils/emailMarketing.js";
import {
  createEvidenceStorageKey,
  EMAIL_MARKETING_EVIDENCE_DIRECTORY,
} from "../middleware/emailMarketingUpload.js";
import { parseEmailPromotionWorkbook } from "../utils/emailPromotionImport.js";

const isAdmin = (user) =>
  String(user?.role?.name || "").toLowerCase() === "admin";
const hasTeamAccess = (user) =>
  hasPermission(user, "productivity", "team");
const hasPointSettingsAccess = (user) =>
  isAdmin(user) ||
  hasPermission(user, "productivity", "edit") ||
  hasTeamAccess(user);

const saveEmailPromotionRecords = async ({
  importId,
  employeeId,
  month,
  year,
  shiftDate,
  records,
}) => {
  for (let offset = 0; offset < records.length; offset += 1000) {
    await EmailPromotionRecord.insertMany(
      records.slice(offset, offset + 1000).map((promotionRecord) => ({
        importId,
        employeeId,
        month,
        year,
        shiftDate: promotionRecord.shiftDate || shiftDate,
        rowNumber: promotionRecord.rowNumber,
        emailAddress: promotionRecord.emailAddress,
        values: promotionRecord.values,
      })),
    );
  }
};

const withErrorHandling = (handler) => async (req, res, next) => {
  try {
    await handler(req, res);
  } catch (error) {
    if (error.code === 11000) error.status = 409;
    next(error);
  }
};

const readMonthYear = (req) => {
  const parts = productivity.getIstParts(new Date());
  const month = Number(req.query.month ?? parts.month);
  const year = Number(req.query.year ?? parts.year);
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    const error = new Error("Month must be a number from 1 to 12.");
    error.status = 400;
    throw error;
  }
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    const error = new Error("Year must be between 2000 and 2100.");
    error.status = 400;
    throw error;
  }
  return { month, year };
};

const parseMonthYear = (monthValue, yearValue) => {
  const month = Number(monthValue);
  const year = Number(yearValue);
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    const error = new Error("Month must be a number from 1 to 12.");
    error.status = 400;
    throw error;
  }
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    const error = new Error("Year must be between 2000 and 2100.");
    error.status = 400;
    throw error;
  }
  return { month, year };
};

const getEmailMarketingUsers = async (req, employeeId) => {
  if (!hasTeamAccess(req.user)) {
    if (!isEmailMarketingDesignation(req.user.designation)) {
      const error = new Error("Email Marketing access is required.");
      error.status = 403;
      throw error;
    }
    if (employeeId && String(employeeId) !== String(req.user._id)) {
      const error = new Error("You can only view your own Email Marketing data.");
      error.status = 403;
      throw error;
    }
    return [req.user];
  }

  const users = await visibleUsers(req, employeeId);
  return users.filter((user) =>
    isEmailMarketingDesignation(user.designation),
  );
};

const getEmailMarketingUploadTarget = async (req, employeeId) => {
  if (
    isEmailMarketingDesignation(req.user.designation) &&
    (!employeeId || String(employeeId) === String(req.user._id))
  ) {
    return req.user;
  }
  if (!hasTeamAccess(req.user) || !employeeId) {
    const error = new Error("Select an Email Marketing employee to upload for.");
    error.status = 403;
    throw error;
  }
  const [employee] = await visibleUsers(req, employeeId);
  if (!isEmailMarketingDesignation(employee.designation)) {
    const error = new Error("Promotion workbooks are only available for Email Marketing employees.");
    error.status = 400;
    throw error;
  }
  return employee;
};

const visibleUsers = async (req, employeeId) => {
  if (!hasTeamAccess(req.user)) {
    return [req.user];
  }
  const adminAccess = isAdmin(req.user);
  const allUsers = await productivity.listProductivityUsers(
    adminAccess ? undefined : req.user._id,
  );
  const users = getProductivityVisibleUsers(
    allUsers,
    req.user._id,
    adminAccess,
  );
  if (employeeId) {
    if (!mongoose.isValidObjectId(employeeId)) {
      const error = new Error("Employee ID is invalid.");
      error.status = 400;
      throw error;
    }
    const selected = users.find((user) => String(user._id) === employeeId);
    if (!selected) {
      const error = new Error("Employee is not assigned to this manager or does not exist.");
      error.status = adminAccess ? 404 : 403;
      throw error;
    }
    return [selected];
  }
  return users;
};

const parseFilterValues = (value) => {
  const values = Array.isArray(value) ? value : String(value || "").split(",");
  return [...new Set(values.map((item) => String(item).trim()).filter(Boolean))];
};

const exportUsers = async (req) => {
  let users = await visibleUsers(req);
  const employeeIds = parseFilterValues(
    req.query.employeeIds || req.query.employeeId,
  );
  if (employeeIds.length) {
    if (employeeIds.some((id) => !mongoose.isValidObjectId(id))) {
      const error = new Error("An employee filter contains an invalid ID.");
      error.status = 400;
      throw error;
    }
    const visibleIds = new Set(users.map((user) => String(user._id)));
    const inaccessibleIds = employeeIds.filter((id) => !visibleIds.has(id));
    if (inaccessibleIds.length) {
      const error = new Error("One or more selected employees are not available.");
      error.status = isAdmin(req.user) ? 404 : 403;
      throw error;
    }
    const selectedIds = new Set(employeeIds);
    users = users.filter((user) => selectedIds.has(String(user._id)));
  }

  const departments = parseFilterValues(req.query.departments);
  const designations = parseFilterValues(req.query.designations);
  return users.filter(
    (user) =>
      (!departments.length || departments.includes(user.department || "")) &&
      (!designations.length || designations.includes(user.designation || "")),
  );
};

const getScoreExportContext = async (req) => {
  const { month, year } = readMonthYear(req);
  const users = await exportUsers(req);
  const report = await productivity.getMonthlyOverview({
    users,
    month,
    year,
  });
  const scores = await productivityScores.refreshMonthlyProductivityScores({
    users,
    month,
    year,
  });
  const scoreByEmployeeId = new Map(
    scores.map((score) => [String(score.employeeId), score]),
  );
  const missingScoreEmployee = report.employeeReports.find(
    (employee) => !scoreByEmployeeId.has(employee.employeeId),
  );
  if (missingScoreEmployee) {
    const error = new Error(
      `Could not calculate the monthly score for ${missingScoreEmployee.employeeName}.`,
    );
    error.status = 500;
    throw error;
  }
  return { month, year, report, scoreByEmployeeId };
};

const getTenureLabel = (score) =>
  score.tenureYears == null || score.tenureMonths == null
    ? "Not available"
    : (score.tenureYears + score.tenureMonths / 12).toFixed(1);

const styleReportSheet = (sheet) => {
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0EA5E9" },
  };
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: sheet.columnCount },
  };
  sheet.columns.forEach((column) => {
    const maxContentLength = column.values
      .slice(1)
      .reduce(
        (width, value) =>
          Math.max(width, value == null ? 0 : String(value).length),
        0,
      );
    column.width = Math.min(
      Math.max(maxContentLength, String(column.header || "").length, 12) + 2,
      32,
    );
  });
};

const createDesignationWorksheet = (workbook, designation, usedNames) => {
  const baseName =
    String(designation || "Designation not set")
      .replace(/[\\/*?:\[\]]/g, " ")
      .trim()
      .slice(0, 31) || "Designation";
  let name = baseName;
  let suffix = 2;
  while (usedNames.has(name.toLowerCase())) {
    const suffixText = ` ${suffix}`;
    name = `${baseName.slice(0, 31 - suffixText.length)}${suffixText}`;
    suffix += 1;
  }
  usedNames.add(name.toLowerCase());
  return workbook.addWorksheet(name);
};

const finishReportDownload = async (workbook, res, filename) => {
  const buffer = await workbook.xlsx.writeBuffer();
  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(Buffer.from(buffer));
};

const validateTargetInput = (body, { requireEmployee = true } = {}) => {
  const integer = (field, minimum, maximum = Number.MAX_SAFE_INTEGER) => {
    const value = Number(body[field]);
    if (!Number.isInteger(value) || value < minimum || value > maximum) {
      const error = new Error(`${field} must be a whole number between ${minimum} and ${maximum}.`);
      error.status = 400;
      throw error;
    }
    return value;
  };
  if (
    (requireEmployee && !mongoose.isValidObjectId(body.employeeId)) ||
    (body.employeeId && !mongoose.isValidObjectId(body.employeeId))
  ) {
    const error = new Error("A valid employee is required.");
    error.status = 400;
    throw error;
  }
  return {
    ...(body.employeeId ? { employeeId: body.employeeId } : {}),
    month: integer("month", 1, 12),
    year: integer("year", 2000, 2100),
    monthlyTarget: integer("monthlyTarget", 0),
    ...(body.emailPromotionTarget == null || body.emailPromotionTarget === ""
      ? {}
      : { emailPromotionTarget: integer("emailPromotionTarget", 0) }),
    workingDaysExceptPaidLeaves: integer("workingDaysExceptPaidLeaves", 0),
    companyHolidays: integer("companyHolidays", 0),
  };
};

export const overview = withErrorHandling(async (req, res) => {
  const { month, year } = readMonthYear(req);
  const users = await visibleUsers(req, req.query.employeeId);
  const result = await productivity.getMonthlyOverview({
    users,
    month,
    year,
    employeeId: users.length === 1 ? String(users[0]._id) : undefined,
  });
  if (req.query.includeEdits === "true") {
    result.recordEdits = await productivity.getMonthlyRecordEdits({
      users,
      month,
      year,
    });
  }
  res.json(result);
});

export const targets = withErrorHandling(async (req, res) => {
  const month = req.query.month ? Number(req.query.month) : undefined;
  const year = req.query.year ? Number(req.query.year) : undefined;
  if (month !== undefined && (!Number.isInteger(month) || month < 1 || month > 12)) {
    return res.status(400).json({ message: "Month must be a number from 1 to 12." });
  }
  if (year !== undefined && (!Number.isInteger(year) || year < 2000 || year > 2100)) {
    return res.status(400).json({ message: "Year must be between 2000 and 2100." });
  }
  const users = await visibleUsers(req, req.query.employeeId);
  const result = await productivity.getMonthlyTargets({ users, month, year });
  res.json(result);
});

export const employees = withErrorHandling(async (req, res) => {
  if (!hasTeamAccess(req.user)) {
    return res.status(403).json({ message: "Team employee access is restricted." });
  }
  res.json(await visibleUsers(req));
});

export const getProductivityPointSettings = withErrorHandling(
  async (req, res) => {
    if (!hasPointSettingsAccess(req.user)) {
      const error = new Error("Productivity edit access is required.");
      error.status = 403;
      throw error;
    }
    const designations = User.schema
      .path("designation")
      .enumValues.filter(Boolean);
    const savedSettings = await ProductivityPointSetting.find({
      designation: { $in: designations },
    }).lean();
    const savedByDesignation = new Map(
      savedSettings.map((setting) => [setting.designation, setting]),
    );
    res.json({
      settings: designations.map((designation) => {
        const defaults = getDefaultPointSetting(designation);
        const saved = savedByDesignation.get(designation);
        return {
          ...defaults,
          ...(saved
            ? {
                kpiPoints: {
                  ...defaults.kpiPoints,
                  ...saved.kpiPoints,
                },
                incentivePoints: {
                  ...defaults.incentivePoints,
                  ...saved.incentivePoints,
                },
                updatedAt: saved.updatedAt,
                customized: true,
              }
            : { customized: false }),
        };
      }),
    });
  },
);

export const saveProductivityPointSettings = withErrorHandling(
  async (req, res) => {
    if (!hasPointSettingsAccess(req.user)) {
      const error = new Error("Productivity edit access is required.");
      error.status = 403;
      throw error;
    }
    const designation = String(req.body?.designation || "").trim();
    const allowedDesignations = User.schema
      .path("designation")
      .enumValues.filter(Boolean);
    if (!allowedDesignations.includes(designation)) {
      const error = new Error("Select a valid employee designation.");
      error.status = 400;
      throw error;
    }
    const setting = validatePointSetting(designation, req.body);
    const saved = await ProductivityPointSetting.findOneAndUpdate(
      { designation },
      {
        $set: {
          kpiPoints: setting.kpiPoints,
          incentivePoints: setting.incentivePoints,
          updatedBy: req.user._id,
        },
        $setOnInsert: { designation },
      },
      { new: true, upsert: true, runValidators: true },
    ).lean();
    res.json({
      setting: {
        ...setting,
        customized: true,
        updatedAt: saved.updatedAt,
      },
    });
  },
);

const readPreviewMetric = (metrics, key, { max = Infinity, defaultValue = 0 } = {}) => {
  const raw = metrics[key];
  const value = raw == null || raw === "" ? defaultValue : Number(raw);
  if (!Number.isFinite(value) || value < 0 || value > max) {
    const error = new Error(`${key} must be a number from 0 to ${max}.`);
    error.status = 400;
    throw error;
  }
  return value;
};

export const previewProductivityPointSettings = withErrorHandling(
  async (req, res) => {
    if (!hasPointSettingsAccess(req.user)) {
      const error = new Error("Productivity edit access is required.");
      error.status = 403;
      throw error;
    }
    const designation = String(req.body?.designation || "").trim();
    const allowedDesignations = User.schema
      .path("designation")
      .enumValues.filter(Boolean);
    if (!allowedDesignations.includes(designation)) {
      const error = new Error("Select a valid employee designation.");
      error.status = 400;
      throw error;
    }
    const pointSetting = validatePointSetting(designation, req.body);
    const metrics = req.body?.metrics;
    if (!metrics || typeof metrics !== "object" || Array.isArray(metrics)) {
      const error = new Error("Preview metrics are required.");
      error.status = 400;
      throw error;
    }
    const managerPoints = readPreviewMetric(metrics, "managerPoints", {
      max: pointSetting.kpiPoints.manager ?? 0,
    });
    const learningPoints = readPreviewMetric(metrics, "learningPoints", {
      max: pointSetting.kpiPoints.learning ?? 0,
    });
    const qualityPercentage = readPreviewMetric(
      metrics,
      "qualityPercentage",
      { max: 100 },
    );
    const attendancePercentage = readPreviewMetric(
      metrics,
      "attendancePercentage",
      { max: 100 },
    );
    const monthlyTarget = readPreviewMetric(metrics, "monthlyTarget");
    const cdqaCount = readPreviewMetric(metrics, "cdqaCount");
    const emailPromotionTarget = readPreviewMetric(
      metrics,
      "emailPromotionTarget",
    );
    const emailPromotionCount = readPreviewMetric(
      metrics,
      "emailPromotionCount",
    );
    const supervisionPoints = readPreviewMetric(metrics, "supervisionPoints", {
      max: 10,
    });
    const deliveryKpiPoints = readPreviewMetric(
      metrics,
      "deliveryKpiPoints",
      { max: 6 },
    );
    const adhocTaskPoints = readPreviewMetric(metrics, "adhocTaskPoints", {
      max: 8,
    });
    const deliveryIncentivePoints = readPreviewMetric(
      metrics,
      "deliveryIncentivePoints",
      { max: 8 },
    );
    const score = calculateMonthlyScore({
      designation,
      cdqaCount,
      monthlyTarget,
      emailPromotionCount,
      emailPromotionTarget,
      qualityPercentage,
      attendancePercentage,
      attendancePoints: attendancePercentage >= 90 ? 1 : 0,
      managerPoints,
      learningPoints,
      supervisionPoints,
      deliveryKpiPoints,
      adhocTaskPoints,
      pointSetting,
    });
    const incentive = calculateIncentivePoints({
      designation,
      productivityPercentage: score.productivityPercentage,
      emailPromotionPercentage: score.emailPromotionPercentage,
      qualityPercentage,
      attendancePercentage,
      supervisionPercentage: supervisionPoints * 10,
      deliveryIncentivePoints,
      pointSetting,
    });
    const kpiCategories = pointSetting.kpiCategories.map(({ key }) => key);
    const incentiveCategories = pointSetting.incentiveCategories.map(
      ({ key }) => key,
    );
    res.json({
      kpi: {
        breakdown: Object.fromEntries(
          kpiCategories.map((key) => [key, score.kpiBreakdown[key]]),
        ),
        totalPoints: score.totalScore,
        percentage: score.totalScore,
      },
      incentive: {
        breakdown: Object.fromEntries(
          incentiveCategories.map((key) => [
            key,
            incentive.incentiveBreakdown[key],
          ]),
        ),
        totalPoints:
          Math.round((incentive.finalPoints + Number.EPSILON) * 100) / 100,
        percentage:
          Math.round((incentive.finalPoints + Number.EPSILON) * 100) / 100,
      },
    });
  },
);

export const getQualityNewsletterHandoffs = withErrorHandling(async (req, res) => {
  const isRecipient = req.user.designation === "Email Marketing Executive";
  const isManager = hasTeamAccess(req.user);
  const query = isRecipient
    ? { recipientId: req.user._id }
    : isManager
      ? {}
      : { recipientId: req.user._id };
  const handoffs = await QualityNewsletterHandoff.find(query)
    .populate("recipientId", "name username email employeeCode designation")
    .populate("sentBy", "name username email employeeCode designation")
    .populate("assignmentId")
    .populate("fileId")
    .sort("-sentAt")
    .lean();
  res.json(handoffs);
});

export const getQualityNewsletterHandoffRows = withErrorHandling(async (req, res) => {
  const handoff = await QualityNewsletterHandoff.findById(req.params.handoffId);
  if (!handoff) {
    const error = new Error("Newsletter/Data Promotion file not found.");
    error.status = 404;
    throw error;
  }
  const canView =
    req.user._id.toString() === handoff.recipientId.toString() ||
    hasTeamAccess(req.user);
  if (!canView) {
    const error = new Error("You can only view files assigned to you.");
    error.status = 403;
    throw error;
  }
  const storageDir = path.resolve("uploads", "quality-management");
  const resolvedPath = path.resolve(storageDir, handoff.storageKey);
  if (path.dirname(resolvedPath) !== storageDir) {
    const error = new Error("Invalid stored file path.");
    error.status = 500;
    throw error;
  }
  const buffer = await readFile(resolvedPath);
  const workbook = XLSX.read(buffer, { type: "buffer", cellDates: false });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    const error = new Error("The stored workbook has no worksheet.");
    error.status = 500;
    throw error;
  }
  const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
    header: 1,
    blankrows: false,
    raw: true,
  });
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 200));
  const columnNames = (rows[0] || []).map(
    (value, index) => String(value || `Column ${index + 1}`).trim(),
  );
  const leadRows = rows.slice(1).filter((row) =>
    Array.isArray(row) &&
    row.some((value) => value !== null && value !== undefined && String(value).trim() !== ""),
  );
  const pageRows = leadRows.slice(offset, offset + limit).map((row, rowIndex) => {
    const output = { id: offset + rowIndex + 1 };
    columnNames.forEach((_, columnIndex) => {
      const value = row[columnIndex];
      output[`column_${columnIndex}`] =
        value == null ? "" : typeof value === "object" ? JSON.stringify(value) : value;
    });
    return output;
  });
  res.json({
    handoffId: handoff._id,
    campaignName: handoff.campaignName,
    offset,
    limit,
    columns: columnNames.map((name, index) => ({
      key: `column_${index}`,
      name: name || `Column ${index + 1}`,
      minWidth: 140,
    })),
    rows: pageRows,
    hasMore: offset + pageRows.length < leadRows.length,
  });
});

export const downloadQualityNewsletterHandoff = withErrorHandling(async (req, res) => {
  const handoff = await QualityNewsletterHandoff.findById(req.params.handoffId);
  if (!handoff) {
    const error = new Error("Newsletter/Data Promotion file not found.");
    error.status = 404;
    throw error;
  }
  const canDownload =
    req.user._id.toString() === handoff.recipientId.toString() ||
    hasTeamAccess(req.user);
  if (!canDownload) {
    const error = new Error("You can only download files assigned to you.");
    error.status = 403;
    throw error;
  }
  const storageDir = path.resolve("uploads", "quality-management");
  const resolvedPath = path.resolve(storageDir, handoff.storageKey);
  if (path.dirname(resolvedPath) !== storageDir) {
    const error = new Error("Invalid stored file path.");
    error.status = 500;
    throw error;
  }
  const buffer = await readFile(resolvedPath);
  const now = new Date();
  handoff.downloadedAt ||= now;
  handoff.lastDownloadedAt = now;
  handoff.downloadCount += 1;
  await handoff.save();
  res.setHeader("Content-Type", "application/octet-stream");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${handoff.originalName.replace(/["\\]/g, "_")}"`,
  );
  res.send(buffer);
});

export const downloadEmailPromotionTemplate = withErrorHandling(
  async (_req, res) => {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Email Marketing Productivity";
    const sheet = workbook.addWorksheet("Email Promotion");
    sheet.addRow([
      "Date",
      "First Name",
      "Last Name",
      "Company Name",
      "Job Title",
      "Job Level",
      "Email Address",
      "Phone Number",
      "Address 1",
      "City",
      "State",
      "Zipcode",
      "Country",
      "Industry",
      "Employee Size",
      "Company Revenue",
      "Lead Source",
    ]);
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    sheet.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF0EA5E9" },
    };
    sheet.columns.forEach((column) => {
      column.width = Math.max(String(column.header || "").length + 2, 14);
    });
    const instructions = workbook.addWorksheet("Instructions");
    instructions.addRows([
      ["Email Promotion workbook instructions"],
      ["Enter one promotion lead per row in the Email Promotion worksheet."],
      [
        "Include Date and Email Address headers; every non-empty row must have a valid Date and Email Address.",
      ],
      [
        "The Date in the first non-empty row determines the workbook shift date. This date is applied to every imported row.",
      ],
      [
        "Email Address is required, but may repeat within this workbook or in previous imports.",
      ],
      ["The selected month and year must match the Date in the workbook."],
      ["Blank rows are ignored. Each non-empty row counts as one promotion."],
    ]);
    instructions.getColumn(1).width = 100;
    instructions.getRow(1).font = { bold: true };
    await finishReportDownload(
      workbook,
      res,
      "Email_Marketing_Promotion_Sample.xlsx",
    );
  },
);

export const getEmailPromotionImports = withErrorHandling(async (req, res) => {
  const { month, year } = parseMonthYear(req.query.month, req.query.year);
  const users = await getEmailMarketingUsers(req, req.query.employeeId);
  const imports = await EmailPromotionImport.find({
    employeeId: { $in: users.map((user) => user._id) },
    month,
    year,
  })
    .sort({ createdAt: -1 })
    .lean();
  res.json({
    month,
    year,
    monthlyCount: imports.reduce(
      (total, record) => total + Number(record.rowCount || 0),
      0,
    ),
    imports,
  });
});

const parseEmailPromotionFilters = (value) => {
  if (!value) return {};
  try {
    const filters = typeof value === "string" ? JSON.parse(value) : value;
    if (!filters || typeof filters !== "object" || Array.isArray(filters)) {
      throw new Error("Filters must be an object.");
    }
    return filters;
  } catch {
    const error = new Error("Email Promotion filters are invalid.");
    error.status = 400;
    throw error;
  }
};

const getPromotionColumnIndex = (key, columns) => {
  const match = /^column-(\d+)$/.exec(String(key));
  const index = match ? Number(match[1]) : -1;
  if (!Number.isInteger(index) || index < 0 || index >= columns.length) {
    const error = new Error("Email Promotion grid column is invalid.");
    error.status = 400;
    throw error;
  }
  return index;
};

const buildEmailPromotionRecordFilter = ({
  importId,
  search,
  filters,
  columns,
}) => {
  const clauses = [];
  if (search) {
    const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    clauses.push({
      values: { $regex: escapedSearch, $options: "i" },
    });
  }

  for (const [key, model] of Object.entries(filters)) {
    if (!model || typeof model !== "object") continue;
    const index = getPromotionColumnIndex(key, columns);
    const field = `values.${index}`;
    const op = String(model.op || "contains");
    const text = String(model.text || "").trim();
    const conditions = [];

    if (model.values != null) {
      if (!Array.isArray(model.values)) {
        const error = new Error("Email Promotion filter values are invalid.");
        error.status = 400;
        throw error;
      }
      conditions.push({
        [field]: { $in: model.values.map((value) => String(value ?? "")) },
      });
    }

    if (op === "dateRange") {
      if (model.from) conditions.push({ [field]: { $gte: String(model.from) } });
      if (model.to) conditions.push({ [field]: { $lte: String(model.to) } });
    } else if (op === "blank") {
      conditions.push({ [field]: { $in: ["", null] } });
    } else if (op === "notBlank") {
      conditions.push(
        { [field]: { $exists: true } },
        { [field]: { $nin: ["", null] } },
      );
    } else if (text) {
      const escapedText = text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const patterns = {
        contains: escapedText,
        notContains: escapedText,
        equals: `^${escapedText}$`,
        notEqual: `^${escapedText}$`,
        startsWith: `^${escapedText}`,
        endsWith: `${escapedText}$`,
      };
      if (!Object.prototype.hasOwnProperty.call(patterns, op)) {
        const error = new Error("Email Promotion filter operator is invalid.");
        error.status = 400;
        throw error;
      }
      const regex = new RegExp(patterns[op], "i");
      conditions.push(
        op === "notContains" || op === "notEqual"
          ? { [field]: { $not: regex } }
          : { [field]: regex },
      );
    }

    if (conditions.length) clauses.push(...conditions);
  }

  return {
    importId,
    ...(clauses.length ? { $and: clauses } : {}),
  };
};

export const getEmailPromotionRecords = withErrorHandling(async (req, res) => {
  const { month, year } = parseMonthYear(req.query.month, req.query.year);
  const importId = String(req.query.importId || "");
  if (!mongoose.isValidObjectId(importId)) {
    const error = new Error("Select a valid Email Promotion workbook.");
    error.status = 400;
    throw error;
  }
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 50);
  if (!Number.isInteger(page) || page < 1) {
    const error = new Error("Page must be a positive integer.");
    error.status = 400;
    throw error;
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    const error = new Error("Page size must be from 1 to 100.");
    error.status = 400;
    throw error;
  }
  const users = await getEmailMarketingUsers(req, req.query.employeeId);
  const importRecord = await EmailPromotionImport.findOne({
    _id: importId,
    employeeId: { $in: users.map((user) => user._id) },
    month,
    year,
  }).lean();
  if (!importRecord) {
    const error = new Error("Email Promotion workbook was not found.");
    error.status = 404;
    throw error;
  }
  const search = String(req.query.search || "").trim().slice(0, 100);
  const filters = parseEmailPromotionFilters(req.query.filters);
  const filter = buildEmailPromotionRecordFilter({
    importId: importRecord._id,
    search,
    filters,
    columns: importRecord.columns || [],
  });
  const distinctKey = String(req.query.distinctKey || "");
  if (distinctKey) {
    const index = getPromotionColumnIndex(
      distinctKey,
      importRecord.columns || [],
    );
    const valueSearch = String(req.query.valueSearch || "")
      .trim()
      .slice(0, 100)
      .toLowerCase();
    const values = await EmailPromotionRecord.distinct(
      `values.${index}`,
      filter,
    );
    const matches = values
      .filter((value) => !valueSearch || String(value ?? "").toLowerCase().includes(valueSearch))
      .sort((left, right) => String(left ?? "").localeCompare(String(right ?? "")));
    return res.json({
      values: matches.slice(0, 100),
      hasMore: matches.length > 100,
    });
  }
  const sortBy = String(req.query.sortBy || "");
  const sortOrder = String(req.query.sortOrder || "").toLowerCase() === "desc" ? -1 : 1;
  const sortMatch = /^column-(\d+)$/.exec(sortBy);
  const sortField = sortMatch
    ? `values.${getPromotionColumnIndex(sortBy, importRecord.columns || [])}`
    : sortBy === "__index"
      ? "rowNumber"
      : "rowNumber";
  const [records, total] = await Promise.all([
    EmailPromotionRecord.find(filter)
      .sort({ [sortField]: sortOrder, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    EmailPromotionRecord.countDocuments(filter),
  ]);
  res.json({
    import: {
      _id: importRecord._id,
      fileName: importRecord.fileName,
      columns: importRecord.columns || [],
      shiftDate: importRecord.shiftDate || null,
    },
    records,
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
    hasNextPage: page * limit < total,
    hasPrevPage: page > 1,
  });
});

export const uploadEmailPromotionWorkbook = withErrorHandling(
  async (req, res) => {
    if (!req.file?.buffer) {
      const error = new Error("Choose a promotion workbook to upload.");
      error.status = 400;
      throw error;
    }
    const { month, year } = parseMonthYear(req.body?.month, req.body?.year);
    const employee = await getEmailMarketingUploadTarget(
      req,
      req.body?.employeeId,
    );
    const fileHash = createHash("sha256").update(req.file.buffer).digest("hex");
    const duplicate = await EmailPromotionImport.findOne({
      employeeId: employee._id,
      month,
      year,
      fileHash,
    }).lean();
    const existingRows = duplicate
      ? await EmailPromotionRecord.countDocuments({ importId: duplicate._id })
      : 0;
    if (duplicate && existingRows) {
      const error = new Error(
        "This promotion workbook has already been imported for the selected month.",
      );
      error.status = 409;
      throw error;
    }
    const { columns, records, rowCount, shiftDate } =
      parseEmailPromotionWorkbook(req.file.buffer);
    const [shiftYear, shiftMonth] = shiftDate.split("-").map(Number);
    if (month !== shiftMonth || year !== shiftYear) {
      const error = new Error(
        `The selected month and year must match the workbook Date ${shiftDate}.`,
      );
      error.status = 400;
      throw error;
    }
    if (duplicate && !existingRows) {
      try {
        await saveEmailPromotionRecords({
          importId: duplicate._id,
          employeeId: employee._id,
          month,
          year,
          shiftDate,
          records,
        });
        const updatedRecord = await EmailPromotionImport.findByIdAndUpdate(
          duplicate._id,
          { $set: { columns, rowCount, shiftDate } },
          { new: true, runValidators: true },
        );
        if (!updatedRecord) {
          const error = new Error("Email Promotion workbook was not found.");
          error.status = 404;
          throw error;
        }
        return res.status(200).json(updatedRecord);
      } catch (error) {
        try {
          await EmailPromotionRecord.deleteMany({ importId: duplicate._id });
        } catch (cleanupError) {
          console.error(
            "Could not roll back Email Promotion row-data backfill:",
            cleanupError,
          );
        }
        throw error;
      }
    }

    const uploadedByName =
      req.user.name || req.user.username || req.user.email || "Unknown";
    const importId = new mongoose.Types.ObjectId();
    let record;
    try {
      await saveEmailPromotionRecords({
        importId,
        employeeId: employee._id,
        month,
        year,
        shiftDate,
        records,
      });
      record = await EmailPromotionImport.create({
        _id: importId,
        employeeId: employee._id,
        employeeName: employee.name || employee.username || employee.email,
        employeeCode: employee.employeeCode || "",
        month,
        year,
        shiftDate,
        columns,
        fileName: path.basename(req.file.originalname).slice(0, 255),
        fileHash,
        rowCount,
        uploadedBy: req.user._id,
        uploadedByName,
      });
    } catch (error) {
      try {
        await EmailPromotionRecord.deleteMany({ importId });
        await EmailPromotionImport.deleteOne({ _id: importId });
      } catch (cleanupError) {
        console.error(
          "Could not roll back an incomplete Email Promotion import:",
          cleanupError,
        );
      }
      throw error;
    }
    res.status(201).json(record);
  },
);

export const getEmailMarketingEvidence = withErrorHandling(
  async (req, res) => {
    const { month, year } = parseMonthYear(req.query.month, req.query.year);
    const users = await getEmailMarketingUsers(req, req.query.employeeId);
    const evidence = await EmailMarketingEvidence.find({
      employeeId: { $in: users.map((user) => user._id) },
      month,
      year,
    })
      .sort({ taskDate: -1, createdAt: -1 })
      .lean();
    res.json(evidence);
  },
);

export const uploadEmailMarketingEvidence = withErrorHandling(
  async (req, res) => {
    if (!isEmailMarketingDesignation(req.user.designation)) {
      const error = new Error("Only Email Marketing employees can upload activity evidence.");
      error.status = 403;
      throw error;
    }
    if (!req.file?.buffer) {
      const error = new Error("Choose an activity evidence file to upload.");
      error.status = 400;
      throw error;
    }
    const category = String(req.body?.category || "");
    const allowedCategories = new Set([
      "HTML Testing on V-Mail",
      "File Corrections & Updates",
      "Content Creation & Optimization",
      "Client Content & Updates",
    ]);
    if (!allowedCategories.has(category)) {
      const error = new Error("Select a valid Email Marketing activity category.");
      error.status = 400;
      throw error;
    }
    const taskDateText = String(req.body?.taskDate || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(taskDateText)) {
      const error = new Error("Activity date must use YYYY-MM-DD format.");
      error.status = 400;
      throw error;
    }
    const taskDate = new Date(`${taskDateText}T00:00:00.000Z`);
    if (
      Number.isNaN(taskDate.getTime()) ||
      taskDate.toISOString().slice(0, 10) !== taskDateText
    ) {
      const error = new Error("Activity date must be a valid calendar date.");
      error.status = 400;
      throw error;
    }

    const storageKey = createEvidenceStorageKey();
    const fileName = path
      .basename(req.file.originalname)
      .replace(/[\u0000-\u001f]/g, "")
      .slice(0, 255);
    const filePath = path.join(EMAIL_MARKETING_EVIDENCE_DIRECTORY, storageKey);
    await mkdir(EMAIL_MARKETING_EVIDENCE_DIRECTORY, { recursive: true });
    await writeFile(filePath, req.file.buffer, { flag: "wx" });
    try {
      const evidence = await EmailMarketingEvidence.create({
        employeeId: req.user._id,
        employeeName: req.user.name || req.user.username || req.user.email,
        employeeCode: req.user.employeeCode || "",
        taskDate,
        month: taskDate.getUTCMonth() + 1,
        year: taskDate.getUTCFullYear(),
        category,
        file: {
          storageKey,
          fileName: fileName || "evidence",
          mimeType: req.file.mimetype,
          size: req.file.size,
        },
        uploadedBy: req.user._id,
      });
      return res.status(201).json(evidence);
    } catch (error) {
      await unlink(filePath).catch((cleanupError) => {
        console.error(
          "Could not remove unreferenced Email Marketing evidence:",
          cleanupError,
        );
      });
      throw error;
    }
  },
);

export const getEmailMarketingEvidenceFile = withErrorHandling(
  async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      const error = new Error("Evidence ID is invalid.");
      error.status = 400;
      throw error;
    }
    const evidence = await EmailMarketingEvidence.findById(req.params.id).lean();
    if (!evidence) {
      const error = new Error("Evidence file was not found.");
      error.status = 404;
      throw error;
    }
    const users = await getEmailMarketingUsers(
      req,
      String(evidence.employeeId),
    );
    if (!users.some((user) => String(user._id) === String(evidence.employeeId))) {
      const error = new Error("You do not have access to this evidence file.");
      error.status = 403;
      throw error;
    }
    const filePath = path.join(
      EMAIL_MARKETING_EVIDENCE_DIRECTORY,
      evidence.file.storageKey,
    );
    await access(filePath);
    res.setHeader("Content-Type", evidence.file.mimeType);
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${evidence.file.fileName.replace(/["\\]/g, "_")}"`,
    );
    res.sendFile(filePath);
  },
);

export const createTarget = withErrorHandling(async (req, res) => {
  const input = validateTargetInput(req.body || {});
  const [employee] = await visibleUsers(req, input.employeeId);
  if (
    isEmailMarketingDesignation(employee.designation) &&
    input.emailPromotionTarget == null
  ) {
    const error = new Error("Email Promotion target is required for Email Marketing employees.");
    error.status = 400;
    throw error;
  }
  const existing = await productivity.findMonthlyTarget(
    input.employeeId,
    input.month,
    input.year,
  );
  if (existing) {
    return res.status(409).json({
      message: "A target already exists for this employee and month. Edit the existing target instead.",
    });
  }
  const target = await productivity.saveMonthlyTarget({
    input,
    actorId: req.user._id,
  });
  res.status(201).json(target);
});

export const createTargetsForAll = withErrorHandling(async (req, res) => {
  const input = validateTargetInput(req.body || {}, { requireEmployee: false });
  if (input.workingDaysExceptPaidLeaves - input.companyHolidays <= 0) {
    return res.status(400).json({ message: "Net working days must be greater than zero." });
  }
  const result = await productivity.saveMonthlyTargetForAllUsers({
    input,
    actorId: req.user._id,
  });
  if (result.failures.length) {
    return res.status(207).json({
      message: `Targets were applied to ${result.appliedCount} users; ${result.failures.length} failed.`,
      ...result,
    });
  }
  res.json({
    message: `The same target was applied to all ${result.appliedCount} users.`,
    ...result,
  });
});

export const updateTarget = withErrorHandling(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: "Target ID is invalid." });
  }
  const input = validateTargetInput(req.body || {});
  const [employee] = await visibleUsers(req, input.employeeId);
  if (
    isEmailMarketingDesignation(employee.designation) &&
    input.emailPromotionTarget == null
  ) {
    const error = new Error("Email Promotion target is required for Email Marketing employees.");
    error.status = 400;
    throw error;
  }
  const current = await productivity.getTargetById(req.params.id);
  if (!current) return res.status(404).json({ message: "Monthly target not found." });
  if (
    String(current.employeeId) !== input.employeeId ||
    current.month !== input.month ||
    current.year !== input.year
  ) {
    return res.status(400).json({
      message: "An existing target cannot be reassigned to another employee, month, or year.",
    });
  }
  const target = await productivity.saveMonthlyTarget({
    input,
    actorId: req.user._id,
    existingTarget: current,
  });
  res.json(target);
});

export const deleteTarget = withErrorHandling(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: "Target ID is invalid." });
  }
  const current = await productivity.getTargetById(req.params.id);
  if (!current) {
    return res.status(404).json({ message: "Monthly target not found." });
  }
  const users = await visibleUsers(req);
  if (!users.some((user) => String(user._id) === String(current.employeeId))) {
    return res.status(403).json({
      message: "You do not have access to remove this employee's target.",
    });
  }
  const deleted = await productivity.deleteMonthlyTarget(
    req.params.id,
    current.employeeId,
  );
  if (!deleted) {
    return res.status(404).json({ message: "Monthly target not found." });
  }
  res.json({ message: "Monthly target removed." });
});

export const monthlyReports = withErrorHandling(async (req, res) => {
  const { year } = readMonthYear(req);
  const users = await visibleUsers(req, req.query.employeeId);
  res.json({
    year,
    months: await productivity.getMonthlyReports({ users, year }),
  });
});

export const monthlyScores = withErrorHandling(async (req, res) => {
  const { month, year } = readMonthYear(req);
  const users = await visibleUsers(req, req.query.employeeId);
  const employeeRows = await productivityScores.refreshMonthlyProductivityScores({
    users,
    month,
    year,
  });
  res.json({ month, year, employeeRows });
});

export const monthlyScoreHistory = withErrorHandling(async (req, res) => {
  const currentYear = Number(productivity.getIstParts(new Date()).year);
  const year = Number(req.query.year ?? currentYear);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    const error = new Error("Year must be between 2000 and 2100.");
    error.status = 400;
    throw error;
  }
  const users = await visibleUsers(req, req.query.employeeId);
  const records = await productivityScores.getMonthlyProductivityScoreHistory({
    users,
    year,
  });
  res.json({ year, records });
});

export const archiveMonthlyScores = withErrorHandling(async (req, res) => {
  if (!hasTeamAccess(req.user)) {
    const error = new Error("Manager access is required to archive productivity scores.");
    error.status = 403;
    throw error;
  }
  const month = Number(req.body?.month);
  const year = Number(req.body?.year);
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    const error = new Error("Month must be a number from 1 to 12.");
    error.status = 400;
    throw error;
  }
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    const error = new Error("Year must be between 2000 and 2100.");
    error.status = 400;
    throw error;
  }
  const employeeId = req.body?.employeeId ? String(req.body.employeeId) : "";
  if (employeeId && !mongoose.isValidObjectId(employeeId)) {
    const error = new Error("Employee ID is invalid.");
    error.status = 400;
    throw error;
  }
  const [currentYear, currentMonth] = productivity
    .shiftDateNow(new Date())
    .date.split("-")
    .map(Number);
  if (
    getMonthLifecycle(year, month, currentYear, currentMonth) !== "completed"
  ) {
    const error = new Error("A month can be archived only after it has ended.");
    error.status = 400;
    throw error;
  }
  const users = await visibleUsers(req, employeeId || undefined);
  const records = await productivityScores.finalizeMonthlyProductivityScores({
    users,
    month,
    year,
    actorId: req.user._id,
  });
  res.json({ month, year, records });
});

export const updateMonthlyManagerPoints = withErrorHandling(async (req, res) => {
  if (!hasTeamAccess(req.user)) {
    const error = new Error("Manager access is required to update manager points.");
    error.status = 403;
    throw error;
  }
  if (!mongoose.isValidObjectId(req.params.id)) {
    const error = new Error("Monthly score ID is invalid.");
    error.status = 400;
    throw error;
  }
  const managerPoints = Number(req.body?.managerPoints);
  if (!Number.isFinite(managerPoints) || managerPoints < 0) {
    const error = new Error("Manager points must be a non-negative number.");
    error.status = 400;
    throw error;
  }
  const record = await ProductivityMonthlyScore.findById(req.params.id);
  if (!record) {
    const error = new Error("Monthly productivity score not found.");
    error.status = 404;
    throw error;
  }
  const learningPoints =
    req.body?.learningPoints == null
      ? Number(record.learningPoints || 0)
      : Number(req.body.learningPoints);
  if (!Number.isFinite(learningPoints) || learningPoints < 0) {
    const error = new Error("Learning points must be a non-negative number.");
    error.status = 400;
    throw error;
  }
  const recordPointSetting = record.isFinalized
    ? resolvePointSetting(record.designation, record.pointSetting)
    : resolvePointSetting(
        record.designation,
        await ProductivityPointSetting.findOne({
          designation: record.designation,
        }).lean(),
      );
  if (
    managerPoints > (recordPointSetting.kpiPoints.manager ?? 0) ||
    learningPoints > (recordPointSetting.kpiPoints.learning ?? 0)
  ) {
    const error = new Error(
      `Manager points cannot exceed ${recordPointSetting.kpiPoints.manager ?? 0}; learning points cannot exceed ${recordPointSetting.kpiPoints.learning ?? 0}.`,
    );
    error.status = 400;
    throw error;
  }
  if (
    !isResearchKpiDesignation(record.designation) &&
    req.body?.learningPoints != null &&
    learningPoints !== 0
  ) {
    const error = new Error("Learning points are only available for Research and Lead Generation roles.");
    error.status = 400;
    throw error;
  }
  if (!record.isFinalized) {
    const error = new Error("Manager points can be entered after the month is archived.");
    error.status = 400;
    throw error;
  }
  const [currentYear, currentMonth] = productivity
    .shiftDateNow(new Date())
    .date.split("-")
    .map(Number);
  if (
    getMonthLifecycle(record.year, record.month, currentYear, currentMonth) !==
    "completed"
  ) {
    const error = new Error("Manager points can be entered only after the month has ended.");
    error.status = 400;
    throw error;
  }
  await visibleUsers(req, String(record.employeeId));
  const updated = await productivityScores.updateMonthlyManagerPoints({
    record,
    managerPoints,
    learningPoints,
    actorId: req.user._id,
  });
  res.json(updated);
});

const parseSmeTaskDate = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const error = new Error("Task date must use YYYY-MM-DD format.");
    error.status = 400;
    throw error;
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    const error = new Error("Task date is invalid.");
    error.status = 400;
    throw error;
  }
  return { date, month, year };
};

const requireSmeEmployee = (user) => {
  if (!isSmeDesignation(user?.designation)) {
    const error = new Error("This task feature is only available to SME employees.");
    error.status = 403;
    throw error;
  }
};

export const getSmeTeam = withErrorHandling(async (req, res) => {
  requireSmeEmployee(req.user);
  const { month, year } = readMonthYear(req);
  const reportingManagerId =
    req.user.managerId?._id || req.user.managerId || null;
  if (!reportingManagerId) {
    res.json({ month, year, team: [], hasReportingManager: false });
    return;
  }
  const reportingManagerTeam = await User.find({
    managerId: reportingManagerId,
  })
    .select("_id name username email employeeCode dateOfJoining department designation")
    .sort({ name: 1, email: 1 })
    .lean();
  const researchTeam = reportingManagerTeam.filter((employee) =>
    isResearchDesignation(employee.designation),
  );
  const monthEnd = new Date(Date.UTC(year, month, 0));
  const eligibleResearchTeam = researchTeam.filter((employee) => {
    const completedServiceMonths = getCompletedMonths(
      employee.dateOfJoining,
      monthEnd,
    );
    return isEligibleSmeTeamMember(
      employee.designation,
      completedServiceMonths,
    );
  });
  const currentParts = productivity.getIstParts(new Date());
  const completedMonth =
    getMonthLifecycle(
      year,
      month,
      Number(currentParts.year),
      Number(currentParts.month),
    ) === "completed";
  const scores = await ProductivityMonthlyScore.find({
    employeeId: { $in: eligibleResearchTeam.map((employee) => employee._id) },
    month,
    year,
  })
    .select("employeeId isFinalized")
    .lean();
  const scoresByEmployeeId = new Map(
    scores.map((score) => [String(score.employeeId), score]),
  );

  const team = eligibleResearchTeam.map((employee) => {
    const completedServiceMonths = getCompletedMonths(
      employee.dateOfJoining,
      monthEnd,
    );
    const score = scoresByEmployeeId.get(String(employee._id));
    const supervisionEligible =
      completedMonth &&
      completedServiceMonths != null &&
      completedServiceMonths >= 6 &&
      score?.isFinalized === true;
    let supervisionStatus;
    if (!completedMonth) {
      supervisionStatus = "Month not complete";
    } else if (completedServiceMonths == null || completedServiceMonths < 6) {
      supervisionStatus = "Less than 6 completed months";
    } else if (score?.isFinalized !== true) {
      supervisionStatus = "Monthly score not finalized";
    } else {
      supervisionStatus = "Counted for supervision";
    }

    return {
      ...employee,
      completedServiceMonths,
      supervisionEligible,
      supervisionStatus,
    };
  });

  res.json({ month, year, team, hasReportingManager: true });
});

export const getSmeAdhocTasks = withErrorHandling(async (req, res) => {
  const { month, year } = readMonthYear(req);
  let employeeIds;
  if (isSmeDesignation(req.user?.designation)) {
    employeeIds = [req.user._id];
  } else if (hasTeamAccess(req.user)) {
    const team = await visibleUsers(req);
    employeeIds = team
      .filter((employee) => isSmeDesignation(employee.designation))
      .map((employee) => employee._id);
  } else {
    const error = new Error("Manager access is required to view SME task lists.");
    error.status = 403;
    throw error;
  }

  const employeeId = String(req.query.employeeId || "");
  if (employeeId) {
    if (!employeeIds.some((id) => String(id) === employeeId)) {
      const error = new Error("SME employee is not assigned to this account.");
      error.status = 403;
      throw error;
    }
    employeeIds = employeeIds.filter((id) => String(id) === employeeId);
  }
  const tasks = await SmeAdhocTask.find({ employeeId: { $in: employeeIds }, month, year })
    .populate("employeeId", "name employeeCode designation")
    .populate("reviewedBy", "name")
    .sort({ taskDate: 1, createdAt: 1 })
    .lean();
  res.json({ month, year, tasks });
});

export const createSmeAdhocTask = withErrorHandling(async (req, res) => {
  let task;
  let month;
  let year;
  try {
    requireSmeEmployee(req.user);
    const parsedDate = parseSmeTaskDate(req.body?.taskDate);
    month = parsedDate.month;
    year = parsedDate.year;
    const taskName = String(req.body?.taskName || "").trim();
    const status = String(req.body?.status || "");
    if (!taskName || taskName.length > 300) {
      const error = new Error("Task name is required and must be 300 characters or fewer.");
      error.status = 400;
      throw error;
    }
    if (!["On-time", "Delay"].includes(status)) {
      const error = new Error("Task status must be On-time or Delay.");
      error.status = 400;
      throw error;
    }
    const fileName = req.file?.originalname
      ? req.file.originalname
          .replace(/\\/g, "/")
          .split("/")
          .pop()
          .replace(/[\u0000-\u001f\u007f]/g, "_")
          .slice(0, 255)
      : "";
    task = await SmeAdhocTask.create({
      employeeId: req.user._id,
      taskDate: parsedDate.date,
      month,
      year,
      taskName,
      status,
      ...(req.file
        ? {
            document: {
              storageKey: req.file.filename,
              fileName: fileName || "task-document",
              size: req.file.size,
            },
          }
        : {}),
    });
  } catch (error) {
    if (req.file?.path) {
      try {
        await unlink(req.file.path);
      } catch (cleanupError) {
        if (cleanupError.code !== "ENOENT") {
          console.error("Could not remove an unclaimed SME task upload.", cleanupError);
        }
      }
    }
    throw error;
  }
  await productivityScores.refreshMonthlyProductivityScores({
    users: [req.user],
    month,
    year,
  });
  res.status(201).json(task);
});

export const getSmeAdhocTaskDocument = withErrorHandling(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    const error = new Error("Task ID is invalid.");
    error.status = 400;
    throw error;
  }
  const task = await SmeAdhocTask.findById(req.params.id).lean();
  if (!task) {
    const error = new Error("SME task not found.");
    error.status = 404;
    throw error;
  }
  if (isSmeDesignation(req.user?.designation)) {
    if (String(task.employeeId) !== String(req.user._id)) {
      const error = new Error("You can only view documents attached to your own tasks.");
      error.status = 403;
      throw error;
    }
  } else if (hasTeamAccess(req.user)) {
    await visibleUsers(req, String(task.employeeId));
  } else {
    const error = new Error("Manager access is required to view SME task documents.");
    error.status = 403;
    throw error;
  }

  const document = task.document;
  if (!document?.storageKey || !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(document.storageKey)) {
    const error = new Error("No document is attached to this task.");
    error.status = 404;
    throw error;
  }
  const filePath = path.join(SME_TASK_UPLOAD_DIRECTORY, document.storageKey);
  try {
    await access(filePath);
  } catch (error) {
    if (error.code === "ENOENT") {
      error.status = 404;
      error.message = "The attached task document is unavailable.";
    }
    throw error;
  }

  const fileName = String(document.fileName || "task-document")
    .replace(/[\\/\r\n\u0000]/g, "_")
    .slice(0, 255);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  const inlineTypes = new Map([
    [".pdf", "application/pdf"],
    [".jpg", "image/jpeg"],
    [".jpeg", "image/jpeg"],
    [".png", "image/png"],
    [".webp", "image/webp"],
    [".txt", "text/plain; charset=utf-8"],
  ]);
  const inlineType = inlineTypes.get(path.extname(fileName).toLowerCase());
  if (inlineType) {
    const safeHeaderName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
    res.setHeader("Content-Type", inlineType);
    res.setHeader("Content-Disposition", `inline; filename="${safeHeaderName}"`);
    res.sendFile(filePath, (error) => {
      if (error && !res.headersSent) {
        res.status(error.status || 500).json({
          message: error.message || "Could not open the attached task document.",
        });
      }
    });
    return;
  }
  res.download(filePath, fileName || "task-document", (error) => {
    if (error && !res.headersSent) {
      res.status(error.status || 500).json({
        message: error.message || "Could not download the attached task document.",
      });
    }
  });
});

export const updateSmeAdhocTask = withErrorHandling(async (req, res) => {
  requireSmeEmployee(req.user);
  if (!mongoose.isValidObjectId(req.params.id)) {
    const error = new Error("Task ID is invalid.");
    error.status = 400;
    throw error;
  }
  const task = await SmeAdhocTask.findOne({
    _id: req.params.id,
    employeeId: req.user._id,
  });
  if (!task) {
    const error = new Error("SME task not found.");
    error.status = 404;
    throw error;
  }
  if (task.managerApproved) {
    const error = new Error("A manager-reviewed task cannot be changed.");
    error.status = 409;
    throw error;
  }
  const oldMonth = task.month;
  const oldYear = task.year;
  const { date, month, year } = parseSmeTaskDate(req.body?.taskDate);
  const taskName = String(req.body?.taskName || "").trim();
  const status = String(req.body?.status || "");
  if (!taskName || taskName.length > 300) {
    const error = new Error("Task name is required and must be 300 characters or fewer.");
    error.status = 400;
    throw error;
  }
  if (!["On-time", "Delay"].includes(status)) {
    const error = new Error("Task status must be On-time or Delay.");
    error.status = 400;
    throw error;
  }
  Object.assign(task, { taskDate: date, month, year, taskName, status });
  await task.save();
  await productivityScores.refreshMonthlyProductivityScores({
    users: [req.user],
    month: oldMonth,
    year: oldYear,
  });
  if (month !== oldMonth || year !== oldYear) {
    await productivityScores.refreshMonthlyProductivityScores({
      users: [req.user],
      month,
      year,
    });
  }
  res.json(task);
});

export const reviewSmeAdhocTask = withErrorHandling(async (req, res) => {
  if (!hasTeamAccess(req.user)) {
    const error = new Error("Manager access is required to review SME tasks.");
    error.status = 403;
    throw error;
  }
  if (!mongoose.isValidObjectId(req.params.id)) {
    const error = new Error("Task ID is invalid.");
    error.status = 400;
    throw error;
  }
  const task = await SmeAdhocTask.findById(req.params.id);
  if (!task) {
    const error = new Error("SME task not found.");
    error.status = 404;
    throw error;
  }
  await visibleUsers(req, String(task.employeeId));
  const employee = await User.findById(task.employeeId)
    .select("_id name username email employeeCode designation dateOfJoining managerId")
    .lean();
  if (!employee || !isSmeDesignation(employee.designation)) {
    const error = new Error("Task does not belong to an SME employee.");
    error.status = 400;
    throw error;
  }
  const approved = req.body?.approved === true;
  if (approved && task.status !== "On-time") {
    const error = new Error("Only On-time SME tasks can receive a point.");
    error.status = 400;
    throw error;
  }
  task.managerApproved = approved;
  task.points = approved ? 1 : 0;
  task.reviewedBy = req.user._id;
  task.reviewedAt = new Date();
  await task.save();
  await productivityScores.refreshMonthlyProductivityScores({
    users: [employee],
    month: task.month,
    year: task.year,
  });
  res.json(task);
});

export const updateSmeDeliveryPoints = withErrorHandling(async (req, res) => {
  if (!hasTeamAccess(req.user)) {
    const error = new Error("Manager access is required to set SME delivery points.");
    error.status = 403;
    throw error;
  }
  const employeeId = String(req.body?.employeeId || "");
  const employee = (await visibleUsers(req, employeeId))[0];
  if (!isSmeDesignation(employee.designation)) {
    const error = new Error("Delivery points can only be set for SME employees.");
    error.status = 400;
    throw error;
  }
  const month = Number(req.body?.month);
  const year = Number(req.body?.year);
  if (!Number.isInteger(month) || month < 1 || month > 12 ||
      !Number.isInteger(year) || year < 2000 || year > 2100) {
    const error = new Error("A valid month and year are required.");
    error.status = 400;
    throw error;
  }
  const deliveryKpiPoints = Number(req.body?.deliveryKpiPoints);
  const deliveryIncentivePoints = Number(req.body?.deliveryIncentivePoints);
  if (!Number.isFinite(deliveryKpiPoints) || deliveryKpiPoints < 0 || deliveryKpiPoints > 6) {
    const error = new Error("KPI delivery points must be from 0 to 6.");
    error.status = 400;
    throw error;
  }
  if (!Number.isFinite(deliveryIncentivePoints) ||
      deliveryIncentivePoints < 0 || deliveryIncentivePoints > 8) {
    const error = new Error("Incentive delivery points must be from 0 to 8.");
    error.status = 400;
    throw error;
  }
  await productivityScores.refreshMonthlyProductivityScores({
    users: [employee],
    month,
    year,
  });
  const record = await ProductivityMonthlyScore.findOne({
    employeeId: employee._id,
    month,
    year,
  });
  const updated = await productivityScores.updateSmeDeliveryPoints({
    record,
    deliveryKpiPoints,
    deliveryIncentivePoints,
  });
  res.json(updated);
});

export const monthlyAdjustmentRequests = withErrorHandling(async (req, res) => {
  const { month, year } = readMonthYear(req);
  const teamUsers = hasTeamAccess(req.user) ? await visibleUsers(req) : [];
  const employeeIds = [
    ...new Set([
      String(req.user._id),
      ...teamUsers.map((user) => String(user._id)),
    ]),
  ];
  const requests = await ProductivityMonthlyAdjustment.find({
    employeeId: { $in: employeeIds },
    month,
    year,
  })
    .populate("employeeId", "name employeeCode department managerId")
    .populate("reviewedBy", "name")
    .sort({ updatedAt: -1 })
    .lean();
  res.json({
    requests: requests.map((request) => ({
      ...request,
      status: request.status || "approved",
    })),
  });
});

export const submitMonthlyAdjustmentRequest = withErrorHandling(async (req, res) => {
  const month = Number(req.body?.month);
  const year = Number(req.body?.year);
  const adjustmentValue = req.body?.adjustmentCount;
  const adjustmentCount = Number(adjustmentValue);
  const remark = String(req.body?.remark || "").trim();
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    const error = new Error("Month must be a number from 1 to 12.");
    error.status = 400;
    throw error;
  }
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    const error = new Error("Year must be between 2000 and 2100.");
    error.status = 400;
    throw error;
  }
  if (
    adjustmentValue == null ||
    String(adjustmentValue).trim() === "" ||
    !Number.isSafeInteger(adjustmentCount) ||
    adjustmentCount < 0
  ) {
    const error = new Error("Adjustment count must be a non-negative whole number.");
    error.status = 400;
    throw error;
  }
  if (!remark || remark.length > 1000) {
    const error = new Error("A remark of 1 to 1000 characters is required.");
    error.status = 400;
    throw error;
  }
  if (!req.user.managerId) {
    const error = new Error(
      "Your account has no reporting manager assigned to receive this request.",
    );
    error.status = 400;
    throw error;
  }

  const key = { employeeId: req.user._id, month, year };
  const existing = await ProductivityMonthlyAdjustment.findOne(key);
  if (existing && !["pending", "rejected"].includes(existing.status)) {
    const error = new Error("This month's adjustment has already been approved.");
    error.status = 409;
    throw error;
  }

  const changes = {
    adjustmentCount,
    remark,
    status: "pending",
    updatedBy: req.user._id,
    reviewedBy: null,
    reviewedAt: null,
  };
  let adjustment;
  if (existing) {
    adjustment = await ProductivityMonthlyAdjustment.findOneAndUpdate(
      { ...key, status: existing.status },
      { $set: changes },
      { new: true, runValidators: true },
    );
    if (!adjustment) {
      const error = new Error("This adjustment request changed while being updated. Please reload.");
      error.status = 409;
      throw error;
    }
  } else {
    adjustment = await new ProductivityMonthlyAdjustment({
      ...key,
      ...changes,
      createdBy: req.user._id,
    }).save();
  }
  await emitAdjustmentNotification(req.app.get("io"), {
    recipientId: req.user.managerId,
    type: "adjustment-request",
    employeeName:
      req.user.name || req.user.username || req.user.email || "An employee",
    month,
    year,
    adjustmentCount,
    remark,
  });
  res.json(adjustment);
});

export const reviewMonthlyAdjustmentRequest = withErrorHandling(async (req, res) => {
  if (!hasTeamAccess(req.user)) {
    const error = new Error("Reporting-manager access is required to review adjustment requests.");
    error.status = 403;
    throw error;
  }
  const status = String(req.body?.status || "").trim().toLowerCase();
  if (!["approved", "rejected"].includes(status)) {
    const error = new Error("Status must be approved or rejected.");
    error.status = 400;
    throw error;
  }
  if (!mongoose.isValidObjectId(req.params.id)) {
    const error = new Error("A valid adjustment request is required.");
    error.status = 400;
    throw error;
  }
  const adjustment = await ProductivityMonthlyAdjustment.findById(req.params.id);
  if (!adjustment) {
    const error = new Error("Adjustment request not found.");
    error.status = 404;
    throw error;
  }
  if (String(adjustment.employeeId) === String(req.user._id)) {
    const error = new Error("You cannot review your own adjustment request.");
    error.status = 403;
    throw error;
  }
  if (adjustment.status !== "pending") {
    const error = new Error("Only pending adjustment requests can be reviewed.");
    error.status = 409;
    throw error;
  }

  const [employee] = await visibleUsers(req, String(adjustment.employeeId));
  const reviewedAt = new Date();
  const reviewedAdjustment =
    await ProductivityMonthlyAdjustment.findOneAndUpdate(
      {
        _id: adjustment._id,
        status: "pending",
        updatedAt: adjustment.updatedAt,
      },
      {
        $set: {
          status,
          reviewedBy: req.user._id,
          reviewedAt,
          updatedBy: req.user._id,
        },
      },
      { new: true, runValidators: true },
    );
  if (!reviewedAdjustment) {
    const error = new Error(
      "This adjustment request was already reviewed. Reload the page.",
    );
    error.status = 409;
    throw error;
  }
  await productivityScores.refreshMonthlyProductivityScores({
    users: [employee],
    month: reviewedAdjustment.month,
    year: reviewedAdjustment.year,
  });
  const employeeName =
    employee.name || employee.username || employee.email || "An employee";
  await emitAdjustmentNotification(req.app.get("io"), {
    recipientId: employee._id,
    type:
      reviewedAdjustment.status === "approved"
        ? "adjustment-approved"
        : "adjustment-rejected",
    employeeName,
    month: reviewedAdjustment.month,
    year: reviewedAdjustment.year,
    adjustmentCount: reviewedAdjustment.adjustmentCount,
    remark: reviewedAdjustment.remark,
    managerName: req.user.name || req.user.username || req.user.email || "Your manager",
  });
  await reviewedAdjustment.populate([
    { path: "employeeId", select: "name employeeCode department managerId" },
    { path: "reviewedBy", select: "name" },
  ]);
  res.json(reviewedAdjustment);
});

export const yearlyReports = withErrorHandling(async (req, res) => {
  const { year } = readMonthYear(req);
  const users = await visibleUsers(req, req.query.employeeId);
  const months = await productivity.getMonthlyReports({ users, year });
  res.json({
    year,
    employeeRows: users.map((user) => {
      const monthlyRows = months.map((month) =>
        month.employeeRows.find((employee) => employee.employeeId === String(user._id)),
      );
      const actual = monthlyRows.reduce((total, row) => total + (row?.actual || 0), 0);
      const attendanceBonus = monthlyRows.reduce(
        (total, row) => total + (row?.attendanceBonus || 0),
        0,
      );
      const attendanceAbsenceDays = monthlyRows.reduce(
        (total, row) => total + (row?.attendanceAbsenceDays || 0),
        0,
      );
      const monthlyTarget = monthlyRows.reduce((total, row) => total + (row?.monthlyTarget || 0), 0);
      return {
        employeeId: String(user._id),
        employeeName: user.name || user.username || user.email,
        employeeCode: user.employeeCode || "",
        department: user.department || "",
        profilePhoto: user.profilePhoto || null,
        attendanceBonus,
        attendanceAbsenceDays,
        actual: Math.round(actual * 100) / 100,
        monthlyTarget: Math.round(monthlyTarget * 100) / 100,
        achievementPercentage: monthlyTarget
          ? Math.round((actual / monthlyTarget) * 10000) / 100
          : null,
      };
    }),
    months: months.map(({ month, teamSummary }) => ({ month, ...teamSummary })),
  });
});

export const approveMonthlyReview = withErrorHandling(async (req, res) => {
  if (!hasTeamAccess(req.user)) {
    const error = new Error("Manager access is required to approve productivity.");
    error.status = 403;
    throw error;
  }
  const month = Number(req.body?.month);
  const year = Number(req.body?.year);
  const employeeId = String(req.body?.employeeId || "");
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    const error = new Error("Month must be a number from 1 to 12.");
    error.status = 400;
    throw error;
  }
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    const error = new Error("Year must be between 2000 and 2100.");
    error.status = 400;
    throw error;
  }
  if (!mongoose.isValidObjectId(employeeId)) {
    const error = new Error("A valid employee is required.");
    error.status = 400;
    throw error;
  }
  const managerPoints = Number(req.body?.managerPoints ?? 0);
  const learningPoints = Number(req.body?.learningPoints ?? 0);
  if (!Number.isFinite(managerPoints) || managerPoints < 0) {
    const error = new Error("Manager points must be a non-negative number.");
    error.status = 400;
    throw error;
  }
  if (!Number.isFinite(learningPoints) || learningPoints < 0) {
    const error = new Error("Learning points must be a non-negative number.");
    error.status = 400;
    throw error;
  }

  const now = productivity.getIstParts(new Date());
  const currentMonth = Number(now.month);
  const currentYear = Number(now.year);
  if (getMonthLifecycle(year, month, currentYear, currentMonth) !== "completed") {
    const error = new Error("A month can be approved only after it has ended.");
    error.status = 400;
    throw error;
  }

  const [employee] = await visibleUsers(req, employeeId);
  const isResearchKpi = isResearchKpiDesignation(employee.designation);
  const isEmailMarketing = isEmailMarketingDesignation(employee.designation);
  const isSme = isSmeDesignation(employee.designation);
  const pointSetting = resolvePointSetting(
    employee.designation,
    await ProductivityPointSetting.findOne({
      designation: employee.designation,
    }).lean(),
  );
  if (
    managerPoints > (pointSetting.kpiPoints.manager ?? 0) ||
    learningPoints > (pointSetting.kpiPoints.learning ?? 0) ||
    (!isResearchKpi && learningPoints !== 0)
  ) {
    const error = new Error(
      isResearchKpi
        ? `Research KPI points cannot exceed ${pointSetting.kpiPoints.manager ?? 0} manager points or ${pointSetting.kpiPoints.learning ?? 0} learning points.`
        : isEmailMarketing || isSme
          ? `Manager points cannot exceed ${pointSetting.kpiPoints.manager ?? 0}; learning points are only available for Research and Lead Generation roles.`
          : "Learning points are only available for Research and Lead Generation roles.",
    );
    error.status = 400;
    throw error;
  }
  const existing = await ProductivityMonthlyApproval.findOne({
    employeeId,
    month,
    year,
  }).lean();
  if (existing) {
    const error = new Error("This employee's month has already been approved.");
    error.status = 409;
    throw error;
  }

  const report = await productivity.getMonthlyOverview({
    users: [employee],
    month,
    year,
    employeeId,
  });
  const employeeReport = report.selectedEmployee || report.employeeReports[0];
  if (!employeeReport) {
    const error = new Error("Employee productivity report not found.");
    error.status = 404;
    throw error;
  }

  const approval = await ProductivityMonthlyApproval.create({
    employeeId,
    month,
    year,
    approvedBy: req.user._id,
    managerPoints,
    learningPoints,
    absentDays: employeeReport.attendanceAbsenceDays,
    attendancePoint: employeeReport.attendancePointEligible ? 1 : 0,
    convertedProductivity: employeeReport.overallCDQA,
    uploads: {
      cdqa: employeeReport.cdqa,
      cd: employeeReport.cd,
      abm: employeeReport.abm,
    },
    conversions: {
      cdqa: employeeReport.cdqaConverted,
      cd: employeeReport.cdConverted,
      abm: employeeReport.abmConverted,
    },
  });
  res.status(201).json(approval);
});

export const exportKpiReport = withErrorHandling(async (req, res) => {
  const { month, year, report, scoreByEmployeeId } =
    await getScoreExportContext(req);
  const researchReports = report.employeeReports.filter((employee) =>
    isResearchKpiDesignation(employee.designation),
  );
  const smeReports = report.employeeReports.filter((employee) =>
    isSmeDesignation(employee.designation),
  );
  const emailMarketingReports = report.employeeReports.filter((employee) =>
    isEmailMarketingDesignation(employee.designation),
  );
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "KPI Reports";
  workbook.created = new Date();
  const headers = [
    "Emp ID",
    "Name",
    "DOJ",
    "Tenure",
    "Productivity %",
    "Quality %",
    "PL",
    "UPL",
    "Attendance %",
    "Late",
    "Productivity",
    "Quality",
    "Attendance",
    "Learning & Skill Development",
    "Manager Points",
    "Total Points",
    "Final Points",
  ];
  const byDesignation = new Map();
  for (const employee of researchReports) {
    const designation = employee.designation || "Research Analyst";
    const group = byDesignation.get(designation) || [];
    group.push(employee);
    byDesignation.set(designation, group);
  }
  const groups = byDesignation.size
    ? [...byDesignation]
    : emailMarketingReports.length
      ? []
      : [["KPI Report", []]];
  const usedNames = new Set();
  for (const [designation, employees] of groups) {
    const sheet = createDesignationWorksheet(workbook, designation, usedNames);
    sheet.addRow(headers);
    for (const employee of employees) {
      const score = scoreByEmployeeId.get(employee.employeeId);
      const totalPoints =
        Number(score.productivityPoints || 0) +
        Number(score.qualityPoints || 0) +
        Number(score.attendancePoints || 0);
      const learningPoints = Number(score.learningPoints || 0);
      const managerPoints = Number(score.managerPoints || 0);
      sheet.addRow([
        score.employeeCode,
        score.employeeName,
        score.dateOfJoining ? new Date(score.dateOfJoining) : "Not set",
        getTenureLabel(score),
        score.productivityPercentage,
        score.qualityPercentage,
        score.paidLeaveDays ?? "Not tracked",
        score.unpaidLeaveDays ?? "Not tracked",
        score.attendancePercentage,
        score.lateCount ?? "Not tracked",
        score.productivityPoints,
        score.qualityPoints,
        score.attendancePoints,
        learningPoints > 0 ? learningPoints : "-",
        managerPoints,
        totalPoints,
        Number(score.totalScore || 0),
      ]);
    }
    styleReportSheet(sheet);
    sheet.getColumn(3).numFmt = "dd-mmm-yyyy";
    [5, 6, 9].forEach((column) => {
      sheet.getColumn(column).numFmt = '0.00"%"';
    });
    [11, 12, 13, 15, 16, 17].forEach((column) => {
      sheet.getColumn(column).numFmt = "0.00";
    });
  }
  if (smeReports.length) {
    const sheet = workbook.addWorksheet("SME KPI");
    sheet.addRow([
      "Emp ID",
      "Name",
      "DOJ",
      "Tenure",
      "Productivity %",
      "Quality %",
      "Supervision %",
      "Deliveries %",
      "Attendance %",
      "Productivity / 30",
      "Quality / 40",
      "Supervision / 10",
      "Deliveries / 6",
      "Ad-hoc tasks / 8",
      "Attendance / 1",
      "Manager / 5",
      "Total KPI Points",
    ]);
    for (const employee of smeReports) {
      const score = scoreByEmployeeId.get(employee.employeeId);
      sheet.addRow([
        score.employeeCode,
        score.employeeName,
        score.dateOfJoining ? new Date(score.dateOfJoining) : "Not set",
        getTenureLabel(score),
        score.productivityPercentage,
        score.qualityPercentage,
        score.supervisionPercentage,
        score.deliveryPercentage ??
          calculateSmeDeliveryPercentage(score),
        score.attendancePercentage,
        score.productivityPoints,
        score.qualityPoints,
        score.supervisionPoints,
        score.deliveryKpiPoints,
        score.adhocTaskPoints,
        score.attendancePoints,
        score.managerPoints,
        score.totalScore,
      ]);
    }
    styleReportSheet(sheet);
    sheet.getColumn(3).numFmt = "dd-mmm-yyyy";
    [5, 6, 7, 8, 9].forEach((column) => {
      sheet.getColumn(column).numFmt = '0.00"%"';
    });
    for (let column = 10; column <= 17; column += 1) {
      sheet.getColumn(column).numFmt = "0.00";
    }
  }
  if (emailMarketingReports.length) {
    const sheet = workbook.addWorksheet("Email Marketing KPI");
    sheet.addRow([
      "Emp ID",
      "Name",
      "DOJ",
      "Tenure",
      "Data Promotion %",
      "CDQA (Ad-Hoc) %",
      "Quality %",
      "PL",
      "UPL",
      "Attendance",
      "Late",
      "Data Promotion / 40",
      "CDQA (Ad-Hoc) / 30",
      "Quality / 24",
      "Attendance & Latemark / 1",
      "Manager Points",
      "Total Points",
      "Final Points",
    ]);
    for (const employee of emailMarketingReports) {
      const score = scoreByEmployeeId.get(employee.employeeId);
      const totalPoints =
        Number(score.dataPromotionPoints || 0) +
        Number(score.productivityPoints || 0) +
        Number(score.qualityPoints || 0) +
        Number(score.attendancePoints || 0);
      sheet.addRow([
        score.employeeCode,
        score.employeeName,
        score.dateOfJoining ? new Date(score.dateOfJoining) : "Not set",
        getTenureLabel(score),
        score.emailPromotionPercentage,
        score.productivityPercentage,
        score.qualityPercentage,
        score.paidLeaveDays ?? "Not tracked",
        score.unpaidLeaveDays ?? "Not tracked",
        score.attendancePercentage,
        score.lateCount ?? "Not tracked",
        score.dataPromotionPoints,
        score.productivityPoints,
        score.qualityPoints,
        score.attendancePoints,
        score.managerPoints,
        totalPoints,
        score.totalScore,
      ]);
    }
    styleReportSheet(sheet);
    sheet.getColumn(3).numFmt = "dd-mmm-yyyy";
    [5, 6, 7, 10].forEach((column) => {
      sheet.getColumn(column).numFmt = '0.00"%"';
    });
    for (let column = 12; column <= 18; column += 1) {
      sheet.getColumn(column).numFmt = "0.00";
    }
  }
  await finishReportDownload(
    workbook,
    res,
    `KPI_${year}_${String(month).padStart(2, "0")}.xlsx`,
  );
});

export const exportIncentiveReport = withErrorHandling(async (req, res) => {
  const { month, year, report, scoreByEmployeeId } =
    await getScoreExportContext(req);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Incentive Reports";
  workbook.created = new Date();
  const headers = [
    "Emp ID",
    "Name",
    "DOJ",
    "Tenure",
    "Productivity %",
    "Quality %",
    "Delivery %",
    "PL",
    "UPL",
    "Attendance %",
    "Late",
    "Productivity",
    "Quality",
    "Supervision",
    "Delivery",
    "Attendance",
    "Final Points",
    "Monthly Incentive",
    "Incentive",
  ];
  const emailMarketingReports = report.employeeReports.filter((employee) =>
    isEmailMarketingDesignation(employee.designation),
  );
  const byDesignation = new Map();
  for (const employee of report.employeeReports) {
    if (isEmailMarketingDesignation(employee.designation)) continue;
    const designation = employee.designation || "Designation not set";
    const group = byDesignation.get(designation) || [];
    group.push(employee);
    byDesignation.set(designation, group);
  }
  const groups = byDesignation.size
    ? [...byDesignation]
    : emailMarketingReports.length
      ? []
      : [["Incentive Report", []]];
  const usedNames = new Set();
  for (const [designation, employees] of groups) {
    const sheet = createDesignationWorksheet(workbook, designation, usedNames);
    sheet.addRow(headers);
    for (const employee of employees) {
      const score = scoreByEmployeeId.get(employee.employeeId);
      sheet.addRow([
        score.employeeCode,
        score.employeeName,
        score.dateOfJoining ? new Date(score.dateOfJoining) : "Not set",
        getTenureLabel(score),
        score.productivityPercentage,
        score.qualityPercentage,
        isSmeDesignation(score.designation)
          ? score.deliveryPercentage ??
            calculateSmeDeliveryPercentage(score)
          : "-",
        score.paidLeaveDays ?? "Not tracked",
        score.unpaidLeaveDays ?? "Not tracked",
        score.attendancePercentage,
        score.lateCount ?? "Not tracked",
        score.incentiveProductivityPoints,
        score.incentiveQualityPoints,
        score.incentiveSupervisionPoints ?? "-",
        score.incentiveDeliveryPoints ?? "-",
        score.incentiveAttendancePoints,
        score.finalPoints,
        score.monthlyIncentive,
        score.incentiveAmount,
      ]);
    }
    styleReportSheet(sheet);
    sheet.getColumn(3).numFmt = "dd-mmm-yyyy";
    [5, 6, 7, 10].forEach((column) => {
      sheet.getColumn(column).numFmt = '0.00"%"';
    });
    [12, 13, 14, 15, 16, 17].forEach((column) => {
      sheet.getColumn(column).numFmt = "0.00";
    });
    [18, 19].forEach((column) => {
      sheet.getColumn(column).numFmt = "#,##0.00";
    });
  }
  if (emailMarketingReports.length) {
    const sheet = workbook.addWorksheet("Email Marketing Incentive");
    sheet.addRow([
      "Emp ID",
      "Name",
      "DOJ",
      "Tenure",
      "Data Promotion %",
      "CDQA (Ad-Hoc) %",
      "Quality %",
      "PL",
      "UPL",
      "Attendance",
      "Late",
      "Data Promotion / 40",
      "CDQA (Ad-Hoc) / 30",
      "Quality / 29",
      "Attendance & Latemark / 1",
      "Final Points",
      "Monthly Incentive",
      "Incentive",
    ]);
    for (const employee of emailMarketingReports) {
      const score = scoreByEmployeeId.get(employee.employeeId);
      sheet.addRow([
        score.employeeCode,
        score.employeeName,
        score.dateOfJoining ? new Date(score.dateOfJoining) : "Not set",
        getTenureLabel(score),
        score.emailPromotionPercentage,
        score.productivityPercentage,
        score.qualityPercentage,
        score.paidLeaveDays ?? "Not tracked",
        score.unpaidLeaveDays ?? "Not tracked",
        score.attendancePercentage,
        score.lateCount ?? "Not tracked",
        score.incentiveDataPromotionPoints,
        score.incentiveProductivityPoints,
        score.incentiveQualityPoints,
        score.incentiveAttendancePoints,
        score.finalPoints,
        score.monthlyIncentive,
        score.incentiveAmount,
      ]);
    }
    styleReportSheet(sheet);
    sheet.getColumn(3).numFmt = "dd-mmm-yyyy";
    [5, 6, 7, 10].forEach((column) => {
      sheet.getColumn(column).numFmt = '0.00"%"';
    });
    for (let column = 12; column <= 16; column += 1) {
      sheet.getColumn(column).numFmt = "0.00";
    }
    [17, 18].forEach((column) => {
      sheet.getColumn(column).numFmt = "#,##0.00";
    });
  }
  await finishReportDownload(
    workbook,
    res,
    `Incentive_${year}_${String(month).padStart(2, "0")}.xlsx`,
  );
});

export const exportReport = withErrorHandling(async (req, res) => {
  const { month, year, report, scoreByEmployeeId } =
    await getScoreExportContext(req);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Productivity Reports";
  workbook.created = new Date();
  const summary = workbook.addWorksheet("Employee Summary");
  summary.addRow([
    "Employee ID",
    "Employee Name",
    "Department",
    "Designation",
    "Date of Joining",
    "Tenure",
    "Month",
    "Year",
    "Monthly Target",
    "Daily Target",
    "Net Working Days",
    "CDQA Count",
    "CDQA Conversion",
    "CD Count",
    "CD Conversion",
    "ABM Count",
    "ABM Conversion",
    "Adjustment Count",
    "Overall CDQA",
    "Overall Productivity",
    "Productivity %",
    "Productivity Points",
    "Quality Points",
    "Quality %",
    "Attendance %",
    "Attendance Points",
    "Manager Points",
    "Total Points",
    "Final Points",
    "Total Working Days",
    "Present Days",
    "Absent Days",
    "PL",
    "UPL",
    "Late Count",
  ]);
  report.employeeReports.forEach((employee) => {
    const score = scoreByEmployeeId.get(employee.employeeId);
    const netDays =
      score.netDays ??
      (score.monthlyTarget == null ? null : score.totalWorkingDays);
    const dailyTarget =
      score.dailyTarget ??
      (score.monthlyTarget != null && Number(netDays) > 0
        ? Number(score.monthlyTarget) / Number(netDays)
        : null);
    summary.addRow([
      employee.employeeCode,
      employee.employeeName,
      employee.department,
      employee.designation,
      score.dateOfJoining
        ? new Date(score.dateOfJoining).toISOString().slice(0, 10)
        : "Not set",
      score.tenureYears == null || score.tenureMonths == null
        ? "Not available"
        : `${score.tenureYears} Years ${score.tenureMonths} Months`,
      month,
      year,
      score.monthlyTarget,
      dailyTarget,
      netDays,
      score.cdqaCount,
      employee.cdqaConverted,
      employee.cd,
      employee.cdConverted,
      employee.abm,
      employee.abmConverted,
      employee.adjustmentCount,
      employee.overallCDQA,
      score.convertedProductivity,
      score.productivityPercentage,
      score.productivityPoints,
      score.qualityPoints,
      score.qualityPercentage,
      score.attendancePercentage,
      score.attendancePoints,
      score.managerPoints,
      Number(score.productivityPoints || 0) +
        Number(score.qualityPoints || 0) +
        Number(score.attendancePoints || 0),
      score.totalScore,
      score.totalWorkingDays,
      score.presentDays,
      score.absentDays,
      "Not tracked",
      "Not tracked",
      "Not tracked",
    ]);
  });

  const overall = workbook.addWorksheet("Overall Productivity");
  overall.addRow([
    "Employee Name",
    "Employee Code",
    "Department",
    "Designation",
    "Date",
    "CDQA Count",
    "CDQA converted",
    "CD Count",
    "CD converted",
    "ABM Count",
    "ABM converted",
    "Adjustment Count",
    "Overall CDQA",
    "Daily Target",
    "Daily Productivity %",
    "Status",
    "Attendance Status",
  ]);
  report.employeeReports.forEach((employee) => {
    employee.dailyRows.forEach((row) => {
      overall.addRow([
        employee.employeeName,
        employee.employeeCode,
        employee.department,
        employee.designation,
        row.date,
        row.cdqa,
        row.cdqaConverted,
        row.cd,
        row.cdConverted,
        row.abm,
        row.abmConverted,
        0,
        row.actual,
        row.dailyTarget,
        row.achievementPercentage,
        row.status,
        row.attendanceStatus,
      ]);
    });
    const score = scoreByEmployeeId.get(employee.employeeId);
    overall.addRow([
      employee.employeeName,
      employee.employeeCode,
      employee.department,
      employee.designation,
      "MONTHLY TOTAL",
      score.cdqaCount,
      employee.cdqaConverted,
      employee.cd,
      employee.cdConverted,
      employee.abm,
      employee.abmConverted,
      employee.adjustmentCount,
      employee.overallCDQA,
      score.monthlyTarget,
      score.productivityPercentage,
      "Monthly",
      "",
    ]);
  });

  const addCategorySheet = (name, countField, convertedField) => {
    const sheet = workbook.addWorksheet(name);
    sheet.addRow([
      "Employee Name",
      "Employee Code",
      "Department",
      "Designation",
      "Shift Date",
      `${name} Count`,
      "Converted Productivity",
    ]);
    report.employeeReports.forEach((employee) => {
      employee.dailyRows.forEach((row) =>
        sheet.addRow([
          employee.employeeName,
          employee.employeeCode,
          employee.department,
          employee.designation,
          row.date,
          row[countField],
          row[convertedField],
        ]),
      );
      const totalCount = employee.dailyRows.reduce(
        (total, row) => total + Number(row[countField] || 0),
        0,
      );
      const totalConverted = employee.dailyRows.reduce(
        (total, row) => total + Number(row[convertedField] || 0),
        0,
      );
      sheet.addRow([
        employee.employeeName,
        employee.employeeCode,
        employee.department,
        employee.designation,
        "MONTHLY TOTAL",
        totalCount,
        Math.round((totalConverted + Number.EPSILON) * 100) / 100,
      ]);
    });
    return sheet;
  };
  const categorySheets = [
    addCategorySheet("CDQA", "cdqa", "cdqaConverted"),
    addCategorySheet("CD", "cd", "cdConverted"),
    addCategorySheet("ABM", "abm", "abmConverted"),
  ];

  const attendance = workbook.addWorksheet("Attendance");
  attendance.addRow([
    "Employee Name",
    "Employee Code",
    "Department",
    "Designation",
    "Shift Date",
    "Day",
    "Attendance Status",
    "CDQA Count",
    "CD Count",
    "ABM Count",
    "Working Days",
    "Present Days",
    "Absent Days",
    "Attendance %",
    "Attendance Points",
    "PL",
    "UPL",
    "Late Count",
  ]);
  report.employeeReports.forEach((employee) => {
    employee.dailyRows.forEach((row) => {
      const weekday = new Date(`${row.date}T00:00:00.000Z`).toLocaleDateString(
        "en",
        { weekday: "long", timeZone: "UTC" },
      );
      attendance.addRow([
        employee.employeeName,
        employee.employeeCode,
        employee.department,
        employee.designation,
        row.date,
        weekday,
        row.attendanceStatus,
        row.cdqa,
        row.cd,
        row.abm,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
      ]);
    });
    const score = scoreByEmployeeId.get(employee.employeeId);
    attendance.addRow([
      employee.employeeName,
      employee.employeeCode,
      employee.department,
      employee.designation,
      "MONTHLY TOTAL",
      "",
      "",
      employee.cdqa,
      employee.cd,
      employee.abm,
      score.totalWorkingDays,
      score.presentDays,
      score.absentDays,
      score.attendancePercentage,
      score.attendancePoints,
      "Not tracked",
      "Not tracked",
      "Not tracked",
    ]);
  });

  for (const sheet of [
    summary,
    overall,
    ...categorySheets,
    attendance,
  ]) {
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    sheet.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF3730A3" },
    };
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: sheet.columnCount },
    };
    sheet.columns.forEach((column) => {
      const maxContentLength = column.values
        .slice(1)
        .reduce(
          (width, value) =>
            Math.max(width, value == null ? 0 : String(value).length),
          0,
        );
      column.width = Math.min(
        Math.max(maxContentLength, String(column.header || "").length, 12) + 2,
        32,
      );
    });
  }
  summary.getColumn(21).numFmt = '0.00"%"';
  summary.getColumn(24).numFmt = '0.00"%"';
  overall.getColumn(15).numFmt = '0.00"%"';
  attendance.getColumn(14).numFmt = '0.00"%"';
  const notes = workbook.addWorksheet("Notes");
  notes.addRows([
    ["Productivity workbook notes"],
    ["Monthly score totals use the stored monthly score snapshot; finalized scores do not change when new records are imported."],
    ["Daily category and attendance details are built from source records using the existing IST shift-date rules."],
    ["CDQA conversion is 1.0 per record; CD conversion is 0.4 per record; ABM conversion is 0.1 per record."],
    ["Monthly quality percentage counts qualified leads and adjusted disqualified leads, including bounced emails and clearly marked incorrect nurture domains."],
    ["Learning and Manager points are KPI-only; the incentive report uses Productivity (59), Quality (40), and Attendance (1)."],
    ["PL, UPL, and late counts are not tracked and are shown as Not tracked."],
  ]);
  notes.getColumn(1).width = 125;
  notes.getRow(1).font = { bold: true, size: 14 };

  const buffer = await workbook.xlsx.writeBuffer();
  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="Productivity_${year}_${String(month).padStart(2, "0")}.xlsx"`,
  );
  res.send(Buffer.from(buffer));
});

export const exportAttendance = withErrorHandling(async (req, res) => {
  const { month, year } = readMonthYear(req);
  const users = await visibleUsers(req, req.query.employeeId);
  const report = await productivity.getMonthlyOverview({
    users,
    month,
    year,
    employeeId: users.length === 1 ? String(users[0]._id) : undefined,
  });
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Attendance Reports";

  const summary = workbook.addWorksheet("Monthly Attendance");
  summary.addRow([
    "Employee Name",
    "Employee Code",
    "Department",
    "Designation",
    "Month",
    "Year",
    "Net Days",
    "Present Days",
    "Absent Days",
    "Half Days",
    "Off Days",
    "Not Recorded Days",
    "Upcoming Days",
    "Attendance Point",
    "Monthly Productivity",
  ]);
  report.employeeReports.forEach((employee) => {
    const counts = employee.dailyRows.reduce(
      (total, row) => {
        const units = getAttendanceDayUnits(row.attendanceStatus);
        total.present += units.present;
        total.absent += units.absent;
        if (row.attendanceStatus === "Half Day") total.half += 1;
        if (
          ["Off", "Week Off", "Leave", "Holiday"].includes(
            row.attendanceStatus,
          )
        ) {
          total.off += 1;
        }
        if (row.attendanceStatus === "Not Recorded") total.notRecorded += 1;
        if (row.attendanceStatus === "Upcoming") total.upcoming += 1;
        return total;
      },
      { present: 0, absent: 0, half: 0, off: 0, notRecorded: 0, upcoming: 0 },
    );
    summary.addRow([
      employee.employeeName,
      employee.employeeCode,
      employee.department,
      employee.designation,
      month,
      year,
      employee.netDays,
      counts.present,
      counts.absent,
      counts.half,
      counts.off,
      counts.notRecorded,
      counts.upcoming,
      employee.attendanceBonus,
      employee.actual,
    ]);
  });

  const daily = workbook.addWorksheet("Daily Attendance");
  daily.addRow([
    "Employee Name",
    "Employee Code",
    "Department",
    "Designation",
    "Shift Date",
    "Day",
    "Attendance",
    "CDQA Uploads",
    "CD Uploads",
    "ABM Uploads",
  ]);
  report.employeeReports.forEach((employee) =>
    employee.dailyRows.forEach((row) => {
      const weekday = new Date(`${row.date}T00:00:00.000Z`).toLocaleDateString(
        "en",
        { weekday: "long", timeZone: "UTC" },
      );
      daily.addRow([
        employee.employeeName,
        employee.employeeCode,
        employee.department,
        employee.designation,
        row.date,
        weekday,
        row.attendanceStatus,
        row.cdqa,
        row.cd,
        row.abm,
      ]);
    }),
  );

  for (const sheet of [summary, daily]) {
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.getRow(1).font = { bold: true };
    sheet.columns.forEach((column) => {
      column.width = Math.min(Math.max(column.header?.length + 3 || 16, 14), 30);
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="Attendance_${year}_${String(month).padStart(2, "0")}.xlsx"`,
  );
  res.send(Buffer.from(buffer));
});

export const importAttendance = withErrorHandling(async (req, res) => {
  if (!hasTeamAccess(req.user)) {
    const error = new Error("Manager access is required to upload attendance.");
    error.status = 403;
    throw error;
  }
  if (
    !req.file ||
    !String(req.file.originalname).toLowerCase().endsWith(".csv")
  ) {
    const error = new Error("Choose an attendance CSV file.");
    error.status = 400;
    throw error;
  }

  const { month, year } = readMonthYear(req);
  const currentParts = productivity.getIstParts(new Date());
  const currentYear = Number(currentParts.year);
  const currentMonth = Number(currentParts.month);
  if (getMonthLifecycle(year, month, currentYear, currentMonth) !== "completed") {
    const error = new Error(
      "Attendance can be uploaded only after the month has ended.",
    );
    error.status = 400;
    throw error;
  }

  const users = await visibleUsers(req);
  let parsedAttendance;
  try {
    parsedAttendance = await parseAttendanceCsv(req.file.buffer, {
      users,
      month,
      year,
    });
  } catch (error) {
    if (!error.status) error.status = 400;
    throw error;
  }

  const { records, employeeCount, ignoredEmployeeCount } = parsedAttendance;
  const monthStart = `${year}-${String(month).padStart(2, "0")}-01`;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthEnd = `${year}-${String(month).padStart(2, "0")}-${String(daysInMonth).padStart(2, "0")}`;
  const importedEmployeeIds = new Set(
    records.map((record) => String(record.employeeId)),
  );
  const existingEmployeeIds = await ProductivityAttendanceRecord.distinct(
    "employeeId",
    {
      employeeId: { $in: users.map((user) => user._id) },
      date: { $gte: monthStart, $lte: monthEnd },
    },
  );
  const affectedEmployeeIds = [
    ...new Set([
      ...importedEmployeeIds,
      ...existingEmployeeIds.map(String),
    ]),
  ];
  await ProductivityAttendanceRecord.bulkWrite(
    records.map((record) => ({
      updateOne: {
        filter: {
          employeeId: record.employeeId,
          date: record.date,
        },
        update: {
          $set: {
            status: record.status,
            uploadedBy: req.user._id,
          },
        },
        upsert: true,
      },
    })),
  );

  const omittedEmployeeIds = users
    .filter((user) => !importedEmployeeIds.has(String(user._id)))
    .map((user) => user._id);
  if (omittedEmployeeIds.length) {
    await ProductivityAttendanceRecord.deleteMany({
      employeeId: { $in: omittedEmployeeIds },
      date: { $gte: monthStart, $lte: monthEnd },
    });
  }

  const affectedUsers = users.filter((user) =>
    affectedEmployeeIds.includes(String(user._id)),
  );
  const attendanceReport = await productivity.getMonthlyOverview({
    users: affectedUsers,
    month,
    year,
  });
  const reportByEmployeeId = new Map(
    attendanceReport.employeeReports.map((report) => [
      report.employeeId,
      report,
    ]),
  );
  const existingApprovals = await ProductivityMonthlyApproval.find({
    employeeId: { $in: affectedEmployeeIds },
    month,
    year,
  });
  for (const approval of existingApprovals) {
    const report = reportByEmployeeId.get(String(approval.employeeId));
    if (!report) continue;
    approval.absentDays = report.attendanceAbsenceDays;
    approval.attendancePoint = getAttendanceBonus(
      report.attendanceAbsenceDays,
    );
    await approval.save();
  }
  await productivityScores.refreshMonthlyAttendanceSnapshots({
    users: affectedUsers,
    month,
    year,
  });

  res.json({
    month,
    year,
    employeeCount,
    importedDayCount: records.length,
    ignoredEmployeeCount,
  });
});