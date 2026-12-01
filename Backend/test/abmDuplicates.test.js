import assert from "node:assert/strict";
import test from "node:test";
import { checkAbmDuplicates } from "../src/utils/abmDuplicates.js";

const makeRecord = (overrides = {}) => ({
  companyName: "Example Corp",
  companyNameKey: "example corp",
  domain: "example.com",
  domainKey: "example.com",
  disposition: "Interested",
  ...overrides,
});

test("allows an existing company and domain with a different disposition", () => {
  const existing = [makeRecord()];
  const rows = [{
    rowNumber: 2,
    record: makeRecord({ disposition: "Not Interested" }),
  }];

  assert.equal(checkAbmDuplicates(rows, existing)[0].duplicate, false);
});

test("rejects an existing company or domain with the same disposition", () => {
  const existing = [makeRecord()];
  const rows = [
    { rowNumber: 2, record: makeRecord({ domain: "other.com", domainKey: "other.com" }) },
    { rowNumber: 3, record: makeRecord({ companyName: "Other Corp", companyNameKey: "other corp" }) },
  ];

  assert.deepEqual(
    checkAbmDuplicates(rows, existing).map((row) => row.duplicate),
    [true, true],
  );
});

test("allows disposition changes within a file but rejects repeated combinations", () => {
  const rows = [
    { rowNumber: 2, record: makeRecord() },
    { rowNumber: 3, record: makeRecord({ disposition: "Not Interested" }) },
    { rowNumber: 4, record: makeRecord({ disposition: "Interested" }) },
  ];

  assert.deepEqual(
    checkAbmDuplicates(rows, []).map((row) => row.duplicate),
    [false, false, true],
  );
});
