import { isEmailMarketingDesignation } from "./emailMarketing.js";
import { isResearchKpiDesignation } from "./researchKpi.js";
import { isSmeDesignation } from "./smeKpi.js";

const CATEGORY_LABELS = {
  productivity: "Productivity / CDQA",
  dataPromotion: "Email Promotion",
  quality: "Quality",
  attendance: "Attendance",
  learning: "Learning",
  manager: "Manager",
  supervision: "Supervision",
  delivery: "Delivery",
  adhoc: "Ad-hoc tasks",
};

const CONFIGURATIONS = {
  research: {
    kpiPoints: {
      productivity: 45,
      quality: 45,
      attendance: 1,
      learning: 4,
      manager: 5,
    },
    incentivePoints: {
      productivity: 59,
      quality: 40,
      attendance: 1,
    },
  },
  emailMarketing: {
    kpiPoints: {
      productivity: 30,
      dataPromotion: 40,
      quality: 24,
      attendance: 1,
      manager: 5,
    },
    incentivePoints: {
      productivity: 30,
      dataPromotion: 40,
      quality: 29,
      attendance: 1,
    },
  },
  sme: {
    kpiPoints: {
      productivity: 30,
      quality: 40,
      supervision: 10,
      delivery: 6,
      adhoc: 8,
      attendance: 1,
      manager: 5,
    },
    incentivePoints: {
      productivity: 55,
      quality: 20,
      supervision: 16,
      delivery: 8,
      attendance: 1,
    },
  },
  general: {
    kpiPoints: {
      productivity: 49,
      quality: 45,
      attendance: 1,
      manager: 5,
    },
    incentivePoints: {
      productivity: 59,
      quality: 40,
      attendance: 1,
    },
  },
};

const groupForDesignation = (designation) =>
  isEmailMarketingDesignation(designation)
    ? "emailMarketing"
    : isResearchKpiDesignation(designation)
      ? "research"
      : isSmeDesignation(designation)
        ? "sme"
        : "general";

const categoriesFor = (points) =>
  Object.keys(points).map((key) => ({ key, label: CATEGORY_LABELS[key] }));

export const getDefaultPointSetting = (designation) => {
  const group = groupForDesignation(designation);
  const defaults = CONFIGURATIONS[group];
  return {
    designation,
    group,
    kpiCategories: categoriesFor(defaults.kpiPoints),
    incentiveCategories: categoriesFor(defaults.incentivePoints),
    kpiPoints: { ...defaults.kpiPoints },
    incentivePoints: { ...defaults.incentivePoints },
  };
};

const validateWeights = (designation, section, input, categories) => {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    const error = new Error(`${section} point allocations are required.`);
    error.status = 400;
    throw error;
  }
  const expectedKeys = categories.map((category) => category.key);
  const receivedKeys = Object.keys(input);
  if (
    receivedKeys.length !== expectedKeys.length ||
    expectedKeys.some((key) => !Object.prototype.hasOwnProperty.call(input, key))
  ) {
    const error = new Error(
      `${section} categories do not match the designation's point settings.`,
    );
    error.status = 400;
    throw error;
  }

  const weights = {};
  for (const key of expectedKeys) {
    const value = Number(input[key]);
    if (!Number.isFinite(value) || value < 0 || value > 100) {
      const error = new Error(`${section} ${CATEGORY_LABELS[key]} points must be from 0 to 100.`);
      error.status = 400;
      throw error;
    }
    weights[key] = Math.round(value * 100) / 100;
  }
  const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
  if (Math.abs(total - 100) > 0.005) {
    const error = new Error(
      `${section} point allocations must total 100; current total is ${total.toFixed(2)}.`,
    );
    error.status = 400;
    throw error;
  }
  return weights;
};

export const validatePointSetting = (designation, input) => {
  const defaults = getDefaultPointSetting(designation);
  return {
    ...defaults,
    kpiPoints: validateWeights(
      designation,
      "KPI",
      input?.kpiPoints,
      defaults.kpiCategories,
    ),
    incentivePoints: validateWeights(
      designation,
      "Incentive",
      input?.incentivePoints,
      defaults.incentiveCategories,
    ),
  };
};

export const resolvePointSetting = (designation, pointSetting = null) => {
  const defaults = getDefaultPointSetting(designation);
  if (!pointSetting) return defaults;
  return {
    ...defaults,
    kpiPoints: { ...defaults.kpiPoints, ...pointSetting.kpiPoints },
    incentivePoints: {
      ...defaults.incentivePoints,
      ...pointSetting.incentivePoints,
    },
  };
};
