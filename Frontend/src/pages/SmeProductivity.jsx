import { useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { useSearchParams } from "react-router-dom";
import { can } from "../features/authSlice";
import {
  createSmeAdhocTask,
  downloadSmeAdhocTaskDocument,
  getSmeAdhocTasks,
  recalculateMonthlyProductivityScores,
  reviewSmeAdhocTask,
  updateSmeAdhocTask,
  updateSmeDeliveryPoints,
} from "../services/productivityService";

const getCurrentIstPeriod = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );
  return { month: Number(values.month), year: Number(values.year) };
};

const formatNumber = (value) =>
  value == null
    ? "—"
    : Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 });
const getErrorMessage = (error) =>
  error.response?.data?.message || error.message || "Could not load SME tasks.";
const isSmeUser = (user) =>
  String(user?.designation || "").trim().toLowerCase() ===
  "subject matter expert (sme)";
const inputClass =
  "rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";
const cardClass =
  "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900";

export default function SmeProductivity() {
  const { user } = useSelector((state) => state.auth);
  const [searchParams] = useSearchParams();
  const isSme = isSmeUser(user);
  const canManageTeam = can(user, "productivity", "team") && !isSme;
  const period = useMemo(getCurrentIstPeriod, []);
  const [month, setMonth] = useState(period.month);
  const [year, setYear] = useState(period.year);
  const [employees, setEmployees] = useState([]);
  const [employeeId, setEmployeeId] = useState(
    () => searchParams.get("employeeId") || "",
  );
  const [score, setScore] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [taskDate, setTaskDate] = useState("");
  const [taskName, setTaskName] = useState("");
  const [taskStatus, setTaskStatus] = useState("On-time");
  const [taskDocument, setTaskDocument] = useState(null);
  const taskFormRef = useRef(null);
  const [downloadingDocumentId, setDownloadingDocumentId] = useState("");
  const [deliveryKpiPoints, setDeliveryKpiPoints] = useState("0");
  const [deliveryIncentivePoints, setDeliveryIncentivePoints] = useState("0");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const selectedEmployeeId = isSme ? String(user?._id || user?.id || "") : employeeId;
  const taskDateMin = `${year}-${String(month).padStart(2, "0")}-01`;
  const taskDateMax = new Date(Date.UTC(year, month, 0))
    .toISOString()
    .slice(0, 10);

  useEffect(() => {
    if (!canManageTeam) return undefined;
    let active = true;
    setLoading(true);
    setError("");
    recalculateMonthlyProductivityScores({ month, year })
      .then((result) => {
        if (!active) return;
        const smeRows = (result.employeeRows || []).filter(
          (row) =>
            String(row.designation || "").trim().toLowerCase() ===
            "subject matter expert (sme)",
        );
        setEmployees(smeRows);
        setEmployeeId((current) =>
          smeRows.some((row) => String(row.employeeId) === current)
            ? current
            : String(smeRows[0]?.employeeId || ""),
        );
      })
      .catch((requestError) => {
        if (active) setError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [canManageTeam, month, year]);

  useEffect(() => {
    if (!isSme && !canManageTeam) return undefined;
    if (!selectedEmployeeId) {
      setTasks([]);
      setScore(null);
      return undefined;
    }
    let active = true;
    setLoading(true);
    setError("");
    const params = { month, year, employeeId: selectedEmployeeId };
    Promise.all([
      getSmeAdhocTasks(params),
      recalculateMonthlyProductivityScores(params),
    ])
      .then(([taskResult, scoreResult]) => {
        if (!active) return;
        setTasks(taskResult.tasks || []);
        const nextScore =
          scoreResult.employeeRows?.find(
            (row) => String(row.employeeId) === selectedEmployeeId,
          ) || null;
        setScore(nextScore);
        if (nextScore) {
          setDeliveryKpiPoints(String(nextScore.deliveryKpiPoints || 0));
          setDeliveryIncentivePoints(
            String(nextScore.deliveryIncentivePoints || 0),
          );
        }
      })
      .catch((requestError) => {
        if (active) setError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isSme, canManageTeam, selectedEmployeeId, month, year]);

  const refreshSelectedEmployee = async () => {
    const params = { month, year, employeeId: selectedEmployeeId };
    const [taskResult, scoreResult] = await Promise.all([
      getSmeAdhocTasks(params),
      recalculateMonthlyProductivityScores(params),
    ]);
    setTasks(taskResult.tasks || []);
    setScore(
      scoreResult.employeeRows?.find(
        (row) => String(row.employeeId) === selectedEmployeeId,
      ) || null,
    );
  };

  const submitTask = async (event) => {
    event.preventDefault();
    if (taskDocument && taskDocument.size > 20 * 1024 * 1024) {
      setError("Task documents must be 20 MB or smaller.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await createSmeAdhocTask({
        taskDate,
        taskName,
        status: taskStatus,
        document: taskDocument,
      });
      setTaskName("");
      setTaskDocument(null);
      taskFormRef.current?.reset();
      await refreshSelectedEmployee();
      setNotice("Task added to the selected month.");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  const downloadTaskDocument = async (task) => {
    setDownloadingDocumentId(task._id);
    setError("");
    const extension = task.document?.fileName?.split(".").pop()?.toLowerCase();
    const previewableExtensions = new Set([
      "pdf",
      "jpg",
      "jpeg",
      "png",
      "webp",
      "txt",
    ]);
    const previewWindow = previewableExtensions.has(extension)
      ? window.open("about:blank", "_blank")
      : null;
    if (previewWindow) previewWindow.opener = null;
    try {
      const blob = await downloadSmeAdhocTaskDocument(task._id);
      const url = window.URL.createObjectURL(blob);
      if (
        previewWindow &&
        (blob.type === "application/pdf" ||
          blob.type.startsWith("image/") ||
          blob.type.startsWith("text/plain"))
      ) {
        previewWindow.location.replace(url);
        window.setTimeout(() => window.URL.revokeObjectURL(url), 60000);
        return;
      }
      previewWindow?.close();
      const link = window.document.createElement("a");
      link.href = url;
      link.download = task.document?.fileName || "task-document";
      window.document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 60000);
    } catch (requestError) {
      previewWindow?.close();
      setError(getErrorMessage(requestError));
    } finally {
      setDownloadingDocumentId("");
    }
  };

  const updateTask = async (task, patch) => {
    setSaving(true);
    setError("");
    try {
      await updateSmeAdhocTask(task._id, {
        taskDate: patch.taskDate || task.taskDate.slice(0, 10),
        taskName: patch.taskName ?? task.taskName,
        status: patch.status ?? task.status,
      });
      await refreshSelectedEmployee();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  const reviewTask = async (task, approved) => {
    setSaving(true);
    setError("");
    try {
      await reviewSmeAdhocTask(task._id, approved);
      await refreshSelectedEmployee();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  const saveDeliveryPoints = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const updated = await updateSmeDeliveryPoints({
        employeeId: selectedEmployeeId,
        month,
        year,
        deliveryKpiPoints: Number(deliveryKpiPoints),
        deliveryIncentivePoints: Number(deliveryIncentivePoints),
      });
      setScore(updated);
      setNotice("Delivery points saved for this month.");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  if (!isSme && !canManageTeam) {
    return (
      <main className="p-5">
        <p role="alert" className="text-sm text-rose-700">
          This page is available only to SME employees and authorized managers.
        </p>
      </main>
    );
  }

  return (
    <main className="space-y-5 p-4 sm:p-6">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">
          Productivity · SME
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
          Monthly SME tasks and points
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Task dates determine the month. Each manager-approved On-time task earns one KPI ad-hoc point, up to 8 per month.
        </p>
      </header>

      <section className={`${cardClass} flex flex-wrap items-end gap-3`}>
        <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
          Month
          <select
            className={inputClass}
            value={month}
            onChange={(event) => setMonth(Number(event.target.value))}
          >
            {Array.from({ length: 12 }, (_, index) => (
              <option key={index + 1} value={index + 1}>
                {new Date(Date.UTC(2020, index, 1)).toLocaleString("en", {
                  month: "long",
                  timeZone: "UTC",
                })}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
          Year
          <input
            className={inputClass}
            type="number"
            min="2000"
            max="2100"
            value={year}
            onChange={(event) => setYear(Number(event.target.value))}
          />
        </label>
        {canManageTeam && (
          <label className="grid min-w-56 gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
            SME employee
            <select
              className={inputClass}
              value={employeeId}
              onChange={(event) => setEmployeeId(event.target.value)}
            >
              {employees.map((employee) => (
                <option key={employee.employeeId} value={employee.employeeId}>
                  {employee.employeeName} · {employee.employeeCode}
                </option>
              ))}
            </select>
          </label>
        )}
      </section>

      {error && (
        <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-950/30 dark:text-rose-300">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300">
          {notice}
        </p>
      )}
      {loading ? (
        <p role="status" className="text-sm text-slate-500">Loading monthly SME data...</p>
      ) : !selectedEmployeeId ? (
        <p className={cardClass}>No SME employees are available in your team.</p>
      ) : (
        <>
          {score && (
            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["Productivity", `${formatNumber(score.productivityPercentage)}%`, `${formatNumber(score.productivityPoints)} / 30 KPI · ${formatNumber(score.incentiveProductivityPoints)} / 55 incentive`],
                ["Quality", `${formatNumber(score.qualityPercentage)}%`, `${formatNumber(score.qualityPoints)} / 40 KPI · ${formatNumber(score.incentiveQualityPoints)} / 20 incentive`],
                ["Supervision", `${formatNumber(score.supervisionPercentage)}%`, `${formatNumber(score.supervisionPoints)} / 10 KPI · ${formatNumber(score.incentiveSupervisionPoints)} / 16 incentive`],
                ["Attendance", `${formatNumber(score.attendancePercentage)}%`, `${formatNumber(score.attendancePoints)} / 1 point`],
                ["Deliveries", `${formatNumber(score.deliveryPercentage)}%`, `${formatNumber(score.deliveryKpiPoints)} / 6 KPI · ${formatNumber(score.deliveryIncentivePoints)} / 8 incentive`],
                ["Ad-hoc tasks", `${formatNumber(score.adhocTaskPoints)} / 8 points`, `${formatNumber(score.adhocTaskCount)} task(s) this month`],
                ["KPI final points", formatNumber(score.totalScore), "Includes up to 5 manager points"],
                ["Incentive final points", formatNumber(score.finalPoints), `${formatNumber(score.incentiveAmount)} monthly incentive`],
              ].map(([label, value, note]) => (
                <article key={label} className={cardClass}>
                  <p className="text-xs font-semibold uppercase text-slate-500">{label}</p>
                  <p className="mt-2 text-xl font-bold text-slate-900 dark:text-white">{value}</p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{note}</p>
                </article>
              ))}
            </section>
          )}

          {isSme ? (
            <form ref={taskFormRef} onSubmit={submitTask} className={`${cardClass} grid gap-3 sm:grid-cols-2 lg:grid-cols-4`}>
              <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                Task date
                <input required type="date" min={taskDateMin} max={taskDateMax} className={inputClass} value={taskDate} onChange={(event) => setTaskDate(event.target.value)} />
              </label>
              <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300 lg:col-span-2">
                Task name
                <input required maxLength={300} className={inputClass} value={taskName} onChange={(event) => setTaskName(event.target.value)} placeholder="Describe the assigned task" />
              </label>
              <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                Status
                <select className={inputClass} value={taskStatus} onChange={(event) => setTaskStatus(event.target.value)}>
                  <option value="On-time">On-time</option>
                  <option value="Delay">Delay</option>
                </select>
              </label>
              <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300 sm:col-span-2">
                Attach document (optional, max 20 MB)
                <input
                  type="file"
                  className={inputClass}
                  onChange={(event) => setTaskDocument(event.target.files?.[0] || null)}
                />
                {taskDocument && (
                  <span className="font-normal">
                    {taskDocument.name} · {formatNumber(taskDocument.size / (1024 * 1024))} MB
                  </span>
                )}
              </label>
              <button disabled={saving} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-2 lg:col-span-4">
                {saving ? "Saving..." : "Add monthly task"}
              </button>
            </form>
          ) : score && (
            <form onSubmit={saveDeliveryPoints} className={`${cardClass} flex flex-wrap items-end gap-3`}>
              <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                Delivery KPI points (0–6)
                <input required type="number" min="0" max="6" step="0.01" className={inputClass} value={deliveryKpiPoints} onChange={(event) => setDeliveryKpiPoints(event.target.value)} />
              </label>
              <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                Delivery incentive points (0–8)
                <input required type="number" min="0" max="8" step="0.01" className={inputClass} value={deliveryIncentivePoints} onChange={(event) => setDeliveryIncentivePoints(event.target.value)} />
              </label>
              <p className="max-w-sm text-xs text-slate-500 dark:text-slate-400">
                Supervision uses finalized monthly scores from direct-report Research Analysts/Senior Research Analysts who have completed at least six months of service. {formatNumber(score.supervisedTeamCount)} eligible team member(s); {formatNumber(score.missedTeamTargetCount)} missed target(s).
              </p>
              <button disabled={saving} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                {saving ? "Saving..." : "Save delivery points"}
              </button>
            </form>
          )}

          <section className={`${cardClass} overflow-x-auto`}>
            <h2 className="mb-3 text-lg font-bold text-slate-900 dark:text-white">
              {canManageTeam ? "Review SME monthly task tracker" : "My monthly task tracker"}
            </h2>
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase text-slate-500">
                  {canManageTeam && <th className="px-3 py-2">SME</th>}
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Task</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Manager review</th>
                  <th className="px-3 py-2">Point</th>
                  <th className="px-3 py-2">Document</th>
                  {isSme && <th className="px-3 py-2">Update</th>}
                  {canManageTeam && <th className="px-3 py-2">Action</th>}
                </tr>
              </thead>
              <tbody>
                {tasks.map((task) => (
                  <TaskRow
                    key={task._id}
                    task={task}
                    canManageTeam={canManageTeam}
                    isSme={isSme}
                    saving={saving}
                    downloadingDocument={downloadingDocumentId === task._id}
                    taskDateMin={taskDateMin}
                    taskDateMax={taskDateMax}
                    onUpdate={updateTask}
                    onReview={reviewTask}
                    onDownloadDocument={downloadTaskDocument}
                  />
                ))}
                {!tasks.length && (
                  <tr><td className="px-3 py-5 text-center text-slate-500" colSpan={canManageTeam ? 8 : 7}>No tasks recorded for this month.</td></tr>
                )}
              </tbody>
            </table>
          </section>
        </>
      )}
    </main>
  );
}

function TaskRow({ task, canManageTeam, isSme, saving, downloadingDocument, taskDateMin, taskDateMax, onUpdate, onReview, onDownloadDocument }) {
  const [status, setStatus] = useState(task.status);
  const [taskDate, setTaskDate] = useState(task.taskDate.slice(0, 10));
  const [taskName, setTaskName] = useState(task.taskName);
  const employee = typeof task.employeeId === "object" ? task.employeeId : null;
  const reviewed = task.managerApproved === true;
  return (
    <tr className="border-b border-slate-100 dark:border-slate-800">
      {canManageTeam && <td className="px-3 py-2">{employee?.name || "SME"}</td>}
      <td className="px-3 py-2">
        {isSme && !reviewed ? (
          <input type="date" min={taskDateMin} max={taskDateMax} className={inputClass} value={taskDate} onChange={(event) => setTaskDate(event.target.value)} />
        ) : taskDate}
      </td>
      <td className="px-3 py-2">
        {isSme && !reviewed ? (
          <input className={inputClass} maxLength={300} value={taskName} onChange={(event) => setTaskName(event.target.value)} />
        ) : taskName}
      </td>
      <td className="px-3 py-2">
        {isSme && !reviewed ? (
          <select className={inputClass} value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="On-time">On-time</option>
            <option value="Delay">Delay</option>
          </select>
        ) : task.status}
      </td>
      <td className="px-3 py-2">{reviewed ? "Approved" : "Pending review"}</td>
      <td className="px-3 py-2">{formatNumber(task.points || 0)} / 1</td>
      <td className="px-3 py-2">
        {task.document ? (
          <div className="grid gap-1">
            <span className="block max-w-48 truncate" title={task.document.fileName}>
              {task.document.fileName}
            </span>
            <button
              type="button"
              disabled={downloadingDocument}
              onClick={() => void onDownloadDocument(task)}
              className="w-fit font-semibold text-indigo-600 disabled:opacity-50"
            >
              {downloadingDocument ? "Loading..." : "View / download"}
            </button>
          </div>
        ) : (
          <span className="text-slate-400">—</span>
        )}
      </td>
      {isSme && <td className="px-3 py-2">{!reviewed && <button type="button" disabled={saving} onClick={() => void onUpdate(task, { taskDate, taskName, status })} className="font-semibold text-indigo-600 disabled:opacity-50">Save</button>}</td>}
      {canManageTeam && (
        <td className="px-3 py-2">
          {task.status === "On-time" ? (
            <button type="button" disabled={saving} onClick={() => void onReview(task, !reviewed)} className="font-semibold text-indigo-600 disabled:opacity-50">
              {reviewed ? "Remove point" : "Approve +1"}
            </button>
          ) : (
            <span className="text-slate-400">Delay · no point</span>
          )}
        </td>
      )}
    </tr>
  );
}
