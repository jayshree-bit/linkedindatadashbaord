import { isResearchDesignation } from "./researchKpi.js";
import { getShiftDate } from "./shiftDate.js";

export const isSmeDesignation = (designation) =>
  String(designation || "").trim().toLowerCase() ===
  "subject matter expert (sme)";

export const isSmeCampaignDeliveryOnTime = (timestamp) => {
  const uploadedAt = new Date(timestamp);
  if (!Number.isFinite(uploadedAt.getTime())) return false;

  const shiftDate = getShiftDate(uploadedAt);
  const cutoff = new Date(`${shiftDate}T00:00:00+05:30`);
  cutoff.setUTCDate(cutoff.getUTCDate() + 1);
  return uploadedAt.getTime() <= cutoff.getTime();
};

export const isEligibleSmeTeamMember = (
  designation,
  completedServiceMonths,
) =>
  isResearchDesignation(designation) &&
  Number.isFinite(Number(completedServiceMonths)) &&
  Number(completedServiceMonths) >= 6;

export const calculateSmeQualityPercentage = ({
  overallCDQA = 0,
  cdqaDisqualified = 0,
  cdDisqualified = 0,
}) => {
  const total = Math.max(0, Number(overallCDQA) || 0);
  const disqualified =
    Math.max(0, Number(cdqaDisqualified) || 0) +
    Math.max(0, Number(cdDisqualified) || 0) / 2.5;
  return total > 0
    ? (Math.max(0, total - disqualified) / total) * 100
    : null;
};

export const calculateSmeDeliveryPercentage = ({
  deliveryKpiPoints = 0,
  deliveryIncentivePoints = 0,
}) => {
  const kpiPoints = Math.min(Math.max(Number(deliveryKpiPoints) || 0, 0), 6);
  const incentivePoints = Math.min(
    Math.max(Number(deliveryIncentivePoints) || 0, 0),
    8,
  );
  const percentage = ((kpiPoints + incentivePoints) / 14) * 100;
  return Math.round((percentage + Number.EPSILON) * 100) / 100;
};

export const calculateSmeDeliveryPoints = (onTimeCount, totalCount) => {
  const total = Math.max(0, Number(totalCount) || 0);
  const onTime = Math.min(total, Math.max(0, Number(onTimeCount) || 0));
  const ratio = total > 0 ? onTime / total : 0;
  return {
    deliveryKpiPoints:
      Math.round((ratio * 6 + Number.EPSILON) * 100) / 100,
    deliveryIncentivePoints:
      Math.round((ratio * 8 + Number.EPSILON) * 100) / 100,
  };
};

export const calculateSmeSupervision = (completedTeamScores) => {
  const completedScores = Array.isArray(completedTeamScores)
    ? completedTeamScores
    : [];
  if (!completedScores.length) {
    return {
      completedTeamCount: 0,
      missedTargetCount: 0,
      supervisionPoints: 0,
      supervisionPercentage: null,
    };
  }

  const missedTargetCount = completedScores.filter((score) => {
    const target = Number(score.monthlyTarget) || 0;
    const completed = Number(
      score.overallCDQA ?? score.convertedProductivity ?? score.cdqaCount,
    ) || 0;
    return target > 0 && completed < target;
  }).length;
  const supervisionPoints =
    missedTargetCount <= 1
      ? 10
      : missedTargetCount === 2
        ? 8
        : missedTargetCount === 3
          ? 6
          : 0;

  return {
    completedTeamCount: completedScores.length,
    missedTargetCount,
    supervisionPoints,
    supervisionPercentage: supervisionPoints * 10,
  };
};
