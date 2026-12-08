import assert from "node:assert/strict";
import test from "node:test";
import { resolveUploaderEmployeeCode } from "../src/utils/uploaderEmployeeCode.js";

test("accepts a matching employee code despite casing or surrounding spaces", () => {
  assert.equal(
    resolveUploaderEmployeeCode(" vm0301 ", {
      _id: "user-1",
      employeeCode: "VM0301",
    }),
    "VM0301",
  );
});

test("rejects an upload that does not contain an employee code", () => {
  assert.throws(
    () =>
      resolveUploaderEmployeeCode("", {
        _id: "user-1",
        employeeCode: "VM0301",
      }),
    (error) =>
      error.status === 400 &&
      /Employee Code is required in the uploaded record/.test(error.message),
  );
});

test("rejects a submitted employee code that differs from the uploader's account", () => {
  assert.throws(
    () =>
      resolveUploaderEmployeeCode("VM0302", {
        _id: "user-1",
        employeeCode: "VM0301",
      }),
    (error) =>
      error.status === 400 &&
      /does not match your account Employee Code/.test(error.message),
  );
});

test("rejects uploads when the authenticated account has no employee code", () => {
  assert.throws(
    () => resolveUploaderEmployeeCode("VM0301", { _id: "user-1" }),
    (error) =>
      error.status === 400 &&
      /does not have an Employee Code configured/.test(error.message),
  );
});
