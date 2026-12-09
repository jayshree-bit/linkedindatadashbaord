import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateResearchQualityPercentage,
  isResearchDesignation,
  isResearchKpiDesignation,
} from "../src/utils/researchKpi.js";

test("calculates Research quality from rounded Overall CDQA less CDQA DQ count", () => {
  const quality = calculateResearchQualityPercentage({
    overallCDQA: 1839.5,
    cdqaDisqualified: 148,
  });
  assert.ok(Math.abs(quality - ((1840 - 148) / 1840) * 100) < 0.000001);
  const qualityWithConvertedCdDisqualification =
    calculateResearchQualityPercentage({
      overallCDQA: 238,
      cdqaDisqualified: 10,
      cdDisqualifiedConverted: 14,
    });
  assert.ok(
    Math.abs(
      qualityWithConvertedCdDisqualification - ((238 - 24) / 238) * 100,
    ) < 0.000001,
  );
  assert.equal(
    calculateResearchQualityPercentage({
      overallCDQA: 0,
      cdDisqualifiedConverted: 71,
    }),
    0,
  );
  assert.equal(calculateResearchQualityPercentage({}), null);
});

test("recognizes Research Analyst and Senior Research Analyst designations", () => {
  assert.equal(isResearchDesignation("Research Analyst"), true);
  assert.equal(isResearchDesignation(" Senior Research Analyst "), true);
  assert.equal(isResearchDesignation("Lead Generation Executive"), false);
  assert.equal(isResearchDesignation("Quality Analyst"), false);
});

test("enables Research KPI scoring for Lead Generation without treating it as a Research team role", () => {
  assert.equal(isResearchKpiDesignation("Lead Generation Executive"), true);
  assert.equal(isResearchKpiDesignation("Research Analyst"), true);
  assert.equal(isResearchKpiDesignation("Senior Research Analyst"), true);
  assert.equal(isResearchKpiDesignation("Email Marketing Executive"), false);
});

