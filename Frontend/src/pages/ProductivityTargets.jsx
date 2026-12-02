import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { can } from "../features/authSlice";
import {
  getProductivityEmployees,
  getProductivityTargets,
  saveProductivityTarget,
  saveProductivityTargetForAll,
} from "../services/productivityService";

const defaults = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  return {
    year: Number(parts.find((part) => part.type === "year")?.value),
    month: Number(parts.find((part) => part.type === "month")?.value),
  };
};
const inputClass = "w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";
const cardClass = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900";

export default function ProductivityTargets() {
  const { user } = useSelector((state) => state.auth);
  const canEdit = can(user, "productivity", "edit");
  const [searchParams] = useSearchParams();
  const initialDate = useMemo(defaults, []);
  const [month, setMonth] = useState(initialDate.month);
  const [year, setYear] = useState(initialDate.year);
  const [employeeId, setEmployeeId] = useState(searchParams.get("employeeId") || "");
  const [applyToAll, setApplyToAll] = useState(false);
  const [employees, setEmployees] = useState([]);
  const [targets, setTargets] = useState([]);
  const [form, setForm] = useState({
    monthlyTarget: "",
    workingDaysExceptPaidLeaves: "",
    companyHolidays: "0",
  });
  const [editingId, setEditingId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!canEdit) return undefined;
    let active = true;
    getProductivityEmployees()
      .then((result) => {
        if (!active) return;
        setEmployees(result);
        const preselected = searchParams.get("employeeId");
        if (preselected) setEmployeeId(preselected);
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || requestError.message);
      });
    return () => {
      active = false;
    };
  }, [canEdit, searchParams]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getProductivityTargets({
      month,
      year,
      ...(employeeId && !applyToAll ? { employeeId } : {}),
    })
      .then((result) => {
        if (active) setTargets(result);
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [month, year, employeeId, applyToAll]);

  const selectedTarget = targets.find((target) => target.employeeId === employeeId);
  const netDays = Number(form.workingDaysExceptPaidLeaves) - Number(form.companyHolidays || 0);
  const dailyTarget = netDays > 0 ? Number(form.monthlyTarget || 0) / netDays : 0;

  useEffect(() => {
    if (editingId) return;
    if (!selectedTarget) {
      setForm({
        monthlyTarget: "",
        workingDaysExceptPaidLeaves: "",
        companyHolidays: "0",
      });
      return;
    }
    setForm({
      monthlyTarget: String(selectedTarget.monthlyTarget),
      workingDaysExceptPaidLeaves: String(selectedTarget.workingDaysExceptPaidLeaves),
      companyHolidays: String(selectedTarget.companyHolidays),
    });
  }, [editingId, employeeId, month, selectedTarget, year]);

  const startEdit = (target) => {
    setApplyToAll(false);
    setEmployeeId(String(target.employeeId));
    setEditingId(target._id);
    setForm({
      monthlyTarget: String(target.monthlyTarget),
      workingDaysExceptPaidLeaves: String(target.workingDaysExceptPaidLeaves),
      companyHolidays: String(target.companyHolidays),
    });
    setError("");
    setNotice("");
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!canEdit || (!applyToAll && !employeeId)) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const targetInput = {
          employeeId,
          month,
          year,
          monthlyTarget: Number(form.monthlyTarget),
          workingDaysExceptPaidLeaves: Number(form.workingDaysExceptPaidLeaves),
          companyHolidays: Number(form.companyHolidays),
        };
      if (applyToAll) {
        const confirmed = window.confirm(
          `Apply this target to all ${employees.length} users for ${month}/${year}? Existing targets will be updated and their previous values retained in history.`,
        );
        if (!confirmed) return;
        const result = await saveProductivityTargetForAll({
          ...targetInput,
          employeeId: undefined,
        });
        setNotice(result.message);
        if (result.failures?.length) {
          setError(result.failures.map((failure) => `${failure.employeeName}: ${failure.message}`).join("; "));
        }
        const refreshed = await getProductivityTargets({ month, year });
        setTargets(refreshed);
        setEditingId("");
      } else {
        const saved = await saveProductivityTarget(
          targetInput,
          editingId || selectedTarget?._id,
        );
        setTargets((current) => [
          saved,
          ...current.filter((target) => String(target._id) !== String(saved._id)),
        ]);
        setEditingId(saved._id);
        setNotice("Monthly target saved.");
      }
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="space-y-6 p-4 sm:p-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">Productivity</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">Monthly target setting</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Each employee, month, and year has a separate target record.</p>
        </div>
        <Link to="/productivity/dashboard" className="text-sm font-semibold text-indigo-600 hover:underline">Back to dashboard</Link>
      </header>

      <section className={`${cardClass} flex flex-wrap items-end gap-3`}>
        <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
          Month
          <select className={inputClass} value={month} onChange={(event) => { setEditingId(""); setMonth(Number(event.target.value)); }}>
            {Array.from({ length: 12 }, (_, index) => <option key={index + 1} value={index + 1}>{new Date(Date.UTC(2020, index, 1)).toLocaleString("en", { month: "long", timeZone: "UTC" })}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
          Year
          <input className={inputClass} type="number" min="2000" max="2100" value={year} onChange={(event) => { setEditingId(""); setYear(Number(event.target.value)); }} />
        </label>
        {canEdit && !applyToAll && (
          <label className="grid min-w-64 gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
            Employee
            <select className={inputClass} value={employeeId} onChange={(event) => { setEmployeeId(event.target.value); setEditingId(""); }}>
              <option value="">Select an employee</option>
              {employees.map((employee) => <option key={employee._id} value={employee._id}>{employee.name || employee.username || employee.email}{employee.employeeCode ? ` - ${employee.employeeCode}` : ""}</option>)}
            </select>
          </label>
        )}
        {canEdit && (
          <label className="flex items-center gap-2 pb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={applyToAll}
              onChange={(event) => {
                setApplyToAll(event.target.checked);
                setEditingId("");
              }}
              className="h-4 w-4 accent-indigo-600"
            />
            Apply the same target to all users
          </label>
        )}
      </section>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{notice}</div>}
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Net Days are calculated separately for each employee and selected month.
        After month-end, a manager can approve +1 point for 2 or fewer weekday
        absences; more than 2 absences adds 0.
      </p>

      {canEdit && (
        <form onSubmit={submit} className={`${cardClass} grid gap-4 sm:grid-cols-2 xl:grid-cols-4`}>
          <label className="grid gap-1 text-sm font-semibold text-slate-700 dark:text-slate-200">
            Monthly target
            <input className={inputClass} type="number" min="0" step="1" value={form.monthlyTarget} onChange={(event) => setForm({ ...form, monthlyTarget: event.target.value })} required />
          </label>
          <label className="grid gap-1 text-sm font-semibold text-slate-700 dark:text-slate-200">
            Working days excluding paid leave
            <input className={inputClass} type="number" min="0" step="1" value={form.workingDaysExceptPaidLeaves} onChange={(event) => setForm({ ...form, workingDaysExceptPaidLeaves: event.target.value })} required />
          </label>
          <label className="grid gap-1 text-sm font-semibold text-slate-700 dark:text-slate-200">
            Company holidays
            <input className={inputClass} type="number" min="0" step="1" value={form.companyHolidays} onChange={(event) => setForm({ ...form, companyHolidays: event.target.value })} required />
          </label>
          <div className="flex flex-col justify-end gap-2">
            <p className="text-xs text-slate-500">Net days: {Math.max(netDays, 0)} | Daily target: {dailyTarget ? dailyTarget.toFixed(2) : "N/A"}</p>
            {applyToAll && (
              <p className="text-xs text-amber-700 dark:text-amber-300">
                Applies to {employees.length} users for this month and year. Existing values are saved in target history.
              </p>
            )}
            <button disabled={saving || (!applyToAll && !employeeId) || netDays <= 0} className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
              {saving ? "Saving..." : applyToAll ? "Apply to all users" : editingId || selectedTarget ? "Update target" : "Save target"}
            </button>
          </div>
        </form>
      )}

      <section className={`${cardClass} overflow-x-auto p-0`}>
        <h2 className="px-5 pt-5 text-lg font-bold text-slate-900 dark:text-white">Targets for {month}/{year}</h2>
        {loading ? <p className="p-5 text-sm text-slate-500">Loading targets...</p> : (
          <table className="mt-4 min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              <tr>{["Employee", "Code", "Monthly target", "Working days", "Holidays", "Net days", "Daily target", "Last updated", ...(canEdit ? ["Action"] : [])].map((heading) => <th key={heading} className="px-4 py-3">{heading}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {targets.map((target) => (
                <tr key={target._id}>
                  <td className="px-4 py-3 font-medium">{target.employeeName}</td>
                  <td className="px-4 py-3">{target.employeeCode || "N/A"}</td>
                  <td className="px-4 py-3">{target.monthlyTarget}</td>
                  <td className="px-4 py-3">{target.workingDaysExceptPaidLeaves}</td>
                  <td className="px-4 py-3">{target.companyHolidays}</td>
                  <td className="px-4 py-3">{target.netDays}</td>
                  <td className="px-4 py-3">{Number(target.dailyTarget).toFixed(2)}</td>
                  <td className="px-4 py-3">{new Date(target.updatedAt).toLocaleDateString()}</td>
                  {canEdit && <td className="px-4 py-3"><button className="font-semibold text-indigo-600 hover:underline" onClick={() => startEdit(target)}>Edit | history {target.changeHistory?.length || 0}</button></td>}
                </tr>
              ))}
              {!targets.length && <tr><td className="px-4 py-8 text-center text-slate-500" colSpan={canEdit ? 9 : 8}>No monthly target configured for this selection.</td></tr>}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}
