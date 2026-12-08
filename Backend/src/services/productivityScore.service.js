import ProductivityMonthlyScore from "../models/ProductivityMonthlyScore.js";
import { getMonthlyOverview, getIstParts } from "./productivity.service.js";
import { calculateMonthlyScore, calculateTenure } from "../utils/productivityScore.js";
import { getAttendanceDayUnits } from "../utils/attendance.js";
import { calculateMonthlyIncentive } from "../utils/productivityIncentive.js";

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
  const { presentDays, absentDays } = attendanceRows.reduce(
    (totals, row) => {
      const units = getAttendanceDayUnits(row.attendanceStatus);
      totals.presentDays += units.present;
      totals.absentDays += units.absent;
      return totals;
    },
    { presentDays: 0, absentDays: 0 },
  );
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
  const managerPoints =
    existing?.managerPointsUpdatedAt == null && report.managerPoints != null
      ? Number(report.managerPoints)
      : existing?.managerPoints ?? 0;
  const attendancePoints = Number(report.attendanceBonus) || 0;
  const overallCDQA =
    Number(report.overallCDQA ?? report.convertedProductivity) || 0;
  const score = calculateMonthlyScore({
    cdqaCount: overallCDQA,
    monthlyTarget: target,
    qualityPoints,
    attendancePoints,
    managerPoints,
  });
  const totalScore = round(
    score.productivityPoints +
      qualityPoints +
      attendancePoints +
      managerPoints,
  );
  const incentive = calculateMonthlyIncentive({
    designation: user.designation,
    dateOfJoining: user.dateOfJoining,
    finalPoints: totalScore,
    month,
    year,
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
    overallCDQA,
    convertedProductivity: overallCDQA,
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
    totalScore,
    ...incentive,
    incentiveArchivedAt: existing?.incentiveArchivedAt || null,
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
  if (existing?.isFinalized) {
    const overallCDQA =
      Number(report.overallCDQA ?? report.convertedProductivity) || 0;
    const score = calculateMonthlyScore({
      cdqaCount: overallCDQA,
      monthlyTarget:
        existing.monthlyTarget == null ? null : Number(existing.monthlyTarget),
      qualityPoints: existing.qualityPoints,
      attendancePoints: existing.attendancePoints,
      managerPoints: existing.managerPoints,
    });
    const totalScore = round(
      score.productivityPoints +
        Number(existing.qualityPoints || 0) +
        Number(existing.attendancePoints || 0) +
        Number(existing.managerPoints || 0),
    );
    Object.assign(existing, {
      overallCDQA,
      convertedProductivity: overallCDQA,
      productivityPercentage: score.productivityPercentage,
      productivityPoints: score.productivityPoints,
      totalScore,
      ...calculateMonthlyIncentive({
        designation: existing.designation,
        dateOfJoining: existing.dateOfJoining,
        finalPoints: totalScore,
        month,
        year,
      }),
    });
    await existing.save();
    return existing.toObject();
  }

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

const ensureArchivedIncentive = async (record) => {
  const incentiveMonth = `${record.year}-${String(record.month).padStart(2, "0")}`;
  if (record.incentiveMonth === incentiveMonth && record.finalPoints != null) {
    return record;
  }
  const incentive = calculateMonthlyIncentive({
    designation: record.designation,
    dateOfJoining: record.dateOfJoining,
    finalPoints: record.totalScore,
    month: record.month,
    year: record.year,
  });
  Object.assign(record, incentive, {
    incentiveArchivedAt:
      record.incentiveArchivedAt ||
      record.archivedAt ||
      record.finalizedAt ||
      record.updatedAt ||
      new Date(),
  });
  await record.save();
  return record;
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

export const refreshMonthlyAttendanceSnapshots = async ({
  users,
  month,
  year,
}) => {
  const reports = await getMonthlyReportsByEmployee(users, month, year);
  const records = [];
  for (const user of users) {
    const report = reports.get(idOf(user._id));
    if (!report) continue;

    const record = await ProductivityMonthlyScore.findOne({
      employeeId: user._id,
      month,
      year,
    });
    if (!record) continue;

    const attendanceRows = report.dailyRows || [];
    const { presentDays, absentDays } = attendanceRows.reduce(
      (totals, row) => {
        const units = getAttendanceDayUnits(row.attendanceStatus);
        totals.presentDays += units.present;
        totals.absentDays += units.absent;
        return totals;
      },
      { presentDays: 0, absentDays: 0 },
    );
    const observedWorkingDays = presentDays + absentDays;
    const totalWorkingDays =
      report.netDays != null && Number.isFinite(Number(report.netDays))
        ? Number(report.netDays)
        : observedWorkingDays;

    record.totalWorkingDays = totalWorkingDays;
    record.presentDays = presentDays;
    record.absentDays = absentDays;
    record.attendancePercentage =
      totalWorkingDays > 0
        ? round(Math.min((presentDays / totalWorkingDays) * 100, 100))
        : null;
    record.attendancePoints = Number(report.attendanceBonus) || 0;
    record.attendanceApproved = report.approvalStatus === "Approved";
    record.attendanceApprovalStatus =
      report.approvalStatus || "Pending approval";
    record.totalScore = round(
      record.productivityPoints +
        record.qualityPoints +
        record.attendancePoints +
        record.managerPoints,
    );
    await record.save();
    records.push(record.toObject());
  }
  return records;
};

export const getMonthlyProductivityScoreHistory = async ({
  users,
  year,
}) => {
  const records = await ProductivityMonthlyScore.find({
    employeeId: { $in: users.map((user) => user._id) },
    year,
    isFinalized: true,
  })
    .sort({ month: -1, employeeName: 1 });
  for (const record of records) {
    await ensureArchivedIncentive(record);
  }
  return records.map((record) => record.toObject());
};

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
      record.incentiveArchivedAt = finalizedAt;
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
    cdqaCount:
      record.overallCDQA ??
      record.convertedProductivity ??
      record.cdqaCount,
    monthlyTarget: record.monthlyTarget,
    qualityPoints: record.qualityPoints,
    attendancePoints: record.attendancePoints,
    managerPoints,
  }).totalScore;
  await record.save();
  return record;
};
