import ExcelJS from "exceljs";
import * as svc from "../services/data.service.js";
import Prospect from "../models/Prospect.js";
import { randomUUID } from "crypto";
import User from '../models/User.js';
import mongoose from 'mongoose';
import { logUserActivity } from "../services/userActivity.service.js";
import { emitImportCompleted } from '../utils/importNotifications.js';
import { hasPermission } from "../utils/permissions.js";
const PY_URL = process.env.PY_SCRAPER_URL || "http://192.168.1.142:9000";
const DOMAIN_HISTORY_API_URL =
  process.env.DOMAIN_HISTORY_API_URL ||
  "http://192.168.1.142:7000/api/history";
import LinkedinUpdateLog from '../models/LinkedinUpdateLog.js';

const IST = '+05:30';
/* ====================================================================
   Excel header -> Prospect schema field
   ==================================================================== */
const PROSPECT_COLUMN_MAP = {
  "employee code": "employeeCode",
  "employee name": "employeeName",
  date: "date",
  campaign: "campaign",

  "first name": "firstName",
  "last name": "lastName",
  "company name": "companyName",
  "email address": "emailAddress",
  "specific title": "specificTitle",
  "job level": "jobLevel",
  "job role": "jobRole",
  "FAX": "FAX",

  "address 1": "address1",
  "address 2": "address2",
  city: "city",
  state: "state",
  zipcode: "zipcode",
  country: "country",

  "main industry": "mainIndustry",
  industry: "industry",
  "sub industry": "industry",
  "see all employee size": "seeAllEmployeeSize",
  "employee size": "employeeSize",
  "exact revenue": "exactRevenue",
  revenue: "revenue",

  "company domain": "companyDomain",
  website: "website",
  "company linkedin url": "companyLinkedinUrl",
  "linkedin profile link": "linkedinProfileLink",
  "linkedin profile link sn": "linkedinProfileLinkSN",
  "revenue link": "revenueLink",

  "sic code": "sicCode",
  "naics code": "naicsCode",
  "prospect tenure": "prospectTenure",
  "ra comments": "raComment",
  "ra comment": "raComment",
  "address link": "addressLink",
  "call notes": "callNotes",
  dispositions: "dispositions",

  note1: "note1",
  note2: "note2",
  note3: "note3",

  status: "status",
  "primary reason": "primaryReason",
  "qa comment": "qaComment",
  "ebb status": "ebbStatus",
  "auditor name": "auditorName",
  "audit date": "auditDate",
};




const EMPTY_STATS = { total: 0, qualified: 0, disqualified: 0 };
const LIST_LIMIT = 200;
const loggedLinkedinJobs = new Set();
export const getProspectDashboardStats = async (req, res, next) => {
  try {
    const employeeName = String(req.query.uploadedByName || '').trim();
    const includeLists = req.query.includeLists === 'true';

    // One aggregation: group by employeeName (case-insensitive). Blank names are
    // counted in the global totals only.
    const rows = await Prospect.aggregate([
      {
        $group: {
          _id: { $toLower: { $trim: { input: { $ifNull: ['$uploadedByName', ''] } } } },
          label: { $first: '$uploadedByName' },
          total: { $sum: 1 },
          qualified: { $sum: { $cond: [{ $eq: ['$status', 'Qualified'] }, 1, 0] } },
          disqualified: { $sum: { $cond: [{ $eq: ['$status', 'DisQualified'] }, 1, 0] } },
        },
      },
    ]);

    const global = { ...EMPTY_STATS };
    const employees = [];

    for (const row of rows) {
      global.total += row.total;
      global.qualified += row.qualified;
      global.disqualified += row.disqualified;

      if (row._id) {
        employees.push({
          _id: row.label,            // the employee name is the id used by the UI
          name: row.label,
          email: '',
          stats: {
            total: row.total,
            qualified: row.qualified,
            disqualified: row.disqualified,
          },
        });
      }
    }

    employees.sort((a, b) => a.name.localeCompare(b.name));

    let selectedUser = null;
    let selectedStats = global;
    let qualifiedList = [];
    let disqualifiedList = [];

    if (employeeName) {
      selectedUser =
        employees.find((e) => e.name.toLowerCase() === employeeName.toLowerCase()) || null;

      if (!selectedUser) {
        return res.status(404).json({ success: false, message: 'Employee not found' });
      }

      selectedStats = selectedUser.stats;

      if (includeLists) {
        const listQuery = (status) =>
          Prospect.find({ employeeName: selectedUser.name, status })
            .collation({ locale: 'en', strength: 2 })   // case-insensitive match
            .sort({ createdAt: -1 })
            .limit(LIST_LIMIT)
            .lean();

        [qualifiedList, disqualifiedList] = await Promise.all([
          listQuery('Qualified'),
          listQuery('DisQualified'),
        ]);
      }
    }

    return res.status(200).json({
      success: true,
      data: {
        global,
        selectedUser,
        stats: selectedStats,
        users: employees,      // left side list
        qualifiedList,
        disqualifiedList,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getDashboard = async (req, res, next) => {
  try {
    console.log(" function call")
    const data = await svc.getDashboard(req.query);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
};
/* ====================================================================
   Generic CRUD handlers
   ==================================================================== */
const wrap = (fn) => async (req, res, next) => {
  try {
    res.json(await fn(req));
  } catch (e) {
    next(e);
  }
};

// req.query carries page, limit, search, sortBy, sortOrder and filters.
export const getAll = wrap((req) =>
  svc.list(req.params.resource, req.query, req.user),
);

export const getCompanyById = wrap((req) => svc.getCompanyById(req.params.id));

export const getProspectDetails = wrap((req) =>
  svc.getProspectDetails(
    req.params.id,
    hasPermission(req.user, "company", "view"),
  ),
);

export const getCompanyDomainHistory = async (req, res, next) => {
  const domain =
    typeof req.query.domain === "string" ? req.query.domain.trim() : "";

  if (!domain || domain.length > 253) {
    return res.status(400).json({ message: "A valid domain is required." });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const historyUrl = new URL(DOMAIN_HISTORY_API_URL);
    historyUrl.searchParams.set("domain", domain);

    const response = await fetch(historyUrl, { signal: controller.signal });
    if (!response.ok) {
      return res.status(502).json({
        message: "The domain history service could not complete the request.",
      });
    }

    let result;
    try {
      result = await response.json();
    } catch {
      return res.status(502).json({
        message: "The domain history service returned an invalid response.",
      });
    }

    if (!result || !Array.isArray(result.rows)) {
      return res.status(502).json({
        message: "The domain history service returned an invalid response.",
      });
    }

    return res.json(result);
  } catch (error) {
    if (error.name === "AbortError") {
      return res.status(504).json({ message: "Domain history request timed out." });
    }
    return next(error);
  } finally {
    clearTimeout(timeout);
  }
};

export const add = wrap((req) => svc.create(req.params.resource, req.body));

export const edit = wrap((req) =>
  svc.update(req.params.resource, req.params.id, req.body, req.user),
);

export const del = wrap(async (req) => {
  await svc.remove(req.params.resource, req.params.id, req.user);
  return { ok: true };
});

// Distinct values for the column filter checklist.
export const distinctValues = wrap((req) =>
  svc.distinct(req.params.resource, req.params.field, req.query, req.user),
);

/* ====================================================================
   Excel export (streams .xlsx, respects search + sort + column filters)
   ==================================================================== */

const MAX_EXPORT_ROWS = 100000;

const toCell = (value) => {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value;
  if (typeof value === "object") return JSON.stringify(value);
  return value;
};

export const exportExcel = async (req, res, next) => {
  const { resource } = req.params;
  let cursor;

  try {
    // Columns the user currently sees: [{ key, name }]
    let requested = [];
    try {
      requested = JSON.parse(req.query.columns || "[]");
    } catch {
      requested = [];
    }

    let columns = (Array.isArray(requested) ? requested : [])
      .filter((c) => c && typeof c.key === "string" && c.key)
      .slice(0, 100)
      .map((c) => ({ key: c.key, name: String(c.name || c.key) }));

    let dbFields = columns.map((c) => svc.fieldFor(resource, c.key));
    let first = null;

    if (columns.length > 0) {
      // Projection: only the visible columns are read from MongoDB.
      cursor = svc.exportCursor(resource, req.query, dbFields, req.user);
    } else {
      // No columns sent: read everything and use the first record's keys.
      cursor = svc.exportCursor(resource, req.query, [], req.user);
      first = await cursor.next();
      columns = Object.keys(first || {})
        .filter((k) => !["_id", "__v"].includes(k))
        .map((k) => ({ key: k, name: k }));
      dbFields = columns.map((c) => svc.fieldFor(resource, c.key));
    }

    const stamp = new Date().toISOString().slice(0, 10);

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${resource}-${stamp}.xlsx"`,
    );
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Accel-Buffering", "no"); // stops nginx from buffering the stream

    const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
      stream: res,
      useStyles: true,
      useSharedStrings: false,
      zip: { zlib: { level: 1 } }, // fast compression
    });

    const sheet = workbook.addWorksheet(resource, {
      views: [{ state: "frozen", ySplit: 1 }],
    });

    sheet.columns = columns.map((c) => ({
      width: Math.min(40, Math.max(14, c.name.length + 4)),
    }));
    sheet.autoFilter = { from: "A1", to: { row: 1, column: columns.length } };

    const header = sheet.addRow(columns.map((c) => c.name));
    header.font = { bold: true, color: { argb: "FFFFFFFF" } };
    header.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF4F46E5" },
    };
    header.commit();

    // Array rows are faster than keyed-object rows.
    const writeRow = (doc) => {
      const values = new Array(dbFields.length);
      for (let i = 0; i < dbFields.length; i++) {
        values[i] = toCell(doc[dbFields[i]]);
      }
      sheet.addRow(values).commit();
    };

    // Stop reading if the browser cancels the download.
    let closed = false;
    res.on("close", () => {
      closed = true;
    });

    let count = 0;
    if (first) {
      writeRow(first);
      count += 1;
    }
    for await (const doc of cursor) {
      if (closed || count >= MAX_EXPORT_ROWS) break;
      writeRow(doc);
      count += 1;
    }

    await sheet.commit();
    await workbook.commit();
  } catch (e) {
    if (cursor) cursor.close().catch(() => {});
    if (res.headersSent) res.destroy(e);
    else next(e);
  }
};
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const exportJobs = new Map();
const EXPORT_TTL_MS = 15 * 60 * 1000;

const cleanupJob = (id) => {
  const job = exportJobs.get(id);
  if (job?.file) fs.promises.unlink(job.file).catch(() => {});
  exportJobs.delete(id);
};

const parseColumns = (raw) => {
  let requested = [];
  try {
    requested = JSON.parse(raw || "[]");
  } catch {
    requested = [];
  }
  return (Array.isArray(requested) ? requested : [])
    .filter((c) => c && typeof c.key === "string" && c.key)
    .slice(0, 100)
    .map((c) => ({ key: c.key, name: String(c.name || c.key) }));
};

async function buildExportFile(job, resource, query, user) {
  let cursor;
  try {
    let columns = parseColumns(query.columns);
    let dbFields = columns.map((c) => svc.fieldFor(resource, c.key));
    let first = null;

    if (columns.length) {
      cursor = svc.exportCursor(resource, query, dbFields, user);
    } else {
      cursor = svc.exportCursor(resource, query, [], user);
      first = await cursor.next();
      columns = Object.keys(first || {})
        .filter((k) => !["_id", "__v"].includes(k))
        .map((k) => ({ key: k, name: k }));
      dbFields = columns.map((c) => svc.fieldFor(resource, c.key));
    }

    const file = path.join(os.tmpdir(), `export-${job.id}.xlsx`);
    const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
      filename: file,
      useStyles: true,
      useSharedStrings: false,
      zip: { zlib: { level: 1 } },
    });
    const sheet = workbook.addWorksheet(resource, {
      views: [{ state: "frozen", ySplit: 1 }],
    });

    sheet.columns = columns.map((c) => ({
      width: Math.min(40, Math.max(14, c.name.length + 4)),
    }));
    sheet.autoFilter = { from: "A1", to: { row: 1, column: columns.length } };

    const header = sheet.addRow(columns.map((c) => c.name));
    header.font = { bold: true, color: { argb: "FFFFFFFF" } };
    header.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF4F46E5" },
    };
    header.commit();

    const writeRow = (doc) => {
      const values = new Array(dbFields.length);
      for (let i = 0; i < dbFields.length; i++) {
        values[i] = toCell(doc[dbFields[i]]);
      }
      sheet.addRow(values).commit();
    };

    let count = 0;
    if (first) {
      writeRow(first);
      count += 1;
    }
    for await (const doc of cursor) {
      if (count >= MAX_EXPORT_ROWS) break;
      writeRow(doc);
      count += 1;
      if (count % 500 === 0) job.processed = count;
    }

    await sheet.commit();
    await workbook.commit();

    job.processed = count;
    job.file = file;
    job.fileName = `${resource}-${new Date().toISOString().slice(0, 10)}.xlsx`;
    job.state = "done";
  } catch (e) {
    if (cursor) cursor.close().catch(() => {});
    job.state = "failed";
    job.error = e.message || "Export failed.";
  } finally {
    setTimeout(() => cleanupJob(job.id), EXPORT_TTL_MS).unref?.();
  }
}

export const startExport = (req, res) => {
  const job = {
    id: randomUUID(),
    userId: String(req.user?._id || req.user?.id || ""),
    state: "running",
    processed: 0,
    file: null,
    fileName: "",
    error: null,
  };
  exportJobs.set(job.id, job);

  res.status(202).json({ jobId: job.id });

  // Not awaited: the response is already sent.
  buildExportFile(job, req.params.resource, req.query, req.user);
};

const ownJob = (req) => {
  const job = exportJobs.get(req.params.jobId);
  const uid = String(req.user?._id || req.user?.id || "");
  return job && job.userId === uid ? job : null;
};

export const exportStatus = (req, res) => {
  const job = ownJob(req);
  if (!job) {
    return res.status(404).json({ message: "Export not found or expired." });
  }
  res.json({ state: job.state, processed: job.processed, error: job.error });
};

export const exportFile = (req, res) => {
  const job = ownJob(req);
  if (!job || job.state !== "done" || !job.file) {
    return res.status(404).json({ message: "Export not ready or expired." });
  }
  res.download(job.file, job.fileName);
};

/* ====================================================================
   Excel import (Prospects)
   ==================================================================== */
const ALLOWED_STATUSES = ["Qualified", "DisQualified"];
const INSERT_CHUNK = 1000;
const LOOKUP_CHUNK = 5000;
const RAW_PROSPECT_COLLECTION = "raw_prospect";
const importJobs = new Map();
const JOB_TTL_MS = 30 * 60 * 1000;
const updateJob = (job, patch) =>
  Object.assign(job, patch, { updatedAt: Date.now() });
const scale = (from, to, done, total) =>
  total > 0 ? Math.round(from + ((to - from) * done) / total) : to;

const normalizeHeader = (value) =>
  String(value ?? "")
    .trim()
    .toLowerCase();

const normalizeEmail = (value) =>
  String(value || "")
    .trim()
    .toLowerCase();

const normalizeLinkedIn = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\/+$/, "");

const toDate = (v) => {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};
const dayStr = (d) => d.toISOString().slice(0, 10); // compare by day, ignore time

function getExcelValue(cell) {
  const value = cell.value;

  if (value == null) return "";

  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }

  if (typeof value === "object") {
    if (value.hyperlink) return value.hyperlink;
    if (value.richText) {
      return value.richText.map((part) => part.text).join("");
    }
    if (value.text != null) return value.text;
    if (value.result != null) return value.result;
    return "";
  }

  return value;
}

const chunk = (arr, size) => {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

// ordered:false keeps going on bad rows; a BulkWriteError still reports what got in.
const insertInChunks = async (docs, onChunk) => {
  let inserted = 0;
  let done = 0;
  const errors = [];

  for (const part of chunk(docs, INSERT_CHUNK)) {
    try {
      const res = await Prospect.insertMany(part, { ordered: false });
      inserted += res.length;
    } catch (err) {
      inserted += err.insertedDocs?.length || 0;
      errors.push(err.message);
    }
    done += part.length;
    onChunk?.(done);
  }

  return { inserted, errors };
};

// Reads the first sheet and maps headers -> schema fields.
async function parseProspectsFromBuffer(buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);

  const sheet = workbook.worksheets[0];
  if (!sheet) return { rows: [], worksheetName: "" };

  // Header row -> { colNumber: fieldName }
  const colToField = {};
  const headersByColumn = {};
  sheet.getRow(1).eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const header = String(getExcelValue(cell) ?? "").trim();
    const field = PROSPECT_COLUMN_MAP[normalizeHeader(header)];
    if (field) colToField[colNumber] = field;
    if (header) headersByColumn[colNumber] = header;
  });

  const prospects = [];

  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return;

    const prospect = {};
    const rawData = Object.entries(headersByColumn).map(
      ([columnNumber, column]) => ({
        column,
        value: row.getCell(Number(columnNumber)).value ?? null,
      }),
    );
    let hasData = false;

    for (const [colNumber, field] of Object.entries(colToField)) {
      let value = getExcelValue(row.getCell(Number(colNumber)));
      if (typeof value === "string") value = value.trim();
      if (field === "emailAddress") {
        value = String(value).replace(/^mailto:/i, "");
      }
      if (value !== "" && value != null) {
        prospect[field] = String(value);
        hasData = true;
      }
    }

    if (rawData.some(({ value }) => value !== null && value !== "")) {
      prospects.push({
        prospect,
        rawData,
        rowNumber,
        hasMappedData: hasData,
      });
    }
  });

  return { rows: prospects, worksheetName: sheet.name };
}

async function saveDisqualifiedProspectsToRaw(
  entries,
  { importId, importBatchId, fileName, worksheetName, uploader, onChunk },
) {
  const collection = mongoose.connection.db.collection(RAW_PROSPECT_COLLECTION);
  const importedAt = new Date();
  const documents = entries.map(
    ({ prospect, rawData: sourceData, rowNumber }) => {
      const rawData = sourceData.map((cell) => ({ ...cell }));
      const prospectData = Object.fromEntries(
        Object.entries(Prospect.schema.paths)
          .filter(([field]) => !["_id", "__v"].includes(field))
          .map(([field, schemaPath]) => {
            if (prospect[field] !== undefined) return [field, prospect[field]];
            const defaultValue = schemaPath.defaultValue;
            return [
              field,
              defaultValue === undefined
                ? null
                : typeof defaultValue === "function"
                  ? defaultValue()
                  : defaultValue,
            ];
          }),
      );
      const statusCell = rawData.find(
        ({ column }) => normalizeHeader(column) === "status",
      );
      if (statusCell) statusCell.value = "DisQualified";
      else rawData.push({ column: "Status", value: "DisQualified" });
      prospectData.status = "DisQualified";
      prospectData.importBatchId = importBatchId;
      prospectData.createdAt = importedAt;
      prospectData.updatedAt = importedAt;

      return {
        ...prospectData,
        __v: 0,
        rawData,
        _rawImport: {
          importId,
          resource: "prospect",
          sourceFile: fileName,
          worksheet: worksheetName,
          rowNumber,
          uploadedBy: String(uploader.id),
          uploadedByName: uploader.name,
          importedAt,
        },
      };
    },
  );
  let processed = 0;

  for (const part of chunk(documents, INSERT_CHUNK)) {
    try {
      const result = await collection.insertMany(part, { ordered: true });
      processed += result.insertedCount;
    } catch (error) {
      throw new Error(
        `Could not save DisQualified rows to ${RAW_PROSPECT_COLLECTION} starting at row ${processed + 2}: ${error.message}`,
      );
    }
    onChunk?.(processed);
  }

  return processed;
}
const NO_UPDATE = new Set([
  "employeeName", "employeeCode", "status",
  "uploadedBy", "uploadedByName", "importBatchId",
]);

// field -> readable label, taken from PROSPECT_COLUMN_MAP (first header wins)
const FIELD_LABEL = {};
for (const [header, field] of Object.entries(PROSPECT_COLUMN_MAP)) {
  if (!FIELD_LABEL[field]) {
    FIELD_LABEL[field] = header.replace(/\b\w/g, (c) => c.toUpperCase());
  }
}

// Only read the fields we compare, not whole documents.
const DIFF_PROJECTION = Object.fromEntries(
  [...new Set([...Object.values(PROSPECT_COLUMN_MAP), "status"])].map((f) => [f, 1]),
);

// Compares values from the Excel row with the stored record.
const buildDiff = (existing, src) => {
  const changes = {};
  for (const [field, raw] of Object.entries(src)) {
    if (NO_UPDATE.has(field)) continue;
    let next = String(raw ?? "").trim();
    if (!next) continue;
    let old = String(existing[field] ?? "").trim();

    if (field === "date") {
      const nd = toDate(next);
      if (!nd) continue; // unreadable date: never overwrite
      const od = toDate(existing.date);
      next = dayStr(nd);
      old = od ? dayStr(od) : "";
    }
    if (field === "emailAddress") next = normalizeEmail(next);
    if (field === "linkedinProfileLink") next = normalizeLinkedIn(next);

    if (old !== next) changes[field] = { old, new: next };
  }
  return changes;
};

const applyUpdates = async (ops, onChunk) => {
  let modified = 0;
  let failed = 0;
  let done = 0;
  const errors = [];

  for (const part of chunk(ops, INSERT_CHUNK)) {
    let ok = 0;
    try {
      const r = await Prospect.bulkWrite(part, { ordered: false });
      ok = r.modifiedCount ?? part.length;
    } catch (err) {
      ok = err.result?.modifiedCount ?? err.modifiedCount ?? 0;
      errors.push(err.message);
    }
    modified += ok;
    failed += part.length - ok;
    done += part.length;
    onChunk?.(done);
  }
  return { modified, failed, errors };
};
// Looks up existing prospects in batches so huge $in lists stay fast.
async function findExisting(emails, linkedinUrls, onStep) {
  const byEmail = new Map();
  const byLinkedIn = new Map();

  // Prefer a Qualified record if several share the same key.
  const put = (map, key, doc) => {
    if (!key) return;
    const cur = map.get(key);
    if (!cur || (cur.status !== "Qualified" && doc.status === "Qualified")) {
      map.set(key, doc);
    }
  };

  const emailParts = chunk(emails, LOOKUP_CHUNK);
  const urlParts = chunk(linkedinUrls, LOOKUP_CHUNK);
  const totalSteps = emailParts.length + urlParts.length;
  let step = 0;

  for (const part of emailParts) {
    const docs = await Prospect.find(
      { emailAddress: { $in: part } },
      DIFF_PROJECTION,
    ).lean();
    docs.forEach((d) => put(byEmail, normalizeEmail(d.emailAddress), d));
    onStep?.(++step, totalSteps);
  }

  for (const part of urlParts) {
    const docs = await Prospect.find(
      { linkedinProfileLink: { $in: part } },
      DIFF_PROJECTION,
    ).lean();
    docs.forEach((d) => put(byLinkedIn, normalizeLinkedIn(d.linkedinProfileLink), d));
    onStep?.(++step, totalSteps);
  }

  return { byEmail, byLinkedIn };
}

// Adjust to your auth middleware: it must expose the logged-in user's id and display name.
const getUploader = (req) => {
  const u = req.user || {};
  return {
    id: u._id || u.id || u.userId || null,
    name: u.name || u.fullName || u.employeeName || u.username || "",
    code: u.employeeCode || "",
  };
};

async function runImportJob(
  job,
  { buffer, fileName, selectedStatus, uploader, io }
) {
  try {
    updateJob(job, {
      stage: "Reading file",
      percent: 3,
      processed: null,
      total: null,
    });

    const { rows: parsedRows, worksheetName } =
      await parseProspectsFromBuffer(buffer);
    const importEntries =
      selectedStatus === "DisQualified"
        ? parsedRows
        : parsedRows.filter((entry) => entry.hasMappedData);
    if (!importEntries.length) {
      return updateJob(job, {
        state: "failed",
        error: "No valid rows or recognised column headers found in the file.",
      });
    }

    const importBatchId = randomUUID();

    const rows = importEntries.map(({ prospect: p }) => ({
      ...p,
      employeeName: p.employeeName || uploader.name,
      employeeCode: p.employeeCode || uploader.code,
      status: selectedStatus,
      uploadedBy: uploader.id,
      uploadedByName: uploader.name,
      importBatchId,
      emailAddress: normalizeEmail(p.emailAddress),
      linkedinProfileLink: normalizeLinkedIn(p.linkedinProfileLink),
    }));

    updateJob(job, { percent: 10, totalRows: rows.length });

    const summary = {
      selectedStatus,
      importBatchId,
      uploadedBy: uploader.id,
      employeeName: uploader.name,
      totalRows: rows.length,
    };

    /* ---------- DisQualified: no duplicate check ---------- */
    if (selectedStatus === "DisQualified") {
      const rawImportId = randomUUID();
      updateJob(job, {
        stage: "Saving DisQualified rows to Raw Prospects",
        processed: 0,
        total: rows.length,
      });

      const savedCount = await saveDisqualifiedProspectsToRaw(
        importEntries.map((entry, index) => ({
          ...entry,
          prospect: rows[index],
        })),
        {
          importId: rawImportId,
          importBatchId,
          fileName,
          worksheetName,
          uploader,
          onChunk: (done) =>
            updateJob(job, {
              processed: done,
              percent: scale(10, 99, done, rows.length),
            }),
        },
      );

      updateJob(job, {
        state: "done",
        percent: 100,
        processed: rows.length,
        result: {
          message: `${savedCount} DisQualified entries were saved to Raw Prospects and will not appear in All Prospects.`,
          ...summary,
          importedCount: 0,
          rawSavedCount: savedCount,
          rawCollectionName: RAW_PROSPECT_COLLECTION,
          rawImportId,
          failedCount: rows.length - savedCount,
          duplicateCheckPerformed: false,
        },
      });

      await emitImportCompleted(io, {
        type: "prospect",
        uploaderName: uploader.name || "Unknown user",
        totalImported: 0,
        qualifiedCount: 0,
        disqualifiedCount: savedCount,
        status: "success",
        message: `${uploader.name || "A user"} saved ${savedCount} DisQualified prospects to Raw Prospects`,
      });

      return job;
    }

    /* ---------- Qualified: skip duplicates ---------- */
    updateJob(job, {
      stage: "Checking duplicates",
      processed: null,
      total: null,
    });

    const emails = [
      ...new Set(rows.map((p) => p.emailAddress).filter(Boolean)),
    ];
    const linkedinUrls = [
      ...new Set(rows.map((p) => p.linkedinProfileLink).filter(Boolean)),
    ];

      const { byEmail, byLinkedIn } = await findExisting(
      emails,
      linkedinUrls,
      (done, total) => updateJob(job, { percent: scale(10, 30, done, total) }),
    );

    const seenEmails = new Set();
    const seenLinkedIn = new Set();
    const uniqueRows = [];
    const duplicates = [];
    const updateOps = [];
    const updatedList = [];
    let unchangedCount = 0;

    rows.forEach((row, i) => {
      const src = importEntries[i].prospect; // original Excel values (no injected defaults)
      const email = row.emailAddress;
      const linkedin = row.linkedinProfileLink;

      const existing =
        (email && byEmail.get(email)) ||
        (linkedin && byLinkedIn.get(linkedin)) ||
        null;
      const inFile =
        (email && seenEmails.has(email)) ||
        (linkedin && seenLinkedIn.has(linkedin));

      const skip = (reason) =>
        duplicates.push({
          firstName: row.firstName || "",
          lastName: row.lastName || "",
          emailAddress: email,
          linkedinProfileLink: linkedin,
          reason,
        });

      if (inFile) return skip("Duplicate row in uploaded Excel");

      if (email) seenEmails.add(email);
      if (linkedin) seenLinkedIn.add(linkedin);
      const fileStatus = String(src.status || "").trim().toLowerCase();
      if (fileStatus && fileStatus !== "qualified") {
        return skip(`Status in file is "${src.status}", not Qualified`);
      }
      if (existing) {
        if (existing.status !== "Qualified") {
          return skip("Exists as DisQualified, not updated");
        }
         const excelDate = toDate(src.date);
          const storedDate = toDate(existing.date);

          if (!excelDate) {
            return skip("No valid date in Excel row, cannot compare with existing date");
          }
          if (storedDate && dayStr(excelDate) <= dayStr(storedDate)) {
            return skip(
              `Excel date (${dayStr(excelDate)}) is not newer than existing date (${dayStr(storedDate)}), not updated`,
            );
          }
        const changes = buildDiff(existing, src);
        const fields = Object.keys(changes);
        if (!fields.length) {
          unchangedCount += 1;
          return;
        }

        updateOps.push({
          updateOne: {
            filter: { _id: existing._id },
            update: {
              $set: Object.fromEntries(fields.map((f) => [f, changes[f].new])),
            },
          },
        });
        updatedList.push({
          id: String(existing._id),
          firstName: existing.firstName || "",
          lastName: existing.lastName || "",
          emailAddress: existing.emailAddress || email,
          linkedinProfileLink: existing.linkedinProfileLink || linkedin,
          changes: fields.map((f) => ({
            field: f,
            label: FIELD_LABEL[f] || f,
            old: changes[f].old,
            new: changes[f].new,
          })),
        });
        return;
      }

      uniqueRows.push(row);
    });

    const totalWork = updateOps.length + uniqueRows.length;

    /* ---- 1) update existing ---- */
    updateJob(job, {
      stage: "Updating existing rows",
      percent: 30,
      processed: 0,
      total: totalWork,
    });

    const upd = await applyUpdates(updateOps, (done) =>
      updateJob(job, {
        processed: done,
        percent: scale(30, 99, done, totalWork),
      }),
    );

    /* ---- 2) insert new ---- */
    updateJob(job, { stage: "Saving new rows" });

    const { inserted, errors } = await insertInChunks(uniqueRows, (done) => {
      const all = updateOps.length + done;
      updateJob(job, {
        processed: all,
        percent: scale(30, 99, all, totalWork),
      });
    });

    updateJob(job, {
      state: "done",
      percent: 100,
      processed: totalWork,
      result: {
        message: "Qualified Excel import completed.",
        ...summary,
        importedCount: inserted,
        updatedCount: upd.modified,
        unchangedCount,
        failedCount: uniqueRows.length - inserted + upd.failed,
        duplicateCount: duplicates.length,
        duplicateCheckPerformed: true,
        duplicates: duplicates.slice(0, 500),
        updated: updatedList.slice(0, 200),
        ...((errors.length || upd.errors.length) && {
          errors: [...errors, ...upd.errors].slice(0, 5),
        }),
      },
    });

    await emitImportCompleted(io, {
      type: "prospect",
      uploaderName: uploader.name || "Unknown user",
      totalImported: inserted,
      qualifiedCount: inserted,
      disqualifiedCount: 0,
      status: "success",
      message: `${uploader.name || "A user"} imported ${inserted} new and updated ${upd.modified} Qualified prospects`,
    });

    return job;
  } catch (err) {
    return updateJob(job, {
      state: "failed",
      error: err.message || "Import failed.",
    });
  }
}

export async function importProspectsExcel(req, res, next) {
  try {
    const selectedStatus = String(req.body.status || "").trim();

    if (!ALLOWED_STATUSES.includes(selectedStatus)) {
      return res.status(400).json({
        message: "Select Qualified or DisQualified before uploading.",
      });
    }

    if (!req.file) {
      return res.status(400).json({ message: "Please upload an Excel file." });
    }

    const uploader = getUploader(req);
    if (!uploader.id) {
      return res
        .status(401)
        .json({ message: "Could not identify the uploading user." });
    }
    if (!uploader.name) {
      const u = await User.findById(uploader.id).select("name email").lean();
      uploader.name = u?.name || u?.email || "";
    }
    const sentUploadedBy = String(req.body.uploadedBy || "").trim();
    if (sentUploadedBy && sentUploadedBy !== String(uploader.id)) {
      return res
        .status(403)
        .json({ message: "Uploader does not match the logged-in user." });
    }
    const job = {
      id: randomUUID(),
      userId: String(uploader.id),
      state: "running", // running | done | failed
      stage: "Queued",
      percent: 0,
      processed: null,
      total: null,
      totalRows: 0,
      result: null,
      error: null,
      updatedAt: Date.now(),
    };

    importJobs.set(job.id, job);
    setTimeout(() => importJobs.delete(job.id), JOB_TTL_MS).unref?.();

    res.status(202).json({ jobId: job.id });

    // Not awaited on purpose: the response is already sent.
  const io = req.app.get('io');

runImportJob(job, {
  buffer: req.file.buffer,
  fileName: req.file.originalname,
  selectedStatus,
  uploader,
  io,
});
  } catch (error) {
    next(error);
  }
}

export function getImportStatus(req, res) {
  const job = importJobs.get(req.params.jobId);
  const uploader = getUploader(req);

  // Only the user who started the import can see it.
  if (!job || String(uploader.id) !== job.userId) {
    return res.status(404).json({
      message:
        "Import job not found. It may have expired or the server restarted.",
    });
  }

  const { id, userId, ...status } = job;
  return res.json(status);
}


/* ====================================================================
   Company list filter (upload Excel of domains / company names)
   ==================================================================== */
const COMPANY_LIST_TTL_MS = 60 * 60 * 1000;
const MAX_LIST_ITEMS = 5000;
export const companyLists = new Map(); // id -> { userId, domains, names }

const DOMAIN_HEADERS = ["company domain", "domain", "website", "company website"];
const NAME_HEADERS = ["company name", "company", "organization", "name"];

const cleanDomain = (v) =>
  String(v || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/[/?#].*$/, "");

export async function uploadCompanyList(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({ message: "Please upload an Excel file." });
    }

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(req.file.buffer);
    const sheet = workbook.worksheets[0];
    if (!sheet) return res.status(400).json({ message: "The file is empty." });

    let domainCol = null;
    let nameCol = null;
    sheet.getRow(1).eachCell({ includeEmpty: false }, (cell, col) => {
      const h = normalizeHeader(getExcelValue(cell));
      if (!domainCol && DOMAIN_HEADERS.includes(h)) domainCol = col;
      if (!nameCol && NAME_HEADERS.includes(h)) nameCol = col;
    });

    if (!domainCol && !nameCol) {
      return res.status(400).json({
        message: 'Add a "Company Domain" and/or "Company Name" column header.',
      });
    }

    const domains = new Set();
    const names = new Set();

    sheet.eachRow({ includeEmpty: false }, (row, n) => {
      if (n === 1) return;
      if (domainCol) {
        const d = cleanDomain(getExcelValue(row.getCell(domainCol)));
        if (d) domains.add(d);
      }
      if (nameCol) {
        const nm = String(getExcelValue(row.getCell(nameCol)) || "").trim();
        if (nm) names.add(nm);
      }
    });

    if (domains.size + names.size === 0) {
      return res.status(400).json({ message: "No company values found." });
    }
    if (domains.size > MAX_LIST_ITEMS || names.size > MAX_LIST_ITEMS) {
      return res.status(400).json({
        message: `Too many values (max ${MAX_LIST_ITEMS} per column).`,
      });
    }

    const id = randomUUID();
    companyLists.set(id, {
      userId: String(req.user?._id || req.user?.id || ""),
      domains: [...domains],
      names: [...names],
    });
    setTimeout(() => companyLists.delete(id), COMPANY_LIST_TTL_MS).unref?.();

    res.json({
      listId: id,
      domainCount: domains.size,
      nameCount: names.size,
    });
  } catch (e) {
    next(e);
  }
}

export async function companyListSample(req, res, next) {
  try {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Company List");

    sheet.columns = [
      { header: "Company Domain", key: "domain", width: 32 },
      { header: "Company Name", key: "name", width: 32 },
    ];
    sheet.addRows([
      ["acme.com", "Acme Inc"],
      ["globex.com", "Globex Corporation"],
    ]);
    sheet.getRow(1).font = { bold: true };

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="company-list-sample.xlsx"',
    );
    await workbook.xlsx.write(res);
    res.end();
  } catch (e) {
    next(e);
  }
}


export const updateLinkedinProfiles = async (req, res, next) => {
  try {
    if (req.params.resource !== "prospect") {
      return res.status(400).json({ message: "Only prospects are supported." });
    }
    const records = req.body.records || [];
    const ids = records.map((r) => r._id).filter(Boolean);
    if (!ids.length) return res.status(400).json({ message: "No records selected." });

    const r = await fetch(`${PY_URL}/api/prospects/update-linkedin`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    const data = await r.json();
    if (!r.ok) return res.status(r.status).json({ message: data.detail || "Scraper error" });

    void logUserActivity(req, {
      action: "LINKEDIN_UPDATE_STARTED",
      description: `Started LinkedIn profile update for ${ids.length} prospect(s)`,
      resource: "prospect",
      resourceId: data.jobId || null,
      metadata: {
        jobId: data.jobId || null,
        selectedCount: ids.length,
        prospectIds: ids,
      },
    });

    res.status(202).json(data);
  } catch (e) {
    next(e);
  }
};

export const linkedinUpdateStatus = async (req, res, next) => {
  try {
    const jobId = req.params.jobId;
    const r = await fetch(`${PY_URL}/api/prospects/update-linkedin/${jobId}`);
    const data = await r.json();

    const finished = ["done", "stopped", "failed"].includes(data?.state);
    if (r.ok && finished && !loggedLinkedinJobs.has(jobId)) {
      const results = Array.isArray(data.results) ? data.results : [];
      const disqualifiedIds = [
        ...new Set(
          results
            .filter((result) => result.status === "disqualified")
            .map((result) => String(result.id || ""))
            .filter((id) => mongoose.isValidObjectId(id)),
        ),
      ].map((id) => new mongoose.Types.ObjectId(id));
      if (disqualifiedIds.length) {
        await Prospect.updateMany(
          { _id: { $in: disqualifiedIds } },
          {
            $set: {
              status: "DisQualified",
              updatedAt: new Date(),
            },
          },
        );
      }

      loggedLinkedinJobs.add(jobId);
      setTimeout(() => loggedLinkedinJobs.delete(jobId), 60 * 60 * 1000).unref?.();

      const count = (s) => results.filter((x) => x.status === s).length;
      const skipped = count("skipped");
      const failed = count("failed");

      void logUserActivity(req, {
        action: "LINKEDIN_UPDATE_COMPLETED",
        description: `LinkedIn profile update ${data.state}: ${results.length}/${data.total ?? results.length} processed`,
        resource: "prospect",
        resourceId: jobId,
        metadata: {
          jobId,
          state: data.state,
          total: data.total ?? results.length,
          processed: results.length,
          updated: results.length - skipped - failed,
          disqualified: count("disqualified"),
          skipped,
          failed,
          error: data.error || null,
          results: results.slice(0, 200).map((x) => ({
            id: x.id,
            name: x.name,
            status: x.status,
            summary: x.summary || (typeof x.detail === "string" ? x.detail : ""),
          })),
        },
      });
    }

    res.status(r.status).json(data);
  } catch (e) {
    next(e);
  }
};

export const linkedinAutoUpdateStatus = async (req, res, next) => {
  try {
    const response = await fetch(`${PY_URL}/api/prospects/auto-update/status`);
    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({
        message: data.detail || "Could not read LinkedIn scheduler status.",
      });
    }
    return res.json(data);
  } catch (error) {
    return next(error);
  }
};

const buildLogQuery = ({ from, to, jobId }) => {
  const q = {};
  if (jobId) q.jobId = jobId;
  if (from || to) {
    q.createdAt = {};
    if (from) q.createdAt.$gte = new Date(`${from}T00:00:00.000${IST}`);
    if (to) q.createdAt.$lte = new Date(`${to}T23:59:59.999${IST}`);
  }
  return q;
};

const LINKEDIN_REPORT_STATUSES = [
  { key: "updated", label: "Nurture Updated" },
  { key: "company_changed", label: "Company Changed" },
  { key: "title_changed", label: "Title Changed" },
  { key: "disqualified", label: "Disqualified" },
  { key: "failed", label: "Failed" },
  { key: "skipped", label: "Skipped" },
  { key: "other", label: "Other" },
];

const isValidReportDate = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const parseLinkedinReportOptions = (query) => {
  const { period, from, to } = query;
  if (!["daily", "monthly", "quarterly"].includes(period)) {
    return { error: "Period must be daily, monthly, or quarterly." };
  }
  if ((from && !isValidReportDate(from)) || (to && !isValidReportDate(to))) {
    return { error: "Dates must use the YYYY-MM-DD format." };
  }
  if (from && to && from > to) {
    return { error: '"From" date must be on or before "To" date.' };
  }
  return { period, from, to };
};

const createLinkedinStatusReport = async ({ period, from, to }) => {
  const localDate = { date: "$createdAt", timezone: "Asia/Kolkata" };
  let periodExpression;

  if (period === "daily") {
    periodExpression = {
      $dateToString: {
        format: "%Y-%m-%d",
        date: "$createdAt",
        timezone: "Asia/Kolkata",
      },
    };
  } else if (period === "monthly") {
    periodExpression = {
      $dateToString: {
        format: "%Y-%m",
        date: "$createdAt",
        timezone: "Asia/Kolkata",
      },
    };
  } else {
    periodExpression = {
      $concat: [
        { $toString: { $year: localDate } },
        "-Q",
        {
          $toString: {
            $ceil: { $divide: [{ $month: localDate }, 3] },
          },
        },
      ],
    };
  }

  const grouped = await LinkedinUpdateLog.aggregate([
    { $match: buildLogQuery({ from, to }) },
    {
      $group: {
        _id: {
          period: periodExpression,
          status: { $ifNull: ["$status", ""] },
        },
        count: { $sum: 1 },
      },
    },
  ]);
  const statusKeys = LINKEDIN_REPORT_STATUSES.map(({ key }) => key);
  const rowsByPeriod = new Map();
  const totals = { total: 0, ...Object.fromEntries(statusKeys.map((key) => [key, 0])) };

  for (const entry of grouped) {
    const periodKey = entry._id.period;
    const statusKey = statusKeys.includes(entry._id.status)
      ? entry._id.status
      : "other";
    let row = rowsByPeriod.get(periodKey);
    if (!row) {
      row = {
        period: periodKey,
        total: 0,
        ...Object.fromEntries(statusKeys.map((key) => [key, 0])),
      };
      rowsByPeriod.set(periodKey, row);
    }

    row.total += entry.count;
    row[statusKey] += entry.count;
    totals.total += entry.count;
    totals[statusKey] += entry.count;
  }

  return {
    period,
    timezone: "Asia/Kolkata",
    statuses: LINKEDIN_REPORT_STATUSES,
    rows: [...rowsByPeriod.values()].sort((a, b) =>
      a.period.localeCompare(b.period),
    ),
    totals,
  };
};

export const getLinkedinLogs = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Number(req.query.limit) || 20);
    const q = buildLogQuery(req.query);
    const [rows, total] = await Promise.all([
      LinkedinUpdateLog.find(q).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      LinkedinUpdateLog.countDocuments(q),
    ]);
    res.json({ rows, page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) });
  } catch (e) {
    next(e);
  }
};

export const getLinkedinStatusReport = async (req, res, next) => {
  const options = parseLinkedinReportOptions(req.query);
  if (options.error) {
    return res.status(400).json({ message: options.error });
  }

  try {
    return res.json(await createLinkedinStatusReport(options));
  } catch (error) {
    return next(error);
  }
};

export const exportLinkedinStatusReport = async (req, res, next) => {
  const options = parseLinkedinReportOptions(req.query);
  if (options.error) {
    return res.status(400).json({ message: options.error });
  }

  try {
    const report = await createLinkedinStatusReport(options);
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("LinkedIn Status Report");
    const columns = [
      { header: "Period", key: "period", width: 18 },
      { header: "Total", key: "total", width: 12 },
      ...LINKEDIN_REPORT_STATUSES.map(({ key, label }) => ({
        header: label,
        key,
        width: Math.max(14, label.length + 2),
      })),
    ];
    sheet.columns = columns;
    sheet.getRow(1).font = { bold: true };
    for (const row of report.rows) sheet.addRow(row);
    sheet.addRow({ period: "TOTAL", ...report.totals }).font = { bold: true };
    sheet.autoFilter = {
      from: "A1",
      to: `${String.fromCharCode(64 + columns.length)}1`,
    };
    sheet.views = [{ state: "frozen", ySplit: 1 }];

    const dateSuffix = [options.from, options.to].filter(Boolean).join("-to-") || "all";
    const filename = `linkedin-update-${options.period}-report-${dateSuffix}.xlsx`;
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${filename}"`,
    );
    await workbook.xlsx.write(res);
    return res.end();
  } catch (error) {
    return next(error);
  }
};

export const exportLinkedinLogs = async (req, res, next) => {
  try {
    const q = buildLogQuery(req.query);
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('LinkedIn Update Log');

    ws.columns = [
      { header: 'Date & Time', key: 'createdAt', width: 22 },
      { header: 'Prospect', key: 'name', width: 28 },
      { header: 'LinkedIn URL', key: 'linkedinUrl', width: 55 },
      { header: 'Result', key: 'status', width: 16 },
      { header: 'Details', key: 'details', width: 70 },
      { header: 'Changes', key: 'changes', width: 80 },   // <-- 1. NEW column
      { header: 'Job ID', key: 'jobId', width: 38 },
    ];
    ws.getRow(1).font = { bold: true };

    for await (const d of LinkedinUpdateLog.find(q).sort({ createdAt: -1 }).lean().cursor()) {
      // 2. REPLACES the old ws.addRow({...}) call
      const row = ws.addRow({
        ...d,
        changes: '',
        createdAt: d.createdAt
          ? new Date(d.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
          : '',
      });

      if (d.changes?.length) {
        const richText = [];
        d.changes.forEach((c, i) => {
          if (i) richText.push({ text: '\n' });
          richText.push({ text: `${c.label}: `, font: { bold: true } });
          richText.push({ text: c.old || '-', font: { color: { argb: 'FFDC2626' } } });
          richText.push({ text: '  →  ' });
          richText.push({ text: c.new, font: { color: { argb: 'FF16A34A' } } });
        });
        row.getCell('changes').value = { richText };
        row.getCell('changes').alignment = { wrapText: true, vertical: 'top' };
      }
    }

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="linkedin-update-log.xlsx"');
    await wb.xlsx.write(res);
    res.end();
  } catch (e) {
    next(e);
  }
};

//delete prospect by id

export const deleteProspects = async (req, res, next) => {
  try {
    const ids = Array.isArray(req.body.ids) ? req.body.ids : [];
    if (!ids.length) {
      return res.status(400).json({ message: 'No records selected.' });
    }

    const uploader = getUploader(req);
    if (req.body.source === 'raw') {
      const uniqueIds = [...new Set(ids.map((id) => String(id || '').trim()))];
      if (uniqueIds.length > 1000) {
        return res.status(400).json({ message: 'Max 1000 records per delete.' });
      }

      const validIds = uniqueIds
        .filter((id) => mongoose.isValidObjectId(id))
        .map((id) => new mongoose.Types.ObjectId(id));
      const invalidCount = uniqueIds.length - validIds.length;
      if (!validIds.length) {
        return res.status(400).json({
          message: 'No valid raw prospect IDs were provided.',
          deleted: 0,
          invalidCount,
        });
      }

      const result = await mongoose.connection.db
        .collection('raw_prospect')
        .deleteMany({
          _id: { $in: validIds },
          rawData: {
            $elemMatch: {
              column: { $regex: /^status$/i },
              value: { $regex: /^disqualified$/i },
            },
          },
        });
      const deleted = result.deletedCount || 0;
      const skipped = uniqueIds.length - deleted - invalidCount;

      void logUserActivity(req, {
        action: 'PROSPECT_DELETED',
        description: `Permanently deleted ${deleted} DisQualified raw prospect(s); ${skipped} skipped`,
        resource: 'prospect',
        metadata: {
          deleted,
          skipped,
          invalidCount,
          requested: ids.length,
          source: 'raw_prospect',
        },
      });

      return res.json({
        success: true,
        deleted,
        skipped,
        invalidCount,
      });
    }

    const result = await svc.removeDisqualifiedProspects(ids, {
      id: uploader.id,
      name: uploader.name,
    });

    void logUserActivity(req, {
      action: 'PROSPECT_DELETED',
      description: `Deleted ${result.deleted} DisQualified prospect(s); ${result.skipped} skipped`,
      resource: 'prospect',
      metadata: { ...result, requested: ids.length },
    });

    if (result.deleted === 0) {
      return res.status(400).json({
        message: 'Only DisQualified prospects can be deleted. Nothing was deleted.',
        ...result,
      });
    }

    res.json({ success: true, ...result });
  } catch (e) {
    next(e);
  }
};

export const getDisqualifiedList = wrap((req) => svc.listDisqualified(req.query));