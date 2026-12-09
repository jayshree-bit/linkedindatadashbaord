import assert from "node:assert/strict";
import test from "node:test";
import {
  getChangedFieldNames,
  getIstCalendarMonthRange,
  getUtcCalendarMonthRange,
  isCurrentIstMonth,
  isRecordOwnedBy,
  matchAbmRecords,
  matchCdqaRecords,
  resolveUniqueMatch,
} from "../src/utils/recordUpdates.js";

test("limits editable records to the current IST month", () => {
  const now = new Date("2026-12-02T15:00:00.000Z");
  assert.equal(isCurrentIstMonth("2026-12-01T18:35:00.000Z", now), true);
  assert.equal(isCurrentIstMonth("2026-11-30T18:29:00.000Z", now), false);
  assert.equal(isCurrentIstMonth("not a date", now), false);
  const { start, end } = getIstCalendarMonthRange(2026, 12);
  assert.equal(start.toISOString(), "2026-11-30T18:30:00.000Z");
  assert.equal(end.toISOString(), "2026-12-31T18:30:00.000Z");
  const utcRange = getUtcCalendarMonthRange(2026, 10);
  assert.equal(utcRange.start.toISOString(), "2026-10-01T00:00:00.000Z");
  assert.equal(utcRange.end.toISOString(), "2026-11-01T00:00:00.000Z");
});

test("matches uploaded record ownership by user id or legacy uploader name", () => {
  assert.equal(
    isRecordOwnedBy(
      { uploadedBy: "user-1", uploadedByName: "Different Name" },
      { _id: "user-1" },
    ),
    true,
  );
  assert.equal(
    isRecordOwnedBy(
      { uploadedBy: null, uploadedByName: "Casey" },
      { username: "casey" },
    ),
    true,
  );
  assert.equal(
    isRecordOwnedBy(
      { uploadedBy: "user-2", uploadedByName: "Casey" },
      { _id: "user-1", username: "casey" },
    ),
    false,
  );
});

test("rejects ambiguous identifier matches and reports changed fields only", () => {
  const first = { _id: "record-1" };
  const second = { _id: "record-2" };
  assert.deepEqual(resolveUniqueMatch([first, first]), {
    record: first,
    ambiguous: false,
  });
  assert.deepEqual(resolveUniqueMatch([first, second]), {
    record: null,
    ambiguous: true,
  });
  assert.deepEqual(
    getChangedFieldNames(
      { firstName: "Sam", date: new Date("2026-12-01T00:00:00Z") },
      { firstName: "Sam", date: new Date("2026-12-02T00:00:00Z") },
    ),
    ["date"],
  );
});

test("matches CDQA records by either identity and ABM by company/domain plus disposition", () => {
  const emailRecord = {
    _id: "email-match",
    emailAddress: "lead@example.com",
    linkedinProfileLink: "",
  };
  const linkedinRecord = {
    _id: "linkedin-match",
    emailAddress: "",
    linkedinProfileLink: "https://linkedin.com/in/lead",
  };
  const cdqaMatches = matchCdqaRecords(
    {
      emailAddress: "LEAD@example.com",
      linkedinProfileLink: "https://linkedin.com/in/lead/",
    },
    [emailRecord, linkedinRecord],
  );
  assert.equal(resolveUniqueMatch(cdqaMatches).ambiguous, true);

  assert.equal(
    matchAbmRecords(
      { companyNameKey: "example inc", domainKey: "example.com", disposition: "Open" },
      [
        {
          _id: "abm-match",
          companyNameKey: "example inc",
          domainKey: "example.com",
          disposition: "OPEN",
        },
        {
          _id: "different-disposition",
          companyNameKey: "example inc",
          domainKey: "example.com",
          disposition: "Closed",
        },
      ],
    ).length,
    1,
  );
});
