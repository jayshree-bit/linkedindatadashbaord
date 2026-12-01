import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import { isManagerOrAdmin, restrictToUploader } from "../src/utils/recordAccess.js";

const employeeId = "65d1d6e4a344ef7f886e1234";

test("only manager and admin roles have manager data access", () => {
  assert.equal(isManagerOrAdmin({ role: { name: "Manager" } }), true);
  assert.equal(isManagerOrAdmin({ role: { name: "Admin" } }), true);
  assert.equal(isManagerOrAdmin({ role: { name: "User" } }), false);
});

test("uploader scope limits ordinary users to their own records", () => {
  const user = {
    _id: employeeId,
    name: "Aparna Arun Surve",
    role: { name: "User" },
  };
  const filter = restrictToUploader({ status: "Qualified" }, user);

  assert.deepEqual(filter, {
    $and: [
      { status: "Qualified" },
      {
        $or: [
          { uploadedBy: new mongoose.Types.ObjectId(employeeId) },
          {
            uploadedBy: null,
            uploadedByName: {
              $in: [/^Aparna Arun Surve$/i],
            },
          },
        ],
      },
    ],
  });
});

test("manager and admin queries remain unscoped", () => {
  const filter = { status: "Qualified" };
  assert.equal(
    restrictToUploader(filter, { role: { name: "Manager" } }),
    filter,
  );
});
