export default function QualityManagementFilesTab({ workspace }) {
  const {
    Button,
    Download,
    EmptyState,
    Field,
    Input,
    Panel,
    QualityDataGrid,
    Select,
    Upload,
    Users,
    allocatedLeadCount,
    assignmentForm,
    busy,
    campaignHandoffs,
    campaignHasLeadAllocations,
    canAssignCampaign,
    canReassignUnstartedFile,
    fileColumns,
    files,
    formatNumber,
    handleAssign,
    handleAssignSelectedLeads,
    handleRevokeCampaignAssignment,
    handleDownloadCampaignHandoff,
    handleDownloadCampaignWorkbook,
    handleUpload,
    hasActiveWholeFileAssignment,
    hasStartedWholeFileAssignment,
    isCampaignFullyAssigned,
    leadSelectionCount,
    loading,
    manager,
    personEmail,
    personName,
    previewData,
    previewError,
    previewFile,
    previewLeadOwners,
    previewLoading,
    previewOffset,
    remainingLeadCount,
    selectedFile,
    selectedCampaignHandoffId,
    selectedFileId,
    selectedLeadIndices,
    setAssignmentForm,
    setLeadSelectionCount,
    setPreviewData,
    setPreviewFile,
    setPreviewOffset,
    setSelectedCampaignHandoffId,
    setSelectedFileId,
    setSelectedLeadIndices,
    setUpload,
    setUploadForm,
    toast,
    upload,
    uploadForm,
    users,
  } = workspace;

  return (
   
<div className="w-full min-w-0 space-y-6">
  {canAssignCampaign && files.length > 0 && (
    <Panel
      title="Assign Campaign File"
      description="Select a campaign file, assign a Quality Analyst and Senior Quality Analyst reviewer, and allocate leads."
    >
      <form
        id="quality-assign-form"
        onSubmit={handleAssign}
        className="grid grid-cols-1 items-end gap-5 sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-5"
      >
        <div className="min-w-0">
          <Field label="Campaign File">
            <Select
              required
              className="w-full min-w-0"
              value={selectedFileId}
              onChange={(event) => {
                const fileId = event.target.value;

                setSelectedFileId(fileId);
                setSelectedLeadIndices([]);
                setLeadSelectionCount("250");
                setPreviewOffset(0);
                setPreviewData(null);

                setPreviewFile(
                  files.find(
                    (file) => String(file._id) === String(fileId),
                  ) || null,
                );
              }}
            >
              <option value="">Select a file</option>
              {files.map((file) => (
                <option key={file._id} value={file._id}>
                  {file.campaignName} · {formatNumber(file.leadCount)} leads
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="min-w-0">
          <Field label="Quality Analyst">
            <Select
              required
              className="w-full min-w-0"
              value={assignmentForm.employeeId}
              onChange={(event) =>
                setAssignmentForm({
                  ...assignmentForm,
                  employeeId: event.target.value,
                })
              }
            >
              <option value="">Select employee</option>
              {users
                .filter(
                  (employee) =>
                    employee.designation === "Quality Analyst",
                )
                .map((employee) => (
                  <option key={employee._id} value={employee._id}>
                    {personName(employee)}
                  </option>
                ))}
            </Select>
          </Field>
        </div>

        <div className="min-w-0">
          <Field label="Senior Quality Analyst Reviewer">
            <Select
              required
              className="w-full min-w-0"
              value={assignmentForm.seniorReviewerId}
              onChange={(event) =>
                setAssignmentForm({
                  ...assignmentForm,
                  seniorReviewerId: event.target.value,
                })
              }
            >
              <option value="">Select reviewer</option>
              {users
                .filter(
                  (employee) =>
                    employee.designation === "Senior Quality Analyst",
                )
                .map((employee) => (
                  <option key={employee._id} value={employee._id}>
                    {personName(employee)} — {personEmail(employee)}
                  </option>
                ))}
            </Select>
          </Field>
        </div>

        <div className="min-w-0">
          <Field label="TAT Override (Hours, Optional)">
            <Input
              className="w-full min-w-0"
              min="0.25"
              max="720"
              step="0.25"
              type="number"
              placeholder={
                selectedFile
                  ? "Default from lead-count rule"
                  : "Enter TAT"
              }
              value={assignmentForm.tatHours}
              onChange={(event) =>
                setAssignmentForm({
                  ...assignmentForm,
                  tatHours: event.target.value,
                })
              }
            />
          </Field>
        </div>

        <div className="min-w-0">
          <Button
            type="submit"
            className="w-full justify-center"
            disabled={
              busy ||
              previewLoading ||
              (isCampaignFullyAssigned && !canReassignUnstartedFile) ||
              hasActiveWholeFileAssignment ||
              !selectedFileId ||
              !assignmentForm.employeeId ||
              !assignmentForm.seniorReviewerId ||
              (campaignHasLeadAllocations &&
                !selectedLeadIndices.length &&
                !canReassignUnstartedFile)
            }
          >
            <Users size={16} />
            {selectedLeadIndices.length &&
            String(selectedFileId) === String(previewFile?._id)
              ? `Assign ${formatNumber(selectedLeadIndices.length)} Selected`
              : canReassignUnstartedFile
                ? "Revoke Assignment Below"
                : hasStartedWholeFileAssignment
                  ? "Work Already Started"
              : isCampaignFullyAssigned
                ? "All Leads Assigned"
                : campaignHasLeadAllocations
                  ? "Select Unassigned Leads"
                  : "Assign Entire File"}
          </Button>
        </div>
      </form>

      {selectedFile && (
        <div className="mt-5 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm dark:border-slate-700 dark:bg-slate-900 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {[
            {
              label: "Campaign",
              value: selectedFile.campaignName,
            },
            {
              label: "Type",
              value: selectedFile.campaignType,
            },
            {
              label: "Work Type",
              value: (
                selectedFile.campaignKinds?.length
                  ? selectedFile.campaignKinds
                  : [selectedFile.campaignKind]
              ).join(", "),
            },
            {
              label: "Priority",
              value: selectedFile.priority,
            },
            {
              label: "Total Leads",
              value: formatNumber(selectedFile.leadCount),
            },
            {
              label: "TAT",
              value: "Default / Manual Override",
            },
          ].map((item) => (
            <div key={item.label} className="min-w-0">
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {item.label}
              </p>
              <p className="break-words font-semibold text-slate-800 dark:text-slate-100">
                {item.value || "—"}
              </p>
            </div>
          ))}
        </div>
      )}
      {selectedFile?.assignmentSummaries?.some(
        (assignment) => !["reassigned", "cancelled", "approved"].includes(assignment.status),
      ) && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Assigned analysts
          </h3>
          <div className="mt-3 space-y-2">
            {selectedFile.assignmentSummaries
              .filter((assignment) => !["reassigned", "cancelled", "approved"].includes(assignment.status))
              .map((assignment) => (
                <div
                  key={assignment._id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
                >
                  <span>
                    <strong>{personName(assignment.employeeId)}</strong>
                    {" · "}{formatNumber(assignment.assignedLeadCount ?? selectedFile.leadCount)} leads
                    {" · "}{assignment.status.replaceAll("_", " ")}
                  </span>
                  {assignment.status === "assigned" && !assignment.auditStartedAt && (
                    <Button
                      type="button"
                      variant="secondary"
                      className="border border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950/30"
                      disabled={busy}
                      onClick={() => handleRevokeCampaignAssignment(assignment)}
                    >
                      Revoke assignment
                    </Button>
                  )}
                </div>
              ))}
          </div>
        </div>
      )}
    </Panel>
  )}

  <Panel
    title="Campaign File Register"
    description="View uploaded campaign files, lead counts, assigned analysts, and workflow status."
  >
    {loading ? (
      <EmptyState>Loading campaign files…</EmptyState>
    ) : files.length === 0 ? (
      <EmptyState>No campaign files are available yet.</EmptyState>
    ) : (
      <div className="w-full min-w-0 overflow-x-auto">
        <QualityDataGrid
          title="Campaign Files"
          columns={fileColumns}
          rows={files}
          rowKeyGetter={(row) => row._id}
        />
      </div>
    )}
  </Panel>

  {previewFile && (
    <Panel
      title={`Workbook Rows · ${previewFile.campaignName}`}
      description={`Campaign lead data · ${formatNumber(
        previewData?.leadCount ?? previewFile.leadCount,
      )} total leads`}
      actions={
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => handleDownloadCampaignWorkbook(previewFile)}
          >
            <Download size={16} />
            Download Excel
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setPreviewFile(null);
              setSelectedFileId("");
              setSelectedLeadIndices([]);
            }}
          >
            Close Preview
          </Button>
        </div>
      }
    >
      {previewLoading ? (
        <EmptyState>Loading workbook rows…</EmptyState>
      ) : previewError ? (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
        >
          {previewError}
        </div>
      ) : previewData?.rows?.length ? (
        <>
          {canAssignCampaign && (
            <div className="mb-5 space-y-5 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800">
              {/* Assignment Progress */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-slate-900 dark:text-white">
                      Lead Assignment Progress
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Track allocated and available campaign leads.
                    </p>
                  </div>

                  <div className="rounded-lg bg-white px-3 py-2 text-sm font-semibold shadow-sm dark:bg-slate-900">
                    {formatNumber(allocatedLeadCount)} /{" "}
                    {formatNumber(previewData.leadCount)} Assigned
                  </div>
                </div>

                <div
                  className="mt-3 h-3 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
                  role="progressbar"
                  aria-label="Campaign lead assignment progress"
                  aria-valuemin={0}
                  aria-valuemax={previewData.leadCount}
                  aria-valuenow={allocatedLeadCount}
                >
                  <div
                    className="h-full rounded-full bg-orange-600 transition-all duration-300"
                    style={{
                      width: `${
                        previewData.leadCount
                          ? (allocatedLeadCount /
                              previewData.leadCount) *
                            100
                          : 0
                      }%`,
                    }}
                  />
                </div>

                <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    {formatNumber(allocatedLeadCount)} allocated
                  </span>
                  <span>
                    {formatNumber(remainingLeadCount)} remaining
                  </span>
                </div>
              </div>

              {remainingLeadCount > 0 ? (
                <>
                  <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {/* Selected Leads */}
                    <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Selected Leads
                      </p>
                      <p className="mt-1 text-2xl font-bold text-indigo-600">
                        {formatNumber(selectedLeadIndices.length)}
                      </p>
                    </div>

                    {/* Quality Analyst */}
                    <label className="flex min-w-0 flex-col gap-2 text-sm font-medium text-slate-700 dark:text-slate-200">
                      Quality Analyst
                      <Select
                        className="w-full min-w-0"
                        value={assignmentForm.employeeId}
                        onChange={(event) =>
                          setAssignmentForm({
                            ...assignmentForm,
                            employeeId: event.target.value,
                          })
                        }
                      >
                        <option value="">Select analyst</option>
                        {users
                          .filter(
                            (employee) =>
                              employee.designation === "Quality Analyst",
                          )
                          .map((employee) => (
                            <option
                              key={employee._id}
                              value={employee._id}
                            >
                              {personName(employee)}
                            </option>
                          ))}
                      </Select>
                    </label>

                    {/* Senior Reviewer */}
                    <label className="flex min-w-0 flex-col gap-2 text-sm font-medium text-slate-700 dark:text-slate-200">
                      Senior Reviewer
                      <Select
                        className="w-full min-w-0"
                        value={assignmentForm.seniorReviewerId}
                        onChange={(event) =>
                          setAssignmentForm({
                            ...assignmentForm,
                            seniorReviewerId: event.target.value,
                          })
                        }
                      >
                        <option value="">Select reviewer</option>
                        {users
                          .filter(
                            (employee) =>
                              employee.designation ===
                              "Senior Quality Analyst",
                          )
                          .map((employee) => (
                            <option
                              key={employee._id}
                              value={employee._id}
                            >
                              {personName(employee)} —{" "}
                              {personEmail(employee)}
                            </option>
                          ))}
                      </Select>
                    </label>

                    {/* Lead Selection Count */}
                    <label className="flex min-w-0 flex-col gap-2 text-sm font-medium text-slate-700 dark:text-slate-200">
                      Number of Leads
                      <Input
                        className="w-full min-w-0"
                        aria-label="Number of next unassigned leads to select"
                        type="number"
                        min="1"
                        max={remainingLeadCount}
                        step="1"
                        value={leadSelectionCount}
                        onChange={(event) =>
                          setLeadSelectionCount(event.target.value)
                        }
                      />
                    </label>
                  </div>

                  {/* Selection Actions */}
                  <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        const requestedCount = Number(leadSelectionCount);

                        if (
                          !Number.isInteger(requestedCount) ||
                          requestedCount < 1
                        ) {
                          toast.error(
                            "Enter a whole number of leads to select.",
                          );
                          return;
                        }

                        const assigned = new Set(
                          previewData.assignedLeadIndices || [],
                        );
                        const selected = new Set(selectedLeadIndices);
                        const nextIndices = [];

                        for (
                          let index = 0;
                          index < previewData.leadCount &&
                          nextIndices.length < requestedCount;
                          index += 1
                        ) {
                          if (
                            !assigned.has(index) &&
                            !selected.has(index)
                          ) {
                            nextIndices.push(index);
                          }
                        }

                        setSelectedLeadIndices((current) =>
                          [
                            ...new Set([...current, ...nextIndices]),
                          ].sort((a, b) => a - b),
                        );
                      }}
                      disabled={
                        !Number.isInteger(Number(leadSelectionCount)) ||
                        Number(leadSelectionCount) < 1
                      }
                    >
                      Select Next Available
                    </Button>

                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        const assigned = new Set(
                          previewData.assignedLeadIndices || [],
                        );

                        const visibleAvailable = previewData.rows
                          .map((row) => row.id - 1)
                          .filter((index) => !assigned.has(index));

                        setSelectedLeadIndices((current) =>
                          [
                            ...new Set([
                              ...current,
                              ...visibleAvailable,
                            ]),
                          ].sort((a, b) => a - b),
                        );
                      }}
                    >
                      Select Available on This Page
                    </Button>

                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setSelectedLeadIndices([])}
                      disabled={!selectedLeadIndices.length}
                    >
                      Clear Selection
                    </Button>

                    {selectedLeadIndices.length > 0 && (
                      <Button
                        type="button"
                        disabled={
                          busy ||
                          previewLoading ||
                          !assignmentForm.employeeId ||
                          !assignmentForm.seniorReviewerId
                        }
                        onClick={handleAssignSelectedLeads}
                      >
                        <Users size={16} />
                        Assign{" "}
                        {formatNumber(selectedLeadIndices.length)} Leads
                      </Button>
                    )}
                  </div>
                </>
              ) : (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
                  All campaign leads are assigned. No more leads are
                  available to assign.
                </div>
              )}
            </div>
          )}

          {/* Workbook Table */}
          <div className="w-full min-w-0 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
            <div className="min-w-[900px]">
              <QualityDataGrid
                title="Workbook Rows"
                columns={[
                  ...(manager
                    ? [
                        {
                          key: "selectLead",
                          name: "Assign",
                          width: 90,
                          getValue: (row) => row.id,
                          renderCell: ({ row }) => {
                            const index = row.id - 1;

                            const assigned =
                              previewData.allRowsAssigned ||
                              (
                                previewData.assignedLeadIndices || []
                              ).includes(index);

                            return (
                              <input
                                aria-label={`Select lead ${row.id} for Quality assignment`}
                                type="checkbox"
                                disabled={assigned}
                                checked={selectedLeadIndices.includes(
                                  index,
                                )}
                                onChange={(event) => {
                                  setSelectedLeadIndices((current) =>
                                    event.target.checked
                                      ? [
                                          ...new Set([
                                            ...current,
                                            index,
                                          ]),
                                        ].sort((a, b) => a - b)
                                      : current.filter(
                                          (value) => value !== index,
                                        ),
                                  );
                                }}
                              />
                            );
                          },
                        },
                        {
                          key: "assignedTo",
                          name: "Assigned To",
                          width: 160,
                          getValue: (row) =>
                            personName(
                              previewLeadOwners.get(row.id - 1) ||
                                previewData.defaultAssignedTo,
                            ),
                          renderCell: ({ row }) => {
                            const employee =
                              previewLeadOwners.get(row.id - 1) ||
                              previewData.defaultAssignedTo;

                            return employee
                              ? personName(employee)
                              : "Unassigned";
                          },
                        },
                      ]
                    : []),
                  ...previewData.columns,
                ]}
                rows={previewData.rows}
                rowKeyGetter={(row) => row.id}
              />
            </div>
          </div>

          {/* Pagination */}
          <div className="mt-4 flex flex-col gap-3 border-t border-slate-200 pt-4 dark:border-slate-700 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Rows {previewOffset + 1}–
              {previewOffset + previewData.rows.length} of{" "}
              {formatNumber(previewData.leadCount)}
            </span>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={previewOffset === 0 || previewLoading}
                onClick={() =>
                  setPreviewOffset((offset) =>
                    Math.max(0, offset - 200),
                  )
                }
              >
                Previous
              </Button>

              <Button
                type="button"
                variant="secondary"
                disabled={!previewData.hasMore || previewLoading}
                onClick={() =>
                  setPreviewOffset((offset) => offset + 200)
                }
              >
                Next
              </Button>
            </div>
          </div>
        </>
      ) : (
        <EmptyState>No lead rows found in this workbook.</EmptyState>
      )}
    </Panel>
  )}
</div>

  );
}
