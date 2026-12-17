const QA_REPORTING_CHECKLIST_ITEMS = [
  ["clarityOfComments", "Clear audit comments"],
  ["properRca", "Root cause analysis included"],
  ["completenessOfFields", "All required fields completed"],
  ["correctErrorCategorization", "Errors categorized correctly"],
];

export default function QualityManagementReportsTab({ workspace }) {
  const {
    Button,
    EmptyState,
    Field,
    Input,
    Panel,
    QualityDataGrid,
    RefreshCw,
    Select,
    StatusBadge,
    dateTime,
    formatAuditUploadResult,
    formatElapsedMinutes,
    formatNumber,
    handleFinalize,
    handleSaveManagerPoints,
    loadScores,
    manager,
    monthlyAssignmentRows,
    monthlyCreatedFileCount,
    monthlyWorkflowMetrics,
    period,
    personName,
    scores,
    qualityManagerPointsDraft,
    setQualityManagerPointsDraft,
    setPeriod,
    users,
  } = workspace;

  return (
    <div className="space-y-5">
              <Panel title="Monthly Quality KPI and incentive report" description="Scores show the current formula and metrics. Finalized periods retain a snapshot and cannot be recalculated.">
                <div className="mb-5 flex flex-wrap items-end gap-3">
                  <Field label="Month"><Select value={period.month} onChange={(event) => setPeriod({ ...period, month: Number(event.target.value) })}>{Array.from({ length: 12 }, (_, index) => <option key={index + 1} value={index + 1}>{new Date(2025, index, 1).toLocaleString("en", { month: "long" })}</option>)}</Select></Field>
                  <Field label="Year"><Input type="number" min="2000" max="2100" value={period.year} onChange={(event) => setPeriod({ ...period, year: Number(event.target.value) })} /></Field>
                  <Button variant="secondary" onClick={loadScores}><RefreshCw size={15} /> Recalculate draft scores</Button>
                </div>
                {scores.length === 0 ? <EmptyState>No Quality analysts or scores are available for this period.</EmptyState> : (
                  <div className="space-y-4">
                    {scores.map((score) => {
                      const employeeId = String(score.employeeId?._id || score.employeeId);
                      const employee = users.find((person) => String(person._id) === employeeId);
                      const metrics = score.metrics || {};
                      const points = metrics.components || {};
                      const incentivePoints = metrics.incentiveComponents || {};
                      const reportingQualityChecklist =
                        qualityManagerPointsDraft[`${employeeId}-reporting-checklist`] ??
                        score.reportingQualityChecklist ??
                        {};
                      return (
                        <article key={employeeId} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div><h3 className="font-bold text-slate-900 dark:text-white">{score.employeeName || personName(employee)}</h3><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{score.employeeCode || employee?.employeeCode || ""} · {score.designation || employee?.designation}</p></div>
                            <div className="flex items-center gap-3"><p className="text-lg font-extrabold text-orange-700 dark:text-orange-300">{Number(score.kpiPoints || 0).toFixed(2)} / 100 KPI</p>{score.finalized ? <StatusBadge value="approved" /> : manager && <Button disabled={score.designation === "Quality Analyst" && !score.qualityOperationalImpactReviewed} onClick={() => handleFinalize(score)}>Finalize</Button>}</div>
                          </div>
                          {!score.finalized && manager && (
                            <div className="mt-4 flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                              {score.designation === "Quality Analyst" && (
                                <div className="w-full">
                                  <p className="mb-2 text-sm font-semibold text-slate-800 dark:text-slate-200">
                                    Reporting quality checklist (one point per item)
                                  </p>
                                  <div className="grid gap-2 sm:grid-cols-2">
                                    {QA_REPORTING_CHECKLIST_ITEMS.map(([key, label]) => (
                                      <label
                                        key={key}
                                        className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
                                      >
                                        <input
                                          type="checkbox"
                                          checked={reportingQualityChecklist[key] === true}
                                          onChange={(event) =>
                                            setQualityManagerPointsDraft((current) => ({
                                              ...current,
                                              [`${employeeId}-reporting-checklist`]: {
                                                ...(current[`${employeeId}-reporting-checklist`] ??
                                                  score.reportingQualityChecklist ??
                                                  {}),
                                                [key]: event.target.checked,
                                              },
                                            }))
                                          }
                                        />
                                        {label}
                                      </label>
                                    ))}
                                  </div>
                                  {!score.qualityOperationalImpactReviewed && (
                                    <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">
                                      Save the checklist before finalizing this QA score.
                                    </p>
                                  )}
                                </div>
                              )}
                              <Field label="Manager points (0–5)">
                                <Input
                                  min="0"
                                  max="5"
                                  step="0.25"
                                  type="number"
                                  value={
                                    qualityManagerPointsDraft[employeeId] ??
                                    score.managerPoints ??
                                    0
                                  }
                                  onChange={(event) =>
                                    setQualityManagerPointsDraft((current) => ({
                                      ...current,
                                      [employeeId]: event.target.value,
                                    }))
                                  }
                                />
                              </Field>
                              {score.designation === "Senior Quality Analyst" && (
                                <>
                                  <Field label="Team satisfaction survey (%)">
                                    <Input
                                      min="0"
                                      max="100"
                                      step="0.25"
                                      type="number"
                                      value={
                                        qualityManagerPointsDraft[`${employeeId}-team-satisfaction`] ??
                                        score.teamSatisfactionPercentage ??
                                        0
                                      }
                                      onChange={(event) =>
                                        setQualityManagerPointsDraft((current) => ({
                                          ...current,
                                          [`${employeeId}-team-satisfaction`]: event.target.value,
                                        }))
                                      }
                                    />
                                  </Field>
                                  <Field label="Engagement activities (%)">
                                    <Input
                                      min="0"
                                      max="100"
                                      step="0.25"
                                      type="number"
                                      value={
                                        qualityManagerPointsDraft[`${employeeId}-engagement-activities`] ??
                                        score.engagementActivitiesPercentage ??
                                        0
                                      }
                                      onChange={(event) =>
                                        setQualityManagerPointsDraft((current) => ({
                                          ...current,
                                          [`${employeeId}-engagement-activities`]: event.target.value,
                                        }))
                                      }
                                    />
                                  </Field>
                                </>
                              )}
                              <Field label="Learning & skill development (%)">
                                <Select
                                  value={
                                    qualityManagerPointsDraft[`${employeeId}-learning`] ??
                                    score.learningPercentage ??
                                    100
                                  }
                                  onChange={(event) =>
                                    setQualityManagerPointsDraft((current) => ({
                                      ...current,
                                      [`${employeeId}-learning`]: event.target.value,
                                    }))
                                  }
                                >
                                  <option value="100">100% — Certification + improvements</option>
                                  <option value="80">80% — Certification only</option>
                                  <option value="50">50% — In progress</option>
                                  <option value="25">25% — Partial</option>
                                  <option value="0">0% — None</option>
                                </Select>
                              </Field>
                              <Button
                                type="button"
                                variant="secondary"
                                onClick={() => handleSaveManagerPoints(score)}
                              >
                                Save appraisal inputs
                              </Button>
                            </div>
                          )}
                          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            {[
                              ["Delivery", points.delivery, `${metrics.onTimeFiles || 0}/${metrics.eligibleFiles || 0} on time · ${metrics.deliveryPercentage || 0}%`],
                              ["Accuracy", points.accuracy, `${metrics.scoredAccuracyPercentage || metrics.accuracyPercentage || 0}% · ${metrics.confirmedErrors || 0} errors`],
                              ...(["Quality Analyst", "Senior Quality Analyst"].includes(score.designation)
                                ? [
                                    ["Client escalation", points.clientEscalation, `${metrics.confirmedMinorEscalations || 0} minor · ${metrics.confirmedMajorEscalations || 0} major · −${metrics.clientEscalationDeduction || 0} points`],
                                  ]
                                : []),
                              ["Ad-hoc tasks", points.adHocTasks, `${metrics.completedAdHocTasks || 0} validated · ${metrics.adhocPercentage || 0}%`],
                              ...(score.designation === "Senior Quality Analyst"
                                ? [
                                    [
                                      "Error rate",
                                      points.errorRate,
                                      metrics.errorRatePercentage == null
                                        ? "No audited leads this month"
                                        : `${metrics.errorRatePercentage}% · ${formatNumber(metrics.confirmedErrors || 0)} errors / ${formatNumber(metrics.auditedLeads || 0)} audited leads`,
                                    ],
                                    [
                                      "Team morale & engagement",
                                      points.teamMorale,
                                      `${metrics.teamSatisfactionPercentage || 0}% survey · ${metrics.engagementActivitiesPercentage || 0}% activities · ${metrics.teamMoralePercentage || 0}% combined`,
                                    ],
                                  ]
                                : [
                                    [
                                      "Reporting quality & documentation",
                                      points.qualityOperationalImpact,
                                      `${metrics.completedReportingQualityCriteria || 0}/${metrics.totalReportingQualityCriteria || 4} checklist items · ${metrics.reportingQualityPercentage || 0}%`,
                                    ],
                                    [
                                      "RA feedback",
                                      points.raFeedback,
                                      `${metrics.feedbackKpi?.points || 0}/${metrics.feedbackKpi?.maxPoints || 10} tracker points · ${metrics.feedbackKpi?.missedFeedbacks || 0} missed · ${metrics.feedbackKpi?.incorrectFeedbackCount || 0} incorrect`,
                                    ],
                                  ]),
                              ["Learning & skill development (Self)", points.learning, `${metrics.learningPercentage ?? 100}% · ${formatNumber(points.learning || 0)} pts`],
                              ["Attendance", points.attendance, `${metrics.attendancePercentage || 0}%`],
                              ["Manager points", points.manager, `${Number(score.managerPoints || 0).toFixed(2)} / 5 points`],
                            ].map(([label, value, detail]) => <div key={label} className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-1 font-bold text-slate-900 dark:text-white">{Number(value || 0).toFixed(2)} points</p><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{detail}</p></div>)}
                          </div>
                          <div className="mt-4">
                            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Incentive KPI</p>
                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                              {[
                                ["Delivery", incentivePoints.delivery, `${metrics.deliveryPercentage || 0}%`],
                                ["Accuracy", incentivePoints.accuracy, `${metrics.scoredAccuracyPercentage || 0}%`],
                                ...(["Quality Analyst", "Senior Quality Analyst"].includes(score.designation)
                                  ? [
                                      ["Client escalation", incentivePoints.clientEscalation, `${metrics.confirmedMinorEscalations || 0} minor · ${metrics.confirmedMajorEscalations || 0} major · −${metrics.clientEscalationDeduction || 0} points`],
                                    ]
                                  : []),
                                ["Ad-hoc tasks", incentivePoints.adHocTasks, `${metrics.adhocPercentage || 0}%`],
                                ["File auditing", incentivePoints.fileAuditing, `${formatNumber(metrics.auditedLeads || 0)} / ${formatNumber(metrics.auditTarget || 0)} leads · ${metrics.auditPercentage || 0}%`],
                                ["Attendance", incentivePoints.attendance, `${metrics.attendancePercentage || 0}%`],
                              ].map(([label, value, detail]) => <div key={label} className="rounded-lg border border-orange-200 bg-orange-50 p-3 dark:border-orange-500/20 dark:bg-orange-500/10"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-1 font-bold text-slate-900 dark:text-white">{Number(value || 0).toFixed(2)} points</p><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{detail}</p></div>)}
                            </div>
                          </div>
                          {metrics.feedbackKpi && (
                            <div className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50 p-3 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                              <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">Standalone RA Feedback KPI</p>
                              <p className="mt-1 font-bold text-slate-900 dark:text-white">
                                {Number(metrics.feedbackKpi.points || 0).toFixed(2)} / {Number(metrics.feedbackKpi.maxPoints || 10).toFixed(2)} points
                              </p>
                              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                                {formatNumber(metrics.feedbackKpi.feedbackGiven)} / {formatNumber(metrics.feedbackKpi.requiredFeedbacks)} feedbacks · {formatNumber(metrics.feedbackKpi.missedFeedbacks)} missed · {formatNumber(metrics.feedbackKpi.incorrectFeedbackCount)} verified incorrect
                              </p>
                              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Displayed separately; not included in the existing overall KPI or incentive amount.</p>
                            </div>
                          )}
                          <div className="mt-4 rounded-lg bg-orange-50 p-3 text-sm text-orange-900 dark:bg-orange-500/10 dark:text-orange-100">
                            <p><strong>Incentive points:</strong> {Number(score.incentivePoints || 0).toFixed(2)} · <strong>Calculated amount:</strong> ₹{formatNumber(score.incentiveAmount || 0)}</p>
                            <p className="mt-1 text-xs">Incentive payout is configurable by monthly amount, minimum points, and tenure; amount is prorated by KPI points.</p>
                          </div>
                          <details className="mt-4">
                            <summary className="cursor-pointer text-sm font-semibold text-slate-700 dark:text-slate-200">Show calculation formula</summary>
                            <div className="mt-3 grid gap-2 text-xs text-slate-600 dark:text-slate-300 sm:grid-cols-2">
                              {Object.entries(score.formulaSnapshot || {}).filter(([, value]) => typeof value === "string").map(([label, formula]) => <p key={label}><strong className="capitalize">{label}:</strong> {formula}</p>)}
                            </div>
                          </details>
                        </article>
                      );
                    })}
                  </div>
                )}
              </Panel>
              <Panel
                title="Monthly campaign assignment and delay report"
                description="Campaign creation is grouped by file creation date. Assignment counts, completion status, and download/upload delays are grouped by assignment date in Asia/Kolkata time."
              >
                <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    ["Campaign files created", monthlyCreatedFileCount],
                    ["Files assigned", monthlyAssignmentRows.length],
                    ["Files downloaded", monthlyWorkflowMetrics.downloaded],
                    ["Audit workbooks uploaded", monthlyWorkflowMetrics.submitted],
                    ["Manager approved", monthlyWorkflowMetrics.approved],
                    ["Average download delay", monthlyWorkflowMetrics.averageDownloadDelay == null ? "—" : formatElapsedMinutes(Math.round(monthlyWorkflowMetrics.averageDownloadDelay))],
                    ["Average assignment-to-upload delay", monthlyWorkflowMetrics.averageUploadDelay == null ? "—" : formatElapsedMinutes(Math.round(monthlyWorkflowMetrics.averageUploadDelay))],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
                      <p className="mt-1 font-bold text-slate-900 dark:text-white">
                        {typeof value === "number" ? formatNumber(value) : value}
                      </p>
                    </div>
                  ))}
                </div>
                <QualityDataGrid
                  title={`${new Date(period.year, period.month - 1, 1).toLocaleString("en", { month: "long" })} ${period.year} campaign assignments`}
                  rows={monthlyAssignmentRows}
                  rowKeyGetter={(row) => row._id}
                  emptyMessage="No campaign assignments were made during this month."
                  columns={[
                    { key: "campaign", name: "Campaign", width: 180, getValue: (row) => row.fileId?.campaignName || "Campaign", renderCell: ({ row }) => row.fileId?.campaignName || "Campaign" },
                    { key: "fileCreated", name: "Campaign created", width: 180, dateFilter: true, getValue: (row) => row.fileId?.createdAt, renderCell: ({ row }) => dateTime(row.fileId?.createdAt) },
                    { key: "assignedAt", name: "Assigned", width: 180, dateFilter: true, getValue: (row) => row.assignedAt, renderCell: ({ row }) => dateTime(row.assignedAt) },
                    { key: "employee", name: "Primary QA", width: 170, getValue: (row) => personName(row.employeeId), renderCell: ({ row }) => personName(row.employeeId) },
                    { key: "downloadedAt", name: "Downloaded", width: 180, dateFilter: true, getValue: (row) => row.downloadedAt, renderCell: ({ row }) => dateTime(row.downloadedAt) },
                    { key: "downloadDelay", name: "Download delay", width: 140, getValue: (row) => row.downloadDelayMinutes, renderCell: ({ row }) => formatElapsedMinutes(row.downloadDelayMinutes) },
                    { key: "submittedAt", name: "Audit uploaded", width: 180, dateFilter: true, getValue: (row) => row.submittedAt, renderCell: ({ row }) => dateTime(row.submittedAt) },
                    { key: "uploadDelay", name: "Upload delivery", width: 190, getValue: (row) => row.auditUploadDelayMinutes, renderCell: ({ row }) => formatAuditUploadResult(row) },
                    { key: "seniorReviewedAt", name: "Senior reviewed", width: 180, dateFilter: true, getValue: (row) => row.seniorReviewedAt, renderCell: ({ row }) => dateTime(row.seniorReviewedAt) },
                    { key: "managerReviewedAt", name: "Manager reviewed", width: 180, dateFilter: true, getValue: (row) => row.managerReviewedAt, renderCell: ({ row }) => dateTime(row.managerReviewedAt) },
                    { key: "status", name: "Status", width: 140, getValue: (row) => row.status, renderCell: ({ row }) => <StatusBadge value={row.status} /> },
                  ]}
                />
              </Panel>
            </div>
  );
}
