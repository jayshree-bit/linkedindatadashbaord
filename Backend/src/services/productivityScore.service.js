import ProductivityMonthlyScore from "../models/ProductivityMonthlyScore.js";
import ProductivityPointSetting from "../models/ProductivityPointSetting.js";
import EmailPromotionImport from "../models/EmailPromotionImport.js";
import SmeAdhocTask from "../models/SmeAdhocTask.js";
import QualityCampaignHandoff from "../models/QualityCampaignHandoff.js";
import User from "../models/User.js";
import { getIstParts, getMonthlyOverview } from "./productivity.service.js";
import { calculateMonthlyScore, calculateTenure } from "../utils/productivityScore.js";
import {
  resolvePointSetting,
} from "../utils/productivityPointSettings.js";
import { getAttendanceDayUnits } from "../utils/attendance.js";
import { getMonthLifecycle } from "../utils/productivityReview.js";
import { isResearchDesignation } from "../utils/researchKpi.js";
import { isEmailMarketingDesignation } from "../utils/emailMarketing.js";
import {
  calculateSmeDeliveryPercentage,
  calculateSmeSupervision,
  isEligibleSmeTeamMember,
  isSmeDesignation,
} from "../utils/smeKpi.js";
import {
  calculateMonthlyIncentive,
  calculateIncentivePoints,
  getCompletedMonths,
} from "../utils/productivityIncentive.js";
import { getMonthlyQualityPercentages } from "./researchQuality.service.js";

const idOf = (value) => (value == null ? "" : String(value));

const getPointSettingsByEmployeeId = async (users) => {
  const designations = [...new Set(users.map((user) => user.designation).filter(Boolean))];
  const savedSettings = designations.length
    ? await ProductivityPointSetting.find({
        designation: { $in: designations },
      }).lean()
    : [];
  const settingsByDesignation = new Map(
    savedSettings.map((setting) => [setting.designation, setting]),
  );
  return new Map(
    users.map((user) => [
      idOf(user._id),
      resolvePointSetting(
        user.designation,
        settingsByDesignation.get(user.designation),
      ),
    ]),
  );
};

const getApplicablePointSetting = async (record) => {
  if (record.isFinalized) {
    return resolvePointSetting(record.designation, record.pointSetting);
  }
  const savedSetting = await ProductivityPointSetting.findOne({
    designation: record.designation,
  }).lean();
  const pointSetting = resolvePointSetting(record.designation, savedSetting);
  record.pointSetting = pointSetting;
  return pointSetting;
};

const getEmailPromotionCounts = async (users, month, year) => {
  const employees = users.filter((user) =>
    isEmailMarketingDesignation(user.designation),
  );
  if (!employees.length) return new Map();
  const rows = await EmailPromotionImport.aggregate([
    {
      $match: {
        employeeId: { $in: employees.map((user) => user._id) },
        month,
        year,
      },
    },
    {
      $group: {
        _id: "$employeeId",
        count: { $sum: "$rowCount" },
      },
    },
  ]);
  return new Map(
    rows.map((row) => [idOf(row._id), Number(row.count) || 0]),
  );
};

const getSmeMonthlyInputs = async (users, month, year) => {
  const smeUsers = users.filter((user) => isSmeDesignation(user.designation));
  const inputs = new Map(
    smeUsers.map((user) => [
      idOf(user._id),
      {
        employeeId: user._id,
        adhocTaskPoints: 0,
        adhocTaskCount: 0,
        completedTeamCount: 0,
        missedTargetCount: 0,
        supervisionPoints: 0,
        supervisionPercentage: null,
        deliveryKpiPoints: 0,
        deliveryIncentivePoints: 0,
        deliveryTaskCount: 0,
        deliveryOnTimeCount: 0,
      },
    ]),
  );
  if (!smeUsers.length) return inputs;

  const managerIds = [
    ...new Set(smeUsers.map((user) => idOf(user.managerId)).filter(Boolean)),
  ];
  const smeUserIds = smeUsers.map((user) => user._id);
  const [tasks, directReports, campaignHandoffs] = await Promise.all([
    SmeAdhocTask.aggregate([
      {
        $match: {
          employeeId: { $in: smeUserIds },
          month,
          year,
        },
      },
      {
        $group: {
          _id: "$employeeId",
          taskCount: { $sum: 1 },
          points: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$managerApproved", true] },
                    { $eq: ["$status", "On-time"] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]),
    managerIds.length
      ? User.find({
          managerId: { $in: managerIds },
          designation: { $in: ["Research Analyst", "Senior Research Analyst"] },
        })
          .select("_id managerId dateOfJoining")
          .lean()
      : [],
    QualityCampaignHandoff.find({
      uploadedBy: { $in: smeUserIds },
      month,
      year,
    })
      .select("uploadedBy onTime")
      .lean(),
  ]);
  for (const task of tasks) {
    const input = inputs.get(idOf(task._id));
    if (!input) continue;
    input.adhocTaskPoints = Math.min(Number(task.points) || 0, 8);
    input.adhocTaskCount = Number(task.taskCount) || 0;
  }
  const handoffsByEmployee = new Map();
  campaignHandoffs.forEach((handoff) => {
    const key = idOf(handoff.uploadedBy);
    if (!handoffsByEmployee.has(key)) handoffsByEmployee.set(key, []);
    handoffsByEmployee.get(key).push(handoff);
  });
  for (const input of inputs.values()) {
    const employeeHandoffs =
      handoffsByEmployee.get(idOf(input.employeeId)) || [];
    input.deliveryTaskCount = employeeHandoffs.length;
    input.deliveryOnTimeCount = employeeHandoffs.filter(
      (handoff) => handoff.onTime === true,
    ).length;
    const deliveryRatio =
      input.deliveryTaskCount > 0
        ? input.deliveryOnTimeCount / input.deliveryTaskCount
        : 0;
    input.deliveryKpiPoints =
      Math.round((deliveryRatio * 6 + Number.EPSILON) * 100) / 100;
    input.deliveryIncentivePoints =
      Math.round((deliveryRatio * 8 + Number.EPSILON) * 100) / 100;
  }

  const currentParts = getIstParts(new Date());
  const monthLifecycle = getMonthLifecycle(
    year,
    month,
    Number(currentParts.year),
    Number(currentParts.month),
  );
  if (monthLifecycle !== "completed" || !directReports.length) return inputs;

  const eligibleDirectReports = directReports.filter(
    (user) =>
      isEligibleSmeTeamMember(
        user.designation,
        getCompletedMonths(
          user.dateOfJoining,
          new Date(Date.UTC(year, month, 0)),
        ),
      ),
  );
  if (!eligibleDirectReports.length) return inputs;

  const completedScores = await ProductivityMonthlyScore.find({
    employeeId: { $in: eligibleDirectReports.map((user) => user._id) },
    month,
    year,
    isFinalized: true,
  })
    .select("employeeId monthlyTarget overallCDQA convertedProductivity cdqaCount")
    .lean();
  const eligibleReportIds = new Set(
    eligibleDirectReports.map((user) => idOf(user._id)),
  );
  const managerByReportId = new Map(
    eligibleDirectReports.map((user) => [
      idOf(user._id),
      idOf(user.managerId),
    ]),
  );
  const teamScoresByManager = new Map();
  for (const score of completedScores) {
    if (!eligibleReportIds.has(idOf(score.employeeId))) continue;
    const managerId = managerByReportId.get(idOf(score.employeeId));
    if (!managerId) continue;
    const reports = teamScoresByManager.get(managerId) || [];
    reports.push(score);
    teamScoresByManager.set(managerId, reports);
  }
  for (const sme of smeUsers) {
    const teamScores = teamScoresByManager.get(idOf(sme.managerId)) || [];
    if (teamScores.length) {
      Object.assign(inputs.get(idOf(sme._id)), calculateSmeSupervision(teamScores));
    }
  }
  return inputs;
};

const getScoreSnapshot = (
  user,
  report,
  month,
  year,
  existing = null,
  monthlyQualityPercentage = null,
  smeInputs = {},
  emailPromotionCount = 0,
  pointSetting = null,
) => {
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
      ? Math.min((presentDays / totalWorkingDays) * 100, 100)
      : null;
  const target = report.monthlyTarget == null ? null : Number(report.monthlyTarget);
  const promotionTarget = report.emailPromotionTarget == null
    ? null
    : Number(report.emailPromotionTarget);
  const promotionCount = Number(emailPromotionCount) || 0;
  const qualityPercentage = monthlyQualityPercentage;
  const qualityPoints = existing?.qualityPoints ?? 0;
  const managerPoints =
    existing?.managerPointsUpdatedAt == null && report.managerPoints != null
      ? Number(report.managerPoints)
      : existing?.managerPoints ?? 0;
  const learningPoints =
    existing?.managerPointsUpdatedAt == null && report.learningPoints != null
      ? Number(report.learningPoints)
      : existing?.learningPoints ?? 0;
  const isSme = isSmeDesignation(user.designation);
  const isEmailMarketing = isEmailMarketingDesignation(user.designation);
  const attendancePoints = isSme
    ? report.attendancePointEligible &&
      Number(report.attendancePercentage) >= 90
      ? 1
      : 0
    : isEmailMarketing
      ? Number(attendancePercentage) >= 90
        ? 1
        : 0
      : Number(report.attendanceBonus) || 0;
  const deliveryKpiPoints = isSme
    ? smeInputs.deliveryKpiPoints
    : Number(existing?.deliveryKpiPoints) || 0;
  const deliveryIncentivePoints = isSme
    ? smeInputs.deliveryIncentivePoints
    : Number(existing?.deliveryIncentivePoints) || 0;
  const overallCDQA =
    Number(report.overallCDQA ?? report.convertedProductivity) || 0;
  const score = calculateMonthlyScore({
    designation: user.designation,
    cdqaCount: overallCDQA,
    monthlyTarget: target,
    qualityPoints,
    attendancePoints,
    attendancePercentage,
    emailPromotionCount: promotionCount,
    emailPromotionTarget: promotionTarget,
    qualityPercentage,
    learningPoints,
    managerPoints,
    supervisionPoints: smeInputs.supervisionPoints,
    deliveryKpiPoints,
    adhocTaskPoints: smeInputs.adhocTaskPoints,
    pointSetting,
  });
  const totalScore = score.totalScore;
  const incentivePoints = calculateIncentivePoints({
    designation: user.designation,
    productivityPercentage: score.productivityPercentage,
    emailPromotionPercentage: score.emailPromotionPercentage,
    qualityPercentage,
    attendancePercentage,
    supervisionPercentage: smeInputs.supervisionPercentage,
    deliveryIncentivePoints,
    deliveryTaskCount: smeInputs.deliveryTaskCount,
    deliveryOnTimeCount: smeInputs.deliveryOnTimeCount,
    pointSetting,
  });
  const incentive = calculateMonthlyIncentive({
    designation: user.designation,
    dateOfJoining: user.dateOfJoining,
    finalPoints: incentivePoints.finalPoints,
    month,
    year,
  });
  const tenure = calculateTenure(
    user.dateOfJoining,
    new Date(Date.UTC(year, month, 0)),
  );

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
    emailPromotionTarget: promotionTarget,
    emailPromotionCount: promotionCount,
    emailPromotionPercentage: score.emailPromotionPercentage ?? null,
    dataPromotionPoints: score.dataPromotionPoints || 0,
    pointSetting: resolvePointSetting(user.designation, pointSetting),
    kpiBreakdown: score.kpiBreakdown,
    dailyTarget:
      report.dailyTarget == null ? null : Number(report.dailyTarget),
    netDays: report.netDays == null ? null : Number(report.netDays),
    cdqaCount: Number(report.cdqa) || 0,
    overallCDQA,
    convertedProductivity: overallCDQA,
    ...score,
    qualityPercentage,
    qualityPoints: score.qualityPoints,
    totalWorkingDays,
    presentDays,
    absentDays,
    paidLeaveDays: null,
    unpaidLeaveDays: null,
    lateCount: null,
    attendancePercentage,
    attendancePoints,
    ...incentivePoints,
    ...(isSme
      ? {
          supervisionPoints: score.supervisionPoints,
          supervisionPercentage: smeInputs.supervisionPercentage,
          supervisedTeamCount: smeInputs.completedTeamCount || 0,
          missedTeamTargetCount: smeInputs.missedTargetCount || 0,
          deliveryKpiPoints: score.deliveryKpiPoints,
          deliveryIncentivePoints,
          deliveryPercentage: calculateSmeDeliveryPercentage({
            deliveryKpiPoints: score.deliveryKpiPoints,
            deliveryIncentivePoints,
          }),
          adhocTaskPoints: score.adhocTaskPoints,
          adhocTaskCount: smeInputs.adhocTaskCount || 0,
          deliveryTaskCount: smeInputs.deliveryTaskCount || 0,
          deliveryOnTimeCount: smeInputs.deliveryOnTimeCount || 0,
        }
      : {}),
    attendanceApproved: report.approvalStatus === "Approved",
    attendanceApprovalStatus: report.approvalStatus || "Pending approval",
    managerPoints: score.managerPoints,
    learningPoints: score.learningPoints,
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

const persistLiveScore = async ({
  user,
  report,
  month,
  year,
  qualityPercentage,
  smeInputs = {},
  emailPromotionCount = 0,
  pointSetting = null,
}) => {
  const key = { employeeId: user._id, month, year };
  const existing = await ProductivityMonthlyScore.findOne(key);
  if (existing?.isFinalized) {
    const appliedPointSetting = resolvePointSetting(
      existing.designation,
      existing.pointSetting,
    );
    const overallCDQA =
      Number(report.overallCDQA ?? report.convertedProductivity) || 0;
    const isEmailMarketing = isEmailMarketingDesignation(existing.designation);
    const promotionTarget =
      isEmailMarketing && existing.emailPromotionTarget == null
        ? report.emailPromotionTarget
        : existing.emailPromotionTarget;
    const promotionCount =
      isEmailMarketing && existing.emailPromotionTarget == null
        ? emailPromotionCount
        : existing.emailPromotionCount;
    const score = calculateMonthlyScore({
      designation: existing.designation,
      cdqaCount: overallCDQA,
      monthlyTarget:
        existing.monthlyTarget == null ? null : Number(existing.monthlyTarget),
      emailPromotionCount: promotionCount,
      emailPromotionTarget: promotionTarget,
      qualityPoints: existing.qualityPoints,
      qualityPercentage: existing.qualityPercentage,
      attendancePoints: existing.attendancePoints,
      attendancePercentage: existing.attendancePercentage,
      learningPoints: existing.learningPoints,
      managerPoints: existing.managerPoints,
      supervisionPoints: smeInputs.supervisionPoints,
      deliveryKpiPoints: isSmeDesignation(existing.designation)
        ? smeInputs.deliveryKpiPoints
        : existing.deliveryKpiPoints,
      adhocTaskPoints: smeInputs.adhocTaskPoints,
      pointSetting: appliedPointSetting,
    });
    const totalScore = score.totalScore;
    const incentivePoints = calculateIncentivePoints({
      designation: existing.designation,
      productivityPercentage: score.productivityPercentage,
      emailPromotionPercentage: score.emailPromotionPercentage,
      qualityPercentage: existing.qualityPercentage,
      attendancePercentage: existing.attendancePercentage,
      supervisionPercentage: smeInputs.supervisionPercentage,
      deliveryIncentivePoints: isSmeDesignation(existing.designation)
        ? smeInputs.deliveryIncentivePoints
        : existing.deliveryIncentivePoints,
      pointSetting: appliedPointSetting,
    });
    Object.assign(existing, {
      overallCDQA,
      convertedProductivity: overallCDQA,
      productivityPercentage: score.productivityPercentage,
      productivityPoints: score.productivityPoints,
      qualityPoints: score.qualityPoints,
      emailPromotionTarget: promotionTarget,
      emailPromotionCount: promotionCount,
      emailPromotionPercentage: score.emailPromotionPercentage ?? null,
      dataPromotionPoints: score.dataPromotionPoints || 0,
      pointSetting: appliedPointSetting,
      kpiBreakdown: score.kpiBreakdown,
      totalScore,
      ...(isSmeDesignation(existing.designation)
        ? {
            supervisionPoints: score.supervisionPoints,
            supervisionPercentage: smeInputs.supervisionPercentage,
            supervisedTeamCount: smeInputs.completedTeamCount || 0,
            missedTeamTargetCount: smeInputs.missedTargetCount || 0,
            deliveryKpiPoints: score.deliveryKpiPoints,
            deliveryIncentivePoints: smeInputs.deliveryIncentivePoints,
            deliveryPercentage: calculateSmeDeliveryPercentage({
              deliveryKpiPoints: score.deliveryKpiPoints,
              deliveryIncentivePoints: smeInputs.deliveryIncentivePoints,
            }),
            adhocTaskPoints: score.adhocTaskPoints,
            adhocTaskCount: smeInputs.adhocTaskCount || 0,
            deliveryTaskCount: smeInputs.deliveryTaskCount || 0,
            deliveryOnTimeCount: smeInputs.deliveryOnTimeCount || 0,
          }
        : {}),
      ...incentivePoints,
      ...calculateMonthlyIncentive({
        designation: existing.designation,
        dateOfJoining: existing.dateOfJoining,
        finalPoints: incentivePoints.finalPoints,
        month,
        year,
      }),
    });
    await existing.save();
    return existing.toObject();
  }

  const snapshot = getScoreSnapshot(
    user,
    report,
    month,
    year,
    existing,
    qualityPercentage,
    smeInputs,
    emailPromotionCount,
    pointSetting,
  );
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
      Object.assign(
        latest,
        getScoreSnapshot(
          user,
          report,
          month,
          year,
          latest,
          qualityPercentage,
          smeInputs,
          emailPromotionCount,
          pointSetting,
        ),
      );
      await latest.save();
    }
    return latest.toObject();
  }
};

const ensureArchivedIncentive = async (record) => {
  const incentiveMonth = `${record.year}-${String(record.month).padStart(2, "0")}`;
  const pointSetting = resolvePointSetting(
    record.designation,
    record.pointSetting,
  );
  const incentivePoints = calculateIncentivePoints({
    designation: record.designation,
    productivityPercentage: record.productivityPercentage,
    emailPromotionPercentage: record.emailPromotionPercentage,
    qualityPercentage: record.qualityPercentage,
    attendancePercentage: record.attendancePercentage,
    supervisionPercentage: record.supervisionPercentage,
    deliveryIncentivePoints: record.deliveryIncentivePoints,
    pointSetting,
  });
  const incentive = calculateMonthlyIncentive({
    designation: record.designation,
    dateOfJoining: record.dateOfJoining,
    finalPoints: incentivePoints.finalPoints,
    month: record.month,
    year: record.year,
  });
  if (
    record.incentiveMonth === incentiveMonth &&
    record.finalPoints === incentive.finalPoints &&
    record.incentiveProductivityPoints ===
      incentivePoints.incentiveProductivityPoints &&
    record.incentiveDataPromotionPoints ===
      incentivePoints.incentiveDataPromotionPoints &&
    record.incentiveQualityPoints === incentivePoints.incentiveQualityPoints &&
    record.incentiveAttendancePoints ===
      incentivePoints.incentiveAttendancePoints &&
    record.incentiveAmount === incentive.incentiveAmount &&
    record.pointSetting
  ) {
    return record;
  }
  Object.assign(record, incentivePoints, incentive, {
    pointSetting,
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
  const smeInputsByEmployeeId = await getSmeMonthlyInputs(users, month, year);
  const emailPromotionCounts = await getEmailPromotionCounts(users, month, year);
  const pointSettingsByEmployeeId = await getPointSettingsByEmployeeId(users);
  const qualityByEmployeeId = await getMonthlyQualityPercentages(
    users,
    month,
    year,
    reports,
  );
  const records = [];
  for (const user of users) {
    const report = reports.get(idOf(user._id));
    if (!report) continue;
    records.push(
      await persistLiveScore({
        user,
        report,
        month,
        year,
        qualityPercentage: qualityByEmployeeId.get(idOf(user._id)) ?? null,
        smeInputs: smeInputsByEmployeeId.get(idOf(user._id)) || {},
        emailPromotionCount: emailPromotionCounts.get(idOf(user._id)) || 0,
        pointSetting: pointSettingsByEmployeeId.get(idOf(user._id)),
      }),
    );
  }
  return records;
};

export const refreshMonthlyAttendanceSnapshots = async ({
  users,
  month,
  year,
}) => {
  const reports = await getMonthlyReportsByEmployee(users, month, year);
  const pointSettingsByEmployeeId = await getPointSettingsByEmployeeId(users);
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
        ? Math.min((presentDays / totalWorkingDays) * 100, 100)
        : null;
    record.attendancePoints = Number(report.attendanceBonus) || 0;
    record.attendanceApproved = report.approvalStatus === "Approved";
    record.attendanceApprovalStatus =
      report.approvalStatus || "Pending approval";
    const pointSetting = record.isFinalized
      ? resolvePointSetting(record.designation, record.pointSetting)
      : pointSettingsByEmployeeId.get(idOf(user._id));
    record.pointSetting = pointSetting;
    const score = calculateMonthlyScore({
      designation: record.designation,
      cdqaCount:
        record.overallCDQA ??
        record.convertedProductivity ??
        record.cdqaCount,
      monthlyTarget: record.monthlyTarget,
      emailPromotionCount: record.emailPromotionCount,
      emailPromotionTarget: record.emailPromotionTarget,
      qualityPoints: record.qualityPoints,
      qualityPercentage: record.qualityPercentage,
      attendancePoints: record.attendancePoints,
      attendancePercentage: record.attendancePercentage,
      learningPoints: record.learningPoints,
      managerPoints: record.managerPoints,
      supervisionPoints: record.supervisionPoints,
      deliveryKpiPoints: record.deliveryKpiPoints,
      adhocTaskPoints: record.adhocTaskPoints,
      pointSetting,
    });
    record.totalScore = score.totalScore;
    record.kpiBreakdown = score.kpiBreakdown;
    record.attendancePoints = score.attendancePoints;
    record.productivityPoints = score.productivityPoints;
    record.dataPromotionPoints = score.dataPromotionPoints || 0;
    record.emailPromotionPercentage =
      score.emailPromotionPercentage ?? record.emailPromotionPercentage;
    const incentivePoints = calculateIncentivePoints({
      designation: record.designation,
      productivityPercentage: score.productivityPercentage,
      emailPromotionPercentage: score.emailPromotionPercentage,
      qualityPercentage: record.qualityPercentage,
      attendancePercentage: record.attendancePercentage,
      supervisionPercentage: record.supervisionPercentage,
      deliveryIncentivePoints: record.deliveryIncentivePoints,
      pointSetting,
    });
    Object.assign(record, incentivePoints, calculateMonthlyIncentive({
        designation: record.designation,
        dateOfJoining: record.dateOfJoining,
        finalPoints: incentivePoints.finalPoints,
        month,
        year,
      }));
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
  learningPoints = record.learningPoints,
  actorId,
}) => {
  record.managerPoints = managerPoints;
  record.learningPoints = learningPoints;
  record.managerPointsUpdatedBy = actorId;
  record.managerPointsUpdatedAt = new Date();
  const pointSetting = await getApplicablePointSetting(record);
  const score = calculateMonthlyScore({
    designation: record.designation,
    cdqaCount:
      record.overallCDQA ??
      record.convertedProductivity ??
      record.cdqaCount,
    monthlyTarget: record.monthlyTarget,
    emailPromotionCount: record.emailPromotionCount,
    emailPromotionTarget: record.emailPromotionTarget,
    qualityPoints: record.qualityPoints,
    qualityPercentage: record.qualityPercentage,
    attendancePoints: record.attendancePoints,
    attendancePercentage: record.attendancePercentage,
    learningPoints,
    managerPoints,
    supervisionPoints: record.supervisionPoints,
    deliveryKpiPoints: record.deliveryKpiPoints,
    adhocTaskPoints: record.adhocTaskPoints,
    pointSetting,
  });
  record.totalScore = score.totalScore;
  record.kpiBreakdown = score.kpiBreakdown;
  record.productivityPoints = score.productivityPoints;
  record.dataPromotionPoints = score.dataPromotionPoints || 0;
  record.emailPromotionPercentage =
    score.emailPromotionPercentage ?? record.emailPromotionPercentage;
  const incentivePoints = calculateIncentivePoints({
    designation: record.designation,
    productivityPercentage: score.productivityPercentage,
    emailPromotionPercentage: score.emailPromotionPercentage,
    qualityPercentage: record.qualityPercentage,
    attendancePercentage: record.attendancePercentage,
    supervisionPercentage: record.supervisionPercentage,
    deliveryIncentivePoints: record.deliveryIncentivePoints,
    pointSetting,
  });
  Object.assign(
    record,
    incentivePoints,
    calculateMonthlyIncentive({
      designation: record.designation,
      dateOfJoining: record.dateOfJoining,
      finalPoints: incentivePoints.finalPoints,
      month: record.month,
      year: record.year,
    }),
  );
  await record.save();
  return record;
};

export const updateSmeDeliveryPoints = async ({
  record,
  deliveryKpiPoints,
  deliveryIncentivePoints,
}) => {
  if (!isSmeDesignation(record.designation)) {
    const error = new Error("SME delivery points can only be set for SME employees.");
    error.status = 400;
    throw error;
  }
  record.deliveryKpiPoints = deliveryKpiPoints;
  record.deliveryIncentivePoints = deliveryIncentivePoints;
  record.deliveryPercentage = calculateSmeDeliveryPercentage({
    deliveryKpiPoints,
    deliveryIncentivePoints,
  });
  const pointSetting = await getApplicablePointSetting(record);
  const score = calculateMonthlyScore({
    designation: record.designation,
    cdqaCount:
      record.overallCDQA ??
      record.convertedProductivity ??
      record.cdqaCount,
    monthlyTarget: record.monthlyTarget,
    qualityPoints: record.qualityPoints,
    qualityPercentage: record.qualityPercentage,
    attendancePoints: record.attendancePoints,
    attendancePercentage: record.attendancePercentage,
    managerPoints: record.managerPoints,
    supervisionPoints: record.supervisionPoints,
    deliveryKpiPoints,
    adhocTaskPoints: record.adhocTaskPoints,
    pointSetting,
  });
  record.totalScore = score.totalScore;
  record.kpiBreakdown = score.kpiBreakdown;
  record.productivityPoints = score.productivityPoints;
  record.dataPromotionPoints = score.dataPromotionPoints || 0;
  record.emailPromotionPercentage =
    score.emailPromotionPercentage ?? record.emailPromotionPercentage;
  const incentivePoints = calculateIncentivePoints({
    designation: record.designation,
    productivityPercentage: record.productivityPercentage,
    qualityPercentage: record.qualityPercentage,
    attendancePercentage: record.attendancePercentage,
    supervisionPercentage: record.supervisionPercentage,
    deliveryIncentivePoints,
    pointSetting,
  });
  Object.assign(
    record,
    incentivePoints,
    calculateMonthlyIncentive({
      designation: record.designation,
      dateOfJoining: record.dateOfJoining,
      finalPoints: incentivePoints.finalPoints,
      month: record.month,
      year: record.year,
    }),
  );
  await record.save();
  return record;
};
