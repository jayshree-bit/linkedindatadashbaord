import User from "../models/User.js";
import ProductivityTarget from "../models/ProductivityTarget.js";
import ProductivityMonthlyApproval from "../models/ProductivityMonthlyApproval.js";
import ProductivityMonthlyAdjustment from "../models/ProductivityMonthlyAdjustment.js";
import ProductivityAttendanceRecord from "../models/ProductivityAttendanceRecord.js";
import Cdqa from "../models/Cdqa.js";
import Cd from "../models/Cd.js";
import Abm from "../models/Abm.js";
import {
  IST_OFFSET_MINUTES,
  SHIFT_END_MINUTES,
  SHIFT_START_MINUTES,
  getIstParts,
  getShiftDate,
} from "../utils/shiftDate.js";
import { getAppliedAdjustmentCount } from "../utils/productivityAdjustments.js";
import {
  getAttendanceDayUnits,
  getAttendanceStatus,
} from "../utils/attendance.js";
import { getMonthLifecycle } from "../utils/productivityReview.js";
import { getIstCalendarMonthRange } from "../utils/recordUpdates.js";
import { isResearchKpiDesignation } from "../utils/researchKpi.js";
import { isEmailMarketingDesignation } from "../utils/emailMarketing.js";

export { getIstParts, getShiftDate } from "../utils/shiftDate.js";
const SOURCE_MODELS = [
  { key: "cdqa", Model: Cdqa, identityFields: ["emailAddress", "linkedinProfileLink"] },
  { key: "cd", Model: Cd, identityFields: ["emailAddress", "linkedinProfileLink"] },
  { key: "abm", Model: Abm, identityFields: ["companyNameKey", "domainKey"] },
];

const round = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
const normalize = (value) => String(value || "").trim().toLowerCase();
const idOf = (value) => (value == null ? "" : String(value));

const dateKey = (year, month, day) =>
  `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

export const shiftDateNow = (now = new Date()) => {
  const parts = getIstParts(now);
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  const date = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)));
  const active = minutes >= SHIFT_START_MINUTES || minutes <= SHIFT_END_MINUTES;
  if (minutes <= SHIFT_END_MINUTES) date.setUTCDate(date.getUTCDate() - 1);
  return {
    date: dateKey(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()),
    active,
  };
};

const istWallClockToUtc = (year, month, day, hour, minute) =>
  new Date(Date.UTC(year, month - 1, day, hour, minute) - IST_OFFSET_MINUTES * 60 * 1000);

export const getMonthShiftRange = (year, month) => ({
  start: istWallClockToUtc(year, month, 1, 18, 30),
  end: istWallClockToUtc(year, month + 1, 1, 5, 1),
});

const buildIdentityMaps = (users) => {
  const byId = new Map();
  const byName = new Map();
  const byCode = new Map();
  const append = (map, key, user) => {
    const value = normalize(key);
    if (!value) return;
    const matches = map.get(value) || [];
    matches.push(user);
    map.set(value, matches);
  };

  users.forEach((user) => {
    byId.set(idOf(user._id), user);
    [user.name, user.username, user.email].forEach((value) => append(byName, value, user));
    append(byCode, user.employeeCode, user);
  });
  return { byId, byName, byCode };
};

const resolveOwner = (record, identityMaps) => {
  const linkedUserId = idOf(record.uploadedBy);
  if (linkedUserId) return identityMaps.byId.get(linkedUserId) || null;

  const uploadedName = normalize(record.uploadedByName);
  if (uploadedName) {
    const matches = identityMaps.byName.get(uploadedName) || [];
    if (matches.length === 1) return matches[0];
  }

  const employeeCode = normalize(record.employeeCode);
  const matches = identityMaps.byCode.get(employeeCode) || [];
  return employeeCode && matches.length === 1 ? matches[0] : null;
};

const collectUploadsFromDatabase = async (users, range) => {
  const counts = new Map();
  if (!users.length) return counts;

  const identityMaps = buildIdentityMaps(users);
  const userIds = users.map((user) => user._id);
  const names = [...new Set(users.flatMap((user) => [user.name, user.username, user.email]).filter(Boolean))];
  const codes = [...new Set(users.map((user) => user.employeeCode).filter(Boolean))];
  const seenLeadIdentities = new Set();
  const seenAbmIdentities = new Set();

  for (const { key, Model, identityFields } of SOURCE_MODELS) {
    const legacyConditions = [];
    if (names.length) legacyConditions.push({ uploadedByName: { $in: names } });
    if (codes.length) {
      legacyConditions.push({ employeeCode: { $in: codes } });
    }
    const query = {
      createdAt: { $gte: range.start, $lt: range.end },
      $or: [{ uploadedBy: { $in: userIds } }, ...legacyConditions],
    };
    const fields = [
      "createdAt",
      "uploadedBy",
      "uploadedByName",
      "employeeCode",
      ...identityFields,
      "companyName",
      "domain",
    ];
    const seenIdentities =
      key === "abm" ? seenAbmIdentities : seenLeadIdentities;
    const cursor = Model.find(query)
      .select(fields.join(" "))
      .sort({ createdAt: 1, _id: 1 })
      .lean()
      .cursor();

    for await (const record of cursor) {
      const owner = resolveOwner(record, identityMaps);
      if (!owner) continue;

      const shiftDate = getShiftDate(record.createdAt);
      if (!shiftDate) continue;

      const identityValues = identityFields
        .map((field) => {
          const value =
            record[field] ||
            (field === "companyNameKey"
              ? record.companyName
              : field === "domainKey"
                ? record.domain
                : "");
          const normalized = normalize(value);
          return normalized ? `${field}:${normalized}` : "";
        })
        .filter(Boolean);
      if (identityValues.some((value) => seenIdentities.has(value))) continue;
      identityValues.forEach((value) => seenIdentities.add(value));

      const ownerId = idOf(owner._id);
      const employeeCounts = counts.get(ownerId) || new Map();
      const dailyCounts = employeeCounts.get(shiftDate) || { cdqa: 0, cd: 0, abm: 0 };
      dailyCounts[key] += 1;
      employeeCounts.set(shiftDate, dailyCounts);
      counts.set(ownerId, employeeCounts);
    }
  }

  return counts;
};

const uploadCollectionsInFlight = new Map();

const collectUploads = async (users, range) => {
  const key = JSON.stringify([
    range.start.getTime(),
    range.end.getTime(),
    users.map((user) => [
      idOf(user._id),
      user.name || "",
      user.username || "",
      user.email || "",
      user.employeeCode || "",
    ]),
  ]);
  const pending = uploadCollectionsInFlight.get(key);
  if (pending) return pending;

  const collection = collectUploadsFromDatabase(users, range);
  uploadCollectionsInFlight.set(key, collection);
  try {
    return await collection;
  } finally {
    if (uploadCollectionsInFlight.get(key) === collection) {
      uploadCollectionsInFlight.delete(key);
    }
  }
};

const getTargetMap = async (users, month, year) => {
  const targets = await ProductivityTarget.find({
    employeeId: { $in: users.map((user) => user._id) },
    month,
    year,
  }).lean();
  return new Map(targets.map((target) => [idOf(target.employeeId), target]));
};

export const getConversionBreakdown = ({ cdqa = 0, cd = 0, abm = 0 } = {}) => {
  const cdqaConverted = round(Number(cdqa) || 0);
  const cdConverted = round((Number(cd) || 0) / 2.5);
  const abmConverted = round((Number(abm) || 0) / 10);
  return {
    cdqaConverted,
    cdConverted,
    abmConverted,
    totalConverted: round(cdqaConverted + cdConverted + abmConverted),
  };
};

export const getOverallCdqa = ({
  cdqaConverted = 0,
  cdConverted = 0,
  abmConverted = 0,
  adjustmentCount = 0,
} = {}) =>
  round(
    (Number(cdqaConverted) || 0) +
      (Number(cdConverted) || 0) +
      (Number(abmConverted) || 0) +
      (Number(adjustmentCount) || 0),
  );

const buildEmployeeReport = (
  user,
  target,
  dailyCounts,
  month,
  year,
  currentShift,
  approval,
  importedAttendance,
  adjustmentCount = 0,
) => {
  const numberOfDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const dailyTarget = target?.dailyTarget || 0;
  const dailyRows = [];
  let actual = 0;

  for (let day = 1; day <= numberOfDays; day += 1) {
    const date = dateKey(year, month, day);
    const counts = dailyCounts?.get(date) || { cdqa: 0, cd: 0, abm: 0 };
    const conversions = getConversionBreakdown(counts);
    const productivity = conversions.totalConverted;
    actual += productivity;

    let status = "No target";
    if (dailyTarget > 0) {
      if (date > currentShift.date) status = "Upcoming";
      else if (productivity >= dailyTarget) status = "Achieved";
      else if (date === currentShift.date && currentShift.active) {
        status = productivity > 0 ? "In progress" : "Pending";
      } else if (date === currentShift.date) status = "Upcoming";
      else status = "Missed";
    }

    dailyRows.push({
      date,
      cdqa: counts.cdqa,
      cd: counts.cd,
      abm: counts.abm,
      ...conversions,
      actual: productivity,
      attendanceStatus:
        importedAttendance?.get(date) ||
        getAttendanceStatus(date, counts, currentShift),
      dailyTarget,
      achievementPercentage: dailyTarget ? round((productivity / dailyTarget) * 100) : null,
      remainingTarget: dailyTarget ? round(dailyTarget - productivity) : null,
      status,
      extraCategories: [],
    });
  }

  const attendanceAbsenceDays = round(
    dailyRows.reduce(
      (total, row) =>
        total + getAttendanceDayUnits(row.attendanceStatus).absent,
      0,
    ),
  );
  const [currentYear, currentMonth] = currentShift.date.split("-").map(Number);
  const lifecycle = getMonthLifecycle(year, month, currentYear, currentMonth);
  const isCompletedMonth = lifecycle === "completed";
  const isFutureMonth = lifecycle === "future";
  const { presentDays } = dailyRows.reduce(
    (totals, row) => {
      totals.presentDays += getAttendanceDayUnits(
        row.attendanceStatus,
      ).present;
      return totals;
    },
    { presentDays: 0 },
  );
  const observedWorkingDays = presentDays + attendanceAbsenceDays;
  const totalWorkingDays =
    target?.netDays != null && Number.isFinite(Number(target.netDays))
      ? Number(target.netDays)
      : observedWorkingDays;
  const attendancePercentage =
    totalWorkingDays > 0
      ? Math.min((presentDays / totalWorkingDays) * 100, 100)
      : null;
  const attendancePointEligible = approval
    ? approval.attendancePoint === 1
    : isCompletedMonth &&
      (isResearchKpiDesignation(user.designation)
        ? attendancePercentage != null && attendancePercentage >= 90
        : attendanceAbsenceDays <= 2);
  const attendanceBonus = approval?.attendancePoint || 0;
  const approvalStatus = isFutureMonth
    ? "Not started"
    : isCompletedMonth
      ? approval
        ? "Approved"
        : "Pending approval"
      : "In progress";
  const convertedProductivity = round(actual);
  const totalProductivity = round(actual + attendanceBonus);
  const monthlyTarget = target?.monthlyTarget || 0;
  const monthlyCounts = dailyRows.reduce(
    (counts, row) => ({
      cdqa: counts.cdqa + row.cdqa,
      cd: counts.cd + row.cd,
      abm: counts.abm + row.abm,
    }),
    { cdqa: 0, cd: 0, abm: 0 },
  );
  const monthlyConversions = getConversionBreakdown(monthlyCounts);
  const achievementPercentage = monthlyTarget
    ? round((totalProductivity / monthlyTarget) * 100)
    : null;
  const currentShiftRow = dailyRows.find((row) => row.date === currentShift.date);
  const achievedDays = dailyRows.filter((row) => row.status === "Achieved").length;
  const pendingDays = dailyRows.filter((row) =>
    ["Pending", "Missed", "In progress"].includes(row.status),
  ).length;
  return {
    employeeId: idOf(user._id),
    employeeName: user.name || user.username || user.email,
    employeeCode: user.employeeCode || "",
    department: user.department || "",
    designation: user.designation || "",
    profilePhoto: user.profilePhoto || null,
    month,
    year,
    monthlyTarget: target?.monthlyTarget ?? null,
    emailPromotionTarget: target?.emailPromotionTarget ?? null,
    workingDaysExceptPaidLeaves: target?.workingDaysExceptPaidLeaves ?? null,
    companyHolidays: target?.companyHolidays ?? null,
    netDays: target?.netDays ?? null,
    dailyTarget: target?.dailyTarget ?? null,
    dailyActual: currentShiftRow?.actual ?? 0,
    dailyAchievementPercentage: currentShiftRow?.achievementPercentage ?? null,
    dailyRemainingTarget: currentShiftRow
      ? currentShiftRow.remainingTarget
      : null,
    currentShiftStatus: currentShiftRow?.status || (target ? "No data" : "No target"),
    cdqa: dailyRows.reduce((total, row) => total + row.cdqa, 0),
    cd: dailyRows.reduce((total, row) => total + row.cd, 0),
    abm: dailyRows.reduce((total, row) => total + row.abm, 0),
    cdqaConverted: monthlyConversions.cdqaConverted,
    cdConverted: monthlyConversions.cdConverted,
    abmConverted: monthlyConversions.abmConverted,
    adjustmentCount,
    overallCDQA: getOverallCdqa({
      ...monthlyConversions,
      adjustmentCount,
    }),
    convertedProductivity,
    attendanceAbsenceDays,
    totalWorkingDays,
    presentDays,
    attendancePercentage,
    attendanceBonus,
    managerPoints: approval?.managerPoints ?? null,
    learningPoints: approval?.learningPoints ?? null,
    attendancePointEligible,
    approvalStatus,
    approvedAbsentDays: approval?.absentDays ?? null,
    approvedAt: approval?.createdAt || null,
    approvedBy: approval?.approvedBy || null,
    actual: totalProductivity,
    achievementPercentage,
    remainingTarget: target ? round(monthlyTarget - totalProductivity) : null,
    achievedDays,
    pendingDays,
    dailyRows,
    currentShiftDate: currentShift.date,
  };
};

const summarizeTeam = (employeeRows) => {
  const totals = employeeRows.reduce(
    (result, employee) => {
      result.cdqa += employee.cdqa;
      result.cd += employee.cd;
      result.abm += employee.abm;
      result.cdqaConverted += employee.cdqaConverted;
      result.cdConverted += employee.cdConverted;
      result.abmConverted += employee.abmConverted;
      result.adjustmentCount += employee.adjustmentCount;
      result.overallCDQA += employee.overallCDQA;
      result.convertedProductivity += employee.convertedProductivity;
      result.attendanceAbsenceDays += employee.attendanceAbsenceDays;
      result.attendanceBonus += employee.attendanceBonus;
      result.actual += employee.actual;
      result.dailyActual += employee.dailyActual;
      result.monthlyTarget += employee.monthlyTarget || 0;
      return result;
    },
    {
      cdqa: 0,
      cd: 0,
      abm: 0,
      cdqaConverted: 0,
      cdConverted: 0,
      abmConverted: 0,
      adjustmentCount: 0,
      overallCDQA: 0,
      convertedProductivity: 0,
      attendanceAbsenceDays: 0,
      attendanceBonus: 0,
      actual: 0,
      dailyActual: 0,
      monthlyTarget: 0,
    },
  );
  totals.cdqaConverted = round(totals.cdqaConverted);
  totals.cdConverted = round(totals.cdConverted);
  totals.abmConverted = round(totals.abmConverted);
  totals.overallCDQA = round(totals.overallCDQA);
  totals.convertedProductivity = round(totals.convertedProductivity);
  totals.attendanceBonus = round(totals.attendanceBonus);
  totals.actual = round(totals.actual);
  totals.dailyActual = round(totals.dailyActual);
  totals.monthlyTarget = round(totals.monthlyTarget);
  totals.achievementPercentage = totals.monthlyTarget
    ? round((totals.actual / totals.monthlyTarget) * 100)
    : null;
  return totals;
};

export const getMonthlyOverview = async ({ users, month, year, employeeId }) => {
  const range = getMonthShiftRange(year, month);
  const counts = await collectUploads(users, range);
  const targets = await getTargetMap(users, month, year);
  const approvals = await ProductivityMonthlyApproval.find({
    employeeId: { $in: users.map((user) => user._id) },
    month,
    year,
  }).lean();
  const adjustments = await ProductivityMonthlyAdjustment.find({
    employeeId: { $in: users.map((user) => user._id) },
    month,
    year,
  }).lean();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const importedAttendance = await ProductivityAttendanceRecord.find({
    employeeId: { $in: users.map((user) => user._id) },
    date: {
      $gte: dateKey(year, month, 1),
      $lte: dateKey(year, month, daysInMonth),
    },
  }).lean();
  const attendanceByEmployee = new Map();
  for (const record of importedAttendance) {
    const employeeKey = idOf(record.employeeId);
    if (!attendanceByEmployee.has(employeeKey)) {
      attendanceByEmployee.set(employeeKey, new Map());
    }
    attendanceByEmployee.get(employeeKey).set(record.date, record.status);
  }
  const approvalMap = new Map(
    approvals.map((approval) => [
      `${idOf(approval.employeeId)}:${month}:${year}`,
      approval,
    ]),
  );
  const adjustmentMap = new Map(
    adjustments.map((adjustment) => [
      idOf(adjustment.employeeId),
      getAppliedAdjustmentCount(adjustment),
    ]),
  );
  const currentShift = shiftDateNow();
  const employeeRows = users.map((user) =>
    buildEmployeeReport(
      user,
      targets.get(idOf(user._id)),
      counts.get(idOf(user._id)),
      month,
      year,
      currentShift,
      approvalMap.get(`${idOf(user._id)}:${month}:${year}`),
      attendanceByEmployee.get(idOf(user._id)),
      adjustmentMap.get(idOf(user._id)) || 0,
    ),
  );
  const selected = employeeId
    ? employeeRows.find((employee) => employee.employeeId === employeeId) || null
    : employeeRows.length === 1
      ? employeeRows[0]
      : null;

  return {
    month,
    year,
    currentShiftDate: currentShift.date,
    selectedEmployee: selected,
    dailyRows: selected?.dailyRows || [],
    employeeRows: employeeRows.map(({ dailyRows, ...summary }) => summary),
    employeeReports: employeeRows,
    teamSummary: summarizeTeam(employeeRows),
    calendarNotice: "Daily holiday and leave dates are not configured in this system; monthly holiday totals are used for net-day targets.",
  };
};

export const getMonthlyRecordEdits = async ({ users, month, year }) => {
  const { start, end } = getIstCalendarMonthRange(year, month);
  const identityMaps = buildIdentityMaps(users);
  const userIds = users.map((user) => user._id);
  const uploaderNames = [
    ...new Set(
      users.flatMap((user) =>
        [user.name, user.username, user.email]
          .map((value) => String(value || "").trim())
          .filter(Boolean),
      ),
    ),
  ];
  const ownerConditions = [];
  if (userIds.length) ownerConditions.push({ uploadedBy: { $in: userIds } });
  if (uploaderNames.length) {
    ownerConditions.push({
      uploadedBy: null,
      uploadedByName: { $in: uploaderNames },
    });
  }
  if (!ownerConditions.length) return [];

  const records = await Promise.all(
    SOURCE_MODELS.map(async ({ key, Model }) => {
      const rows = await Model.find({
        createdAt: { $gte: start, $lt: end },
        recordEditHistory: { $exists: true, $ne: [] },
        $or: ownerConditions,
      })
        .select(
          "_id uploadedBy uploadedByName createdAt emailAddress linkedinProfileLink companyName domain disposition recordEditHistory",
        )
        .lean();
      return rows.flatMap((record) => {
        const owner = resolveOwner(record, identityMaps);
        if (!owner) return [];
        return (record.recordEditHistory || [])
          .filter((edit) => {
            if (!edit.editedAt) return false;
            const parts = getIstParts(edit.editedAt);
            return Number(parts.year) === year && Number(parts.month) === month;
          })
          .map((edit) => ({
            employeeId: idOf(owner._id),
            employeeName: owner.name || owner.username || owner.email,
            recordId: idOf(record._id),
            dataType: key.toUpperCase(),
            emailAddress: record.emailAddress || "",
            linkedinProfileLink: record.linkedinProfileLink || "",
            companyName: record.companyName || "",
            domain: record.domain || "",
            disposition: record.disposition || "",
            editedByName: edit.editedByName,
            editedAt: edit.editedAt,
            changedFields: edit.changedFields || [],
          }));
      });
    }),
  );
  return records
    .flat()
    .sort((left, right) => new Date(right.editedAt) - new Date(left.editedAt));
};

export const getMonthlyTargets = async ({ users, month, year }) => {
  const targets = await ProductivityTarget.find({
    employeeId: { $in: users.map((user) => user._id) },
    ...(month ? { month } : {}),
    ...(year ? { year } : {}),
  })
    .sort({ year: -1, month: -1, employeeName: 1 })
    .lean();
  const usersById = new Map(
    users.map((user) => [idOf(user._id), user]),
  );
  return targets.map((target) => {
    const employee = usersById.get(idOf(target.employeeId));
    return {
      ...target,
      employeeCode:
        employee?.employeeCode ?? target.employeeCode ?? "",
    };
  });
};

export const getMonthlyReports = async ({ users, year }) => {
  const range = {
    start: istWallClockToUtc(year, 1, 1, 18, 30),
    end: istWallClockToUtc(year + 1, 1, 1, 5, 1),
  };
  const counts = await collectUploads(users, range);
  const targets = await ProductivityTarget.find({
    employeeId: { $in: users.map((user) => user._id) },
    year,
  }).lean();
  const approvals = await ProductivityMonthlyApproval.find({
    employeeId: { $in: users.map((user) => user._id) },
    year,
  }).lean();
  const adjustments = await ProductivityMonthlyAdjustment.find({
    employeeId: { $in: users.map((user) => user._id) },
    year,
  }).lean();
  const approvalMap = new Map(
    approvals.map((approval) => [
      `${idOf(approval.employeeId)}:${approval.month}`,
      approval,
    ]),
  );
  const targetMap = new Map(
    targets.map((target) => [`${idOf(target.employeeId)}:${target.month}`, target]),
  );
  const adjustmentMap = new Map(
    adjustments.map((adjustment) => [
      `${idOf(adjustment.employeeId)}:${adjustment.month}`,
      getAppliedAdjustmentCount(adjustment),
    ]),
  );

  return Array.from({ length: 12 }, (_, index) => {
    const month = index + 1;
    const employeeRows = users.map((user) => {
      const monthCounts = new Map(
        [...(counts.get(idOf(user._id)) || new Map())].filter(([date]) =>
          date.startsWith(`${year}-${String(month).padStart(2, "0")}-`),
        ),
      );
      const report = buildEmployeeReport(
        user,
        targetMap.get(`${idOf(user._id)}:${month}`),
        monthCounts,
        month,
        year,
        shiftDateNow(),
        approvalMap.get(`${idOf(user._id)}:${month}`),
        undefined,
        adjustmentMap.get(`${idOf(user._id)}:${month}`) || 0,
      );
      const { dailyRows, ...summary } = report;
      return summary;
    });
    return { month, year, employeeRows, teamSummary: summarizeTeam(employeeRows) };
  });
};

export const listProductivityUsers = (managerId) =>
  User.find(managerId ? { managerId } : {})
    .select("_id name username email employeeCode dateOfJoining department designation profilePhoto managerId")
    .sort({ name: 1, email: 1 })
    .lean();

export const saveMonthlyTarget = async ({ input, actorId, existingTarget, targetUser }) => {
  const user = targetUser ||
    (await User.findById(input.employeeId).select("name username email employeeCode department profilePhoto"));
  if (!user) {
    const error = new Error("Employee not found.");
    error.status = 404;
    throw error;
  }

  const netDays = input.workingDaysExceptPaidLeaves - input.companyHolidays;
  if (netDays <= 0) {
    const error = new Error("Net working days must be greater than zero.");
    error.status = 400;
    throw error;
  }
  const values = {
    employeeId: user._id,
    employeeName: user.name || user.username || user.email,
    employeeCode: user.employeeCode || "",
    month: input.month,
    year: input.year,
    monthlyTarget: input.monthlyTarget,
    ...(input.emailPromotionTarget == null
      ? {}
      : { emailPromotionTarget: input.emailPromotionTarget }),
    workingDaysExceptPaidLeaves: input.workingDaysExceptPaidLeaves,
    companyHolidays: input.companyHolidays,
    netDays,
    dailyTarget: input.monthlyTarget / netDays,
    updatedBy: actorId,
  };

  if (!existingTarget) {
    return ProductivityTarget.create({
      ...values,
      createdBy: actorId,
      changeHistory: [],
    });
  }

  existingTarget.changeHistory.push({
    monthlyTarget: existingTarget.monthlyTarget,
    emailPromotionTarget: existingTarget.emailPromotionTarget,
    workingDaysExceptPaidLeaves: existingTarget.workingDaysExceptPaidLeaves,
    companyHolidays: existingTarget.companyHolidays,
    netDays: existingTarget.netDays,
    updatedBy: existingTarget.updatedBy,
    updatedAt: existingTarget.updatedAt,
  });
  Object.assign(existingTarget, values);
  await existingTarget.save();
  return existingTarget;
};

export const saveMonthlyTargetForAllUsers = async ({ input, actorId }) => {
  const users = await listProductivityUsers();
  if (!users.length) {
    const error = new Error("No users are available to configure targets for.");
    error.status = 400;
    throw error;
  }

  const existingTargets = await ProductivityTarget.find({
    employeeId: { $in: users.map((user) => user._id) },
    month: input.month,
    year: input.year,
  });
  const targetsByEmployee = new Map(
    existingTargets.map((target) => [idOf(target.employeeId), target]),
  );
  const result = { appliedCount: 0, createdCount: 0, updatedCount: 0, failures: [] };
  for (const user of users) {
    try {
      if (
        isEmailMarketingDesignation(user.designation) &&
        input.emailPromotionTarget == null &&
        targetsByEmployee.get(idOf(user._id))?.emailPromotionTarget == null
      ) {
        throw new Error(
          "Email Promotion target must be set separately for this employee.",
        );
      }
      const existingTarget = targetsByEmployee.get(idOf(user._id));
      await saveMonthlyTarget({
        input: { ...input, employeeId: user._id },
        actorId,
        existingTarget,
        targetUser: user,
      });
      result.appliedCount += 1;
      if (existingTarget) result.updatedCount += 1;
      else result.createdCount += 1;
    } catch (error) {
      result.failures.push({
        employeeId: idOf(user._id),
        employeeName: user.name || user.username || user.email,
        message: error.message,
      });
    }
  }
  return result;
};

export const getTargetById = (id) => ProductivityTarget.findById(id);
export const findMonthlyTarget = (employeeId, month, year) =>
  ProductivityTarget.findOne({ employeeId, month, year });
export const deleteMonthlyTarget = (id, employeeId) =>
  ProductivityTarget.findOneAndDelete({ _id: id, employeeId });
