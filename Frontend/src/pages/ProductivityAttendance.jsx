import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { can } from "../features/authSlice";
import {
  exportProductivityAttendance,
  getProductivityOverview,
} from "../services/productivityService";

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
  "rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white";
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
  Upcoming: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
};

const countStatuses = (employees) =>
  employees.reduce(
    (totals, employee) => {
      employee.dailyRows?.forEach((row) => {
        if (row.attendanceStatus in totals) totals[row.attendanceStatus] += 1;
      });
      return totals;
    },
    { Present: 0, Absent: 0, Off: 0, Upcoming: 0 },
  );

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
  const [error, setError] = useState("");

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
  }, [month, year]);

  const employees = report?.employeeReports || [];
  const selectedEmployee =
    employees.find((employee) => employee.employeeId === employeeId) ||
    (!canViewTeam ? employees[0] : null);
  const showTeamCalendar = canViewTeam && !selectedEmployee;
  const departments = useMemo(
    () => [...new Set(employees.map((employee) => employee.department).filter(Boolean))].sort(),
    [employees],
  );
  const designations = useMemo(
    () => [...new Set(employees.map((employee) => employee.designation).filter(Boolean))].sort(),
    [employees],
  );
  const teamEmployees = useMemo(() => {
    const search = employeeSearch.trim().toLowerCase();
    return employees.filter((employee) => {
      const matchesSearch = !search ||
        [employee.employeeName, employee.employeeCode]
          .some((value) => String(value || "").toLowerCase().includes(search));
      const matchesDepartment =
        !departmentFilter || employee.department === departmentFilter;
      const matchesDesignation =
        !designationFilter || employee.designation === designationFilter;
      const matchesAttendance =
        !attendanceFilter ||
        employee.dailyRows.some((row) => row.attendanceStatus === attendanceFilter);
      return matchesSearch && matchesDepartment && matchesDesignation && matchesAttendance;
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

  return (
    <main className="space-y-6 p-4 sm:p-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">
            Productivity
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
            Attendance
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Weekdays with CDQA, CD, or ABM uploads are Present; weekdays without
            uploads are Absent. Saturdays and Sundays are Off. After month-end,
            a manager can approve +1 productivity point when absences are 2 or fewer.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
            Month
            <select
              aria-label="Attendance month"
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
              aria-label="Attendance year"
              className={inputClass}
              type="number"
              min="2000"
              max="2100"
              value={year}
              onChange={(event) => setYear(Number(event.target.value))}
            />
          </label>
          {canViewTeam && selectedEmployee && (
            <button
              type="button"
              className="pb-2 text-sm font-semibold text-indigo-600 hover:underline"
              onClick={() => setEmployeeId("")}
            >
              Team calendar
            </button>
          )}
          <button
            type="button"
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            onClick={download}
            disabled={exporting || loading}
          >
            {exporting ? "Exporting..." : "Export attendance"}
          </button>
          <Link
            className="pb-2 text-sm font-semibold text-indigo-600 hover:underline"
            to="/productivity/dashboard"
          >
            Dashboard
          </Link>
        </div>
      </header>

      <p className="text-xs text-slate-500 dark:text-slate-400">
        Net Days is taken from each employee’s monthly target. Weekday status is
        based on upload activity; dates beyond the active shift are marked Upcoming.
      </p>

      {canViewTeam && !selectedEmployee && (
        <section className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900 sm:grid-cols-2 xl:grid-cols-4">
          <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
            Employee
            <input
              aria-label="Search employees"
              className={inputClass}
              placeholder="Name or employee code"
              value={employeeSearch}
              onChange={(event) => setEmployeeSearch(event.target.value)}
            />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
            Department
            <select
              className={inputClass}
              value={departmentFilter}
              onChange={(event) => setDepartmentFilter(event.target.value)}
            >
              <option value="">All departments</option>
              {departments.map((department) => (
                <option key={department} value={department}>{department}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
            Designation
            <select
              className={inputClass}
              value={designationFilter}
              onChange={(event) => setDesignationFilter(event.target.value)}
            >
              <option value="">All designations</option>
              {designations.map((designation) => (
                <option key={designation} value={designation}>{designation}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
            Attendance status
            <select
              className={inputClass}
              value={attendanceFilter}
              onChange={(event) => setAttendanceFilter(event.target.value)}
            >
              <option value="">All statuses</option>
              {["Present", "Absent", "Off", "Upcoming"].map((status) => (
                <option key={status} value={status}>{status}</option>
              ))}
            </select>
          </label>
        </section>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}
      {loading ? (
        <p className="text-sm text-slate-500">Loading attendance...</p>
      ) : !canViewTeam && selectedEmployee ? (
        <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-700">
            <h2 className="font-semibold text-slate-900 dark:text-white">
              My attendance calendar
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {selectedEmployee.employeeName} · {selectedEmployee.department || "No department"} ·{" "}
              {selectedEmployee.designation || "No designation"}
            </p>
          </div>
          <table className="min-w-max text-center text-sm">
            <thead className="text-slate-600 dark:text-slate-300">
              <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
                <th
                  rowSpan={2}
                  className="sticky left-0 z-20 min-w-56 border-r border-slate-200 bg-slate-50 px-4 py-3 text-left dark:border-slate-700 dark:bg-slate-800"
                >
                  Employee
                </th>
                <th
                  colSpan={new Date(Date.UTC(year, month, 0)).getUTCDate() + 2}
                  className="px-3 py-3 font-semibold"
                >
                  {new Date(Date.UTC(year, month - 1, 1)).toLocaleString("en", {
                    month: "long",
                    year: "numeric",
                    timeZone: "UTC",
                  })}
                </th>
              </tr>
              <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
                {selectedEmployee.dailyRows.map((row) => {
                  const date = new Date(`${row.date}T00:00:00.000Z`);
                  return (
                    <th
                      key={row.date}
                      className={`min-w-10 px-2 py-2 ${
                        [0, 6].includes(date.getUTCDay())
                          ? "bg-slate-100 dark:bg-slate-700"
                          : ""
                      }`}
                    >
                      <span className="block font-semibold">
                        {Number(row.date.slice(-2))}
                      </span>
                      <span className="text-[10px] font-normal">
                        {date.toLocaleDateString("en", {
                          weekday: "short",
                          timeZone: "UTC",
                        })}
                      </span>
                    </th>
                  );
                })}
                <th className="min-w-24 px-3 py-2">Present / Net days</th>
                <th className="min-w-16 px-3 py-2">Point</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th className="sticky left-0 z-10 border-r border-slate-200 bg-white px-4 py-3 text-left dark:border-slate-700 dark:bg-slate-900">
                  <span className="block font-semibold text-slate-900 dark:text-white">
                    {selectedEmployee.employeeName}
                  </span>
                  <span className="block text-xs font-normal text-slate-500">
                    {selectedEmployee.department || "No department"} ·{" "}
                    {selectedEmployee.designation || "No designation"}
                  </span>
                </th>
                {selectedEmployee.dailyRows.map((row) => {
                  const weekday = new Date(
                    `${row.date}T00:00:00.000Z`,
                  ).getUTCDay();
                  const markers = {
                    Present: "✓",
                    Absent: "×",
                    Off: "○",
                    Upcoming: "–",
                  };
                  return (
                    <td
                      key={row.date}
                      title={`${formatDate(row.date)}: ${row.attendanceStatus}`}
                      aria-label={`${formatDate(row.date)}: ${row.attendanceStatus}`}
                      className={`px-2 py-3 font-bold ${
                        weekday === 0 || weekday === 6
                          ? "bg-slate-50 text-slate-400 dark:bg-slate-800"
                          : ""
                      } ${
                        row.attendanceStatus === "Present"
                          ? "text-emerald-600"
                          : row.attendanceStatus === "Absent"
                            ? "text-red-600"
                            : row.attendanceStatus === "Upcoming"
                              ? "text-amber-600"
                              : "text-slate-400"
                      }`}
                    >
                      {markers[row.attendanceStatus]}
                    </td>
                  );
                })}
                <td className="whitespace-nowrap px-3 py-3 font-semibold text-slate-700 dark:text-slate-200">
                  {selectedEmployee.dailyRows.filter(
                    (row) => row.attendanceStatus === "Present",
                  ).length}{" "}
                  / {formatNumber(selectedEmployee.netDays)}
                </td>
                <td className="px-3 py-3 font-semibold text-slate-700 dark:text-slate-200">
                  {selectedEmployee.attendanceBonus}
                </td>
              </tr>
            </tbody>
          </table>
          <div className="flex flex-wrap gap-4 border-t border-slate-200 px-4 py-3 text-xs dark:border-slate-700">
            <span className="text-emerald-600">✓ Present</span>
            <span className="text-red-600">× Absent</span>
            <span className="text-slate-500">○ Off</span>
            <span className="text-amber-600">– Upcoming</span>
            <span className="text-slate-600 dark:text-slate-300">
              After month-end, manager approval adds +1 point for 2 or fewer absences
            </span>
          </div>
        </section>
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-3">
            {[
              {
                label: "Net Days this month",
                value: selectedEmployee
                  ? formatNumber(selectedEmployee.netDays)
                  : "Per employee",
              },
              { label: "Present", value: formatNumber(statusTotals.Present) },
              { label: "Absent", value: formatNumber(statusTotals.Absent) },
            ].map((card) => (
              <article
                key={card.label}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900"
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {card.label}
                </p>
                <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                  {card.value}
                </p>
              </article>
            ))}
          </section>

          {showTeamCalendar ? (
            <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
              <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-700">
                <h2 className="font-semibold text-slate-900 dark:text-white">
                  Team attendance calendar
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {visibleEmployees.length} employees · Select an employee to open their month calendar.
                </p>
              </div>
              <table className="min-w-max text-center text-sm">
                <thead className="text-slate-600 dark:text-slate-300">
                  <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
                    <th
                      rowSpan={2}
                      className="sticky left-0 z-20 min-w-64 border-r border-slate-200 bg-slate-50 px-4 py-3 text-left dark:border-slate-700 dark:bg-slate-800"
                    >
                      Employee
                    </th>
                    <th
                      colSpan={new Date(Date.UTC(year, month, 0)).getUTCDate() + 2}
                      className="px-3 py-3 font-semibold"
                    >
                      {new Date(Date.UTC(year, month - 1, 1)).toLocaleString("en", {
                        month: "long",
                        year: "numeric",
                        timeZone: "UTC",
                      })}
                    </th>
                  </tr>
                  <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
                    {Array.from(
                      { length: new Date(Date.UTC(year, month, 0)).getUTCDate() },
                      (_, index) => {
                        const date = new Date(Date.UTC(year, month - 1, index + 1));
                        const weekday = date.toLocaleDateString("en", {
                          weekday: "short",
                          timeZone: "UTC",
                        });
                        return (
                          <th
                            key={index + 1}
                            className={`min-w-10 px-2 py-2 ${
                              [0, 6].includes(date.getUTCDay())
                                ? "bg-slate-100 dark:bg-slate-700"
                                : ""
                            }`}
                          >
                            <span className="block font-semibold">{index + 1}</span>
                            <span className="text-[10px] font-normal">{weekday}</span>
                          </th>
                        );
                      },
                    )}
                    <th className="min-w-24 px-3 py-2">Present / Net days</th>
                    <th className="min-w-16 px-3 py-2">Point</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {visibleEmployees.map((employee) => {
                    const presentDays = employee.dailyRows.filter(
                      (row) => row.attendanceStatus === "Present",
                    ).length;
                    return (
                      <tr key={employee.employeeId}>
                        <th className="sticky left-0 z-10 border-r border-slate-200 bg-white px-4 py-3 text-left dark:border-slate-700 dark:bg-slate-900">
                          <button
                            type="button"
                            className="text-left hover:text-indigo-600"
                            onClick={() => setEmployeeId(employee.employeeId)}
                          >
                            <span className="block font-semibold text-slate-900 dark:text-white">
                              {employee.employeeName}
                            </span>
                            <span className="block text-xs font-normal text-slate-500">
                              {employee.department || "No department"} · {employee.designation || "No designation"}
                            </span>
                          </button>
                        </th>
                        {employee.dailyRows.map((row) => {
                          const weekday = new Date(`${row.date}T00:00:00.000Z`).getUTCDay();
                          const marker = {
                            Present: "✓",
                            Absent: "×",
                            Off: "○",
                            Upcoming: "–",
                          }[row.attendanceStatus];
                          return (
                            <td
                              key={row.date}
                              title={`${formatDate(row.date)}: ${row.attendanceStatus}`}
                              aria-label={`${employee.employeeName}, ${formatDate(row.date)}: ${row.attendanceStatus}`}
                              className={`px-2 py-3 font-bold ${
                                weekday === 0 || weekday === 6
                                  ? "bg-slate-50 text-slate-400 dark:bg-slate-800"
                                  : ""
                              } ${
                                row.attendanceStatus === "Present"
                                  ? "text-emerald-600"
                                  : row.attendanceStatus === "Absent"
                                    ? "text-red-600"
                                    : row.attendanceStatus === "Upcoming"
                                      ? "text-amber-600"
                                      : "text-slate-400"
                              }`}
                            >
                              {marker}
                            </td>
                          );
                        })}
                        <td className="whitespace-nowrap px-3 py-3 font-semibold text-slate-700 dark:text-slate-200">
                          {presentDays} / {formatNumber(employee.netDays)}
                        </td>
                        <td className="px-3 py-3 font-semibold text-slate-700 dark:text-slate-200">
                          {employee.attendanceBonus}
                        </td>
                      </tr>
                    );
                  })}
                  {!visibleEmployees.length && (
                    <tr>
                      <td
                        colSpan={new Date(Date.UTC(year, month, 0)).getUTCDate() + 3}
                        className="px-4 py-8 text-center text-slate-500"
                      >
                        No employees match the selected filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <div className="flex flex-wrap gap-4 border-t border-slate-200 px-4 py-3 text-xs dark:border-slate-700">
                <span className="text-emerald-600">✓ Present</span>
                <span className="text-red-600">× Absent</span>
                <span className="text-slate-500">○ Off</span>
                <span className="text-amber-600">– Upcoming</span>
              </div>
            </section>
          ) : (
          <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-700">
              <h2 className="font-semibold text-slate-900 dark:text-white">
                Monthly employee summary
              </h2>
            </div>
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800">
                <tr>
                  {[
                    "Employee",
                    "Department",
                    "Designation",
                    "Net Days",
                    "Present",
                    "Absent",
                    "Off",
                    "Attendance point",
                  ].map((heading) => (
                    <th key={heading} className="whitespace-nowrap px-4 py-3">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visibleEmployees.map((employee) => {
                  const counts = countStatuses([employee]);
                  return (
                    <tr
                      key={employee.employeeId}
                      className="text-slate-700 dark:text-slate-200"
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-medium">
                        {employee.employeeName}
                        {employee.employeeCode ? ` (${employee.employeeCode})` : ""}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {employee.department || "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {employee.designation || "—"}
                      </td>
                      <td className="px-4 py-3">{formatNumber(employee.netDays)}</td>
                      <td className="px-4 py-3">{counts.Present}</td>
                      <td className="px-4 py-3">{counts.Absent}</td>
                      <td className="px-4 py-3">{counts.Off}</td>
                      <td className="px-4 py-3">{employee.attendanceBonus}</td>
                    </tr>
                  );
                })}
                {!visibleEmployees.length && (
                  <tr>
                    <td
                      className="px-4 py-6 text-center text-slate-500"
                      colSpan={8}
                    >
                      No attendance data for this month.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
          )}

          {canViewTeam && selectedEmployee && (
            <>
            <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
              <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-700">
                <h2 className="font-semibold text-slate-900 dark:text-white">
                  {new Date(Date.UTC(year, month - 1, 1)).toLocaleString("en", {
                    month: "long",
                    year: "numeric",
                    timeZone: "UTC",
                  })}{" "}
                  attendance calendar — {selectedEmployee.employeeName}
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Net Days: {formatNumber(selectedEmployee.netDays)} · Absent weekdays:{" "}
                  {selectedEmployee.attendanceAbsenceDays} · Attendance point:{" "}
                  {selectedEmployee.attendanceBonus}
                </p>
              </div>
              <div className="min-w-[700px] p-4">
                <div className="grid grid-cols-7 gap-2 text-center text-xs font-semibold text-slate-500">
                  {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
                    <div key={day} className="py-2">{day}</div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-2">
                  {calendarCells.map((row, index) =>
                    row ? (
                      <article
                        key={row.date}
                        className="min-h-24 rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-950"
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
                        <p className="mt-3 text-[10px] leading-4 text-slate-500 dark:text-slate-400">
                          CDQA {row.cdqa} · CD {row.cd} · ABM {row.abm}
                        </p>
                      </article>
                    ) : (
                      <div key={`empty-${index}`} aria-hidden="true" />
                    ),
                  )}
                </div>
              </div>
            </section>
            <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
              <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-700">
                <h2 className="font-semibold text-slate-900 dark:text-white">
                  Date-wise attendance — {selectedEmployee.employeeName}
                </h2>
              </div>
              <table className="min-w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800">
                  <tr>
                    {["Shift date", "Day", "Attendance", "CDQA", "CD", "ABM"].map(
                      (heading) => (
                        <th key={heading} className="whitespace-nowrap px-4 py-3">
                          {heading}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {selectedEmployee.dailyRows.map((row) => (
                    <tr
                      key={row.date}
                      className="text-slate-700 dark:text-slate-200"
                    >
                      <td className="whitespace-nowrap px-4 py-3">
                        {formatDate(row.date)}
                      </td>
                      <td className="px-4 py-3">
                        {new Date(`${row.date}T00:00:00.000Z`).toLocaleDateString(
                          "en",
                          { weekday: "long", timeZone: "UTC" },
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                            statusClass[row.attendanceStatus] || ""
                          }`}
                        >
                          {row.attendanceStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3">{row.cdqa}</td>
                      <td className="px-4 py-3">{row.cd}</td>
                      <td className="px-4 py-3">{row.abm}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
            </>
          )}
        </>
      )}
    </main>
  );
}
