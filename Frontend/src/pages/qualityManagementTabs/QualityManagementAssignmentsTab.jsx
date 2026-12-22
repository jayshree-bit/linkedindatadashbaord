import { useMemo, useRef, useState } from "react";

/* ------------------------------------------------------------------ */
/* Constants & helpers                                                 */
/* ------------------------------------------------------------------ */

const WORKING_STATUSES = ["assigned", "in_progress", "paused", "rework", "manager_rework"];
const prettyStatus = (value) => String(value || "unknown").replaceAll("_", " ");
const assignmentDueLabel = (assignment, dateTime) =>
  assignment?.status === "assigned" && !assignment.auditStartedAt
    ? "Set when audit starts"
    : dateTime(assignment?.dueAt);
const seniorReviewDueLabel = (assignment, dateTime) =>
  !assignment?.seniorReviewStartedAt
    ? "Set when Senior QA starts"
    : assignment.seniorReviewDueAt
      ? dateTime(assignment.seniorReviewDueAt)
      : "No cross-check target";
const isManagerReviewable = (assignment) =>
  !assignment?.managerReviewDuplicate &&
  !assignment?.managerReviewBlocked &&
  (assignment?.status === "manager_review" ||
    (assignment?.status === "submitted" && !assignment?.seniorReviewerId));

const PIPELINE = ["Assigned", "In audit", "Senior QA", "Manager", "Approved"];
const pipelineIndex = (status) =>
  ({
    assigned: 0,
    rework: 1,
    in_progress: 1,
    paused: 1,
    submitted: 2,
    senior_review: 2,
    manager_review: 3,
    manager_rework: 3,
    approved: 4,
  }[status] ?? -1);

/* ------------------------------------------------------------------ */
/* Small presentational pieces                                         */
/* ------------------------------------------------------------------ */

function Pipeline({ status }) {
  const current = pipelineIndex(status);
  if (current < 0) return null;
  const returned = ["rework", "manager_rework"].includes(status);
  return (
    <ol className="flex w-full items-center" aria-label="Assignment progress">
      {PIPELINE.map((label, index) => {
        const done = index < current || status === "approved";
        const active = index === current && status !== "approved";
        return (
          <li key={label} className="flex min-w-0 flex-1 items-center last:flex-none">
            <div className="flex flex-col items-center gap-1">
              <span
                aria-current={active ? "step" : undefined}
                className={`flex h-6 w-6 items-center justify-center rounded-full border text-[11px] font-bold ${
                  done
                    ? "border-emerald-600 bg-emerald-600 text-white"
                    : active
                      ? returned
                        ? "border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300"
                        : "border-orange-500 bg-orange-50 text-orange-700 dark:bg-orange-950 dark:text-orange-300"
                      : "border-slate-300 bg-white text-slate-400 dark:border-slate-600 dark:bg-slate-900"
                }`}
              >
                {done ? "✓" : index + 1}
              </span>
              <span className={`whitespace-nowrap text-[11px] ${active ? "font-semibold text-slate-900 dark:text-white" : "text-slate-500 dark:text-slate-400"}`}>
                {active && returned ? "Returned for rework" : label}
              </span>
            </div>
            {index < PIPELINE.length - 1 && (
              <span className={`mx-2 mb-5 h-0.5 flex-1 ${done ? "bg-emerald-500" : "bg-slate-200 dark:bg-slate-700"}`} />
            )}
          </li>
        );
      })}
    </ol>
  );
}

function InfoGrid({ items }) {
  return (
    <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {items.map(([label, value]) => (
        <div key={label} className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
          <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</dt>
          <dd className="mt-1 break-words text-sm font-semibold text-slate-900 dark:text-white">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function TimerCard({ label, paused, elapsed }) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950">
      <div>
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {label} {paused ? "paused" : "running"}
        </p>
        <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">{elapsed}</p>
      </div>
      <span
        className={`rounded-full px-3 py-1 text-xs font-semibold ${
          paused
            ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200"
            : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
        }`}
      >
        {paused ? "Paused" : "Running"}
      </span>
    </div>
  );
}

function PauseForm({ Field, Input, Button, label, placeholder, value, onChange, onSubmit, busy, submitLabel }) {
  return (
    <form onSubmit={onSubmit} className="grid gap-3 border-t border-slate-200 pt-4 sm:grid-cols-[1fr_auto] dark:border-slate-800">
      <Field label={label}>
        <Input required value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} />
      </Field>
      <div className="flex items-end">
        <Button type="submit" variant="secondary" disabled={busy || !value.trim()}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

function PausedBanner({ Button, title, remark, extra, resumeLabel, onResume, busy }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm dark:border-amber-900 dark:bg-amber-950/30">
      <div>
        <p className="font-semibold text-amber-900 dark:text-amber-200">{title}</p>
        <p className="mt-1 text-amber-800 dark:text-amber-300">
          Remark: {remark || "—"}
          {extra ? ` · ${extra}` : ""}
        </p>
      </div>
      <Button type="button" disabled={busy} onClick={onResume}>
        {resumeLabel}
      </Button>
    </div>
  );
}

/* Per-row decision cell: owns its own hours so rows no longer share one input. */
function ExtensionDecision({ row, busy, Input, Button, latest }) {
  const [hours, setHours] = useState("");
  const decide = (payload, message) => {
    const { run, reviewQualityExtension } = latest.current;
    run(() => reviewQualityExtension(row.assignment._id, row._id, payload), message);
  };
  return (
    <div className="flex items-center gap-2">
      <Input
        aria-label="Approved hours"
        placeholder={String(row.requestedHours)}
        inputMode="decimal"
        className="w-24"
        value={hours}
        onChange={(event) => setHours(event.target.value)}
      />
      <Button disabled={busy} onClick={() => decide({ action: "approve", approvedHours: hours || row.requestedHours }, "Extension approved.")}>
        Approve
      </Button>
      <Button
        variant="secondary"
        disabled={busy}
        onClick={() => decide({ action: "reject", note: latest.current.reviewNote || "Not approved" }, "Extension rejected.")}
      >
        Reject
      </Button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Main component                                                      */
/* ------------------------------------------------------------------ */

export default function QualityManagementAssignmentsTab({ workspace }) {
  const {
    BadgeCheck,
    Button,
    Download,
    Field,
    Input,
    Panel,
    QualityDataGrid,
    Select,
    StatusBadge,
    activeAssignments,
    assignments,
    auditRowData,
    busy,
    clockNow,
    dateTime,
    extensionForm,
    formatActiveElapsed,
    formatAuditUploadResult,
    formatDurationBetween,
    formatElapsedMinutes,
    formatNumber,
    formatShiftTime,
    handleDownload,
    handleDownloadAudit,
    handleUploadManagerRpf,
    handlePauseAssignment,
    handlePauseSeniorReview,
    handleStartSeniorReview,
    handleRequestExtension,
    handleResumeAssignment,
    handleResumeSeniorReview,
    handleSubmitAssignment,
    handleUploadSeniorRpf,
    handleViewAuditRows,
    historyAssignment,
    manager,
    pauseReason,
    pendingExtensions,
    personEmail,
    personName,
    qualityHistoryLabel,
    reviewNote,
    reviewPersonForAssignment,
    reviewQualityAssignment,
    reviewQualityExtension,
    reviewQualitySeniorAssignment,
    run,
    selectedAssignment,
    selectedAssignmentId,
    managerRpfFile,
    setManagerRpfFile,
    seniorReviewPauseReason,
    seniorReviewer,
    setExtensionForm,
    setPauseReason,
    setReviewNote,
    setSelectedAssignmentId,
    setSelectedHistoryId,
    setSeniorReviewPauseReason,
    seniorRpfFile,
    setSeniorRpfFile,
    setWorkForm,
    startQualityAssignment,
    user,
    workForm,
  } = workspace;

  // `run` and a few values change identity every render in the parent; read them
  // through a ref inside memoized grid renderers so the columns stay stable.
  const latest = useRef(workspace);
  latest.current = workspace;

  const isAnalyst = !manager && !seniorReviewer;
  const selectedId = selectedAssignmentId;
  const onSelect = (event) => {
    setSelectedAssignmentId(event.target.value);
    setSeniorRpfFile(null);
    setManagerRpfFile(null);
  };
  const person = (p) => `${personName(p)} · ${personEmail(p)}`;

  /* ---------- derived data (computed once, not per JSX branch) ---------- */
  const seniorWorkQueue = useMemo(
    () => assignments.filter((item) => WORKING_STATUSES.includes(item.status)),
    [assignments],
  );
  const seniorReadyQueue = useMemo(
    () => assignments.filter((item) => item.status === "senior_review"),
    [assignments],
  );
  const managerQueue = useMemo(
    () =>
      assignments.filter(
        (assignment) =>
          isManagerReviewable(assignment) ||
          (assignment.managerReworkPending && !assignment.managerReworkDuplicate),
      ),
    [assignments],
  );
  const historyAssignments = useMemo(() => {
    if (!historyAssignment) return [];
    const fileId = String(
      historyAssignment.fileId?._id || historyAssignment.fileId || "",
    );
    const group = assignments.filter(
      (assignment) =>
        String(assignment.fileId?._id || assignment.fileId || "") === fileId,
    );
    return group.length ? group : [historyAssignment];
  }, [assignments, historyAssignment]);

  const status = selectedAssignment?.status;
  const hasSelection = Boolean(selectedAssignment);
  const inSeniorReview = status === "senior_review";
  const canSeniorAct = inSeniorReview && selectedAssignment?.seniorReviewStatus === "in_progress";
  const canSeniorUploadRpf =
    (inSeniorReview || status === "rework") &&
    selectedAssignment?.seniorReviewStatus === "in_progress";
  const canManagerAct = hasSelection && isManagerReviewable(selectedAssignment);
  const canManagerManageRpf =
    canManagerAct || Boolean(selectedAssignment?.managerReworkPending);
  const hasManagerReviewGroup = Boolean(
    selectedAssignment?.reviewGroupCount ||
      selectedAssignment?.managerReworkGroupCount,
  );
  const canApproveManagerReview =
    canManagerAct &&
    (!hasManagerReviewGroup ||
      selectedAssignment?.managerRpfUploaded ||
      selectedAssignment?.managerReworkCompleted);
  const canDecideManagerReview =
    canManagerAct &&
    (!hasManagerReviewGroup || selectedAssignment?.managerReviewStartedAt);
  const needsNote = !reviewNote.trim();
  const leadCountOf = (item) => formatNumber(item.assignedLeadCount ?? item.fileId?.leadCount);
  const campaignOf = (item) => item.fileId?.campaignName || "Campaign";
  const lastUpload = selectedAssignment?.auditFileUploads?.at(-1);
  const lastPause = selectedAssignment?.pauseHistory?.at(-1);
  const lastSeniorPause = selectedAssignment?.seniorReviewPauseHistory?.at(-1);

  /* ---------- grid columns (memoized so the grid isn't rebuilt on every tick) ---------- */
  const registerColumns = useMemo(
    () => [
      { key: "campaign", name: "Campaign", width: 180, getValue: (row) => row.fileId?.campaignName || "Campaign", renderCell: ({ row }) => row.fileId?.campaignName || "Campaign" },
      { key: "employee", name: "Primary QA", width: 170, getValue: (row) => personName(row.employeeId), renderCell: ({ row }) => personName(row.employeeId) },
      {
        key: "assignedBy",
        name: "Assigned by",
        width: 190,
        getValue: (row) => personName(row.assignedBy),
        renderCell: ({ row }) => (
          <div>
            <p>{personName(row.assignedBy)}</p>
            <p className="text-xs text-slate-500">{person(row.assignedBy)}</p>
          </div>
        ),
      },
      {
        key: "seniorReviewer",
        name: "Senior reviewer",
        width: 240,
        getValue: (row) => `${personName(reviewPersonForAssignment(row, user))} ${personEmail(reviewPersonForAssignment(row, user))}`,
        renderCell: ({ row }) => {
          const reviewer = reviewPersonForAssignment(row, user);
          return (
            <div>
              <p>{personName(reviewer)}</p>
              <p className="text-xs text-slate-500">{personEmail(reviewer)}</p>
            </div>
          );
        },
      },
      { key: "assignedAt", name: "Assigned", width: 180, dateFilter: true, getValue: (row) => row.assignedAt, renderCell: ({ row }) => dateTime(row.assignedAt) },
      {
        key: "downloadedAt",
        name: "Downloaded",
        width: 190,
        dateFilter: true,
        getValue: (row) => row.downloadedAt,
        renderCell: ({ row }) => (row.downloadedAt ? `${dateTime(row.downloadedAt)}${row.downloadCount > 1 ? ` · ${row.downloadCount} downloads` : ""}` : "—"),
      },
      { key: "downloadDelay", name: "Download delay", width: 140, getValue: (row) => row.downloadDelayMinutes, renderCell: ({ row }) => formatElapsedMinutes(row.downloadDelayMinutes) },
      { key: "auditStartedAt", name: "Started", width: 180, dateFilter: true, getValue: (row) => row.auditStartedAt, renderCell: ({ row }) => dateTime(row.auditStartedAt) },
      { key: "seniorReviewStartedAt", name: "Senior QA started", width: 190, dateFilter: true, getValue: (row) => row.seniorReviewStartedAt, renderCell: ({ row }) => dateTime(row.seniorReviewStartedAt) },
      { key: "seniorReviewDueAt", name: "Senior QA due", width: 190, dateFilter: true, getValue: (row) => row.seniorReviewDueAt, renderCell: ({ row }) => seniorReviewDueLabel(row, dateTime) },
      { key: "submittedAt", name: "Submitted", width: 180, dateFilter: true, getValue: (row) => row.submittedAt, renderCell: ({ row }) => dateTime(row.submittedAt) },
      {
        key: "auditUploadDelay",
        name: "Upload delivery",
        width: 190,
        getValue: (row) => row.auditUploadDelayMinutes,
        renderCell: ({ row }) => (row.auditFileUploads?.length ? `${dateTime(row.auditFileUploads.at(-1).uploadedAt)} · ${formatAuditUploadResult(row)}` : "Not uploaded"),
      },
      {
        key: "seniorReview",
        name: "Senior QA review",
        width: 240,
        getValue: (row) => row.seniorReviewNote,
        renderCell: ({ row }) => (row.seniorReviewedAt ? `${dateTime(row.seniorReviewedAt)}${row.seniorReviewNote ? ` · ${row.seniorReviewNote}` : ""}` : "Pending"),
      },
      { key: "dueAt", name: "Due", width: 180, dateFilter: true, getValue: (row) => row.dueAt, renderCell: ({ row }) => assignmentDueLabel(row, dateTime) },
      {
        key: "managerReview",
        name: "Manager review",
        width: 240,
        getValue: (row) => row.managerReviewDueAt,
        renderCell: ({ row }) => (row.managerReviewDueAt ? `${dateTime(row.managerReviewedAt)} / ${dateTime(row.managerReviewDueAt)}` : "—"),
      },
      {
        key: "audited",
        name: "Audited",
        width: 170,
        getValue: (row) => `${formatNumber(row.auditedLeadCount)} leads / ${formatNumber(row.errorCount)} errors`,
        renderCell: ({ row }) => `${formatNumber(row.auditedLeadCount)} leads / ${formatNumber(row.errorCount)} errors`,
      },
      {
        key: "history",
        name: "File history",
        width: 150,
        getValue: () => "",
        renderCell: ({ row }) => (
          <Button type="button" variant="secondary" onClick={() => setSelectedHistoryId(row._id)}>
            View history
          </Button>
        ),
      },
      { key: "status", name: "Status", width: 140, getValue: (row) => row.status, renderCell: ({ row }) => <StatusBadge value={row.status} /> },
    ],
    // All referenced helpers are module-level or stable setters; `user` drives reviewer fallback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user],
  );

  const extensionColumns = useMemo(
    () => [
      { key: "campaign", name: "Campaign", width: 180, getValue: (row) => row.assignment.fileId?.campaignName || "Campaign", renderCell: ({ row }) => row.assignment.fileId?.campaignName || "Campaign" },
      { key: "analyst", name: "Analyst", width: 170, getValue: (row) => personName(row.assignment.employeeId), renderCell: ({ row }) => personName(row.assignment.employeeId) },
      { key: "reason", name: "Request", width: 240 },
      { key: "requestedHours", name: "Requested", width: 110, getValue: (row) => row.requestedHours, renderCell: ({ row }) => `${row.requestedHours} hours` },
      {
        key: "decision",
        name: "Decision",
        width: 330,
        getValue: () => "",
        renderCell: ({ row }) => <ExtensionDecision row={row} busy={busy} Input={Input} Button={Button} latest={latest} />,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [busy],
  );

  /* ---------- shared audit-timer blocks ---------- */
  const analystTimer = hasSelection && ["in_progress", "paused"].includes(status) && (
    <TimerCard
      label="Audit timer"
      paused={status === "paused"}
      elapsed={formatActiveElapsed(selectedAssignment.auditStartedAt, selectedAssignment.pauseHistory, status, clockNow)}
    />
  );

  const seniorTimer = (inSeniorReview || status === "rework") && selectedAssignment.seniorReviewStartedAt && (
    <TimerCard
      label="Senior QA timer"
      paused={selectedAssignment.seniorReviewStatus === "paused"}
      elapsed={formatActiveElapsed(
        selectedAssignment.seniorReviewStartedAt,
        selectedAssignment.seniorReviewPauseHistory,
        selectedAssignment.seniorReviewStatus,
        clockNow,
      )}
    />
  );

  /* ------------------------------------------------------------------ */
  /* Render                                                              */
  /* ------------------------------------------------------------------ */
  return (
    <div className="space-y-5">
      {/* ================= Analyst ================= */}
      {isAnalyst && (
        <Panel title="Submit assignment work" description="Download and start your assigned campaign, complete the audit, then upload both workbooks for Senior QA review.">
          <div className="space-y-5">
            <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
              <Field label="Your assignment">
                <Select value={selectedId} onChange={onSelect}>
                  <option value="">Select an assignment</option>
                  {activeAssignments.map((assignment) => (
                    <option key={assignment._id} value={assignment._id}>
                      {campaignOf(assignment)} — {leadCountOf(assignment)} leads — {prettyStatus(assignment.status)}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="flex flex-wrap items-end gap-2">
                <Button type="button" disabled={!hasSelection || busy || ["rework", "manager_rework"].includes(status)} onClick={() => handleDownload(selectedAssignment)}>
                  <Download size={16} /> Export assigned file
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!hasSelection || busy || status !== "assigned"}
                  onClick={() => run(() => startQualityAssignment(selectedAssignment._id), "Assignment started.")}
                >
                  Start audit
                </Button>
              </div>
            </div>

            {hasSelection && (
              <>
                <Pipeline status={status} />
                <InfoGrid
                  items={[
                    ["Assigned", dateTime(selectedAssignment.assignedAt)],
                    [
                      "Audit started",
                      selectedAssignment.auditStartedAt
                        ? dateTime(selectedAssignment.auditStartedAt)
                        : "Not started",
                    ],
                    ["Due", assignmentDueLabel(selectedAssignment, dateTime)],
                    ["Shift", `${formatShiftTime(selectedAssignment.shiftStartTime)} – ${formatShiftTime(selectedAssignment.shiftEndTime)}`],
                    [
                      "First download",
                      selectedAssignment.downloadedAt
                        ? `${dateTime(selectedAssignment.downloadedAt)} (download Late ${formatElapsedMinutes(selectedAssignment.downloadDelayMinutes)})`
                        : "Not downloaded yet",
                    ],
                  ]}
                />
                {["rework", "manager_rework"].includes(status) && selectedAssignment.reviewNote && (
                  <p role="status" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
                    <strong>Returned for rework:</strong> {selectedAssignment.reviewNote} Upload only the updated QA Audit/Comment file below.
                    {status === "manager_rework"
                      ? " It returns directly to Manager review; Senior QA will not review it again."
                      : " The Senior QA timer continues."}
                  </p>
                )}
              </>
            )}

            {analystTimer}

            {status === "in_progress" && (
              <PauseForm
                Field={Field}
                Input={Input}
                Button={Button}
                label="Pause remark (required)"
                placeholder="Why does this audit need to be paused?"
                value={pauseReason}
                onChange={setPauseReason}
                onSubmit={handlePauseAssignment}
                busy={busy}
                submitLabel="Pause audit"
              />
            )}

            {status === "paused" && (
              <PausedBanner
                Button={Button}
                title={`Audit paused since ${dateTime(lastPause?.pausedAt)}.`}
                remark={lastPause?.reason}
                extra="Paused shift time extends the deadline"
                resumeLabel="Resume audit"
                onResume={handleResumeAssignment}
                busy={busy}
              />
            )}

            {["in_progress", "rework", "manager_rework"].includes(status) && (
              <form onSubmit={handleSubmitAssignment} className="grid gap-4 border-t border-slate-200 pt-5 dark:border-slate-800 sm:grid-cols-2 xl:grid-cols-4">
                <Field label="Leads audited">
                  <Input readOnly value={leadCountOf(selectedAssignment)} />
                </Field>
                <Field label="QA Audit File (.xls or .xlsx)">
                  <Input
                    key={workForm.qaCommentFile ? "qa-selected" : "qa-empty"}
                    required
                    type="file"
                    accept=".xls,.xlsx"
                    onChange={(event) => setWorkForm({ ...workForm, qaCommentFile: event.target.files?.[0] || null })}
                  />
                </Field>
                {!["rework", "manager_rework"].includes(status) && (
                  <Field label="File in Reporting Format (.xls or .xlsx)">
                    <Input
                      key={workForm.rpfFile ? "rpf-selected" : "rpf-empty"}
                      required
                      type="file"
                      accept=".xls,.xlsx"
                      onChange={(event) => setWorkForm({ ...workForm, rpfFile: event.target.files?.[0] || null })}
                    />
                  </Field>
                )}
                <div className="flex items-end">
                  <Button disabled={busy || !workForm.qaCommentFile || (!["rework", "manager_rework"].includes(status) && !workForm.rpfFile)}>
                    {["rework", "manager_rework"].includes(status) ? "Upload QA rework file" : "Upload for Senior QA review"}
                  </Button>
                </div>
                {["rework", "manager_rework"].includes(status) && (
                  <p className="text-sm text-slate-600 dark:text-slate-300 sm:col-span-2 xl:col-span-4">
                    Upload only the QA Audit/Comment file. The latest RPF is retained.
                    {status === "manager_rework"
                      ? " The campaign returns directly to Manager review; Senior QA will not review it again."
                      : " Senior QA review continues without restarting its timer."}
                  </p>
                )}
              </form>
            )}

            {lastUpload && (
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Latest workbook uploaded {dateTime(lastUpload.uploadedAt)} · {formatAuditUploadResult(selectedAssignment)}
                {selectedAssignment.reviewNote ? ` · Review note: ${selectedAssignment.reviewNote}` : ""}
              </p>
            )}

            {hasSelection && (
              <form onSubmit={handleRequestExtension} className="grid gap-4 border-t border-slate-200 pt-5 dark:border-slate-800 sm:grid-cols-[10rem_1fr_auto]">
                <Field label="Extension (hours)">
                  <Input
                    required
                    min="0.25"
                    max="720"
                    step="0.25"
                    type="number"
                    value={extensionForm.requestedHours}
                    onChange={(event) => setExtensionForm({ ...extensionForm, requestedHours: event.target.value })}
                  />
                </Field>
                <Field label="Reason">
                  <Input
                    required
                    value={extensionForm.reason}
                    onChange={(event) => setExtensionForm({ ...extensionForm, reason: event.target.value })}
                    placeholder="Database issue, correction, priority change…"
                  />
                </Field>
                <div className="flex items-end">
                  <Button variant="secondary" disabled={busy}>Request extension</Button>
                </div>
              </form>
            )}
          </div>
        </Panel>
      )}

      {/* ================= Senior QA ================= */}
      {seniorReviewer && (
        <Panel title="Senior QA review" description="Split campaign assignments are combined for one Senior QA review after every assigned analyst uploads their audit workbooks.">
          <div className="space-y-5">
            <div className="grid gap-4 lg:grid-cols-2">
              <Field label="Campaign">
                <Select value={selectedId} onChange={onSelect}>
                  <option value="">Select an assignment</option>
                  {seniorReadyQueue.length > 0 && (
                    <optgroup label="Ready for Senior QA review">
                      {seniorReadyQueue.map((assignment) => (
                        <option key={assignment._id} value={assignment._id}>
                          {campaignOf(assignment)} — {leadCountOf(assignment)} leads
                          {assignment.reviewGroupCount > 1
                            ? ` — ${assignment.reviewGroupCount} analysts`
                            : ` — QA: ${personName(assignment.employeeId)}`}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {seniorWorkQueue.length > 0 && (
                    <optgroup label="With the analyst">
                      {seniorWorkQueue.map((assignment) => (
                        <option key={assignment._id} value={assignment._id}>
                          {campaignOf(assignment)} — {leadCountOf(assignment)} leads — QA: {personName(assignment.employeeId)} — {prettyStatus(assignment.status)}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </Select>
              </Field>
              <Field label="Review note">
                <Input value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} placeholder="Required when returning for rework" />
              </Field>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" disabled={!hasSelection || busy} onClick={() => handleDownload(selectedAssignment)}>
                <Download size={16} /> Campaign
              </Button>
              <Button type="button" variant="secondary" disabled={!(inSeniorReview || status === "rework") || busy} onClick={() => handleDownloadAudit(selectedAssignment, "rpf")}>
                <Download size={16} /> Combined RPF
              </Button>
              {inSeniorReview &&
                !selectedAssignment.seniorReviewStartedAt &&
                selectedAssignment.seniorReviewDownloadedAt && (
                  <Button type="button" disabled={busy} onClick={handleStartSeniorReview}>
                    Start Senior QA review
                  </Button>
                )}
              {inSeniorReview &&
                !selectedAssignment.seniorReviewStartedAt &&
                !selectedAssignment.seniorReviewDownloadedAt && (
                  <span className="self-center text-sm text-slate-600 dark:text-slate-300">
                    Download the combined RPF before starting the timer.
                  </span>
                )}
              <Button type="button" variant="secondary" disabled={!inSeniorReview || busy} onClick={() => handleDownloadAudit(selectedAssignment, "qa-comment")}>
                <Download size={16} /> Combined QA comments
              </Button>
              <Button type="button" variant="secondary" disabled={!inSeniorReview || busy} onClick={() => handleViewAuditRows("qa-comment")}>
                View QA comment rows
              </Button>
              <Button type="button" variant="secondary" disabled={!inSeniorReview || busy} onClick={() => handleViewAuditRows("rpf")}>
                View RPF rows
              </Button>
              <span className="mx-1 hidden w-px self-stretch bg-slate-200 sm:block dark:bg-slate-700" aria-hidden="true" />
              <Button
                type="button"
                disabled={!canSeniorAct || busy || !selectedAssignment?.seniorRpfUploaded}
                onClick={() => run(() => reviewQualitySeniorAssignment(selectedAssignment._id, { action: "approve", note: reviewNote }), "Workbook approved for manager review.")}
              >
                <BadgeCheck size={16} /> Approve
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={!canSeniorAct || busy || needsNote}
                onClick={() => run(() => reviewQualitySeniorAssignment(selectedAssignment._id, { action: "rework", note: reviewNote }), "Workbook returned to the analyst for rework.")}
              >
                Return for rework
              </Button>
            </div>

            {hasSelection && (
              <>
                {(inSeniorReview || status === "rework") && (
                  <form onSubmit={handleUploadSeniorRpf} className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800">
                    <label className="grid min-w-64 flex-1 gap-1.5 text-sm font-medium">
                      Upload updated combined RPF workbook
                      <input
                        type="file"
                        accept=".xlsx,.xls"
                        disabled={!canSeniorUploadRpf || busy}
                        onChange={(event) => setSeniorRpfFile(event.target.files?.[0] || null)}
                        className="block w-full rounded-lg border border-slate-300 text-sm text-slate-700 file:mr-3 file:border-0 file:bg-indigo-50 file:px-3 file:py-2 file:font-medium file:text-indigo-700 dark:border-slate-600 dark:text-slate-200"
                      />
                    </label>
                    <Button type="submit" disabled={!canSeniorUploadRpf || busy || !seniorRpfFile}>
                      Upload reviewed RPF
                    </Button>
                    <span className="text-xs text-slate-600 dark:text-slate-300">
                      {selectedAssignment.seniorRpfUploaded
                        ? status === "rework"
                          ? "Updated RPF saved while the analyst updates the QA Audit file."
                          : "Updated RPF uploaded — approval is enabled."
                        : status === "rework"
                          ? "Review and update the latest Manager RPF. Your Senior QA timer continues during rework."
                          : "Upload the reviewed RPF before approving or returning this campaign."}
                    </span>
                  </form>
                )}
                <Pipeline status={status} />
                <InfoGrid
                  items={[
                    [
                      selectedAssignment.reviewGroupCount > 1 ? "Quality Analysts" : "Primary Quality Analyst",
                      selectedAssignment.reviewAnalystNames?.join(", ") || person(selectedAssignment.employeeId),
                    ],
                    ["Review person", person(reviewPersonForAssignment(selectedAssignment, user))],
                    ["Assigned by", person(selectedAssignment.assignedBy)],
                    ["Assigned", dateTime(selectedAssignment.assignedAt)],
                    [
                      "Senior QA started",
                      selectedAssignment.seniorReviewStartedAt
                        ? dateTime(selectedAssignment.seniorReviewStartedAt)
                        : "Not started",
                    ],
                    [
                      "Senior QA due",
                      seniorReviewDueLabel(selectedAssignment, dateTime),
                    ],
                  ]}
                />
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {inSeniorReview
                    ? `All analyst workbooks received ${dateTime(selectedAssignment.reviewGroupLatestUploadAt || lastUpload?.uploadedAt)} · ${formatNumber(selectedAssignment.auditedLeadCount)} leads audited / ${formatNumber(selectedAssignment.errorCount)} errors`
                    : status === "rework"
                      ? "Quality Analyst is updating the QA Audit/Comment file. The latest Senior QA or Manager RPF is retained."
                      : `Status: ${prettyStatus(status)} — waiting for the analyst to upload the completed audit workbooks.`}
                </p>
              </>
            )}

            {seniorTimer}

            {inSeniorReview && selectedAssignment.seniorReviewStatus === "in_progress" && (
              <PauseForm
                Field={Field}
                Input={Input}
                Button={Button}
                label="Senior QA pause remark (required)"
                placeholder="Why does Senior QA review need to be paused?"
                value={seniorReviewPauseReason}
                onChange={setSeniorReviewPauseReason}
                onSubmit={handlePauseSeniorReview}
                busy={busy}
                submitLabel="Pause review"
              />
            )}

            {inSeniorReview && selectedAssignment.seniorReviewStatus === "paused" && (
              <PausedBanner
                Button={Button}
                title={`Senior QA review paused since ${dateTime(lastSeniorPause?.pausedAt)}.`}
                remark={lastSeniorPause?.reason}
                resumeLabel="Resume review"
                onResume={handleResumeSeniorReview}
                busy={busy}
              />
            )}

            {auditRowData && (
              <Panel
                title={`${auditRowData.fileType === "rpf" ? "RPF" : "QA comment"} workbook rows — ${auditRowData.originalName}`}
                description={`${formatNumber(auditRowData.leadCount)} rows`}
              >
                <QualityDataGrid
                  title="Audit workbook rows"
                  rows={auditRowData.rows}
                  rowKeyGetter={(row) => row.id}
                  emptyMessage="No audit workbook rows found."
                  columns={auditRowData.columns}
                />
              </Panel>
            )}
          </div>
        </Panel>
      )}

      {/* ================= Manager ================= */}
      {manager && (
        <Panel title="Final manager approval" description="Review the combined Senior-QA-approved workbooks. If returned for rework, the analyst updates only QA comments and the campaign comes directly back here; upload an updated RPF before approval.">
          <div className="space-y-5">
            <div className="grid gap-4 lg:grid-cols-2">
              <Field label="Campaign ready for approval">
                <Select value={selectedId} onChange={onSelect}>
                  <option value="">Select an assignment</option>
                  {managerQueue.map((assignment) => (
                    <option key={assignment._id} value={assignment._id}>
                      {campaignOf(assignment)} — {leadCountOf(assignment)} leads
                      {assignment.managerReworkPending
                        ? " — Manager returned for rework — waiting for QA comments"
                        : assignment.reviewGroupCount > 1
                        ? ` — ${assignment.reviewGroupCount} analysts`
                        : ` — ${personName(assignment.employeeId)}`}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Review note">
                <Input value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} placeholder="Required when returning for rework" />
              </Field>
            </div>
            {selectedAssignment?.managerReworkPending && (
              <p
                role="status"
                className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200"
              >
                Returned for rework: {selectedAssignment.reviewNote || "QA comments need updates."}{" "}
                Waiting for updated QA comments from{" "}
                {selectedAssignment.managerReworkAnalystNames?.join(", ") || "the assigned analyst"}.
                You can continue RPF work here; after the listed analysts upload, it returns directly to Manager review without another Senior QA pass.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {!hasManagerReviewGroup && !selectedAssignment?.managerReworkPending && (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!canManagerAct || !selectedAssignment.auditFileUploads?.length || busy}
                  onClick={() => handleDownloadAudit(selectedAssignment)}
                >
                  <Download size={16} /> Download workbook
                </Button>
              )}
              {hasManagerReviewGroup && (
                <>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={!canManagerManageRpf || busy}
                    onClick={() => handleDownloadAudit(selectedAssignment, "rpf")}
                  >
                    <Download size={16} /> Combined RPF
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={!canManagerManageRpf || busy}
                    onClick={() => handleDownloadAudit(selectedAssignment, "qa-comment")}
                  >
                    <Download size={16} /> Combined QA comments
                  </Button>
                </>
              )}
              <Button
                type="button"
                disabled={!canApproveManagerReview || busy}
                onClick={() => run(() => reviewQualityAssignment(selectedAssignment._id, { action: "approve", note: reviewNote }), "Assignment approved.")}
              >
                <BadgeCheck size={16} /> Approve
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={!canDecideManagerReview || busy || needsNote}
                onClick={() => run(() => reviewQualityAssignment(selectedAssignment._id, { action: "rework", note: reviewNote }), "Assignment returned for rework.")}
              >
                Return for rework
              </Button>
            </div>
            {hasSelection && hasManagerReviewGroup && (
              <form onSubmit={handleUploadManagerRpf} className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800">
                <label className="grid min-w-64 flex-1 gap-1.5 text-sm font-medium">
                  Upload updated combined RPF workbook
                  <input
                    type="file"
                    accept=".xlsx,.xls"
                    disabled={!canManagerManageRpf || busy}
                    onChange={(event) => setManagerRpfFile(event.target.files?.[0] || null)}
                    className="block w-full rounded-lg border border-slate-300 text-sm text-slate-700 file:mr-3 file:border-0 file:bg-indigo-50 file:px-3 file:py-2 file:font-medium file:text-indigo-700 dark:border-slate-600 dark:text-slate-200"
                  />
                </label>
                <Button type="submit" disabled={!canManagerManageRpf || !selectedAssignment.managerReviewStartedAt || busy || !managerRpfFile}>
                  Upload Manager RPF
                </Button>
                <span className="text-xs text-slate-600 dark:text-slate-300">
                  {selectedAssignment.managerRpfUploaded
                    ? selectedAssignment.managerReworkPending
                      ? "Manager RPF uploaded. Update it again if the analyst changes QA comments."
                      : "Updated RPF uploaded — approval is enabled."
                    : selectedAssignment.managerReworkCompleted
                      ? "QA comments are back from the analyst. You can approve now or upload an updated RPF."
                    : selectedAssignment.managerReviewStartedAt
                      ? "Upload an updated combined RPF after the latest QA comments before approval."
                      : "Download the combined RPF to start Manager review and continue the RPF work."}
                </span>
              </form>
            )}
            {hasSelection && hasManagerReviewGroup && (
              <InfoGrid
                items={[
                  [
                    selectedAssignment.reviewGroupCount > 1 ? "Quality Analysts" : "Primary Quality Analyst",
                    selectedAssignment.reviewAnalystNames?.join(", ") || person(selectedAssignment.employeeId),
                  ],
                  ["Manager review started", dateTime(selectedAssignment.managerReviewStartedAt)],
                  ["Assigned leads", leadCountOf(selectedAssignment)],
                ]}
              />
            )}
          </div>
        </Panel>
      )}

      {manager && (
        <Panel title="TAT extension requests" description="Approved extensions add shift hours using the schedule saved on each assignment. Leave hours empty to approve the requested amount.">
          <QualityDataGrid
            title="TAT extension requests"
            rows={pendingExtensions}
            rowKeyGetter={(row) => row._id}
            emptyMessage="No pending extension requests."
            rowHeight={52}
            columns={extensionColumns}
          />
        </Panel>
      )}

      {/* ================= History ================= */}
      {historyAssignment && (
        <>
          <button
            type="button"
            aria-label="Close campaign history"
            className="fixed inset-0 z-[55] cursor-default bg-slate-950/55 backdrop-blur-sm"
            onClick={() => setSelectedHistoryId("")}
          />
          <aside className="fixed inset-x-3 top-[70px] bottom-3 z-[60] mx-auto max-w-5xl overflow-x-hidden overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-950 sm:inset-x-6">
            <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-200 bg-white/95 px-5 py-4 backdrop-blur dark:border-slate-800 dark:bg-slate-950/95">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  File history — {campaignOf(historyAssignment)}
                </h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  {historyAssignments.length} analyst assignment{historyAssignments.length === 1 ? "" : "s"} with each download, upload, Senior QA, and manager-review timeline.
                </p>
              </div>
              <Button type="button" variant="secondary" onClick={() => setSelectedHistoryId("")}>
                Close
              </Button>
            </div>
            <div className="space-y-6 p-5">
              {historyAssignments.map((item) => (
                <section key={item._id} className="space-y-5 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                  <h3 className="font-bold text-slate-900 dark:text-white">
                    {personName(item.employeeId)} · {formatNumber(item.assignedLeadCount ?? item.fileId?.leadCount)} leads
                  </h3>
                  <Pipeline status={item.status} />
                  <InfoGrid
                    items={[
                      ["Primary Quality Analyst", person(item.employeeId)],
                      ["Senior reviewer", person(reviewPersonForAssignment(item, user))],
                      ["Assigned by", person(item.assignedBy)],
                      ["Current status", prettyStatus(item.status)],
                      ["Download delay", formatElapsedMinutes(item.downloadDelayMinutes)],
                      ["Upload delivery", formatAuditUploadResult(item)],
                      ["Quality Analyst due", assignmentDueLabel(item, dateTime)],
                      ["Senior QA due", seniorReviewDueLabel(item, dateTime)],
                      ["Audited / errors", `${formatNumber(item.auditedLeadCount)} / ${formatNumber(item.errorCount)}`],
                      ["Quality Analyst time", formatDurationBetween(item.auditStartedAt, item.submittedAt, item.pauseHistory)],
                      ["Senior QA time", formatDurationBetween(item.seniorReviewStartedAt, item.seniorReviewedAt)],
                      ["Manager review time", formatDurationBetween(item.managerReviewStartedAt, item.managerReviewedAt)],
                      ["Total campaign time", formatDurationBetween(item.assignedAt, item.managerReviewedAt || item.approvedAt)],
                    ]}
                  />

                  <div className="max-h-96 overflow-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table className="min-w-full text-left text-sm">
                      <thead className="sticky top-0 bg-slate-50 text-xs text-slate-500 dark:bg-slate-950">
                        <tr>
                          <th scope="col" className="px-3 py-2 font-semibold">Time</th>
                          <th scope="col" className="px-3 py-2 font-semibold">Action</th>
                          <th scope="col" className="px-3 py-2 font-semibold">Person</th>
                          <th scope="col" className="px-3 py-2 font-semibold">Details</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...(item.activity || [])]
                          .sort((left, right) => new Date(left.at).getTime() - new Date(right.at).getTime())
                          .map((entry, index) => (
                            <tr key={`${entry.at}-${index}`} className="border-t border-slate-100 dark:border-slate-800">
                              <td className="whitespace-nowrap px-3 py-3">{dateTime(entry.at)}</td>
                              <td className="px-3 py-3 font-semibold">{qualityHistoryLabel(entry.event)}</td>
                              <td className="px-3 py-3">
                                {personName(entry.actorId)}
                                <span className="block text-xs text-slate-500">{personEmail(entry.actorId)}</span>
                              </td>
                              <td className="px-3 py-3">{entry.note || "—"}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>

                  {(item.auditFileUploads || []).length > 0 && (
                    <div>
                      <h3 className="mb-2 text-sm font-bold text-slate-900 dark:text-white">Uploaded audit files</h3>
                      <ul className="space-y-2">
                        {item.auditFileUploads.map((uploadedFile, index) => (
                          <li key={`${uploadedFile.uploadedAt}-${index}`} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
                            <div>
                              <p className="font-semibold">{uploadedFile.originalName}</p>
                              <p className="mt-1 text-xs text-slate-500">
                                Uploaded {dateTime(uploadedFile.uploadedAt)} · {person(uploadedFile.uploadedBy)}
                              </p>
                            </div>
                            {(manager || seniorReviewer) && (
                              <Button
                                type="button"
                                variant="secondary"
                                onClick={() =>
                                  handleDownloadAudit(
                                    item,
                                    uploadedFile.fileType,
                                    uploadedFile._id,
                                    uploadedFile.originalName,
                                  )
                                }
                              >
                                <Download size={15} />
                                Download Excel
                              </Button>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </section>
              ))}
            </div>
          </aside>
        </>
      )}

      {/* ================= Register ================= */}
      <Panel
        title={manager ? "Assignment register" : seniorReviewer ? "Assignments for Senior QA review" : "My assignments"}
        description="Assignment, download, workbook upload, review, and shift-based TAT timestamps."
      >
        <QualityDataGrid
          title={manager ? "Assignment register" : seniorReviewer ? "Senior QA assignments" : "My assignments"}
          rows={assignments}
          rowKeyGetter={(row) => row._id}
          emptyMessage="No assignments found."
          columns={registerColumns}
        />
      </Panel>
    </div>
  );
}