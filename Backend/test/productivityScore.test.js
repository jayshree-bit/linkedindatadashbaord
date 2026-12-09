import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateMonthlyScore,
  calculateTenure,
} from "../src/utils/productivityScore.js";
import { calculateResearchQualityPercentage } from "../src/utils/researchKpi.js";

test("calculates uncapped productivity points and the monthly total", () => {
  assert.deepEqual(
    calculateMonthlyScore({
      cdqaCount: 2300,
      monthlyTarget: 2000,
      qualityPoints: 0,
      attendancePoints: 1,
      managerPoints: 2.9,
    }),
    {
      productivityPercentage: 115,
      productivityPoints: 56.35,
      qualityPoints: 0,
      attendancePoints: 1,
      learningPoints: 0,
      managerPoints: 2.9,
      totalScore: 60.25,
    },
  );
});

test("returns no productivity percentage when a monthly target is missing", () => {
  assert.deepEqual(
    calculateMonthlyScore({ cdqaCount: 10, monthlyTarget: 0 }),
    {
      productivityPercentage: null,
      productivityPoints: 0,
      qualityPoints: 0,
      attendancePoints: 0,
      learningPoints: 0,
      managerPoints: 0,
      totalScore: 0,
    },
  );
});

test("calculates Research Analyst KPI points with percentage weights and caps", () => {
  const score = calculateMonthlyScore({
    designation: "Research Analyst",
    cdqaCount: 1200,
    monthlyTarget: 1600,
    qualityPercentage: 95,
    attendancePercentage: 90,
    learningPoints: 4,
    managerPoints: 5,
  });

  assert.deepEqual(score, {
    productivityPercentage: 75,
    productivityPoints: 33.75,
    qualityPoints: 42.75,
    attendancePoints: 1,
    learningPoints: 4,
    managerPoints: 5,
    totalScore: 86.5,
  });
});

test("caps Research Analyst KPI categories and requires 90% attendance", () => {
  const score = calculateMonthlyScore({
    designation: "Senior Research Analyst",
    cdqaCount: 2500,
    monthlyTarget: 2000,
    qualityPercentage: 120,
    attendancePercentage: 89.99,
    learningPoints: 10,
    managerPoints: 10,
  });

  assert.equal(score.productivityPoints, 45);
  assert.equal(score.qualityPoints, 45);
  assert.equal(score.attendancePoints, 0);
  assert.equal(score.learningPoints, 4);
  assert.equal(score.managerPoints, 5);
  assert.equal(score.totalScore, 99);
});

test("uses the Research quality formula for Research and Lead Generation designations", () => {
  const qualityPercentage = calculateResearchQualityPercentage({
    overallCDQA: 1839.5,
    cdqaDisqualified: 148,
  });
  const expected = {
    productivityPercentage: 114.97,
    productivityPoints: 45,
    qualityPoints: 41.38,
    attendancePoints: 0,
    learningPoints: 0,
    managerPoints: 2.9,
    totalScore: 89.28,
  };

  for (const designation of [
    "Research Analyst",
    "Senior Research Analyst",
    "Lead Generation Executive",
  ]) {
    assert.deepEqual(
      calculateMonthlyScore({
        designation,
        cdqaCount: 1839.5,
        monthlyTarget: 1600,
        qualityPercentage,
        attendancePercentage: 70,
        managerPoints: 2.9,
      }),
      expected,
    );
  }
});

test("calculates tenure in calendar years and months", () => {
  assert.deepEqual(
    calculateTenure("2021-06-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"),
    { years: 5, months: 6 },
  );
  assert.deepEqual(
    calculateTenure("2021-06-15T00:00:00.000Z", "2026-12-14T00:00:00.000Z"),
    { years: 5, months: 5 },
  );
  assert.deepEqual(
    calculateTenure("2027-01-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"),
    { years: null, months: null },
  );
  assert.deepEqual(calculateTenure(null, "2026-12-01T00:00:00.000Z"), {
    years: null,
    months: null,
  });
});
