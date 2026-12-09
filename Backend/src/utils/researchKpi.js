const RESEARCH_DESIGNATIONS = new Set([
  "research analyst",
  "senior research analyst",
]);

export const isResearchDesignation = (designation) =>
  RESEARCH_DESIGNATIONS.has(String(designation || "").trim().toLowerCase());

export const isResearchKpiDesignation = (designation) =>
  isResearchDesignation(designation) ||
  String(designation || "").trim().toLowerCase() ===
    "lead generation executive";

export const calculateResearchQualityPercentage = ({
  overallCDQA = 0,
  cdqaDisqualified = 0,
  cdDisqualifiedConverted = 0,
}) => {
  const total = Math.round(Math.max(0, Number(overallCDQA) || 0));
  const disqualified =
    Math.max(0, Number(cdqaDisqualified) || 0) +
    Math.max(0, Number(cdDisqualifiedConverted) || 0);
  if (total > 0) {
    return (Math.max(0, total - disqualified) / total) * 100;
  }
  return disqualified > 0 ? 0 : null;
};

