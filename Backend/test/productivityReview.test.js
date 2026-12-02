import assert from "node:assert/strict";
import test from "node:test";
import { getMonthLifecycle } from "../src/utils/productivityReview.js";

test("classifies review months against the current month", () => {
  assert.equal(getMonthLifecycle(2026, 11, 2026, 12), "completed");
  assert.equal(getMonthLifecycle(2026, 12, 2026, 12), "current");
  assert.equal(getMonthLifecycle(2027, 1, 2026, 12), "future");
  assert.equal(getMonthLifecycle(2025, 12, 2026, 1), "completed");
});
