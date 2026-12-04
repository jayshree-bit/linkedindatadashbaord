import assert from "node:assert/strict";
import test from "node:test";
import {
  attendanceStatusFromCode,
  getAttendanceBonus,
  getAttendanceDayUnits,
  getAttendanceStatus,
} from "../src/utils/attendance.js";
import { parseAttendanceCsv } from "../src/utils/attendanceImport.js";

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
  assert.equal(getAttendanceBonus(1.5), 1);
  assert.equal(getAttendanceBonus(2), 1);
  assert.equal(getAttendanceBonus(3), 0);
  assert.equal(getAttendanceBonus(2.5), 0);
});

test("maps month-end attendance codes and counts half days fractionally", () => {
  assert.equal(attendanceStatusFromCode("W"), "Week Off");
  assert.equal(attendanceStatusFromCode("L (VL)"), "Leave");
  assert.equal(attendanceStatusFromCode("L (BL)"), "Leave");
  assert.equal(attendanceStatusFromCode("H"), "Holiday");
  assert.equal(attendanceStatusFromCode("HD"), "Half Day");
  assert.equal(attendanceStatusFromCode(""), "Not Recorded");
  assert.deepEqual(getAttendanceDayUnits("Half Day"), {
    present: 0.5,
    absent: 0.5,
  });
  assert.throws(() => attendanceStatusFromCode("UNKNOWN"), /Unsupported attendance code/);
});

test("parses month-end CSV attendance and ignores employees outside the supplied scope", async () => {
  const headers = [
    "Emp Code",
    ...Array.from({ length: 29 }, (_, index) =>
      String(index + 1).padStart(2, "0"),
    ),
  ];
  const csv = [
    headers.join(","),
    ["EMP001", "P", "HD", "L (VL)", "L (BL)", "W", "H", "A"]
      .concat(Array(22).fill(""))
      .join(","),
    ["OUTSIDE", ...Array(29).fill("P")].join(","),
  ].join("\n");
  const result = await parseAttendanceCsv(Buffer.from(csv), {
    users: [{ _id: "employee-1", employeeCode: "EMP001" }],
    month: 2,
    year: 2024,
  });

  assert.equal(result.employeeCount, 1);
  assert.equal(result.ignoredEmployeeCount, 1);
  assert.equal(result.records.length, 29);
  assert.deepEqual(
    result.records.slice(0, 8).map((record) => record.status),
    [
      "Present",
      "Half Day",
      "Leave",
      "Leave",
      "Week Off",
      "Holiday",
      "Absent",
      "Not Recorded",
    ],
  );
  assert.equal(result.records[28].date, "2024-02-29");
});

test("rejects attendance CSVs with missing day columns or duplicate employees", async () => {
  const shortCsv = Buffer.from("Emp Code,01\nEMP001,P");
  const user = { _id: "employee-1", employeeCode: "EMP001" };
  await assert.rejects(
    parseAttendanceCsv(shortCsv, { users: [user], month: 2, year: 2024 }),
    /missing the day 02 column/i,
  );

  const headers = [
    "Emp Code",
    ...Array.from({ length: 28 }, (_, index) => String(index + 1)),
  ];
  const row = ["EMP001", ...Array(28).fill("P")].join(",");
  const duplicateCsv = Buffer.from(
    [headers.join(","), row, row].join("\n"),
  );
  await assert.rejects(
    parseAttendanceCsv(duplicateCsv, { users: [user], month: 2, year: 2023 }),
    /appears more than once/i,
  );
});
