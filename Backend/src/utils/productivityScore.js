const round = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
import { isResearchKpiDesignation } from "./researchKpi.js";
import { isEmailMarketingDesignation } from "./emailMarketing.js";
import { isSmeDesignation } from "./smeKpi.js";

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
}) => {
  const count = Number(cdqaCount) || 0;
  const target = Number(monthlyTarget) || 0;
  const researchKpi = isResearchKpiDesignation(designation);
  const emailMarketingKpi = isEmailMarketingDesignation(designation);
  const smeKpi = isSmeDesignation(designation);
  const promotionCount = Number(emailPromotionCount) || 0;
  const promotionTarget = Number(emailPromotionTarget) || 0;
  const productivityPercentage =
    target > 0 ? round((count / target) * 100) : null;
  const emailPromotionPercentage =
    promotionTarget > 0
      ? round((promotionCount / promotionTarget) * 100)
      : null;
  const productivityPoints = target > 0
    ? smeKpi
      ? round(Math.min(count / target, 1) * 30)
      : researchKpi
        ? round(Math.min(count / target, 1) * 45)
        : emailMarketingKpi
          ? round(Math.min(count / target, 1) * 30)
          : round((count / target) * 49)
    : 0;
  const dataPromotionPoints =
    emailMarketingKpi && promotionTarget > 0
      ? round(Math.min(promotionCount / promotionTarget, 1) * 40)
      : 0;
  const qualityPercent = Number(qualityPercentage);
  const quality = emailMarketingKpi
    ? Number.isFinite(qualityPercent)
      ? round(Math.min(Math.max(qualityPercent, 0), 100) * 0.24)
      : 0
    : smeKpi
    ? Number.isFinite(qualityPercent)
      ? round(Math.min(Math.max(qualityPercent, 0), 100) * 0.4)
      : 0
    : researchKpi
      ? Number.isFinite(qualityPercent)
        ? round(Math.min(Math.max(qualityPercent, 0), 100) * 0.45)
        : 0
      : Number(qualityPoints) || 0;
  const attendance = emailMarketingKpi
    ? Number(attendancePercentage ?? 0) >= 90
      ? 1
      : 0
    : smeKpi
    ? Number(attendancePercentage ?? 0) >= 90 &&
      Number(attendancePoints) >= 1
      ? 1
      : 0
    : researchKpi
      ? Number(attendancePercentage ?? attendancePoints) >= 90
        ? 1
        : 0
      : Number(attendancePoints) || 0;
  const learning = researchKpi
    ? round(Math.min(Math.max(Number(learningPoints) || 0, 0), 4))
    : 0;
  const manager = smeKpi || researchKpi || emailMarketingKpi
    ? round(Math.min(Math.max(Number(managerPoints) || 0, 0), 5))
    : Number(managerPoints) || 0;
  const smeSupervision = smeKpi
    ? round(Math.min(Math.max(Number(supervisionPoints) || 0, 0), 10))
    : 0;
  const smeDelivery = smeKpi
    ? round(Math.min(Math.max(Number(deliveryKpiPoints) || 0, 0), 6))
    : 0;
  const smeAdhoc = smeKpi
    ? round(Math.min(Math.max(Number(adhocTaskPoints) || 0, 0), 8))
    : 0;

  const result = {
    productivityPercentage,
    productivityPoints,
    qualityPoints: quality,
    attendancePoints: attendance,
    learningPoints: learning,
    managerPoints: manager,
    totalScore: round(
      productivityPoints +
      dataPromotionPoints +
        quality +
        attendance +
        learning +
        manager +
        smeSupervision +
        smeDelivery +
        smeAdhoc,
    ),
  };
  if (smeKpi) {
    result.supervisionPoints = smeSupervision;
    result.deliveryKpiPoints = smeDelivery;
    result.adhocTaskPoints = smeAdhoc;
  }
  if (emailMarketingKpi) {
    result.emailPromotionPercentage = emailPromotionPercentage;
    result.dataPromotionPoints = dataPromotionPoints;
  }
  return result;
};
