import assert from "node:assert/strict";
import test from "node:test";
import ImportNotification from "../src/models/ImportNotification.js";

test("supports recipient-scoped adjustment notifications", () => {
  const notification = new ImportNotification({
    recipientId: "507f1f77bcf86cd799439011",
    type: "adjustment-request",
    message: "An adjustment request is waiting for review.",
  });

  assert.equal(notification.validateSync(), undefined);
  assert.equal(notification.recipientId.toString(), "507f1f77bcf86cd799439011");
});

test("retains support for existing global import notifications", () => {
  const notification = new ImportNotification({
    type: "cdqa",
    message: "A CDQA upload completed.",
  });

  assert.equal(notification.validateSync(), undefined);
  assert.equal(notification.recipientId, null);
});
