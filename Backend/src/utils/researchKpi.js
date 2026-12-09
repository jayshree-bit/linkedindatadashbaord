const RESEARCH_DESIGNATIONS = new Set([
  "research analyst",
  "senior research analyst",
]);

export const isResearchDesignation = (designation) =>
  RESEARCH_DESIGNATIONS.has(String(designation || "").trim().toLowerCase());

export const calculateResearchQualityPercentage = ({
  overallCDQA = 0,
  cdqaDisqualified = 0,
}) => {
  const total = Math.round(Math.max(0, Number(overallCDQA) || 0));
  const disqualified = Math.max(0, Number(cdqaDisqualified) || 0);
  return total > 0
    ? (Math.max(0, total - disqualified) / total) * 100
    : null;
};

