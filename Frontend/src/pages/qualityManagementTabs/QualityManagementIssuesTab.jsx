export default function QualityManagementIssuesTab({ workspace }) {
  const {
    Button,
    Field,
    Input,
    Panel,
    QualityDataGrid,
    Select,
    StatusBadge,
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

  return (
    <div className="space-y-5">
              {manager && (
                <Panel title="Record accuracy finding or client escalation" description="Items remain pending until confirmed; only confirmed items are used in scoring.">
                  <form onSubmit={handleCreateIssue} className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    <Field label="Record type"><Select value={issueForm.type} onChange={(event) => setIssueForm({ ...issueForm, type: event.target.value })}><option value="accuracy">Accuracy error</option><option value="escalation">Client escalation</option></Select></Field>
                    <Field label="Quality Analyst"><Select required value={issueForm.employeeId} onChange={(event) => setIssueForm({ ...issueForm, employeeId: event.target.value })}><option value="">Select employee</option>{users.map((employee) => <option key={employee._id} value={employee._id}>{personName(employee)} — {employee.designation}</option>)}</Select></Field>
                    <Field label="Related campaign (optional)"><Select value={issueForm.fileId} onChange={(event) => setIssueForm({ ...issueForm, fileId: event.target.value })}><option value="">None</option>{files.map((file) => <option key={file._id} value={file._id}>{file.campaignName}</option>)}</Select></Field>
                    {issueForm.type === "accuracy" && <><Field label="Audited leads"><Input min="0" type="number" readOnly={Boolean(issueForm.fileId)} value={issueForm.leadCount} onChange={(event) => setIssueForm({ ...issueForm, leadCount: event.target.value })} /></Field><Field label="Error count"><Input min="0" type="number" value={issueForm.errorCount} onChange={(event) => setIssueForm({ ...issueForm, errorCount: event.target.value })} /></Field></>}
                    <Field label="Description"><Input required value={issueForm.description} onChange={(event) => setIssueForm({ ...issueForm, description: event.target.value })} /></Field>
                    <div className="flex items-end"><Button disabled={busy}>Record for review</Button></div>
                  </form>
                </Panel>
              )}
              {manager && issues.some((issue) => issue.status === "pending") && (
                <Panel title="Validate pending issues" description="Confirm to include in Quality scoring, or dismiss to exclude.">
                  <div className="space-y-3">
                    {issues.filter((issue) => issue.status === "pending").map((issue) => (
                      <div key={issue._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                        <div><p className="font-semibold text-slate-900 dark:text-white">{issue.type} · {personName(issue.employeeId)}</p><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{issue.description} · {issue.errorCount} errors / {issue.leadCount} audited leads</p></div>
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
                    { key: "type", name: "Type", width: 130, getValue: (row) => row.type, renderCell: ({ row }) => String(row.type || "").replace(/^./, (value) => value.toUpperCase()) },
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
