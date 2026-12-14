export default function QualityManagementFilesTab({ workspace }) {
  const {
    Button,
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
    fileColumns,
    files,
    formatNumber,
    handleAssign,
    handleAssignSelectedLeads,
    handleDownloadCampaignHandoff,
    handleUpload,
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
    <div className="space-y-5">
              {manager && (
                <Panel title="Upload campaign file" description="Upload an Excel workbook. Lead count is read from the first worksheet after its header row.">
                  <form id="quality-upload-form" onSubmit={handleUpload} className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    <Field label="Campaign name"><Input required value={uploadForm.campaignName} onChange={(event) => setUploadForm({ ...uploadForm, campaignName: event.target.value })} /></Field>
                    <Field label="Campaign date"><Input type="date" value={uploadForm.campaignDate} onChange={(event) => setUploadForm({ ...uploadForm, campaignDate: event.target.value })} /></Field>
                    <Field label="Campaign category">
                      <Select value={uploadForm.campaignType} onChange={(event) => setUploadForm({ ...uploadForm, campaignType: event.target.value })}>
                        <option value="database">Database</option><option value="day-to-day">Day-to-day</option>
                      </Select>
                    </Field>
                    <Field label="Work type"><Select value={uploadForm.campaignKind} onChange={(event) => setUploadForm({ ...uploadForm, campaignKind: event.target.value })}><option>CDQA</option><option>CD</option></Select></Field>
                    <Field label="Priority"><Select value={uploadForm.priority} onChange={(event) => setUploadForm({ ...uploadForm, priority: event.target.value })}><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></Select></Field>
                    <Field label="Received SME campaign file (optional)">
                      <Select value={selectedCampaignHandoffId} onChange={(event) => {
                        setSelectedCampaignHandoffId(event.target.value);
                        if (event.target.value) setUpload(null);
                      }}>
                        <option value="">Select a received file</option>
                        {campaignHandoffs.filter((handoff) => handoff.status !== "created").map((handoff) => <option key={handoff._id} value={handoff._id}>{handoff.originalName} · {formatNumber(handoff.leadCount)} leads</option>)}
                      </Select>
                    </Field>
                    <Field label="Excel workbook (.xls or .xlsx)">
                      <Input key={upload ? "campaign-file-selected" : "campaign-file-empty"} required={!selectedCampaignHandoffId} disabled={Boolean(selectedCampaignHandoffId)} type="file" accept=".xls,.xlsx" onChange={(event) => setUpload(event.target.files?.[0] || null)} />
                    </Field>
                    <div className="md:col-span-2 xl:col-span-3"><Button disabled={busy}><Upload size={16} /> {selectedCampaignHandoffId ? "Create campaign" : "Upload campaign"}</Button></div>
                  </form>
                </Panel>
              )}
              {manager && campaignHandoffs.length > 0 && (
                <Panel title="Received campaign files" description="Download a received SME file or select it in the upload form to create a campaign.">
                  <div className="grid gap-3 md:grid-cols-2">
                    {campaignHandoffs.map((handoff) => (
                      <div key={handoff._id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white">{handoff.originalName}</p>
                          <p className="mt-1 text-xs text-slate-500">{formatNumber(handoff.leadCount)} leads · Sent by {personName(handoff.uploadedBy)} · {handoff.onTime ? "Before 12 PM EST" : "After 12 PM EST"} · {handoff.status}</p>
                        </div>
                        <div className="flex gap-2">
                          <Button type="button" variant="secondary" onClick={() => handleDownloadCampaignHandoff(handoff)}>Download</Button>
                          {handoff.status !== "created" && <Button type="button" variant="secondary" onClick={() => {
                            setSelectedCampaignHandoffId(handoff._id);
                            setUpload(null);
                            document.getElementById("quality-upload-form")?.scrollIntoView({ behavior: "smooth", block: "center" });
                          }}>Use file</Button>}
                        </div>
                      </div>
                    ))}
                  </div>
                </Panel>
              )}
              {canAssignCampaign && files.length > 0 && (
                <Panel title="Assign campaign file" description="Select leads in the workbook preview to split a campaign among analysts. Leave the selection empty to assign the entire unassigned file.">
                  <form id="quality-assign-form" onSubmit={handleAssign} className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
                    <Field label="Campaign file">
                      <Select required value={selectedFileId} onChange={(event) => {
                        const fileId = event.target.value;
                        setSelectedFileId(fileId);
                        setSelectedLeadIndices([]);
                        setLeadSelectionCount("250");
                        setPreviewOffset(0);
                        setPreviewData(null);
                        setPreviewFile(files.find((file) => String(file._id) === String(fileId)) || null);
                      }}>
                        <option value="">Select a file</option>
                        {files.map((file) => <option key={file._id} value={file._id}>{file.campaignName} · {formatNumber(file.leadCount)} leads</option>)}
                      </Select>
                    </Field>
                    <Field label="Quality Analyst">
                      <Select required value={assignmentForm.employeeId} onChange={(event) => setAssignmentForm({ ...assignmentForm, employeeId: event.target.value })}>
                        <option value="">Select employee</option>
                        {users.filter((employee) => employee.designation === "Quality Analyst").map((employee) => <option key={employee._id} value={employee._id}>{personName(employee)}</option>)}
                      </Select>
                    </Field>
                    <Field label="Senior Quality Analyst reviewer">
                      <Select required value={assignmentForm.seniorReviewerId} onChange={(event) => setAssignmentForm({ ...assignmentForm, seniorReviewerId: event.target.value })}>
                        <option value="">Select reviewer</option>
                        {users.filter((employee) => employee.designation === "Senior Quality Analyst").map((employee) => <option key={employee._id} value={employee._id}>{personName(employee)} — {personEmail(employee)}</option>)}
                      </Select>
                    </Field>
                    <Field label="TAT override (hours, optional)">
                      <Input min="0.25" max="720" step="0.25" type="number" placeholder={selectedFile ? "Default from lead-count rule" : ""} value={assignmentForm.tatHours} onChange={(event) => setAssignmentForm({ ...assignmentForm, tatHours: event.target.value })} />
                    </Field>
                    <div className="flex items-end"><Button disabled={busy || previewLoading || isCampaignFullyAssigned || !selectedFileId || !assignmentForm.employeeId || !assignmentForm.seniorReviewerId || (campaignHasLeadAllocations && !selectedLeadIndices.length)}><Users size={16} /> {selectedLeadIndices.length && String(selectedFileId) === String(previewFile?._id) ? `Assign ${formatNumber(selectedLeadIndices.length)} selected leads` : isCampaignFullyAssigned ? "All leads assigned" : campaignHasLeadAllocations ? "Select unassigned leads" : "Assign entire file"}</Button></div>
                  </form>
                  {selectedFile && <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">Selected file: {selectedFile.campaignName}. TAT counts only configured Quality shift hours. If no configured lead-count band matches, enter a TAT override or add a rule in Settings.</p>}
                </Panel>
              )}
              <Panel title="Campaign file register" description="Upload details, lead counts, current primary owner, and workflow status.">
                {loading ? <EmptyState>Loading campaign files…</EmptyState> : files.length === 0 ? <EmptyState>No campaign files are available yet.</EmptyState> : (
                  <QualityDataGrid
                    title="Campaign files"
                    columns={fileColumns}
                    rows={files}
                    rowKeyGetter={(row) => row._id}
                  />
                )}
              </Panel>
              {previewFile && (
                <Panel
                  title={`Workbook rows · ${previewFile.campaignName}`}
                  description={`Showing campaign lead data from the uploaded workbook. ${formatNumber(previewData?.leadCount ?? previewFile.leadCount)} total leads.`}
                  actions={
                    <Button type="button" variant="secondary" onClick={() => {
                      setPreviewFile(null);
                      setSelectedFileId("");
                      setSelectedLeadIndices([]);
                    }}>
                      Close preview
                    </Button>
                  }
                >
                  {previewLoading ? (
                    <EmptyState>Loading workbook rows…</EmptyState>
                  ) : previewError ? (
                    <div role="alert" className="rounded-lg bg-rose-50 p-4 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                      {previewError}
                    </div>
                  ) : previewData?.rows?.length ? (
                    <>
                      {canAssignCampaign && (
                        <div className="mb-4 space-y-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm dark:border-slate-700 dark:bg-slate-800">
                          <div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <strong className="text-slate-900 dark:text-white">Lead assignment progress</strong>
                              <span>
                                {formatNumber(allocatedLeadCount)} / {formatNumber(previewData.leadCount)} assigned ·{" "}
                                {formatNumber(remainingLeadCount)} remaining
                              </span>
                            </div>
                            <div
                              className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
                              role="progressbar"
                              aria-label="Campaign lead assignment progress"
                              aria-valuemin={0}
                              aria-valuemax={previewData.leadCount}
                              aria-valuenow={allocatedLeadCount}
                            >
                              <div
                                className="h-full rounded-full bg-orange-600 transition-all"
                                style={{
                                  width: `${previewData.leadCount
                                    ? (allocatedLeadCount / previewData.leadCount) * 100
                                    : 0}%`,
                                }}
                              />
                            </div>
                          </div>
                          {remainingLeadCount > 0 ? (
                            <div className="flex flex-wrap items-center gap-3">
                              <span>{formatNumber(selectedLeadIndices.length)} leads selected</span>
                              <label className="flex items-center gap-2">
                                Quality Analyst
                                <Select
                                  className="min-w-52"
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
                                    .filter((employee) => employee.designation === "Quality Analyst")
                                    .map((employee) => (
                                      <option key={employee._id} value={employee._id}>
                                        {personName(employee)}
                                      </option>
                                    ))}
                                </Select>
                              </label>
                              <label className="flex items-center gap-2">
                                Senior reviewer
                                <Select
                                  className="min-w-52"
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
                                    .filter((employee) => employee.designation === "Senior Quality Analyst")
                                    .map((employee) => (
                                      <option key={employee._id} value={employee._id}>
                                        {personName(employee)} — {personEmail(employee)}
                                      </option>
                                    ))}
                                </Select>
                              </label>
                              <label className="flex items-center gap-2">
                                Select next
                                <Input
                                  aria-label="Number of next unassigned leads to select"
                                  className="min-h-8 w-24"
                                  type="number"
                                  min="1"
                                  max={remainingLeadCount}
                                  step="1"
                                  value={leadSelectionCount}
                                  onChange={(event) => setLeadSelectionCount(event.target.value)}
                                />
                                available leads
                              </label>
                              <Button
                                type="button"
                                variant="secondary"
                                onClick={() => {
                                  const requestedCount = Number(leadSelectionCount);
                                  if (!Number.isInteger(requestedCount) || requestedCount < 1) {
                                    toast.error("Enter a whole number of leads to select.");
                                    return;
                                  }
                                  const assigned = new Set(previewData.assignedLeadIndices || []);
                                  const selected = new Set(selectedLeadIndices);
                                  const nextIndices = [];
                                  for (
                                    let index = 0;
                                    index < previewData.leadCount && nextIndices.length < requestedCount;
                                    index += 1
                                  ) {
                                    if (!assigned.has(index) && !selected.has(index)) {
                                      nextIndices.push(index);
                                    }
                                  }
                                  setSelectedLeadIndices((current) =>
                                    [...new Set([...current, ...nextIndices])].sort((a, b) => a - b),
                                  );
                                }}
                                disabled={Number(leadSelectionCount) < 1}
                              >
                                Select next available
                              </Button>
                              <Button
                                type="button"
                                variant="secondary"
                                onClick={() => {
                                  const assigned = new Set(previewData.assignedLeadIndices || []);
                                  const visibleAvailable = previewData.rows
                                    .map((row) => row.id - 1)
                                    .filter((index) => !assigned.has(index));
                                  setSelectedLeadIndices((current) =>
                                    [...new Set([...current, ...visibleAvailable])].sort((a, b) => a - b),
                                  );
                                }}
                              >
                                Select available leads on this page
                              </Button>
                              <Button
                                type="button"
                                variant="secondary"
                                onClick={() => setSelectedLeadIndices([])}
                                disabled={!selectedLeadIndices.length}
                              >
                                Clear selection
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
                                  <Users size={16} /> Assign {formatNumber(selectedLeadIndices.length)} selected leads
                                </Button>
                              )}
                            </div>
                          ) : (
                            <p className="font-semibold text-emerald-700 dark:text-emerald-300">
                              All campaign leads are assigned. No more leads are available to assign.
                            </p>
                          )}
                        </div>
                      )}
                      <QualityDataGrid
                        title="Workbook rows"
                        columns={[
                          ...(manager
                            ? [{
                                key: "selectLead",
                                name: "Assign",
                                width: 90,
                                getValue: (row) => row.id,
                                renderCell: ({ row }) => {
                                  const index = row.id - 1;
                                  const assigned = previewData.allRowsAssigned ||
                                    (previewData.assignedLeadIndices || []).includes(index);
                                  return (
                                    <input
                                      aria-label={`Select lead ${row.id} for Quality assignment`}
                                      type="checkbox"
                                      disabled={assigned}
                                      checked={selectedLeadIndices.includes(index)}
                                      onChange={(event) => {
                                        setSelectedLeadIndices((current) =>
                                          event.target.checked
                                            ? [...new Set([...current, index])].sort((a, b) => a - b)
                                            : current.filter((value) => value !== index),
                                        );
                                      }}
                                    />
                                  );
                                },
                              }, {
                                key: "assignedTo",
                                name: "Assigned to",
                                width: 160,
                                getValue: (row) =>
                                  personName(previewLeadOwners.get(row.id - 1) || previewData.defaultAssignedTo),
                                renderCell: ({ row }) => {
                                  const employee = previewLeadOwners.get(row.id - 1) || previewData.defaultAssignedTo;
                                  return employee ? personName(employee) : "Unassigned";
                                },
                              }]
                            : []),
                          ...previewData.columns,
                        ]}
                        rows={previewData.rows}
                        rowKeyGetter={(row) => row.id}
                      />
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
                        <span>
                          Rows {previewOffset + 1}–{previewOffset + previewData.rows.length} of {formatNumber(previewData.leadCount)}
                        </span>
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={previewOffset === 0 || previewLoading}
                            onClick={() => setPreviewOffset((offset) => Math.max(0, offset - 200))}
                          >
                            Previous
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={!previewData.hasMore || previewLoading}
                            onClick={() => setPreviewOffset((offset) => offset + 200)}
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
