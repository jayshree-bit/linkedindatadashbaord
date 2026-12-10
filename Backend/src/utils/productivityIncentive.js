const INCENTIVE_AMOUNTS_BY_DESIGNATION = new Map([
  ["research analyst", 5000],
  ["senior research analyst", 5000],
  ["email marketing executive", 5000],
  ["lead generation executive", 5000],
  ["subject matter expert (sme)", 7000],
]);
const INCENTIVE_THRESHOLD = 79.99;
import { isSmeDesignation } from "./smeKpi.js";
import { isEmailMarketingDesignation } from "./emailMarketing.js";

const roundCurrency = (value) =>
  Math.round((value + Number.EPSILON) * 100) / 100;
export const calculateIncentivePoints = ({
  designation = "",
  productivityPercentage,
  qualityPercentage,
  attendancePercentage,
  emailPromotionPercentage,
  supervisionPercentage,
  deliveryIncentivePoints,
}) => {
  const productivity = Number(productivityPercentage);
  const quality = Number(qualityPercentage);
  const attendance = Number(attendancePercentage);
  if (isEmailMarketingDesignation(designation)) {
    const promotion = Number(emailPromotionPercentage);
    const incentiveProductivityPoints = Number.isFinite(productivity)
      ? Math.min(Math.max(productivity, 0), 100) * 0.3
      : 0;
    const incentiveDataPromotionPoints = Number.isFinite(promotion)
      ? Math.min(Math.max(promotion, 0), 100) * 0.4
      : 0;
    const incentiveQualityPoints = Number.isFinite(quality)
      ? Math.min(Math.max(quality, 0), 100) * 0.29
      : 0;
    const incentiveAttendancePoints =
      Number.isFinite(attendance) && attendance >= 90 ? 1 : 0;
    return {
      incentiveProductivityPoints,
      incentiveDataPromotionPoints,
      incentiveQualityPoints,
      incentiveAttendancePoints,
      finalPoints:
        incentiveProductivityPoints +
        incentiveDataPromotionPoints +
        incentiveQualityPoints +
        incentiveAttendancePoints,
    };
  }
  if (isSmeDesignation(designation)) {
    const supervision = Number(supervisionPercentage);
    const delivery = Number(deliveryIncentivePoints);
    const incentiveProductivityPoints = Number.isFinite(productivity)
      ? Math.min(Math.max(productivity, 0), 100) * 0.55
      : 0;
    const incentiveQualityPoints = Number.isFinite(quality)
      ? Math.min(Math.max(quality, 0), 100) * 0.2
      : 0;
    const incentiveSupervisionPoints = Number.isFinite(supervision)
      ? Math.min(Math.max(supervision, 0), 100) * 0.16
      : 0;
    const incentiveDeliveryPoints = Number.isFinite(delivery)
      ? Math.min(Math.max(delivery, 0), 8)
      : 0;
    const incentiveAttendancePoints =
      Number.isFinite(attendance) && attendance >= 90 ? 1 : 0;

    return {
      incentiveProductivityPoints,
      incentiveQualityPoints,
      incentiveSupervisionPoints,
      incentiveDeliveryPoints,
      incentiveAttendancePoints,
      finalPoints:
        incentiveProductivityPoints +
        incentiveQualityPoints +
        incentiveSupervisionPoints +
        incentiveDeliveryPoints +
        incentiveAttendancePoints,
    };
  }
  const productivityPoints = Number.isFinite(productivity)
    ? Math.min(Math.max(productivity, 0), 100) * 0.59
    : 0;
  const qualityPoints = Number.isFinite(quality)
    ? Math.min(Math.max(quality, 0), 100) * 0.4
    : 0;
  const attendancePoints =
    Number.isFinite(attendance) && attendance >= 90 ? 1 : 0;

  return {
    incentiveProductivityPoints: productivityPoints,
    incentiveQualityPoints: qualityPoints,
    incentiveAttendancePoints: attendancePoints,
    finalPoints: productivityPoints + qualityPoints + attendancePoints,
  };
};

const getUtcDateParts = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
};

export const getCompletedMonths = (dateOfJoining, asOfDate) => {
  const joining = getUtcDateParts(dateOfJoining);
  const asOf = getUtcDateParts(asOfDate);
  if (!joining || !asOf) return null;

  const joinedAfterReference =
    joining.year > asOf.year ||
    (joining.year === asOf.year && joining.month > asOf.month) ||
    (joining.year === asOf.year &&
      joining.month === asOf.month &&
      joining.day > asOf.day);
  if (joinedAfterReference) return null;

  let completedMonths =
    (asOf.year - joining.year) * 12 + asOf.month - joining.month;
  const lastDayOfReferenceMonth = new Date(
    Date.UTC(asOf.year, asOf.month, 0),
  ).getUTCDate();
  const anniversaryDay = Math.min(joining.day, lastDayOfReferenceMonth);
  if (asOf.day < anniversaryDay) completedMonths -= 1;
  return completedMonths;
};

export const calculateMonthlyIncentive = ({
  designation,
  dateOfJoining,
  finalPoints,
  month,
  year,
}) => {
  const normalizedDesignation = String(designation || "").trim().toLowerCase();
  const monthlyIncentive =
    INCENTIVE_AMOUNTS_BY_DESIGNATION.get(normalizedDesignation) || 0;
  const isEligibleDesignation = monthlyIncentive > 0;
  const incentiveThreshold = INCENTIVE_THRESHOLD;
  const incentiveMonth = `${year}-${String(month).padStart(2, "0")}`;
  const monthEnd = new Date(Date.UTC(year, month, 0));
  const incentiveCompletedMonths = dateOfJoining
    ? getCompletedMonths(dateOfJoining, monthEnd)
    : null;
  const finalPointValue =
    finalPoints == null || finalPoints === "" ? null : Number(finalPoints);
  const validFinalPoints =
    finalPointValue != null && Number.isFinite(finalPointValue);

  let incentiveEligibilityReason = "Eligible";
  if (!isEligibleDesignation) {
    incentiveEligibilityReason =
      "This designation is not eligible for the monthly incentive.";
  } else if (incentiveCompletedMonths == null) {
    incentiveEligibilityReason =
      "A valid Date of Joining is required for this incentive month.";
  } else if (incentiveCompletedMonths < 6) {
    incentiveEligibilityReason =
      "Minimum 6 months of completed service required.";
  } else if (!validFinalPoints) {
    incentiveEligibilityReason = "Final Points are not available.";
  } else if (finalPointValue < incentiveThreshold) {
    incentiveEligibilityReason =
      "Minimum 79.99 Final Points required.";
  }

  const incentiveEligible = incentiveEligibilityReason === "Eligible";
  return {
    monthlyIncentive,
    incentiveEligible,
    incentiveEligibilityStatus: incentiveEligible ? "Eligible" : "Not Eligible",
    incentiveEligibilityReason,
    incentiveThreshold,
    finalPoints: validFinalPoints ? finalPointValue : null,
    incentiveAmount: incentiveEligible
      ? Math.min(
          roundCurrency((finalPointValue / 100) * monthlyIncentive),
          monthlyIncentive,
        )
      : 0,
    incentiveMonth,
    incentiveCompletedMonths,
    incentiveTenureYears:
      incentiveCompletedMonths == null
        ? null
        : Math.floor(incentiveCompletedMonths / 12),
    incentiveTenureMonths:
      incentiveCompletedMonths == null
        ? null
        : incentiveCompletedMonths % 12,
  };
};
