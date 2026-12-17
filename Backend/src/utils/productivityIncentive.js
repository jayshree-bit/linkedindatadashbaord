const INCENTIVE_AMOUNTS_BY_DESIGNATION = new Map([
  ["quality analyst", 5000],
  ["senior quality analyst", 5000],
  ["research analyst", 5000],
  ["senior research analyst", 5000],
  ["email marketing executive", 5000],
  ["lead generation executive", 5000],
  ["subject matter expert (sme)", 7000],
]);
const THREE_MONTH_TENURE_DESIGNATIONS = new Set([
  "quality analyst",
  "senior quality analyst",
]);
const INCENTIVE_THRESHOLD = 79.99;
import { isSmeDesignation } from "./smeKpi.js";
import { isEmailMarketingDesignation } from "./emailMarketing.js";
import { resolvePointSetting } from "./productivityPointSettings.js";

const roundCurrency = (value) =>
  Math.round((value + Number.EPSILON) * 100) / 100;
const roundPoints = (value) =>
  Math.round((value + Number.EPSILON) * 100) / 100;
export const calculateIncentivePoints = ({
  designation = "",
  productivityPercentage,
  qualityPercentage,
  attendancePercentage,
  emailPromotionPercentage,
  supervisionPercentage,
  deliveryIncentivePoints,
  pointSetting = null,
}) => {
  const productivity = Number(productivityPercentage);
  const quality = Number(qualityPercentage);
  const attendance = Number(attendancePercentage);
  const weights = resolvePointSetting(designation, pointSetting).incentivePoints;
  const asWeightedPoints = (percentage, weight) =>
    Number.isFinite(percentage)
      ? roundPoints((Math.min(Math.max(percentage, 0), 100) * weight) / 100)
      : 0;
  const incentiveAttendancePoints =
    Number.isFinite(attendance) && attendance >= 90 ? weights.attendance : 0;
  if (isEmailMarketingDesignation(designation)) {
    const promotion = Number(emailPromotionPercentage);
    const incentiveProductivityPoints = asWeightedPoints(
      productivity,
      weights.productivity,
    );
    const incentiveDataPromotionPoints = asWeightedPoints(
      promotion,
      weights.dataPromotion,
    );
    const incentiveQualityPoints = asWeightedPoints(quality, weights.quality);
    const incentiveBreakdown = {
      productivity: incentiveProductivityPoints,
      dataPromotion: incentiveDataPromotionPoints,
      quality: incentiveQualityPoints,
      attendance: incentiveAttendancePoints,
    };
    return {
      incentiveProductivityPoints,
      incentiveDataPromotionPoints,
      incentiveQualityPoints,
      incentiveAttendancePoints,
      incentiveBreakdown,
      finalPoints: roundPoints(
        Object.values(incentiveBreakdown).reduce(
          (total, points) => total + points,
          0,
        ),
      ),
    };
  }
  if (isSmeDesignation(designation)) {
    const supervision = Number(supervisionPercentage);
    const delivery = Number(deliveryIncentivePoints);
    const incentiveProductivityPoints = asWeightedPoints(
      productivity,
      weights.productivity,
    );
    const incentiveQualityPoints = asWeightedPoints(quality, weights.quality);
    const incentiveSupervisionPoints = asWeightedPoints(
      supervision,
      weights.supervision,
    );
    const incentiveDeliveryPoints =
      Number.isFinite(delivery) && weights.delivery > 0
        ? (Math.min(Math.max(delivery, 0), 8) / 8) * weights.delivery
        : 0;
    const incentiveBreakdown = {
      productivity: incentiveProductivityPoints,
      quality: incentiveQualityPoints,
      supervision: incentiveSupervisionPoints,
      delivery: incentiveDeliveryPoints,
      attendance: incentiveAttendancePoints,
    };

    return {
      incentiveProductivityPoints,
      incentiveQualityPoints,
      incentiveSupervisionPoints,
      incentiveDeliveryPoints,
      incentiveAttendancePoints,
      incentiveBreakdown,
      finalPoints: roundPoints(
        Object.values(incentiveBreakdown).reduce(
          (total, points) => total + points,
          0,
        ),
      ),
    };
  }
  const productivityPoints = asWeightedPoints(
    productivity,
    weights.productivity,
  );
  const qualityPoints = asWeightedPoints(quality, weights.quality);
  const incentiveBreakdown = {
    productivity: productivityPoints,
    quality: qualityPoints,
    attendance: incentiveAttendancePoints,
  };

  return {
    incentiveProductivityPoints: productivityPoints,
    incentiveQualityPoints: qualityPoints,
    incentiveAttendancePoints,
    incentiveBreakdown,
    finalPoints: roundPoints(
      Object.values(incentiveBreakdown).reduce(
        (total, points) => total + points,
        0,
      ),
    ),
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
  const minimumCompletedMonths = THREE_MONTH_TENURE_DESIGNATIONS.has(
    normalizedDesignation,
  )
    ? 3
    : 6;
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
  } else if (incentiveCompletedMonths < minimumCompletedMonths) {
    incentiveEligibilityReason =
      `Minimum ${minimumCompletedMonths} months of completed service required.`;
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
