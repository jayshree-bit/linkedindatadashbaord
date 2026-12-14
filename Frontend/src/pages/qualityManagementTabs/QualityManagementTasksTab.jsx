export default function QualityManagementTasksTab({ workspace }) {
  const {
    Button,
    Field,
    Input,
    Panel,
    QualityDataGrid,
    Select,
    TaskStatusProgress,
    busy,
    canCreateTasks,
    canReviewTasks,
    clockNow,
    currentUserId,
    dateTime,
    files,
    formatActiveElapsed,
    formatAssignedToCompleted,
    formatNumber,
    formatTaskDuration,
    handleCreateTask,
    handlePauseTask,
    handleResumeTask,
    manager,
    optionalPersonName,
    personName,
    referenceId,
    reviewNote,
    reviewQualityTask,
    run,
    selectedTask,
    selectedTaskId,
    setReviewNote,
    setSelectedTaskId,
    setTaskForm,
    setTaskPauseReason,
    setTaskWorkForm,
    startQualityTask,
    submitQualityTask,
    taskEmployeeName,
    taskForm,
    taskPauseReason,
    taskWorkForm,
    tasks,
    users,
  } = workspace;

  return (
    <div className="space-y-5">
              {canCreateTasks && (
                <Panel title="Assign an ad-hoc or cross-check task" description="Tasks are separate records and never change the file's primary QA owner.">
                  <form onSubmit={handleCreateTask} className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    <Field label="Task title"><Input required value={taskForm.title} onChange={(event) => setTaskForm({ ...taskForm, title: event.target.value })} /></Field>
                    {manager ? (
                      <Field label="Task category"><Select value={taskForm.taskType} onChange={(event) => setTaskForm({ ...taskForm, taskType: event.target.value })}><option value="ad-hoc">Ad-hoc</option><option value="cross-check">Cross-check</option><option value="database-cross-check">Database cross-check</option></Select></Field>
                    ) : (
                      <Field label="Task category"><Input value="Ad-hoc" readOnly /></Field>
                    )}
                    <Field label="Assigned analyst"><Select required value={taskForm.employeeId} onChange={(event) => setTaskForm({ ...taskForm, employeeId: event.target.value })}><option value="">Select employee</option>{users.map((employee) => <option key={employee._id} value={employee._id}>{personName(employee)} — {employee.designation}</option>)}</Select></Field>
                    {manager && (
                      <Field label="Related campaign (optional)"><Select value={taskForm.fileId} onChange={(event) => setTaskForm({ ...taskForm, fileId: event.target.value })}><option value="">None</option>{files.map((file) => <option key={file._id} value={file._id}>{file.campaignName}</option>)}</Select></Field>
                    )}
                    <Field label="Task TAT (hours, optional)"><Input min="0.25" max="720" step="0.25" type="number" value={taskForm.dueHours} onChange={(event) => setTaskForm({ ...taskForm, dueHours: event.target.value })} /></Field>
                    <div className="flex items-end"><Button disabled={busy}>Assign task</Button></div>
                  </form>
                </Panel>
              )}
              {!manager && (
                <Panel title="Submit task work" description="Start an assigned task, then submit audited leads and any errors for manager validation.">
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="Your task"><Select value={selectedTaskId} onChange={(event) => setSelectedTaskId(event.target.value)}><option value="">Select task</option>{tasks.filter((task) => referenceId(task.employeeId) === currentUserId).map((task) => <option key={task._id} value={task._id}>{task.title} — {task.status}</option>)}</Select></Field>
                    <div className="flex items-end"><Button type="button" variant="secondary" disabled={!selectedTask || !["assigned", "returned"].includes(selectedTask.status) || busy} onClick={() => run(() => startQualityTask(selectedTaskId), "Task started.")}>Start task</Button></div>
                  </div>
                  {selectedTask && ["in_progress", "paused"].includes(selectedTask.status) && (
                    <div className="mt-4 flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          {selectedTask.status === "paused" ? "Task timer paused" : "Task timer running"}
                        </p>
                        <p className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-slate-100">
                          {formatActiveElapsed(selectedTask.startedAt, selectedTask.pauseHistory, selectedTask.status, clockNow)}
                        </p>
                      </div>
                      <span className={`rounded-full px-3 py-1 text-xs font-semibold ${selectedTask.status === "paused" ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200" : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"}`}>
                        {selectedTask.status === "paused" ? "Paused" : "Running"}
                      </span>
                    </div>
                  )}
                  {selectedTask?.status === "in_progress" && (
                    <form onSubmit={handlePauseTask} className="mt-4 grid gap-3 border-t border-slate-200 pt-4 sm:grid-cols-[1fr_auto] dark:border-slate-800">
                      <Field label="Pause remark (required)">
                        <Input
                          required
                          value={taskPauseReason}
                          onChange={(event) => setTaskPauseReason(event.target.value)}
                          placeholder="Why does this task need to be paused?"
                        />
                      </Field>
                      <div className="flex items-end">
                        <Button type="submit" variant="secondary" disabled={busy || !taskPauseReason.trim()}>
                          Pause task
                        </Button>
                      </div>
                    </form>
                  )}
                  {selectedTask?.status === "paused" && (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm dark:border-amber-900 dark:bg-amber-950/30">
                      <div>
                        <p className="font-semibold text-amber-900 dark:text-amber-200">
                          Task paused since {dateTime(selectedTask.pauseHistory?.at(-1)?.pausedAt)}.
                        </p>
                        <p className="mt-1 text-amber-800 dark:text-amber-300">
                          Remark: {selectedTask.pauseHistory?.at(-1)?.reason || "—"} · Paused shift time extends the deadline.
                        </p>
                      </div>
                      <Button type="button" disabled={busy} onClick={handleResumeTask}>
                        Resume task
                      </Button>
                    </div>
                  )}
                  {selectedTask?.status === "in_progress" && (
                    <form onSubmit={(event) => {
                      event.preventDefault();
                      run(() => submitQualityTask(selectedTaskId, taskWorkForm), "Task submitted for review.");
                    }} className="mt-4 grid gap-4 border-t border-slate-200 pt-4 sm:grid-cols-3">
                      <Field label="Leads audited"><Input min="0" type="number" value={taskWorkForm.auditedLeadCount} onChange={(event) => setTaskWorkForm({ ...taskWorkForm, auditedLeadCount: event.target.value })} /></Field>
                      <Field label="Errors found"><Input min="0" type="number" value={taskWorkForm.errorCount} onChange={(event) => setTaskWorkForm({ ...taskWorkForm, errorCount: event.target.value })} /></Field>
                      <div className="flex items-end"><Button disabled={busy}>Submit task</Button></div>
                    </form>
                  )}
                </Panel>
              )}
              {canReviewTasks && (
                <Panel title="Review submitted task" description="The person who assigned the task reviews it, adds a remark, and validates completion.">
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="Submitted task"><Select value={selectedTaskId} onChange={(event) => setSelectedTaskId(event.target.value)}><option value="">Select task</option>{tasks.filter((task) => task.status === "submitted" && referenceId(task.assignedBy) === currentUserId).map((task) => <option key={task._id} value={task._id}>{task.title} — {taskEmployeeName(task)}</option>)}</Select></Field>
                    <Field label="Review remark"><Input value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} placeholder="Optional for validation; required when returning" /></Field>
                    <div className="flex items-end gap-2"><Button disabled={!selectedTaskId || busy} onClick={() => run(() => reviewQualityTask(selectedTaskId, { action: "approve", note: reviewNote }), "Task validated and marked complete.")}>Validate complete</Button><Button variant="secondary" disabled={!selectedTaskId || !reviewNote.trim() || busy} onClick={() => run(() => reviewQualityTask(selectedTaskId, { action: "return", note: reviewNote }), "Task returned.")}>Return</Button></div>
                  </div>
                </Panel>
              )}
              <Panel title={canCreateTasks ? "Quality task register" : "My Quality tasks"} description="Ad-hoc, cross-check, and database cross-check tasks are tracked independently from primary campaign assignment.">
                <QualityDataGrid
                  title={canCreateTasks ? "Quality task register" : "My Quality tasks"}
                  rows={tasks}
                  rowKeyGetter={(row) => row._id}
                  emptyMessage="No Quality tasks found."
                  columns={[
                    { key: "title", name: "Task", width: 220 },
                    { key: "taskType", name: "Category", width: 170 },
                    { key: "employee", name: "Analyst", width: 180, getValue: (row) => taskEmployeeName(row), renderCell: ({ row }) => taskEmployeeName(row) },
                    { key: "assignedBy", name: "Assigned by", width: 170, getValue: (row) => personName(row.assignedBy), renderCell: ({ row }) => personName(row.assignedBy) },
                    { key: "campaign", name: "Related campaign", width: 190, getValue: (row) => row.fileId?.campaignName || "—", renderCell: ({ row }) => row.fileId?.campaignName || "—" },
                    { key: "primaryOwner", name: "Primary owner", width: 180, getValue: (row) => optionalPersonName(row.primaryOwnerId), renderCell: ({ row }) => optionalPersonName(row.primaryOwnerId) },
                    { key: "dueAt", name: "Due", width: 180, dateFilter: true, getValue: (row) => row.dueAt, renderCell: ({ row }) => dateTime(row.dueAt) },
                    { key: "assignedAt", name: "Assigned", width: 180, dateFilter: true, getValue: (row) => row.assignedAt, renderCell: ({ row }) => dateTime(row.assignedAt) },
                    { key: "startedAt", name: "Started", width: 180, dateFilter: true, getValue: (row) => row.startedAt, renderCell: ({ row }) => dateTime(row.startedAt) },
                    { key: "submittedAt", name: "Submitted", width: 180, dateFilter: true, getValue: (row) => row.submittedAt, renderCell: ({ row }) => dateTime(row.submittedAt) },
                    { key: "completedAt", name: "Completed", width: 180, dateFilter: true, getValue: (row) => row.completedAt, renderCell: ({ row }) => dateTime(row.completedAt) },
                    { key: "activeDuration", name: "Active duration", width: 150, getValue: (row) => formatTaskDuration(row, clockNow), renderCell: ({ row }) => formatTaskDuration(row, clockNow) },
                    { key: "assignedToCompleted", name: "Assigned → completed", width: 180, getValue: (row) => formatAssignedToCompleted(row), renderCell: ({ row }) => formatAssignedToCompleted(row) },
                    { key: "audited", name: "Audited", width: 170, getValue: (row) => `${formatNumber(row.auditedLeadCount)} leads / ${formatNumber(row.errorCount)} errors`, renderCell: ({ row }) => `${formatNumber(row.auditedLeadCount)} leads / ${formatNumber(row.errorCount)} errors` },
                    { key: "validated", name: "Validated", width: 110, getValue: (row) => row.validated ? "Yes" : "No", renderCell: ({ row }) => row.validated ? "Yes" : "No" },
                    { key: "reviewNote", name: "Review remark", width: 240, getValue: (row) => row.reviewNote || "—", renderCell: ({ row }) => row.reviewNote || "—" },
                    { key: "reviewedBy", name: "Reviewed by", width: 170, getValue: (row) => personName(row.reviewedBy), renderCell: ({ row }) => row.reviewedBy ? personName(row.reviewedBy) : "—" },
                    { key: "status", name: "Status", width: 280, getValue: (row) => row.status, renderCell: ({ row }) => <TaskStatusProgress value={row.status} /> },
                  ]}
                />
              </Panel>
            </div>
  );
}
