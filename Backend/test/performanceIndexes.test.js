import assert from "node:assert/strict";
import test from "node:test";
import Abm from "../src/models/Abm.js";
import Cd from "../src/models/Cd.js";
import Cdqa from "../src/models/Cdqa.js";

const hasIndex = (Model, expectedFields) =>
  Model.schema.indexes().some(([fields]) =>
    Object.keys(expectedFields).every(
      (field) => fields[field] === expectedFields[field],
    ),
  );

test("CDQA and CD have indexes for productivity and quality lookups", () => {
  for (const Model of [Cdqa, Cd]) {
    assert.ok(hasIndex(Model, { uploadedByName: 1, createdAt: 1 }));
    assert.ok(hasIndex(Model, { employeeCode: 1, createdAt: 1 }));
    assert.ok(hasIndex(Model, { emailAddress: 1 }));
    assert.ok(hasIndex(Model, { linkedinProfileLink: 1 }));
  }
});

test("ABM has indexes for productivity legacy uploader lookups", () => {
  assert.ok(hasIndex(Abm, { uploadedByName: 1, createdAt: 1 }));
  assert.ok(hasIndex(Abm, { employeeCode: 1, createdAt: 1 }));
});
