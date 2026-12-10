const round = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
import { isResearchKpiDesignation } from "./researchKpi.js";
import { isEmailMarketingDesignation } from "./emailMarketing.js";
import { isSmeDesignation } from "./smeKpi.js";
import { resolvePointSetting } from "./productivityPointSettings.js";

export const calculateTenure = (dateOfJoining, referenceDate = new Date()) => {
  if (!dateOfJoining) return { years: null, months: null };

  const joiningDate = new Date(dateOfJoining);
  const currentDate = new Date(referenceDate);
  if (
    Number.isNaN(joiningDate.getTime()) ||
    Number.isNaN(currentDate.getTime()) ||
    joiningDate > currentDate
  ) {
    return { years: null, months: null };
  }

  let years = currentDate.getUTCFullYear() - joiningDate.getUTCFullYear();
  let months = currentDate.getUTCMonth() - joiningDate.getUTCMonth();
  if (currentDate.getUTCDate() < joiningDate.getUTCDate()) months -= 1;
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  return { years, months };
};

export const calculateMonthlyScore = ({
  designation = "",
  cdqaCount = 0,
  monthlyTarget = 0,
  qualityPercentage = null,
  qualityPoints = 0,
  attendancePoints = 0,
  attendancePercentage = null,
  emailPromotionCount = 0,
  emailPromotionTarget = 0,
  learningPoints = 0,
  managerPoints = 0,
  supervisionPoints = 0,
  deliveryKpiPoints = 0,
  adhocTaskPoints = 0,
  pointSetting = null,
}) => {
  const count = Number(cdqaCount) || 0;
  const target = Number(monthlyTarget) || 0;
  const researchKpi = isResearchKpiDesignation(designation);
  const emailMarketingKpi = isEmailMarketingDesignation(designation);
  const smeKpi = isSmeDesignation(designation);
  const promotionCount = Number(emailPromotionCount) || 0;
  const promotionTarget = Number(emailPromotionTarget) || 0;
  const resolvedPoints = resolvePointSetting(designation, pointSetting);
  const kpiWeights = resolvedPoints.kpiPoints;
  const productivityPercentage =
    target > 0 ? round((count / target) * 100) : null;
  const emailPromotionPercentage =
    promotionTarget > 0
      ? round((promotionCount / promotionTarget) * 100)
      : null;
  const productivityPoints =
    target > 0
      ? round(
          Math.min(Math.max(productivityPercentage || 0, 0), 100) *
            (kpiWeights.productivity / 100),
        )
      : 0;
  const dataPromotionPoints =
    emailMarketingKpi && promotionTarget > 0
      ? round(
          Math.min(Math.max(emailPromotionPercentage || 0, 0), 100) *
            (kpiWeights.dataPromotion / 100),
        )
      : 0;
  const qualityPercent =
    qualityPercentage == null || qualityPercentage === ""
      ? Number.NaN
      : Number(qualityPercentage);
  const quality =
    Number.isFinite(qualityPercent) && kpiWeights.quality > 0
      ? round(
          Math.min(Math.max(qualityPercent, 0), 100) *
            (kpiWeights.quality / 100),
        )
      : !researchKpi && !emailMarketingKpi && !smeKpi
        ? round(
            Math.min(
              Math.max(Number(qualityPoints) || 0, 0),
              kpiWeights.quality,
            ),
          )
        : 0;
  const attendanceEligible = emailMarketingKpi || researchKpi
    ? Number(attendancePercentage ?? 0) >= 90
    : smeKpi
      ? Number(attendancePercentage ?? 0) >= 90 &&
        Number(attendancePoints) >= 1
      : Number(attendancePoints) > 0;
  const attendance = attendanceEligible ? kpiWeights.attendance : 0;
  const learning = researchKpi
    ? round(
        Math.min(
          Math.max(Number(learningPoints) || 0, 0),
          kpiWeights.learning || 0,
        ),
      )
    : 0;
  const manager = kpiWeights.manager == null
    ? 0
    : round(
        Math.min(
          Math.max(Number(managerPoints) || 0, 0),
          kpiWeights.manager,
        ),
      );
  const supervisionContribution = smeKpi
    ? round(
        (Math.min(Math.max(Number(supervisionPoints) || 0, 0), 10) / 10) *
          kpiWeights.supervision,
      )
    : 0;
  const deliveryContribution = smeKpi
    ? round(
        (Math.min(Math.max(Number(deliveryKpiPoints) || 0, 0), 6) / 6) *
          kpiWeights.delivery,
      )
    : 0;
  const adhocContribution = smeKpi
    ? round(
        (Math.min(Math.max(Number(adhocTaskPoints) || 0, 0), 8) / 8) *
          kpiWeights.adhoc,
      )
    : 0;
  const kpiBreakdown = {
    productivity: productivityPoints,
    dataPromotion: dataPromotionPoints,
    quality,
    attendance,
    learning,
    manager,
    supervision: supervisionContribution,
    delivery: deliveryContribution,
    adhoc: adhocContribution,
  };

  const result = {
    productivityPercentage,
    productivityPoints,
    qualityPoints: quality,
    attendancePoints: attendance,
    learningPoints: learning,
    managerPoints: manager,
    totalScore: round(
      Object.values(kpiBreakdown).reduce((total, points) => total + points, 0),
    ),
    kpiBreakdown,
  };
  if (smeKpi) {
    result.supervisionPoints = Math.min(
      Math.max(Number(supervisionPoints) || 0, 0),
      10,
    );
    result.deliveryKpiPoints = Math.min(
      Math.max(Number(deliveryKpiPoints) || 0, 0),
      6,
    );
    result.adhocTaskPoints = Math.min(
      Math.max(Number(adhocTaskPoints) || 0, 0),
      8,
    );
  }
  if (emailMarketingKpi) {
    result.emailPromotionPercentage = emailPromotionPercentage;
    result.dataPromotionPoints = dataPromotionPoints;
  }
  return result;
};
