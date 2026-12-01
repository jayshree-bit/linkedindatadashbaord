import assert from "node:assert/strict";
import test from "node:test";
import { isCallVerifiedMissing } from "../src/utils/callVerified.js";

test("treats blank, NA, and dash values as missing", () => {
  for (const value of ["", "  ", "NA", " nA ", "-"]) {
    assert.equal(isCallVerifiedMissing(value), true);
  }
});

test("accepts actual Call Verified values", () => {
  for (const value of ["Yes", "No", "Verified", "Not Verified"]) {
    assert.equal(isCallVerifiedMissing(value), false);
  }
});
