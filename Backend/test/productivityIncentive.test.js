import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateIncentivePoints,
  calculateMonthlyIncentive,
  getCompletedMonths,
} from "../src/utils/productivityIncentive.js";
import { calculateResearchQualityPercentage } from "../src/utils/researchKpi.js";

test("calculates incentive report points separately from KPI learning and manager points", () => {
  const points = calculateIncentivePoints({
    productivityPercentage: 115,
    qualityPercentage: 91.96,
    attendancePercentage: 90.91,
    learningPoints: 4,
    managerPoints: 5,
  });

  assert.equal(points.incentiveProductivityPoints, 59);
  assert.equal(points.incentiveQualityPoints, 36.784);
  assert.equal(points.incentiveAttendancePoints, 1);
  assert.ok(Math.abs(points.finalPoints - 96.784) < 0.000001);
});

test("calculates Research incentive using rounded Overall CDQA quality", () => {
  const qualityPercentage = calculateResearchQualityPercentage({
    overallCDQA: 1839.5,
    cdqaDisqualified: 148,
  });
  const points = calculateIncentivePoints({
    productivityPercentage: 114.97,
    qualityPercentage,
    attendancePercentage: 70,
  });
  const incentive = calculateMonthlyIncentive({
    designation: "Senior Research Analyst",
    dateOfJoining: "2024-08-05T00:00:00.000Z",
    finalPoints: points.finalPoints,
    month: 10,
    year: 2026,
  });

  assert.equal(points.incentiveProductivityPoints, 59);
  assert.ok(Math.abs(points.incentiveQualityPoints - 36.78260869565217) < 0.000001);
  assert.equal(points.incentiveAttendancePoints, 0);
  assert.ok(Math.abs(points.finalPoints - 95.78260869565217) < 0.000001);
  assert.equal(incentive.incentiveAmount, 4789.13);
});

test("calculates Lead Generation incentive with the same Research point weights", () => {
  const points = calculateIncentivePoints({
    designation: "Lead Generation Executive",
    productivityPercentage: 110,
    qualityPercentage: 98,
    attendancePercentage: 90,
  });

  assert.equal(points.incentiveProductivityPoints, 59);
  assert.equal(points.incentiveQualityPoints, 39.2);
  assert.equal(points.incentiveAttendancePoints, 1);
  assert.equal(points.finalPoints, 99.2);
});

test("calculates incentive from eligible designation, completed service, and final points", () => {
  const result = calculateMonthlyIncentive({
    designation: "Research Analyst",
    dateOfJoining: "2021-06-01T00:00:00.000Z",
    finalPoints: 96.78,
    month: 11,
    year: 2026,
  });

  assert.equal(result.incentiveEligible, true);
  assert.equal(result.monthlyIncentive, 5000);
  assert.equal(result.incentiveAmount, 4839);
  assert.equal(result.finalPoints, 96.78);
  assert.equal(result.incentiveCompletedMonths, 65);
  assert.equal(result.incentiveMonth, "2026-11");
});

test("uses each selected month's end date for historical tenure eligibility", () => {
  const common = {
    designation: "Email Marketing Executive",
    dateOfJoining: "2026-06-15T00:00:00.000Z",
    finalPoints: 92.42,
    year: 2026,
  };
  const november = calculateMonthlyIncentive({ ...common, month: 11 });
  const december = calculateMonthlyIncentive({ ...common, month: 12 });

  assert.equal(november.incentiveCompletedMonths, 5);
  assert.equal(november.incentiveEligible, false);
  assert.equal(november.incentiveAmount, 0);
  assert.match(november.incentiveEligibilityReason, /6 months/);
  assert.equal(december.incentiveCompletedMonths, 6);
  assert.equal(december.incentiveEligible, true);
  assert.equal(december.incentiveAmount, 4621);
});

test("Quality Analyst and Senior Quality Analyst qualify after three months at 79.99 points", () => {
  for (const designation of ["Quality Analyst", "Senior Quality Analyst"]) {
    const common = {
      designation,
      dateOfJoining: "2026-09-30T00:00:00.000Z",
      finalPoints: 79.99,
      year: 2026,
    };
    const beforeThreeMonths = calculateMonthlyIncentive({
      ...common,
      month: 11,
    });
    const atThreeMonths = calculateMonthlyIncentive({
      ...common,
      month: 12,
    });

    assert.equal(beforeThreeMonths.incentiveEligible, false);
    assert.match(beforeThreeMonths.incentiveEligibilityReason, /3 months/);
    assert.equal(atThreeMonths.incentiveEligible, true);
    assert.equal(atThreeMonths.monthlyIncentive, 5000);
    assert.equal(atThreeMonths.incentiveAmount, 3999.5);
  }
});

test("applies designation-specific amounts and requires minimum final points", () => {
  const common = {
    dateOfJoining: "2021-01-01T00:00:00.000Z",
    month: 12,
    year: 2026,
  };
  const lowScore = calculateMonthlyIncentive({
    ...common,
    designation: "Lead Generation Executive",
    finalPoints: 79.98,
  });
  const thresholdScore = calculateMonthlyIncentive({
    ...common,
    designation: "Lead Generation Executive",
    finalPoints: 79.99,
  });
  const sme = calculateMonthlyIncentive({
    ...common,
    designation: "Subject Matter Expert (SME)",
    finalPoints: 90,
  });
  const highScoreSme = calculateMonthlyIncentive({
    ...common,
    designation: "Subject Matter Expert (SME)",
    finalPoints: 200,
  });
  const seniorResearch = calculateMonthlyIncentive({
    ...common,
    designation: "Senior Research Analyst",
    finalPoints: 100,
  });

  assert.equal(lowScore.incentiveEligibilityStatus, "Not Eligible");
  assert.match(lowScore.incentiveEligibilityReason, /79.99/);
  assert.equal(lowScore.incentiveAmount, 0);
  assert.equal(thresholdScore.incentiveEligible, true);
  assert.equal(thresholdScore.incentiveAmount, 3999.5);
  assert.equal(sme.monthlyIncentive, 7000);
  assert.equal(sme.incentiveEligible, true);
  assert.equal(sme.incentiveAmount, 6300);
  assert.equal(highScoreSme.incentiveAmount, 7000);
  assert.equal(seniorResearch.incentiveEligible, true);
  assert.equal(seniorResearch.monthlyIncentive, 5000);
  assert.equal(seniorResearch.incentiveAmount, 5000);
});

test("reports invalid or future joining dates and caps qualifying incentives", () => {
  const common = {
    designation: "Research Analyst",
    finalPoints: 120,
    month: 11,
    year: 2026,
  };
  const missingDate = calculateMonthlyIncentive({
    ...common,
    dateOfJoining: null,
  });
  const futureDate = calculateMonthlyIncentive({
    ...common,
    dateOfJoining: "2026-12-01T00:00:00.000Z",
  });
  const highScore = calculateMonthlyIncentive({
    ...common,
    dateOfJoining: "2020-01-01T00:00:00.000Z",
  });

  assert.equal(missingDate.incentiveEligible, false);
  assert.equal(missingDate.incentiveCompletedMonths, null);
  assert.equal(futureDate.incentiveEligible, false);
  assert.equal(highScore.incentiveAmount, 5000);
});

test("counts completed calendar months and clamps month-end anniversaries", () => {
  assert.equal(
    getCompletedMonths(
      "2026-05-31T00:00:00.000Z",
      "2026-11-30T00:00:00.000Z",
    ),
    6,
  );
  assert.equal(
    getCompletedMonths(
      "2026-06-15T00:00:00.000Z",
      "2026-12-14T00:00:00.000Z",
    ),
    5,
  );
  assert.equal(
    getCompletedMonths(
      "2026-12-01T00:00:00.000Z",
      "2026-11-30T00:00:00.000Z",
    ),
    null,
  );
});
