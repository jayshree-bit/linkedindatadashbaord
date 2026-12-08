import assert from "node:assert/strict";
import test from "node:test";
import ProductivityMonthlyAdjustment from "../src/models/ProductivityMonthlyAdjustment.js";
import { getOverallCdqa } from "../src/services/productivity.service.js";
import { calculateMonthlyScore } from "../src/utils/productivityScore.js";
import {
  getAppliedAdjustmentCount,
  isAdjustmentCountApproved,
} from "../src/utils/productivityAdjustments.js";

test("adds monthly adjustment count to converted CDQA, CD, and ABM totals", () => {
  assert.equal(
    getOverallCdqa({
      cdqaConverted: 12,
      cdConverted: 4.4,
      abmConverted: 1.2,
      adjustmentCount: 3,
    }),
    20.6,
  );
});

test("productivity percentage and points use Overall CDQA", () => {
  const base = calculateMonthlyScore({ cdqaCount: 20, monthlyTarget: 100 });
  const withAdjustment = calculateMonthlyScore({
    cdqaCount: getOverallCdqa({
      cdqaConverted: 20,
      adjustmentCount: 5,
    }),
    monthlyTarget: 100,
  });

  assert.equal(base.productivityPercentage, 20);
  assert.equal(withAdjustment.productivityPercentage, 25);
  assert.ok(withAdjustment.productivityPoints > base.productivityPoints);
});

test("monthly adjustment records are unique per employee and month", () => {
  const adjustmentIndex = ProductivityMonthlyAdjustment.schema.indexes().find(
    ([fields, options]) =>
      fields.employeeId === 1 &&
      fields.month === 1 &&
      fields.year === 1 &&
      options.unique === true,
  );
  assert.ok(adjustmentIndex);
});

test("only approved adjustment requests contribute to productivity", () => {
  assert.equal(getAppliedAdjustmentCount({ adjustmentCount: 6, status: "pending" }), 0);
  assert.equal(getAppliedAdjustmentCount({ adjustmentCount: 6, status: "rejected" }), 0);
  assert.equal(getAppliedAdjustmentCount({ adjustmentCount: 6, status: "approved" }), 6);
  assert.equal(getAppliedAdjustmentCount({ adjustmentCount: 6 }), 6);
  assert.equal(isAdjustmentCountApproved({ status: "rejected" }), false);
});
