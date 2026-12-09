import { isResearchDesignation } from "./researchKpi.js";

export const isSmeDesignation = (designation) =>
  String(designation || "").trim().toLowerCase() ===
  "subject matter expert (sme)";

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
