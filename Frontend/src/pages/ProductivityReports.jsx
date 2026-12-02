import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useSelector } from "react-redux";
import { can } from "../features/authSlice";
import {
  exportProductivityReport,
  getProductivityEmployees,
  getMonthlyProductivityReports,
  getYearlyProductivityReports,
} from "../services/productivityService";

const currentYear = Number(
  new Intl.DateTimeFormat("en", { timeZone: "Asia/Kolkata", year: "numeric" }).format(new Date()),
);
const formatNumber = (value) =>
  value == null ? "N/A" : Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 });

export default function ProductivityReports({ mode = "monthly" }) {
  const { user } = useSelector((state) => state.auth);
  const teamAccess =
    ["Admin", "Manager"].includes(user?.role?.name) &&
    can(user, "productivity", "team");
  const [year, setYear] = useState(currentYear);
  const [monthly, setMonthly] = useState(null);
  const [yearly, setYearly] = useState(null);
  const [employees, setEmployees] = useState([]);
  const [employeeId, setEmployeeId] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!teamAccess) return undefined;
    let active = true;
    getProductivityEmployees()
      .then((result) => {
        if (active) setEmployees(result);
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || requestError.message);
      });
    return () => {
      active = false;
    };
  }, [teamAccess]);

  useEffect(() => {
    setLoading(true);
    setError("");
    const request = mode === "yearly"
      ? getYearlyProductivityReports({ year, ...(employeeId ? { employeeId } : {}) })
      : getMonthlyProductivityReports({ year, ...(employeeId ? { employeeId } : {}) });
    request
      .then((result) => mode === "yearly" ? setYearly(result) : setMonthly(result))
      .catch((requestError) => setError(requestError.response?.data?.message || requestError.message))
      .finally(() => setLoading(false));
  }, [mode, year, employeeId]);

  const download = async (month) => {
    setExporting(true);
    setError("");
    try {
      const blob = await exportProductivityReport({
        year,
        month,
        ...(employeeId ? { employeeId } : {}),
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `Productivity_${year}_${String(month).padStart(2, "0")}.xlsx`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <main className="space-y-6 p-4 sm:p-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">Productivity</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{mode === "yearly" ? "Employee productivity reports" : "Monthly productivity reports"}</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Productivity totals include CDQA, CD, and ABM conversions plus any manager-approved attendance point.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <input aria-label="Report year" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" type="number" min="2000" max="2100" value={year} onChange={(event) => setYear(Number(event.target.value))} />
          {teamAccess && (
            <select aria-label="Employee report filter" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" value={employeeId} onChange={(event) => setEmployeeId(event.target.value)}>
              <option value="">Entire team</option>
              {employees.map((employee) => <option key={employee._id} value={employee._id}>{employee.name || employee.username || employee.email}{employee.employeeCode ? ` - ${employee.employeeCode}` : ""}</option>)}
            </select>
          )}
          <Link className="text-sm font-semibold text-indigo-600 hover:underline" to="/productivity/dashboard">Dashboard</Link>
        </div>
      </header>
      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      <p className="text-xs text-amber-700 dark:text-amber-300">
        Attendance uses weekday upload activity (Monday–Friday); weekends are Off. Daily productivity target status is calculated separately.
      </p>
      {loading ? <p className="text-sm text-slate-500">Loading reports...</p> : mode === "yearly" ? (
        <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              <tr>{["Employee", "Code", "Year target", "Attendance points", "Year actual", "Achievement"].map((heading) => <th key={heading} className="px-4 py-3">{heading}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(teamAccess ? yearly?.employeeRows : yearly?.employeeRows?.slice(0, 1))?.map((row) => (
                <tr key={row.employeeId}>
                  <td className="px-4 py-3 font-medium">{row.employeeName}</td><td className="px-4 py-3">{row.employeeCode || "N/A"}</td>
                  <td className="px-4 py-3">{row.monthlyTarget || "N/A"}</td><td className="px-4 py-3">{row.attendanceBonus}</td><td className="px-4 py-3">{row.actual}</td>
                  <td className="px-4 py-3">{row.achievementPercentage == null ? "N/A" : `${row.achievementPercentage}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="border-t border-slate-100 p-4 dark:border-slate-800">
            <h2 className="mb-3 text-sm font-bold text-slate-800 dark:text-slate-200">Monthly team totals</h2>
            <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {yearly?.months?.map((row) => <div key={row.month} className="rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800"><b>Month {row.month}</b><div>Actual {row.actual} | Attendance point {row.attendanceBonus} | Target {row.monthlyTarget || "N/A"}</div></div>)}
            </div>
          </div>
        </section>
      ) : (
        <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              <tr>{["Month", "CDQA uploads", "CDQA converted", "CD uploads", "CD converted", "ABM uploads", "ABM converted", "Target", "Attendance point", "Productivity total", "Achievement", "Export"].map((heading) => <th key={heading} className="px-4 py-3">{heading}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {monthly?.months?.map((row) => {
                const reportRow = employeeId ? row.employeeRows[0] : row.teamSummary;
                return (
                  <tr key={row.month}>
                    <td className="px-4 py-3 font-medium">{new Date(Date.UTC(year, row.month - 1, 1)).toLocaleString("en", { month: "long", timeZone: "UTC" })}</td>
                    <td className="px-4 py-3">{reportRow?.cdqa ?? 0}</td>
                    <td className="px-4 py-3">{formatNumber(reportRow?.cdqaConverted ?? 0)}</td>
                    <td className="px-4 py-3">{reportRow?.cd ?? 0}</td>
                    <td className="px-4 py-3">{formatNumber(reportRow?.cdConverted ?? 0)}</td>
                    <td className="px-4 py-3">{reportRow?.abm ?? 0}</td>
                    <td className="px-4 py-3">{formatNumber(reportRow?.abmConverted ?? 0)}</td>
                    <td className="px-4 py-3">{formatNumber(reportRow?.monthlyTarget || null)}</td>
                    <td className="px-4 py-3">{reportRow?.attendanceBonus ?? 0}</td>
                    <td className="px-4 py-3">{formatNumber(reportRow?.actual ?? 0)}</td>
                    <td className="px-4 py-3">{reportRow?.achievementPercentage == null ? "N/A" : `${formatNumber(reportRow.achievementPercentage)}%`}</td>
                    <td className="px-4 py-3"><button disabled={exporting} onClick={() => download(row.month)} className="font-semibold text-indigo-600 hover:underline disabled:opacity-50">Export .xlsx</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
    </main>
  );
}
