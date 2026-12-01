import assert from "node:assert/strict";
import test from "node:test";
import { normalizePermissionOverrides } from "../src/services/user.service.js";

test("ignores null team defaults outside productivity", () => {
  const overrides = Object.fromEntries(
    ["dashboard", "prospect", "company", "cdqa", "cd", "abm", "productivity", "user"]
      .map((resource) => [
        resource,
        { view: null, edit: null, team: null },
      ]),
  );

  assert.deepEqual(normalizePermissionOverrides(overrides), {});
});

test("keeps team access restricted to productivity", () => {
  assert.throws(
    () => normalizePermissionOverrides({ dashboard: { team: true } }),
    /Team access is only available for productivity/,
  );
  assert.deepEqual(
    normalizePermissionOverrides({ productivity: { team: true } }),
    { productivity: { team: true, view: true } },
  );
});
