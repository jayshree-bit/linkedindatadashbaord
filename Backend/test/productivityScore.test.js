import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateMonthlyScore,
  calculateTenure,
} from "../src/utils/productivityScore.js";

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
      totalScore: 0,
    },
  );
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
