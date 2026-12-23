import { useEffect, useMemo, useRef, useState } from "react";

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const MONTHS = Array.from({ length: 12 }, (_, index) =>
  new Date(2025, index, 1).toLocaleString("en", { month: "long" }),
);
const pad = (value) => String(value).padStart(2, "0");
const idOf = (value) => String(value?._id || value || "");

function Stat({ label, value, tone = "default" }) {
  const tones = {
    default: "bg-slate-50 dark:bg-slate-950",
    good: "bg-emerald-50 dark:bg-emerald-500/10",
    warn: "bg-amber-50 dark:bg-amber-500/10",
    bad: "bg-rose-50 dark:bg-rose-500/10",
  };
  return (
    <div className={`rounded-lg p-3 ${tones[tone]}`}>
      <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="mt-1 text-lg font-bold tabular-nums text-slate-900 dark:text-white">{value}</dd>
    </div>
  );
}

/* Checklist replacing the multi-select box (no Ctrl/Cmd-click needed). */
function ResourcePicker({ resources, selected, onChange, personName, readOnly = false }) {
  const [filter, setFilter] = useState("");
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const visible = useMemo(() => {
    const query = filter.trim().toLowerCase();
    return query
      ? resources.filter((resource) =>
          `${personName(resource)} ${resource.designation || ""}`.toLowerCase().includes(query),
        )
      : resources;
  }, [filter, resources, personName]);

  const toggle = (id) => {
    if (readOnly) return;
    onChange(
      selectedSet.has(id)
        ? selected.filter((item) => item !== id)
        : [...selected, id],
    );
  };

  return (
    <div className="rounded-lg border border-slate-300 dark:border-slate-700">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-2 dark:border-slate-800">
        <input
          type="search"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Search Research Analysts"
          aria-label="Search Research Analysts"
          className="min-h-9 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 outline-none focus:border-orange-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
        {!readOnly && (
          <>
            <button
              type="button"
              className="text-xs font-semibold text-orange-700 hover:underline dark:text-orange-300"
              onClick={() => onChange([...new Set([...selected, ...visible.map((resource) => idOf(resource))])])}
            >
              Select shown
            </button>
            <button
              type="button"
              className="text-xs font-semibold text-slate-600 hover:underline dark:text-slate-300"
              onClick={() => onChange([])}
            >
              Clear
            </button>
          </>
        )}
      </div>
      <ul className="max-h-52 overflow-auto p-1">
        {visible.length === 0 && <li className="px-3 py-4 text-center text-sm text-slate-500">No matching Research Analysts.</li>}
        {visible.map((resource) => {
          const id = idOf(resource);
          return (
            <li key={id}>
              <label className="flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-800">
                <input
                  type="checkbox"
                  checked={selectedSet.has(id)}
                  onChange={() => toggle(id)}
                  disabled={readOnly}
                  className="h-4 w-4 accent-orange-600"
                />
                <span className="font-medium text-slate-900 dark:text-slate-100">{personName(resource)}</span>
                {resource.designation && <span className="text-xs text-slate-500">{resource.designation}</span>}
              </label>
            </li>
          );
        })}
      </ul>
      <p className="border-t border-slate-200 px-3 py-2 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
        {selected.length} selected
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Main component                                                      */
/* ------------------------------------------------------------------ */

export default function QualityManagementFeedbackTab({ workspace }) {
  const {
    Button,
    EmptyState,
    Field,
    Input,
    Panel,
    QualityDataGrid,
    ReactSelect,
    RefreshCw,
    Select,
    StatusBadge,
    busy,
    dateTime,
    feedbackEntryForm,
    feedbackOptions,
    feedbackReviewNotes,
    feedbackTracker,
    isQualityAnalyst,
    feedbackTrackerForm,
    feedbackTrackers,
    files,
    formatNumber,
    handleReviewFeedbackEntry,
    handleSaveFeedbackTracker,
    handleSubmitFeedbackEntry,
    isInReportingMonth,
    lastDayOfPeriod,
    loadFeedback,
    manager,
    period,
    personName,
    setFeedbackEntryForm,
    setFeedbackReviewNotes,
    setFeedbackTrackerForm,
    setPeriod,
    settings,
  } = workspace;

  // Handlers are recreated by the parent every render; call them through a ref
  // from memoized grid renderers so the latest version always runs.
  const latest = useRef(workspace);
  latest.current = workspace;

  const scoring = settings?.feedbackScoring;
  const requiredPerResource = scoring?.requiredPerResource || 2;
  const firstHalfDay = scoring?.firstHalfThroughDay || 15;
  const maxPoints = Number(scoring?.maxPoints || 10);

  /* ---------- derived data ---------- */
  const entries = useMemo(
    () =>
      feedbackTrackers
        .flatMap((tracker) =>
          (tracker.entries || []).map((entry) => ({
            ...entry,
            qualityAnalyst: tracker.employeeId,
            trackerId: tracker._id,
          })),
        )
        .sort((a, b) => new Date(b.feedbackDate).getTime() - new Date(a.feedbackDate).getTime()),
    [feedbackTrackers],
  );
  const pendingCount = useMemo(
    () => entries.filter((entry) => entry.reviewStatus === "pending").length,
    [entries],
  );
  const monthKey = `${period.year}-${pad(period.month)}`;
  const dateMin = `${monthKey}-01`;
  const dateMax = `${monthKey}-${pad(lastDayOfPeriod)}`;
  const monthLabel = `${MONTHS[period.month - 1]} ${period.year}`;
  const myScoring = feedbackTracker?.scoring;
  const campaignOptions = useMemo(
    () =>
      files.filter((file) =>
        isInReportingMonth(file.createdAt, period.month, period.year),
      ),
    [files, period.month, period.year, isInReportingMonth],
  );

  useEffect(() => {
    if (
      feedbackEntryForm.campaigns.some(
        (campaign) =>
          !campaignOptions.some((file) => idOf(file) === campaign.fileId),
      )
    ) {
      setFeedbackEntryForm((current) => ({
        ...current,
        campaigns: current.campaigns.filter((campaign) =>
          campaignOptions.some((file) => idOf(file) === campaign.fileId),
        ),
      }));
    }
  }, [campaignOptions, feedbackEntryForm.campaigns, setFeedbackEntryForm]);

  const changeAnalyst = (employeeId) => {
    const mappedResourceIds = (feedbackOptions.feedbackMappings || [])
      .filter(
        (mapping) =>
          idOf(mapping.qaEmployeeId) === employeeId,
      )
      .map((mapping) => idOf(mapping.resourceEmployeeId));
    setFeedbackTrackerForm({
      employeeId,
      assignedRaIds: mappedResourceIds,
    });
  };

  const mappedResources = useMemo(
    () =>
      feedbackOptions.researchResources.filter((resource) =>
        feedbackTrackerForm.assignedRaIds.includes(idOf(resource)),
      ),
    [feedbackOptions.researchResources, feedbackTrackerForm.assignedRaIds],
  );

  /* ---------- grid columns ---------- */
  const trackerColumns = useMemo(
    () => [
      { key: "qualityAnalyst", name: "Quality Analyst", width: 180, getValue: (row) => personName(row.employeeId), renderCell: ({ row }) => personName(row.employeeId) },
      { key: "assignedResources", name: "Assigned RAs", width: 120, getValue: (row) => row.scoring?.assignedResources, renderCell: ({ row }) => formatNumber(row.scoring?.assignedResources) },
      { key: "requiredFeedbacks", name: "Required", width: 110, getValue: (row) => row.scoring?.requiredFeedbacks, renderCell: ({ row }) => formatNumber(row.scoring?.requiredFeedbacks) },
      { key: "feedbackGiven", name: "Feedback given", width: 130, getValue: (row) => row.scoring?.feedbackGiven, renderCell: ({ row }) => formatNumber(row.scoring?.feedbackGiven) },
      { key: "missedFeedbacks", name: "Missed", width: 100, getValue: (row) => row.scoring?.missedFeedbacks, renderCell: ({ row }) => formatNumber(row.scoring?.missedFeedbacks) },
      { key: "incorrectFeedback", name: "Verified incorrect", width: 140, getValue: (row) => row.scoring?.incorrectFeedbackCount, renderCell: ({ row }) => formatNumber(row.scoring?.incorrectFeedbackCount) },
      {
        key: "feedbackPoints",
        name: "Feedback KPI points",
        width: 160,
        getValue: (row) => row.scoring?.points,
        renderCell: ({ row }) => `${Number(row.scoring?.points || 0).toFixed(2)} / ${Number(row.scoring?.maxPoints || maxPoints).toFixed(2)}`,
      },
    ],
    // personName / formatNumber are stable module-level helpers in the parent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [maxPoints],
  );

  // Depends on the review-note drafts and `busy` on purpose: the grid only
  // re-renders its cells when its columns change, so typing must rebuild them.
  const entryColumns = useMemo(
    () => [
      ...(manager
        ? [{ key: "qualityAnalyst", name: "Quality Analyst", width: 170, getValue: (row) => personName(row.qualityAnalyst), renderCell: ({ row }) => personName(row.qualityAnalyst) }]
        : []),
      { key: "resource", name: "Research Analyst", width: 170, getValue: (row) => personName(row.resourceId), renderCell: ({ row }) => personName(row.resourceId) },
      { key: "campaign", name: "Campaign", width: 190, getValue: (row) => row.fileId?.campaignName || "—", renderCell: ({ row }) => row.fileId?.campaignName || "—" },
      { key: "submittedBy", name: "Added by", width: 170, getValue: (row) => personName(row.submittedBy), renderCell: ({ row }) => personName(row.submittedBy) },
      { key: "feedbackDate", name: "Date", width: 170, dateFilter: true, getValue: (row) => row.feedbackDate, renderCell: ({ row }) => dateTime(row.feedbackDate) },
      { key: "cycle", name: "Half of month", width: 130, getValue: (row) => row.cycle, renderCell: ({ row }) => (row.cycle === "first_half" ? "First half" : "Second half") },
      { key: "feedback", name: "Feedback", width: 300 },
      { key: "communication", name: "Communicated", width: 160, getValue: () => "Verbal + email", renderCell: () => "Verbal + email" },
      { key: "validation", name: "Validation", width: 130, getValue: (row) => row.reviewStatus, renderCell: ({ row }) => <StatusBadge value={row.reviewStatus} /> },
      ...(manager
        ? [{
            key: "reviewAction",
            name: "Manager validation",
            width: 380,
            getValue: (row) => row.reviewNote || "",
            renderCell: ({ row }) => {
              if (row.reviewStatus !== "pending") return row.reviewNote || "—";
              const note = feedbackReviewNotes[row._id] || "";
              return (
                <div className="flex items-center gap-2">
                  <Input
                    aria-label={`Review note for ${personName(row.resourceId)}`}
                    placeholder="Reason required if incorrect"
                    className="w-48"
                    value={note}
                    onChange={(event) =>
                      latest.current.setFeedbackReviewNotes((current) => ({ ...current, [row._id]: event.target.value }))
                    }
                  />
                  <Button type="button" disabled={busy} onClick={() => latest.current.handleReviewFeedbackEntry(row, "correct")}>
                    Correct
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy || !note.trim()}
                    onClick={() => latest.current.handleReviewFeedbackEntry(row, "incorrect")}
                  >
                    Incorrect
                  </Button>
                </div>
              );
            },
          }]
        : []),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [manager, feedbackReviewNotes, busy],
  );

  /* ------------------------------------------------------------------ */
  /* Render                                                              */
  /* ------------------------------------------------------------------ */
  return (
    <div className="space-y-5">
      <Panel
        title="Monthly RA feedback KPI"
        description={`Scored separately out of ${maxPoints}. It does not change the existing 100-point KPI or incentive amount.`}
        actions={
          <Button type="button" variant="secondary" onClick={loadFeedback}>
            <RefreshCw size={15} /> Refresh
          </Button>
        }
      >
        <div className="space-y-5">
          {/* Reporting period */}
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Month">
              <Select value={period.month} onChange={(event) => setPeriod({ ...period, month: Number(event.target.value) })}>
                {MONTHS.map((name, index) => (
                  <option key={name} value={index + 1}>{name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Year">
              <Input
                type="number"
                min="2000"
                max="2100"
                className="w-28"
                value={period.year}
                onChange={(event) => setPeriod({ ...period, year: Number(event.target.value) })}
              />
            </Field>
            <p className="pb-2 text-sm text-slate-500 dark:text-slate-400">
              Showing <strong className="text-slate-700 dark:text-slate-200">{monthLabel}</strong>
            </p>
          </div>

          {/* Manager: assign RAs to a Quality Analyst */}
          {manager ? (
            <form onSubmit={handleSaveFeedbackTracker} className="grid gap-4 border-t border-slate-200 pt-5 dark:border-slate-800 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
              <div className="space-y-4">
                <Field label="Quality Analyst">
                  <Select required value={feedbackTrackerForm.employeeId} onChange={(event) => changeAnalyst(event.target.value)}>
                    <option value="">Select Quality Analyst</option>
                    {feedbackOptions.qualityAnalysts.map((employee) => (
                      <option key={employee._id} value={employee._id}>{personName(employee)}</option>
                    ))}
                  </Select>
                </Field>
                <Button disabled={busy || !feedbackTrackerForm.employeeId || !feedbackTrackerForm.assignedRaIds.length}>
                  Save monthly assignments
                </Button>
              </div>
              <Field label="Assigned RA/LGE/EME reporting resources">
                <ResourcePicker
                  resources={mappedResources}
                  selected={feedbackTrackerForm.assignedRaIds}
                  onChange={(assignedRaIds) => setFeedbackTrackerForm({ ...feedbackTrackerForm, assignedRaIds })}
                  personName={personName}
                  readOnly
                />
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Update this list under Quality Management Settings → QA reporting assignments.
                </p>
              </Field>
            </form>
          ) : isQualityAnalyst ? (
            /* Quality Analyst: submit feedback */
            <div className="space-y-5 border-t border-slate-200 pt-5 dark:border-slate-800">
              {myScoring && (
                <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
                  <Stat label="Assigned RAs" value={formatNumber(myScoring.assignedResources)} />
                  <Stat label="Required" value={formatNumber(myScoring.requiredFeedbacks)} />
                  <Stat label="Given" value={formatNumber(myScoring.feedbackGiven)} tone="good" />
                  <Stat label="Missed" value={formatNumber(myScoring.missedFeedbacks)} tone={myScoring.missedFeedbacks ? "warn" : "default"} />
                  <Stat label="KPI points" value={`${Number(myScoring.points || 0).toFixed(2)} / ${Number(myScoring.maxPoints || maxPoints).toFixed(2)}`} />
                </dl>
              )}
              <form onSubmit={handleSubmitFeedbackEntry} className="grid gap-4 md:grid-cols-2">
                <Field label="Operation user">
                  <Select required value={feedbackEntryForm.resourceId} onChange={(event) => setFeedbackEntryForm({ ...feedbackEntryForm, resourceId: event.target.value })}>
                    <option value="">Select Operation user</option>
                    {feedbackOptions.researchResources.map((resource) => (
                      <option key={resource._id} value={resource._id}>{personName(resource)}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Campaigns created this month (select multiple)">
                  <ReactSelect
                    isMulti
                    closeMenuOnSelect={false}
                    isDisabled={!feedbackEntryForm.resourceId}
                    options={campaignOptions.map((file) => ({
                      value: idOf(file),
                      label: `${file.campaignName} — ${file.campaignType}`,
                    }))}
                    value={feedbackEntryForm.campaigns.map((campaign) => {
                      const file = campaignOptions.find(
                        (item) => idOf(item) === campaign.fileId,
                      );
                      return {
                        value: campaign.fileId,
                        label: file
                          ? `${file.campaignName} — ${file.campaignType}`
                          : "Selected campaign",
                      };
                    })}
                    classNamePrefix="quality-feedback-campaign"
                    onChange={(selectedOptions) => {
                      const selectedCampaigns = (selectedOptions || []).map(
                        (option) =>
                          feedbackEntryForm.campaigns.find(
                            (campaign) => campaign.fileId === option.value,
                          ) || {
                            fileId: option.value,
                            feedbackDate: "",
                            feedback: "",
                          },
                      );
                      setFeedbackEntryForm({
                        ...feedbackEntryForm,
                        campaigns: selectedCampaigns,
                      });
                    }}
                  />
                  <p className="mt-1 text-xs text-slate-500">
                    Add a separate feedback date and description for each campaign.
                  </p>
                </Field>
                {feedbackEntryForm.campaigns.length ? (
                  <div className="space-y-4 md:col-span-2">
                    {feedbackEntryForm.campaigns.map((campaign) => {
                      const file = campaignOptions.find(
                        (item) => idOf(item) === campaign.fileId,
                      );
                      return (
                        <section
                          key={campaign.fileId}
                          className="grid gap-4 rounded-xl border border-slate-200 p-4 dark:border-slate-800 md:grid-cols-2"
                        >
                          <h3 className="font-semibold text-slate-900 dark:text-white md:col-span-2">
                            {file?.campaignName || "Selected campaign"}
                          </h3>
                          <Field label="Feedback date">
                            <Input
                              required
                              type="date"
                              min={dateMin}
                              max={dateMax}
                              value={campaign.feedbackDate}
                              onChange={(event) =>
                                setFeedbackEntryForm({
                                  ...feedbackEntryForm,
                                  campaigns: feedbackEntryForm.campaigns.map((item) =>
                                    item.fileId === campaign.fileId
                                      ? { ...item, feedbackDate: event.target.value }
                                      : item,
                                  ),
                                })
                              }
                            />
                          </Field>
                          <Field label="Feedback description" className="md:col-span-2">
                            <textarea
                              required
                              rows={3}
                              value={campaign.feedback}
                              onChange={(event) =>
                                setFeedbackEntryForm({
                                  ...feedbackEntryForm,
                                  campaigns: feedbackEntryForm.campaigns.map((item) =>
                                    item.fileId === campaign.fileId
                                      ? { ...item, feedback: event.target.value }
                                      : item,
                                  ),
                                })
                              }
                              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:ring-orange-950"
                              placeholder="Audit observations, recurring errors, or data-quality issues"
                            />
                          </Field>
                        </section>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-sm text-slate-500 md:col-span-2">
                    Select one or more campaigns to enter campaign-specific feedback.
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3 md:col-span-2">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Feedback must be communicated verbally and documented by email before you submit.
                  </p>
                  <Button disabled={busy || !feedbackEntryForm.resourceId || !feedbackEntryForm.campaigns.length || feedbackEntryForm.campaigns.some((campaign) => !campaign.feedbackDate || !campaign.feedback.trim())}>
                    Submit feedback
                  </Button>
                </div>
              </form>
            </div>
          ) : (
            <EmptyState>The Quality manager has not assigned your Research Analyst resources for {monthLabel}.</EmptyState>
          )}
        </div>
      </Panel>

      <Panel
        title="Feedback KPI by Quality Analyst"
        description={`Requirement: ${requiredPerResource} feedbacks per assigned resource each month — one by day ${firstHalfDay}, and one after that day.`}
      >
        {feedbackTrackers.length ? (
          <QualityDataGrid
            title="Monthly RA feedback KPI"
            rows={feedbackTrackers}
            rowKeyGetter={(row) => row._id}
            columns={trackerColumns}
          />
        ) : (
          <EmptyState>No monthly RA feedback trackers have been assigned for {monthLabel}.</EmptyState>
        )}
      </Panel>

      <Panel
        title="Individual RA feedback records"
        description={
          manager
            ? `${pendingCount ? `${formatNumber(pendingCount)} awaiting validation. ` : ""}Verified incorrect entries deduct the configured feedback penalty.`
            : "Managers validate each entry. Verified incorrect entries deduct the configured feedback penalty."
        }
      >
        {entries.length ? (
          <QualityDataGrid
            title="Individual RA feedback records"
            rows={entries}
            rowKeyGetter={(row) => row._id}
            columns={entryColumns}
          />
        ) : (
          <EmptyState>No feedback records have been submitted for {monthLabel}.</EmptyState>
        )}
      </Panel>
    </div>
  );
}