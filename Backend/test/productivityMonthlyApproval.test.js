import assert from "node:assert/strict";
import test from "node:test";
import ProductivityMonthlyApproval from "../src/models/ProductivityMonthlyApproval.js";

test("monthly approvals are unique per employee and month", () => {
  const approvalIndex = ProductivityMonthlyApproval.schema.indexes().find(
    ([fields, options]) =>
      fields.employeeId === 1 &&
      fields.year === 1 &&
      fields.month === 1 &&
      options.unique === true,
  );
  assert.ok(approvalIndex);
});
