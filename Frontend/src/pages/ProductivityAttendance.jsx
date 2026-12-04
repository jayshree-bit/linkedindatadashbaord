import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { can } from "../features/authSlice";
import {
  exportProductivityAttendance,
  getProductivityOverview,
  uploadProductivityAttendance,
} from "../services/productivityService";

import {
  CalendarDays,
  Info,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  FileSpreadsheet,
  Upload,
  Loader2,
} from "lucide-react";

/* ---------- constants & helpers ---------- */

const currentDateParts = new Intl.DateTimeFormat("en", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "numeric",
}).formatToParts(new Date());
const currentYear = Number(
  currentDateParts.find((part) => part.type === "year")?.value,
);
const currentMonth = Number(
  currentDateParts.find((part) => part.type === "month")?.value,
);

const inputClass =
  "h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white";
const cardClass =
  "rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900";

const formatNumber = (value) =>
  value == null ? "N/A" : Number(value).toLocaleString();
const formatDate = (date) =>
  new Date(`${date}T00:00:00.000Z`).toLocaleDateString("en", {
    weekday: "long",
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

const statusClass = {
  Present: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
  Absent: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  Off: "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
  "Week Off": "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
  Leave: "bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300",
  Holiday: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300",
  "Half Day": "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  "Not Recorded": "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300",
  Upcoming: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
};

const markers = {
  Present: "✓",
  "Half Day": "½",
  Absent: "×",
  Off: "○",
  "Week Off": "W",
  Leave: "L",
  Holiday: "H",
  "Not Recorded": "—",
  Upcoming: "–",
};

const markerColor = (status) =>
  ["Present", "Half Day"].includes(status)
    ? "text-emerald-600"
    : status === "Absent"
      ? "text-red-600"
      : status === "Upcoming"
        ? "text-amber-600"
        : "text-slate-400";

const countStatuses = (employees) =>
  employees.reduce(
    (totals, employee) => {
      employee.dailyRows?.forEach((row) => {
        const status = row.attendanceStatus;
        if (status === "Half Day") {
          totals.Present += 0.5;
          totals.Absent += 0.5;
          totals["Half Day"] += 1;
        } else if (status in totals) {
          totals[status] += 1;
        }
        if (["Week Off", "Leave", "Holiday"].includes(status)) {
          totals.Off += 1;
        }
      });
      return totals;
    },
    {
      Present: 0,
      Absent: 0,
      Off: 0,
      Upcoming: 0,
      "Week Off": 0,
      Leave: 0,
      Holiday: 0,
      "Half Day": 0,
      "Not Recorded": 0,
    },
  );

/* ---------- small shared components ---------- */

function Legend() {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-200 px-4 py-2 text-xs dark:border-slate-700">
      <span className="text-emerald-600">✓ Present</span>
      <span className="text-red-600">× Absent</span>
      <span className="text-amber-600">½ Half day</span>
      <span className="text-slate-500">W Week off · L Leave · H Holiday</span>
      <span className="text-slate-500">— Not recorded</span>
      <span className="text-amber-600">– Upcoming</span>
    </div>
  );
}

function StatChip({ label, value, tone = "slate" }) {
  const tones = {
    slate: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
    green: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
    red: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${tones[tone]}`}
    >
      <span className="font-medium opacity-80">{label}</span>
      {value}
    </span>
  );
}

/* One compact matrix used for both team view and "my attendance" view.
   Single sticky header row + scrolls inside its own box (no page growth). */
function AttendanceMatrix({
  employees,
  year,
  month,
  onSelect,
  title,
  subtitle,
  emptyText,
  maxHeight = "max-h-[60vh]",
}) {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthLabel = new Date(Date.UTC(year, month - 1, 1)).toLocaleString("en", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  return (
    <section className={`${cardClass} overflow-hidden`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-700">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
          {title} · {monthLabel}
        </h2>
        {subtitle && (
          <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
        )}
      </div>

      <div className={`${maxHeight} overflow-auto`}>
        <table className="min-w-max border-separate border-spacing-0 text-center text-xs">
          <thead className="text-slate-600 dark:text-slate-300">
            <tr>
              <th className="sticky left-0 top-0 z-30 min-w-48 border-b border-r border-slate-200 bg-slate-50 px-3 py-2 text-left dark:border-slate-700 dark:bg-slate-800">
                Employee
              </th>
              {Array.from({ length: daysInMonth }, (_, index) => {
                const date = new Date(Date.UTC(year, month - 1, index + 1));
                const weekend = [0, 6].includes(date.getUTCDay());
                return (
                  <th
                    key={index + 1}
                    className={`sticky top-0 z-20 min-w-8 border-b border-slate-200 px-1 py-1.5 dark:border-slate-700 ${
                      weekend
                        ? "bg-slate-100 dark:bg-slate-700"
                        : "bg-slate-50 dark:bg-slate-800"
                    }`}
                  >
                    <span className="block font-semibold">{index + 1}</span>
                    <span className="text-[9px] font-normal">
                      {date.toLocaleDateString("en", {
                        weekday: "narrow",
                        timeZone: "UTC",
                      })}
                    </span>
                  </th>
                );
              })}
              <th className="sticky top-0 z-20 min-w-20 whitespace-nowrap border-b border-slate-200 bg-slate-50 px-2 py-2 dark:border-slate-700 dark:bg-slate-800">
                Present / Net
              </th>
              <th className="sticky top-0 z-20 min-w-12 border-b border-slate-200 bg-slate-50 px-2 py-2 dark:border-slate-700 dark:bg-slate-800">
                Point
              </th>
            </tr>
          </thead>
          <tbody>
            {employees.map((employee) => {
              const presentDays = countStatuses([employee]).Present;
              return (
                <tr key={employee.employeeId}>
                  <th className="sticky left-0 z-10 border-b border-r border-slate-100 bg-white px-3 py-1.5 text-left dark:border-slate-800 dark:bg-slate-900">
                    {onSelect ? (
                      <button
                        type="button"
                        className="text-left hover:text-indigo-600"
                        onClick={() => onSelect(employee.employeeId)}
                      >
                        <span className="block text-[13px] font-semibold leading-4 text-slate-900 dark:text-white">
                          {employee.employeeName}
                        </span>
                        <span className="block text-[10px] font-normal text-slate-500">
                          {employee.department || "No department"} ·{" "}
                          {employee.designation || "No designation"}
                        </span>
                      </button>
                    ) : (
                      <>
                        <span className="block text-[13px] font-semibold leading-4 text-slate-900 dark:text-white">
                          {employee.employeeName}
                        </span>
                        <span className="block text-[10px] font-normal text-slate-500">
                          {employee.department || "No department"} ·{" "}
                          {employee.designation || "No designation"}
                        </span>
                      </>
                    )}
                  </th>
                  {employee.dailyRows.map((row) => {
                    const weekday = new Date(`${row.date}T00:00:00.000Z`).getUTCDay();
                    return (
                      <td
                        key={row.date}
                        title={`${formatDate(row.date)}: ${row.attendanceStatus}`}
                        aria-label={`${employee.employeeName}, ${formatDate(row.date)}: ${row.attendanceStatus}`}
                        className={`border-b border-slate-100 px-1 py-1.5 font-bold dark:border-slate-800 ${
                          weekday === 0 || weekday === 6
                            ? "bg-slate-50 dark:bg-slate-800/60"
                            : ""
                        } ${markerColor(row.attendanceStatus)}`}
                      >
                        {markers[row.attendanceStatus]}
                      </td>
                    );
                  })}
                  <td className="whitespace-nowrap border-b border-slate-100 px-2 py-1.5 font-semibold text-slate-700 dark:border-slate-800 dark:text-slate-200">
                    {presentDays} / {formatNumber(employee.netDays)}
                  </td>
                  <td className="border-b border-slate-100 px-2 py-1.5 font-semibold text-slate-700 dark:border-slate-800 dark:text-slate-200">
                    {employee.attendanceBonus}
                  </td>
                </tr>
              );
            })}
            {!employees.length && (
              <tr>
                <td
                  colSpan={daysInMonth + 3}
                  className="px-4 py-8 text-center text-slate-500"
                >
                  {emptyText}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Legend />
    </section>
  );
}

/* ---------- page ---------- */

export default function ProductivityAttendance() {
  const { user } = useSelector((state) => state.auth);
  const [searchParams] = useSearchParams();
  const canViewTeam =
    ["Admin", "Manager"].includes(user?.role?.name) &&
    can(user, "productivity", "team");

  const [month, setMonth] = useState(
    Number(searchParams.get("month")) || currentMonth,
  );
  const [year, setYear] = useState(
    Number(searchParams.get("year")) || currentYear,
  );
  const [employeeId, setEmployeeId] = useState(
    searchParams.get("employeeId") || "",
  );
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [designationFilter, setDesignationFilter] = useState("");
  const [attendanceFilter, setAttendanceFilter] = useState("");
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [attendanceFile, setAttendanceFile] = useState(null);
  const [uploadingAttendance, setUploadingAttendance] = useState(false);
  const [attendanceUploadNotice, setAttendanceUploadNotice] = useState("");
  const [attendanceRefreshKey, setAttendanceRefreshKey] = useState(0);
  const [error, setError] = useState("");

  // new UI state (keeps the page short)
  const [showInfo, setShowInfo] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [detailView, setDetailView] = useState("calendar");

  const selectedMonthIsComplete =
    year * 12 + month < currentYear * 12 + currentMonth;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    getProductivityOverview({ month, year })
      .then((result) => {
        if (active) setReport(result);
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.response?.data?.message || requestError.message);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attendanceRefreshKey, month, year]);

  const employees = report?.employeeReports || [];
  const selectedEmployee =
    employees.find((employee) => employee.employeeId === employeeId) ||
    (!canViewTeam ? employees[0] : null);
  const showTeamCalendar = canViewTeam && !selectedEmployee;

  const departments = useMemo(
    () => [...new Set(employees.map((e) => e.department).filter(Boolean))].sort(),
    [employees],
  );
  const designations = useMemo(
    () => [...new Set(employees.map((e) => e.designation).filter(Boolean))].sort(),
    [employees],
  );
  const teamEmployees = useMemo(() => {
    const search = employeeSearch.trim().toLowerCase();
    return employees.filter((employee) => {
      const matchesSearch =
        !search ||
        [employee.employeeName, employee.employeeCode].some((value) =>
          String(value || "").toLowerCase().includes(search),
        );
      const matchesDepartment =
        !departmentFilter || employee.department === departmentFilter;
      const matchesDesignation =
        !designationFilter || employee.designation === designationFilter;
      const matchesAttendance =
        !attendanceFilter ||
        employee.dailyRows.some((row) => row.attendanceStatus === attendanceFilter);
      return (
        matchesSearch && matchesDepartment && matchesDesignation && matchesAttendance
      );
    });
  }, [attendanceFilter, departmentFilter, designationFilter, employeeSearch, employees]);

  const visibleEmployees = showTeamCalendar
    ? teamEmployees
    : selectedEmployee
      ? [selectedEmployee]
      : employees;
  const statusTotals = useMemo(() => countStatuses(visibleEmployees), [visibleEmployees]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    const mondayFirstOffset = (firstDay + 6) % 7;
    return [
      ...Array(mondayFirstOffset).fill(null),
      ...(selectedEmployee?.dailyRows || []),
    ];
  }, [month, selectedEmployee, year]);

  const download = async () => {
    setExporting(true);
    setError("");
    try {
      const blob = await exportProductivityAttendance({
        month,
        year,
        ...(employeeId ? { employeeId } : {}),
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `Attendance_${year}_${String(month).padStart(2, "0")}.xlsx`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message);
    } finally {
      setExporting(false);
    }
  };

  const uploadAttendance = async () => {
    if (
      !canViewTeam ||
      !attendanceFile ||
      !selectedMonthIsComplete ||
      uploadingAttendance
    ) {
      return;
    }
    const monthName = new Date(Date.UTC(year, month - 1, 1)).toLocaleString("en", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
    if (
      !window.confirm(
        `Replace imported attendance for ${monthName} for employees in your assigned scope?`,
      )
    ) {
      return;
    }

    setUploadingAttendance(true);
    setError("");
    setAttendanceUploadNotice("");
    try {
      const result = await uploadProductivityAttendance(attendanceFile, {
        month,
        year,
      });
      setAttendanceUploadNotice(
        `Attendance uploaded for ${result.employeeCount} employee(s). Existing approvals and finalized score attendance totals were refreshed.` +
          (result.ignoredEmployeeCount
            ? ` ${result.ignoredEmployeeCount} row(s) outside your assigned scope were ignored.`
            : ""),
      );
      setAttendanceFile(null);
      setAttendanceRefreshKey((current) => current + 1);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message);
    } finally {
      setUploadingAttendance(false);
    }
  };

  const monthLabelLong = new Date(Date.UTC(year, month - 1, 1)).toLocaleString("en", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  return (
    <main className="space-y-3 p-3 sm:p-5">
      {/* ================= HEADER (one row) ================= */}
      <header className={`${cardClass} p-3 sm:p-4`}>
        <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              Attendance
            </h1>
            <button
              type="button"
              onClick={() => setShowInfo((value) => !value)}
              className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
              aria-expanded={showInfo}
            >
              <Info size={13} />
              How attendance is calculated
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Attendance month"
              className={`${inputClass} min-w-[130px]`}
              value={month}
              onChange={(event) => {
                setMonth(Number(event.target.value));
                setAttendanceFile(null);
                setAttendanceUploadNotice("");
              }}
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

            <input
              aria-label="Attendance year"
              className={`${inputClass} w-24`}
              type="number"
              min="2000"
              max="2100"
              value={year}
              onChange={(event) => {
                setYear(Number(event.target.value));
                setAttendanceFile(null);
                setAttendanceUploadNotice("");
              }}
            />

            {canViewTeam && selectedEmployee && (
              <button
                type="button"
                className="h-9 rounded-lg border border-indigo-200 px-3 text-sm font-semibold text-indigo-600 transition hover:bg-indigo-50 dark:border-indigo-500/30 dark:hover:bg-indigo-500/10"
                onClick={() => setEmployeeId("")}
              >
                Team Calendar
              </button>
            )}

            <button
              type="button"
              className="flex h-9 items-center justify-center rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              onClick={download}
              disabled={exporting || loading}
            >
              {exporting ? "Exporting..." : "Export"}
            </button>

            <Link
              className="flex h-9 items-center justify-center rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              to="/productivity/dashboard"
            >
              Dashboard
            </Link>
          </div>
        </div>

        {showInfo && (
          <p className="mt-3 rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            Imported month-end attendance takes precedence over upload activity.
            Without an import, weekdays with CDQA, CD, or ABM uploads are
            Present and weekdays without uploads are Absent. Half days count as
            0.5 present and 0.5 absent. After month-end, an eligible manager
            approval adds +1 productivity point when absences are 2 or fewer.
          </p>
        )}
      </header>

      {/* ================= UPLOAD (collapsed by default) ================= */}
      {canViewTeam && (
        <section className={`${cardClass} overflow-hidden`}>
          <button
            type="button"
            onClick={() => setUploadOpen((value) => !value)}
            aria-expanded={uploadOpen}
            className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left"
          >
            <span className="flex items-center gap-2.5">
              <span className="rounded-lg bg-indigo-50 p-1.5 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400">
                <CalendarDays size={17} />
              </span>
              <span>
                <span className="block text-sm font-semibold text-slate-900 dark:text-white">
                  Month-end attendance upload
                </span>
                <span className="block text-xs text-slate-500 dark:text-slate-400">
                  {attendanceFile
                    ? `Selected: ${attendanceFile.name}`
                    : selectedMonthIsComplete
                      ? `Import CSV for ${monthLabelLong}`
                      : "Available after the selected month ends"}
                </span>
              </span>
            </span>
            <ChevronDown
              size={18}
              className={`shrink-0 text-slate-500 transition-transform ${
                uploadOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          {attendanceUploadNotice && (
            <div
              role="status"
              className="mx-4 mb-3 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/20 dark:text-emerald-300"
            >
              <CheckCircle2 size={15} className="shrink-0" />
              {attendanceUploadNotice}
            </div>
          )}

          {uploadOpen && (
            <div className="space-y-3 border-t border-slate-100 p-4 dark:border-slate-700">
              <p className="text-xs leading-5 text-slate-600 dark:text-slate-400">
                Upload a CSV with an <strong>Emp Code</strong> column and one
                column per day. Blank cells are treated as Not Recorded.
              </p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  ["P", "Present", "bg-emerald-100 text-emerald-700"],
                  ["A", "Absent", "bg-red-100 text-red-700"],
                  ["W", "Week off", "bg-slate-200 text-slate-700"],
                  ["L", "Leave (VL/BL)", "bg-orange-100 text-orange-700"],
                  ["H", "Holiday", "bg-blue-100 text-blue-700"],
                  ["HD", "Half day", "bg-amber-100 text-amber-700"],
                ].map(([code, label, style]) => (
                  <span
                    key={code}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium ${style}`}
                  >
                    <strong>{code}</strong>
                    {label}
                  </span>
                ))}
              </div>

              {!selectedMonthIsComplete && (
                <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:border-amber-900 dark:bg-amber-950/20 dark:text-amber-300">
                  <AlertCircle size={15} className="shrink-0" />
                  Attendance can be uploaded after the selected month ends.
                </div>
              )}

              <div className="flex flex-col gap-3 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-800/40 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="rounded-lg bg-white p-2 text-indigo-600 shadow-sm dark:bg-slate-800">
                    <FileSpreadsheet size={20} />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-800 dark:text-white">
                      {attendanceFile
                        ? attendanceFile.name
                        : "Choose your attendance CSV file"}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {attendanceFile ? "Ready to upload" : "CSV format only"}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <label
                    className={`inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 ${
                      !selectedMonthIsComplete || uploadingAttendance
                        ? "cursor-not-allowed opacity-50"
                        : ""
                    }`}
                  >
                    <Upload size={15} />
                    Choose File
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      className="hidden"
                      disabled={!selectedMonthIsComplete || uploadingAttendance}
                      onChange={(event) => {
                        setAttendanceFile(event.target.files?.[0] || null);
                        setAttendanceUploadNotice("");
                        event.target.value = "";
                      }}
                    />
                  </label>

                  <button
                    type="button"
                    className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                    onClick={uploadAttendance}
                    disabled={
                      !attendanceFile || uploadingAttendance || !selectedMonthIsComplete
                    }
                  >
                    {uploadingAttendance ? (
                      <>
                        <Loader2 size={15} className="animate-spin" />
                        Uploading...
                      </>
                    ) : (
                      <>
                        <Upload size={15} />
                        Upload and Replace
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ================= TOOLBAR: filters + stats in one row ================= */}
      {!loading && (
        <section className={`${cardClass} flex flex-wrap items-center gap-2 p-2.5`}>
          {showTeamCalendar && (
            <>
              <input
                aria-label="Search employees"
                className={`${inputClass} w-44`}
                placeholder="Name or code"
                value={employeeSearch}
                onChange={(event) => setEmployeeSearch(event.target.value)}
              />
              <select
                aria-label="Department"
                className={inputClass}
                value={departmentFilter}
                onChange={(event) => setDepartmentFilter(event.target.value)}
              >
                <option value="">All departments</option>
                {departments.map((department) => (
                  <option key={department} value={department}>
                    {department}
                  </option>
                ))}
              </select>
              <select
                aria-label="Designation"
                className={inputClass}
                value={designationFilter}
                onChange={(event) => setDesignationFilter(event.target.value)}
              >
                <option value="">All designations</option>
                {designations.map((designation) => (
                  <option key={designation} value={designation}>
                    {designation}
                  </option>
                ))}
              </select>
              <select
                aria-label="Attendance status"
                className={inputClass}
                value={attendanceFilter}
                onChange={(event) => setAttendanceFilter(event.target.value)}
              >
                <option value="">All statuses</option>
                {[
                  "Present",
                  "Half Day",
                  "Absent",
                  "Week Off",
                  "Leave",
                  "Holiday",
                  "Off",
                  "Upcoming",
                  "Not Recorded",
                ].map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </>
          )}

          {selectedEmployee && (
            <span className="px-1 text-sm font-semibold text-slate-900 dark:text-white">
              {selectedEmployee.employeeName}
              <span className="ml-2 text-xs font-normal text-slate-500">
                {selectedEmployee.department || "No department"} ·{" "}
                {selectedEmployee.designation || "No designation"}
              </span>
            </span>
          )}

          <div className="ml-auto flex flex-wrap gap-1.5">
            <StatChip
              label="Net days"
              value={
                selectedEmployee ? formatNumber(selectedEmployee.netDays) : "per employee"
              }
            />
            <StatChip label="Present" value={formatNumber(statusTotals.Present)} tone="green" />
            <StatChip label="Absent" value={formatNumber(statusTotals.Absent)} tone="red" />
            <StatChip label="Off" value={formatNumber(statusTotals.Off)} />
            {selectedEmployee && (
              <StatChip
                label="Point"
                value={selectedEmployee.attendanceBonus}
              />
            )}
          </div>
        </section>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {/* ================= CONTENT ================= */}
      {loading ? (
        <p className="text-sm text-slate-500">Loading attendance...</p>
      ) : !canViewTeam ? (
        /* Employee: own attendance row */
        <AttendanceMatrix
          employees={selectedEmployee ? [selectedEmployee] : []}
          year={year}
          month={month}
          title="My attendance"
          subtitle="After month-end, manager approval adds +1 point for 2 or fewer absences"
          emptyText="No attendance data for this month."
          maxHeight="max-h-none"
        />
      ) : showTeamCalendar ? (
        /* Manager/Admin: team matrix */
        <AttendanceMatrix
          employees={visibleEmployees}
          year={year}
          month={month}
          onSelect={setEmployeeId}
          title="Team attendance"
          subtitle={`${visibleEmployees.length} employees · select a name to open their calendar`}
          emptyText="No employees match the selected filters."
        />
      ) : (
        /* Manager/Admin: one employee, tabbed detail */
        <section className={`${cardClass} overflow-hidden`}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 pt-2 dark:border-slate-700">
            <div className="flex gap-1" role="tablist">
              {[
                ["calendar", "Calendar"],
                ["table", "Date-wise"],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={detailView === key}
                  onClick={() => setDetailView(key)}
                  className={`border-b-2 px-3 py-2 text-sm font-semibold transition ${
                    detailView === key
                      ? "border-indigo-600 text-indigo-600"
                      : "border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="pb-2 text-xs text-slate-500 dark:text-slate-400">
              {monthLabelLong} · Absent weekdays:{" "}
              {selectedEmployee.attendanceAbsenceDays}
            </p>
          </div>

          {detailView === "calendar" ? (
            <div className="overflow-x-auto p-3">
              <div className="min-w-[560px]">
                <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-semibold text-slate-500">
                  {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
                    <div key={day} className="py-1">
                      {day}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-1.5">
                  {calendarCells.map((row, index) =>
                    row ? (
                      <article
                        key={row.date}
                        title={`${formatDate(row.date)} — CDQA ${row.cdqa} · CD ${row.cd} · ABM ${row.abm}`}
                        className="min-h-[62px] rounded-lg border border-slate-200 bg-white p-1.5 dark:border-slate-700 dark:bg-slate-950"
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span className="text-sm font-bold text-slate-900 dark:text-white">
                            {Number(row.date.slice(-2))}
                          </span>
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                              statusClass[row.attendanceStatus] || ""
                            }`}
                          >
                            {row.attendanceStatus}
                          </span>
                        </div>
                        <p className="mt-1.5 hidden text-[10px] leading-3 text-slate-500 dark:text-slate-400 lg:block">
                          CDQA {row.cdqa} · CD {row.cd} · ABM {row.abm}
                        </p>
                      </article>
                    ) : (
                      <div key={`empty-${index}`} aria-hidden="true" />
                    ),
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="max-h-[60vh] overflow-auto">
              <table className="min-w-full border-separate border-spacing-0 text-left text-sm">
                <thead className="text-xs uppercase text-slate-500">
                  <tr>
                    {["Shift date", "Day", "Attendance", "CDQA", "CD", "ABM"].map(
                      (heading) => (
                        <th
                          key={heading}
                          className="sticky top-0 z-10 whitespace-nowrap border-b border-slate-200 bg-slate-50 px-4 py-2 dark:border-slate-700 dark:bg-slate-800"
                        >
                          {heading}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {selectedEmployee.dailyRows.map((row) => (
                    <tr key={row.date} className="text-slate-700 dark:text-slate-200">
                      <td className="whitespace-nowrap border-b border-slate-100 px-4 py-1.5 dark:border-slate-800">
                        {formatDate(row.date)}
                      </td>
                      <td className="border-b border-slate-100 px-4 py-1.5 dark:border-slate-800">
                        {new Date(`${row.date}T00:00:00.000Z`).toLocaleDateString("en", {
                          weekday: "long",
                          timeZone: "UTC",
                        })}
                      </td>
                      <td className="border-b border-slate-100 px-4 py-1.5 dark:border-slate-800">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            statusClass[row.attendanceStatus] || ""
                          }`}
                        >
                          {row.attendanceStatus}
                        </span>
                      </td>
                      <td className="border-b border-slate-100 px-4 py-1.5 dark:border-slate-800">
                        {row.cdqa}
                      </td>
                      <td className="border-b border-slate-100 px-4 py-1.5 dark:border-slate-800">
                        {row.cd}
                      </td>
                      <td className="border-b border-slate-100 px-4 py-1.5 dark:border-slate-800">
                        {row.abm}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </main>
  );
}