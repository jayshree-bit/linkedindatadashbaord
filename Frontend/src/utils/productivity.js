const RESEARCH_KPI_DESIGNATIONS = new Set([
  "research analyst",
  "senior research analyst",
  "lead generation executive",
]);

export const isResearchKpiDesignation = (designation) =>
  RESEARCH_KPI_DESIGNATIONS.has(
    String(designation || "").trim().toLowerCase(),
  );

export const getSmeDeliveryPercentage = (score) => {
  if (score?.deliveryPercentage != null && score.deliveryPercentage !== "") {
    const savedPercentage = Number(score.deliveryPercentage);
    if (Number.isFinite(savedPercentage)) return savedPercentage;
  }

  const kpiPoints = Number(score?.deliveryKpiPoints);
  const incentivePoints = Number(score?.deliveryIncentivePoints);
  if (!Number.isFinite(kpiPoints) && !Number.isFinite(incentivePoints)) {
    return null;
  }
  const totalPoints =
    Math.min(Math.max(Number.isFinite(kpiPoints) ? kpiPoints : 0, 0), 6) +
    Math.min(
      Math.max(Number.isFinite(incentivePoints) ? incentivePoints : 0, 0),
      8,
    );
  const percentage = (totalPoints / 14) * 100;
  return Math.round((percentage + Number.EPSILON) * 100) / 100;
};
