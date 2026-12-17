import assert from "node:assert/strict";
import test from "node:test";
import { calculateMonthlyScore } from "../src/utils/productivityScore.js";
import { calculateIncentivePoints } from "../src/utils/productivityIncentive.js";
import {
  calculateSmeDeliveryPoints,
  calculateSmeDeliveryPercentage,
  calculateSmeSupervision,
  calculateSmeQualityPercentage,
  isSmeCampaignDeliveryOnTime,
  isEligibleSmeTeamMember,
} from "../src/utils/smeKpi.js";

test("SME campaign delivery is on time through midnight IST for its shift date", () => {
  assert.equal(
    isSmeCampaignDeliveryOnTime("2026-12-10T22:30:00+05:30"),
    true,
  );
  assert.equal(
    isSmeCampaignDeliveryOnTime("2026-12-10T23:59:59.999+05:30"),
    true,
  );
  assert.equal(
    isSmeCampaignDeliveryOnTime("2026-12-11T00:00:00+05:30"),
    true,
  );
  assert.equal(
    isSmeCampaignDeliveryOnTime("2026-12-11T00:00:00.001+05:30"),
    false,
  );
  assert.equal(isSmeCampaignDeliveryOnTime("not a date"), false);
});

test("calculates one shared delivery percentage from KPI and incentive points", () => {
  assert.equal(
    calculateSmeDeliveryPercentage({
      deliveryKpiPoints: 5.14,
      deliveryIncentivePoints: 6.86,
    }),
    85.71,
  );
});

test("awards SME delivery points by on-time share, capped at 6 KPI and 8 incentive points", () => {
  assert.deepEqual(calculateSmeDeliveryPoints(3, 4), {
    deliveryKpiPoints: 4.5,
    deliveryIncentivePoints: 6,
  });
  assert.deepEqual(calculateSmeDeliveryPoints(5, 4), {
    deliveryKpiPoints: 6,
    deliveryIncentivePoints: 8,
  });
  assert.deepEqual(calculateSmeDeliveryPoints(0, 0), {
    deliveryKpiPoints: 0,
    deliveryIncentivePoints: 0,
  });
});

test("calculates SME quality from Overall CDQA less qualified-lead disqualifications", () => {
  const quality = calculateSmeQualityPercentage({
    overallCDQA: 420,
    cdqaDisqualified: 14,
  });

  assert.ok(Math.abs(quality - ((420 - 14) / 420) * 100) < 1e-9);
  assert.equal(calculateSmeQualityPercentage({}), null);

  const score = calculateMonthlyScore({
    designation: "Subject Matter Expert (SME)",
    cdqaCount: 420,
    monthlyTarget: 380,
    qualityPercentage: quality,
  });
  assert.equal(score.qualityPoints, 38.67);

  const incentive = calculateIncentivePoints({
    designation: "Subject Matter Expert (SME)",
    productivityPercentage: 110.53,
    qualityPercentage: quality,
  });
  assert.ok(Math.abs(incentive.incentiveQualityPoints - 19.3333333333) < 1e-9);
});

test("calculates SME KPI points using capped productivity and monthly weights", () => {
  const score = calculateMonthlyScore({
    designation: "Subject Matter Expert (SME)",
    cdqaCount: 110.75,
    monthlyTarget: 100,
    qualityPercentage: 98.19,
    attendancePoints: 1,
    attendancePercentage: 90.91,
    supervisionPoints: 10,
    deliveryKpiPoints: 5.14,
    adhocTaskPoints: 7.2,
    managerPoints: 2,
  });

  assert.equal(score.productivityPoints, 30);
  assert.equal(score.qualityPoints, 39.28);
  assert.equal(score.attendancePoints, 1);
  assert.equal(score.supervisionPoints, 10);
  assert.equal(score.deliveryKpiPoints, 5.14);
  assert.equal(score.adhocTaskPoints, 7.2);
  assert.equal(score.totalScore, 94.62);
});

test("calculates SME incentive points with separate delivery points", () => {
  const points = calculateIncentivePoints({
    designation: "Subject Matter Expert (SME)",
    productivityPercentage: 110.75,
    qualityPercentage: 98.19,
    attendancePercentage: 90.91,
    supervisionPercentage: 100,
    deliveryIncentivePoints: 6.86,
  });

  assert.ok(Math.abs(points.incentiveProductivityPoints - 55) < 1e-9);
  assert.equal(points.incentiveQualityPoints, 19.638);
  assert.equal(points.incentiveSupervisionPoints, 16);
  assert.equal(points.incentiveDeliveryPoints, 6.86);
  assert.equal(points.incentiveAttendancePoints, 1);
  assert.equal(points.finalPoints, 98.498);
});

test("applies completed direct-report target supervision thresholds", () => {
  const scores = (count, missedCount) =>
    Array.from({ length: count }, (_, index) => ({
      monthlyTarget: 100,
      overallCDQA: index < missedCount ? 99 : 100,
    }));

  assert.equal(calculateSmeSupervision(scores(8, 1)).supervisionPoints, 10);
  assert.equal(calculateSmeSupervision(scores(8, 2)).supervisionPoints, 8);
  assert.equal(calculateSmeSupervision(scores(8, 3)).supervisionPoints, 6);
  assert.equal(calculateSmeSupervision(scores(8, 4)).supervisionPoints, 0);
  assert.equal(calculateSmeSupervision([]).supervisionPercentage, null);
});

test("limits the SME team to Research Analysts with six completed service months", () => {
  assert.equal(isEligibleSmeTeamMember("Research Analyst", 6), true);
  assert.equal(isEligibleSmeTeamMember("Senior Research Analyst", 7), true);
  assert.equal(isEligibleSmeTeamMember("Research Analyst", 5), false);
  assert.equal(isEligibleSmeTeamMember("Email Marketing Executive", 12), false);
});
