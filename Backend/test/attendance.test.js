import assert from "node:assert/strict";
import test from "node:test";
import {
  getAttendanceBonus,
  getAttendanceStatus,
} from "../src/utils/attendance.js";

const currentShift = { date: "2026-12-02", active: true };

test("marks a weekday present when any supported upload exists", () => {
  assert.equal(
    getAttendanceStatus("2026-12-02", { cdqa: 0, cd: 1, abm: 0 }, currentShift),
    "Present",
  );
});

test("marks an elapsed weekday absent when there were no uploads", () => {
  assert.equal(
    getAttendanceStatus("2026-12-01", { cdqa: 0, cd: 0, abm: 0 }, currentShift),
    "Absent",
  );
});

test("marks Saturdays and Sundays off regardless of upload counts", () => {
  assert.equal(
    getAttendanceStatus("2026-12-05", { cdqa: 1 }, currentShift),
    "Off",
  );
  assert.equal(
    getAttendanceStatus("2026-12-06", { cdqa: 0 }, currentShift),
    "Off",
  );
});

test("does not mark future or inactive current weekdays absent", () => {
  assert.equal(
    getAttendanceStatus("2026-12-03", { cdqa: 0 }, currentShift),
    "Upcoming",
  );
  assert.equal(
    getAttendanceStatus("2026-12-02", { cdqa: 0 }, { ...currentShift, active: false }),
    "Upcoming",
  );
});

test("awards one monthly attendance point for up to two absent weekdays only", () => {
  assert.equal(getAttendanceBonus(0), 1);
  assert.equal(getAttendanceBonus(1), 1);
  assert.equal(getAttendanceBonus(2), 1);
  assert.equal(getAttendanceBonus(3), 0);
});
