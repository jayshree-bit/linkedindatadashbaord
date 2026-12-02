import ProductivityMonthlyScore from "../models/ProductivityMonthlyScore.js";
import { getMonthlyOverview, getIstParts } from "./productivity.service.js";
import { calculateMonthlyScore, calculateTenure } from "../utils/productivityScore.js";

const idOf = (value) => (value == null ? "" : String(value));
const round = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

const currentIstDate = () => {
  const parts = getIstParts(new Date());
  return new Date(
    Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)),
  );
};

const getScoreSnapshot = (user, report, month, year, existing = null) => {
  const attendanceRows = report.dailyRows || [];
  const presentDays = attendanceRows.filter(
    (row) => row.attendanceStatus === "Present",
  ).length;
  const absentDays = attendanceRows.filter(
    (row) => row.attendanceStatus === "Absent",
  ).length;
  const observedWorkingDays = presentDays + absentDays;
  const totalWorkingDays =
    report.netDays != null && Number.isFinite(Number(report.netDays))
      ? Number(report.netDays)
      : observedWorkingDays;
  const attendancePercentage =
    totalWorkingDays > 0
      ? round(Math.min((presentDays / totalWorkingDays) * 100, 100))
      : null;
  const target = report.monthlyTarget == null ? null : Number(report.monthlyTarget);
  const qualityPercentage = existing?.qualityPercentage ?? 0;
  const qualityPoints = existing?.qualityPoints ?? 0;
  const managerPoints = existing?.managerPoints ?? 0;
  const attendancePoints = Number(report.attendanceBonus) || 0;
  const score = calculateMonthlyScore({
    cdqaCount: report.cdqa,
    monthlyTarget: target,
    qualityPoints,
    attendancePoints,
    managerPoints,
  });
  const tenure = calculateTenure(user.dateOfJoining, currentIstDate());

  return {
    employeeId: user._id,
    employeeName: user.name || user.username || user.email,
    employeeCode: user.employeeCode || "",
    department: user.department || "",
    designation: user.designation || "",
    dateOfJoining: user.dateOfJoining || null,
    tenureYears: tenure.years,
    tenureMonths: tenure.months,
    month,
    year,
    monthlyTarget: target,
    dailyTarget:
      report.dailyTarget == null ? null : Number(report.dailyTarget),
    netDays: report.netDays == null ? null : Number(report.netDays),
    cdqaCount: Number(report.cdqa) || 0,
    convertedProductivity: Number(report.convertedProductivity) || 0,
    ...score,
    qualityPercentage,
    qualityPoints,
    totalWorkingDays,
    presentDays,
    absentDays,
    paidLeaveDays: null,
    unpaidLeaveDays: null,
    lateCount: null,
    attendancePercentage,
    attendancePoints,
    attendanceApproved: report.approvalStatus === "Approved",
    attendanceApprovalStatus: report.approvalStatus || "Pending approval",
    managerPoints,
    totalScore: round(
      score.productivityPoints +
        qualityPoints +
        attendancePoints +
        managerPoints,
    ),
  };
};

const getMonthlyReportsByEmployee = async (users, month, year) => {
  const overview = await getMonthlyOverview({ users, month, year });
  return new Map(
    overview.employeeReports.map((report) => [report.employeeId, report]),
  );
};

const persistLiveScore = async ({ user, report, month, year }) => {
  const key = { employeeId: user._id, month, year };
  const existing = await ProductivityMonthlyScore.findOne(key);
  if (existing?.isFinalized) return existing.toObject();

  const snapshot = getScoreSnapshot(user, report, month, year, existing);
  if (existing) {
    Object.assign(existing, snapshot);
    await existing.save();
    return existing.toObject();
  }

  try {
    const created = await ProductivityMonthlyScore.create(snapshot);
    return created.toObject();
  } catch (error) {
    if (error.code !== 11000) throw error;
    const latest = await ProductivityMonthlyScore.findOne(key);
    if (!latest) throw error;
    if (!latest.isFinalized) {
      Object.assign(latest, getScoreSnapshot(user, report, month, year, latest));
      await latest.save();
    }
    return latest.toObject();
  }
};

export const refreshMonthlyProductivityScores = async ({
  users,
  month,
  year,
}) => {
  const reports = await getMonthlyReportsByEmployee(users, month, year);
  const records = [];
  for (const user of users) {
    const report = reports.get(idOf(user._id));
    if (!report) continue;
    records.push(await persistLiveScore({ user, report, month, year }));
  }
  return records;
};

export const getMonthlyProductivityScoreHistory = async ({
  users,
  year,
}) =>
  ProductivityMonthlyScore.find({
    employeeId: { $in: users.map((user) => user._id) },
    year,
    isFinalized: true,
  })
    .sort({ month: -1, employeeName: 1 })
    .lean();

export const finalizeMonthlyProductivityScores = async ({
  users,
  month,
  year,
  actorId,
}) => {
  const liveRecords = await refreshMonthlyProductivityScores({
    users,
    month,
    year,
  });
  const pendingAttendance = liveRecords.filter(
    (record) => !record.isFinalized && !record.attendanceApproved,
  );
  if (pendingAttendance.length) {
    const error = new Error(
      "Approve month-end attendance for each employee before archiving monthly scores.",
    );
    error.status = 400;
    throw error;
  }
  const finalizedAt = new Date();
  const records = [];
  for (const liveRecord of liveRecords) {
    if (liveRecord.isFinalized) {
      records.push(liveRecord);
      continue;
    }
    const record = await ProductivityMonthlyScore.findById(liveRecord._id);
    if (!record) {
      const error = new Error("Monthly score disappeared before it could be archived.");
      error.status = 409;
      throw error;
    }
    if (!record.isFinalized) {
      record.isFinalized = true;
      record.finalizedAt = finalizedAt;
      record.finalizedBy = actorId;
      record.archivedAt = finalizedAt;
      await record.save();
    }
    records.push(record.toObject());
  }
  return records;
};

export const updateMonthlyManagerPoints = async ({
  record,
  managerPoints,
  actorId,
}) => {
  record.managerPoints = managerPoints;
  record.managerPointsUpdatedBy = actorId;
  record.managerPointsUpdatedAt = new Date();
  record.totalScore = calculateMonthlyScore({
    cdqaCount: record.cdqaCount,
    monthlyTarget: record.monthlyTarget,
    qualityPoints: record.qualityPoints,
    attendancePoints: record.attendancePoints,
    managerPoints,
  }).totalScore;
  await record.save();
  return record;
};
