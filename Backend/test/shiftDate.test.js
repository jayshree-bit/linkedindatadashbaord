import assert from "node:assert/strict";
import test from "node:test";
import { getShiftDate, stampShiftUploadRecord } from "../src/utils/shiftDate.js";

test("calculates shift dates in Asia/Kolkata, including both shift boundaries", () => {
  assert.equal(getShiftDate("2026-12-01T14:30:00.000Z"), "2026-12-01");
  assert.equal(getShiftDate("2026-12-02T13:00:00.000Z"), "2026-12-02");
  assert.equal(getShiftDate("2026-12-01T18:30:00.000Z"), "2026-12-01");
  assert.equal(getShiftDate("2026-12-01T22:00:00.000Z"), "2026-12-01");
  assert.equal(getShiftDate("2026-12-01T23:30:00.000Z"), "2026-12-01");
  assert.equal(getShiftDate("2026-12-01T23:31:00.000Z"), null);
  assert.equal(getShiftDate("2026-12-02T12:59:00.000Z"), null);
});

test("stamps the shift date separately from the actual upload timestamp", () => {
  const uploadedAt = new Date("2026-12-01T19:30:00.000Z");
  const record = stampShiftUploadRecord({ emailAddress: "lead@example.com" }, uploadedAt);

  assert.equal(record.date.toISOString(), "2026-12-01T00:00:00.000Z");
  assert.equal(record.createdAt, uploadedAt);
  assert.equal(record.updatedAt, uploadedAt);
});

test("does not assign a shift date outside the shift", () => {
  const uploadedAt = new Date("2026-12-02T12:59:00.000Z");
  const existingDate = new Date("2026-11-30T00:00:00.000Z");
  const record = stampShiftUploadRecord({ date: existingDate }, uploadedAt);

  assert.equal(record.date, existingDate);
  assert.equal(record.createdAt, uploadedAt);
});
