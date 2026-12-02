import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useSelector } from "react-redux";
import { can } from "../features/authSlice";
import {
  approveProductivityMonth,
  getProductivityEmployees,
  getProductivityOverview,
} from "../services/productivityService";

const currentMonthParts = new Intl.DateTimeFormat("en", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "numeric",
}).formatToParts(new Date());
const currentMonthNumber = Number(
  currentMonthParts.find((part) => part.type === "month")?.value,
);
const currentYearNumber = Number(
  currentMonthParts.find((part) => part.type === "year")?.value,
);
const previousMonth = currentMonthNumber === 1 ? 12 : currentMonthNumber - 1;
const previousYear =
  currentMonthNumber === 1 ? currentYearNumber - 1 : currentYearNumber;
const inputClass =
  "rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white";
const formatNumber = (value) =>
  value == null ? "N/A" : Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 });
const formatDate = (date) =>
  new Date(`${date}T00:00:00.000Z`).toLocaleDateString("en", {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
const formatEditTime = (date) =>
  new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(date));
const formatFieldName = (field) =>
  field
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
    .replace(/\bLinkedin\b/g, "LinkedIn")
    .replace(/\bUrl\b/g, "URL");
const getRecordIdentity = (edit) =>
  edit.dataType === "ABM"
    ? [edit.companyName, edit.domain].filter(Boolean).join(" · ") || edit.recordId
    : edit.emailAddress || edit.linkedinProfileLink || edit.recordId;

export default function ProductivityApprovals() {
  const { user } = useSelector((state) => state.auth);
  const canReview = can(user, "productivity", "team");
  const [month, setMonth] = useState(previousMonth);
  const [year, setYear] = useState(previousYear);
  const [employeeId, setEmployeeId] = useState("");
  const [employees, setEmployees] = useState([]);
  const [report, setReport] = useState(null);
  const [loadingEmployees, setLoadingEmployees] = useState(true);
  const [loadingReport, setLoadingReport] = useState(false);
  const [approving, setApproving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!canReview) {
      setLoadingEmployees(false);
      return undefined;
    }
    let active = true;
    getProductivityEmployees()
      .then((result) => {
        if (!active) return;
        setEmployees(result);
        setEmployeeId((current) =>
          result.some((employee) => String(employee._id) === current)
            ? current
            : String(result[0]?._id || ""),
        );
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.response?.data?.message || requestError.message);
        }
      })
      .finally(() => {
        if (active) setLoadingEmployees(false);
      });
    return () => {
      active = false;
    };
  }, [canReview]);

  useEffect(() => {
    if (!canReview || !employeeId) {
      setReport(null);
      return undefined;
    }
    let active = true;
    setLoadingReport(true);
    setError("");
    getProductivityOverview({ month, year, employeeId, includeEdits: true })
      .then((result) => {
        if (active) setReport(result);
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.response?.data?.message || requestError.message);
        }
      })
      .finally(() => {
        if (active) setLoadingReport(false);
      });
    return () => {
      active = false;
    };
  }, [canReview, employeeId, month, year]);

  const employeeReport = report?.selectedEmployee || report?.employeeReports?.[0];
  const monthIsComplete =
    year < currentYearNumber ||
    (year === currentYearNumber && month < currentMonthNumber);
  const monthLabel = useMemo(
    () =>
      new Date(Date.UTC(year, month - 1, 1)).toLocaleString("en", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }),
    [month, year],
  );

  const approve = async () => {
    if (!employeeReport || !monthIsComplete || approving) return;
    setApproving(true);
    setError("");
    setNotice("");
    try {
      await approveProductivityMonth({ employeeId, month, year });
      setNotice(
        employeeReport.attendancePointEligible
          ? "Month approved. One attendance point was added to monthly productivity."
          : "Month approved. No attendance point was added because absences exceeded two weekdays.",
      );
      const refreshed = await getProductivityOverview({
        month,
        year,
        employeeId,
        includeEdits: true,
      });
      setReport(refreshed);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message);
    } finally {
      setApproving(false);
    }
  };

  if (!canReview) {
    return (
      <main className="p-6">
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          Month-end review requires team productivity access.
        </div>
      </main>
    );
  }

  return (
    <main className="space-y-6 p-4 sm:p-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">
            Productivity
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
            Month-end productivity approval
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Review daily uploads and conversion totals. Managers see employees
            assigned to them; admins can review all employees. Approval adds one
            point only when weekday absences are two or fewer.
          </p>
        </div>
        <Link
          className="text-sm font-semibold text-indigo-600 hover:underline"
          to="/productivity/dashboard"
        >
          Productivity dashboard
        </Link>
      </header>

      <section className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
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
        <label className="grid min-w-64 gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
          Employee
          <select
            className={inputClass}
            value={employeeId}
            onChange={(event) => {
              setEmployeeId(event.target.value);
              setNotice("");
            }}
            disabled={loadingEmployees || !employees.length}
          >
            <option value="">Select employee</option>
            {employees.map((employee) => (
              <option key={employee._id} value={employee._id}>
                {employee.name || employee.username || employee.email}
                {employee.employeeCode ? ` - ${employee.employeeCode}` : ""}
              </option>
            ))}
          </select>
        </label>
      </section>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      {loadingEmployees || loadingReport ? (
        <p className="text-sm text-slate-500">Loading monthly productivity...</p>
      ) : !employees.length ? (
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900">
          No employees are assigned to your manager account.
        </p>
      ) : employeeReport ? (
        <>
          <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {employeeReport.employeeName} — {monthLabel}
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {employeeReport.employeeCode || "No employee code"} ·{" "}
                {employeeReport.department || "No department"} ·{" "}
                {employeeReport.designation || "No designation"}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Review status: {employeeReport.approvalStatus}
              </p>
            </div>
            {monthIsComplete && employeeReport.approvalStatus !== "Approved" ? (
              <button
                type="button"
                onClick={approve}
                disabled={approving}
                className="rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {approving
                  ? "Approving..."
                  : employeeReport.attendancePointEligible
                    ? "Approve month (+1 point)"
                    : "Approve month (0 points)"}
              </button>
            ) : (
              <p className="text-sm font-semibold text-slate-500">
                {employeeReport.approvalStatus === "Approved"
                  ? `Approved · ${employeeReport.attendanceBonus} point(s)`
                  : "Approval is available after the month ends."}
              </p>
            )}
          </section>

          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Net Days", formatNumber(employeeReport.netDays)],
              ["CDQA uploads / converted", `${employeeReport.cdqa} / ${formatNumber(employeeReport.cdqaConverted)}`],
              ["CD uploads / converted", `${employeeReport.cd} / ${formatNumber(employeeReport.cdConverted)}`],
              ["ABM uploads / converted", `${employeeReport.abm} / ${formatNumber(employeeReport.abmConverted)}`],
              ["Converted productivity", formatNumber(employeeReport.convertedProductivity)],
              ["Weekday absences", employeeReport.attendanceAbsenceDays],
              ["Attendance point", employeeReport.attendanceBonus],
              ["Total productivity", formatNumber(employeeReport.actual)],
            ].map(([label, value]) => (
              <article
                key={label}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900"
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {label}
                </p>
                <p className="mt-2 text-lg font-bold text-slate-900 dark:text-white">
                  {value}
                </p>
              </article>
            ))}
          </section>

          {!monthIsComplete && (
            <p className="text-sm text-amber-700 dark:text-amber-300">
              This month is still in progress. Approval and attendance points become available after month-end.
            </p>
          )}

          <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-700">
              <h2 className="font-semibold text-slate-900 dark:text-white">
                Daily upload and conversion details
              </h2>
            </div>
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800">
                <tr>
                  {[
                    "Shift date",
                    "Attendance",
                    "CDQA uploads",
                    "CDQA converted",
                    "CD uploads",
                    "CD converted",
                    "ABM uploads",
                    "ABM converted",
                    "Converted total",
                  ].map((heading) => (
                    <th key={heading} className="whitespace-nowrap px-4 py-3">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {employeeReport.dailyRows.map((row) => (
                  <tr key={row.date} className="text-slate-700 dark:text-slate-200">
                    <td className="whitespace-nowrap px-4 py-3">{formatDate(row.date)}</td>
                    <td className="px-4 py-3">{row.attendanceStatus}</td>
                    <td className="px-4 py-3">{row.cdqa}</td>
                    <td className="px-4 py-3">{formatNumber(row.cdqaConverted)}</td>
                    <td className="px-4 py-3">{row.cd}</td>
                    <td className="px-4 py-3">{formatNumber(row.cdConverted)}</td>
                    <td className="px-4 py-3">{row.abm}</td>
                    <td className="px-4 py-3">{formatNumber(row.abmConverted)}</td>
                    <td className="px-4 py-3 font-semibold">{formatNumber(row.actual)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-700">
              <h2 className="font-semibold text-slate-900 dark:text-white">
                Record updates this month
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Shows the record key, changed fields, editor, and update time.
              </p>
            </div>
            {report?.recordEdits?.length ? (
              <table className="min-w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800">
                  <tr>
                    {["Type", "Record", "Changed fields", "Updated by", "Updated at"].map(
                      (heading) => (
                        <th key={heading} className="whitespace-nowrap px-4 py-3">
                          {heading}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {report.recordEdits.map((edit, index) => (
                    <tr
                      key={`${edit.recordId}-${edit.editedAt}-${index}`}
                      className="text-slate-700 dark:text-slate-200"
                    >
                      <td className="px-4 py-3">{edit.dataType}</td>
                      <td className="max-w-64 break-all px-4 py-3">
                        {getRecordIdentity(edit)}
                      </td>
                      <td className="px-4 py-3">
                        {edit.changedFields.map(formatFieldName).join(", ")}
                      </td>
                      <td className="px-4 py-3">{edit.editedByName}</td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {formatEditTime(edit.editedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="px-4 py-6 text-sm text-slate-500 dark:text-slate-400">
                No records were updated during this month.
              </p>
            )}
          </section>
        </>
      ) : null}
    </main>
  );
}
