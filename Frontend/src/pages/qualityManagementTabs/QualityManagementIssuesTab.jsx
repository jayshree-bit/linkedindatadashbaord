export default function QualityManagementIssuesTab({ workspace }) {
  const {
    Button,
    Field,
    Input,
    Panel,
    QualityDataGrid,
    ReactSelect,
    Select,
    StatusBadge,
    assignments,
    busy,
    dateTime,
    files,
    handleCreateIssue,
    issueForm,
    issues,
    manager,
    personName,
    reviewQualityIssue,
    run,
    setIssueForm,
    users,
  } = workspace;
  const fileIdOf = (value) => String(value?._id || value || "");
  const campaignAssignments = assignments.filter(
    (assignment) =>
      fileIdOf(assignment.employeeId) === String(issueForm.employeeId) &&
      !["reassigned", "cancelled"].includes(assignment.status),
  );
  const campaignsById = new Map(
    campaignAssignments.map((assignment) => [
      fileIdOf(assignment.fileId),
      assignment,
    ]),
  );
  const selectedCampaignFiles = files.filter((file) =>
    campaignsById.has(String(file._id)),
  );

  const updateCampaign = (fileId, key, value) => {
    setIssueForm((current) => ({
      ...current,
      campaigns: current.campaigns.map((campaign) =>
        campaign.fileId === fileId
          ? { ...campaign, [key]: value }
          : campaign,
      ),
    }));
  };

  return (
    <div className="space-y-5">
      {manager && (
        <Panel
          title="Record accuracy finding or client escalation"
          description="Select one or more campaigns to record audit counts and a separate description for each. Only manager-confirmed items affect the monthly KPI and incentive scores."
        >
          <form onSubmit={handleCreateIssue} className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              <Field label="Record type">
                <Select
                  value={issueForm.type}
                  onChange={(event) =>
                    setIssueForm({
                      ...issueForm,
                      type: event.target.value,
                      escalationType: "none",
                    })
                  }
                >
                  <option value="accuracy">Accuracy error</option>
                  <option value="escalation">Client escalation</option>
                </Select>
              </Field>
              <Field label="Quality Analyst">
                <Select
                  required
                  value={issueForm.employeeId}
                  onChange={(event) =>
                    setIssueForm({
                      ...issueForm,
                      employeeId: event.target.value,
                      campaigns: [],
                    })
                  }
                >
                  <option value="">Select employee</option>
                  {users
                    .filter((employee) => employee.designation === "Quality Analyst")
                    .map((employee) => (
                      <option key={employee._id} value={employee._id}>
                        {personName(employee)}
                      </option>
                    ))}
                </Select>
              </Field>
              {issueForm.type === "escalation" && (
                <Field label="Escalation type">
                  <Select
                    value={issueForm.escalationType}
                    onChange={(event) =>
                      setIssueForm({ ...issueForm, escalationType: event.target.value })
                    }
                  >
                    <option value="none">No escalation</option>
                    <option value="minor">Minor (−5 points)</option>
                    <option value="major">Major (−10 points)</option>
                  </Select>
                </Field>
              )}
              <Field label="Related campaigns (optional; select multiple)">
                <ReactSelect
                  isMulti
                  closeMenuOnSelect={false}
                  options={selectedCampaignFiles.map((file) => ({
                    value: file._id,
                    label: file.campaignName,
                  }))}
                  value={issueForm.campaigns.map((campaign) => ({
                    value: campaign.fileId,
                    label:
                      files.find((file) => String(file._id) === campaign.fileId)
                        ?.campaignName || "Selected campaign",
                  }))}
                  isDisabled={!issueForm.employeeId}
                  classNamePrefix="quality-issue-campaign"
                  onChange={(selectedOptions) => {
                    const fileIds = (selectedOptions || []).map(
                      (option) => option.value,
                    );
                    const selected = fileIds.map((fileId) => {
                      const existing = issueForm.campaigns.find(
                        (campaign) => campaign.fileId === fileId,
                      );
                      if (existing) return existing;
                      const assignment = campaignsById.get(fileId);
                      return {
                        fileId,
                        assignmentId: assignment?._id || "",
                        leadCount: String(
                          assignment?.assignedLeadCount ??
                            assignment?.fileId?.leadCount ??
                            0,
                        ),
                        errorCount: "0",
                        description: "",
                      };
                    });
                    setIssueForm({ ...issueForm, campaigns: selected });
                  }}
                />
                <p className="mt-1 text-xs text-slate-500">
                  Audit counts and descriptions are entered separately for each selected campaign.
                </p>
              </Field>
            </div>
            {issueForm.campaigns.length > 0 ? (
              <div className="space-y-3">
                {issueForm.campaigns.map((campaign) => {
                  const file = files.find(
                    (item) => String(item._id) === campaign.fileId,
                  );
                  return (
                    <section
                      key={campaign.fileId}
                      className="grid gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800 md:grid-cols-2 xl:grid-cols-4"
                    >
                      <div className="font-semibold text-slate-900 dark:text-white xl:col-span-4">
                        {file?.campaignName || "Selected campaign"}
                      </div>
                      {issueForm.type === "accuracy" && (
                        <>
                          <Field label="Audited leads">
                            <Input
                              required
                              min="0"
                              type="number"
                              value={campaign.leadCount}
                              onChange={(event) =>
                                updateCampaign(campaign.fileId, "leadCount", event.target.value)
                              }
                            />
                          </Field>
                          <Field label="Error count">
                            <Input
                              required
                              min="0"
                              type="number"
                              value={campaign.errorCount}
                              onChange={(event) =>
                                updateCampaign(campaign.fileId, "errorCount", event.target.value)
                              }
                            />
                          </Field>
                        </>
                      )}
                      <Field label="Campaign description">
                        <Input
                          required
                          value={campaign.description}
                          onChange={(event) =>
                            updateCampaign(campaign.fileId, "description", event.target.value)
                          }
                        />
                      </Field>
                    </section>
                  );
                })}
              </div>
            ) : (
              <>
                {issueForm.type === "accuracy" && (
                  <div className="grid gap-4 md:grid-cols-2">
                    <Field label="Audited leads">
                      <Input
                        min="0"
                        type="number"
                        value={issueForm.leadCount}
                        onChange={(event) =>
                          setIssueForm({ ...issueForm, leadCount: event.target.value })
                        }
                      />
                    </Field>
                    <Field label="Error count">
                      <Input
                        min="0"
                        type="number"
                        value={issueForm.errorCount}
                        onChange={(event) =>
                          setIssueForm({ ...issueForm, errorCount: event.target.value })
                        }
                      />
                    </Field>
                  </div>
                )}
                <Field label="Description">
                  <Input
                    required
                    value={issueForm.description}
                    onChange={(event) =>
                      setIssueForm({ ...issueForm, description: event.target.value })
                    }
                  />
                </Field>
              </>
            )}
            <div>
              <Button disabled={busy}>Record for review</Button>
            </div>
          </form>
        </Panel>
      )}
              {manager && issues.some((issue) => issue.status === "pending") && (
                <Panel title="Validate pending issues" description="Confirm to include in Quality scoring, or dismiss to exclude.">
                  <div className="space-y-3">
                    {issues.filter((issue) => issue.status === "pending").map((issue) => (
                      <div key={issue._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                        <div><p className="font-semibold text-slate-900 dark:text-white">{issue.type === "escalation" ? `Client escalation · ${issue.escalationType || "minor"}` : "Accuracy error"} · {personName(issue.employeeId)}</p><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{issue.fileId?.campaignName ? `${issue.fileId.campaignName} · ` : ""}{issue.description}{issue.type === "accuracy" ? ` · ${issue.errorCount} errors / ${issue.leadCount} audited leads` : ""}</p></div>
                        <div className="flex gap-2"><Button onClick={() => run(() => reviewQualityIssue(issue._id, { action: "confirm" }), "Issue confirmed.")}>Confirm</Button><Button variant="secondary" onClick={() => run(() => reviewQualityIssue(issue._id, { action: "dismiss" }), "Issue dismissed.")}>Dismiss</Button></div>
                      </div>
                    ))}
                  </div>
                </Panel>
              )}
              <Panel title="Accuracy and escalation register" description="Scoring includes manager-confirmed items only.">
                <QualityDataGrid
                  title="Accuracy and escalation register"
                  rows={issues}
                  rowKeyGetter={(row) => row._id}
                  emptyMessage="No accuracy findings or escalations recorded."
                  columns={[
                    { key: "createdAt", name: "Date", width: 180, dateFilter: true, getValue: (row) => row.createdAt, renderCell: ({ row }) => dateTime(row.createdAt) },
                    { key: "employee", name: "Analyst", width: 180, getValue: (row) => personName(row.employeeId), renderCell: ({ row }) => personName(row.employeeId) },
                    { key: "type", name: "Type", width: 180, getValue: (row) => row.type === "escalation" ? `${row.type} ${row.escalationType || "minor"}` : row.type, renderCell: ({ row }) => row.type === "escalation" ? `Client escalation · ${row.escalationType || "minor"}` : "Accuracy error" },
                    { key: "campaign", name: "Campaign", width: 190, getValue: (row) => row.fileId?.campaignName || "—", renderCell: ({ row }) => row.fileId?.campaignName || "—" },
                    { key: "description", name: "Description", width: 300 },
                    { key: "count", name: "Errors / audited", width: 150, getValue: (row) => row.type === "accuracy" ? `${row.errorCount} / ${row.leadCount}` : "—", renderCell: ({ row }) => row.type === "accuracy" ? `${row.errorCount} / ${row.leadCount}` : "—" },
                    { key: "status", name: "Status", width: 140, getValue: (row) => row.status, renderCell: ({ row }) => <StatusBadge value={row.status} /> },
                  ]}
                />
              </Panel>
            </div>
  );
}
