import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateResearchQualityPercentage,
  isResearchDesignation,
} from "../src/utils/researchKpi.js";

test("calculates Research quality from rounded Overall CDQA less CDQA DQ count", () => {
  const quality = calculateResearchQualityPercentage({
    overallCDQA: 1839.5,
    cdqaDisqualified: 148,
  });
  assert.ok(Math.abs(quality - ((1840 - 148) / 1840) * 100) < 0.000001);
  assert.equal(calculateResearchQualityPercentage({}), null);
});

test("recognizes Research Analyst and Senior Research Analyst designations", () => {
  assert.equal(isResearchDesignation("Research Analyst"), true);
  assert.equal(isResearchDesignation(" Senior Research Analyst "), true);
  assert.equal(isResearchDesignation("Quality Analyst"), false);
});

