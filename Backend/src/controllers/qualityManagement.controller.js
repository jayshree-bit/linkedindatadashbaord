import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import XLSX from "@e965/xlsx";
import mongoose from "mongoose";
import ImportNotification from "../models/ImportNotification.js";
import ProductivityAttendanceRecord from "../models/ProductivityAttendanceRecord.js";
import QualityAssignment from "../models/QualityAssignment.js";
import QualityFeedbackEntry from "../models/QualityFeedbackEntry.js";
import QualityFeedbackTracker from "../models/QualityFeedbackTracker.js";
import QualityFile from "../models/QualityFile.js";
import QualityIssue from "../models/QualityIssue.js";
import QualityMonthlyScore from "../models/QualityMonthlyScore.js";
import QualityNewsletterHandoff from "../models/QualityNewsletterHandoff.js";
import QualityCampaignHandoff from "../models/QualityCampaignHandoff.js";
import QualityRectification from "../models/QualityRectification.js";
import QualitySettings from "../models/QualitySettings.js";
import QualityTask from "../models/QualityTask.js";
import User from "../models/User.js";
import { hasPermission } from "../utils/permissions.js";
import { getIstParts, getShiftDate } from "../utils/shiftDate.js";
import { isSmeCampaignDeliveryOnTime } from "../utils/smeKpi.js";
import {
  addQualityShiftHours,
  calculateAssignmentAuditUploadDelayMinutes,
  calculateAssignmentDownloadDelayMinutes,
  calculateDeliveryPercentage,
  calculateCompletedTenureMonths,
  calculateSeniorReviewedLeadCount,
  calculateQualityShiftMinutes,
  calculateQualityComponentPoints,
  calculateRAFeedbackKpi,
  findQualityTATRule,
  isManagerRpfCurrent,
  isRectificationCampaignNameMatch,
  isAssignmentAuditUploadOnTime,
} from "../utils/qualityManagementScoring.js";

const QA_DESIGNATIONS = ["Quality Analyst", "Senior Quality Analyst"];
const QUALITY_MANAGER_DESIGNATION = "Assistant Manager – Quality";
const QUALITY_ANALYST_DESIGNATION = "Quality Analyst";
const SENIOR_QUALITY_ANALYST_DESIGNATION = "Senior Quality Analyst";
const QUALITY_ANALYST_SCORING_VERSION = 3;
const QUALITY_ANALYST_FINALIZED_MIGRATION_VERSION = 2;
const SENIOR_QUALITY_SCORING_VERSION = 4;
const SENIOR_LEARNING_TIER_VERSION = 3;
const QUALITY_CAMPAIGN_TYPES = ["database", "day-to-day", "lead-generation"];
const QUALITY_CAMPAIGN_KINDS = [
  "CD",
  "CDQA",
  "Calling File",
  "Webinar",
  "Whitepaper",
  "MQL",
  "HQL",
  "SQL/BANT",
];
const QUALITY_CAMPAIGN_KINDS_BY_TYPE = {
  database: ["CD", "CDQA", "Calling File"],
  "day-to-day": ["CD", "CDQA", "Calling File", "Webinar"],
  "lead-generation": ["Whitepaper", "MQL", "HQL", "SQL/BANT"],
};
const DEFAULT_FEEDBACK_MAPPING_SEEDS = [
  ["Affan Shaikh", "VBS090"],
  ["Affan Shaikh", "VM0306"],
  ["Affan Shaikh", "VBS066"],
  ["Affan Shaikh", "VM0301"],
  ["Affan Shaikh", "VM0298"],
  ["Nitin Deshmukh", "VM0222"],
  ["Nitin Deshmukh", "VM0249"],
  ["Nitin Deshmukh", "VM0299"],
  ["Nitin Deshmukh", "VM0302"],
  ["Nitin Deshmukh", "VM0220"],
  ["Yusuf Shaikh", "VM0300"],
  ["Yusuf Shaikh", "VBS134"],
  ["Yusuf Shaikh", "VM0304"],
  ["Yusuf Shaikh", "VM0297"],
  ["Zaid Bhaldar", "VM0226"],
  ["Zaid Bhaldar", "VBS0157"],
  ["Zaid Bhaldar", "VM0305"],
  ["Zaid Bhaldar", "VM0303"],
];
const isValidCampaignClassification = (campaignType, campaignKinds) =>
  QUALITY_CAMPAIGN_TYPES.includes(campaignType) &&
  campaignKinds.length > 0 &&
  campaignKinds.every((kind) =>
    QUALITY_CAMPAIGN_KINDS_BY_TYPE[campaignType]?.includes(kind),
  );
const DEFAULT_SENIOR_QA_TAT_RULES = [
  ...[
    { minLeads: 1, maxLeads: 49, analystHours: 1, crossCheckHours: 0.5 },
    { minLeads: 50, maxLeads: 100, analystHours: 1.5, crossCheckHours: 0.5 },
    { minLeads: 101, maxLeads: 300, analystHours: 2, crossCheckHours: 1 },
    { minLeads: 301, maxLeads: 500, analystHours: 2.5, crossCheckHours: 1 },
    { minLeads: 501, maxLeads: 800, analystHours: 3, crossCheckHours: 1.25 },
    { minLeads: 801, maxLeads: 1000, analystHours: 3.5, crossCheckHours: 1.25 },
    { minLeads: 1001, maxLeads: 1500, analystHours: 4, crossCheckHours: 1.5 },
    { minLeads: 1501, maxLeads: 2000, analystHours: 4.5, crossCheckHours: 1.5 },
  ].flatMap((rule) =>
    ["CDQA", "Webinar"].map((campaignKind) => ({
      campaignType: "day-to-day",
      campaignKind,
      minLeads: rule.minLeads,
      maxLeads: rule.maxLeads,
      hours: rule.analystHours,
      crossCheckHours: rule.crossCheckHours,
    })),
  ),
  ...[
    { campaignKind: "Whitepaper", minLeads: 1, maxLeads: 30, crossCheckHours: 0.5 },
    { campaignKind: "MQL", minLeads: 1, maxLeads: 15, crossCheckHours: 0.5 },
    { campaignKind: "HQL", minLeads: 1, maxLeads: 15, crossCheckHours: 0.5 },
    { campaignKind: "SQL/BANT", minLeads: 1, maxLeads: 10, crossCheckHours: 0.75 },
  ].map((rule) => ({
    campaignType: "lead-generation",
    ...rule,
    hours: null,
  })),
];
const QUALITY_REPORTING_CHECKLIST_FIELDS = [
  "clarityOfComments",
  "properRca",
  "completenessOfFields",
  "correctErrorCategorization",
];
const getQualityScoringVersion = (designation) =>
  designation === SENIOR_QUALITY_ANALYST_DESIGNATION
    ? SENIOR_QUALITY_SCORING_VERSION
    : QUALITY_ANALYST_SCORING_VERSION;
const getScoreLearningPercentage = (designation, existingScore) => {
  const defaultPercentage =
    designation === SENIOR_QUALITY_ANALYST_DESIGNATION ? 0 : 100;
  const scoreVersion = existingScore?.scoringVersion || 1;
  if (
    designation === SENIOR_QUALITY_ANALYST_DESIGNATION &&
    scoreVersion < SENIOR_LEARNING_TIER_VERSION
  ) {
    return 0;
  }
  return existingScore?.learningPercentage ?? defaultPercentage;
};
const RA_DESIGNATIONS = ["Research Analyst", "Senior Research Analyst"];
const isOperationUser = (user) =>
  String(user?.department || "").trim().toLowerCase() === "operation";

const EXCEL_EPOCH_UTC = Date.UTC(1899, 11, 30);

const formatWorkbookCell = (value) => {
  if (value == null) return "";
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return "";
    const day = String(value.getUTCDate()).padStart(2, "0");
    const month = String(value.getUTCMonth() + 1).padStart(2, "0");
    return `${day}/${month}/${value.getUTCFullYear()}`;
  }
  if (typeof value === "number" && Number.isInteger(value) && value > 59 && value < 100000) {
    const date = new Date(EXCEL_EPOCH_UTC + value * 86400000);
    if (!Number.isNaN(date.getTime())) {
      const day = String(date.getUTCDate()).padStart(2, "0");
      const month = String(date.getUTCMonth() + 1).padStart(2, "0");
      return `${day}/${month}/${date.getUTCFullYear()}`;
    }
  }
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
};

const formatDateAwareWorkbookCell = (value, columnName) => {
  const normalizedColumn = String(columnName || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
  if (normalizedColumn.includes("date")) {
    if (value instanceof Date) {
      if (Number.isNaN(value.getTime())) return "";
      const day = String(value.getUTCDate()).padStart(2, "0");
      const month = String(value.getUTCMonth() + 1).padStart(2, "0");
      return `${day}/${month}/${value.getUTCFullYear()}`;
    }
    if (typeof value === "number" && Number.isInteger(value) && value > 59) {
      const date = new Date(EXCEL_EPOCH_UTC + value * 86400000);
      if (!Number.isNaN(date.getTime())) {
        const day = String(date.getUTCDate()).padStart(2, "0");
        const month = String(date.getUTCMonth() + 1).padStart(2, "0");
        return `${day}/${month}/${date.getUTCFullYear()}`;
      }
    }
  }
  return formatWorkbookCell(value);
};
const isSmeUser = (user) =>
  String(user?.designation || "").trim().toLowerCase() ===
  "subject matter expert (sme)";

const STORAGE_DIR = path.resolve("uploads", "quality-management");

const fail = (message, status = 400) => {
  const error = new Error(message);
  error.status = status;
  throw error;
};
const normalizeQualityReportingChecklist = (checklist = {}) => {
  const source = checklist?.toObject ? checklist.toObject() : checklist;
  return QUALITY_REPORTING_CHECKLIST_FIELDS.reduce((normalized, field) => {
    normalized[field] = source?.[field] === true;
    return normalized;
  }, {});
};
const validateQualityReportingChecklist = (checklist) => {
  if (!checklist || typeof checklist !== "object" || Array.isArray(checklist)) {
    fail("Complete the QA reporting-quality checklist.");
  }
  QUALITY_REPORTING_CHECKLIST_FIELDS.forEach((field) => {
    if (typeof checklist[field] !== "boolean") {
      fail("Each QA reporting-quality checklist item must be checked or unchecked.");
    }
  });
  return normalizeQualityReportingChecklist(checklist);
};

const isAdmin = (user) => user?.role?.name === "Admin";
const hasQualityDesignation = (user) => QA_DESIGNATIONS.includes(user?.designation);
const isQualityManager = (user) =>
  isAdmin(user) ||
  (user?.designation === QUALITY_MANAGER_DESIGNATION &&
    hasPermission(user, "qualityManagement", "team"));
const isQualityEmployee = (user) =>
  hasQualityDesignation(user) &&
  hasPermission(user, "qualityManagement", "view");
const isSeniorQualityEmployee = (user) =>
  user?.designation === SENIOR_QUALITY_ANALYST_DESIGNATION &&
  hasPermission(user, "qualityManagement", "view");

const requireQualityAccess = (req, res, next) => {
  if (isQualityManager(req.user) || isQualityEmployee(req.user)) return next();
  return res.status(403).json({ message: "You do not have Quality Management access." });
};

const requireQualityManager = (req, res, next) => {
  if (isQualityManager(req.user)) return next();
  return res.status(403).json({ message: "Only the Quality manager can manage this workflow." });
};

const requireQualityCampaignAssignmentAccess = (req, res, next) => {
  if (isQualityManager(req.user) || isSeniorQualityEmployee(req.user)) return next();
  return res.status(403).json({ message: "Only the Quality manager or Senior Quality Analyst can assign campaign files." });
};

const requireQualityCampaignMetadataAccess = (req, res, next) => {
  if (
    isQualityManager(req.user) ||
    isSeniorQualityEmployee(req.user) ||
    isSmeUser(req.user)
  ) return next();
  return res.status(403).json({ message: "Only SME, Quality manager, or Senior Quality Analyst users can edit campaigns." });
};

const safeNumber = (value, label, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    fail(`${label} must be between ${min} and ${max}.`);
  }
  return number;
};

const safeShiftTime = (value, label) => {
  if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    fail(`${label} must be a valid time in HH:mm format.`);
  }
  return value;
};

const normalizeFeedbackScoring = (input) => {
  const maxPoints = safeNumber(input.maxPoints, "RA feedback maximum points", {
    min: 0,
    max: 100,
  });
  const requiredPerResource = safeNumber(
    input.requiredPerResource,
    "Required monthly feedbacks per resource",
    { min: 1, max: 20 },
  );
  if (requiredPerResource !== 2) {
    fail("The monthly feedback KPI currently requires exactly two feedbacks per assigned resource.");
  }
  const firstHalfThroughDay = safeNumber(
    input.firstHalfThroughDay,
    "First-half feedback cutoff day",
    { min: 1, max: 30 },
  );
  const incorrectPenalty = safeNumber(
    input.incorrectPenalty,
    "Incorrect feedback penalty",
    { min: 0, max: 100 },
  );
  if (
    !Number.isInteger(requiredPerResource) ||
    !Number.isInteger(firstHalfThroughDay)
  ) {
    fail("Required feedback count and cutoff day must be whole numbers.");
  }
  if (!Array.isArray(input.missedFeedbackTiers) || !input.missedFeedbackTiers.length) {
    fail("Add at least one missed-feedback scoring tier.");
  }
  const missedFeedbackTiers = input.missedFeedbackTiers.map((tier, index) => {
    const maxMissed =
      tier.maxMissed === null || tier.maxMissed === ""
        ? null
        : safeNumber(tier.maxMissed, `Missed-feedback tier ${index + 1} maximum`, {
            min: 0,
            max: 100000,
          });
    if (maxMissed !== null && !Number.isInteger(maxMissed)) {
      fail("Missed-feedback tier thresholds must be whole numbers.");
    }
    return {
      maxMissed,
      points: safeNumber(tier.points, `Missed-feedback tier ${index + 1} points`, {
        min: 0,
        max: maxPoints,
      }),
    };
  });
  if (
    missedFeedbackTiers.filter((tier) => tier.maxMissed === null).length !== 1 ||
    missedFeedbackTiers[missedFeedbackTiers.length - 1].maxMissed !== null
  ) {
    fail("The final missed-feedback tier must be the single unlimited tier.");
  }
  const numericThresholds = missedFeedbackTiers
    .slice(0, -1)
    .map((tier) => tier.maxMissed);
  if (
    numericThresholds.some((threshold, index) =>
      index > 0 && threshold <= numericThresholds[index - 1],
    )
  ) {
    fail("Missed-feedback tier thresholds must be in strictly increasing order.");
  }
  return {
    maxPoints,
    requiredPerResource,
    firstHalfThroughDay,
    incorrectPenalty,
    missedFeedbackTiers,
  };
};

const IST_OFFSET_MS = 330 * 60 * 1000;
const startOfMonth = (month, year) =>
  new Date(Date.UTC(year, month - 1, 1) - IST_OFFSET_MS);
const endOfMonth = (month, year) =>
  new Date(Date.UTC(year, month, 1) - IST_OFFSET_MS);
const monthDateString = (month, year) =>
  `${year}-${String(month).padStart(2, "0")}-01`;
const nextMonthDateString = (month, year) =>
  month === 12
    ? `${year + 1}-01-01`
    : `${year}-${String(month + 1).padStart(2, "0")}-01`;
const round = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const idString = (value) => String(value?._id || value || "");

const getSettings = async () => {
  let settings = await QualitySettings.findOne({ key: "quality-management" });
  if (!settings) settings = await QualitySettings.create({ key: "quality-management" });
  const defaultsByDesignation = {
    "Quality Analyst": {
      kpiDeliveryPoints: 30,
      kpiAccuracyPoints: 15,
      kpiEscalationPoints: 10,
      kpiAdHocPoints: 20,
      kpiQualityOperationalImpactPoints: 4,
      kpiRaFeedbackPoints: 10,
      kpiLearningPoints: 5,
      kpiAttendancePoints: 1,
      kpiManagerPoints: 5,
      kpiErrorRatePoints: 0,
      kpiTeamMoralePoints: 0,
      minimumTenureMonths: 3,
      accuracyMethod: "error-tier",
      accuracyTiers: [
        { errors: 0, percentage: 100 },
        { errors: 1, percentage: 92 },
        { errors: 2, percentage: 80 },
        { errors: 3, percentage: 65 },
        { errors: 4, percentage: 45 },
        { errors: 5, percentage: 20 },
        { errors: 6, percentage: 0 },
      ],
    },
    "Senior Quality Analyst": {
      kpiDeliveryPoints: 30,
      kpiAccuracyPoints: 15,
      kpiEscalationPoints: 10,
      kpiAdHocPoints: 20,
      kpiQualityOperationalImpactPoints: 0,
      kpiRaFeedbackPoints: 0,
      kpiLearningPoints: 5,
      kpiAttendancePoints: 1,
      kpiManagerPoints: 5,
      kpiErrorRatePoints: 4,
      kpiTeamMoralePoints: 10,
      minimumTenureMonths: 3,
      accuracyMethod: "error-tier",
      accuracyTiers: [
        { errors: 0, percentage: 100 },
        { errors: 1, percentage: 92 },
        { errors: 2, percentage: 80 },
        { errors: 3, percentage: 65 },
        { errors: 4, percentage: 45 },
        { errors: 5, percentage: 20 },
        { errors: 6, percentage: 0 },
      ],
    },
  };
  const seniorAccuracyTiers = defaultsByDesignation[
    SENIOR_QUALITY_ANALYST_DESIGNATION
  ].accuracyTiers;
  let changed = false;
  if ((settings.seniorTATPolicyVersion || 0) < 1) {
    settings.tatRules ||= [];
    for (const rule of settings.tatRules) {
      if (rule.campaignType !== "database" || rule.campaignKind) continue;
      const standardCrossCheckHours = [
        { minLeads: 500, maxLeads: 3000, hours: 2 },
        { minLeads: 3001, maxLeads: 10000, hours: 3 },
        { minLeads: 10001, maxLeads: 15000, hours: 3.5 },
      ].find(
        (range) =>
          Number(rule.minLeads) === range.minLeads &&
          Number(rule.maxLeads) === range.maxLeads,
      )?.hours;
      if (standardCrossCheckHours != null && rule.crossCheckHours == null) {
        rule.crossCheckHours = standardCrossCheckHours;
        changed = true;
      }
    }
    for (const defaultRule of DEFAULT_SENIOR_QA_TAT_RULES) {
      const alreadyExists = settings.tatRules.some(
        (rule) =>
          rule.campaignType === defaultRule.campaignType &&
          rule.campaignKind === defaultRule.campaignKind &&
          Number(rule.minLeads) === defaultRule.minLeads &&
          Number(rule.maxLeads) === defaultRule.maxLeads,
      );
      if (!alreadyExists) {
        settings.tatRules.push(defaultRule);
        changed = true;
      }
    }
    settings.seniorTATPolicyVersion = 1;
    changed = true;
  }
  if ((settings.feedbackMappingPolicyVersion || 0) < 1) {
    settings.feedbackMappings ||= [];
    if (!settings.feedbackMappings.length) {
      const qualityAnalysts = await User.find({
        designation: QUALITY_ANALYST_DESIGNATION,
      }).select("_id name");
      const resourceCodes = [
        ...new Set(DEFAULT_FEEDBACK_MAPPING_SEEDS.map(([, code]) => code)),
      ];
      const resources = await User.find({
        employeeCode: { $in: resourceCodes },
      }).select("_id employeeCode");
      const resourceByCode = new Map(
        resources.map((resource) => [String(resource.employeeCode), resource]),
      );
      for (const [qaName, resourceCode] of DEFAULT_FEEDBACK_MAPPING_SEEDS) {
        const normalizedQaName = qaName.toLowerCase();
        const qa = qualityAnalysts.find((candidate) => {
          const candidateName = String(candidate.name || "").toLowerCase();
          return normalizedQaName
            .split(/\s+/)
            .every((namePart) => candidateName.includes(namePart));
        });
        const resource = resourceByCode.get(resourceCode);
        if (qa && resource) {
          settings.feedbackMappings.push({
            qaEmployeeId: qa._id,
            resourceEmployeeId: resource._id,
          });
        }
      }
    }
    settings.feedbackMappingPolicyVersion = 1;
    changed = true;
  }
  settings.designations.forEach((config) => {
    if (
      QA_DESIGNATIONS.includes(config.designation) &&
      (!Number.isFinite(Number(config.minimumTenureMonths)) ||
        Number(config.minimumTenureMonths) < 3)
    ) {
      config.minimumTenureMonths = 3;
      changed = true;
    }
    const needsQualityAnalystMatrixUpgrade =
      config.designation === "Quality Analyst" &&
      config.kpiEscalationPoints == null;
    if (needsQualityAnalystMatrixUpgrade) {
      Object.assign(config, {
        kpiDeliveryPoints: 30,
        kpiAccuracyPoints: 15,
        kpiEscalationPoints: 10,
        incentiveDeliveryPoints: 30,
        incentiveAccuracyPoints: 15,
        incentiveEscalationPoints: 10,
        incentiveAdHocPoints: 20,
        incentiveAuditPoints: 24,
        incentiveAttendancePoints: 1,
        accuracyMethod: "error-tier",
        accuracyTiers: [
          { errors: 0, percentage: 100 },
          { errors: 1, percentage: 92 },
          { errors: 2, percentage: 80 },
          { errors: 3, percentage: 65 },
          { errors: 4, percentage: 45 },
          { errors: 5, percentage: 20 },
          { errors: 6, percentage: 0 },
        ],
      });
      changed = true;
    }
    const needsSeniorQualityMatrixUpgrade =
      config.designation === SENIOR_QUALITY_ANALYST_DESIGNATION &&
      Number(config.kpiDeliveryPoints) === 35 &&
      Number(config.kpiAccuracyPoints) === 20 &&
      (config.kpiEscalationPoints == null ||
        Number(config.kpiEscalationPoints) === 0) &&
      [
        ["incentiveDeliveryPoints", 35],
        ["incentiveAccuracyPoints", 24],
        ["incentiveEscalationPoints", 0],
        ["incentiveAdHocPoints", 20],
        ["incentiveAuditPoints", 20],
        ["incentiveAttendancePoints", 1],
      ].every(
        ([field, legacyValue]) =>
          config[field] == null || Number(config[field]) === legacyValue,
      );
    if (needsSeniorQualityMatrixUpgrade) {
      Object.assign(config, {
        ...defaultsByDesignation[SENIOR_QUALITY_ANALYST_DESIGNATION],
        incentiveDeliveryPoints: 30,
        incentiveAccuracyPoints: 15,
        incentiveEscalationPoints: 10,
        incentiveAdHocPoints: 20,
        incentiveAuditPoints: 24,
        incentiveAttendancePoints: 1,
      });
      changed = true;
    }
    const hasDefaultSeniorAccuracyTiers =
      config.designation === SENIOR_QUALITY_ANALYST_DESIGNATION &&
      config.accuracyMethod === "lead-based" &&
      config.accuracyTiers?.length === 1 &&
      Number(config.accuracyTiers[0].errors) === 0 &&
      Number(config.accuracyTiers[0].percentage) === 100;
    if (hasDefaultSeniorAccuracyTiers) {
      config.accuracyMethod = "error-tier";
      config.accuracyTiers = seniorAccuracyTiers;
      changed = true;
    }
    const defaults = defaultsByDesignation[config.designation];
    if (!defaults) return;
    Object.entries(defaults).forEach(([field, value]) => {
      if (config[field] == null) {
        config[field] = value;
        changed = true;
      }
    });
    [
      "incentiveDeliveryPoints",
      "incentiveAccuracyPoints",
      "incentiveEscalationPoints",
      "incentiveAdHocPoints",
      "incentiveAuditPoints",
      "incentiveAttendancePoints",
    ].forEach((field, index) => {
        const values = config.designation === "Quality Analyst"
          ? [30, 15, 10, 20, 24, 1]
          : [30, 15, 10, 20, 24, 1];
        if (config[field] == null) {
          config[field] = values[index];
          changed = true;
        }
      },
    );
  });
  if (changed) {
    settings.markModified("designations");
    settings.markModified("tatRules");
    settings.markModified("feedbackMappings");
    await settings.save();
  }
  return settings;
};

const notifyUsers = async (req, recipientIds, message) => {
  const recipients = [...new Set(recipientIds.map(idString).filter(Boolean))];
  if (!recipients.length) return;
  const docs = await ImportNotification.insertMany(
    recipients.map((recipientId) => ({
      type: "quality-management",
      recipientId,
      uploaderName: req.user.name || req.user.username || req.user.email,
      status: "info",
      message,
    })),
  );
  const io = req.app.get("io");
  if (io) {
    docs.forEach((notification) => {
      io.to(`user:${notification.recipientId}`).emit("import:notification", {
        ...notification.toObject(),
        id: notification._id.toString(),
      });
    });
  }
};

const getVisibleUsers = async (manager) => {
  if (isAdmin(manager)) {
    return User.find({ designation: { $in: QA_DESIGNATIONS } })
      .select("name username email employeeCode designation department managerId dateOfJoining")
      .sort("name");
  }
  return User.find({
    $or: [
      { managerId: manager._id, designation: { $in: QA_DESIGNATIONS } },
      { designation: SENIOR_QUALITY_ANALYST_DESIGNATION },
    ],
  })
    .select("name username email employeeCode designation department managerId dateOfJoining")
    .sort("name");
};

const getManagedEmployeeIds = async (manager) => {
  if (isAdmin(manager)) return null;
  return User.distinct("_id", {
    managerId: manager._id,
    designation: { $in: QA_DESIGNATIONS },
  });
};

const assertEmployeeVisible = async (manager, employeeId) => {
  if (!mongoose.isValidObjectId(employeeId)) fail("Select a valid Quality employee.");
  const employee = await User.findById(employeeId).populate("role", "name");
  if (!employee || !QA_DESIGNATIONS.includes(employee.designation)) {
    fail("The selected user must be a Quality Analyst or Senior Quality Analyst.");
  }
  if (!isAdmin(manager) && String(employee.managerId || "") !== String(manager._id)) {
    fail("You can only assign work to your Quality team.");
  }
  return employee;
};

const assertQualityTaskEmployee = async (employeeId) => {
  if (!mongoose.isValidObjectId(employeeId)) fail("Select a valid Quality employee.");
  const employee = await User.findById(employeeId);
  if (!employee || !QA_DESIGNATIONS.includes(employee.designation)) {
    fail("The selected user must be a Quality Analyst or Senior Quality Analyst.");
  }
  return employee;
};

const assertSeniorReviewerVisible = async (manager, employeeId) => {
  if (!mongoose.isValidObjectId(employeeId)) fail("Select a valid Senior Quality Analyst.");
  const employee = await User.findById(employeeId).populate("role", "name");
  if (!employee || employee.designation !== SENIOR_QUALITY_ANALYST_DESIGNATION) {
    fail("The reviewer must be a Senior Quality Analyst.");
  }
  return employee;
};

const getFeedbackScoring = (settings) => settings.feedbackScoring.toObject();

const getMappedResourceIdsForQa = (settings, qaEmployeeId) =>
  (settings.feedbackMappings || [])
    .filter(
      (mapping) =>
        String(mapping.qaEmployeeId) === String(qaEmployeeId),
    )
    .map((mapping) => String(mapping.resourceEmployeeId));

const assertRectificationQualityAccess = async (req, rectification) => {
  if (isQualityManager(req.user) || isAdmin(req.user)) return;
  if (isSeniorQualityEmployee(req.user)) return;
  if (
    req.user?.designation !== QUALITY_ANALYST_DESIGNATION ||
    !isQualityEmployee(req.user)
  ) {
    fail("Only the mapped Quality Analyst or a manager can work on this rectification.", 403);
  }
  const settings = await getSettings();
  const mappedResourceIds = getMappedResourceIdsForQa(
    settings,
    req.user._id,
  );
  if (!mappedResourceIds.includes(String(rectification.uploadedBy))) {
    fail("This rectification belongs to a different Quality Analyst's reporting group.", 403);
  }
};

const isDateInReportingMonth = (value, month, year) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "numeric",
  }).formatToParts(date);
  return (
    Number(parts.find((part) => part.type === "month")?.value) === month &&
    Number(parts.find((part) => part.type === "year")?.value) === year
  );
};

const campaignContainsResearchAnalyst = async (file, resource) => {
  const resolvedPath = path.resolve(STORAGE_DIR, file.storageKey);
  if (path.dirname(resolvedPath) !== STORAGE_DIR) {
    fail("Invalid stored campaign file path.", 500);
  }
  const buffer = await fs.readFile(resolvedPath);
  let workbook;
  try {
    workbook = XLSX.read(buffer, { type: "buffer", cellDates: false });
  } catch {
    fail("The campaign workbook could not be read.", 500);
  }
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) fail("The campaign workbook has no worksheet.", 500);
  const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
    header: 1,
    blankrows: false,
    raw: true,
  });
  const normalizedColumns = (rows[0] || []).map((value) =>
    String(value || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ""),
  );
  const codeIndex = normalizedColumns.indexOf("employeecode");
  const nameIndex = normalizedColumns.indexOf("employeename");
  if (codeIndex < 0 || nameIndex < 0) {
    fail("The campaign workbook must include Employee Code and Employee Name columns.");
  }
  const resourceCode = String(resource.employeeCode || "").trim().toLowerCase();
  const resourceName = String(resource.name || resource.username || "")
    .trim()
    .toLowerCase();
  return rows.slice(1).some((row) => {
    const code = String(row[codeIndex] || "").trim().toLowerCase();
    const name = String(row[nameIndex] || "").trim().toLowerCase();
    return (
      (resourceCode && code === resourceCode) ||
      (resourceName && name === resourceName)
    );
  });
};

const normalizeColumnName = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");

const NP_PROMOTION_HEADERS = [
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
];

const NP_PROMOTION_COLUMN_ALIASES = {
  Date: ["date", "campaigndate", "createddate", "senddate"],
  "First Name": ["firstname", "givenname", "firstnamegivenname"],
  "Last Name": ["lastname", "surname", "familyname"],
  "Company Name": ["companyname", "company", "accountname", "organization"],
  "Job Title": ["jobtitle", "title", "designation"],
  "Job Level": ["joblevel", "seniority", "level"],
  "Email Address": ["emailaddress", "email", "workemail", "businessemail"],
  "Phone Number": ["phonenumber", "phone", "mobile", "mobilephone", "contactnumber"],
  "Address 1": ["address1", "address", "streetaddress", "street"],
  "City": ["city", "town"],
  "State": ["state", "province", "region"],
  "Zipcode": ["zipcode", "postalcode", "zip", "pincode"],
  "Country": ["country", "countryname"],
  "Industry": ["industry", "industrytype"],
  "Employee Size": ["employeesize", "employees", "companysize", "headcount"],
  "Company Revenue": ["companyrevenue", "revenue", "annualrevenue"],
  "Lead Source": ["leadsource", "source", "origin"],
};

const findSourceColumnIndex = (normalizedColumns, header) =>
  normalizedColumns.findIndex(
    (column) =>
      column === normalizeColumnName(header) ||
      NP_PROMOTION_COLUMN_ALIASES[header].includes(column),
  );

const buildNpPromotionWorkbook = async (file, month, year) => {
  const sourcePath = path.resolve(STORAGE_DIR, file.storageKey);
  if (path.dirname(sourcePath) !== STORAGE_DIR) {
    fail("Invalid stored campaign file path.", 500);
  }
  const sourceBuffer = await fs.readFile(sourcePath);
  const source = readQualityWorkbook(sourceBuffer, "Campaign workbook");
  const sourceColumns = (source.rows[0] || []).map(normalizeColumnName);
  const sourceColumnIndexes = Object.fromEntries(
    NP_PROMOTION_HEADERS.map((header) => [
      header,
      findSourceColumnIndex(sourceColumns, header),
    ]),
  );
  const sourceLeadRows = source.rows.slice(1).filter((row) =>
    Array.isArray(row) &&
    row.some(
      (value) =>
        value !== null &&
        value !== undefined &&
        String(value).trim() !== "",
    ),
  );
  if (!sourceLeadRows.length) {
    fail("The selected campaign contains no lead rows.", 409);
  }
  const fallbackDate = file.campaignDate || new Date(year, month - 1, 1);
  const promotionRows = sourceLeadRows.map((sourceRow) =>
    NP_PROMOTION_HEADERS.map((header) => {
      const sourceIndex = sourceColumnIndexes[header];
      if (header === "Date" && sourceIndex < 0) return fallbackDate;
      return sourceIndex >= 0 ? sourceRow[sourceIndex] ?? "" : "";
    }),
  );
  const outputWorkbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    outputWorkbook,
    XLSX.utils.aoa_to_sheet([NP_PROMOTION_HEADERS, ...promotionRows]),
    "NP Promotion",
  );
  const buffer = XLSX.write(outputWorkbook, {
    bookType: "xlsx",
    type: "buffer",
    cellDates: true,
  });
  const safeCampaignName = file.campaignName.replace(/[<>:"/\\|?*]/g, "_");
  return {
    buffer,
    leadCount: promotionRows.length,
    originalName: `${safeCampaignName} - NP Promotion.xlsx`,
  };
};

const normalizeRectificationIdentity = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/(www\.)?/, "")
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "");

const readQualityWorkbook = (buffer, label) => {
  let workbook;
  try {
    workbook = XLSX.read(buffer, { type: "buffer", cellDates: false });
  } catch {
    fail(`${label} is not a valid Excel workbook.`);
  }
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) fail(`${label} does not contain a worksheet.`);
  const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
    header: 1,
    blankrows: false,
    raw: true,
  });
  return { workbook, sheetName, rows };
};

const findCampaignFilesForRectification = async (campaignName, month, year) => {
  const normalizedName = String(campaignName || "").trim().toLowerCase();
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1));
  const files = await QualityFile.find({
    $or: [
      { createdAt: { $gte: start, $lt: end } },
      { campaignDate: { $gte: start, $lt: end } },
    ],
  }).lean();
  if (!normalizedName) return files;
  const exactMatches = files.filter(
    (file) =>
      String(file.campaignName || "").trim().toLowerCase() === normalizedName,
  );
  if (exactMatches.length) return exactMatches;
  return files.filter((file) =>
    [file.campaignName, file.campaignKey, file.campaignId].some((candidate) =>
      isRectificationCampaignNameMatch(campaignName, candidate),
    ),
  );
};

export const buildRectificationPreview = async ({
  buffer,
  rows: providedRows,
  month,
  year,
}) => {
  const { rows } = providedRows
    ? { rows: providedRows }
    : readQualityWorkbook(buffer, "Rectification workbook");
  if (rows.length < 2) {
    fail("The rectification workbook contains no lead rows.");
  }
  const headers = rows[0].map((value, index) =>
    String(value || `Column ${index + 1}`).trim(),
  );
  const normalizedHeaders = headers.map(normalizeColumnName);
  const campaignIndex = normalizedHeaders.indexOf("campaign");
  const codeIndex = normalizedHeaders.indexOf("employeecode");
  const nameIndex = normalizedHeaders.indexOf("employeename");
  const emailIndex = normalizedHeaders.indexOf("emailaddress");
  const originalEmailIndex = normalizedHeaders.indexOf("originalauditedemail");
  const linkedInIndex = normalizedHeaders.indexOf("linkedinprofilelink");
  if (codeIndex < 0 || nameIndex < 0) {
    fail("Rectification workbook must include Employee Code and Employee Name columns.");
  }
  if (campaignIndex < 0) {
    fail("Rectification workbook must include a Campaign column.");
  }
  const keyIndexes = new Set([campaignIndex]);
  const changes = [];
  const unmatchedRows = [];
  const campaignFilesByName = new Map();
  const sourceWorkbooks = new Map();
  const getSourceWorkbook = async (file) => {
    const fileKey = String(file._id);
    if (!sourceWorkbooks.has(fileKey)) {
      const sourceBuffer = await fs.readFile(
        path.resolve(STORAGE_DIR, file.storageKey),
      );
      sourceWorkbooks.set(
        fileKey,
        readQualityWorkbook(sourceBuffer, "Campaign workbook"),
      );
    }
    return sourceWorkbooks.get(fileKey);
  };

  for (let rowIndex = 1; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex] || [];
    if (!row.some((value) => value !== null && value !== undefined && String(value).trim() !== "")) {
      continue;
    }
    const campaignName = String(row[campaignIndex] || "").trim();
    const employeeCode = String(row[codeIndex] || "").trim();
    const employeeName = String(row[nameIndex] || "").trim();
    const campaignKey = campaignName.toLowerCase();
    if (!campaignFilesByName.has(campaignKey)) {
      campaignFilesByName.set(
        campaignKey,
        await findCampaignFilesForRectification(campaignName, month, year),
      );
    }
    const files = campaignFilesByName.get(campaignKey);
    if (!files.length) {
      unmatchedRows.push({
        rowNumber: rowIndex + 1,
        campaignName,
        employeeCode,
        employeeName,
        emailAddress: emailIndex >= 0 ? String(row[emailIndex] || "") : "",
        linkedInProfileLink:
          linkedInIndex >= 0 ? String(row[linkedInIndex] || "") : "",
        reason: campaignName
          ? "No campaign file with this name was found for the selected month."
          : "No campaign files were found for the selected month.",
      });
      continue;
    }
    const findMatchingRows = async (inputValue, targetColumns) => {
      const matches = [];
      const normalizedValue = normalizeRectificationIdentity(inputValue);
      if (!normalizedValue) return matches;
      for (const file of files) {
        const source = await getSourceWorkbook(file);
        const sourceHeaders = source.rows[0].map((value, index) =>
          String(value || `Column ${index + 1}`).trim(),
        );
        const sourceNormalized = sourceHeaders.map(normalizeColumnName);
        const targetIndexes = targetColumns
          .map((column) => sourceNormalized.indexOf(column))
          .filter((index) => index >= 0);
        if (!targetIndexes.length) continue;

        source.rows.slice(1).forEach((sourceRow, sourceRowIndex) => {
          if (
            targetIndexes.some(
              (columnIndex) =>
                normalizeRectificationIdentity(sourceRow[columnIndex]) ===
                normalizedValue,
            )
          ) {
            matches.push({
              file,
              source,
              sourceHeaders,
              sourceNormalized,
              sourceRowIndex: sourceRowIndex + 1,
            });
          }
        });
      }
      return matches;
    };
    const identityCandidates = [
      linkedInIndex >= 0
        ? {
            value: row[linkedInIndex],
            columns: ["linkedinprofilelink", "linkedinprofilelinksn"],
          }
        : null,
      originalEmailIndex >= 0
        ? { value: row[originalEmailIndex], columns: ["emailaddress"] }
        : null,
      emailIndex >= 0
        ? { value: row[emailIndex], columns: ["emailaddress"] }
        : null,
    ].filter(Boolean);
    let matchingRows = [];
    for (const identity of identityCandidates) {
      matchingRows = await findMatchingRows(identity.value, identity.columns);
      if (matchingRows.length) break;
    }
    for (const match of matchingRows) {
      const { file, source, sourceHeaders, sourceNormalized, sourceRowIndex } = match;
      for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
        if (keyIndexes.has(columnIndex)) continue;
        const sourceColumnIndex = sourceNormalized.indexOf(
          normalizedHeaders[columnIndex],
        );
        if (sourceColumnIndex < 0) continue;
        const before = source.rows[sourceRowIndex]?.[sourceColumnIndex] ?? "";
        const after = row[columnIndex];
        if (
          after !== null &&
          after !== undefined &&
          String(after).trim() !== "" &&
          String(before ?? "") !== String(after ?? "")
        ) {
          changes.push({
            fileId: file._id,
            campaignName: file.campaignName,
            sourceRowIndex,
            sourceColumnIndex,
            columnName: sourceHeaders[sourceColumnIndex],
            employeeCode,
            employeeName,
            leadEmailAddress:
              emailIndex >= 0 ? String(row[emailIndex] || "") : "",
            linkedInProfileLink:
              linkedInIndex >= 0 ? String(row[linkedInIndex] || "") : "",
            before,
            after,
          });
        }
      }
    }
    if (!matchingRows.length) {
      unmatchedRows.push({
        rowNumber: rowIndex + 1,
        campaignName,
        employeeCode,
        employeeName,
        emailAddress: emailIndex >= 0 ? String(row[emailIndex] || "") : "",
        linkedInProfileLink:
          linkedInIndex >= 0 ? String(row[linkedInIndex] || "") : "",
        reason:
          "No matching LinkedIn Profile Link or email address was found in this month's campaign files.",
      });
    }
  }
  return { changes, unmatchedRows };
};

const buildRectificationChangesFromReview = async ({
  rows,
  month,
  year,
}) => {
  const headers = (rows[0] || []).map((value, index) =>
    String(value || `Column ${index + 1}`).trim(),
  );
  const normalizedHeaders = headers.map(normalizeColumnName);
  const getIndex = (name) => normalizedHeaders.indexOf(normalizeColumnName(name));
  const campaignIndex = getIndex("Campaign");
  const codeIndex = getIndex("Employee Code");
  const nameIndex = getIndex("Employee Name");
  const emailIndex = getIndex("Lead Email Address");
  const linkedInIndex = getIndex("LinkedIn Profile Link");
  const fieldIndex = getIndex("Field / Column");
  const proposedIndex = getIndex("Proposed value (green)");
  const campaignRowIndex = getIndex("Campaign row");
  if (
    campaignIndex < 0 ||
    fieldIndex < 0 ||
    proposedIndex < 0 ||
    campaignRowIndex < 0
  ) {
    fail("The updated review workbook is missing required Field Changes columns.");
  }
  const changes = [];
  const seen = new Set();
  for (const [rowOffset, row] of rows.slice(1).entries()) {
    if (
      !row.some(
        (value) =>
          value !== null &&
          value !== undefined &&
          String(value).trim() !== "",
      )
    ) {
      continue;
    }
    const campaignName = String(row[campaignIndex] || "").trim();
    const employeeCode = codeIndex >= 0 ? String(row[codeIndex] || "").trim() : "";
    const employeeName = nameIndex >= 0 ? String(row[nameIndex] || "").trim() : "";
    const leadEmailAddress =
      emailIndex >= 0 ? String(row[emailIndex] || "").trim() : "";
    const linkedInProfileLink =
      linkedInIndex >= 0 ? String(row[linkedInIndex] || "").trim() : "";
    const columnName = String(row[fieldIndex] || "").trim();
    const after = row[proposedIndex];
    const sourceRowIndex = Number(row[campaignRowIndex]);
    if (
      !campaignName ||
      !columnName ||
      after === null ||
      after === undefined ||
      String(after).trim() === "" ||
      !Number.isInteger(sourceRowIndex) ||
      sourceRowIndex < 1
    ) {
      fail(`Field Changes row ${rowOffset + 2} is incomplete.`);
    }
    const files = await findCampaignFilesForRectification(
      campaignName,
      month,
      year,
    );
    if (!files.length) {
      fail(`No campaign file was found for ${campaignName}.`);
    }
    let resolved;
    for (const file of files) {
      const sourceBuffer = await fs.readFile(
        path.resolve(STORAGE_DIR, file.storageKey),
      );
      const source = readQualityWorkbook(sourceBuffer, "Campaign workbook");
      const sourceHeaders = (source.rows[0] || []).map((value, index) =>
        String(value || `Column ${index + 1}`).trim(),
      );
      const sourceNormalized = sourceHeaders.map(normalizeColumnName);
      const sourceColumnIndex = sourceNormalized.indexOf(
        normalizeColumnName(columnName),
      );
      const sourceRow = source.rows[sourceRowIndex];
      if (sourceColumnIndex < 0 || !sourceRow) continue;
      const identityMatches =
        (linkedInProfileLink &&
          sourceNormalized.some(
            (name, index) =>
              ["linkedinprofilelink", "linkedinprofilelinksn"].includes(name) &&
              normalizeRectificationIdentity(sourceRow[index]) ===
                normalizeRectificationIdentity(linkedInProfileLink),
          )) ||
        (leadEmailAddress &&
          sourceNormalized.some(
            (name, index) =>
              ["emailaddress", "originalauditedemail"].includes(name) &&
              normalizeRectificationIdentity(sourceRow[index]) ===
                normalizeRectificationIdentity(leadEmailAddress),
          ));
      const codeIndexInSource = sourceNormalized.indexOf("employeecode");
      const nameIndexInSource = sourceNormalized.indexOf("employeename");
      const employeeMatches =
        codeIndexInSource >= 0 &&
        String(sourceRow[codeIndexInSource] || "").trim() === employeeCode &&
        (
          nameIndexInSource < 0 ||
          String(sourceRow[nameIndexInSource] || "").trim().toLowerCase() ===
            employeeName.toLowerCase()
        );
      if (!identityMatches && !employeeMatches) continue;
      resolved = {
        file,
        sourceColumnIndex,
        sourceRowIndex,
        before: sourceRow[sourceColumnIndex] ?? "",
      };
      break;
    }
    if (!resolved) {
      fail(
        `Field Changes row ${rowOffset + 2} did not match a campaign lead.`,
      );
    }
    const key = `${resolved.file._id}:${sourceRowIndex}:${resolved.sourceColumnIndex}`;
    if (seen.has(key)) {
      fail(`Field Changes row ${rowOffset + 2} duplicates another change.`);
    }
    seen.add(key);
    changes.push({
      fileId: resolved.file._id,
      campaignName: resolved.file.campaignName,
      sourceRowIndex,
      sourceColumnIndex: resolved.sourceColumnIndex,
      columnName,
      employeeCode,
      employeeName,
      leadEmailAddress,
      linkedInProfileLink,
      before: resolved.before,
      after,
    });
  }
  return changes;
};

const prepareQaCommentRectificationUpdates = async (file, changes, actorId) => {
  const assignments = await QualityAssignment.find({ fileId: file._id });
  const prepared = [];
  for (const assignment of assignments) {
    const latestQaComment = getLatestAuditUpload(assignment, "qa-comment");
    if (!latestQaComment) continue;
    const resolvedPath = path.resolve(STORAGE_DIR, latestQaComment.storageKey);
    if (path.dirname(resolvedPath) !== STORAGE_DIR) {
      fail("Invalid stored QA comment workbook path.", 500);
    }
    const source = readQualityWorkbook(
      await fs.readFile(resolvedPath),
      "QA comment workbook",
    );
    const headers = (source.rows[0] || []).map((value, index) =>
      String(value || `Column ${index + 1}`).trim(),
    );
    const normalizedHeaders = headers.map(normalizeColumnName);
    const linkedInIndexes = [
      "linkedinprofilelink",
      "linkedinprofilelinksn",
    ]
      .map((name) => normalizedHeaders.indexOf(name))
      .filter((index) => index >= 0);
    const emailIndexes = ["emailaddress", "originalauditedemail"]
      .map((name) => normalizedHeaders.indexOf(name))
      .filter((index) => index >= 0);
    const codeIndex = normalizedHeaders.indexOf("employeecode");
    const nameIndex = normalizedHeaders.indexOf("employeename");
    let changed = false;
    for (const change of changes) {
      const matchingRowIndex = source.rows.slice(1).findIndex((row) => {
        const identityMatches =
          (
            normalizeRectificationIdentity(change.linkedInProfileLink) &&
            linkedInIndexes.some(
              (index) =>
                normalizeRectificationIdentity(row[index]) ===
                normalizeRectificationIdentity(change.linkedInProfileLink),
            )
          ) ||
          (
            normalizeRectificationIdentity(change.leadEmailAddress) &&
            emailIndexes.some(
              (index) =>
                normalizeRectificationIdentity(row[index]) ===
                normalizeRectificationIdentity(change.leadEmailAddress),
            )
          );
        const employeeMatches =
          codeIndex >= 0 &&
          String(row[codeIndex] || "").trim() ===
            String(change.employeeCode || "").trim();
        const nameMatches =
          nameIndex >= 0 &&
          String(row[nameIndex] || "").trim().toLowerCase() ===
            String(change.employeeName || "").trim().toLowerCase();
        return identityMatches || (employeeMatches && nameMatches);
      });
      if (matchingRowIndex < 0) continue;
      const sourceColumnIndex = normalizedHeaders.indexOf(
        normalizeColumnName(change.columnName),
      );
      if (sourceColumnIndex < 0) continue;
      source.rows[matchingRowIndex + 1][sourceColumnIndex] = change.after;
      changed = true;
    }
    if (!changed) continue;
    const updatedWorkbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      updatedWorkbook,
      XLSX.utils.aoa_to_sheet(source.rows),
      source.sheetName,
    );
    const buffer = XLSX.write(updatedWorkbook, {
      type: "buffer",
      bookType: "xlsx",
      cellDates: true,
    });
    prepared.push({
      assignment,
      buffer,
      originalName: `${path.parse(latestQaComment.originalName).name} - rectified.xlsx`,
      size: buffer.length,
      uploadedAt: new Date(),
      uploadedBy: actorId,
    });
  }
  return prepared;
};

const getEmployeeFeedbackKpi = async (employeeId, month, year) => {
  const tracker = await QualityFeedbackTracker.findOne({ employeeId, month, year }).lean();
  if (!tracker) return null;
  const entries = await QualityFeedbackEntry.find({ trackerId: tracker._id })
    .select("resourceId cycle reviewStatus")
    .lean();
  return calculateRAFeedbackKpi({
    assignedResourceCount: tracker.assignedRaIds.length,
    entries,
    config: tracker.scoringSnapshot,
  });
};

const getFileForCurrentAssignment = async (assignmentId) => {
  const assignment = await QualityAssignment.findById(assignmentId);
  if (!assignment) fail("Assignment not found.", 404);
  const file = await QualityFile.findById(assignment.fileId);
  if (!file) fail("Campaign file not found.", 404);
  return { assignment, file };
};

const getLatestAuditUpload = (assignment, fileType) =>
  [...(assignment.auditFileUploads || [])]
    .reverse()
    .find(
      (upload) =>
        upload.fileType === fileType ||
        (fileType === "rpf" &&
          ["senior-rpf", "manager-rpf"].includes(upload.fileType)),
    );

const hasCurrentManagerRpf = (assignment) => {
  const qaComment = getLatestAuditUpload(assignment, "qa-comment");
  const rpf = getLatestAuditUpload(assignment, "rpf");
  return isManagerRpfCurrent(qaComment, rpf);
};

const getSeniorReviewGroup = async (assignment, file, { requireReady = true } = {}) => {
  const query = {
    fileId: file._id,
    status: { $nin: ["reassigned", "cancelled", "approved"] },
  };
  if (assignment.seniorReviewerId) {
    query.seniorReviewerId = assignment.seniorReviewerId;
  } else {
    query._id = assignment._id;
  }
  const members = await QualityAssignment.find(query).sort("assignedAt");
  if (!members.length) members.push(assignment);
  if (
    requireReady &&
    members.some(
      (member) =>
        member.status !== "senior_review" ||
        !getLatestAuditUpload(member, "qa-comment") ||
        !getLatestAuditUpload(member, "rpf"),
    )
  ) {
    fail("Senior QA review will be available after every assigned analyst uploads both workbooks.", 409);
  }
  return members;
};

const getManagerReviewGroup = async (req, assignment, file, { requireReady = true } = {}) => {
  const query = {
    fileId: file._id,
    status: { $nin: ["reassigned", "cancelled", "approved"] },
  };
  const visibleEmployeeIds = isAdmin(req.user)
    ? null
    : await getManagedEmployeeIds(req.user);
  if (visibleEmployeeIds !== null) {
    query.employeeId = { $in: visibleEmployeeIds };
  }
  const members = await QualityAssignment.find(query).sort("assignedAt");
  if (!members.some((member) => String(member._id) === String(assignment._id))) {
    members.push(assignment);
  }
  if (
    requireReady &&
    members.some(
      (member) =>
        member.status !== "manager_review" ||
        !getLatestAuditUpload(member, "qa-comment") ||
        !getLatestAuditUpload(member, "rpf"),
    )
  ) {
    fail("Manager review will be available after Senior QA approves every assigned analyst's work.", 409);
  }
  return members;
};

const readAuditWorkbookRows = async (upload) => {
  const resolvedPath = path.resolve(STORAGE_DIR, upload.storageKey);
  if (path.dirname(resolvedPath) !== STORAGE_DIR) fail("Invalid stored audit file path.", 500);
  const buffer = await fs.readFile(resolvedPath);
  let workbook;
  try {
    workbook = XLSX.read(buffer, { type: "buffer", cellDates: false });
  } catch {
    fail("The stored audit workbook could not be read.", 500);
  }
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) fail("The stored audit workbook has no worksheet.", 500);
  const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
    header: 1,
    blankrows: false,
    raw: true,
  });
  if (!rows.length) fail("The stored audit workbook has no header row.", 409);
  return rows;
};

const buildMergedAuditWorkbook = async (assignments, fileType) => {
  const uploads = assignments.map((assignment) =>
    getLatestAuditUpload(assignment, fileType),
  );
  if (uploads.some((upload) => !upload)) {
    fail(`Every analyst must upload a ${fileType === "rpf" ? "RPF" : "QA comment"} workbook first.`, 409);
  }
  if (fileType === "rpf") {
    const reviewerUploads = uploads.map((upload) =>
      ["senior-rpf", "manager-rpf"].includes(upload.fileType) ? upload : null,
    );
    if (reviewerUploads.every(Boolean)) {
      const storageKeys = new Set(reviewerUploads.map((upload) => upload.storageKey));
      if (storageKeys.size === 1) {
        const upload = reviewerUploads[0];
        const resolvedPath = path.resolve(STORAGE_DIR, upload.storageKey);
        if (path.dirname(resolvedPath) !== STORAGE_DIR) fail("Invalid stored audit file path.", 500);
        return {
          buffer: await fs.readFile(resolvedPath),
          originalName: upload.originalName,
        };
      }
    }
  }
  if (uploads.length === 1) {
    const upload = uploads[0];
    const resolvedPath = path.resolve(STORAGE_DIR, upload.storageKey);
    if (path.dirname(resolvedPath) !== STORAGE_DIR) fail("Invalid stored audit file path.", 500);
    return {
      buffer: await fs.readFile(resolvedPath),
      originalName: upload.originalName,
    };
  }

  const workbookRows = await Promise.all(uploads.map(readAuditWorkbookRows));
  const header = workbookRows[0][0].map((value) => String(value ?? "").trim());
  const combinedRows = [...workbookRows[0]];
  for (const rows of workbookRows.slice(1)) {
    const candidateHeader = rows[0].map((value) => String(value ?? "").trim());
    if (
      candidateHeader.length !== header.length ||
      candidateHeader.some((value, index) => value !== header[index])
    ) {
      fail("Analyst workbooks have different column headers and cannot be combined.", 409);
    }
    combinedRows.push(...rows.slice(1));
  }
  const mergedWorkbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    mergedWorkbook,
    XLSX.utils.aoa_to_sheet(combinedRows),
    fileType === "rpf" ? "Combined RPF" : "Combined QA Comments",
  );
  return {
    buffer: XLSX.write(mergedWorkbook, { type: "buffer", bookType: "xlsx" }),
    originalName: `combined-${fileType}.xlsx`,
  };
};

const assertAssignmentAccess = async (
  req,
  assignment,
  file,
  { requireCurrent = true, allowSeniorReviewer = false } = {},
) => {
  if (isQualityManager(req.user)) {
    await assertEmployeeVisible(req.user, assignment.employeeId);
    return;
  }
  if (
    allowSeniorReviewer &&
    isSeniorQualityEmployee(req.user) &&
    (
      String(assignment.seniorReviewerId || "") === String(req.user._id) ||
      (
        !assignment.seniorReviewerId &&
        ["senior_review", "submitted"].includes(assignment.status)
      )
    )
  ) {
    if (
      requireCurrent &&
      (
        ["reassigned", "cancelled"].includes(assignment.status) ||
        (
          !assignment.leadRowIndices?.length &&
          String(file.primaryAssignmentId || "") !== String(assignment._id)
        )
      )
    ) {
      fail("This assignment has been replaced and is no longer active.", 403);
    }
    return;
  }
  if (!isQualityEmployee(req.user) || String(assignment.employeeId) !== String(req.user._id)) {
    fail("You can only access assignments made to you.", 403);
  }
  if (
    requireCurrent &&
    (
      ["reassigned", "cancelled"].includes(assignment.status) ||
      (
        !assignment.leadRowIndices?.length &&
        String(file.primaryAssignmentId || "") !== String(assignment._id)
      )
    )
  ) {
    fail("This assignment has been replaced and is no longer active.", 403);
  }
};

const assertQualityFileAccess = async (req, file) => {
  if (isAdmin(req.user)) return;
  if (isQualityManager(req.user)) {
    if (String(file.uploadedBy) === String(req.user._id)) return;
    if (file.status === "unassigned" || !file.primaryAssignmentId) return;
    const assignments = await QualityAssignment.find({
      fileId: file._id,
      status: { $nin: ["reassigned", "cancelled"] },
    }).select("employeeId");
    for (const assignment of assignments) {
      try {
        await assertEmployeeVisible(req.user, assignment.employeeId);
        return;
      } catch (error) {
        if (error.status !== 400) throw error;
      }
    }
    fail("You can only view files uploaded by you or assigned to your Quality team.", 403);
  }
  if (!isQualityEmployee(req.user)) {
    fail("You do not have Quality Management access.", 403);
  }
  if (isSeniorQualityEmployee(req.user) && (file.status === "unassigned" || !file.primaryAssignmentId)) {
    return;
  }
  if (
    !(await QualityAssignment.exists({
      fileId: file._id,
      status: { $nin: ["reassigned", "cancelled"] },
      $or: [{ employeeId: req.user._id }, { seniorReviewerId: req.user._id }],
    }))
  ) {
    fail("This campaign file has not been assigned to you.", 403);
  }
};

const appendAssignmentActivity = (assignment, event, user, note = "") => {
  assignment.activity.push({ event, actorId: user._id, at: new Date(), note });
};

export const getQualityOverview = async (req, res, next) => {
  try {
    const manager = isQualityManager(req.user);
    const seniorReviewer = isSeniorQualityEmployee(req.user);
    const managedEmployeeIds = manager ? await getManagedEmployeeIds(req.user) : null;
    const assignmentFilter = manager
      ? managedEmployeeIds === null
        ? {}
        : { employeeId: { $in: managedEmployeeIds } }
      : seniorReviewer
        ? {
            $or: [
              { seniorReviewerId: req.user._id },
              {
                seniorReviewerId: null,
                status: { $in: ["submitted", "senior_review"] },
              },
              {
                seniorReviewerId: { $exists: false },
                status: { $in: ["submitted", "senior_review"] },
              },
            ],
          }
        : { employeeId: req.user._id };
    const assignedIds = await QualityAssignment.distinct("_id", assignmentFilter);
    const assignedFileIds = await QualityAssignment.distinct("fileId", { _id: { $in: assignedIds } });
    const fileFilter = manager
      ? managedEmployeeIds === null
        ? {}
        : {
            $or: [
              { uploadedBy: req.user._id },
              { _id: { $in: assignedFileIds } },
            ],
          }
      : { _id: { $in: assignedFileIds } };
    const [files, assignments, tasks, pendingIssues] = await Promise.all([
      QualityFile.countDocuments(fileFilter),
      QualityAssignment.countDocuments({
        ...assignmentFilter,
        status: {
          $in: ["assigned", "in_progress", "paused", "submitted", "senior_review", "manager_review", "rework", "manager_rework"],
        },
      }),
      QualityTask.countDocuments({
        ...assignmentFilter,
        status: { $in: ["assigned", "in_progress", "paused", "submitted"] },
      }),
      isQualityManager(req.user)
        ? QualityIssue.countDocuments({
            ...assignmentFilter,
            status: "pending",
          })
        : QualityIssue.countDocuments({ employeeId: req.user._id, status: "pending" }),
    ]);
    res.json({ files, assignments, tasks, pendingIssues });
  } catch (error) {
    next(error);
  }
};

export const listEmailMarketingRecipients = async (req, res, next) => {
  try {
    const users = await User.find({ designation: "Email Marketing Executive" })
      .select("name username email employeeCode designation")
      .sort("name");
    res.json(users);
  } catch (error) {
    next(error);
  }
};

export const listQualityUsers = async (req, res, next) => {
  try {
    const users = isQualityEmployee(req.user)
      ? await User.find({ designation: { $in: QA_DESIGNATIONS } })
          .select("name username email employeeCode designation department managerId dateOfJoining")
          .sort("name")
      : await getVisibleUsers(req.user);
    res.json(users);
  } catch (error) {
    next(error);
  }
};

export const getQualityFeedbackOptions = async (req, res, next) => {
  try {
    const manager = isQualityManager(req.user);
    const settings = await getSettings();
    const qualityAnalysts = manager
      ? (await getVisibleUsers(req.user)).filter(
          (employee) => employee.designation === QUALITY_ANALYST_DESIGNATION,
        )
      : [];
    const resourceQuery = { department: "Operation" };
    const researchResources = await User.find(resourceQuery)
      .select("name username email employeeCode designation managerId")
      .sort("name");
    res.json({
      qualityAnalysts,
      researchResources,
      feedbackMappings: (settings.feedbackMappings || []).map((mapping) => ({
        qaEmployeeId: mapping.qaEmployeeId,
        resourceEmployeeId: mapping.resourceEmployeeId,
      })),
    });
  } catch (error) {
    next(error);
  }
};

export const listQualityFeedback = async (req, res, next) => {
  try {
    const month = safeNumber(req.query.month, "Month", { min: 1, max: 12 });
    const year = safeNumber(req.query.year, "Year", { min: 2000, max: 2100 });
    if (!Number.isInteger(month) || !Number.isInteger(year)) {
      fail("Month and year must be whole numbers.");
    }

    let query;
    if (isOperationUser(req.user)) {
      query = {
        assignedRaIds: req.user._id,
        month,
        year,
      };
    } else if (isQualityManager(req.user)) {
      const qualityAnalysts = (await getVisibleUsers(req.user))
        .filter((employee) => employee.designation === QUALITY_ANALYST_DESIGNATION)
        .map((employee) => employee._id);
      query = { employeeId: { $in: qualityAnalysts }, month, year };
    } else if (req.user.designation === QUALITY_ANALYST_DESIGNATION && isQualityEmployee(req.user)) {
      query = { employeeId: req.user._id, month, year };
    } else {
      res.json([]);
      return;
    }

    const trackers = await QualityFeedbackTracker.find(query)
      .populate("employeeId", "name username employeeCode designation")
      .populate("assignedRaIds", "name username employeeCode designation")
      .sort("employeeId")
      .lean();
    const entries = trackers.length
      ? await QualityFeedbackEntry.find({ trackerId: { $in: trackers.map((tracker) => tracker._id) } })
          .populate("resourceId", "name username employeeCode designation")
          .populate("submittedBy", "name username employeeCode designation")
          .populate("reviewedBy", "name username")
          .populate("fileId", "campaignName createdAt")
          .sort("feedbackDate")
          .lean()
      : [];
    const visibleEntries = isOperationUser(req.user)
      ? entries.filter(
          (entry) => String(entry.resourceId?._id || entry.resourceId) === String(req.user._id),
        )
      : entries;
    const entriesByTracker = new Map();
    visibleEntries.forEach((entry) => {
      const key = String(entry.trackerId);
      if (!entriesByTracker.has(key)) entriesByTracker.set(key, []);
      entriesByTracker.get(key).push(entry);
    });

    res.json(trackers.map((tracker) => {
      const trackerEntries = entriesByTracker.get(String(tracker._id)) || [];
      const scoring = calculateRAFeedbackKpi({
        assignedResourceCount: tracker.assignedRaIds.length,
        entries: trackerEntries.map((entry) => ({
          resourceId: entry.resourceId?._id,
          cycle: entry.cycle,
          reviewStatus: entry.reviewStatus,
        })),
        config: tracker.scoringSnapshot,
      });
      return { ...tracker, entries: trackerEntries, scoring };
    }));
  } catch (error) {
    next(error);
  }
};

export const saveQualityFeedbackTracker = async (req, res, next) => {
  try {
    if (!isQualityManager(req.user)) fail("Only the Quality manager can assign monthly feedback resources.", 403);
    const employee = await assertEmployeeVisible(req.user, req.body.employeeId);
    if (employee.designation !== QUALITY_ANALYST_DESIGNATION) {
      fail("The feedback KPI tracker is available for Quality Analysts only.");
    }
    const month = safeNumber(req.body.month, "Month", { min: 1, max: 12 });
    const year = safeNumber(req.body.year, "Year", { min: 2000, max: 2100 });
    if (!Number.isInteger(month) || !Number.isInteger(year)) {
      fail("Month and year must be whole numbers.");
    }
    const settings = await getSettings();
    const resourceIds = [
      ...new Set(
        (settings.feedbackMappings || [])
          .filter(
            (mapping) =>
              String(mapping.qaEmployeeId) === String(employee._id),
          )
          .map((mapping) => String(mapping.resourceEmployeeId)),
      ),
    ];
    if (!resourceIds.length) {
      fail("Add at least one assigned RA/LGE/EME resource for this Quality Analyst in Quality Management settings.");
    }
    if (resourceIds.some((resourceId) => !mongoose.isValidObjectId(resourceId))) {
      fail("Select valid Research Analyst resources.");
    }
    const resourceQuery = {
      _id: { $in: resourceIds },
      department: "Operation",
    };
    const resources = await User.find(resourceQuery).select("_id");
    if (resources.length !== resourceIds.length) {
      fail("The Quality settings mapping contains an invalid Operation resource.");
    }

    let tracker = await QualityFeedbackTracker.findOne({
      employeeId: employee._id,
      month,
      year,
    });
    const created = !tracker;
    if (tracker) {
      const removedIds = tracker.assignedRaIds
        .map(String)
        .filter((resourceId) => !resourceIds.includes(resourceId));
      if (
        removedIds.length &&
        await QualityFeedbackEntry.exists({
          trackerId: tracker._id,
          resourceId: { $in: removedIds },
        })
      ) {
        fail("A Research Analyst cannot be unassigned after feedback has been recorded for them.");
      }
      tracker.assignedRaIds = resourceIds;
      tracker.managerId = req.user._id;
      tracker.updatedBy = req.user._id;
      await tracker.save();
    } else {
      tracker = await QualityFeedbackTracker.create({
        employeeId: employee._id,
        managerId: req.user._id,
        month,
        year,
        assignedRaIds: resourceIds,
        scoringSnapshot: getFeedbackScoring(settings),
        createdBy: req.user._id,
        updatedBy: req.user._id,
      });
    }

    await notifyUsers(
      req,
      [employee._id],
      `Your RA feedback tracker for ${month}/${year} is ready. Submit one feedback within each half of the month for every assigned resource.`,
    );
    res.status(created ? 201 : 200).json({ tracker });
  } catch (error) {
    next(error);
  }
};

export const createQualityFeedbackEntry = async (req, res, next) => {
  try {
    if (
      req.user.designation !== QUALITY_ANALYST_DESIGNATION ||
      !isQualityEmployee(req.user)
    ) {
      fail("Only the assigned Quality Analyst can submit monthly RA feedback.", 403);
    }
    const resourceId = String(req.body.resourceId || "");
    if (!mongoose.isValidObjectId(resourceId)) {
      fail("Select a valid Operation user.");
    }
    if (req.body.communicatedVerbally !== true || req.body.documentedByEmail !== true) {
      fail("Feedback must be communicated verbally and documented by email.");
    }
    const initialDateText = String(
      req.body.feedbackDate || req.body.campaigns?.[0]?.feedbackDate || "",
    );
    const [initialDateYear, initialDateMonth] = initialDateText
      .split("-")
      .map(Number);
    const month = safeNumber(req.body.month ?? initialDateMonth, "Month", {
      min: 1,
      max: 12,
    });
    const year = safeNumber(req.body.year ?? initialDateYear, "Year", {
      min: 2000,
      max: 2100,
    });
    if (!Number.isInteger(month) || !Number.isInteger(year)) {
      fail("Month and year must be whole numbers.");
    }
    const campaigns = Array.isArray(req.body.campaigns)
      ? req.body.campaigns
      : [{
          fileId: req.body.fileId,
          feedbackDate: req.body.feedbackDate,
          feedback: req.body.feedback,
        }];
    if (!campaigns.length) fail("Select at least one campaign.");
    if (campaigns.length > 100) fail("Select no more than 100 campaigns at a time.");
    const campaignIds = campaigns.map((campaign) => String(campaign?.fileId || ""));
    if (
      campaignIds.some((fileId) => !mongoose.isValidObjectId(fileId)) ||
      new Set(campaignIds).size !== campaignIds.length
    ) {
      fail("Select valid, unique campaigns.");
    }
    const resource = await User.findById(resourceId).select(
      "name username employeeCode designation department",
    );
    if (!resource || !isOperationUser(resource)) {
      fail("Select a valid Operation user.");
    }
    const settings = await getSettings();
    const todayInIndia = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
    }).format(new Date());
    const campaignEntries = [];
    for (const campaign of campaigns) {
      const feedback = String(campaign.feedback || req.body.feedback || "").trim();
      if (!feedback) fail("Feedback details are required for every campaign.");
      const dateText = String(campaign.feedbackDate || req.body.feedbackDate || "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) {
        fail("Feedback date must be a valid YYYY-MM-DD date.");
      }
      const [dateYear, dateMonth, dateDay] = dateText.split("-").map(Number);
      const feedbackDate = new Date(Date.UTC(dateYear, dateMonth - 1, dateDay));
      if (
        Number.isNaN(feedbackDate.getTime()) ||
        feedbackDate.toISOString().slice(0, 10) !== dateText ||
        dateYear !== year ||
        dateMonth !== month
      ) {
        fail("Each feedback date must be a valid date in the selected reporting month.");
      }
      if (dateText > todayInIndia) {
        fail("Feedback dates cannot be in the future.");
      }
      const file = await QualityFile.findById(campaign.fileId);
      if (!file) fail("Campaign file not found.", 404);
      if (!isDateInReportingMonth(file.createdAt, month, year)) {
        fail("Every selected campaign must have been created in the feedback month.");
      }
      if (!(await campaignContainsResearchAnalyst(file, resource))) {
        fail("The selected Operation user is not listed in every selected campaign.");
      }
      const cycle = dateDay <= settings.feedbackScoring.firstHalfThroughDay
        ? "first_half"
        : "second_half";
      campaignEntries.push({ file, feedbackDate, cycle, feedback });
    }

    let tracker;
    if (req.params.trackerId) {
      tracker = await QualityFeedbackTracker.findOne({
        _id: req.params.trackerId,
        employeeId: req.user._id,
      });
      if (!tracker) fail("Monthly feedback tracker not found.", 404);
    } else {
      tracker = await QualityFeedbackTracker.findOne({
        employeeId: req.user._id,
        month,
        year,
      });
    }
    if (tracker && (tracker.month !== month || tracker.year !== year)) {
      fail("Monthly feedback tracker does not match the selected reporting month.", 409);
    }
    if (!tracker) {
      if (!req.user.managerId) {
        fail("A reporting manager is required to create the monthly feedback tracker.");
      }
      tracker = await QualityFeedbackTracker.create({
        employeeId: req.user._id,
        managerId: req.user.managerId,
        month,
        year,
        assignedRaIds: [resourceId],
        scoringSnapshot: getFeedbackScoring(settings),
        createdBy: req.user._id,
        updatedBy: req.user._id,
      });
    } else if (!tracker.assignedRaIds.some((id) => String(id) === resourceId)) {
      tracker.assignedRaIds.push(resourceId);
      tracker.updatedBy = req.user._id;
      await tracker.save();
    }
    const entries = await QualityFeedbackEntry.insertMany(
      campaignEntries.map(({ file, feedbackDate, cycle, feedback }) => ({
        trackerId: tracker._id,
        employeeId: tracker.employeeId,
        resourceId,
        fileId: file._id,
        month: tracker.month,
        year: tracker.year,
        feedbackDate,
        cycle,
        feedback,
        communicatedVerbally: true,
        documentedByEmail: true,
        submittedBy: req.user._id,
      })),
    );
    await notifyUsers(
      req,
      [tracker.managerId],
      `${req.user.name || req.user.username || "Quality Analyst"} submitted ${entries.length} campaign feedback entr${entries.length === 1 ? "y" : "ies"} for manager validation.`,
    );
    res.status(201).json({ entry: entries[0], entries });
  } catch (error) {
    next(error);
  }
};

export const reviewQualityFeedbackEntry = async (req, res, next) => {
  try {
    if (!isQualityManager(req.user)) fail("Only the Quality manager can validate RA feedback.", 403);
    const entry = await QualityFeedbackEntry.findById(req.params.entryId);
    if (!entry) fail("RA feedback record not found.", 404);
    const tracker = await QualityFeedbackTracker.findById(entry.trackerId);
    if (!tracker) fail("Monthly feedback tracker not found.", 404);
    await assertEmployeeVisible(req.user, tracker.employeeId);
    if (entry.reviewStatus !== "pending") {
      fail("This feedback record has already been validated.", 409);
    }
    const action = req.body.action;
    if (!["correct", "incorrect"].includes(action)) fail("Choose correct or incorrect.");
    const note = String(req.body.note || "").trim();
    if (action === "incorrect" && !note) {
      fail("A reason is required when marking feedback incorrect.");
    }
    entry.reviewStatus = action;
    entry.reviewNote = note;
    entry.reviewedBy = req.user._id;
    entry.reviewedAt = new Date();
    await entry.save();
    await notifyUsers(
      req,
      [tracker.employeeId],
      action === "incorrect"
        ? `A feedback record was verified as incorrect: ${note}`
        : "A feedback record was verified as correct.",
    );
    res.json({ entry });
  } catch (error) {
    next(error);
  }
};

export const listQualityFiles = async (req, res, next) => {
  try {
    const manager = isQualityManager(req.user);
    const managedEmployeeIds = manager ? await getManagedEmployeeIds(req.user) : null;
    const seniorReviewer = isSeniorQualityEmployee(req.user);
    const assignmentQuery = manager
      ? managedEmployeeIds === null
        ? {}
        : { employeeId: { $in: managedEmployeeIds } }
      : seniorReviewer
        ? {
            $or: [
              { seniorReviewerId: req.user._id },
              { seniorReviewerId: null, status: { $in: ["submitted", "senior_review"] } },
              { seniorReviewerId: { $exists: false }, status: { $in: ["submitted", "senior_review"] } },
            ],
          }
        : { employeeId: req.user._id };
    const assignedIds = await QualityAssignment.distinct("_id", assignmentQuery);
    const assignedFileIds = await QualityAssignment.distinct("fileId", { _id: { $in: assignedIds } });
    const query = manager
      ? managedEmployeeIds === null
        ? {}
        : {
            $or: [
              { uploadedBy: req.user._id },
              { status: "unassigned" },
              { _id: { $in: assignedFileIds } },
            ],
          }
      : seniorReviewer
        ? {}
        : { _id: { $in: assignedFileIds } };
    const files = await QualityFile.find(query)
      .populate("uploadedBy", "name username email")
      .populate({
        path: "primaryAssignmentId",
        populate: { path: "employeeId", select: "name username employeeCode designation" },
      })
      .sort("-createdAt")
      .limit(500)
      .lean();
    const assignmentSummaries = await QualityAssignment.find(assignmentQuery)
      .select("fileId employeeId status assignedLeadCount leadRowIndices assignedAt auditStartedAt")
      .populate("employeeId", "name username employeeCode designation email")
      .lean();
    const summariesByFile = new Map();
    assignmentSummaries.forEach((assignment) => {
      const fileId = String(assignment.fileId);
      if (!summariesByFile.has(fileId)) summariesByFile.set(fileId, []);
      summariesByFile.get(fileId).push({
        _id: assignment._id,
        employeeId: assignment.employeeId,
        status: assignment.status,
        assignedLeadCount: assignment.assignedLeadCount,
        assignedAt: assignment.assignedAt,
        auditStartedAt: assignment.auditStartedAt,
      });
    });
    res.json(
      files.map((file) => ({
        ...file,
        assignmentSummaries: summariesByFile.get(String(file._id)) || [],
      })),
    );
  } catch (error) {
    next(error);
  }
};

export const getQualityFileRows = async (req, res, next) => {
  try {
    const file = await QualityFile.findById(req.params.fileId);
    if (!file) fail("Campaign file not found.", 404);
    await assertQualityFileAccess(req, file);
    const offset = safeNumber(req.query.offset ?? 0, "Row offset", { min: 0 });
    const limit = safeNumber(req.query.limit ?? 200, "Page size", { min: 1, max: 500 });
    if (!Number.isInteger(offset) || !Number.isInteger(limit)) {
      fail("Row offset and page size must be whole numbers.");
    }
    const resolvedPath = path.resolve(STORAGE_DIR, file.storageKey);
    if (path.dirname(resolvedPath) !== STORAGE_DIR) fail("Invalid stored file path.", 500);
    const buffer = await fs.readFile(resolvedPath);
    let workbook;
    try {
      workbook = XLSX.read(buffer, { type: "buffer", cellDates: false });
    } catch {
      fail("The stored campaign workbook could not be read.", 500);
    }
    const sheetName = workbook.SheetNames[0];
    if (!sheetName) fail("The stored campaign workbook has no worksheet.", 500);
    const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
      header: 1,
      blankrows: false,
      raw: true,
    });
    const leadRows = rows.slice(1).filter(
      (row) =>
        Array.isArray(row) &&
        row.some((value) => value !== null && value !== undefined && String(value).trim() !== ""),
    );
    let visibleLeadRows = leadRows.map((row, rowIndex) => ({ row, rowIndex }));
    const canAssignCampaignPreview =
      isQualityManager(req.user) ||
      isSeniorQualityEmployee(req.user) ||
      isAdmin(req.user);
    if (!canAssignCampaignPreview) {
      const assignments = await QualityAssignment.find({
        fileId: file._id,
        status: { $nin: ["reassigned", "cancelled"] },
        $or: [{ employeeId: req.user._id }, { seniorReviewerId: req.user._id }],
      }).select("leadRowIndices assignedLeadCount").lean();
      const allowedIndices = new Set();
      let hasWholeFileAssignment = false;
      for (const assignment of assignments) {
        if (!Array.isArray(assignment.leadRowIndices) || assignment.leadRowIndices.length === 0) {
          if ((assignment.assignedLeadCount ?? file.leadCount) >= file.leadCount) {
            hasWholeFileAssignment = true;
          }
        } else {
          assignment.leadRowIndices.forEach((index) => allowedIndices.add(index));
        }
      }
      if (!hasWholeFileAssignment) {
        visibleLeadRows = visibleLeadRows.filter(({ rowIndex }) => allowedIndices.has(rowIndex));
      }
    }
    const columnNames = file.columnNames.length
      ? file.columnNames
      : (rows[0] || []).map((value, index) => String(value || `Column ${index + 1}`).trim());
    const activeAssignments = await QualityAssignment.find({
      fileId: file._id,
      status: { $nin: ["reassigned", "cancelled"] },
    })
      .select("leadRowIndices assignedLeadCount employeeId")
      .populate("employeeId", "name username employeeCode")
      .lean();
    const assignedLeadIndices = [];
    const assignedLeadOwners = [];
    let allRowsAssigned = false;
    let defaultAssignedTo = null;
    for (const assignment of activeAssignments) {
      if (!Array.isArray(assignment.leadRowIndices) || assignment.leadRowIndices.length === 0) {
        if ((assignment.assignedLeadCount ?? file.leadCount) >= file.leadCount) {
          allRowsAssigned = true;
          defaultAssignedTo ||= assignment.employeeId;
        }
      } else {
        assignedLeadIndices.push(...assignment.leadRowIndices);
        assignedLeadOwners.push(
          ...assignment.leadRowIndices.map((index) => ({
            index,
            employee: assignment.employeeId,
          })),
        );
      }
    }
    const uniqueAssignedLeadIndices = [...new Set(assignedLeadIndices)];
    if (uniqueAssignedLeadIndices.length >= file.leadCount) allRowsAssigned = true;
    const pageRows = visibleLeadRows.slice(offset, offset + limit).map(({ row, rowIndex }) => {
      const output = { id: rowIndex + 1 };
      columnNames.forEach((_, columnIndex) => {
        const value = row[columnIndex];
        output[`column_${columnIndex}`] =
          formatDateAwareWorkbookCell(value, columnNames[columnIndex]);
      });
      return output;
    });
    const columns = columnNames.map((name, index) => ({
      key: `column_${index}`,
      name: name || `Column ${index + 1}`,
      minWidth: 140,
      resizable: true,
    }));
    res.json({
      fileId: file._id,
      campaignName: file.campaignName,
      leadCount: visibleLeadRows.length,
      offset,
      limit,
      columns,
      rows: pageRows,
      assignedLeadIndices: canAssignCampaignPreview ? uniqueAssignedLeadIndices : [],
      assignedLeadOwners: canAssignCampaignPreview ? assignedLeadOwners : [],
      defaultAssignedTo: canAssignCampaignPreview ? defaultAssignedTo : null,
      allRowsAssigned: canAssignCampaignPreview ? allRowsAssigned : false,
      hasMore: offset + pageRows.length < visibleLeadRows.length,
    });
  } catch (error) {
    next(error);
  }
};

export const downloadQualityCampaignWorkbook = async (req, res, next) => {
  try {
    const file = await QualityFile.findById(req.params.fileId);
    if (!file) fail("Campaign file not found.", 404);
    await assertQualityFileAccess(req, file);

    const resolvedPath = path.resolve(STORAGE_DIR, file.storageKey);
    if (path.dirname(resolvedPath) !== STORAGE_DIR) fail("Invalid stored file path.", 500);
    let buffer = await fs.readFile(resolvedPath);
    let downloadName = file.originalName;
    const canDownloadWholeFile =
      isQualityManager(req.user) ||
      isSeniorQualityEmployee(req.user) ||
      isAdmin(req.user);

    if (!canDownloadWholeFile) {
      const assignments = await QualityAssignment.find({
        fileId: file._id,
        status: { $nin: ["reassigned", "cancelled"] },
        $or: [{ employeeId: req.user._id }, { seniorReviewerId: req.user._id }],
      }).select("leadRowIndices assignedLeadCount").lean();
      const allowedIndices = new Set();
      let hasWholeFileAssignment = false;
      for (const assignment of assignments) {
        if (!Array.isArray(assignment.leadRowIndices) || assignment.leadRowIndices.length === 0) {
          if ((assignment.assignedLeadCount ?? file.leadCount) >= file.leadCount) {
            hasWholeFileAssignment = true;
          }
        } else {
          assignment.leadRowIndices.forEach((index) => allowedIndices.add(index));
        }
      }

      if (!hasWholeFileAssignment) {
        let workbook;
        try {
          workbook = XLSX.read(buffer, { type: "buffer", cellDates: false });
        } catch {
          fail("The stored campaign workbook could not be read.", 500);
        }
        const sheetName = workbook.SheetNames[0];
        if (!sheetName) fail("The stored campaign workbook has no worksheet.", 500);
        const sourceRows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
          header: 1,
          blankrows: false,
          raw: true,
        });
        const leadRows = sourceRows.slice(1).filter(
          (row) =>
            Array.isArray(row) &&
            row.some((value) => value !== null && value !== undefined && String(value).trim() !== ""),
        );
        const assignedRows = leadRows.filter((_, index) => allowedIndices.has(index));
        const assignedWorkbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(
          assignedWorkbook,
          XLSX.utils.aoa_to_sheet([sourceRows[0] || [], ...assignedRows]),
          "Assigned Leads",
        );
        buffer = XLSX.write(assignedWorkbook, { type: "buffer", bookType: "xlsx" });
        downloadName = `${path.parse(file.originalName).name} - assigned leads.xlsx`;
      }
    }

    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${path.basename(downloadName).replace(/["\\]/g, "_")}"`,
    );
    res.send(buffer);
  } catch (error) {
    next(error);
  }
};

export const uploadQualityFile = async (req, res, next) => {
  try {
    const {
      campaignName,
      campaignDate,
      campaignType,
      campaignKind,
      campaignKinds,
      priority,
      existingCampaignId,
    } = req.body;
    if (!req.file) fail("Choose an Excel campaign file to upload.");
    if (!String(campaignName || "").trim()) fail("Campaign name is required.");
    const normalizedCampaignKinds = [
      ...new Set(
        (Array.isArray(campaignKinds)
          ? campaignKinds
          : campaignKinds
            ? [campaignKinds]
            : campaignKind
              ? [campaignKind]
              : []
        ).map(String),
      ),
    ];
    if (!isValidCampaignClassification(campaignType, normalizedCampaignKinds)) {
      fail("Choose a valid campaign type and matching work type.");
    }
    const primaryCampaignKind = normalizedCampaignKinds.includes(campaignKind)
      ? campaignKind
      : normalizedCampaignKinds[0];
    if (!["normal", "high", "urgent"].includes(priority || "normal")) fail("Choose a valid priority.");

    let workbook;
    try {
      workbook = XLSX.read(req.file.buffer, { type: "buffer", cellDates: false });
    } catch {
      fail("The uploaded file is not a valid Excel workbook.");
    }
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) fail("The uploaded workbook does not contain a worksheet.");
    const rows = XLSX.utils.sheet_to_json(workbook.Sheets[firstSheetName], {
      header: 1,
      blankrows: false,
      raw: true,
    });
    const leadCount = rows.slice(1).filter(
      (row) =>
        Array.isArray(row) &&
        row.some((value) => value !== null && value !== undefined && String(value).trim() !== ""),
    ).length;
    if (!leadCount) fail("The first worksheet contains no lead rows after its header.");
    const columnCount = rows.reduce(
      (maximum, row) => Math.max(maximum, Array.isArray(row) ? row.length : 0),
      0,
    );
    const columnNames = Array.from({ length: columnCount }, (_, index) => {
      const name = rows[0]?.[index];
      return String(name ?? "").trim() || `Column ${index + 1}`;
    });
    const normalizedColumns = columnNames.map((name) =>
      name.toLowerCase().replace(/[^a-z0-9]+/g, ""),
    );
    if (
      !normalizedColumns.includes("employeecode") ||
      !normalizedColumns.includes("employeename")
    ) {
      fail("Campaign workbook must include Employee Code and Employee Name columns.");
    }

    let parsedCampaignDate = null;
    if (campaignDate) {
      parsedCampaignDate = new Date(`${campaignDate}T00:00:00.000Z`);
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(campaignDate) ||
        Number.isNaN(parsedCampaignDate.getTime()) ||
        parsedCampaignDate.toISOString().slice(0, 10) !== campaignDate
      ) {
        fail("Campaign date must be a valid YYYY-MM-DD date.");
      }
    }

    const normalizedCampaignName = String(campaignName).trim();
    const campaignKey = normalizedCampaignName.toLowerCase();
    const existingFile = existingCampaignId
      ? await QualityFile.findOne({ campaignId: String(existingCampaignId) })
      : await QualityFile.findOne({ campaignKey });
    if (!existingFile && !normalizedCampaignName) {
      fail("Campaign name is required.");
    }
    const contentHash = crypto.createHash("sha256").update(req.file.buffer).digest("hex");
    const extension = path.extname(req.file.originalname).toLowerCase();
    const storageKey = `${crypto.randomUUID()}${extension}`;
    await fs.mkdir(STORAGE_DIR, { recursive: true });
    await fs.writeFile(path.join(STORAGE_DIR, storageKey), req.file.buffer, { flag: "wx" });

    let file;
    try {
      if (existingFile) {
        const campaignId =
          existingFile.campaignId ||
          existingFile.campaignKey;
        file = await QualityFile.create({
          campaignName: existingFile.campaignName,
          campaignKey: existingFile.campaignKey,
          campaignId,
          campaignDate: parsedCampaignDate,
          campaignType: existingFile.campaignType,
          campaignKind: existingFile.campaignKind,
          campaignKinds: existingFile.campaignKinds?.length
            ? existingFile.campaignKinds
            : [existingFile.campaignKind],
          priority: existingFile.priority,
          originalName: path.basename(req.file.originalname),
          storageKey,
          contentHash,
          size: req.file.size,
          leadCount,
          columnNames,
          uploadedBy: req.user._id,
          status: "unassigned",
        });
      } else {
        file = await QualityFile.create({
        campaignName: String(campaignName).trim(),
        campaignKey,
        campaignId: campaignKey,
        campaignDate: parsedCampaignDate,
        campaignType,
        campaignKind: primaryCampaignKind,
        campaignKinds: normalizedCampaignKinds,
        priority: priority || "normal",
        originalName: path.basename(req.file.originalname),
        storageKey,
        contentHash,
        size: req.file.size,
        leadCount,
        columnNames,
        uploadedBy: req.user._id,
        });
      }
    } catch (error) {
      await fs.unlink(path.join(STORAGE_DIR, storageKey)).catch((unlinkError) => {
        if (unlinkError.code !== "ENOENT") throw unlinkError;
      });
      if (error.code === 11000) {
        return res.status(409).json({
          message: "This campaign workbook has already been uploaded. Duplicate content is blocked.",
        });
      }
      throw error;
    }
    res.status(201).json({ file });
  } catch (error) {
    next(error);
  }
};

export const listQualityCampaignManagers = async (req, res, next) => {
  try {
    const users = await User.find({
      designation: QUALITY_MANAGER_DESIGNATION,
    })
      .select("name username email employeeCode designation department")
      .sort("name");
    res.json(users);
  } catch (error) {
    next(error);
  }
};

export const listQualityCampaignGroups = async (req, res, next) => {
  try {
    const files = await QualityFile.find({})
      .select("campaignName campaignKey campaignId campaignType campaignKind campaignKinds priority campaignDate leadCount")
      .sort("-createdAt")
      .lean();
    const groups = new Map();
    files.forEach((file) => {
      const campaignId =
        String(file.campaignId || file.campaignKey || file.campaignName)
          .trim()
          .toLowerCase();
      if (!groups.has(campaignId)) {
        groups.set(campaignId, {
          campaignId,
          campaignName: file.campaignName,
          fileId: file._id,
          campaignType: file.campaignType,
          campaignKind: file.campaignKind,
          campaignKinds: file.campaignKinds?.length
            ? file.campaignKinds
            : [file.campaignKind],
          priority: file.priority,
          campaignDate: file.campaignDate,
          leadCount: file.leadCount,
        });
      }
    });
    res.json([...groups.values()]);
  } catch (error) {
    next(error);
  }
};

export const uploadQualityCampaignHandoff = async (req, res, next) => {
  try {
    if (!isSmeUser(req.user)) {
      fail("Only SME users can upload campaign handoffs.", 403);
    }
    if (!req.file) fail("Choose a campaign Excel workbook.");
    const month = safeNumber(req.body.month, "Month", { min: 1, max: 12 });
    const year = safeNumber(req.body.year, "Year", { min: 2000, max: 2100 });
    const campaignName = String(req.body.campaignName || "").trim();
    const campaignId = String(req.body.campaignId || "").trim();
    if (!Number.isInteger(month) || !Number.isInteger(year)) {
      fail("Month and year must be whole numbers.");
    }
    const sentAtText = String(req.body.sentAt || "").trim();
    const uploadedAt = sentAtText ? new Date(sentAtText) : new Date();
    if (
      !sentAtText ||
      Number.isNaN(uploadedAt.getTime())
    ) {
      fail("Select a valid send date/time.");
    }
    const sentParts = getIstParts(uploadedAt);
    if (
      Number(sentParts.year) !== year ||
      Number(sentParts.month) !== month
    ) {
      fail("Send date/time must match the selected reporting month.");
    }
    const { rows } = readQualityWorkbook(req.file.buffer, "Campaign workbook");
    const leadCount = rows.slice(1).filter(
      (row) =>
        Array.isArray(row) &&
        row.some(
          (value) =>
            value !== null &&
            value !== undefined &&
            String(value).trim() !== "",
        ),
    ).length;
    if (!leadCount) fail("The campaign workbook contains no lead rows.");
    const columnNames = (rows[0] || []).map((value, index) =>
      String(value ?? "").trim() || `Column ${index + 1}`,
    );
    const normalizedColumns = columnNames.map(normalizeColumnName);
    if (
      !normalizedColumns.includes("employeecode") ||
      !normalizedColumns.includes("employeename")
    ) {
      fail("Campaign workbook must include Employee Code and Employee Name columns.");
    }
    const extension = path.extname(req.file.originalname).toLowerCase();
    const storageKey = `${crypto.randomUUID()}${extension}`;
    await fs.mkdir(STORAGE_DIR, { recursive: true });
    await fs.writeFile(path.resolve(STORAGE_DIR, storageKey), req.file.buffer, {
      flag: "wx",
    });
    if (!campaignName) {
      await fs.unlink(path.resolve(STORAGE_DIR, storageKey)).catch(() => {});
      fail("Select or enter a campaign name.");
    }
    const campaignType = req.body.campaignType;
    const campaignKind = req.body.campaignKind;
    const campaignKinds = [
      ...new Set(
        (Array.isArray(req.body.campaignKinds)
          ? req.body.campaignKinds
          : req.body.campaignKinds
            ? [req.body.campaignKinds]
            : campaignKind
              ? [campaignKind]
              : []
        ).map(String),
      ),
    ];
    if (!isValidCampaignClassification(campaignType, campaignKinds)) {
      await fs.unlink(path.resolve(STORAGE_DIR, storageKey)).catch(() => {});
      fail("Choose a valid campaign type and matching work type.");
    }
    const primaryCampaignKind = campaignKinds.includes(campaignKind)
      ? campaignKind
      : campaignKinds[0];
    const priority = req.body.priority || "normal";
    if (!["normal", "high", "urgent"].includes(priority)) {
      await fs.unlink(path.resolve(STORAGE_DIR, storageKey)).catch(() => {});
      fail("Choose a valid priority.");
    }
    const campaignKey = campaignName.toLowerCase();
    let campaignFile = campaignId
      ? await QualityFile.findOne({ campaignId })
      : await QualityFile.findOne({ campaignKey });
    if (!campaignFile) {
      campaignFile = await QualityFile.create({
        campaignName,
        campaignKey,
        campaignId: campaignId || campaignKey,
        campaignType,
        campaignKind: primaryCampaignKind,
        campaignKinds,
        priority,
        originalName: path.basename(req.file.originalname),
        storageKey,
        contentHash: crypto.createHash("sha256").update(req.file.buffer).digest("hex"),
        size: req.file.size,
        leadCount,
        columnNames,
        uploadedBy: req.user._id,
        status: "unassigned",
      });
    } else {
      campaignFile = await QualityFile.create({
        campaignName: campaignFile.campaignName,
        campaignKey: campaignFile.campaignKey,
        campaignId:
          campaignFile.campaignId ||
          campaignFile.campaignKey,
        campaignType,
        campaignKind: campaignFile.campaignKind,
        campaignKinds: campaignFile.campaignKinds?.length
          ? campaignFile.campaignKinds
          : [campaignFile.campaignKind],
        priority: campaignFile.priority,
        originalName: path.basename(req.file.originalname),
        storageKey,
        contentHash: crypto.createHash("sha256").update(req.file.buffer).digest("hex"),
        size: req.file.size,
        leadCount,
        columnNames,
        uploadedBy: req.user._id,
        status: "unassigned",
      });
    }
    const handoff = await QualityCampaignHandoff.create({
      uploadedBy: req.user._id,
      assignedTo: req.user._id,
      month,
      year,
      originalName: path.basename(req.file.originalname),
      storageKey,
      size: req.file.size,
      leadCount,
      columnNames,
      uploadedAt,
      onTime: isSmeCampaignDeliveryOnTime(uploadedAt),
      campaignName: campaignFile.campaignName,
      campaignId: campaignFile.campaignId || campaignFile.campaignKey,
      campaignType: campaignFile.campaignType,
      campaignKind: campaignFile.campaignKind,
      campaignKinds: campaignFile.campaignKinds?.length
        ? campaignFile.campaignKinds
        : [campaignFile.campaignKind],
      priority: campaignFile.priority,
      status: "created",
      createdFileId: campaignFile._id,
      createdAtByManager: uploadedAt,
    });
    await notifyUsers(
      req,
      [req.user._id],
      `Campaign "${campaignFile.campaignName}" was created and sent for Quality assignment.`,
    );
    res.status(201).json({ handoff });
  } catch (error) {
    next(error);
  }
};

export const listQualityCampaignHandoffs = async (req, res, next) => {
  try {
    let query;
    if (isSmeUser(req.user)) {
      query = { uploadedBy: req.user._id };
    } else if (isQualityManager(req.user) || isAdmin(req.user)) {
      query = isAdmin(req.user) ? {} : { assignedTo: req.user._id };
    } else {
      fail("You cannot view campaign handoffs.", 403);
    }
    const handoffs = await QualityCampaignHandoff.find(query)
      .populate("uploadedBy", "name username employeeCode designation department")
      .populate("assignedTo", "name username employeeCode designation")
      .populate("createdFileId", "campaignName leadCount status")
      .sort("-uploadedAt")
      .limit(1000)
      .lean();
    res.json(handoffs);
  } catch (error) {
    next(error);
  }
};

export const getQualityCampaignHandoffRows = async (req, res, next) => {
  try {
    const handoff = await QualityCampaignHandoff.findById(
      req.params.handoffId,
    );
    if (!handoff) fail("Campaign handoff not found.", 404);
    if (
      !isQualityManager(req.user) &&
      !isAdmin(req.user) &&
      String(handoff.uploadedBy) !== String(req.user._id)
    ) {
      fail("You cannot view this campaign handoff.", 403);
    }
    const offset = safeNumber(req.query.offset ?? 0, "Row offset", { min: 0 });
    const limit = safeNumber(req.query.limit ?? 200, "Page size", {
      min: 1,
      max: 500,
    });
    const resolvedPath = path.resolve(STORAGE_DIR, handoff.storageKey);
    if (path.dirname(resolvedPath) !== STORAGE_DIR) {
      fail("Invalid stored campaign handoff path.", 500);
    }
    const buffer = await fs.readFile(resolvedPath);
    const { rows } = readQualityWorkbook(buffer, "Campaign handoff");
    const dataRows = rows.slice(1).filter(
      (row) =>
        Array.isArray(row) &&
        row.some(
          (value) =>
            value !== null &&
            value !== undefined &&
            String(value).trim() !== "",
        ),
    );
    const pageRows = dataRows.slice(offset, offset + limit).map((row, index) => {
      const output = { id: offset + index + 1 };
      handoff.columnNames.forEach((_, columnIndex) => {
        const value = row[columnIndex];
        output[`column_${columnIndex}`] =
          formatDateAwareWorkbookCell(
            value,
            handoff.columnNames[columnIndex],
          );
      });
      return output;
    });
    res.json({
      handoffId: handoff._id,
      originalName: handoff.originalName,
      leadCount: dataRows.length,
      offset,
      limit,
      columns: handoff.columnNames.map((name, index) => ({
        key: `column_${index}`,
        name,
        minWidth: 140,
        resizable: true,
      })),
      rows: pageRows,
      hasMore: offset + pageRows.length < dataRows.length,
    });
  } catch (error) {
    next(error);
  }
};

export const downloadQualityCampaignHandoff = async (req, res, next) => {
  try {
    const handoff = await QualityCampaignHandoff.findById(
      req.params.handoffId,
    );
    if (!handoff) fail("Campaign handoff not found.", 404);
    if (
      !isQualityManager(req.user) &&
      !isAdmin(req.user) &&
      String(handoff.uploadedBy) !== String(req.user._id)
    ) {
      fail("You cannot download this campaign handoff.", 403);
    }
    const resolvedPath = path.resolve(STORAGE_DIR, handoff.storageKey);
    if (path.dirname(resolvedPath) !== STORAGE_DIR) {
      fail("Invalid stored campaign handoff path.", 500);
    }
    const buffer = await fs.readFile(resolvedPath);
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${handoff.originalName.replace(/["\\]/g, "_")}"`,
    );
    res.send(buffer);
  } catch (error) {
    next(error);
  }
};

export const createQualityCampaignFromHandoff = async (req, res, next) => {
  try {
    if (!isQualityManager(req.user)) {
      fail("Only the Quality Analyst manager can create campaigns.", 403);
    }
    const handoff = await QualityCampaignHandoff.findById(
      req.params.handoffId,
    );
    if (!handoff) fail("Campaign handoff not found.", 404);
    if (
      !isAdmin(req.user) &&
      String(handoff.assignedTo) !== String(req.user._id)
    ) {
      fail("This campaign handoff was assigned to another Quality manager.", 403);
    }
    if (handoff.status === "created") {
      fail("A campaign has already been created from this handoff.", 409);
    }
    const campaignName = String(req.body.campaignName || "").trim();
    if (!campaignName) fail("Campaign name is required.");
    const existingCampaignId = String(
      req.body.existingCampaignId || handoff.campaignId || "",
    ).trim();
    const existingCampaign = existingCampaignId
      ? await QualityFile.findOne({ campaignId: existingCampaignId })
      : await QualityFile.findOne({
          campaignKey: campaignName.toLowerCase(),
        });
    if (existingCampaign && existingCampaign.campaignName !== campaignName) {
      fail("The selected existing campaign name does not match.", 409);
    }
    const campaignType = req.body.campaignType;
    const campaignKind = req.body.campaignKind;
    const rawCampaignKinds = req.body.campaignKinds;
    const campaignKinds = [
      ...new Set(
        (Array.isArray(rawCampaignKinds)
          ? rawCampaignKinds
          : rawCampaignKinds
            ? [rawCampaignKinds]
            : campaignKind
              ? [campaignKind]
              : handoff.campaignKinds || []
        ).map(String),
      ),
    ];
    if (!isValidCampaignClassification(campaignType, campaignKinds)) {
      fail("Choose a valid campaign type and matching work type.");
    }
    const primaryCampaignKind = campaignKinds.includes(campaignKind)
      ? campaignKind
      : campaignKinds[0];
    const priority = req.body.priority || "normal";
    if (!["normal", "high", "urgent"].includes(priority)) {
      fail("Choose a valid priority.");
    }
    const sourcePath = path.resolve(STORAGE_DIR, handoff.storageKey);
    if (path.dirname(sourcePath) !== STORAGE_DIR) {
      fail("Invalid stored campaign handoff path.", 500);
    }
    const sourceBuffer = await fs.readFile(sourcePath);
    const contentHash = crypto
      .createHash("sha256")
      .update(sourceBuffer)
      .digest("hex");
    const storageKey = `${crypto.randomUUID()}${path.extname(handoff.originalName)}`;
    await fs.writeFile(path.resolve(STORAGE_DIR, storageKey), sourceBuffer, {
      flag: "wx",
    });
    let file;
    try {
      file = await QualityFile.create({
        campaignName: existingCampaign?.campaignName || campaignName,
        campaignKey:
          existingCampaign?.campaignKey || campaignName.toLowerCase(),
        campaignId:
          existingCampaign?.campaignId ||
          existingCampaign?.campaignKey ||
          campaignName.toLowerCase(),
        campaignDate: req.body.campaignDate
          ? new Date(`${req.body.campaignDate}T00:00:00.000Z`)
          : null,
        campaignType: existingCampaign?.campaignType || campaignType,
        campaignKind: existingCampaign?.campaignKind || primaryCampaignKind,
        campaignKinds: existingCampaign?.campaignKinds?.length
          ? existingCampaign.campaignKinds
          : campaignKinds,
        priority: existingCampaign?.priority || priority,
        originalName: handoff.originalName,
        storageKey,
        contentHash,
        size: handoff.size,
        leadCount: handoff.leadCount,
        columnNames: handoff.columnNames,
        uploadedBy: req.user._id,
      });
    } catch (error) {
      await fs.unlink(path.resolve(STORAGE_DIR, storageKey)).catch(() => {});
      if (error.code === 11000) {
        fail("This campaign workbook has already been created.", 409);
      }
      throw error;
    }
    handoff.status = "created";
    handoff.createdFileId = file._id;
    handoff.createdAtByManager = new Date();
    await handoff.save();
    res.status(201).json({ file, handoff });
  } catch (error) {
    next(error);
  }
};

export const uploadQualityRectification = async (req, res, next) => {
  try {
    if (!isOperationUser(req.user)) {
      fail("Only Operation department users can upload rectification workbooks.", 403);
    }
    if (!req.file) fail("Choose a rectification Excel workbook.");
    const month = safeNumber(req.body.month, "Month", { min: 1, max: 12 });
    const year = safeNumber(req.body.year, "Year", { min: 2000, max: 2100 });
    if (!Number.isInteger(month) || !Number.isInteger(year)) {
      fail("Month and year must be whole numbers.");
    }
    const preview = await buildRectificationPreview({
      buffer: req.file.buffer,
      month,
      year,
    });
    const extension = path.extname(req.file.originalname).toLowerCase();
    const storageKey = `${crypto.randomUUID()}${extension}`;
    await fs.mkdir(STORAGE_DIR, { recursive: true });
    await fs.writeFile(path.resolve(STORAGE_DIR, storageKey), req.file.buffer, {
      flag: "wx",
    });
    const settings = await getSettings();
    const mappedQaId = (settings.feedbackMappings || []).find(
      (mapping) =>
        String(mapping.resourceEmployeeId) === String(req.user._id),
    )?.qaEmployeeId;
    const rectification = await QualityRectification.create({
      month,
      year,
      uploadedBy: req.user._id,
      assignedTo: mappedQaId || null,
      originalName: path.basename(req.file.originalname),
      storageKey,
      size: req.file.size,
      changes: preview.changes,
      unmatchedRows: preview.unmatchedRows,
    });
    const reviewers = await User.find({
      $or: [
        ...(mappedQaId ? [{ _id: mappedQaId }] : []),
        {
          designation: {
            $in: [
              SENIOR_QUALITY_ANALYST_DESIGNATION,
              QUALITY_MANAGER_DESIGNATION,
            ],
          },
        },
      ],
    }).select("_id");
    await notifyUsers(
      req,
      reviewers.map((reviewer) => reviewer._id),
      `A month-end rectification workbook is ready for review (${preview.changes.length} corrected fields).`,
    );
    res.status(201).json({ rectification });
  } catch (error) {
    next(error);
  }
};

export const uploadQualityRectificationReview = async (req, res, next) => {
  try {
    if (!isQualityEmployee(req.user) && !isQualityManager(req.user) && !isAdmin(req.user)) {
      fail("Only a Quality reviewer can upload an updated rectification review.", 403);
    }
    if (!req.file?.buffer) fail("Choose the updated color-coded review workbook.");
    const rectification = await QualityRectification.findById(
      req.params.rectificationId,
    );
    if (!rectification) fail("Rectification workbook not found.", 404);
    await assertRectificationQualityAccess(req, rectification);
    if (
      rectification.status !== "pending" &&
      (
        rectification.status !== "in_review" ||
        String(rectification.workingBy) !== String(req.user._id)
      )
    ) {
      fail("Only pending or currently claimed rectifications can receive an updated review.", 409);
    }
    let workbook;
    try {
      workbook = XLSX.read(req.file.buffer, {
        type: "buffer",
        cellDates: true,
      });
    } catch {
      fail("The updated review workbook is not a valid Excel file.");
    }
    const originalRectificationSheetName =
      workbook.SheetNames.find(
        (name) => normalizeColumnName(name) === "originalrectification",
      ) || null;
    const sheetName = originalRectificationSheetName || workbook.SheetNames[0];
    if (!sheetName) fail("The updated review workbook has no worksheet.");
    const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
      header: 1,
      blankrows: false,
      raw: true,
    });
    if (originalRectificationSheetName) {
      const preview = await buildRectificationPreview({
        rows,
        month: rectification.month,
        year: rectification.year,
      });
      rectification.changes = preview.changes;
      rectification.unmatchedRows = preview.unmatchedRows;
      rectification.markModified("changes");
      rectification.markModified("unmatchedRows");
      await rectification.save();
      res.json({ rectification });
      return;
    }
    const changes = await buildRectificationChangesFromReview({
      rows,
      month: rectification.month,
      year: rectification.year,
    });
    rectification.changes = changes;
    rectification.unmatchedRows = [];
    rectification.markModified("changes");
    rectification.markModified("unmatchedRows");
    await rectification.save();
    res.json({ rectification });
  } catch (error) {
    next(error);
  }
};

export const listQualityRectifications = async (req, res, next) => {
  try {
    let query;
    if (isOperationUser(req.user)) {
      query = { uploadedBy: req.user._id };
    } else if (isQualityManager(req.user) || isAdmin(req.user)) {
      query = {};
    } else if (isSeniorQualityEmployee(req.user)) {
      query = {};
    } else if (
      req.user?.designation === QUALITY_ANALYST_DESIGNATION &&
      isQualityEmployee(req.user)
    ) {
      const settings = await getSettings();
      const mappedResourceIds = getMappedResourceIdsForQa(
        settings,
        req.user._id,
      );
      query = {
        uploadedBy: { $in: mappedResourceIds },
      };
    } else {
      fail("You cannot view rectification workbooks.", 403);
    }
    const rectifications = await QualityRectification.find(query)
      .populate("uploadedBy", "name username employeeCode designation department")
      .populate("assignedTo", "name username employeeCode designation")
      .populate("workingBy", "name username employeeCode designation")
      .populate("reviewedBy", "name username employeeCode designation")
      .sort("-createdAt")
      .limit(1000)
      .lean();
    res.json(rectifications);
  } catch (error) {
    next(error);
  }
};

export const downloadQualityRectification = async (req, res, next) => {
  try {
    const rectification = await QualityRectification.findById(req.params.rectificationId);
    if (!rectification) fail("Rectification workbook not found.", 404);
    const isOperationOwner =
      String(rectification.uploadedBy) === String(req.user._id);
    if (
      !isQualityManager(req.user) &&
      !isAdmin(req.user) &&
      !isSeniorQualityEmployee(req.user) &&
      !isOperationOwner
    ) {
      await assertRectificationQualityAccess(req, rectification);
    }
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Quality Management";
    workbook.created = new Date();
    const sourceUploadBuffer = await fs.readFile(
      path.resolve(STORAGE_DIR, rectification.storageKey),
    );
    const sourceUploadWorkbook = XLSX.read(sourceUploadBuffer, {
      type: "buffer",
      cellDates: false,
    });
    const sourceUploadSheetName = sourceUploadWorkbook.SheetNames[0];
    if (!sourceUploadSheetName) {
      fail("The stored rectification workbook has no worksheet.", 500);
    }
    const sourceUploadRows = XLSX.utils.sheet_to_json(
      sourceUploadWorkbook.Sheets[sourceUploadSheetName],
      {
        header: 1,
        blankrows: false,
        raw: true,
      },
    );
    const originalSheet = workbook.addWorksheet("Original Rectification", {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    sourceUploadRows.forEach((row) => originalSheet.addRow(row));
    if (sourceUploadRows[0]?.length) {
      originalSheet.getRow(1).font = {
        bold: true,
        color: { argb: "FFFFFFFF" },
      };
      originalSheet.getRow(1).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF334155" },
      };
      sourceUploadRows[0].forEach((_, index) => {
        originalSheet.getColumn(index + 1).width = Math.max(
          14,
          Math.min(
            42,
            String(sourceUploadRows[0][index] || "").length + 2,
          ),
        );
      });
    }
    const changesSheet = workbook.addWorksheet("Field Changes", {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    changesSheet.columns = [
      { header: "Campaign", key: "campaign", width: 32 },
      { header: "Employee Code", key: "employeeCode", width: 18 },
      { header: "Employee Name", key: "employeeName", width: 26 },
      { header: "Lead Email Address", key: "leadEmailAddress", width: 36 },
      { header: "LinkedIn Profile Link", key: "linkedInProfileLink", width: 44 },
      { header: "Field / Column", key: "field", width: 26 },
      { header: "Current value (red)", key: "before", width: 42 },
      { header: "Proposed value (green)", key: "after", width: 42 },
      { header: "Campaign row", key: "row", width: 16 },
    ];
    changesSheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    changesSheet.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF334155" },
    };
    for (const change of rectification.changes) {
      const row = changesSheet.addRow({
        campaign: change.campaignName,
        employeeCode: change.employeeCode,
        employeeName: change.employeeName,
        leadEmailAddress: change.leadEmailAddress,
        linkedInProfileLink: change.linkedInProfileLink,
        field: change.columnName,
        before: formatWorkbookCell(change.before),
        after: formatWorkbookCell(change.after),
        row: change.sourceRowIndex,
      });
      row.getCell(7).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFFFE4E6" },
      };
      row.getCell(7).font = { color: { argb: "FF9F1239" } };
      row.getCell(8).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFDCFCE7" },
      };
      row.getCell(8).font = { color: { argb: "FF166534" } };
    }
    if (!rectification.changes.length) {
      changesSheet.addRow({
        campaign: "No matched field changes found.",
      });
    }

    const unmatchedSheet = workbook.addWorksheet("Unmatched Rows", {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    unmatchedSheet.columns = [
      { header: "Upload row", key: "rowNumber", width: 14 },
      { header: "Campaign", key: "campaignName", width: 32 },
      { header: "Employee Code", key: "employeeCode", width: 18 },
      { header: "Employee Name", key: "employeeName", width: 26 },
      { header: "Email Address", key: "emailAddress", width: 36 },
      { header: "LinkedIn Profile Link", key: "linkedInProfileLink", width: 44 },
      { header: "Reason", key: "reason", width: 68 },
    ];
    unmatchedSheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    unmatchedSheet.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF92400E" },
    };
    rectification.unmatchedRows.forEach((unmatchedRow) => {
      unmatchedSheet.addRow({
        rowNumber: unmatchedRow.rowNumber,
        campaignName: unmatchedRow.campaignName || "(not provided)",
        employeeCode: unmatchedRow.employeeCode,
        employeeName: unmatchedRow.employeeName,
        emailAddress: unmatchedRow.emailAddress,
        linkedInProfileLink: unmatchedRow.linkedInProfileLink,
        reason: unmatchedRow.reason,
      });
    });
    if (!rectification.unmatchedRows.length) {
      unmatchedSheet.addRow({ rowNumber: "All rows matched." });
    }
    const buffer = await workbook.xlsx.writeBuffer();
    const safeBaseName = path
      .parse(rectification.originalName)
      .name.replace(/[<>:"/\\|?*]/g, "_");
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${safeBaseName} - rectification review.xlsx"`,
    );
    res.send(buffer);
  } catch (error) {
    next(error);
  }
};

export const reanalyzeQualityRectification = async (req, res, next) => {
  try {
    if (!isQualityEmployee(req.user) && !isQualityManager(req.user)) {
      fail("Only a Quality Analyst or manager can recheck rectification rows.", 403);
    }
    const rectification = await QualityRectification.findById(
      req.params.rectificationId,
    );
    if (!rectification) fail("Rectification workbook not found.", 404);
    await assertRectificationQualityAccess(req, rectification);
    if (rectification.status !== "pending") {
      fail("Release the rectification before rechecking its rows.", 409);
    }
    const resolvedPath = path.resolve(STORAGE_DIR, rectification.storageKey);
    if (path.dirname(resolvedPath) !== STORAGE_DIR) {
      fail("Invalid stored rectification file path.", 500);
    }
    const uploadBuffer = await fs.readFile(resolvedPath);
    const preview = await buildRectificationPreview({
      buffer: uploadBuffer,
      month: rectification.month,
      year: rectification.year,
    });
    rectification.changes = preview.changes;
    rectification.unmatchedRows = preview.unmatchedRows;
    await rectification.save();
    res.json({ rectification });
  } catch (error) {
    next(error);
  }
};

export const claimQualityRectification = async (req, res, next) => {
  try {
    if (!isQualityEmployee(req.user) && !isQualityManager(req.user)) {
      fail("Only a Quality Analyst or manager can work on rectification.", 403);
    }
    const action = req.body.action;
    const rectificationForAccess = await QualityRectification.findById(
      req.params.rectificationId,
    );
    if (!rectificationForAccess) fail("Rectification workbook not found.", 404);
    await assertRectificationQualityAccess(req, rectificationForAccess);
    if (action === "start") {
      const rectification = await QualityRectification.findOneAndUpdate(
        {
          _id: req.params.rectificationId,
          status: "pending",
          $or: [{ workingBy: null }, { workingBy: { $exists: false } }],
        },
        {
          $set: {
            status: "in_review",
            workingBy: req.user._id,
            workStartedAt: new Date(),
          },
        },
        { new: true },
      );
      if (!rectification) {
        const existing = await QualityRectification.findById(
          req.params.rectificationId,
        ).populate("workingBy", "name username employeeCode designation");
        if (!existing) fail("Rectification workbook not found.", 404);
        if (existing.status === "in_review") {
          fail(
            `This rectification is already being worked on by ${existing.workingBy?.name || "another reviewer"}.`,
            409,
          );
        }
        fail("This rectification workbook is no longer available to start.", 409);
      }
      res.json({ rectification });
      return;
    }
    if (action === "stop") {
      const rectification = await QualityRectification.findOneAndUpdate(
        {
          _id: req.params.rectificationId,
          status: "in_review",
          workingBy: req.user._id,
        },
        {
          $set: { status: "pending", workingBy: null, workStartedAt: null },
        },
        { new: true },
      );
      if (!rectification) {
        fail("Only the current reviewer can release this rectification.", 409);
      }
      res.json({ rectification });
      return;
    }
    fail("Choose start or stop.");
  } catch (error) {
    next(error);
  }
};

export const reviewQualityRectification = async (req, res, next) => {
  try {
    if (!isQualityEmployee(req.user) && !isQualityManager(req.user) && !isAdmin(req.user)) {
      fail("Only a Quality Analyst or manager can review rectification work.", 403);
    }
    let rectification = await QualityRectification.findById(req.params.rectificationId);
    if (!rectification) fail("Rectification workbook not found.", 404);
    await assertRectificationQualityAccess(req, rectification);
    const action = req.body.action;
    if (!["apply", "reject"].includes(action)) {
      fail("Choose apply or reject.");
    }
    const note = String(req.body.note || "").trim();
    if (action === "reject" && !note) {
      fail("A review note is required when rejecting rectification.");
    }
    if (action === "apply" && rectification.unmatchedRows.length) {
      fail("Recheck or resolve all unmatched rows before approving.", 409);
    }
    if (action === "apply" && !rectification.changes.length) {
      fail("No matched field changes are available to apply.", 409);
    }
    if (rectification.status === "pending") {
      rectification = await QualityRectification.findOneAndUpdate(
        {
          _id: rectification._id,
          status: "pending",
          $or: [{ workingBy: null }, { workingBy: { $exists: false } }],
        },
        {
          $set: {
            status: "in_review",
            workingBy: req.user._id,
            workStartedAt: new Date(),
          },
        },
        { new: true },
      );
      if (!rectification) {
        const current = await QualityRectification.findById(
          req.params.rectificationId,
        ).populate("workingBy", "name username employeeCode designation");
        if (!current) fail("Rectification workbook not found.", 404);
        if (current.status === "in_review") {
          fail(
            `This rectification is being worked on by ${current.workingBy?.name || "another reviewer"}.`,
            409,
          );
        }
        fail("This rectification workbook has already been reviewed.", 409);
      }
    } else if (
      rectification.status !== "in_review" ||
      String(rectification.workingBy) !== String(req.user._id)
    ) {
      fail("Only the current reviewer can approve or reject this rectification.", 409);
    }
    rectification.reviewedBy = req.user._id;
    rectification.reviewedAt = new Date();
    rectification.reviewNote = note;
    if (action === "reject") {
      rectification.status = "rejected";
      await rectification.save();
      res.json({ rectification });
      return;
    }
    const changesByFile = new Map();
    rectification.changes.forEach((change) => {
      const key = String(change.fileId);
      if (!changesByFile.has(key)) changesByFile.set(key, []);
      changesByFile.get(key).push(change);
    });
    const preparedUpdates = [];
    const preparedQaCommentUpdates = [];
    for (const [fileId, changes] of changesByFile) {
      const file = await QualityFile.findById(fileId);
      if (!file) fail("A linked campaign file no longer exists.", 404);
      const sourceBuffer = await fs.readFile(path.resolve(STORAGE_DIR, file.storageKey));
      const source = readQualityWorkbook(sourceBuffer, "Campaign workbook");
      changes.forEach((change) => {
        const currentValue =
          source.rows[change.sourceRowIndex]?.[change.sourceColumnIndex] ?? "";
        if (String(currentValue) !== String(change.before ?? "")) {
          fail(
            `Campaign data for ${change.campaignName} / ${change.employeeCode || change.employeeName} / ${change.columnName} changed after this rectification was uploaded. Upload a fresh workbook before approving.`,
            409,
          );
        }
        source.rows[change.sourceRowIndex][change.sourceColumnIndex] = change.after;
      });
      const updatedWorkbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        updatedWorkbook,
        XLSX.utils.aoa_to_sheet(source.rows),
        source.sheetName,
      );
      const buffer = XLSX.write(updatedWorkbook, { type: "buffer", bookType: "xlsx" });
      preparedUpdates.push({ file, buffer });
      preparedQaCommentUpdates.push(
        ...(await prepareQaCommentRectificationUpdates(
          file,
          changes,
          req.user._id,
        )),
      );
    }
    for (const { file, buffer } of preparedUpdates) {
      const storageKey = `${crypto.randomUUID()}.xlsx`;
      await fs.writeFile(path.resolve(STORAGE_DIR, storageKey), buffer, { flag: "wx" });
      file.storageKey = storageKey;
      file.size = buffer.length;
      file.contentHash = crypto.createHash("sha256").update(buffer).digest("hex");
      await file.save();
    }
    for (const prepared of preparedQaCommentUpdates) {
      const storageKey = `${crypto.randomUUID()}.xlsx`;
      await fs.writeFile(
        path.resolve(STORAGE_DIR, storageKey),
        prepared.buffer,
        { flag: "wx" },
      );
      prepared.assignment.auditFileUploads.push({
        storageKey,
        originalName: prepared.originalName,
        size: prepared.size,
        fileType: "qa-comment",
        uploadedAt: prepared.uploadedAt,
        uploadedBy: prepared.uploadedBy,
      });
      appendAssignmentActivity(
        prepared.assignment,
        "rectification-applied",
        req.user,
        "QA comment workbook updated from an approved rectification.",
      );
      await prepared.assignment.save();
    }
    rectification.status = "applied";
    rectification.appliedAt = new Date();
    await rectification.save();
    await notifyUsers(
      req,
      [rectification.uploadedBy],
      `The rectification workbook was approved and applied to ${changesByFile.size} campaign file(s).`,
    );
    res.json({ rectification });
  } catch (error) {
    next(error);
  }
};

export const renameQualityCampaign = async (req, res, next) => {
  try {
    if (
      !isQualityManager(req.user) &&
      !isSeniorQualityEmployee(req.user) &&
      !isSmeUser(req.user)
    ) {
      fail("Only SME, Quality manager, or Senior Quality Analyst users can edit campaigns.", 403);
    }
    const file = await QualityFile.findById(req.params.fileId);
    if (!file) fail("Campaign file not found.", 404);
    const campaignName = String(req.body.campaignName || "").trim();
    if (!campaignName) fail("Campaign name is required.");
    const normalizedKey = campaignName.toLowerCase();
    const oldCampaignKey = file.campaignKey;
    const campaignId = file.campaignId || oldCampaignKey;
    const duplicate = await QualityFile.findOne({
      campaignKey: normalizedKey,
    }).select("campaignId campaignKey");
    if (
      duplicate &&
      String(duplicate.campaignId || duplicate.campaignKey) !== String(campaignId)
    ) {
      fail("A campaign with this name already exists.", 409);
    }
    const campaignType = req.body.campaignType;
    const updatedCampaignType = campaignType === undefined
      ? file.campaignType
      : String(campaignType);
    const campaignKind = req.body.campaignKind;
    if (
      campaignKind !== undefined &&
      !QUALITY_CAMPAIGN_KINDS.includes(String(campaignKind))
    ) {
      fail("Choose a valid campaign type.");
    }
    const rawCampaignKinds = req.body.campaignKinds;
    const campaignKinds = rawCampaignKinds === undefined
      ? campaignKind !== undefined
        ? [String(campaignKind)]
        : undefined
      : [
          ...new Set(
            (Array.isArray(rawCampaignKinds)
              ? rawCampaignKinds
              : [rawCampaignKinds]
            ).map(String),
          ),
        ];
    if (
      campaignKinds &&
      (
        !campaignKinds.length ||
        campaignKinds.some((kind) => !QUALITY_CAMPAIGN_KINDS.includes(kind))
      )
    ) {
        fail("Choose a valid campaign work type.");
    }
      const primaryCampaignKind = campaignKind ||
        campaignKinds?.[0];
      const updatedCampaignKinds = campaignKinds ||
        (primaryCampaignKind ? [primaryCampaignKind] : [
          ...(file.campaignKinds?.length ? file.campaignKinds : [file.campaignKind]),
        ]);
      if (!isValidCampaignClassification(updatedCampaignType, updatedCampaignKinds)) {
        fail("Choose a valid campaign type and matching work type.");
      }
    if (
      req.body.priority !== undefined &&
      !["normal", "high", "urgent"].includes(String(req.body.priority))
    ) {
      fail("Choose a valid priority.");
    }
    file.campaignName = campaignName;
    file.campaignKey = normalizedKey;
    file.campaignId = campaignId;
    if (campaignType !== undefined) file.campaignType = updatedCampaignType;
    if (primaryCampaignKind !== undefined) file.campaignKind = primaryCampaignKind;
    if (campaignKinds) {
      file.campaignKinds = campaignKinds;
    }
    if (req.body.priority !== undefined) file.priority = req.body.priority;
    await file.save();
    await QualityFile.updateMany(
      {
        $or: [
          { campaignId },
          { campaignKey: oldCampaignKey },
        ],
      },
      {
        $set: {
          campaignName,
          campaignKey: normalizedKey,
          campaignId,
          ...(campaignType !== undefined ? { campaignType } : {}),
          ...(primaryCampaignKind !== undefined ? { campaignKind: primaryCampaignKind } : {}),
          ...(campaignKinds ? { campaignKinds } : {}),
          ...(req.body.priority !== undefined ? { priority: req.body.priority } : {}),
        },
      },
    );
    await QualityCampaignHandoff.updateMany(
      {
        $or: [
          { campaignId },
          { campaignId: oldCampaignKey },
        ],
      },
      {
        $set: {
          campaignName,
          ...(campaignType !== undefined ? { campaignType } : {}),
          ...(primaryCampaignKind !== undefined ? { campaignKind: primaryCampaignKind } : {}),
          ...(campaignKinds ? { campaignKinds } : {}),
          ...(req.body.priority !== undefined ? { priority: req.body.priority } : {}),
        },
      },
    );
    res.json({ file });
  } catch (error) {
    next(error);
  }
};

export const assignQualityFile = async (req, res, next) => {
  try {
    const file = await QualityFile.findById(req.params.fileId);
    if (!file) fail("Campaign file not found.", 404);
    if (req.body.leadRowIndices !== undefined && file.campaignType !== "database") {
      fail("Lead-wise assignment is available for Database campaigns only.", 400);
    }
    const employee = isSeniorQualityEmployee(req.user)
      ? await assertQualityTaskEmployee(req.body.employeeId)
      : await assertEmployeeVisible(req.user, req.body.employeeId);
    if (employee.designation !== QUALITY_ANALYST_DESIGNATION) {
      fail("Campaign work must be assigned to a Quality Analyst.");
    }
    const seniorReviewer = await assertSeniorReviewerVisible(req.user, req.body.seniorReviewerId);
    let leadRowIndices = null;
    if (req.body.leadRowIndices !== undefined) {
      if (!Array.isArray(req.body.leadRowIndices) || req.body.leadRowIndices.length === 0) {
        fail("Select at least one unassigned lead.");
      }
      leadRowIndices = req.body.leadRowIndices.map((value) =>
        safeNumber(value, "Lead row index", { min: 0, max: file.leadCount - 1 }),
      );
      if (leadRowIndices.some((index) => !Number.isInteger(index))) {
        fail("Lead row indices must be whole numbers.");
      }
      leadRowIndices = [...new Set(leadRowIndices)].sort((left, right) => left - right);
      if (leadRowIndices.length !== req.body.leadRowIndices.length) {
        fail("A lead cannot be selected more than once.");
      }
    }
    const activeAssignments = await QualityAssignment.find({
      fileId: file._id,
      status: { $nin: ["reassigned", "cancelled"] },
    }).select("leadRowIndices assignedLeadCount employeeId seniorReviewerId");
    if (
      activeAssignments.some(
        (existing) =>
          String(existing.seniorReviewerId || "") !== String(seniorReviewer._id),
      )
    ) {
      fail("All analysts assigned to a split campaign must use the same Senior Quality Analyst reviewer.", 409);
    }
    const duplicateEmployeeAssignment = activeAssignments.find(
      (existing) => String(existing.employeeId || "") === String(employee._id),
    );
    if (duplicateEmployeeAssignment) {
      fail(
        `This campaign is already assigned to ${employee.name || "this Quality Analyst"} (${duplicateEmployeeAssignment.assignedLeadCount ?? file.leadCount} leads). Choose another Quality Analyst.`,
        409,
      );
    }
    if (leadRowIndices) {
      const allocated = new Set();
      for (const existing of activeAssignments) {
        if (!Array.isArray(existing.leadRowIndices) || existing.leadRowIndices.length === 0) {
          if ((existing.assignedLeadCount ?? file.leadCount) >= file.leadCount) {
            fail("This campaign is already assigned as a whole. Reassign or cancel that work before splitting leads.");
          }
          continue;
        }
        existing.leadRowIndices.forEach((index) => allocated.add(index));
      }
      if (leadRowIndices.some((index) => allocated.has(index))) {
        fail("One or more selected leads are already assigned. Refresh the workbook rows and choose unassigned leads.");
      }
    } else if (activeAssignments.some((existing) =>
      Array.isArray(existing.leadRowIndices) && existing.leadRowIndices.length > 0,
    )) {
      fail("This campaign is already split across analysts. Select unassigned leads from the workbook preview.");
    }
    const assignedLeadCount = leadRowIndices?.length || file.leadCount;
    const settings = await getSettings();
    const tatRule = findQualityTATRule(
      settings.tatRules,
      file.campaignType,
      assignedLeadCount,
      file.campaignKind,
    );
    const explicitHours = req.body.tatHours === undefined || req.body.tatHours === ""
      ? null
      : safeNumber(req.body.tatHours, "TAT hours", { min: 0.25, max: 720 });
    if ((!tatRule || tatRule.hours == null) && explicitHours === null) {
      fail(`No analyst TAT is configured for ${assignedLeadCount} leads. Enter a manual TAT or add an analyst TAT rule.`);
    }
    const now = new Date();
    const tatHours = explicitHours ?? tatRule.hours;
    const shiftConfig = {
      shiftStartTime: settings.shiftStartTime,
      shiftEndTime: settings.shiftEndTime,
    };
    const previousAssignment = !leadRowIndices && file.primaryAssignmentId
      ? await QualityAssignment.findById(file.primaryAssignmentId)
      : null;
    if (leadRowIndices) {
      const selectedIndices = new Set(leadRowIndices);
      const historicalAssignments = await QualityAssignment.find({
        fileId: file._id,
        status: { $in: ["reassigned", "cancelled"] },
        leadRowIndices: { $in: leadRowIndices },
      });
      for (const historicalAssignment of historicalAssignments) {
        const releasedIndices = (historicalAssignment.leadRowIndices || [])
          .filter((index) => selectedIndices.has(index));
        historicalAssignment.revokedLeadRowIndices = [
          ...new Set([
            ...(historicalAssignment.revokedLeadRowIndices || []),
            ...releasedIndices,
          ]),
        ];
        const retainedIndices = historicalAssignment.leadRowIndices.filter(
          (index) => !selectedIndices.has(index),
        );
        historicalAssignment.leadRowIndices = retainedIndices.length
          ? retainedIndices
          : undefined;
        await historicalAssignment.save();
      }
    }
    if (previousAssignment && !["approved", "reassigned", "cancelled"].includes(previousAssignment.status)) {
      if (previousAssignment.status !== "assigned" || previousAssignment.auditStartedAt) {
        fail("This campaign has already been started and cannot be reassigned.", 409);
      }
      previousAssignment.status = "reassigned";
      appendAssignmentActivity(previousAssignment, "reassigned", req.user, "Reassigned by manager.");
      await previousAssignment.save();
    }
    let assignment;
    try {
      assignment = await QualityAssignment.create({
        fileId: file._id,
        ...(leadRowIndices ? { leadRowIndices } : {}),
        assignedLeadCount,
        employeeId: employee._id,
        seniorReviewerId: seniorReviewer._id,
        assignedBy: req.user._id,
        assignedAt: now,
        tatHours,
        ...shiftConfig,
        crossCheckHours: tatRule?.crossCheckHours ?? null,
        managerReviewMinutes: assignedLeadCount < 50 ? settings.managerReviewMinutesUnder50 : null,
        dueAt: null,
        activity: [{ event: "assigned", actorId: req.user._id, at: now }],
      });
    } catch (error) {
      if (error.code === 11000 && leadRowIndices) {
        fail("One or more selected leads were just assigned by another manager. Refresh the workbook rows and try again.", 409);
      }
      throw error;
    }
    if (!file.primaryAssignmentId || !leadRowIndices) {
      file.primaryAssignmentId = assignment._id;
    }
    file.status = "assigned";
    await file.save();
    await notifyUsers(
      req,
      [employee._id],
      `Campaign "${file.campaignName}" (${assignedLeadCount} leads) was assigned to you. Download the workbook and start the audit to begin the TAT clock.`,
    );
    res.status(201).json({ assignment, file });
  } catch (error) {
    next(error);
  }
};

export const revokeQualityCampaignAssignment = async (req, res, next) => {
  try {
    const assignment = await QualityAssignment.findById(req.params.assignmentId);
    if (!assignment) fail("Campaign assignment not found.", 404);
    const file = await QualityFile.findById(assignment.fileId);
    if (!file) fail("Campaign file not found.", 404);
    if (isSeniorQualityEmployee(req.user) && !isQualityManager(req.user)) {
      await assertQualityTaskEmployee(assignment.employeeId);
    }
    if (assignment.status !== "assigned" || assignment.auditStartedAt) {
      fail("Only an assignment that has not started can be revoked.", 409);
    }
    const activeAssignments = await QualityAssignment.find({
      fileId: file._id,
      status: {
        $in: [
          "assigned",
          "in_progress",
          "paused",
          "submitted",
          "senior_review",
          "manager_review",
          "rework",
          "manager_rework",
        ],
      },
    }).select("_id status assignedAt");
    if (!activeAssignments.some((active) => String(active._id) === String(assignment._id))) {
      fail("This assignment is no longer active.", 409);
    }

    if (assignment.leadRowIndices?.length) {
      assignment.revokedLeadRowIndices = [
        ...new Set([
          ...(assignment.revokedLeadRowIndices || []),
          ...assignment.leadRowIndices,
        ]),
      ];
      assignment.leadRowIndices = undefined;
    }
    assignment.status = "reassigned";
    appendAssignmentActivity(
      assignment,
      "reassigned",
      req.user,
      "This analyst's unstarted assignment was revoked; its leads are available for reassignment.",
    );
    const remainingAssignments = activeAssignments.filter(
      (active) => String(active._id) !== String(assignment._id),
    );
    if (String(file.primaryAssignmentId || "") === String(assignment._id)) {
      file.primaryAssignmentId = remainingAssignments[0]?._id || null;
    }
    if (!remainingAssignments.length) {
      file.primaryAssignmentId = null;
      file.status = "unassigned";
    }
    await Promise.all([assignment.save(), file.save()]);
    await notifyUsers(
      req,
      [assignment.employeeId],
      `Your unstarted assignment for "${file.campaignName}" was revoked. Its leads are available for reassignment.`,
    );
    res.json({ assignment, file });
  } catch (error) {
    next(error);
  }
};

export const listQualityAssignments = async (req, res, next) => {
  try {
    const manager = isQualityManager(req.user);
    const seniorReviewer = isSeniorQualityEmployee(req.user);
    const settings = await getSettings();
    const managedEmployeeIds = manager ? await getManagedEmployeeIds(req.user) : null;
    const query = manager
      ? managedEmployeeIds === null
        ? {}
        : { employeeId: { $in: managedEmployeeIds } }
      : seniorReviewer
        ? {
            $or: [
              { seniorReviewerId: req.user._id },
              { seniorReviewerId: null, status: { $in: ["submitted", "senior_review"] } },
              { seniorReviewerId: { $exists: false }, status: { $in: ["submitted", "senior_review"] } },
            ],
          }
        : { employeeId: req.user._id };
    const assignments = await QualityAssignment.find(query)
      .populate("employeeId", "name username employeeCode designation email")
      .populate("seniorReviewerId", "name username employeeCode designation email")
      .populate("assignedBy", "name username employeeCode designation email")
      .populate("activity.actorId", "name username employeeCode designation email")
      .populate("auditFileUploads.uploadedBy", "name username employeeCode designation email")
      .populate("pauseHistory.pausedBy", "name username employeeCode designation email")
      .populate("pauseHistory.resumedBy", "name username employeeCode designation email")
      .populate(
        "seniorReviewPauseHistory.pausedBy",
        "name username employeeCode designation email",
      )
      .populate(
        "seniorReviewPauseHistory.resumedBy",
        "name username employeeCode designation email",
      )
      .populate("fileId")
      .sort("-assignedAt")
      .limit(1000)
      .lean();
    const formattedAssignments = assignments.map((assignment) => ({
        ...assignment,
        seniorReviewDueAt:
          assignment.seniorReviewDueAt ||
          (assignment.seniorReviewStartedAt
            ? addQualityShiftHours(
                assignment.seniorReviewStartedAt,
                assignment.crossCheckHours ?? assignment.tatHours,
                {
                  shiftStartTime: assignment.shiftStartTime || settings.shiftStartTime,
                  shiftEndTime: assignment.shiftEndTime || settings.shiftEndTime,
                },
              )
            : null),
        auditFileUploads: (assignment.auditFileUploads || []).map(
          ({ storageKey, ...upload }) => upload,
        ),
        seniorRpfUploaded:
          getLatestAuditUpload(assignment, "rpf")?.fileType === "senior-rpf",
        downloadDelayMinutes: calculateAssignmentDownloadDelayMinutes({
          ...assignment,
          shiftStartTime: assignment.shiftStartTime || settings.shiftStartTime,
          shiftEndTime: assignment.shiftEndTime || settings.shiftEndTime,
        }),
        auditUploadDelayMinutes: calculateAssignmentAuditUploadDelayMinutes({
          ...assignment,
          shiftStartTime: assignment.shiftStartTime || settings.shiftStartTime,
          shiftEndTime: assignment.shiftEndTime || settings.shiftEndTime,
        }),
        auditUploadOnTime: isAssignmentAuditUploadOnTime(assignment),
      }));
    if (manager) {
      const byFile = new Map();
      formattedAssignments.forEach((assignment) => {
        const fileId = String(assignment.fileId?._id || assignment.fileId || "");
        if (!fileId) return;
        if (!byFile.has(fileId)) byFile.set(fileId, []);
        byFile.get(fileId).push(assignment);
      });
      for (const group of byFile.values()) {
        const active = group.filter(
          (assignment) =>
            !["reassigned", "cancelled", "approved"].includes(assignment.status),
        );
        const managerReview = active.filter(
          (assignment) => assignment.status === "manager_review",
        );
        const managerReworkPending = active.some(
          (assignment) => assignment.status === "manager_rework",
        );
        if (managerReworkPending) {
          const representative =
            active.find((assignment) => assignment.status === "manager_rework") ||
            managerReview[0];
          if (!representative) continue;
          representative.managerReworkPending = true;
          representative.managerReworkGroupCount = active.length;
          representative.managerReworkAnalystNames = [
            ...new Set(
              active
                .filter((assignment) => assignment.status === "manager_rework")
                .map(
                  (assignment) =>
                    assignment.employeeId?.name ||
                    assignment.employeeId?.username ||
                    assignment.employeeId?.employeeCode ||
                    "Quality Analyst",
                ),
            ),
          ];
          representative.assignedLeadCount = active.reduce(
            (total, item) =>
              total + (item.assignedLeadCount ?? item.fileId?.leadCount ?? 0),
            0,
          );
          active
            .filter((item) => String(item._id) !== String(representative._id))
            .forEach((item) => {
              item.managerReworkDuplicate = true;
            });
          active.forEach((item) => {
            item.managerReviewBlocked = true;
          });
          continue;
        }
        if (!managerReview.length) continue;
        if (active.length > 1 && managerReview.length !== active.length) {
          managerReview.forEach((assignment) => {
            assignment.managerReviewBlocked = true;
          });
          continue;
        }
        const hasCombinedReviewFiles = active.every(
          (assignment) =>
            getLatestAuditUpload(assignment, "qa-comment") &&
            getLatestAuditUpload(assignment, "rpf"),
        );
        if (!hasCombinedReviewFiles) continue;
        const representative = managerReview[0];
        representative.reviewGroupCount = active.length;
        representative.reviewGroupAssignmentIds = active.map((item) =>
          String(item._id),
        );
        representative.reviewAnalystNames = [
          ...new Set(
            active.map(
              (item) =>
                item.employeeId?.name ||
                item.employeeId?.username ||
                item.employeeId?.employeeCode ||
                "Quality Analyst",
            ),
          ),
        ];
        representative.assignedLeadCount = active.reduce(
          (total, item) =>
            total + (item.assignedLeadCount ?? item.fileId?.leadCount ?? 0),
          0,
        );
        representative.managerRpfUploaded = active.every(
          hasCurrentManagerRpf,
        );
        representative.managerReworkCompleted = active.every(
          (item) => item.managerReworkCompletedAt,
        );
        active
          .filter((item) => String(item._id) !== String(representative._id))
          .forEach((item) => {
            item.managerReviewDuplicate = true;
          });
      }
    }
    if (!seniorReviewer) {
      res.json(formattedAssignments);
      return;
    }

    const assignmentsByFile = new Map();
    formattedAssignments.forEach((assignment) => {
      const fileId = String(assignment.fileId?._id || assignment.fileId || "");
      if (!fileId) return;
      const reviewerId = String(
        assignment.seniorReviewerId?._id || assignment.seniorReviewerId || "",
      );
      const key = `${fileId}:${reviewerId}`;
      if (!assignmentsByFile.has(key)) assignmentsByFile.set(key, []);
      assignmentsByFile.get(key).push(assignment);
    });

    const hiddenAssignmentIds = new Set();
    const reviewGroups = [];
    for (const group of assignmentsByFile.values()) {
      const active = group.filter(
        (assignment) =>
          !["reassigned", "cancelled", "approved"].includes(assignment.status),
      );
      if (active.length < 2) continue;
      const awaitingReview = active.filter(
        (assignment) => assignment.status === "senior_review",
      );
      if (!awaitingReview.length) continue;

      awaitingReview.forEach((assignment) =>
        hiddenAssignmentIds.add(String(assignment._id)),
      );
      const ready =
        active.length === awaitingReview.length &&
        active.every(
          (assignment) =>
            getLatestAuditUpload(assignment, "qa-comment") &&
            getLatestAuditUpload(assignment, "rpf"),
        );
      if (!ready) continue;

      const representative = [...active].sort(
        (left, right) =>
          new Date(left.assignedAt).getTime() -
          new Date(right.assignedAt).getTime(),
      )[0];
      const latestUploadAt = active
        .flatMap((assignment) => assignment.auditFileUploads || [])
        .reduce(
          (latest, upload) =>
            !latest || new Date(upload.uploadedAt) > new Date(latest)
              ? upload.uploadedAt
              : latest,
          null,
        );
      const reviewAnalystNames = [
        ...new Set(
          active.map(
            (assignment) =>
              assignment.employeeId?.name ||
              assignment.employeeId?.username ||
              assignment.employeeId?.employeeCode ||
              "Quality Analyst",
          ),
        ),
      ];
      reviewGroups.push({
        ...representative,
        reviewGroupCount: active.length,
        reviewGroupAssignmentIds: active.map((assignment) => String(assignment._id)),
        reviewAnalystNames,
        assignedLeadCount: active.reduce(
          (total, assignment) =>
            total + (assignment.assignedLeadCount ?? assignment.fileId?.leadCount ?? 0),
          0,
        ),
        auditedLeadCount: active.reduce(
          (total, assignment) => total + (assignment.auditedLeadCount || 0),
          0,
        ),
        errorCount: active.reduce(
          (total, assignment) => total + (assignment.errorCount || 0),
          0,
        ),
        reviewGroupLatestUploadAt: latestUploadAt,
        seniorRpfUploaded: active.every(
          (assignment) =>
            getLatestAuditUpload(assignment, "rpf")?.fileType === "senior-rpf",
        ),
      });
    }
    res.json([
      ...formattedAssignments.filter(
        (assignment) => !hiddenAssignmentIds.has(String(assignment._id)),
      ),
      ...reviewGroups,
    ]);
  } catch (error) {
    next(error);
  }
};

export const downloadQualityFile = async (req, res, next) => {
  try {
    const { assignment, file } = await getFileForCurrentAssignment(req.params.assignmentId);
    const assignedSeniorReviewer =
      isSeniorQualityEmployee(req.user) &&
      (
        String(assignment.seniorReviewerId || "") === String(req.user._id) ||
        (!assignment.seniorReviewerId && ["submitted", "senior_review"].includes(assignment.status))
      );
    await assertAssignmentAccess(req, assignment, file, {
      allowSeniorReviewer: true,
    });
    if (["reassigned", "cancelled"].includes(assignment.status)) {
      fail("This assignment is no longer active.", 409);
    }
    const resolvedPath = path.resolve(STORAGE_DIR, file.storageKey);
    if (path.dirname(resolvedPath) !== STORAGE_DIR) fail("Invalid stored file path.", 500);
    let buffer = await fs.readFile(resolvedPath);
    let downloadName = file.originalName;
    if (Array.isArray(assignment.leadRowIndices) && assignment.leadRowIndices.length > 0) {
      let workbook;
      try {
        workbook = XLSX.read(buffer, { type: "buffer", cellDates: false });
      } catch {
        fail("The stored campaign workbook could not be read.", 500);
      }
      const sheetName = workbook.SheetNames[0];
      if (!sheetName) fail("The stored campaign workbook has no worksheet.", 500);
      const sourceRows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
        header: 1,
        blankrows: false,
        raw: true,
      });
      const leadRows = sourceRows.slice(1).filter(
        (row) =>
          Array.isArray(row) &&
          row.some((value) => value !== null && value !== undefined && String(value).trim() !== ""),
      );
      const selectedRows = assignment.leadRowIndices.map((index) => {
        const row = leadRows[index];
        if (!row) fail("An assigned lead is missing from the source workbook.", 409);
        return row;
      });
      const assignedWorkbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        assignedWorkbook,
        XLSX.utils.aoa_to_sheet([sourceRows[0] || [], ...selectedRows]),
        "Assigned Leads",
      );
      buffer = XLSX.write(assignedWorkbook, { type: "buffer", bookType: "xlsx" });
      downloadName = `${path.parse(file.originalName).name} - assigned leads.xlsx`;
    }
    if (assignedSeniorReviewer) {
      appendAssignmentActivity(assignment, "source-downloaded-by-senior-reviewer", req.user);
    } else {
      const now = new Date();
      assignment.downloadedAt ||= now;
      assignment.lastDownloadedAt = now;
      assignment.lastDownloadedBy = req.user._id;
      assignment.downloadCount += 1;
      appendAssignmentActivity(assignment, "downloaded", req.user);
    }
    await assignment.save();
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${path.basename(downloadName).replace(/["\\]/g, "_")}"`,
    );
    res.send(buffer);
  } catch (error) {
    next(error);
  }
};

export const downloadQualityAuditFile = async (req, res, next) => {
  try {
    const { assignment, file } = await getFileForCurrentAssignment(req.params.assignmentId);
    const seniorReviewer = isSeniorQualityEmployee(req.user);
    const manager = isQualityManager(req.user);
    const assignedSeniorReviewer =
      seniorReviewer &&
      String(assignment.seniorReviewerId || "") === String(req.user._id);
    const unassignedSeniorReview =
      seniorReviewer &&
      !assignment.seniorReviewerId &&
      assignment.status === "senior_review";
    if (!isQualityManager(req.user) && !assignedSeniorReviewer && !unassignedSeniorReview) {
      fail("Only the manager or assigned Senior Quality Analyst can download this audit workbook.", 403);
    }
    await assertAssignmentAccess(req, assignment, file, {
      requireCurrent: false,
      allowSeniorReviewer: true,
    });
    const requestedFileType = String(req.query.fileType || "");
    const requestedUploadId = String(req.query.uploadId || "");
    const requestedUpload = requestedUploadId
      ? assignment.auditFileUploads.id(requestedUploadId)
      : null;
    if (requestedUploadId && !requestedUpload) {
      fail("Uploaded audit workbook not found.", 404);
    }
    let downloadBuffer;
    let downloadName;
    const groupedManagerReview =
      manager &&
      ["manager_review", "manager_rework"].includes(assignment.status) &&
      getLatestAuditUpload(assignment, "qa-comment") &&
      getLatestAuditUpload(assignment, "rpf");
    const managerReworkInProgress =
      groupedManagerReview && file.status === "rework";
    const reviewGroup = seniorReviewer
      ? await getSeniorReviewGroup(assignment, file, {
          requireReady: assignment.status !== "rework",
        })
      : groupedManagerReview
        ? await getManagerReviewGroup(req, assignment, file, {
            requireReady: !managerReworkInProgress,
          })
        : [assignment];
    if (requestedUpload) {
      const resolvedPath = path.resolve(STORAGE_DIR, requestedUpload.storageKey);
      if (path.dirname(resolvedPath) !== STORAGE_DIR) fail("Invalid stored audit file path.", 500);
      downloadBuffer = await fs.readFile(resolvedPath);
      downloadName = requestedUpload.originalName;
    } else if (seniorReviewer || groupedManagerReview) {
      const fileType = requestedFileType || "rpf";
      if (!["rpf", "qa-comment"].includes(fileType)) {
        fail("Choose the combined RPF or QA comment workbook.", 400);
      }
      const combined = await buildMergedAuditWorkbook(reviewGroup, fileType);
      downloadBuffer = combined.buffer;
      const safeCampaignName = file.campaignName.replace(/[<>:"/\\|?*]/g, "_");
      downloadName = `${safeCampaignName} - combined ${fileType}.xlsx`;
    } else {
      const auditFile = requestedFileType
        ? getLatestAuditUpload(assignment, requestedFileType)
        : assignment.auditFileUploads.at(-1);
      if (!auditFile) fail("No completed audit workbook has been uploaded.", 404);
      const resolvedPath = path.resolve(STORAGE_DIR, auditFile.storageKey);
      if (path.dirname(resolvedPath) !== STORAGE_DIR) fail("Invalid stored audit file path.", 500);
      downloadBuffer = await fs.readFile(resolvedPath);
      downloadName = auditFile.originalName;
    }

    const now = new Date();
    if (
      !requestedUpload &&
      seniorReviewer &&
      (requestedFileType || "rpf") === "rpf"
    ) {
      for (const member of reviewGroup) {
        member.seniorReviewDownloadedAt ||= now;
        if (!member.seniorReviewerId) {
          member.seniorReviewerId = req.user._id;
          appendAssignmentActivity(
            member,
            "senior-reviewer-assigned",
            req.user,
            "Reviewer claimed the combined campaign workbooks.",
          );
        }
      }
      await Promise.all(reviewGroup.map((member) => member.save()));
    } else if (
      !requestedUpload &&
      groupedManagerReview &&
      (requestedFileType || "rpf") === "rpf"
    ) {
      for (const member of reviewGroup) {
        member.managerReviewStartedAt ||= now;
      }
      await Promise.all(reviewGroup.map((member) => member.save()));
    } else if (
      !requestedUpload &&
      manager &&
      assignment.status === "manager_review" &&
      !assignment.managerReviewStartedAt
    ) {
      assignment.managerReviewStartedAt = now;
      await assignment.save();
    }

    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${path.basename(downloadName).replace(/["\\]/g, "_")}"`,
    );
    res.send(downloadBuffer);
  } catch (error) {
    next(error);
  }
};

export const getQualityAuditFileRows = async (req, res, next) => {
  try {
    const { assignment, file } = await getFileForCurrentAssignment(req.params.assignmentId);
    await assertAssignmentAccess(req, assignment, file, {
      requireCurrent: false,
      allowSeniorReviewer: true,
    });
    const fileType = String(req.query.fileType || "");
    if (!["qa-comment", "rpf"].includes(fileType)) {
      fail("Choose a QA comment or RPF workbook.");
    }
    const offset = safeNumber(req.query.offset ?? 0, "Row offset", { min: 0 });
    const limit = safeNumber(req.query.limit ?? 200, "Page size", { min: 1, max: 500 });
    if (!Number.isInteger(offset) || !Number.isInteger(limit)) {
      fail("Row offset and page size must be whole numbers.");
    }
    const seniorReviewer = isSeniorQualityEmployee(req.user);
    const group = seniorReviewer
      ? await getSeniorReviewGroup(assignment, file)
      : [assignment];
    const combined = seniorReviewer
      ? await buildMergedAuditWorkbook(group, fileType)
      : null;
    const upload = seniorReviewer
      ? null
      : getLatestAuditUpload(assignment, fileType);
    if (!seniorReviewer && !upload) {
      fail(`No ${fileType === "rpf" ? "RPF" : "QA comment"} workbook has been uploaded.`, 404);
    }
    let rows;
    let originalName;
    if (combined) {
      const workbook = XLSX.read(combined.buffer, { type: "buffer", cellDates: false });
      rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], {
        header: 1,
        blankrows: false,
        raw: true,
      });
      originalName = combined.originalName;
    } else {
      rows = await readAuditWorkbookRows(upload);
      originalName = upload.originalName;
    }
    const dataRows = rows.slice(1).filter(
      (row) =>
        Array.isArray(row) &&
        row.some((value) => value !== null && value !== undefined && String(value).trim() !== ""),
    );
    const columnNames = (rows[0] || []).map(
      (value, index) => String(value || `Column ${index + 1}`).trim(),
    );
    const pageRows = dataRows.slice(offset, offset + limit).map((row, rowIndex) => {
      const output = { id: offset + rowIndex + 1 };
      columnNames.forEach((_, columnIndex) => {
        const value = row[columnIndex];
        output[`column_${columnIndex}`] =
          formatDateAwareWorkbookCell(value, columnNames[columnIndex]);
      });
      return output;
    });
    res.json({
      assignmentId: assignment._id,
      fileType,
      originalName,
      leadCount: dataRows.length,
      offset,
      limit,
      columns: columnNames.map((name, index) => ({
        key: `column_${index}`,
        name: name || `Column ${index + 1}`,
        minWidth: 140,
        resizable: true,
      })),
      rows: pageRows,
      hasMore: offset + pageRows.length < dataRows.length,
    });
  } catch (error) {
    next(error);
  }
};

export const startQualityAssignment = async (req, res, next) => {
  try {
    if (!isQualityEmployee(req.user)) fail("Only the assigned Quality Analyst can start this work.", 403);
    const { assignment, file } = await getFileForCurrentAssignment(req.params.assignmentId);
    await assertAssignmentAccess(req, assignment, file);
    if (assignment.status !== "assigned") {
      fail("Only new assignments can be started. For rework, upload the QA Audit/Comment workbook without starting another audit timer.", 409);
    }
    if (String(assignment.lastDownloadedBy || "") !== String(req.user._id)) {
      fail("Download the assigned campaign file before starting the audit.", 409);
    }
    const now = new Date();
    assignment.auditStartedAt ||= now;
    const approvedExtensionHours = assignment.extensions
      .filter((extension) => extension.status === "approved")
      .reduce(
        (total, extension) =>
          total + Number(extension.approvedHours ?? extension.requestedHours ?? 0),
        0,
      );
    assignment.dueAt = addQualityShiftHours(
      assignment.auditStartedAt,
      assignment.tatHours + approvedExtensionHours,
      {
        shiftStartTime: assignment.shiftStartTime,
        shiftEndTime: assignment.shiftEndTime,
      },
    );
    assignment.status = "in_progress";
    appendAssignmentActivity(assignment, "started", req.user);
    file.status = "in_progress";
    await Promise.all([assignment.save(), file.save()]);
    res.json({ assignment, file });
  } catch (error) {
    next(error);
  }
};

export const pauseQualityAssignment = async (req, res, next) => {
  try {
    if (!isQualityEmployee(req.user)) fail("Only the assigned Quality Analyst can pause this audit.", 403);
    const { assignment, file } = await getFileForCurrentAssignment(req.params.assignmentId);
    await assertAssignmentAccess(req, assignment, file);
    if (assignment.status !== "in_progress") {
      fail("Only an in-progress audit can be paused.", 409);
    }
    const reason = String(req.body.reason || "").trim();
    if (!reason) fail("A pause remark is required.");
    const pausedAt = new Date();
    assignment.status = "paused";
    assignment.pauseHistory.push({
      reason,
      pausedAt,
      pausedBy: req.user._id,
    });
    appendAssignmentActivity(assignment, "paused", req.user, reason);
    await assignment.save();
    res.json({ assignment });
  } catch (error) {
    next(error);
  }
};

export const resumeQualityAssignment = async (req, res, next) => {
  try {
    if (!isQualityEmployee(req.user)) fail("Only the assigned Quality Analyst can resume this audit.", 403);
    const { assignment, file } = await getFileForCurrentAssignment(req.params.assignmentId);
    await assertAssignmentAccess(req, assignment, file);
    if (assignment.status !== "paused") {
      fail("Only a paused audit can be resumed.", 409);
    }
    const latestPause = assignment.pauseHistory.at(-1);
    if (!latestPause || latestPause.resumedAt) {
      fail("This audit has no open pause to resume.", 409);
    }
    const resumedAt = new Date();
    const pausedShiftMinutes = calculateQualityShiftMinutes(
      latestPause.pausedAt,
      resumedAt,
      {
        shiftStartTime: assignment.shiftStartTime,
        shiftEndTime: assignment.shiftEndTime,
      },
    );
    if (pausedShiftMinutes > 0) {
      assignment.dueAt = addQualityShiftHours(
        assignment.dueAt,
        pausedShiftMinutes / 60,
        {
          shiftStartTime: assignment.shiftStartTime,
          shiftEndTime: assignment.shiftEndTime,
        },
      );
    }
    latestPause.resumedAt = resumedAt;
    latestPause.resumedBy = req.user._id;
    assignment.status = "in_progress";
    appendAssignmentActivity(
      assignment,
      "resumed",
      req.user,
      `Pause ended. Deadline extended by ${pausedShiftMinutes} shift minutes.`,
    );
    await assignment.save();
    res.json({ assignment, pausedShiftMinutes });
  } catch (error) {
    next(error);
  }
};

export const startQualitySeniorReview = async (req, res, next) => {
  try {
    if (!isSeniorQualityEmployee(req.user)) {
      fail("Only a Senior Quality Analyst can start this review.", 403);
    }
    const { assignment, file } = await getFileForCurrentAssignment(req.params.assignmentId);
    await assertAssignmentAccess(req, assignment, file, {
      requireCurrent: false,
      allowSeniorReviewer: true,
    });
    const isRework = assignment.status === "rework";
    if (!["senior_review", "rework"].includes(assignment.status)) {
      fail("Only a Senior QA review or rework assignment can be started.", 409);
    }
    const group = await getSeniorReviewGroup(assignment, file, {
      requireReady: !isRework,
    });
    if (
      group.some(
        (member) =>
          !member.seniorReviewDownloadedAt &&
          !member.seniorReviewStartedAt,
      )
    ) {
      fail("Download the combined RPF workbook before starting the Senior QA timer.", 409);
    }
    if (group.some((member) => member.seniorReviewStatus === "paused")) {
      fail("Resume the paused Senior QA review instead of starting it again.", 409);
    }

    const now = new Date();
    for (const member of group) {
      const isFirstStart = !member.seniorReviewStartedAt;
      member.seniorReviewStartedAt ||= now;
      if (!member.seniorReviewDueAt) {
        member.seniorReviewDueAt = addQualityShiftHours(
          member.seniorReviewStartedAt,
          member.crossCheckHours ?? member.tatHours,
          {
            shiftStartTime: member.shiftStartTime,
            shiftEndTime: member.shiftEndTime,
          },
        );
      }
      member.seniorReviewStatus = "in_progress";
      if (!member.seniorReviewerId) {
        member.seniorReviewerId = req.user._id;
        appendAssignmentActivity(
          member,
          "senior-reviewer-assigned",
          req.user,
          "Reviewer claimed the combined campaign workbooks.",
        );
      }
      if (isFirstStart) {
        appendAssignmentActivity(member, "senior-review-started", req.user);
      }
    }
    await Promise.all(group.map((member) => member.save()));
    res.json({ assignment, file, reviewGroupCount: group.length });
  } catch (error) {
    next(error);
  }
};

export const pauseQualitySeniorReview = async (req, res, next) => {
  try {
    if (!isSeniorQualityEmployee(req.user)) {
      fail("Only a Senior Quality Analyst can pause this review.", 403);
    }
    const { assignment, file } = await getFileForCurrentAssignment(req.params.assignmentId);
    await assertAssignmentAccess(req, assignment, file, {
      requireCurrent: false,
      allowSeniorReviewer: true,
    });
    const group = await getSeniorReviewGroup(assignment, file);
    if (group.some((member) => member.seniorReviewStatus !== "in_progress")) {
      fail("Start the Senior QA review before pausing it.", 409);
    }
    const reason = String(req.body.reason || "").trim();
    if (!reason) fail("A pause remark is required.");
    const pausedAt = new Date();
    group.forEach((member) => {
      if (!member.seniorReviewDueAt) {
        member.seniorReviewDueAt = addQualityShiftHours(
          member.seniorReviewStartedAt,
          member.crossCheckHours ?? member.tatHours,
          {
            shiftStartTime: member.shiftStartTime,
            shiftEndTime: member.shiftEndTime,
          },
        );
      }
      member.seniorReviewStatus = "paused";
      member.seniorReviewPauseHistory.push({
        reason,
        pausedAt,
        pausedBy: req.user._id,
      });
      appendAssignmentActivity(member, "senior-review-paused", req.user, reason);
    });
    await Promise.all(group.map((member) => member.save()));
    res.json({ assignment });
  } catch (error) {
    next(error);
  }
};

export const resumeQualitySeniorReview = async (req, res, next) => {
  try {
    if (!isSeniorQualityEmployee(req.user)) {
      fail("Only a Senior Quality Analyst can resume this review.", 403);
    }
    const { assignment, file } = await getFileForCurrentAssignment(req.params.assignmentId);
    await assertAssignmentAccess(req, assignment, file, {
      requireCurrent: false,
      allowSeniorReviewer: true,
    });
    const group = await getSeniorReviewGroup(assignment, file);
    if (group.some((member) => member.seniorReviewStatus !== "paused")) {
      fail("Only a paused Senior QA review can be resumed.", 409);
    }
    const resumedAt = new Date();
    for (const member of group) {
      const latestPause = member.seniorReviewPauseHistory.at(-1);
      if (!latestPause || latestPause.resumedAt) {
        fail("This review has no open pause to resume.", 409);
      }
      const pausedShiftMinutes = calculateQualityShiftMinutes(
        latestPause.pausedAt,
        resumedAt,
        {
          shiftStartTime: member.shiftStartTime,
          shiftEndTime: member.shiftEndTime,
        },
      );
      if (member.seniorReviewDueAt && pausedShiftMinutes > 0) {
        member.seniorReviewDueAt = addQualityShiftHours(
          member.seniorReviewDueAt,
          pausedShiftMinutes / 60,
          {
            shiftStartTime: member.shiftStartTime,
            shiftEndTime: member.shiftEndTime,
          },
        );
      }
      latestPause.resumedAt = resumedAt;
      latestPause.resumedBy = req.user._id;
      member.seniorReviewStatus = "in_progress";
      appendAssignmentActivity(member, "senior-review-resumed", req.user);
    }
    await Promise.all(group.map((member) => member.save()));
    res.json({ assignment });
  } catch (error) {
    next(error);
  }
};

export const submitQualityAssignment = async (req, res, next) => {
  try {
    if (!isQualityEmployee(req.user)) fail("Only the assigned Quality Analyst can submit this work.", 403);
    const { assignment, file } = await getFileForCurrentAssignment(req.params.assignmentId);
    await assertAssignmentAccess(req, assignment, file);
    const wasSeniorRework = assignment.status === "rework";
    const wasManagerRework = assignment.status === "manager_rework";
    const wasRework = wasSeniorRework || wasManagerRework;
    const qaCommentFile = req.files?.qaCommentFile?.[0];
    const rpfFile = req.files?.rpfFile?.[0];
    if (!["in_progress", "rework", "manager_rework"].includes(assignment.status)) {
      fail("Only in-progress or rework assignments can be submitted.", 409);
    }
    if (!qaCommentFile || (!wasRework && !rpfFile)) {
      fail(
        wasRework
          ? "Upload the QA Audit/Comment workbook. The latest Senior QA or Manager RPF is retained."
          : "Upload both the QA comment workbook and RPF workbook.",
      );
    }
    if (wasRework && !getLatestAuditUpload(assignment, "rpf")) {
      fail("The latest RPF workbook is missing. Ask Quality Management to restore it before submitting rework.", 409);
    }
    const uploadedFiles = [
      { file: qaCommentFile, fileType: "qa-comment" },
      ...(!wasRework ? [{ file: rpfFile, fileType: "rpf" }] : []),
    ];
    for (const item of uploadedFiles) {
      let workbook;
      try {
        workbook = XLSX.read(item.file.buffer, { type: "buffer", cellDates: false });
      } catch {
        fail("One of the uploaded audit workbooks is not a valid Excel workbook.");
      }
      if (!workbook.SheetNames[0]) {
        fail("One of the uploaded audit workbooks does not contain a worksheet.");
      }
    }
    const auditedLeadCount = assignment.assignedLeadCount ?? file.leadCount;
    await fs.mkdir(STORAGE_DIR, { recursive: true });
    const storedUploads = [];
    for (const item of uploadedFiles) {
      const originalName = path.basename(item.file.originalname);
      const extension = path.extname(originalName).toLowerCase();
      const storageKey = `${crypto.randomUUID()}${extension}`;
      const storedPath = path.resolve(STORAGE_DIR, storageKey);
      if (path.dirname(storedPath) !== STORAGE_DIR) fail("Invalid audit file path.", 500);
      await fs.writeFile(storedPath, item.file.buffer, { flag: "wx" });
      storedUploads.push({
        storageKey,
        originalName,
        size: item.file.size,
        fileType: item.fileType,
      });
    }
    const submittedAt = new Date();
    assignment.auditFileUploads.push(
      ...storedUploads.map((upload) => ({
        ...upload,
        uploadedAt: submittedAt,
        uploadedBy: req.user._id,
      })),
    );
    assignment.auditedLeadCount = auditedLeadCount;
    assignment.errorCount = 0;
    assignment.submittedAt = submittedAt;
    assignment.managerReviewDueAt = null;
    assignment.managerReviewedAt = null;
    if (!wasManagerRework) {
      assignment.seniorReviewedAt = null;
      assignment.seniorReviewNote = "";
    }
    assignment.status = "senior_review";
    assignment.reviewNote = "";
    if (wasManagerRework) {
      assignment.managerReviewStartedAt = null;
      assignment.managerReworkCompletedAt = submittedAt;
      assignment.status = "manager_review";
    }
    appendAssignmentActivity(
      assignment,
      wasManagerRework
        ? "manager-rework-qa-comment-uploaded"
        : wasRework
          ? "rework-files-uploaded"
          : "audit-file-uploaded",
      req.user,
      wasManagerRework
        ? "Updated QA Audit/Comment workbook uploaded; manager review resumed and manager RPF retained."
        : wasRework
          ? "QA Audit/Comment workbook uploaded; latest reviewer RPF retained."
          : "QA comment and RPF workbooks uploaded.",
    );
    if (!wasManagerRework) {
      appendAssignmentActivity(
        assignment,
        "sent-for-senior-review",
        req.user,
        wasRework ? "Rework submitted without restarting the audit timer." : "",
      );
    }
    try {
      await assignment.save();
    } catch (error) {
      await Promise.all(
        storedUploads.map((upload) =>
          fs.unlink(path.resolve(STORAGE_DIR, upload.storageKey)).catch((unlinkError) => {
            if (unlinkError.code !== "ENOENT") throw unlinkError;
          }),
        ),
      );
      throw error;
    }
    const activeAssignments = await QualityAssignment.find({
      fileId: file._id,
      status: { $nin: ["reassigned", "cancelled", "approved"] },
    });
    const allAnalystsSubmitted =
      activeAssignments.length > 0 &&
      activeAssignments.every(
        (activeAssignment) =>
          activeAssignment.status === "senior_review" &&
          getLatestAuditUpload(activeAssignment, "qa-comment") &&
          getLatestAuditUpload(activeAssignment, "rpf"),
      );
    const allManagerReworkSubmitted =
      activeAssignments.length > 0 &&
      activeAssignments.every(
        (activeAssignment) =>
          activeAssignment.status === "manager_review" &&
          getLatestAuditUpload(activeAssignment, "qa-comment") &&
          getLatestAuditUpload(activeAssignment, "rpf"),
      );
    if (wasManagerRework && allManagerReworkSubmitted) {
      for (const member of activeAssignments) {
        member.managerReviewStartedAt = submittedAt;
        member.managerReviewDueAt = member.managerReviewMinutes == null
          ? null
          : addQualityShiftHours(
              submittedAt,
              member.managerReviewMinutes / 60,
              {
                shiftStartTime: member.shiftStartTime,
                shiftEndTime: member.shiftEndTime,
              },
            );
      }
      await Promise.all(activeAssignments.map((member) => member.save()));
    }
    file.status = wasManagerRework
      ? allManagerReworkSubmitted
        ? "manager_review"
        : "rework"
      : allAnalystsSubmitted
        ? "senior_review"
        : "in_progress";
    await file.save();
    if (!wasManagerRework && allAnalystsSubmitted) {
      await notifyUsers(
        req,
        [
          ...new Map(
            activeAssignments
              .filter((activeAssignment) => activeAssignment.seniorReviewerId)
              .map((activeAssignment) => [
                String(activeAssignment.seniorReviewerId),
                activeAssignment.seniorReviewerId,
              ]),
          ).values(),
        ],
        `All analysts have submitted their work for "${file.campaignName}". The combined campaign is ready for Senior QA review.`,
      );
    }
    await notifyUsers(
      req,
      [assignment.assignedBy],
      wasManagerRework
        ? `Updated QA comments for "${file.campaignName}" were submitted; the campaign is ready for Manager review when all analysts have responded.`
        : `Work for "${file.campaignName}" was submitted for review.`,
    );
    res.json({ assignment, file });
  } catch (error) {
    next(error);
  }
};

export const uploadQualitySeniorReviewRpf = async (req, res, next) => {
  try {
    if (!isSeniorQualityEmployee(req.user)) {
      fail("Only a Senior Quality Analyst can upload the reviewed RPF workbook.", 403);
    }
    if (!req.file?.buffer) fail("Choose the updated combined RPF workbook.");
    const { assignment, file } = await getFileForCurrentAssignment(req.params.assignmentId);
    await assertAssignmentAccess(req, assignment, file, {
      requireCurrent: false,
      allowSeniorReviewer: true,
    });
    const group = await getSeniorReviewGroup(assignment, file, {
      requireReady: assignment.status !== "rework",
    });
    if (group.some((member) => member.seniorReviewStatus !== "in_progress")) {
      fail("Start or resume the Senior QA review before uploading the updated RPF workbook.", 409);
    }

    const original = await buildMergedAuditWorkbook(group, "rpf");
    const originalWorkbook = XLSX.read(original.buffer, { type: "buffer", cellDates: false });
    const originalSheet = originalWorkbook.Sheets[originalWorkbook.SheetNames[0]];
    const originalRows = XLSX.utils.sheet_to_json(originalSheet, {
      header: 1,
      blankrows: false,
      raw: true,
    });
    let updatedWorkbook;
    try {
      updatedWorkbook = XLSX.read(req.file.buffer, { type: "buffer", cellDates: false });
    } catch {
      fail("The updated RPF workbook is not a valid Excel file.");
    }
    const updatedSheetName = updatedWorkbook.SheetNames[0];
    if (!updatedSheetName) fail("The updated RPF workbook has no worksheet.");
    const updatedRows = XLSX.utils.sheet_to_json(updatedWorkbook.Sheets[updatedSheetName], {
      header: 1,
      blankrows: false,
      raw: true,
    });
    const originalHeader = originalRows[0]?.map((value) => String(value ?? "").trim()) || [];
    const updatedHeader = updatedRows[0]?.map((value) => String(value ?? "").trim()) || [];
    if (
      !originalHeader.length ||
      originalHeader.length !== updatedHeader.length ||
      originalHeader.some((value, index) => value !== updatedHeader[index])
    ) {
      fail("The updated RPF workbook must keep the combined workbook's header columns unchanged.");
    }
    if (updatedRows.length !== originalRows.length) {
      fail(
        `The updated RPF workbook has ${Math.max(updatedRows.length - 1, 0)} data rows; the combined workbook has ${Math.max(originalRows.length - 1, 0)}. Keep every assigned lead row.`,
        400,
      );
    }
    await fs.mkdir(STORAGE_DIR, { recursive: true });
    const originalName = path.basename(req.file.originalname);
    const extension = path.extname(originalName).toLowerCase() || ".xlsx";
    const storageKey = `${crypto.randomUUID()}${extension}`;
    const storedPath = path.resolve(STORAGE_DIR, storageKey);
    if (path.dirname(storedPath) !== STORAGE_DIR) fail("Invalid reviewed RPF file path.", 500);
    await fs.writeFile(storedPath, req.file.buffer, { flag: "wx" });
    const uploadedAt = new Date();
    const upload = {
      fileType: "senior-rpf",
      storageKey,
      originalName,
      size: req.file.size,
      uploadedAt,
      uploadedBy: req.user._id,
    };
    group.forEach((member) => {
      member.auditFileUploads.push(upload);
      appendAssignmentActivity(
        member,
        "senior-rpf-uploaded",
        req.user,
        "Updated combined RPF workbook uploaded.",
      );
    });
    try {
      await Promise.all(group.map((member) => member.save()));
    } catch (error) {
      await fs.unlink(storedPath).catch((cleanupError) => {
        if (cleanupError.code !== "ENOENT") throw cleanupError;
      });
      throw error;
    }
    await notifyUsers(
      req,
      [...new Map(group.map((member) => [String(member.employeeId), member.employeeId])).values()],
      `Senior QA uploaded the updated combined RPF workbook for "${file.campaignName}".`,
    );
    res.json({
      assignment,
      seniorRpfUploaded: true,
      reviewGroupCount: group.length,
    });
  } catch (error) {
    next(error);
  }
};

export const uploadQualityManagerReviewRpf = async (req, res, next) => {
  try {
    if (!isQualityManager(req.user)) {
      fail("Only a Quality manager can upload the reviewed RPF workbook.", 403);
    }
    if (!req.file?.buffer) fail("Choose the updated combined RPF workbook.");
    const { assignment, file } = await getFileForCurrentAssignment(req.params.assignmentId);
    await assertAssignmentAccess(req, assignment, file);
    const managerReworkInProgress = file.status === "rework";
    const group = await getManagerReviewGroup(req, assignment, file, {
      requireReady: !managerReworkInProgress,
    });
    if (
      managerReworkInProgress &&
      group.some(
        (member) =>
          !["manager_review", "manager_rework"].includes(member.status) ||
          !getLatestAuditUpload(member, "qa-comment") ||
          !getLatestAuditUpload(member, "rpf"),
      )
    ) {
      fail("Every analyst must have an existing QA comment and RPF workbook before Manager can update the combined RPF.", 409);
    }
    if (group.some((member) => !member.managerReviewStartedAt)) {
      fail("Download the combined RPF workbook to start the Manager review before uploading.", 409);
    }

    const original = await buildMergedAuditWorkbook(group, "rpf");
    const originalWorkbook = XLSX.read(original.buffer, { type: "buffer", cellDates: false });
    const originalSheet = originalWorkbook.Sheets[originalWorkbook.SheetNames[0]];
    const originalRows = XLSX.utils.sheet_to_json(originalSheet, {
      header: 1,
      blankrows: false,
      raw: true,
    });
    let updatedWorkbook;
    try {
      updatedWorkbook = XLSX.read(req.file.buffer, { type: "buffer", cellDates: false });
    } catch {
      fail("The updated RPF workbook is not a valid Excel file.");
    }
    const updatedSheetName = updatedWorkbook.SheetNames[0];
    if (!updatedSheetName) fail("The updated RPF workbook has no worksheet.");
    const updatedRows = XLSX.utils.sheet_to_json(updatedWorkbook.Sheets[updatedSheetName], {
      header: 1,
      blankrows: false,
      raw: true,
    });
    const originalHeader = originalRows[0]?.map((value) => String(value ?? "").trim()) || [];
    const updatedHeader = updatedRows[0]?.map((value) => String(value ?? "").trim()) || [];
    if (
      !originalHeader.length ||
      originalHeader.length !== updatedHeader.length ||
      originalHeader.some((value, index) => value !== updatedHeader[index])
    ) {
      fail("The updated RPF workbook must keep the combined workbook's header columns unchanged.");
    }
    await fs.mkdir(STORAGE_DIR, { recursive: true });
    const originalName = path.basename(req.file.originalname);
    const extension = path.extname(originalName).toLowerCase() || ".xlsx";
    const storageKey = `${crypto.randomUUID()}${extension}`;
    const storedPath = path.resolve(STORAGE_DIR, storageKey);
    if (path.dirname(storedPath) !== STORAGE_DIR) fail("Invalid reviewed RPF file path.", 500);
    await fs.writeFile(storedPath, req.file.buffer, { flag: "wx" });
    const uploadedAt = new Date();
    const upload = {
      fileType: "manager-rpf",
      storageKey,
      originalName,
      size: req.file.size,
      uploadedAt,
      uploadedBy: req.user._id,
    };
    group.forEach((member) => {
      member.auditFileUploads.push(upload);
      appendAssignmentActivity(
        member,
        "manager-rpf-uploaded",
        req.user,
        "Updated combined RPF workbook uploaded.",
      );
    });
    try {
      await Promise.all(group.map((member) => member.save()));
    } catch (error) {
      await fs.unlink(storedPath).catch((cleanupError) => {
        if (cleanupError.code !== "ENOENT") throw cleanupError;
      });
      throw error;
    }
    await notifyUsers(
      req,
      [...new Map(group.map((member) => [String(member.employeeId), member.employeeId])).values()],
      `Manager uploaded the updated combined RPF workbook for "${file.campaignName}".`,
    );
    res.json({
      assignment,
      managerRpfUploaded: true,
      reviewGroupCount: group.length,
    });
  } catch (error) {
    next(error);
  }
};

export const reviewQualityAssignment = async (req, res, next) => {
  try {
    const action = req.body.action;
    if (!["approve", "rework"].includes(action)) fail("Choose approve or return for rework.");
    const { assignment, file } = await getFileForCurrentAssignment(req.params.assignmentId);
    await assertAssignmentAccess(req, assignment, file);
    if (
      !assignment.leadRowIndices?.length &&
      String(file.primaryAssignmentId || "") !== String(assignment._id)
    ) {
      fail("Only the current primary assignment can be reviewed.", 409);
    }
    const legacyManagerReview =
      assignment.status === "submitted" && !assignment.seniorReviewerId;
    if (assignment.status !== "manager_review" && !legacyManagerReview) {
      fail("Senior Quality Analyst review must be completed before manager approval.", 409);
    }
    const hasCombinedUploads =
      assignment.status === "manager_review" &&
      getLatestAuditUpload(assignment, "qa-comment") &&
      getLatestAuditUpload(assignment, "rpf");
    const group = hasCombinedUploads
      ? await getManagerReviewGroup(req, assignment, file)
      : [assignment];
    const note = String(req.body.note || "").trim();
    if (action === "rework" && !note) fail("A reason is required when returning work for rework.");
    if (
      hasCombinedUploads &&
      group.some((member) => !member.managerReviewStartedAt)
    ) {
      fail("Download the combined RPF workbook to start the Manager review before deciding.", 409);
    }
    const managerReworkCompleted = group.every(
      (member) => member.managerReworkCompletedAt,
    );
    if (
      hasCombinedUploads &&
      action === "approve" &&
      !managerReworkCompleted &&
      group.some((member) => !hasCurrentManagerRpf(member))
    ) {
      fail("Upload an updated combined RPF after the latest QA comment workbooks before approving Manager review.", 409);
    }
    const now = new Date();
    group.forEach((member) => {
      member.managerReviewStartedAt ||= now;
      member.status = action === "approve" ? "approved" : "manager_rework";
      member.reviewNote = note;
      member.managerReviewedAt = now;
      if (action === "approve") {
        member.approvedAt = now;
      } else {
        member.managerReviewStartedAt = null;
        member.managerReviewDueAt = null;
        member.managerReworkCompletedAt = null;
      }
      appendAssignmentActivity(
        member,
        action === "approve" ? "approved" : "returned",
        req.user,
        note,
      );
    });
    file.status = action === "approve" ? "approved" : "rework";
    await Promise.all([...group.map((member) => member.save()), file.save()]);
    await notifyUsers(
      req,
      [...new Map(group.map((member) => [String(member.employeeId), member.employeeId])).values()],
      action === "approve"
        ? `The combined work for "${file.campaignName}" was approved by the Manager.`
        : `The combined work for "${file.campaignName}" was returned for rework: ${note}`,
    );
    res.json({ assignment, file, reviewGroupCount: group.length });
  } catch (error) {
    next(error);
  }
};

export const uploadAndAssignNewsletter = async (req, res, next) => {
  try {
    if (!isQualityManager(req.user) && !isQualityEmployee(req.user)) {
      fail("Only a Quality manager or Quality team member can upload newsletter files.", 403);
    }
    if (!req.file?.buffer) fail("Choose the generated NP Promotion Excel workbook.");
    const file = await QualityFile.findById(req.body.fileId);
    if (!file) fail("Select a campaign file.", 404);
    await assertQualityFileAccess(req, file);
    const recipient = await User.findById(req.body.recipientId);
    if (!recipient || recipient.designation !== "Email Marketing Executive") {
      fail("Select an Email Marketing Executive.");
    }
    const month = safeNumber(req.body.month, "Month", { min: 1, max: 12 });
    const year = safeNumber(req.body.year, "Year", { min: 2000, max: 2100 });
    const title = String(req.body.title || "").trim();
    if (!title) fail("Newsletter/Data Promotion title is required.");

    let workbook;
    try {
      workbook = XLSX.read(req.file.buffer, {
        type: "buffer",
        cellDates: false,
      });
    } catch {
      fail("The uploaded NP Promotion workbook is not a valid Excel file.");
    }
    const sheetName = workbook.SheetNames[0];
    if (!sheetName) fail("The uploaded NP Promotion workbook has no worksheet.");
    const matrix = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
      header: 1,
      blankrows: false,
      raw: true,
    });
    const columnNames = (matrix[0] || []).map(
      (value, index) => String(value || `Column ${index + 1}`).trim(),
    );
    const normalizedColumns = columnNames.map(normalizeColumnName);
    const missingHeaders = NP_PROMOTION_HEADERS.filter(
      (header) =>
        !normalizedColumns.includes(normalizeColumnName(header)),
    );
    if (missingHeaders.length) {
      fail(
        `The uploaded workbook is missing required NP Promotion columns: ${missingHeaders.join(", ")}.`,
      );
    }
    if (!normalizedColumns.includes("assetname")) {
      fail('Add an "Asset Name" column to the generated NP Promotion workbook before uploading.');
    }
    const leadRows = matrix.slice(1).filter((row) =>
      Array.isArray(row) &&
      row.some(
        (value) =>
          value !== null &&
          value !== undefined &&
          String(value).trim() !== "",
      ),
    );
    const generated = await buildNpPromotionWorkbook(file, month, year);
    if (leadRows.length !== generated.leadCount) {
      fail(
        `The uploaded workbook has ${leadRows.length} lead rows; the selected campaign has ${generated.leadCount}. Keep every campaign lead row.`,
      );
    }
    const assetNameIndex = normalizedColumns.indexOf("assetname");
    const missingAssetNames = leadRows.filter(
      (row) => String(row[assetNameIndex] || "").trim() === "",
    ).length;
    if (missingAssetNames) {
      fail(`Enter Asset Name for every lead row (${missingAssetNames} missing).`);
    }
    const originalName = path.basename(req.file.originalname);
    const extension = path.extname(originalName).toLowerCase() || ".xlsx";
    const storageKey = `${crypto.randomUUID()}${extension}`;
    await fs.mkdir(STORAGE_DIR, { recursive: true });
    const storedPath = path.resolve(STORAGE_DIR, storageKey);
    if (path.dirname(storedPath) !== STORAGE_DIR) fail("Invalid newsletter file path.", 500);
    await fs.writeFile(storedPath, req.file.buffer, { flag: "wx" });

    try {
      const handoff = await QualityNewsletterHandoff.create({
        recipientId: recipient._id,
        sentBy: req.user._id,
        fileId: file._id,
        title,
        campaignName: file.campaignName,
        month,
        year,
        leadCount: leadRows.length,
        columnNames,
        originalName,
        storageKey,
        sentAt: new Date(),
      });
      res.status(201).json(handoff);
    } catch (error) {
      await fs.unlink(storedPath).catch(() => {});
      throw error;
    }
  } catch (error) {
    next(error);
  }
};

export const generateNewsletterWorkbook = async (req, res, next) => {
  try {
    if (!isQualityManager(req.user) && !isQualityEmployee(req.user)) {
      fail("Only a Quality manager or Quality team member can generate newsletter files.", 403);
    }
    const file = await QualityFile.findById(req.body.fileId);
    if (!file) fail("Select a campaign file.", 404);
    await assertQualityFileAccess(req, file);
    const month = safeNumber(req.body.month, "Month", { min: 1, max: 12 });
    const year = safeNumber(req.body.year, "Year", { min: 2000, max: 2100 });
    const generated = await buildNpPromotionWorkbook(file, month, year);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${generated.originalName.replace(/["\\]/g, "_")}"`,
    );
    res.send(generated.buffer);
  } catch (error) {
    next(error);
  }
};

export const listQualityNewsletterHandoffs = async (req, res, next) => {
  try {
    const month = req.query.month ? safeNumber(req.query.month, "Month", { min: 1, max: 12 }) : null;
    const year = req.query.year ? safeNumber(req.query.year, "Year", { min: 2000, max: 2100 }) : null;
    const query = {};
    if (month) query.month = month;
    if (year) query.year = year;
    if (isQualityEmployee(req.user) && !isQualityManager(req.user)) {
      query.sentBy = req.user._id;
    } else if (!isQualityManager(req.user) && !isAdmin(req.user)) {
      query.recipientId = req.user._id;
    }
    const handoffs = await QualityNewsletterHandoff.find(query)
      .populate("recipientId", "name username email employeeCode designation")
      .populate("sentBy", "name username email employeeCode designation")
      .sort("-sentAt")
      .lean();
    res.json(handoffs);
  } catch (error) {
    next(error);
  }
};

export const getQualityNewsletterHandoffRows = async (req, res, next) => {
  try {
    const handoff = await QualityNewsletterHandoff.findById(req.params.handoffId);
    if (!handoff) fail("Newsletter/Data Promotion file not found.", 404);
    const canView =
      isQualityManager(req.user) ||
      isAdmin(req.user) ||
      (isQualityEmployee(req.user) &&
        (isSeniorQualityEmployee(req.user) ||
          String(handoff.sentBy) === String(req.user._id))) ||
      String(handoff.recipientId) === String(req.user._id);
    if (!canView) fail("You cannot view this newsletter file.", 403);
    const offset = safeNumber(req.query.offset ?? 0, "Row offset", { min: 0 });
    const limit = safeNumber(req.query.limit ?? 200, "Page size", { min: 1, max: 500 });
    const resolvedPath = path.resolve(STORAGE_DIR, handoff.storageKey);
    if (path.dirname(resolvedPath) !== STORAGE_DIR) fail("Invalid stored newsletter file path.", 500);
    const buffer = await fs.readFile(resolvedPath);
    const workbook = XLSX.read(buffer, { type: "buffer", cellDates: false });
    const sheetName = workbook.SheetNames[0];
    if (!sheetName) fail("The stored workbook has no worksheet.", 500);
    const matrix = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
      header: 1,
      blankrows: false,
      raw: true,
    });
    const columnNames = handoff.columnNames.length
      ? handoff.columnNames
      : (matrix[0] || []).map((value, index) => String(value || `Column ${index + 1}`).trim());
    const leadRows = matrix.slice(1).filter((row) =>
      Array.isArray(row) &&
      row.some((value) => value !== null && value !== undefined && String(value).trim() !== ""),
    );
    const rows = leadRows.slice(offset, offset + limit).map((row, index) => {
      const output = { id: offset + index + 1 };
      columnNames.forEach((_, columnIndex) => {
        const value = row[columnIndex];
        output[`column_${columnIndex}`] =
          formatDateAwareWorkbookCell(value, columnNames[columnIndex]);
      });
      return output;
    });
    res.json({
      handoffId: handoff._id,
      title: handoff.title,
      leadCount: leadRows.length,
      columns: columnNames.map((name, index) => ({ key: `column_${index}`, name, minWidth: 140 })),
      rows,
      offset,
      limit,
      hasMore: offset + rows.length < leadRows.length,
    });
  } catch (error) {
    next(error);
  }
};

export const downloadQualityNewsletterHandoffFile = async (req, res, next) => {
  try {
    const handoff = await QualityNewsletterHandoff.findById(req.params.handoffId);
    if (!handoff) fail("Newsletter/Data Promotion file not found.", 404);
    const canDownload =
      isQualityManager(req.user) ||
      isAdmin(req.user) ||
      (isQualityEmployee(req.user) &&
        (isSeniorQualityEmployee(req.user) ||
          String(handoff.sentBy) === String(req.user._id))) ||
      String(handoff.recipientId) === String(req.user._id);
    if (!canDownload) fail("You cannot download this newsletter file.", 403);
    const resolvedPath = path.resolve(STORAGE_DIR, handoff.storageKey);
    if (path.dirname(resolvedPath) !== STORAGE_DIR) fail("Invalid stored newsletter file path.", 500);
    const buffer = await fs.readFile(resolvedPath);
    const now = new Date();
    handoff.downloadedAt ||= now;
    handoff.lastDownloadedAt = now;
    handoff.downloadCount += 1;
    await handoff.save();
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename="${handoff.originalName.replace(/["\\]/g, "_")}"`);
    res.send(buffer);
  } catch (error) {
    next(error);
  }
};

export const sendQualityNewsletterHandoff = async (req, res, next) => {
  try {
    if (!isSeniorQualityEmployee(req.user) && !isQualityManager(req.user)) {
      fail("Only a Senior Quality Analyst or Quality manager can send this file.", 403);
    }
    const recipient = await User.findById(req.body.recipientId).populate("role", "name");
    if (!recipient || recipient.designation !== "Email Marketing Executive") {
      fail("Select an Email Marketing Executive recipient.");
    }
    const { assignment, file } = await getFileForCurrentAssignment(req.params.assignmentId);
    await assertAssignmentAccess(req, assignment, file, {
      requireCurrent: false,
      allowSeniorReviewer: true,
    });
    const auditFile = assignment.auditFileUploads.at(-1);
    if (!auditFile) fail("No uploaded audit workbook is available to send.", 404);
    if (!["senior_review", "manager_review", "approved"].includes(assignment.status)) {
      fail("Review the audit workbook before sending it to Email Marketing.", 409);
    }

    const handoff = await QualityNewsletterHandoff.findOneAndUpdate(
      { assignmentId: assignment._id, recipientId: recipient._id },
      {
        $set: {
          fileId: file._id,
          sentBy: req.user._id,
          campaignName: file.campaignName,
          originalName: auditFile.originalName,
          storageKey: auditFile.storageKey,
          sentAt: new Date(),
        },
      },
      { new: true, upsert: true, runValidators: true },
    );
    appendAssignmentActivity(
      assignment,
      "newsletter-data-sent",
      req.user,
      `Sent to ${recipient.name || recipient.username || recipient.email}.`,
    );
    await assignment.save();
    res.status(201).json(handoff);
  } catch (error) {
    next(error);
  }
};

export const reviewQualitySeniorAssignment = async (req, res, next) => {
  try {
    if (!isSeniorQualityEmployee(req.user)) {
      fail("Only a Senior Quality Analyst can review this workbook.", 403);
    }
    const action = req.body.action;
    if (!["approve", "rework"].includes(action)) fail("Choose approve or return for rework.");
    const { assignment, file } = await getFileForCurrentAssignment(req.params.assignmentId);
    await assertAssignmentAccess(req, assignment, file, { allowSeniorReviewer: true });
    const group = await getSeniorReviewGroup(assignment, file);
    if (
      group.some(
        (member) =>
          !member.seniorReviewStartedAt ||
          member.seniorReviewStatus !== "in_progress",
      )
    ) {
      fail("Resume the Senior QA review before approving or returning it.", 409);
    }
    if (
      action === "approve" &&
      group.some(
        (member) =>
          getLatestAuditUpload(member, "rpf")?.fileType !== "senior-rpf",
      )
    ) {
      fail("Upload the updated combined RPF workbook before approving Senior QA review.", 409);
    }
    const note = String(req.body.note || "").trim();
    if (action === "rework" && !note) {
      fail("A reason is required when returning the workbook to the Quality Analyst.");
    }

    const now = new Date();
    group.forEach((member) => {
      if (!member.seniorReviewerId) {
        member.seniorReviewerId = req.user._id;
        appendAssignmentActivity(
          member,
          "senior-reviewer-assigned",
          req.user,
          "Reviewer claimed the combined campaign workbooks.",
        );
      }
      member.seniorReviewStartedAt ||= now;
      if (!member.seniorReviewDueAt) {
        member.seniorReviewDueAt = addQualityShiftHours(
          member.seniorReviewStartedAt,
          member.crossCheckHours ?? member.tatHours,
          {
            shiftStartTime: member.shiftStartTime,
            shiftEndTime: member.shiftEndTime,
          },
        );
      }
      member.seniorReviewedAt = now;
      member.seniorReviewNote = note;
      member.reviewNote = note;
      if (action === "approve") {
        member.status = "manager_review";
        member.managerReviewStartedAt ||= now;
        member.managerReviewDueAt = member.managerReviewMinutes == null
          ? null
          : addQualityShiftHours(now, member.managerReviewMinutes / 60, {
              shiftStartTime: member.shiftStartTime,
              shiftEndTime: member.shiftEndTime,
            });
        member.managerReviewedAt = null;
        appendAssignmentActivity(member, "senior-approved", req.user, note);
      } else {
        member.status = "rework";
        member.managerReviewDueAt = null;
        appendAssignmentActivity(member, "senior-returned", req.user, note);
      }
    });
    file.status = action === "approve" ? "manager_review" : "rework";
    await Promise.all([...group.map((member) => member.save()), file.save()]);
    const notificationRecipients = [
      ...new Map(
        group.map((member) => [
          String(action === "approve" ? member.assignedBy : member.employeeId),
          action === "approve" ? member.assignedBy : member.employeeId,
        ]),
      ).values(),
    ];
    await notifyUsers(
      req,
      notificationRecipients,
      action === "approve"
        ? `Senior QA approved the combined workbook for "${file.campaignName}". It is ready for final manager approval.`
        : `Senior QA returned the combined workbook for "${file.campaignName}" for rework: ${note}`,
    );
    res.json({ assignment, file, reviewGroupCount: group.length });
  } catch (error) {
    next(error);
  }
};

export const requestQualityExtension = async (req, res, next) => {
  try {
    if (!isQualityEmployee(req.user)) fail("Only the assigned analyst can request an extension.", 403);
    const { assignment, file } = await getFileForCurrentAssignment(req.params.assignmentId);
    await assertAssignmentAccess(req, assignment, file);
    const reason = String(req.body.reason || "").trim();
    if (!reason) fail("An extension reason is required.");
    const requestedHours = safeNumber(req.body.requestedHours, "Extension hours", {
      min: 0.25,
      max: 720,
    });
    if (!assignment.auditStartedAt || !assignment.dueAt) {
      fail("Start the audit before requesting a deadline extension.", 409);
    }
    if (["approved", "reassigned", "cancelled"].includes(assignment.status)) {
      fail("This assignment cannot receive an extension.", 409);
    }
    assignment.extensions.push({
      reason,
      requestedBy: req.user._id,
      requestedAt: new Date(),
      requestedHours,
      status: "pending",
    });
    await assignment.save();
    await notifyUsers(req, [assignment.assignedBy], `An extension was requested for "${file.campaignName}".`);
    res.status(201).json({ assignment });
  } catch (error) {
    next(error);
  }
};

export const reviewQualityExtension = async (req, res, next) => {
  try {
    const { assignment, file } = await getFileForCurrentAssignment(req.params.assignmentId);
    await assertEmployeeVisible(req.user, assignment.employeeId);
    const extension = assignment.extensions.id(req.params.extensionId);
    if (!extension) fail("Extension request not found.", 404);
    if (extension.status !== "pending") fail("This extension request has already been reviewed.", 409);
    const action = req.body.action;
    if (!["approve", "reject"].includes(action)) fail("Choose approve or reject.");
    const reviewNote = String(req.body.note || "").trim();
    if (action === "reject" && !reviewNote) fail("A reason is required when rejecting an extension.");
    extension.status = action === "approve" ? "approved" : "rejected";
    extension.reviewedBy = req.user._id;
    extension.reviewedAt = new Date();
    extension.reviewNote = reviewNote;
    if (action === "approve") {
      if (!assignment.auditStartedAt || !assignment.dueAt) {
        fail("The audit must be started before an extension can be approved.", 409);
      }
      extension.approvedHours = safeNumber(
        req.body.approvedHours ?? extension.requestedHours,
        "Approved extension hours",
        { min: 0.25, max: 720 },
      );
      assignment.dueAt = addQualityShiftHours(assignment.dueAt, extension.approvedHours, {
        shiftStartTime: assignment.shiftStartTime,
        shiftEndTime: assignment.shiftEndTime,
      });
    }
    appendAssignmentActivity(assignment, `extension-${extension.status}`, req.user, reviewNote);
    await assignment.save();
    await notifyUsers(
      req,
      [assignment.employeeId],
      action === "approve"
        ? `Your extension for "${file.campaignName}" was approved. New deadline: ${assignment.dueAt.toLocaleString()}.`
        : `Your extension for "${file.campaignName}" was rejected: ${reviewNote}`,
    );
    res.json({ assignment });
  } catch (error) {
    next(error);
  }
};

export const listQualityTasks = async (req, res, next) => {
  try {
    const manager = isQualityManager(req.user);
    const managedEmployeeIds = manager ? await getManagedEmployeeIds(req.user) : null;
    const query = manager
      ? managedEmployeeIds === null
        ? {}
        : {
            $or: [
              { employeeId: { $in: managedEmployeeIds } },
              { assignedBy: req.user._id },
            ],
          }
      : {
          $or: [
            { employeeId: req.user._id },
            { assignedBy: req.user._id },
          ],
        };
    const tasks = await QualityTask.find(query)
      .populate("employeeId", "name username employeeCode designation")
      .populate("assignedBy", "name username email employeeCode")
      .populate("reviewedBy", "name username email employeeCode")
      .populate("pauseHistory.pausedBy", "name username email employeeCode")
      .populate("pauseHistory.resumedBy", "name username email employeeCode")
      .populate("fileId", "campaignName leadCount campaignKind")
      .populate("primaryOwnerId", "name username employeeCode")
      .sort("-assignedAt")
      .limit(1000)
      .lean();
    res.json(tasks);
  } catch (error) {
    next(error);
  }
};

export const createQualityTask = async (req, res, next) => {
  try {
    const manager = isQualityManager(req.user);
    if (!manager && !isQualityEmployee(req.user)) {
      fail("Only the Quality team can create tasks.", 403);
    }
    const title = String(req.body.title || "").trim();
    if (!title) fail("Task title is required.");
    const taskType = req.body.taskType || "ad-hoc";
    if (!["ad-hoc", "cross-check", "database-cross-check"].includes(taskType)) {
      fail("Choose a valid task type.");
    }
    if (!manager && taskType !== "ad-hoc") {
      fail("Quality Analysts can create ad-hoc tasks only.", 403);
    }
    if (!manager && req.body.fileId) {
      fail("Only Quality managers can link campaign files to tasks.", 403);
    }
    const employee = await assertQualityTaskEmployee(req.body.employeeId);
    let file = null;
    let primaryAssignment = null;
    let primaryOwnerId = null;
    if (req.body.fileId) {
      file = await QualityFile.findById(req.body.fileId);
      if (!file) fail("Campaign file not found.", 404);
      primaryAssignment = file.primaryAssignmentId
        ? await QualityAssignment.findById(file.primaryAssignmentId)
        : null;
      primaryOwnerId = primaryAssignment?.employeeId || null;
      if (primaryAssignment && !isAdmin(req.user)) {
        await assertEmployeeVisible(req.user, primaryAssignment.employeeId);
      }
      if (
        !primaryAssignment &&
        !isAdmin(req.user) &&
        String(file.uploadedBy) !== String(req.user._id)
      ) {
        fail("You can only create tasks for files uploaded by you or assigned to your team.", 403);
      }
    }
    if (taskType !== "ad-hoc" && !file) {
      fail("A campaign file is required for a cross-check task.");
    }
    if (taskType === "database-cross-check" && file?.campaignType !== "database") {
      fail("Database cross-check tasks must be linked to a Database campaign.");
    }
    if (
      taskType !== "ad-hoc" &&
      primaryOwnerId &&
      String(primaryOwnerId) === String(employee._id)
    ) {
      fail("Cross-check work must be assigned to someone other than the primary QA owner.");
    }
    if (
      taskType !== "ad-hoc" &&
      primaryAssignment &&
      await QualityTask.exists({
        primaryAssignmentId: primaryAssignment._id,
        employeeId: employee._id,
        status: { $ne: "cancelled" },
      })
    ) {
      fail("This analyst already has a cross-check task for the campaign's primary assignment.", 409);
    }
    const settings = await getSettings();
    let dueHours = req.body.dueHours === undefined || req.body.dueHours === ""
      ? null
      : safeNumber(req.body.dueHours, "Task TAT hours", { min: 0.25, max: 720 });
    if (dueHours === null && file && ["cross-check", "database-cross-check"].includes(taskType)) {
      dueHours =
        findQualityTATRule(
          settings.tatRules,
          file.campaignType,
          file.leadCount,
          file.campaignKind,
        )?.crossCheckHours ?? null;
    }
    const assignedAt = new Date();
    const task = await QualityTask.create({
      title,
      taskType,
      fileId: file?._id || null,
      primaryAssignmentId: primaryAssignment?._id || null,
      primaryOwnerId,
      employeeId: employee._id,
      assignedBy: req.user._id,
      assignedAt,
      dueAt: dueHours === null ? null : addQualityShiftHours(assignedAt, dueHours, {
        shiftStartTime: settings.shiftStartTime,
        shiftEndTime: settings.shiftEndTime,
      }),
      activity: [{ event: "assigned", actorId: req.user._id, at: assignedAt }],
    });
    await notifyUsers(req, [employee._id], `A Quality task was assigned to you: "${title}".`);
    res.status(201).json({ task });
  } catch (error) {
    next(error);
  }
};

export const startQualityTask = async (req, res, next) => {
  try {
    if (!isQualityEmployee(req.user)) fail("Only the assigned Quality Analyst can start this task.", 403);
    const task = await QualityTask.findById(req.params.taskId);
    if (!task) fail("Task not found.", 404);
    if (String(task.employeeId) !== String(req.user._id)) fail("This task is not assigned to you.", 403);
    if (!["assigned", "returned"].includes(task.status)) fail("Only assigned or returned tasks can be started.", 409);
    task.status = "in_progress";
    task.startedAt ||= new Date();
    task.activity.push({ event: "started", actorId: req.user._id, at: new Date() });
    await task.save();
    res.json({ task });
  } catch (error) {
    next(error);
  }
};

export const pauseQualityTask = async (req, res, next) => {
  try {
    if (!isQualityEmployee(req.user)) fail("Only the assigned Quality Analyst can pause this task.", 403);
    const task = await QualityTask.findById(req.params.taskId);
    if (!task) fail("Task not found.", 404);
    if (String(task.employeeId) !== String(req.user._id)) fail("This task is not assigned to you.", 403);
    if (task.status !== "in_progress") fail("Only an in-progress task can be paused.", 409);
    const reason = String(req.body.reason || "").trim();
    if (!reason) fail("A pause remark is required.");
    const pausedAt = new Date();
    task.status = "paused";
    task.pauseHistory.push({
      reason,
      pausedAt,
      pausedBy: req.user._id,
    });
    task.activity.push({ event: "paused", actorId: req.user._id, at: pausedAt, note: reason });
    await task.save();
    res.json({ task });
  } catch (error) {
    next(error);
  }
};

export const resumeQualityTask = async (req, res, next) => {
  try {
    if (!isQualityEmployee(req.user)) fail("Only the assigned Quality Analyst can resume this task.", 403);
    const task = await QualityTask.findById(req.params.taskId);
    if (!task) fail("Task not found.", 404);
    if (String(task.employeeId) !== String(req.user._id)) fail("This task is not assigned to you.", 403);
    if (task.status !== "paused") fail("Only a paused task can be resumed.", 409);
    const latestPause = task.pauseHistory.at(-1);
    if (!latestPause || latestPause.resumedAt) fail("This task has no open pause to resume.", 409);
    const resumedAt = new Date();
    const settings = await getSettings();
    const pausedShiftMinutes = calculateQualityShiftMinutes(
      latestPause.pausedAt,
      resumedAt,
      {
        shiftStartTime: settings.shiftStartTime,
        shiftEndTime: settings.shiftEndTime,
      },
    );
    if (task.dueAt && pausedShiftMinutes > 0) {
      task.dueAt = addQualityShiftHours(task.dueAt, pausedShiftMinutes / 60, {
        shiftStartTime: settings.shiftStartTime,
        shiftEndTime: settings.shiftEndTime,
      });
    }
    latestPause.resumedAt = resumedAt;
    latestPause.resumedBy = req.user._id;
    task.status = "in_progress";
    task.activity.push({
      event: "resumed",
      actorId: req.user._id,
      at: resumedAt,
      note: `Pause ended. Deadline extended by ${pausedShiftMinutes} shift minutes.`,
    });
    await task.save();
    res.json({ task, pausedShiftMinutes });
  } catch (error) {
    next(error);
  }
};

export const submitQualityTask = async (req, res, next) => {
  try {
    if (!isQualityEmployee(req.user)) fail("Only the assigned Quality Analyst can submit this task.", 403);
    const task = await QualityTask.findById(req.params.taskId);
    if (!task) fail("Task not found.", 404);
    if (String(task.employeeId) !== String(req.user._id)) fail("This task is not assigned to you.", 403);
    if (task.status !== "in_progress") fail("Start this task before submitting it.", 409);
    task.auditedLeadCount = safeNumber(req.body.auditedLeadCount ?? 0, "Audited lead count", { min: 0 });
    task.errorCount = safeNumber(req.body.errorCount ?? 0, "Error count", {
      min: 0,
      max: task.auditedLeadCount,
    });
    task.status = "submitted";
    task.submittedAt = new Date();
    task.reviewNote = "";
    task.reviewedBy = null;
    task.reviewedAt = null;
    task.completedAt = null;
    task.validated = false;
    task.activity.push({ event: "submitted", actorId: req.user._id, at: new Date() });
    await task.save();
    await notifyUsers(req, [task.assignedBy], `Quality task "${task.title}" was submitted for review.`);
    res.json({ task });
  } catch (error) {
    next(error);
  }
};

export const reviewQualityTask = async (req, res, next) => {
  try {
    const task = await QualityTask.findById(req.params.taskId);
    if (!task) fail("Task not found.", 404);
    if (String(task.assignedBy) !== String(req.user._id)) {
      fail("Only the person who assigned this task can review it.", 403);
    }
    if (task.status !== "submitted") fail("Only submitted tasks can be reviewed.", 409);
    const action = req.body.action;
    if (!["approve", "return"].includes(action)) fail("Choose approve or return.");
    const note = String(req.body.note || "").trim();
    if (action === "return" && !note) fail("A reason is required when returning a task.");
    const reviewedAt = new Date();
    task.status = action === "approve" ? "completed" : "returned";
    task.validated = action === "approve";
    task.completedAt = action === "approve" ? reviewedAt : null;
    task.reviewNote = note;
    task.reviewedBy = req.user._id;
    task.reviewedAt = reviewedAt;
    task.activity.push({
      event: action === "approve" ? "completed" : "returned",
      actorId: req.user._id,
      at: reviewedAt,
      note,
    });
    await task.save();
    await notifyUsers(
      req,
      [task.employeeId],
      action === "approve"
        ? `Quality task "${task.title}" was validated as complete.`
        : `Quality task "${task.title}" was returned: ${note}`,
    );
    res.json({ task });
  } catch (error) {
    next(error);
  }
};

export const listQualityIssues = async (req, res, next) => {
  try {
    const manager = isQualityManager(req.user);
    const managedEmployeeIds = manager ? await getManagedEmployeeIds(req.user) : null;
    const query = manager
      ? managedEmployeeIds === null
        ? {}
        : { employeeId: { $in: managedEmployeeIds } }
      : { employeeId: req.user._id };
    const issues = await QualityIssue.find(query)
      .populate("employeeId", "name username employeeCode designation")
      .populate("recordedBy", "name username")
      .populate("reviewedBy", "name username")
      .populate("fileId", "campaignName campaignKind")
      .sort("-createdAt")
      .limit(1000)
      .lean();
    res.json(issues);
  } catch (error) {
    next(error);
  }
};

export const createQualityIssue = async (req, res, next) => {
  try {
    const type = req.body.type;
    if (!["accuracy", "escalation"].includes(type)) fail("Choose accuracy or escalation.");
    const employee = await assertEmployeeVisible(req.user, req.body.employeeId);
    const escalationType = type === "escalation"
      ? String(req.body.escalationType || "none")
      : "none";
    if (!["minor", "major", "none"].includes(escalationType)) {
      fail("Choose minor, major, or no client escalation.");
    }
    const campaigns = Array.isArray(req.body.campaigns)
      ? req.body.campaigns
      : [];
    if (campaigns.length > 100) fail("Select no more than 100 campaigns at a time.");
    if (
      campaigns.some(
        (campaign) =>
          !campaign?.fileId || !mongoose.isValidObjectId(campaign.fileId),
      )
    ) {
      fail("Select valid related campaigns.");
    }
    const campaignIds = campaigns.map((campaign) => String(campaign.fileId));
    if (new Set(campaignIds).size !== campaignIds.length) {
      fail("A campaign can only be selected once.");
    }
    const entries = campaigns.length
      ? campaigns
      : [{
          fileId: req.body.fileId || "",
          assignmentId: req.body.assignmentId || "",
          leadCount: req.body.leadCount,
          errorCount: req.body.errorCount,
          description: req.body.description,
        }];
    const issueDocuments = [];
    for (const entry of entries) {
      const description = String(entry.description || req.body.description || "").trim();
      if (!description) fail("A description is required for every selected campaign.");
      let linkedAssignment = null;
      let linkedFile = null;
      if (entry.fileId) {
        if (!mongoose.isValidObjectId(entry.fileId)) fail("Select a valid campaign.");
        if (entry.assignmentId && !mongoose.isValidObjectId(entry.assignmentId)) {
          fail("Select a valid campaign assignment.");
        }
        linkedAssignment = entry.assignmentId
          ? await QualityAssignment.findById(entry.assignmentId)
              .select("_id fileId employeeId assignedLeadCount")
          : await QualityAssignment.findOne({
              fileId: entry.fileId,
              employeeId: employee._id,
            }).select("_id fileId employeeId assignedLeadCount");
        if (
          !linkedAssignment ||
          String(linkedAssignment.fileId) !== String(entry.fileId) ||
          String(linkedAssignment.employeeId) !== String(employee._id)
        ) {
          fail("The selected campaign has no assignment for this Quality employee.");
        }
        linkedFile = await QualityFile.findById(entry.fileId).select("leadCount");
        if (!linkedFile) fail("The selected campaign file no longer exists.", 404);
      }
      const leadCount = type === "accuracy"
        ? entry.leadCount !== undefined
          ? safeNumber(entry.leadCount, "Audited lead count", { min: 0 })
          : linkedAssignment
            ? linkedAssignment.assignedLeadCount ?? linkedFile?.leadCount ?? 0
            : 0
        : 0;
      const errorCount = type === "accuracy"
        ? safeNumber(entry.errorCount ?? 0, "Error count", { min: 0 })
        : 0;
      if (!Number.isInteger(leadCount) || !Number.isInteger(errorCount)) {
        fail("Audited leads and error counts must be whole numbers.");
      }
      if (errorCount > leadCount) fail("Error count cannot exceed audited lead count.");
      issueDocuments.push({
        type,
        escalationType,
        employeeId: employee._id,
        fileId: entry.fileId || undefined,
        assignmentId: linkedAssignment?._id || undefined,
        taskId: req.body.taskId || undefined,
        leadCount,
        errorCount,
        description,
        status: "pending",
        recordedBy: req.user._id,
      });
    }
    const issues = await QualityIssue.insertMany(issueDocuments);
    await notifyUsers(
      req,
      [employee._id],
      `${issues.length} ${type} item${issues.length === 1 ? "" : "s"} recorded for review.`,
    );
    res.status(201).json({ issue: issues[0], issues });
  } catch (error) {
    next(error);
  }
};

export const reviewQualityIssue = async (req, res, next) => {
  try {
    const issue = await QualityIssue.findById(req.params.issueId);
    if (!issue) fail("Quality issue not found.", 404);
    await assertEmployeeVisible(req.user, issue.employeeId);
    if (issue.status !== "pending") fail("This issue has already been reviewed.", 409);
    const action = req.body.action;
    if (!["confirm", "dismiss"].includes(action)) fail("Choose confirm or dismiss.");
    const note = String(req.body.note || "").trim();
    issue.status = action === "confirm" ? "confirmed" : "dismissed";
    issue.reviewedBy = req.user._id;
    issue.reviewedAt = new Date();
    issue.reviewNote = note;
    await issue.save();
    await notifyUsers(
      req,
      [issue.employeeId],
      action === "confirm"
        ? `A ${issue.type} item was confirmed and included in scoring.`
        : `A ${issue.type} item was dismissed and excluded from scoring.`,
    );
    res.json({ issue });
  } catch (error) {
    next(error);
  }
};

export const getQualitySettings = async (req, res, next) => {
  try {
    const settings = await getSettings();
    const feedbackResourceOptions = await User.find({
      department: "Operation",
      designation: {
        $in: [
          "Research Analyst",
          "Senior Research Analyst",
          "Lead Generation Executive",
          "Email Marketing Executive",
        ],
      },
    })
      .select("name username email employeeCode designation department")
      .sort("name");
    res.json({
      ...settings.toObject(),
      feedbackResourceOptions,
    });
  } catch (error) {
    next(error);
  }
};

export const updateQualitySettings = async (req, res, next) => {
  try {
    const input = req.body;
    const settings = await getSettings();
    const shiftStartTime = input.shiftStartTime === undefined
      ? settings.shiftStartTime
      : safeShiftTime(input.shiftStartTime, "Shift start time");
    const shiftEndTime = input.shiftEndTime === undefined
      ? settings.shiftEndTime
      : safeShiftTime(input.shiftEndTime, "Shift end time");
    if (shiftStartTime === shiftEndTime) {
      fail("Shift start and end times must be different.");
    }
    if (input.shiftStartTime !== undefined || input.shiftEndTime !== undefined) {
      settings.shiftStartTime = shiftStartTime;
      settings.shiftEndTime = shiftEndTime;
    }
    if (Array.isArray(input.tatRules)) {
      const rangesByType = new Map();
      const savedTatRules = [];
      for (const [index, rule] of input.tatRules.entries()) {
        if (!QUALITY_CAMPAIGN_TYPES.includes(rule.campaignType)) {
          fail(`TAT rule ${index + 1} has an invalid campaign type.`);
        }
        const campaignKind = rule.campaignKind || null;
        if (
          campaignKind &&
          !QUALITY_CAMPAIGN_KINDS_BY_TYPE[rule.campaignType]?.includes(campaignKind)
        ) {
          fail(`TAT rule ${index + 1} has a work type that does not match its campaign type.`);
        }
        const minLeads = safeNumber(rule.minLeads, `TAT rule ${index + 1} minimum leads`, { min: 1 });
        if (!Number.isInteger(minLeads)) fail(`TAT rule ${index + 1} minimum leads must be a whole number.`);
        let maxLeads = null;
        if (rule.maxLeads !== null && rule.maxLeads !== "" && rule.maxLeads !== undefined) {
          maxLeads = safeNumber(rule.maxLeads, `TAT rule ${index + 1} maximum leads`, { min: minLeads });
          if (!Number.isInteger(maxLeads)) fail(`TAT rule ${index + 1} maximum leads must be a whole number.`);
        }
        const hours = rule.hours === "" || rule.hours == null
          ? null
          : safeNumber(rule.hours, `TAT rule ${index + 1} hours`, { min: 0.25, max: 720 });
        if (hours == null && rule.campaignType !== "lead-generation") {
          fail(`TAT rule ${index + 1} needs an analyst TAT. Only Lead Generation rules may use a manual analyst TAT.`);
        }
        const crossCheckHours =
          rule.crossCheckHours === "" || rule.crossCheckHours == null
            ? null
            : safeNumber(rule.crossCheckHours, `TAT rule ${index + 1} Senior QA cross-check hours`, { min: 0, max: 720 });
        const rangeKey = `${rule.campaignType}:${campaignKind || "*"}`;
        if (!rangesByType.has(rangeKey)) rangesByType.set(rangeKey, []);
        rangesByType.get(rangeKey).push({ minLeads, maxLeads });
        savedTatRules.push({
          campaignType: rule.campaignType,
          campaignKind,
          minLeads,
          maxLeads,
          hours,
          crossCheckHours,
        });
      }
      for (const [rangeKey, ranges] of rangesByType) {
        ranges.sort((left, right) => left.minLeads - right.minLeads);
        for (let index = 1; index < ranges.length; index += 1) {
          const previous = ranges[index - 1];
          if (previous.maxLeads === null || ranges[index].minLeads <= previous.maxLeads) {
            fail(`${rangeKey.replace(":", " / ")} TAT lead ranges cannot overlap.`);
          }
        }
      }
      settings.tatRules = savedTatRules;
    }
    if (input.managerReviewMinutesUnder50 !== undefined) {
      settings.managerReviewMinutesUnder50 = safeNumber(
        input.managerReviewMinutesUnder50,
        "Manager review minutes",
        { min: 0, max: 1440 },
      );
    }
    if (input.feedbackScoring !== undefined) {
      settings.feedbackScoring = normalizeFeedbackScoring(input.feedbackScoring);
    }
    if (Array.isArray(input.feedbackMappings)) {
      const mappingIds = input.feedbackMappings.flatMap((mapping) => [
        mapping.qaEmployeeId,
        mapping.resourceEmployeeId,
      ]);
      if (
        mappingIds.some(
          (employeeId) => !mongoose.isValidObjectId(employeeId),
        )
      ) {
        fail("QA reporting mappings require valid Quality Analyst and Operation resource users.");
      }
      const users = await User.find({ _id: { $in: mappingIds } }).select(
        "_id designation department employeeCode",
      );
      const userById = new Map(
        users.map((user) => [String(user._id), user]),
      );
      const seenMappings = new Set();
      const seenResources = new Set();
      const savedMappings = [];
      for (const [index, mapping] of input.feedbackMappings.entries()) {
        const qa = userById.get(String(mapping.qaEmployeeId));
        const resource = userById.get(String(mapping.resourceEmployeeId));
        if (!qa || qa.designation !== QUALITY_ANALYST_DESIGNATION) {
          fail(`QA reporting mapping ${index + 1} requires a Quality Analyst.`);
        }
        if (
          !resource ||
          resource.department !== "Operation" ||
          ![
            "Research Analyst",
            "Senior Research Analyst",
            "Lead Generation Executive",
            "Email Marketing Executive",
          ].includes(resource.designation)
        ) {
          fail(`QA reporting mapping ${index + 1} requires an RA/LGE/EME Operation resource.`);
        }
        const key = `${String(qa._id)}:${String(resource._id)}`;
        if (seenMappings.has(key)) {
          fail(`QA reporting mapping ${index + 1} duplicates another assignment.`);
        }
        seenMappings.add(key);
        if (seenResources.has(String(resource._id))) {
          fail(`RA/LGE/EME resource ${resource.employeeCode || String(resource._id)} is already assigned to another Quality Analyst.`);
        }
        seenResources.add(String(resource._id));
        savedMappings.push({
          qaEmployeeId: qa._id,
          resourceEmployeeId: resource._id,
        });
      }
      settings.feedbackMappings = savedMappings;
      settings.feedbackMappingPolicyVersion = 1;
    }
    if (Array.isArray(input.designations)) {
      if (input.designations.length !== 2 ||
        !QA_DESIGNATIONS.every((designation) =>
          input.designations.some((item) => item.designation === designation),
        )) {
        fail("Settings must include Quality Analyst and Senior Quality Analyst.");
      }
      for (const config of input.designations) {
        const weightFields = [
          "kpiDeliveryPoints",
          "kpiAccuracyPoints",
          "kpiEscalationPoints",
          "kpiAdHocPoints",
          "kpiQualityOperationalImpactPoints",
          "kpiRaFeedbackPoints",
          "kpiLearningPoints",
          "kpiAttendancePoints",
          "kpiManagerPoints",
          "kpiErrorRatePoints",
          "kpiTeamMoralePoints",
        ];
        const incentiveWeightFields = [
          "incentiveDeliveryPoints",
          "incentiveAccuracyPoints",
          "incentiveEscalationPoints",
          "incentiveAdHocPoints",
          "incentiveAuditPoints",
          "incentiveAttendancePoints",
        ];
        let total = 0;
        weightFields.forEach((field) => {
          config[field] = safeNumber(config[field], `${config.designation} ${field}`, { min: 0, max: 100 });
          total += config[field];
        });
        if (Math.abs(total - 100) > 0.01) {
          fail(`${config.designation} KPI points must total 100 (currently ${round(total)}).`);
        }
        let incentiveTotal = 0;
        incentiveWeightFields.forEach((field) => {
          config[field] = safeNumber(
            config[field],
            `${config.designation} ${field}`,
            { min: 0, max: 100 },
          );
          incentiveTotal += config[field];
        });
        if (Math.abs(incentiveTotal - 100) > 0.01) {
          fail(`${config.designation} incentive KPI points must total 100 (currently ${round(incentiveTotal)}).`);
        }
        config.monthlyAuditTarget = safeNumber(
          config.monthlyAuditTarget,
          `${config.designation} monthly audit target`,
          { min: 0, max: 10000000 },
        );
        config.monthlyIncentiveAmount = safeNumber(
          config.monthlyIncentiveAmount,
          `${config.designation} incentive amount`,
          { min: 0, max: 100000000 },
        );
        config.incentiveMinimumPoints = safeNumber(
          config.incentiveMinimumPoints,
          `${config.designation} incentive minimum points`,
          { min: 0, max: 100 },
        );
        config.minimumTenureMonths = safeNumber(
          config.minimumTenureMonths,
          `${config.designation} minimum tenure`,
          { min: 3, max: 1200 },
        );
        if (!["lead-based", "error-tier"].includes(config.accuracyMethod)) {
          fail("Select a valid accuracy formula.");
        }
        if (!Array.isArray(config.accuracyTiers) || !config.accuracyTiers.length) {
          fail("At least one accuracy tier is required.");
        }
        config.accuracyTiers.forEach((tier) => {
          const errors = safeNumber(tier.errors, "Accuracy tier error count", { min: 0, max: 100000 });
          if (!Number.isInteger(errors)) fail("Accuracy tier error counts must be whole numbers.");
          safeNumber(tier.percentage, "Accuracy tier percentage", { min: 0, max: 100 });
        });
        if (new Set(config.accuracyTiers.map((tier) => Number(tier.errors))).size !== config.accuracyTiers.length) {
          fail(`${config.designation} accuracy tiers cannot repeat an error count.`);
        }
        if (!config.accuracyTiers.some((tier) => Number(tier.errors) === 0)) {
          fail(`${config.designation} accuracy tiers must define the zero-error score.`);
        }
        if (
          config.accuracyMethod === "error-tier" &&
          !config.accuracyTiers.some((tier) => Number(tier.errors) > 0)
        ) {
          fail(`${config.designation} error-tier formula must define at least one nonzero error count.`);
        }
      }
      settings.designations = input.designations;
    }
    settings.updatedBy = req.user._id;
    await settings.save();
    const feedbackResourceOptions = await User.find({
      department: "Operation",
      designation: {
        $in: [
          "Research Analyst",
          "Senior Research Analyst",
          "Lead Generation Executive",
          "Email Marketing Executive",
        ],
      },
    })
      .select("name username email employeeCode designation department")
      .sort("name");
    res.json({
      ...settings.toObject(),
      feedbackResourceOptions,
    });
  } catch (error) {
    next(error);
  }
};

const scoreEmployee = async (
  employee,
  month,
  year,
  allTeamUsers,
  settings,
  feedbackKpi = null,
  managerPoints = 0,
  learningPercentage = 100,
  teamSatisfactionPercentage = 0,
  engagementActivitiesPercentage = 0,
  reportingQualityChecklist = {},
) => {
  const periodStart = startOfMonth(month, year);
  const periodEnd = endOfMonth(month, year);
  const config = settings.designations.find((item) => item.designation === employee.designation);
  if (!config) fail(`No scoring settings configured for ${employee.designation}.`);
  const isSeniorQualityAnalyst =
    employee.designation === SENIOR_QUALITY_ANALYST_DESIGNATION;
  const [
    assignments,
    completedTasks,
    teamTasks,
    issues,
    attendance,
    seniorReviewedAssignments,
  ] = await Promise.all([
    QualityAssignment.find({
      employeeId: employee._id,
      assignedAt: { $gte: periodStart, $lt: periodEnd },
      status: { $nin: ["reassigned", "cancelled"] },
    }).populate("fileId", "campaignName leadCount"),
    QualityTask.find({
      employeeId: employee._id,
      assignedAt: { $gte: periodStart, $lt: periodEnd },
      status: "completed",
      validated: true,
    }),
    QualityTask.find({
      employeeId: { $in: allTeamUsers.map((user) => user._id) },
      assignedAt: { $gte: periodStart, $lt: periodEnd },
      status: "completed",
      validated: true,
    }).select("employeeId"),
    QualityIssue.find({
      employeeId: employee._id,
      createdAt: { $gte: periodStart, $lt: periodEnd },
      status: "confirmed",
    }),
    ProductivityAttendanceRecord.find({
      employeeId: employee._id,
      date: {
        $gte: monthDateString(month, year),
        $lt: nextMonthDateString(month, year),
      },
    }).select("status"),
    isSeniorQualityAnalyst
      ? QualityAssignment.find({
          seniorReviewerId: employee._id,
          seniorReviewedAt: { $gte: periodStart, $lt: periodEnd },
        }).populate("fileId", "leadCount")
      : Promise.resolve([]),
  ]);
  const approvedAssignments = assignments.filter((assignment) => assignment.status === "approved");
  const deliveryResult = calculateDeliveryPercentage(assignments);
  const deliveryPercentage = deliveryResult.percentage;
  const assignmentAuditLeadCount = isSeniorQualityAnalyst
    ? calculateSeniorReviewedLeadCount(seniorReviewedAssignments)
    : approvedAssignments.reduce(
        (total, assignment) => total + assignment.auditedLeadCount,
        0,
      );
  const auditLeadCount =
    assignmentAuditLeadCount +
    completedTasks.reduce((total, task) => total + task.auditedLeadCount, 0);
  const submittedErrors =
    approvedAssignments.reduce((total, assignment) => total + assignment.errorCount, 0) +
    completedTasks.reduce((total, task) => total + task.errorCount, 0);
  const confirmedIssueErrors = issues
    .filter((issue) => issue.type === "accuracy")
    .reduce((total, issue) => total + issue.errorCount, 0);
  const totalErrors = submittedErrors + confirmedIssueErrors;
  const accuracyPercentage = auditLeadCount
    ? Math.max(0, ((auditLeadCount - totalErrors) / auditLeadCount) * 100)
    : 0;
  const confirmedEscalations = issues.filter(
    (issue) => issue.type === "escalation" && issue.escalationType !== "none",
  );
  const minorEscalationCount = confirmedEscalations.filter(
    (issue) => !issue.escalationType || issue.escalationType === "minor",
  ).length;
  const majorEscalationCount = confirmedEscalations.filter(
    (issue) => issue.escalationType === "major",
  ).length;
  const escalationCount = confirmedEscalations.length;
  const escalationDeduction =
    minorEscalationCount * 5 + majorEscalationCount * 10;
  const taskCount = completedTasks.length;
  const teamTaskCounts = new Map();
  teamTasks.forEach((task) => {
    const employeeId = String(task.employeeId);
    teamTaskCounts.set(employeeId, (teamTaskCounts.get(employeeId) || 0) + 1);
  });
  const maxTeamTaskCount = Math.max(0, ...teamTaskCounts.values());
  const presentDays = attendance.reduce((total, row) => {
    if (row.status === "Present") return total + 1;
    if (row.status === "Half Day") return total + 0.5;
    return total;
  }, 0);
  const workingDays = attendance.filter((row) =>
    ["Present", "Absent", "Half Day"].includes(row.status),
  ).length;
  const attendancePercentage = workingDays ? (presentDays / workingDays) * 100 : 0;
  const pointResult = calculateQualityComponentPoints({
    config,
    deliveryPercentage,
    accuracyPercentage,
    totalErrors,
    escalationCount,
    minorEscalationCount,
    majorEscalationCount,
    completedTaskCount: taskCount,
    maxTeamTaskCount,
    auditedLeadCount: auditLeadCount,
    attendancePercentage,
    feedbackKpi,
    managerPoints,
    learningPercentage,
    teamSatisfactionPercentage,
    engagementActivitiesPercentage,
    reportingQualityChecklist,
  });
  const {
    scoredAccuracyPercentage,
    adhocPercentage,
    auditPercentage,
    errorRatePercentage,
    teamMoralePercentage,
    teamSatisfactionPercentage: scoredTeamSatisfactionPercentage,
    engagementActivitiesPercentage: scoredEngagementActivitiesPercentage,
    reportingQualityPercentage,
    reportingQualityChecklist: scoredReportingQualityChecklist,
    completedReportingQualityCriteria,
    totalReportingQualityCriteria,
    learningPercentage: scoredLearningPercentage,
    learningPoints,
    components,
    incentiveComponents,
    kpiPoints,
    incentivePoints,
    managerPoints: calculatedManagerPoints,
  } = pointResult;
  const dateOfJoining = employee.dateOfJoining ? new Date(employee.dateOfJoining) : null;
  const tenureMonths = dateOfJoining
    ? calculateCompletedTenureMonths(dateOfJoining, endOfMonth(month, year))
    : 0;
  const incentiveEligible =
    config.monthlyIncentiveAmount > 0 &&
    incentivePoints >= config.incentiveMinimumPoints &&
    tenureMonths >= config.minimumTenureMonths;
  const incentiveAmount = incentiveEligible
    ? round((config.monthlyIncentiveAmount * incentivePoints) / 100)
    : 0;
  return {
    employeeId: employee._id,
    employeeName: employee.name || employee.username || employee.email,
    employeeCode: employee.employeeCode || "",
    designation: employee.designation,
    month,
    year,
    metrics: {
      eligibleFiles: deliveryResult.eligibleFiles,
      onTimeFiles: deliveryResult.onTimeFiles,
      deliveryPercentage: round(deliveryPercentage),
      auditedLeads: auditLeadCount,
      confirmedErrors: totalErrors,
      accuracyPercentage: round(accuracyPercentage),
      scoredAccuracyPercentage: round(scoredAccuracyPercentage),
      confirmedEscalations: escalationCount,
      confirmedMinorEscalations: minorEscalationCount,
      confirmedMajorEscalations: majorEscalationCount,
      clientEscalationDeduction: escalationDeduction,
      completedAdHocTasks: taskCount,
      bestTeamAdHocCount: maxTeamTaskCount,
      auditTarget: config.monthlyAuditTarget,
      auditPercentage: round(auditPercentage),
      errorRatePercentage,
      teamMoralePercentage,
      teamSatisfactionPercentage: scoredTeamSatisfactionPercentage,
      engagementActivitiesPercentage: scoredEngagementActivitiesPercentage,
      reportingQualityPercentage,
      reportingQualityChecklist: scoredReportingQualityChecklist,
      completedReportingQualityCriteria,
      totalReportingQualityCriteria,
      attendanceDays: workingDays,
      presentDays,
      attendancePercentage: round(attendancePercentage),
      components,
      incentiveComponents,
      learningPercentage: scoredLearningPercentage,
      learningPoints,
      incentiveEligible,
      incentiveAmount,
    },
    formulaSnapshot: {
      ...config.toObject(),
      delivery: "On-time manager-approved primary assignments / all manager-approved primary assignments × delivery points.",
      accuracy: employee.designation === QUALITY_ANALYST_DESIGNATION
        ? "Monthly confirmed errors: 0=100%, 1=92%, 2=80%, 3=65%, 4=45%, 5=20%, 6 or more=0%; percentage × 15 KPI points and × 15 incentive points."
        : employee.designation === SENIOR_QUALITY_ANALYST_DESIGNATION &&
            config.accuracyMethod === "error-tier"
          ? "Configured confirmed-error tier percentage × 15 accuracy points for appraisal and incentive."
        : config.accuracyMethod === "lead-based"
          ? "(audited leads - confirmed errors) / audited leads × accuracy points."
          : "Configured confirmed-error tier percentage × accuracy points.",
      clientEscalation:
        employee.designation === QUALITY_ANALYST_DESIGNATION ||
        employee.designation === SENIOR_QUALITY_ANALYST_DESIGNATION
        ? "max(0, 10 - 5 × confirmed minor escalations - 10 × confirmed major escalations); no escalation has no deduction."
        : "Not scored for this designation.",
      adHocTasks: "validated completed tasks / highest validated completed task count in the team × ad-hoc points.",
      qualityOperationalImpact: employee.designation === QUALITY_ANALYST_DESIGNATION
        ? "Four equal checklist items: clarity of comments, proper RCA, completeness of fields, and correct error categorization. Each met item earns one quarter of the configured points."
        : "Not scored for this designation.",
      raFeedback: employee.designation === QUALITY_ANALYST_DESIGNATION
        ? "Monthly validated RA feedback tracker points / tracker maximum × configured RA feedback points; included in the appraisal KPI."
        : "Not scored for this designation.",
      errorRate: "Senior QA appraisal: 0% = full configured points; >0–2% = half; >2–4% = one quarter; >4% = 0. No audited leads = 0 points.",
      teamMorale: "Senior QA appraisal: average of the manager-entered team satisfaction survey and engagement activities percentages × configured points (50% each).",
      learning: "100% certification + improvements = full points; 80% certification only = 80%; 50% in progress = 60%; 25% partial = 50%; none = 0.",
      fileAuditing: "min(validated audited leads / monthly audit target, 100%) × audit points.",
      attendance: "attendance point awarded at 90% or higher.",
      incentive: "Configured monthly amount × incentive KPI points / 100; paid only when minimum points and tenure requirements are met.",
    },
    kpiPoints,
    incentivePoints,
    managerPoints: calculatedManagerPoints,
    incentiveAmount,
  };
};

export const getQualityScores = async (req, res, next) => {
  try {
    const month = safeNumber(req.query.month, "Month", { min: 1, max: 12 });
    const year = safeNumber(req.query.year, "Year", { min: 2000, max: 2100 });
    const users = isQualityManager(req.user)
      ? await getVisibleUsers(req.user)
      : [req.user];
    const settings = await getSettings();
    const results = [];
    for (const employee of users) {
      const feedbackKpi = employee.designation === QUALITY_ANALYST_DESIGNATION
        ? await getEmployeeFeedbackKpi(employee._id, month, year)
        : null;
      const existing = await QualityMonthlyScore.findOne({
        employeeId: employee._id,
        month,
        year,
      });
      const scoringVersion = getQualityScoringVersion(employee.designation);
      const finalizedMigrationVersion =
        employee.designation === QUALITY_ANALYST_DESIGNATION
          ? QUALITY_ANALYST_FINALIZED_MIGRATION_VERSION
          : scoringVersion;
      const recalculateFinalizedScore =
        [QUALITY_ANALYST_DESIGNATION, SENIOR_QUALITY_ANALYST_DESIGNATION].includes(
          employee.designation,
        ) &&
        existing?.finalized &&
        (existing.scoringVersion || 1) < finalizedMigrationVersion;
      if (existing?.finalized && !recalculateFinalizedScore) {
        const savedScore = existing.toObject();
        results.push({
          ...savedScore,
          metrics: {
            ...savedScore.metrics,
            feedbackKpi: Object.prototype.hasOwnProperty.call(
              savedScore.metrics,
              "feedbackKpi",
            )
              ? savedScore.metrics.feedbackKpi
              : feedbackKpi,
          },
          employeeName: employee.name || employee.username || employee.email,
          employeeCode: employee.employeeCode || "",
        });
        continue;
      }
      const calculated = await scoreEmployee(
        employee,
        month,
        year,
        users,
        settings,
        feedbackKpi,
        existing?.managerPoints ?? 0,
        getScoreLearningPercentage(employee.designation, existing),
        existing?.teamSatisfactionPercentage ?? 0,
        existing?.engagementActivitiesPercentage ?? 0,
        normalizeQualityReportingChecklist(
          existing?.reportingQualityChecklist,
        ),
      );
      calculated.metrics.feedbackKpi = feedbackKpi;
      const score = await QualityMonthlyScore.findOneAndUpdate(
        { employeeId: employee._id, month, year },
        {
          $set: {
            designation: employee.designation,
            metrics: calculated.metrics,
            formulaSnapshot: calculated.formulaSnapshot,
            kpiPoints: calculated.kpiPoints,
            incentivePoints: calculated.incentivePoints,
            incentiveAmount: calculated.incentiveAmount,
            scoringVersion,
            managerPoints: existing?.managerPoints ?? 0,
            learningPercentage: getScoreLearningPercentage(employee.designation, existing),
            teamSatisfactionPercentage:
              existing?.teamSatisfactionPercentage ?? 0,
            engagementActivitiesPercentage:
              existing?.engagementActivitiesPercentage ?? 0,
            reportingQualityChecklist: normalizeQualityReportingChecklist(
              existing?.reportingQualityChecklist,
            ),
            qualityOperationalImpactReviewed:
              existing?.qualityOperationalImpactReviewed ?? false,
          },
          $setOnInsert: { employeeId: employee._id, month, year },
        },
        { new: true, upsert: true, runValidators: true },
      );
      results.push({
        ...score.toObject(),
        employeeName: employee.name || employee.username || employee.email,
        employeeCode: employee.employeeCode || "",
      });
    }
    res.json(results);
  } catch (error) {
    next(error);
  }
};

export const finalizeQualityScore = async (req, res, next) => {
  try {
    const employee = await assertEmployeeVisible(req.user, req.params.employeeId);
    const month = safeNumber(req.body.month, "Month", { min: 1, max: 12 });
    const year = safeNumber(req.body.year, "Year", { min: 2000, max: 2100 });
    const existing = await QualityMonthlyScore.findOne({
      employeeId: employee._id,
      month,
      year,
    });
    if (existing?.finalized) fail("This monthly score has already been finalized.", 409);
    if (
      employee.designation === QUALITY_ANALYST_DESIGNATION &&
      !existing?.qualityOperationalImpactReviewed
    ) {
      fail("Save the QA reporting-quality checklist before finalizing the score.", 409);
    }
    const users = await getVisibleUsers(req.user);
    const settings = await getSettings();
    const calculated = await scoreEmployee(
      employee,
      month,
      year,
      users,
      settings,
      employee.designation === QUALITY_ANALYST_DESIGNATION
        ? await getEmployeeFeedbackKpi(employee._id, month, year)
        : null,
      existing?.managerPoints ?? 0,
      getScoreLearningPercentage(employee.designation, existing),
      existing?.teamSatisfactionPercentage ?? 0,
      existing?.engagementActivitiesPercentage ?? 0,
      normalizeQualityReportingChecklist(
        existing?.reportingQualityChecklist,
      ),
    );
    if (employee.designation === QUALITY_ANALYST_DESIGNATION) {
      calculated.metrics.feedbackKpi = await getEmployeeFeedbackKpi(employee._id, month, year);
    }
    const score = await QualityMonthlyScore.findOneAndUpdate(
      { employeeId: employee._id, month, year },
      {
        $set: {
          designation: employee.designation,
          metrics: calculated.metrics,
          formulaSnapshot: calculated.formulaSnapshot,
          kpiPoints: calculated.kpiPoints,
          incentivePoints: calculated.incentivePoints,
          incentiveAmount: calculated.incentiveAmount,
          scoringVersion: getQualityScoringVersion(employee.designation),
          managerPoints: calculated.managerPoints,
          learningPercentage: getScoreLearningPercentage(employee.designation, existing),
          teamSatisfactionPercentage:
            calculated.metrics.teamSatisfactionPercentage,
          engagementActivitiesPercentage:
            calculated.metrics.engagementActivitiesPercentage,
          reportingQualityChecklist: normalizeQualityReportingChecklist(
            existing?.reportingQualityChecklist,
          ),
          qualityOperationalImpactReviewed:
            existing?.qualityOperationalImpactReviewed ?? false,
          finalized: true,
          finalizedBy: req.user._id,
          finalizedAt: new Date(),
        },
        $setOnInsert: { employeeId: employee._id, month, year },
      },
      { new: true, upsert: true, runValidators: true },
    );
    res.json(score);
  } catch (error) {
    next(error);
  }
};

export const saveQualityManagerPoints = async (req, res, next) => {
  try {
    const employee = await assertEmployeeVisible(req.user, req.params.employeeId);
    if (
      !QA_DESIGNATIONS.includes(employee.designation)
    ) {
      fail("Manager points can only be assigned to Quality Analyst or Senior Quality Analyst users.");
    }
    const month = safeNumber(req.body.month, "Month", { min: 1, max: 12 });
    const year = safeNumber(req.body.year, "Year", { min: 2000, max: 2100 });
    const existing = await QualityMonthlyScore.findOne({
      employeeId: employee._id,
      month,
      year,
    });
    const settings = await getSettings();
    const config = settings.designations.find(
      (item) => item.designation === employee.designation,
    );
    if (!config) fail(`No scoring settings configured for ${employee.designation}.`);
    const managerPoints = safeNumber(req.body.managerPoints, "Manager points", {
      min: 0,
      max: config.kpiManagerPoints,
    });
    const learningPercentage = safeNumber(
      req.body.learningPercentage,
      "Learning percentage",
      { min: 0, max: 100 },
    );
    const allowedLearningPercentages =
      [0, 25, 50, 80, 100];
    if (!allowedLearningPercentages.includes(learningPercentage)) {
      fail("Select a valid learning and skill development level.");
    }
    const teamSatisfactionPercentage = safeNumber(
      req.body.teamSatisfactionPercentage ??
        existing?.teamSatisfactionPercentage ??
        0,
      "Team satisfaction percentage",
      { min: 0, max: 100 },
    );
    const engagementActivitiesPercentage = safeNumber(
      req.body.engagementActivitiesPercentage ??
        existing?.engagementActivitiesPercentage ??
        0,
      "Engagement activities percentage",
      { min: 0, max: 100 },
    );
    const reportingQualityChecklist =
      employee.designation === QUALITY_ANALYST_DESIGNATION
        ? validateQualityReportingChecklist(
            req.body.reportingQualityChecklist,
          )
        : normalizeQualityReportingChecklist(
            req.body.reportingQualityChecklist ??
              existing?.reportingQualityChecklist,
          );
    if (existing?.finalized) {
      fail("Finalized Quality scores cannot be changed.", 409);
    }
    const users = await getVisibleUsers(req.user);
    const feedbackKpi =
      employee.designation === QUALITY_ANALYST_DESIGNATION
        ? await getEmployeeFeedbackKpi(employee._id, month, year)
        : null;
    const calculated = await scoreEmployee(
      employee,
      month,
      year,
      users,
      settings,
      feedbackKpi,
      managerPoints,
      learningPercentage,
      teamSatisfactionPercentage,
      engagementActivitiesPercentage,
      reportingQualityChecklist,
    );
    if (employee.designation === QUALITY_ANALYST_DESIGNATION) {
      calculated.metrics.feedbackKpi = feedbackKpi;
    }
    const score = await QualityMonthlyScore.findOneAndUpdate(
      { employeeId: employee._id, month, year },
      {
        $set: {
          designation: employee.designation,
          metrics: calculated.metrics,
          formulaSnapshot: calculated.formulaSnapshot,
          kpiPoints: calculated.kpiPoints,
          incentivePoints: calculated.incentivePoints,
          incentiveAmount: calculated.incentiveAmount,
          scoringVersion: getQualityScoringVersion(employee.designation),
          managerPoints,
          learningPercentage,
          teamSatisfactionPercentage,
          engagementActivitiesPercentage,
          reportingQualityChecklist,
          qualityOperationalImpactReviewed:
            employee.designation === QUALITY_ANALYST_DESIGNATION
              ? true
              : existing?.qualityOperationalImpactReviewed ?? false,
        },
        $setOnInsert: { employeeId: employee._id, month, year },
      },
      { new: true, upsert: true, runValidators: true },
    );
    res.json(score);
  } catch (error) {
    next(error);
  }
};

export const qualityAccess = requireQualityAccess;
export const qualityManagerAccess = requireQualityManager;
export const qualityCampaignAssignmentAccess = requireQualityCampaignAssignmentAccess;
export const qualityCampaignMetadataAccess = requireQualityCampaignMetadataAccess;
