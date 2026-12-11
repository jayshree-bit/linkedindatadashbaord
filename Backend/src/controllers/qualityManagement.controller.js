import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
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
import QualitySettings from "../models/QualitySettings.js";
import QualityTask from "../models/QualityTask.js";
import User from "../models/User.js";
import { hasPermission } from "../utils/permissions.js";
import {
  addQualityShiftHours,
  calculateAssignmentAuditUploadDelayMinutes,
  calculateAssignmentDownloadDelayMinutes,
  calculateDeliveryPercentage,
  calculateQualityShiftMinutes,
  calculateQualityComponentPoints,
  calculateRAFeedbackKpi,
  findQualityTATRule,
  isAssignmentAuditUploadOnTime,
} from "../utils/qualityManagementScoring.js";

const QA_DESIGNATIONS = ["Quality Analyst", "Senior Quality Analyst"];
const QUALITY_MANAGER_DESIGNATION = "Assistant Manager – Quality";
const QUALITY_ANALYST_DESIGNATION = "Quality Analyst";
const SENIOR_QUALITY_ANALYST_DESIGNATION = "Senior Quality Analyst";
const RA_DESIGNATIONS = ["Research Analyst", "Senior Research Analyst"];
const STORAGE_DIR = path.resolve("uploads", "quality-management");

const fail = (message, status = 400) => {
  const error = new Error(message);
  error.status = status;
  throw error;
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
          $in: ["assigned", "in_progress", "paused", "submitted", "senior_review", "manager_review", "rework"],
        },
      }),
      QualityTask.countDocuments({
        ...assignmentFilter,
        status: { $in: ["assigned", "in_progress", "submitted"] },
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
    const qualityAnalysts = (await getVisibleUsers(req.user)).filter(
      (employee) => employee.designation === QUALITY_ANALYST_DESIGNATION,
    );
    const resourceQuery = { designation: { $in: RA_DESIGNATIONS } };
    if (!isAdmin(req.user)) resourceQuery.managerId = req.user._id;
    const researchResources = await User.find(resourceQuery)
      .select("name username email employeeCode designation managerId")
      .sort("name");
    res.json({ qualityAnalysts, researchResources });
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
    if (isQualityManager(req.user)) {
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
          .populate("submittedBy", "name username")
          .populate("reviewedBy", "name username")
          .sort("feedbackDate")
          .lean()
      : [];
    const entriesByTracker = new Map();
    entries.forEach((entry) => {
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
    if (!Array.isArray(req.body.assignedRaIds) || !req.body.assignedRaIds.length) {
      fail("Assign at least one Research Analyst resource for this month.");
    }
    const resourceIds = [...new Set(req.body.assignedRaIds.map(String))];
    if (resourceIds.some((resourceId) => !mongoose.isValidObjectId(resourceId))) {
      fail("Select valid Research Analyst resources.");
    }
    const resourceQuery = {
      _id: { $in: resourceIds },
      designation: { $in: RA_DESIGNATIONS },
    };
    if (!isAdmin(req.user)) resourceQuery.managerId = req.user._id;
    const resources = await User.find(resourceQuery).select("_id");
    if (resources.length !== resourceIds.length) {
      fail("Select only Research Analysts in your team.");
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
      const settings = await getSettings();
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
    const tracker = await QualityFeedbackTracker.findOne({
      _id: req.params.trackerId,
      employeeId: req.user._id,
    });
    if (!tracker) fail("Monthly feedback tracker not found.", 404);
    const resourceId = String(req.body.resourceId || "");
    if (!tracker.assignedRaIds.some((id) => String(id) === resourceId)) {
      fail("Select a Research Analyst assigned to your tracker.");
    }
    const feedback = String(req.body.feedback || "").trim();
    if (!feedback) fail("Feedback details are required.");
    if (req.body.communicatedVerbally !== true || req.body.documentedByEmail !== true) {
      fail("Feedback must be communicated verbally and documented by email.");
    }

    const dateText = String(req.body.feedbackDate || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) {
      fail("Feedback date must be a valid YYYY-MM-DD date.");
    }
    const [dateYear, dateMonth, dateDay] = dateText.split("-").map(Number);
    const feedbackDate = new Date(Date.UTC(dateYear, dateMonth - 1, dateDay));
    if (
      Number.isNaN(feedbackDate.getTime()) ||
      feedbackDate.toISOString().slice(0, 10) !== dateText ||
      dateYear !== tracker.year ||
      dateMonth !== tracker.month
    ) {
      fail("Feedback date must be a valid date in the selected month.");
    }
    const todayInIndia = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
    }).format(new Date());
    if (dateText > todayInIndia) {
      fail("Feedback date cannot be in the future.");
    }
    const settings = await getSettings();
    const cycle = dateDay <= settings.feedbackScoring.firstHalfThroughDay
      ? "first_half"
      : "second_half";
    const entry = await QualityFeedbackEntry.create({
      trackerId: tracker._id,
      employeeId: tracker.employeeId,
      resourceId,
      month: tracker.month,
      year: tracker.year,
      feedbackDate,
      cycle,
      feedback,
      communicatedVerbally: true,
      documentedByEmail: true,
      submittedBy: req.user._id,
    });
    await notifyUsers(
      req,
      [tracker.managerId],
      `${req.user.name || req.user.username || "Quality Analyst"} submitted RA feedback for manager validation.`,
    );
    res.status(201).json({ entry });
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
              { _id: { $in: assignedFileIds } },
            ],
          }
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
    res.json(files);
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
    if (!isQualityManager(req.user) && !isAdmin(req.user)) {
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
          value == null ? "" : typeof value === "object" ? JSON.stringify(value) : value;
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
      assignedLeadIndices: isQualityManager(req.user) ? uniqueAssignedLeadIndices : [],
      assignedLeadOwners: isQualityManager(req.user) ? assignedLeadOwners : [],
      defaultAssignedTo: isQualityManager(req.user) ? defaultAssignedTo : null,
      allRowsAssigned: isQualityManager(req.user) ? allRowsAssigned : false,
      hasMore: offset + pageRows.length < visibleLeadRows.length,
    });
  } catch (error) {
    next(error);
  }
};

export const uploadQualityFile = async (req, res, next) => {
  try {
    const { campaignName, campaignDate, campaignType, campaignKind, priority } = req.body;
    if (!req.file) fail("Choose an Excel campaign file to upload.");
    if (!String(campaignName || "").trim()) fail("Campaign name is required.");
    if (!["database", "day-to-day"].includes(campaignType)) fail("Choose a valid campaign type.");
    if (!["CD", "CDQA"].includes(campaignKind)) fail("Choose CD or CDQA.");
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

    const campaignKey = String(campaignName).trim().toLowerCase();
    const contentHash = crypto.createHash("sha256").update(req.file.buffer).digest("hex");
    const extension = path.extname(req.file.originalname).toLowerCase();
    const storageKey = `${crypto.randomUUID()}${extension}`;
    await fs.mkdir(STORAGE_DIR, { recursive: true });
    await fs.writeFile(path.join(STORAGE_DIR, storageKey), req.file.buffer, { flag: "wx" });

    let file;
    try {
      file = await QualityFile.create({
        campaignName: String(campaignName).trim(),
        campaignKey,
        campaignDate: parsedCampaignDate,
        campaignType,
        campaignKind,
        priority: priority || "normal",
        originalName: path.basename(req.file.originalname),
        storageKey,
        contentHash,
        size: req.file.size,
        leadCount,
        columnNames,
        uploadedBy: req.user._id,
      });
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

export const assignQualityFile = async (req, res, next) => {
  try {
    const file = await QualityFile.findById(req.params.fileId);
    if (!file) fail("Campaign file not found.", 404);
    const employee = await assertEmployeeVisible(req.user, req.body.employeeId);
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
    }).select("leadRowIndices assignedLeadCount");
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
    const tatRule = findQualityTATRule(settings.tatRules, file.campaignType, assignedLeadCount);
    const explicitHours = req.body.tatHours === undefined || req.body.tatHours === ""
      ? null
      : safeNumber(req.body.tatHours, "TAT hours", { min: 0.25, max: 720 });
    if (!tatRule && explicitHours === null) {
      fail(`No default TAT is configured for ${assignedLeadCount} leads. Add a matching TAT rule or enter a manual TAT.`);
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
    if (previousAssignment && !["approved", "reassigned", "cancelled"].includes(previousAssignment.status)) {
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
        dueAt: addQualityShiftHours(now, tatHours, shiftConfig),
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
      `Campaign "${file.campaignName}" (${assignedLeadCount} leads) was assigned to you. Upload the completed audit workbook for Senior QA review by ${assignment.dueAt.toLocaleString()}.`,
    );
    res.status(201).json({ assignment, file });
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
      .populate("fileId")
      .sort("-assignedAt")
      .limit(1000)
      .lean();
    res.json(
      assignments.map((assignment) => ({
        ...assignment,
        auditFileUploads: (assignment.auditFileUploads || []).map(
          ({ storageKey, ...upload }) => upload,
        ),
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
      })),
    );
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
    const assignedSeniorReviewer =
      isSeniorQualityEmployee(req.user) &&
      String(assignment.seniorReviewerId || "") === String(req.user._id);
    const unassignedSeniorReview =
      isSeniorQualityEmployee(req.user) &&
      !assignment.seniorReviewerId &&
      assignment.status === "senior_review";
    if (!isQualityManager(req.user) && !assignedSeniorReviewer && !unassignedSeniorReview) {
      fail("Only the manager or assigned Senior Quality Analyst can download this audit workbook.", 403);
    }
    await assertAssignmentAccess(req, assignment, file, {
      requireCurrent: false,
      allowSeniorReviewer: true,
    });
    const auditFile = assignment.auditFileUploads.at(-1);
    if (!auditFile) fail("No completed audit workbook has been uploaded.", 404);
    if (unassignedSeniorReview) {
      assignment.seniorReviewerId = req.user._id;
      appendAssignmentActivity(assignment, "senior-reviewer-assigned", req.user, "Reviewer claimed the uploaded workbook.");
      await assignment.save();
    }

    const resolvedPath = path.resolve(STORAGE_DIR, auditFile.storageKey);
    if (path.dirname(resolvedPath) !== STORAGE_DIR) fail("Invalid stored audit file path.", 500);
    const buffer = await fs.readFile(resolvedPath);
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${path.basename(auditFile.originalName).replace(/["\\]/g, "_")}"`,
    );
    res.send(buffer);
  } catch (error) {
    next(error);
  }
};

export const startQualityAssignment = async (req, res, next) => {
  try {
    if (!isQualityEmployee(req.user)) fail("Only the assigned Quality Analyst can start this work.", 403);
    const { assignment, file } = await getFileForCurrentAssignment(req.params.assignmentId);
    await assertAssignmentAccess(req, assignment, file);
    if (!["assigned", "rework"].includes(assignment.status)) {
      fail("Only assigned or returned work can be started.", 409);
    }
    if (String(assignment.lastDownloadedBy || "") !== String(req.user._id)) {
      fail("Download the assigned campaign file before starting the audit.", 409);
    }
    const now = new Date();
    assignment.auditStartedAt ||= now;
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

export const submitQualityAssignment = async (req, res, next) => {
  try {
    if (!isQualityEmployee(req.user)) fail("Only the assigned Quality Analyst can submit this work.", 403);
    const { assignment, file } = await getFileForCurrentAssignment(req.params.assignmentId);
    await assertAssignmentAccess(req, assignment, file);
    if (!req.file) fail("Upload the completed audit workbook before submitting this assignment.");
    if (assignment.status !== "in_progress") {
      fail("Start this assignment before submitting it.", 409);
    }
    let auditWorkbook;
    try {
      auditWorkbook = XLSX.read(req.file.buffer, { type: "buffer", cellDates: false });
    } catch {
      fail("The uploaded audit file is not a valid Excel workbook.");
    }
    if (!auditWorkbook.SheetNames[0]) {
      fail("The uploaded audit workbook does not contain a worksheet.");
    }
    const auditedLeadCount = safeNumber(req.body.auditedLeadCount, "Audited lead count", {
      min: 0,
      max: assignment.assignedLeadCount ?? file.leadCount,
    });
    const errorCount = safeNumber(req.body.errorCount ?? 0, "Error count", {
      min: 0,
      max: auditedLeadCount,
    });
    const originalName = path.basename(req.file.originalname);
    const extension = path.extname(originalName).toLowerCase();
    const storageKey = `${crypto.randomUUID()}${extension}`;
    await fs.mkdir(STORAGE_DIR, { recursive: true });
    const storedPath = path.resolve(STORAGE_DIR, storageKey);
    if (path.dirname(storedPath) !== STORAGE_DIR) fail("Invalid audit file path.", 500);
    await fs.writeFile(storedPath, req.file.buffer, { flag: "wx" });
    const submittedAt = new Date();
    assignment.auditFileUploads.push({
      storageKey,
      originalName,
      size: req.file.size,
      uploadedAt: submittedAt,
      uploadedBy: req.user._id,
    });
    assignment.auditedLeadCount = auditedLeadCount;
    assignment.errorCount = errorCount;
    assignment.submittedAt = submittedAt;
    assignment.managerReviewDueAt = null;
    assignment.managerReviewedAt = null;
    assignment.seniorReviewedAt = null;
    assignment.seniorReviewNote = "";
    assignment.status = "senior_review";
    assignment.reviewNote = "";
    appendAssignmentActivity(assignment, "audit-file-uploaded", req.user, originalName);
    appendAssignmentActivity(assignment, "sent-for-senior-review", req.user);
    file.status = "senior_review";
    try {
      await assignment.save();
    } catch (error) {
      await fs.unlink(storedPath).catch((unlinkError) => {
        if (unlinkError.code !== "ENOENT") throw unlinkError;
      });
      throw error;
    }
    await file.save();
    await notifyUsers(
      req,
      [assignment.seniorReviewerId],
      `The completed audit workbook for "${file.campaignName}" is ready for Senior QA review.`,
    );
    await notifyUsers(req, [assignment.assignedBy], `Work for "${file.campaignName}" was submitted for review.`);
    res.json({ assignment, file });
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
    const note = String(req.body.note || "").trim();
    if (action === "rework" && !note) fail("A reason is required when returning work for rework.");
    const now = new Date();
    assignment.status = action === "approve" ? "approved" : "rework";
    assignment.reviewNote = note;
    assignment.managerReviewedAt = now;
    if (action === "approve") assignment.approvedAt = now;
    appendAssignmentActivity(assignment, action === "approve" ? "approved" : "returned", req.user, note);
    file.status = action === "approve" ? "approved" : "rework";
    await Promise.all([assignment.save(), file.save()]);
    await notifyUsers(
      req,
      [assignment.employeeId],
      action === "approve"
        ? `Your work for "${file.campaignName}" was approved.`
        : `Your work for "${file.campaignName}" was returned for rework: ${note}`,
    );
    res.json({ assignment, file });
  } catch (error) {
    next(error);
  }
};

export const uploadAndAssignNewsletter = async (req, res, next) => {
  try {
    if (!isQualityManager(req.user) && !isSeniorQualityEmployee(req.user)) {
      fail("Only a Quality manager or Senior Quality Analyst can upload newsletter files.", 403);
    }
    if (!req.file) fail("Choose a Newsletter/Data Promotion Excel workbook.");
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
      workbook = XLSX.read(req.file.buffer, { type: "buffer", cellDates: false });
    } catch {
      fail("The uploaded Newsletter/Data Promotion file is not a valid Excel workbook.");
    }
    const sheetName = workbook.SheetNames[0];
    if (!sheetName) fail("The workbook does not contain a worksheet.");
    const matrix = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
      header: 1,
      blankrows: false,
      raw: true,
    });
    const columnNames = (matrix[0] || []).map(
      (value, index) => String(value || `Column ${index + 1}`).trim(),
    );
    const leadRows = matrix.slice(1).filter((row) =>
      Array.isArray(row) &&
      row.some((value) => value !== null && value !== undefined && String(value).trim() !== ""),
    );
    const originalName = path.basename(req.file.originalname);
    const extension = path.extname(originalName).toLowerCase();
    const storageKey = `${crypto.randomUUID()}${extension}`;
    await fs.mkdir(STORAGE_DIR, { recursive: true });
    const storedPath = path.resolve(STORAGE_DIR, storageKey);
    if (path.dirname(storedPath) !== STORAGE_DIR) fail("Invalid newsletter file path.", 500);
    await fs.writeFile(storedPath, req.file.buffer, { flag: "wx" });

    try {
      const handoff = await QualityNewsletterHandoff.create({
        recipientId: recipient._id,
        sentBy: req.user._id,
        title,
        campaignName: title,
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

export const listQualityNewsletterHandoffs = async (req, res, next) => {
  try {
    const month = req.query.month ? safeNumber(req.query.month, "Month", { min: 1, max: 12 }) : null;
    const year = req.query.year ? safeNumber(req.query.year, "Year", { min: 2000, max: 2100 }) : null;
    const query = {};
    if (month) query.month = month;
    if (year) query.year = year;
    if (isSeniorQualityEmployee(req.user) && !isQualityManager(req.user)) {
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
      isSeniorQualityEmployee(req.user) ||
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
          value == null ? "" : typeof value === "object" ? JSON.stringify(value) : value;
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
    if (assignment.status !== "senior_review") {
      fail("Only work awaiting Senior Quality Analyst review can be reviewed.", 409);
    }
    if (!assignment.seniorReviewerId) {
      assignment.seniorReviewerId = req.user._id;
      appendAssignmentActivity(assignment, "senior-reviewer-assigned", req.user, "Reviewer claimed the uploaded workbook.");
    }
    const note = String(req.body.note || "").trim();
    if (action === "rework" && !note) {
      fail("A reason is required when returning the workbook to the Quality Analyst.");
    }

    const now = new Date();
    assignment.seniorReviewedAt = now;
    assignment.seniorReviewNote = note;
    assignment.reviewNote = note;
    if (action === "approve") {
      assignment.status = "manager_review";
      assignment.managerReviewDueAt = assignment.managerReviewMinutes == null
        ? null
        : addQualityShiftHours( now, assignment.managerReviewMinutes / 60, {
          shiftStartTime: assignment.shiftStartTime,
          shiftEndTime: assignment.shiftEndTime,
        });
      assignment.managerReviewedAt = null;
      file.status = "manager_review";
      appendAssignmentActivity(assignment, "senior-approved", req.user, note);
    } else {
      assignment.status = "rework";
      assignment.managerReviewDueAt = null;
      file.status = "rework";
      appendAssignmentActivity(assignment, "senior-returned", req.user, note);
    }

    await Promise.all([assignment.save(), file.save()]);
    await notifyUsers(
      req,
      action === "approve" ? [assignment.assignedBy] : [assignment.employeeId],
      action === "approve"
        ? `Senior QA approved the workbook for "${file.campaignName}". It is ready for final manager approval.`
        : `Senior QA returned "${file.campaignName}" for rework: ${note}`,
    );
    res.json({ assignment, file });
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
      dueHours = findQualityTATRule(settings.tatRules, file.campaignType, file.leadCount)?.crossCheckHours ?? null;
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
    const description = String(req.body.description || "").trim();
    if (!description) fail("A description is required.");
    if (req.body.fileId) {
      const fileAssignment = await QualityAssignment.findOne({
        fileId: req.body.fileId,
        employeeId: employee._id,
      }).select("_id");
      if (!fileAssignment) {
        fail("The selected campaign has no assignment for this Quality employee.");
      }
    }
    const leadCount = type === "accuracy"
      ? safeNumber(req.body.leadCount ?? 0, "Audited lead count", { min: 0 })
      : 0;
    const errorCount = type === "accuracy"
      ? safeNumber(req.body.errorCount ?? 0, "Error count", { min: 0 })
      : 0;
    if (errorCount > leadCount) fail("Error count cannot exceed audited lead count.");
    const issue = await QualityIssue.create({
      type,
      employeeId: employee._id,
      fileId: req.body.fileId || undefined,
      assignmentId: req.body.assignmentId || undefined,
      taskId: req.body.taskId || undefined,
      leadCount,
      errorCount,
      description,
      status: "pending",
      recordedBy: req.user._id,
    });
    await notifyUsers(req, [employee._id], `A ${type} item was recorded for review.`);
    res.status(201).json({ issue });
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
    res.json(settings);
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
      for (const [index, rule] of input.tatRules.entries()) {
        if (!["database", "day-to-day"].includes(rule.campaignType)) fail(`TAT rule ${index + 1} has an invalid campaign type.`);
        const minLeads = safeNumber(rule.minLeads, `TAT rule ${index + 1} minimum leads`, { min: 1 });
        if (!Number.isInteger(minLeads)) fail(`TAT rule ${index + 1} minimum leads must be a whole number.`);
        let maxLeads = null;
        if (rule.maxLeads !== null && rule.maxLeads !== "" && rule.maxLeads !== undefined) {
          maxLeads = safeNumber(rule.maxLeads, `TAT rule ${index + 1} maximum leads`, { min: minLeads });
          if (!Number.isInteger(maxLeads)) fail(`TAT rule ${index + 1} maximum leads must be a whole number.`);
        }
        safeNumber(rule.hours, `TAT rule ${index + 1} hours`, { min: 0.25, max: 720 });
        if (!rangesByType.has(rule.campaignType)) rangesByType.set(rule.campaignType, []);
        rangesByType.get(rule.campaignType).push({ minLeads, maxLeads });
      }
      for (const [campaignType, ranges] of rangesByType) {
        ranges.sort((left, right) => left.minLeads - right.minLeads);
        for (let index = 1; index < ranges.length; index += 1) {
          const previous = ranges[index - 1];
          if (previous.maxLeads === null || ranges[index].minLeads <= previous.maxLeads) {
            fail(`${campaignType} TAT lead ranges cannot overlap.`);
          }
        }
      }
      settings.tatRules = input.tatRules;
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
    if (Array.isArray(input.designations)) {
      if (input.designations.length !== 2 ||
        !QA_DESIGNATIONS.every((designation) =>
          input.designations.some((item) => item.designation === designation),
        )) {
        fail("Settings must include Quality Analyst and Senior Quality Analyst.");
      }
      for (const config of input.designations) {
        const weightFields = [
          "deliveryPoints",
          "accuracyPoints",
          "escalationPoints",
          "adHocPoints",
          "auditPoints",
          "attendancePoints",
        ];
        let total = 0;
        weightFields.forEach((field) => {
          config[field] = safeNumber(config[field], `${config.designation} ${field}`, { min: 0, max: 100 });
          total += config[field];
        });
        if (Math.abs(total - 100) > 0.01) {
          fail(`${config.designation} KPI points must total 100 (currently ${round(total)}).`);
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
          { min: 0, max: 1200 },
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
    res.json(settings);
  } catch (error) {
    next(error);
  }
};

const scoreEmployee = async (employee, month, year, allTeamUsers, settings) => {
  const periodStart = startOfMonth(month, year);
  const periodEnd = endOfMonth(month, year);
  const config = settings.designations.find((item) => item.designation === employee.designation);
  if (!config) fail(`No scoring settings configured for ${employee.designation}.`);
  const [assignments, completedTasks, teamTasks, issues, attendance] = await Promise.all([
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
  ]);
  const approvedAssignments = assignments.filter((assignment) => assignment.status === "approved");
  const deliveryResult = calculateDeliveryPercentage(assignments);
  const deliveryPercentage = deliveryResult.percentage;
  const auditLeadCount =
    approvedAssignments.reduce((total, assignment) => total + assignment.auditedLeadCount, 0) +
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
  const escalationCount = issues.filter((issue) => issue.type === "escalation").length;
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
    completedTaskCount: taskCount,
    maxTeamTaskCount,
    auditedLeadCount: auditLeadCount,
    attendancePercentage,
  });
  const {
    scoredAccuracyPercentage,
    adhocPercentage,
    auditPercentage,
    components,
    kpiPoints,
  } = pointResult;
  const dateOfJoining = employee.dateOfJoining ? new Date(employee.dateOfJoining) : null;
  const tenureMonths = dateOfJoining
    ? Math.max(0, (year - dateOfJoining.getUTCFullYear()) * 12 + month - 1 - dateOfJoining.getUTCMonth())
    : 0;
  const incentiveEligible =
    config.monthlyIncentiveAmount > 0 &&
    kpiPoints >= config.incentiveMinimumPoints &&
    tenureMonths >= config.minimumTenureMonths;
  const incentiveAmount = incentiveEligible
    ? round((config.monthlyIncentiveAmount * kpiPoints) / 100)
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
      completedAdHocTasks: taskCount,
      bestTeamAdHocCount: maxTeamTaskCount,
      auditTarget: config.monthlyAuditTarget,
      auditPercentage: round(auditPercentage),
      attendanceDays: workingDays,
      presentDays,
      attendancePercentage: round(attendancePercentage),
      components,
      incentiveEligible,
      incentiveAmount,
    },
    formulaSnapshot: {
      ...config.toObject(),
      delivery: "On-time manager-approved primary assignments / all manager-approved primary assignments × delivery points.",
      accuracy: config.accuracyMethod === "lead-based"
        ? "(audited leads - confirmed errors) / audited leads × accuracy points."
        : "Configured confirmed-error tier percentage × accuracy points.",
      escalation: "max(0, escalation points - 3 × confirmed escalations).",
      adHocTasks: "validated completed tasks / highest validated completed task count in the team × ad-hoc points.",
      fileAuditing: "min(validated audited leads / monthly audit target, 100%) × audit points.",
      attendance: "attendance point awarded at 90% or higher.",
      incentive: "Configured monthly amount × KPI points / 100; paid only when minimum points and tenure requirements are met.",
    },
    kpiPoints,
    incentivePoints: kpiPoints,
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
      if (existing?.finalized) {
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
      const calculated = await scoreEmployee(employee, month, year, users, settings);
      calculated.metrics.feedbackKpi = feedbackKpi;
      if (employee.designation === QUALITY_ANALYST_DESIGNATION) {
        calculated.formulaSnapshot.raFeedback =
          "Standalone monthly score out of 10; displayed separately and excluded from the existing 100-point KPI and incentive amount.";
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
    const users = await getVisibleUsers(req.user);
    const settings = await getSettings();
    const calculated = await scoreEmployee(employee, month, year, users, settings);
    if (employee.designation === QUALITY_ANALYST_DESIGNATION) {
      calculated.metrics.feedbackKpi = await getEmployeeFeedbackKpi(employee._id, month, year);
      calculated.formulaSnapshot.raFeedback =
        "Standalone monthly score out of 10; displayed separately and excluded from the existing 100-point KPI and incentive amount.";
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

export const qualityAccess = requireQualityAccess;
export const qualityManagerAccess = requireQualityManager;
