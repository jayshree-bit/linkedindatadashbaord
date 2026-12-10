import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useSelector } from "react-redux";
import { can } from "../features/authSlice";
import {
  approveProductivityMonth,
  getProductivityEmployees,
  getProductivityOverview,
  getProductivityPointSettings,
} from "../services/productivityService";
import { isResearchKpiDesignation } from "../utils/productivity";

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
  const [pointSettings, setPointSettings] = useState([]);
  const [report, setReport] = useState(null);
  const [loadingEmployees, setLoadingEmployees] = useState(true);
  const [loadingReport, setLoadingReport] = useState(false);
  const [approving, setApproving] = useState(false);
  const [managerPoints, setManagerPoints] = useState("0");
  const [learningPoints, setLearningPoints] = useState("0");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [detailTab, setDetailTab] = useState("daily");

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
    if (!canReview) return undefined;
    let active = true;
    getProductivityPointSettings()
      .then((result) => {
        if (active) setPointSettings(result.settings || []);
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.response?.data?.message || requestError.message);
        }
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
        if (active) {
          setReport(result);
          const selected =
            result.selectedEmployee || result.employeeReports?.[0];
          setManagerPoints(String(selected?.managerPoints ?? 0));
          setLearningPoints(String(selected?.learningPoints ?? 0));
        }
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
  const isResearchKpi = isResearchKpiDesignation(
    employeeReport?.designation,
  );
  const pointSetting = pointSettings.find(
    (item) => item.designation === employeeReport?.designation,
  );
  const managerPointMaximum = pointSetting?.kpiPoints?.manager ?? 5;
  const learningPointMaximum = pointSetting?.kpiPoints?.learning ?? 4;
  const monthlyTarget =
    employeeReport?.monthlyTarget == null
      ? null
      : Number(employeeReport.monthlyTarget);
  const targetAchieved =
    monthlyTarget != null && monthlyTarget > 0
      ? Number(employeeReport.convertedProductivity || 0) >= monthlyTarget
      : null;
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
    const points = Number(managerPoints);
    const learning = Number(learningPoints);
    if (!managerPoints.trim() || !Number.isFinite(points) || points < 0) {
      setError("Manager points must be a non-negative number.");
      return;
    }
    if (
      isResearchKpi &&
      (!learningPoints.trim() ||
        !Number.isFinite(learning) ||
        learning < 0 ||
        points > managerPointMaximum ||
        learning > learningPointMaximum)
    ) {
      setError(
        `Research and Lead Generation points cannot exceed ${managerPointMaximum} manager points or ${learningPointMaximum} learning points.`,
      );
      return;
    }
    if (points > managerPointMaximum) {
      setError(`Manager points cannot exceed ${managerPointMaximum}.`);
      return;
    }
    setApproving(true);
    setError("");
    setNotice("");
    try {
      await approveProductivityMonth({
        employeeId,
        month,
        year,
        managerPoints: points,
        learningPoints: isResearchKpi ? learning : 0,
      });
      const attendanceNotice = employeeReport.attendancePointEligible
        ? "One attendance point was added."
        : isResearchKpi
          ? "No attendance point was added because attendance was below 90%."
          : "No attendance point was added because absences exceeded two weekdays.";
      setNotice(
        `Month approved. ${attendanceNotice} ${formatNumber(points)} manager point(s) saved.`,
      );
      const refreshed = await getProductivityOverview({
        month,
        year,
        employeeId,
        includeEdits: true,
      });
      setReport(refreshed);
      setManagerPoints(
        String(
          (refreshed.selectedEmployee || refreshed.employeeReports?.[0])
            ?.managerPoints ?? points,
        ),
      );
      setLearningPoints(
        String(
          (refreshed.selectedEmployee || refreshed.employeeReports?.[0])
            ?.learningPoints ?? learning,
        ),
      );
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
    <main className="space-y-4 p-3 sm:p-4">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">
            Productivity
          </p>
          <h1 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
            Month-end productivity approval
          </h1>
          <p className="mt-1 max-w-3xl text-xs text-slate-500 dark:text-slate-400">
            Review monthly uploads, conversions, attendance and manager points. Approval adds an attendance point only when weekday absences are two or fewer.
          </p>
        </div>
        <Link
          className="text-sm font-semibold text-indigo-600 hover:underline"
          to="/productivity/dashboard"
        >
          Productivity dashboard
        </Link>
      </header>

      <section className="sticky top-0 z-20 flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-sm backdrop-blur dark:border-slate-700 dark:bg-slate-900/95">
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
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-slate-900">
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
              <div className="flex flex-wrap items-end gap-3">
                <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Manual manager points
                  <input
                    className={inputClass}
                    type="number"
                    min="0"
                    max={managerPointMaximum}
                    step="0.01"
                    value={managerPoints}
                    onChange={(event) => setManagerPoints(event.target.value)}
                    disabled={approving}
                  />
                  <span className="font-normal">
                    {isResearchKpi
                      ? `Research/Lead Generation manager KPI · maximum ${managerPointMaximum} points.`
                      : "Added separately from the attendance point."}
                  </span>
                </label>
                {isResearchKpi && (
                  <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Learning points
                    <input
                      className={inputClass}
                      type="number"
                      min="0"
                      max={learningPointMaximum}
                      step="0.01"
                      value={learningPoints}
                      onChange={(event) =>
                        setLearningPoints(event.target.value)
                      }
                      disabled={approving}
                    />
                    <span className="font-normal">
                      Research/Lead Generation learning KPI · maximum {learningPointMaximum} points.
                    </span>
                  </label>
                )}
                <button
                  type="button"
                  onClick={approve}
                  disabled={approving}
                  className="rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {approving
                    ? "Approving..."
                    : employeeReport.attendancePointEligible
                      ? "Approve month (+1 attendance point)"
                      : "Approve month (0 attendance points)"}
                </button>
              </div>
            ) : (
              <p className="text-sm font-semibold text-slate-500">
                {employeeReport.approvalStatus === "Approved"
                  ? `Approved · ${employeeReport.attendanceBonus} attendance point(s) · ${formatNumber(employeeReport.managerPoints ?? 0)} manager point(s)${isResearchKpi ? ` · ${formatNumber(employeeReport.learningPoints ?? 0)} learning point(s)` : ""}`
                  : "Approval is available after the month ends."}
              </p>
            )}
          </section>

          <section className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
            {[
              ["Net Days", formatNumber(employeeReport.netDays)],
              ["Monthly target", formatNumber(monthlyTarget)],
              [
                "Target status",
                targetAchieved == null ? (
                  "No target"
                ) : (
                  <span
                    className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                      targetAchieved
                        ? "bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-300"
                        : "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
                    }`}
                  >
                    {targetAchieved ? "Achieved" : "Not achieved"}
                  </span>
                ),
              ],
              ["CDQA uploads / converted", `${employeeReport.cdqa} / ${formatNumber(employeeReport.cdqaConverted)}`],
              ["CD uploads / converted", `${employeeReport.cd} / ${formatNumber(employeeReport.cdConverted)}`],
              ["ABM uploads / converted", `${employeeReport.abm} / ${formatNumber(employeeReport.abmConverted)}`],
              ["Converted productivity", formatNumber(employeeReport.convertedProductivity)],
              ["Weekday absences", employeeReport.attendanceAbsenceDays],
              ["Attendance point", employeeReport.attendanceBonus],
              ...(isResearchKpi
                ? [
                    ["Productivity %", employeeReport.achievementPercentage == null ? "N/A" : `${formatNumber(employeeReport.achievementPercentage)}%`],
                    ["Attendance %", employeeReport.attendancePercentage == null ? "N/A" : `${formatNumber(employeeReport.attendancePercentage)}%`],
                    ["Learning points", formatNumber(employeeReport.learningPoints ?? 0)],
                  ]
                : []),
              ["Manager points", formatNumber(employeeReport.managerPoints ?? 0)],
              ["Total productivity", formatNumber(employeeReport.actual)],
            ].map(([label, value]) => (
              <article
                key={label}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-sm dark:border-slate-700 dark:bg-slate-900"
              >
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  {label}
                </p>
                <p className="mt-1 text-base font-bold text-slate-900 dark:text-white">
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

          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Monthly details</h2>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800">
                <button type="button" onClick={() => setDetailTab("daily")} className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${detailTab === "daily" ? "bg-white text-indigo-700 shadow-sm dark:bg-slate-700 dark:text-indigo-300" : "text-slate-500 dark:text-slate-400"}`}>
                  Daily productivity ({employeeReport.dailyRows.length})
                </button>
                <button type="button" onClick={() => setDetailTab("edits")} className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${detailTab === "edits" ? "bg-white text-indigo-700 shadow-sm dark:bg-slate-700 dark:text-indigo-300" : "text-slate-500 dark:text-slate-400"}`}>
                  Record updates ({report?.recordEdits?.length || 0})
                </button>
              </div>
            </div>
            {detailTab === "daily" ? (
         
<section className="max-h-[min(62vh,560px)] overflow-auto rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
  <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-700">
    <h2 className="font-semibold text-slate-900 dark:text-white">
      Daily upload and conversion details
    </h2>
  </div>

  <table className="min-w-full text-left text-sm">
    <thead className="sticky top-0 z-10 bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800">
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
          "Daily target status",
        ].map((heading) => (
          <th key={heading} className="whitespace-nowrap px-4 py-3">
            {heading}
          </th>
        ))}
      </tr>
    </thead>

    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
  {(() => {
    const rows = employeeReport.dailyRows;
    const result = [];
    let i = 0;

    while (i < rows.length) {
      const row = rows[i];

      const isWeekendOff =
        row.attendanceStatus === "Off" &&
        [0, 6].includes(
          new Date(`${row.date}T00:00:00.000Z`).getUTCDay()
        );

      // Combine consecutive Saturday and Sunday Off records.
      if (
        isWeekendOff &&
        i + 1 < rows.length &&
        rows[i + 1].attendanceStatus === "Off" &&
        [0, 6].includes(
          new Date(`${rows[i + 1].date}T00:00:00.000Z`).getUTCDay()
        )
      ) {
        const nextRow = rows[i + 1];

        result.push(
          <tr
            key={`weekend-${row.date}`}
            className="bg-orange-100 font-medium text-orange-800 dark:bg-orange-500/15 dark:text-orange-300"
          >
            <td className="whitespace-nowrap px-4 py-3">
              {formatDate(row.date)} - {formatDate(nextRow.date)}
            </td>
            <td className="px-4 py-3">
              <span className="rounded-full bg-orange-200 px-3 py-1 text-xs font-semibold text-orange-800 dark:bg-orange-500/20 dark:text-orange-300">
                Off
              </span>
            </td>
            <td className="px-4 py-3">0</td>
            <td className="px-4 py-3">0</td>
            <td className="px-4 py-3">0</td>
            <td className="px-4 py-3">0</td>
            <td className="px-4 py-3">0</td>
            <td className="px-4 py-3">0</td>
            <td className="px-4 py-3 font-bold">0</td>
            <td className="px-4 py-3">
              <span className="rounded-full bg-orange-200 px-3 py-1 text-xs font-semibold text-orange-800 dark:bg-orange-500/20 dark:text-orange-300">
                Upcoming
              </span>
            </td>
          </tr>
        );

        i += 2;
        continue;
      }

      // Normal daily row.
      const targetStatus =
        row.status === "Missed" ? "Not achieved" : row.status;

      const targetStatusClass =
        row.status === "Achieved"
          ? "bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-300"
          : row.status === "Missed"
            ? "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
            : row.status === "In progress"
              ? "bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300"
              : "bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-300";

      result.push(
        <tr
          key={row.date}
          className="text-slate-700 dark:text-slate-200"
        >
          <td className="whitespace-nowrap px-4 py-3 font-medium">
            {formatDate(row.date)}
          </td>

          <td className="px-4 py-3">
            {row.attendanceStatus}
          </td>

          <td className="px-4 py-3">{row.cdqa}</td>

          <td className="px-4 py-3">
            {formatNumber(row.cdqaConverted)}
          </td>

          <td className="px-4 py-3">{row.cd}</td>

          <td className="px-4 py-3">
            {formatNumber(row.cdConverted)}
          </td>

          <td className="px-4 py-3">{row.abm}</td>

          <td className="px-4 py-3">
            {formatNumber(row.abmConverted)}
          </td>

          <td className="px-4 py-3 font-semibold">
            {formatNumber(row.actual)}
          </td>

          <td className="px-4 py-3">
            <span
              className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${targetStatusClass}`}
            >
              {targetStatus}
            </span>
          </td>
        </tr>
      );

      i++;
    }

    return result;
  })()}
</tbody>
  </table>
</section>

            ) : (
<section className="max-h-[min(62vh,560px)] overflow-auto rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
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
                <thead className="sticky top-0 z-10 bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800">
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
            )}
          </section>
        </>
      ) : null}
    </main>
  );
}
