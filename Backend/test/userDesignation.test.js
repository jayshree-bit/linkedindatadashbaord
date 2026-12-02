import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import User from "../src/models/User.js";

const userFields = {
  email: "employee@example.com",
  password: "hashed-password",
  role: new mongoose.Types.ObjectId(),
};

test("designation is optional for user accounts", () => {
  const user = new User(userFields);
  assert.equal(user.validateSync(), undefined);
  assert.equal(user.designation, "");
});

test("user designation accepts the configured choices only", () => {
  const user = new User({
    ...userFields,
    designation: "Research Analyst",
  });
  assert.equal(user.validateSync(), undefined);

  const invalidUser = new User({
    ...userFields,
    designation: "Other",
  });
  assert.ok(invalidUser.validateSync().errors.designation);
});
