import mongoose from "mongoose";
import dotenv from "dotenv";
import Abm from "../models/Abm.js";
import Cd from "../models/Cd.js";
import Cdqa from "../models/Cdqa.js";
import { getShiftDate } from "../utils/shiftDate.js";

dotenv.config();

const employeeCode = String(process.argv[2] ?? "").trim();
const applyChanges = process.argv.includes("--apply");

if (!employeeCode || employeeCode.startsWith("--")) {
  throw new Error(
    "Usage: node src/scripts/backfillEmployeeShiftDates.js <employeeCode> [--apply]",
  );
}

const backfillModel = async (Model) => {
  const collection = Model.collection;
  const cursor = collection.find(
    { employeeCode },
    { projection: { _id: 1, createdAt: 1, date: 1 } },
  );
  const operations = [];
  let matched = 0;
  let changed = 0;
  let missingCreatedAt = 0;

  for await (const record of cursor) {
    matched += 1;
    if (!(record.createdAt instanceof Date) || Number.isNaN(record.createdAt.getTime())) {
      missingCreatedAt += 1;
      continue;
    }

    const shiftDate = getShiftDate(record.createdAt);
    if (!shiftDate) {
      missingCreatedAt += 1;
      continue;
    }

    const expectedDate = new Date(`${shiftDate}T00:00:00.000Z`);
    if (record.date instanceof Date && record.date.getTime() === expectedDate.getTime()) {
      continue;
    }

    changed += 1;
    if (applyChanges) {
      operations.push({
        updateOne: {
          filter: { _id: record._id },
          update: { $set: { date: expectedDate } },
        },
      });
    }
  }

  if (operations.length) {
    await collection.bulkWrite(operations, { ordered: false });
  }

  return { collection: collection.collectionName, matched, changed, missingCreatedAt };
};

const run = async () => {
  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI is missing from the environment.");
  }

  await mongoose.connect(process.env.MONGO_URI);
  const results = [];
  for (const Model of [Cdqa, Cd, Abm]) {
    results.push(await backfillModel(Model));
  }

  console.log({
    employeeCode,
    mode: applyChanges ? "APPLIED" : "DRY RUN - no changes made",
    results,
  });
};

run()
  .catch((error) => {
    console.error("Employee shift-date backfill failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect().catch(() => {});
  });
