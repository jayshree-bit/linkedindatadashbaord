import assert from "node:assert/strict";
import test from "node:test";
import { getProductivityVisibleUsers } from "../src/utils/productivityAccess.js";

const users = [
  { _id: "employee-1", managerId: "manager-1" },
  { _id: "employee-2", managerId: "manager-2" },
  { _id: "unassigned", managerId: null },
];

test("managers see only employees assigned to their account", () => {
  assert.deepEqual(
    getProductivityVisibleUsers(users, "manager-1", false).map((user) => user._id),
    ["employee-1"],
  );
});

test("admins retain access to all productivity employees", () => {
  assert.deepEqual(getProductivityVisibleUsers(users, "admin-1", true), users);
});
