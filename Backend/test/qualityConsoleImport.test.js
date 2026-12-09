import assert from "node:assert/strict";
import test from "node:test";
import { Worker } from "node:worker_threads";
import XLSX from "@e965/xlsx";
import { hasPermission } from "../src/utils/permissions.js";
import {
  buildQualityConsoleRows,
  classifyQualityConsoleMatch,
  getQualityConsolePreview,
  isQualityConsoleParserResponse,
  normalizeEmailAddress,
  normalizeLinkedInProfileLink,
} from "../src/utils/qualityConsoleImport.js";
import { buildQualityConsoleStatusSummary } from "../src/utils/qualityConsoleSummary.js";

const headers = [
  "Employee Code",
  "RA",
  "Date",
  "Campaign",
  "Email Address",
  "LinkedIn Profile Link",
  "Lead Type",
  "Call Notes",
  "Status",
  "Primary Reason",
  "QA Comment",
  "EBB Status",
  "Auditor Name",
  "Audit Date",
  "Original Audited Email",
];

const workbookBuffer = (rows, bookType = "xlsx") => {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([headers, ...rows]),
    "Quality",
  );
  return XLSX.write(workbook, { bookType, type: "buffer", cellDates: true });
};

test("parses both XLSX and XLS workbooks and maps only nonblank quality fields", () => {
  const input = [
    "EMP001",
    "A. Person",
    "2026-12-01",
    "Campaign A",
    "  PERSON@example.com ",
    "https://www.linkedin.com/in/example/?trk=abc",
    "CDQA",
    "Checked by QA",
    "",
    "",
    "Looks good",
    "",
    "Auditor",
    new Date(Date.UTC(2026, 11, 3)),
    "",
  ];

  for (const bookType of ["xlsx", "xls"]) {
    const [row] = buildQualityConsoleRows(workbookBuffer([input], bookType));
    assert.equal(row.rowNumber, 2);
    assert.equal(row.leadType, "CDQA");
    assert.equal(row.normalizedEmail, "person@example.com");
    assert.equal(row.normalizedLinkedIn, "linkedin.com/in/example");
    assert.deepEqual(Object.keys(row.update).sort(), [
      "auditDate",
      "auditorName",
      "callNotes",
      "qaComment",
    ]);
    assert.equal(row.update.callNotes, "Checked by QA");
    assert.equal(row.update.qaComment, "Looks good");
    assert.equal(row.update.auditorName, "Auditor");
    assert.equal(row.update.auditDate.toISOString(), "2026-12-03T00:00:00.000Z");
  }
});

test("previews valid CDQA/CD rows and reports invalid rows with Excel row numbers", () => {
  const rows = buildQualityConsoleRows(
    workbookBuffer([
      ["EMP1", "A", "21-Oct-26", "", "a@b.com", "linkedin.com/in/a", "CDQA", "note"],
      ["EMP2", "B", "21-Oct-26", "", "", "linkedin.com/in/b", "CD", "note"],
      ["EMP3", "C", "21-Oct-26", "", "c@b.com", "linkedin.com/in/c", "Other", "note"],
    ]),
  );
  const preview = getQualityConsolePreview(rows);

  assert.equal(preview.totalRows, 3);
  assert.equal(preview.cdqaRows, 1);
  assert.equal(preview.cdRows, 1);
  assert.equal(preview.invalidRows, 2);
  assert.deepEqual(
    preview.invalidDetails.map((row) => row.rowNumber),
    [3, 4],
  );
  assert.match(preview.invalidDetails[0].reason, /Email Address is required/);
});

test("validates the Date column using workbook, day-first, and month-name formats", () => {
  const validRows = buildQualityConsoleRows(
    workbookBuffer([
      ["EMP1", "A", "21-Oct-26", "", "a@b.com", "linkedin.com/in/a", "CDQA", "note"],
      ["EMP2", "B", "21/10/2026", "", "b@b.com", "linkedin.com/in/b", "CD", "note"],
      ["EMP3", "C", "2026-10-21", "", "c@b.com", "linkedin.com/in/c", "CDQA", "note"],
    ]),
  );
  assert.ok(validRows.every((row) => row.errors.length === 0));
  assert.equal(validRows[0].date.toISOString(), "2026-10-21T00:00:00.000Z");

  const invalidRows = buildQualityConsoleRows(
    workbookBuffer([
      ["EMP1", "A", "31-Feb-26", "", "a@b.com", "linkedin.com/in/a", "CDQA", "note"],
      ["EMP2", "B", "", "", "b@b.com", "linkedin.com/in/b", "CD", "note"],
    ]),
  );
  assert.match(invalidRows[0].errors.join(" "), /Date must be valid/);
  assert.match(invalidRows[1].errors.join(" "), /Date is required/);
});

test("preserves Excel date cells as calendar dates in non-UTC timezones", () => {
  const [row] = buildQualityConsoleRows(
    workbookBuffer([
      [
        "VBS049",
        "Mohsin Momin",
        new Date(2026, 11, 9),
        "Database",
        "awright@vcm.com",
        "https://www.linkedin.com/in/arthurlwright",
        "CDQA",
        "Company IVR",
        "Disqualified",
        "Dead Contact",
        "Dead Contact",
        "-",
        "VBSQA05",
        "",
        "awright@vcm.com",
      ],
    ]),
  );

  assert.equal(row.date.toISOString(), "2026-12-09T00:00:00.000Z");
  assert.equal(row.source.date, "2026-12-09");
  assert.equal(
    classifyQualityConsoleMatch(row, [
      {
        _id: "december-ninth-record",
        emailAddress: "awright@vcm.com",
        linkedinProfileLink: "linkedin.com/in/arthurlwright",
        date: new Date("2026-12-09T00:00:00.000Z"),
      },
    ]).result,
    "matched",
  );
});

test("requires Lead Type, Email Address, and LinkedIn Profile Link headers", () => {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([["Email Address"], ["a@example.com"]]),
    "Missing columns",
  );

  assert.throws(
    () => buildQualityConsoleRows(XLSX.write(workbook, { type: "buffer" })),
    /Missing required column/,
  );
});

test("rejects empty and malformed workbook buffers with readable errors", () => {
  assert.throws(
    () => buildQualityConsoleRows(Buffer.alloc(0)),
    /uploaded workbook is empty or invalid/,
  );
  assert.throws(
    () => buildQualityConsoleRows(Buffer.from("not an Excel workbook")),
    /Could not read the workbook|Missing required column/,
  );
  assert.throws(
    () => getQualityConsolePreview(undefined),
    /did not return a valid row list/,
  );
});

test("ignores Node watch messages but accepts current and legacy parser responses", () => {
  assert.equal(isQualityConsoleParserResponse("watch:import"), false);
  assert.equal(isQualityConsoleParserResponse({ watch: "import" }), false);
  assert.equal(
    isQualityConsoleParserResponse({
      type: "quality-console-parse-result",
      rows: [],
    }),
    true,
  );
  assert.equal(isQualityConsoleParserResponse({ rows: [] }), true);
  assert.equal(isQualityConsoleParserResponse({ error: { message: "Invalid" } }), true);
});

test("groups quality status counts by employee code and falls back to uploader", () => {
  const summary = buildQualityConsoleStatusSummary(
    [
      {
        _id: "user-1",
        name: "Alex",
        employeeCode: "EMP001",
        designation: "Research Analyst",
        profilePhoto: "/uploads/profiles/alex.png",
      },
      {
        _id: "user-2",
        name: "Sam",
        employeeCode: "EMP002",
        designation: "Subject Matter Expert (SME)",
      },
    ],
    [
      {
        _id: { employeeCode: " emp001 ", uploadedBy: "other-user" },
        total: 5,
        qualified: 2,
        disqualified: 1,
      },
      {
        _id: { employeeCode: "", uploadedBy: "user-2" },
        total: 3,
        qualified: 0,
        disqualified: 3,
      },
    ],
    [
      {
        _id: { employeeCode: "emp001", uploadedBy: "user-1" },
        total: 5,
        qualified: 4,
        disqualified: 3,
      },
      {
        _id: { employeeCode: "emp002", uploadedBy: "user-1" },
        total: 7,
        qualified: 4,
        disqualified: 3,
      },
    ],
  );

  assert.deepEqual(
    summary.map(({
      employeeCode,
      designation,
      cdqaTotal,
      cdqaQualified,
      cdqaDisqualified,
      cdTotal,
      cdQualified,
      cdDisqualified,
      cdDisqualifiedConverted,
      qualified,
      disqualified,
      overallQualityPercentage,
    }) => ({
      employeeCode,
      designation,
      cdqaTotal,
      cdqaQualified,
      cdqaDisqualified,
      cdTotal,
      cdQualified,
      cdDisqualified,
      qualified,
      disqualified,
      overallQualityPercentage,
      cdDisqualifiedConverted,
    })),
    [
      {
        employeeCode: "EMP001",
        designation: "Research Analyst",
        cdqaTotal: 5,
        cdqaQualified: 2,
        cdqaDisqualified: 1,
        cdTotal: 5,
        cdQualified: 4,
        cdDisqualified: 3,
        cdDisqualifiedConverted: 1,
        qualified: 6,
        disqualified: 2,
        overallQualityPercentage: 66.67,
      },
      {
        employeeCode: "EMP002",
        designation: "Subject Matter Expert (SME)",
        cdqaTotal: 3,
        cdqaQualified: 0,
        cdqaDisqualified: 3,
        cdTotal: 7,
        cdQualified: 4,
        cdDisqualified: 3,
        cdDisqualifiedConverted: 1,
        qualified: 4,
        disqualified: 4,
        overallQualityPercentage: 0,
      },
    ],
  );
  assert.equal(summary[0].profilePhoto, "/uploads/profiles/alex.png");
});

test("matches only the same record by exact date, normalized email, and LinkedIn", () => {
  const row = {
    date: new Date("2026-10-21T00:00:00.000Z"),
    normalizedEmail: normalizeEmailAddress(" PERSON@example.com "),
    normalizedLinkedIn: normalizeLinkedInProfileLink(
      "https://www.linkedin.com/in/person/?trk=abc",
    ),
  };
  const sameRecord = {
    _id: "record-1",
    emailAddress: "person@example.com",
    linkedinProfileLink: "http://linkedin.com/in/person/",
    date: new Date("2026-10-21T12:00:00.000Z"),
  };
  const matched = classifyQualityConsoleMatch(row, [sameRecord]);
  assert.equal(matched.result, "matched");
  assert.equal(matched.document._id, "record-1");

  assert.equal(
    classifyQualityConsoleMatch(row, [
      sameRecord,
      {
        _id: "record-2",
        emailAddress: "person@example.com",
        linkedinProfileLink: "linkedin.com/in/another",
        date: new Date("2026-10-21T00:00:00.000Z"),
      },
    ]).result,
    "duplicate",
  );
  assert.equal(
    classifyQualityConsoleMatch(row, [
      {
        _id: "record-3",
        emailAddress: "person@example.com",
        linkedinProfileLink: "linkedin.com/in/another",
        date: new Date("2026-10-21T00:00:00.000Z"),
      },
    ]).result,
    "mismatch",
  );
  assert.equal(classifyQualityConsoleMatch(row, []).result, "notFound");
  const dateMismatch = classifyQualityConsoleMatch(row, [
    { ...sameRecord, date: new Date("2026-10-20T00:00:00.000Z") },
  ]);
  assert.equal(dateMismatch.result, "mismatch");
  assert.match(dateMismatch.reason, /Date does not match/);
});

test("parses uploaded workbooks in a worker thread", async () => {
  const worker = new Worker(
    new URL("../src/workers/qualityConsoleParse.worker.js", import.meta.url),
    {
      workerData: {
        buffer: Uint8Array.from(
          workbookBuffer([
            ["EMP1", "A", "21-Oct-26", "", "a@b.com", "linkedin.com/in/a", "CD", "note"],
          ]),
        ),
      },
      execArgv: [],
    },
  );
  const message = await new Promise((resolve, reject) => {
    worker.once("message", resolve);
    worker.once("error", reject);
  });
  assert.equal(message.type, "quality-console-parse-result");
  assert.equal(message.rows.length, 1);
  assert.equal(message.rows[0].leadType, "CD");
});

test("Quality Console upload requires explicit RBAC permission", () => {
  for (const roleName of ["Admin", "Manager", "Quality"]) {
    assert.equal(
      hasPermission(
        { role: { name: roleName, permissions: { qualityConsole: { view: true, edit: true } } } },
        "qualityConsole",
        "edit",
      ),
      true,
    );
  }
  assert.equal(
    hasPermission(
      { role: { name: "User", permissions: { qualityConsole: { view: true, edit: false } } } },
      "qualityConsole",
      "view",
    ),
    true,
  );
  assert.equal(
    hasPermission(
      { role: { name: "User", permissions: { qualityConsole: { view: true, edit: false } } } },
      "qualityConsole",
      "edit",
    ),
    false,
  );
  assert.equal(
    hasPermission(
      {
        role: {
          name: "Admin",
          permissions: { qualityConsole: { view: true, edit: true } },
        },
        permissionOverrides: { qualityConsole: { edit: false } },
      },
      "qualityConsole",
      "edit",
    ),
    false,
  );
});
