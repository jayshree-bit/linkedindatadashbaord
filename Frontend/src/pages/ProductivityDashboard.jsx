import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useSelector } from "react-redux";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { can } from "../features/authSlice";
import { DEPARTMENTS } from "../constants/departments";
import { DESIGNATIONS } from "../constants/designations";
import {
  archiveMonthlyProductivityScores,
  exportProductivityReport,
  getMonthlyProductivityScoreHistory,
  getProductivityEmployees,
  getProductivityOverview,
  getProductivityTargets,
  recalculateMonthlyProductivityScores,
  updateMonthlyManagerPoints,
} from "../services/productivityService";

const getIstShiftState = (timestamp = new Date()) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(timestamp);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const minutes = Number(values.hour) * 60 + Number(values.minute);
  const date = new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day)));
  if (minutes <= 5 * 60) date.setUTCDate(date.getUTCDate() - 1);
  const shiftDate = [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  ].join("-");
  return {
    date: shiftDate,
    active: minutes <= 5 * 60 || minutes >= 18 * 60 + 30,
  };
};

const getIstMonthYear = () => {
  const [year, month] = getIstShiftState().date.split("-").map(Number);
  return { year, month };
};

const formatDateOfJoining = (value) => {
  if (!value) return "Not set";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Not set"
    : date.toLocaleDateString(undefined, {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      });
};

function useCurrentIstShift() {
  const [shift, setShift] = useState(getIstShiftState);

  useEffect(() => {
    const updateShift = () => {
      setShift((current) => {
        const next = getIstShiftState();
        return current.date === next.date && current.active === next.active ? current : next;
      });
    };
    const intervalId = window.setInterval(updateShift, 30_000);
    document.addEventListener("visibilitychange", updateShift);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", updateShift);
    };
  }, []);

  return shift;
}

const getFiniteNumber = (value) => {
  if (value == null || value === "") return null;
  const parsed =
    typeof value === "string" ? Number(value.replace(/,/g, "")) : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const formatNumber = (value) => {
  const number = getFiniteNumber(value);
  return number == null
    ? "N/A"
    : number.toLocaleString(undefined, { maximumFractionDigits: 2 });
};

const getScoreNetDays = (record, fallback = null) => {
  const netDays = getFiniteNumber(record.netDays);
  if (netDays != null) return netDays;
  return getFiniteNumber(record.monthlyTarget) == null
    ? fallback
    : getFiniteNumber(record.totalWorkingDays) ?? fallback;
};

const getScoreDailyTarget = (
  record,
  monthlyTargetFallback = null,
  netDaysFallback = null,
) => {
  const dailyTarget = getFiniteNumber(record.dailyTarget);
  if (dailyTarget != null) return dailyTarget;
  const monthlyTarget =
    getFiniteNumber(record.monthlyTarget) ?? monthlyTargetFallback;
  const netDays = getScoreNetDays(record, netDaysFallback);
  return monthlyTarget != null && Number(netDays) > 0
    ? Number(monthlyTarget) / Number(netDays)
    : null;
};

const getAboveTarget = (actual, target) =>
  target == null || target <= 0 ? null : Math.max(Number(actual || 0) - target, 0);

const sumAboveTarget = (employees, field) => {
  const values = employees.map((employee) => employee[field]).filter((value) => value != null);
  return values.length ? values.reduce((total, value) => total + value, 0) : null;
};

const cardClass =
  "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900";
const selectClass =
  "rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";

function Metric({ label, value, detail }) {
  return (
    <div className={cardClass}>
      <p className="text-sm font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{value}</p>
      {detail && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{detail}</p>}
    </div>
  );
}

function EmployeeAvatar({ employee, size = "h-16 w-16" }) {
  const photo = employee?.profilePhoto;
  const apiOrigin = (import.meta.env.VITE_API_URL || "http://192.168.1.142:5000/api")
    .replace(/\/api\/?$/, "");
  const source = photo
    ? photo.startsWith("http")
      ? photo
      : `${apiOrigin}${photo}`
    : "";
  return (
    <div className={`${size} flex shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-indigo-100 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300`}>
      {source ? (
        <img src={source} alt={`${employee?.employeeName || employee?.name || "Employee"} profile`} className="h-full w-full object-cover" />
      ) : (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-8 w-8">
          <path d="M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Zm0 2c-4.1 0-7.5 2.2-7.5 5v2h15v-2c0-2.8-3.4-5-7.5-5Z" />
        </svg>
      )}
    </div>
  );
}

function ProgressBar({ percentage }) {
  const width = Math.min(Math.max(Number(percentage) || 0, 0), 100);
  return (
    <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
      <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${width}%` }} />
    </div>
  );
}

function StatusBadge({ status }) {
  const styles = {
    Achieved: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
    "In progress": "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
    Pending: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
    Missed: "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
    Upcoming: "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
    "No target": "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
    "No data": "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
  };
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${styles[status] || styles["No data"]}`}>
      {status || "No data"}
    </span>
  );
}

function CategoryCard({ name, count, factor, productivity, period = "Selected day" }) {
  return (
    <article className={cardClass}>
      <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">{name}</p>
      <p className="mt-3 text-3xl font-bold text-slate-900 dark:text-white">{count}</p>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{period} upload count</p>
      <div className="mt-4 flex items-end justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
        <span className="text-xs text-slate-500">Conversion: {factor}</span>
        <span className="text-lg font-bold text-indigo-600 dark:text-indigo-400">{formatNumber(productivity)}</span>
      </div>
      <p className="text-right text-[11px] text-slate-500 dark:text-slate-400">Converted count</p>
    </article>
  );
}

function MultiSelectDropdown({ label, options, values, onChange }) {
  const selectedLabels = options
    .filter((option) => values.includes(option.value))
    .map((option) => option.label);
  const summary = selectedLabels.length
    ? `${label}: ${selectedLabels.length} selected`
    : `${label}: All`;

  const toggleValue = (value) => {
    onChange(
      values.includes(value)
        ? values.filter((selected) => selected !== value)
        : [...values, value],
    );
  };

  return (
    <details className="relative min-w-48">
      <summary className={`${selectClass} flex cursor-pointer list-none items-center justify-between gap-3`}>
        <span className="truncate">{summary}</span>
        <span aria-hidden="true">▾</span>
      </summary>
      <div className="absolute left-0 top-full z-30 mt-1 max-h-64 min-w-full w-max max-w-80 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900">
        <label className="flex cursor-pointer items-center gap-2 rounded px-2 py-2 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800">
          <input
            type="checkbox"
            checked={values.length === 0}
            onChange={() => onChange([])}
          />
          All {label.toLowerCase()}
        </label>
        {options.map((option) => (
          <label
            key={option.value}
            className="flex cursor-pointer items-center gap-2 rounded px-2 py-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <input
              type="checkbox"
              checked={values.includes(option.value)}
              onChange={() => toggleValue(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </details>
  );
}

export function ProductivityDashboard() {
  const { user } = useSelector((state) => state.auth);
  const [searchParams] = useSearchParams();
  const currentShift = useCurrentIstShift();
  const defaults = useMemo(getIstMonthYear, []);
  const [followsCurrentShift, setFollowsCurrentShift] = useState(
    !searchParams.get("month") && !searchParams.get("year"),
  );
  const [month, setMonth] = useState(Number(searchParams.get("month")) || defaults.month);
  const [year, setYear] = useState(Number(searchParams.get("year")) || defaults.year);
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState(() => {
    const values =
      searchParams.get("employeeIds") || searchParams.get("employeeId") || "";
    return values.split(",").filter(Boolean);
  });
  const [selectedDepartments, setSelectedDepartments] = useState(["Operation"]);
  const [selectedDesignations, setSelectedDesignations] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [targetRows, setTargetRows] = useState([]);
  const [scoreReport, setScoreReport] = useState(null);
  const [scoreHistory, setScoreHistory] = useState([]);
  const [scoreLoading, setScoreLoading] = useState(true);
  const [scoreError, setScoreError] = useState("");
  const [scoreActionLoading, setScoreActionLoading] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);
  const [managerPointDraft, setManagerPointDraft] = useState({});
  const [scoreRefreshKey, setScoreRefreshKey] = useState(0);
  const canViewTeam = can(user, "productivity", "team");
  const canEditTargets = can(user, "productivity", "edit");
  const selectedEmployeeId =
    selectedEmployeeIds.length === 1 ? selectedEmployeeIds[0] : "";

  useEffect(() => {
    if (!followsCurrentShift) return;
    const [nextYear, nextMonth] = currentShift.date.split("-").map(Number);
    setYear((current) => current === nextYear ? current : nextYear);
    setMonth((current) => current === nextMonth ? current : nextMonth);
  }, [followsCurrentShift, currentShift.date]);

  useEffect(() => {
    if (!canViewTeam) return undefined;
    let active = true;
    getProductivityEmployees()
      .then((result) => {
        if (active) setEmployees(result);
      })
      .catch((requestError) => {
        if (active) {
          setScoreError(
            requestError.response?.data?.message || requestError.message,
          );
        }
      });
    return () => {
      active = false;
    };
  }, [canViewTeam]);

  useEffect(() => {
    let active = true;
    setScoreLoading(true);
    setScoreError("");
    setScoreReport(null);
    setScoreHistory([]);
    setTargetRows([]);
    const params = {
      month,
      year,
      ...(selectedEmployeeId ? { employeeId: selectedEmployeeId } : {}),
    };
    Promise.all([
      recalculateMonthlyProductivityScores(params),
      getMonthlyProductivityScoreHistory({
        year,
        ...(selectedEmployeeId ? { employeeId: selectedEmployeeId } : {}),
      }),
      getProductivityTargets(params),
    ])
      .then(([scores, history, targets]) => {
        if (!active) return;
        setScoreReport(scores);
        setScoreHistory(history.records || []);
        setTargetRows(targets);
      })
      .catch((requestError) => {
        if (active) {
          setScoreError(
            requestError.response?.data?.message || requestError.message,
          );
        }
      })
      .finally(() => {
        if (active) setScoreLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    month,
    year,
    selectedEmployeeId,
    currentShift.date,
    currentShift.active,
    scoreRefreshKey,
  ]);

  const chooseMonth = (value) => {
    setFollowsCurrentShift(false);
    const nextMonth = Number(value);
    setMonth(nextMonth);
  };

  const chooseYear = (value) => {
    setFollowsCurrentShift(false);
    const nextYear = Number(value);
    setYear(nextYear);
  };

  const scoreRows = scoreReport?.employeeRows || [];
  const employeesById = new Map(
    employees.map((employee) => [String(employee._id), employee]),
  );
  const targetsByEmployeeId = new Map(
    targetRows.map((target) => [String(target.employeeId), target]),
  );
  const matchesOrganizationFilters = (record) => {
    const employee = employeesById.get(String(record.employeeId)) ||
      (String(record.employeeId) === String(user?._id || user?.id) ? user : null);
    const department = record.department || employee?.department || "";
    const designation = record.designation || employee?.designation || "";
    return (
      (!selectedEmployeeIds.length ||
        selectedEmployeeIds.includes(String(record.employeeId))) &&
      (!selectedDepartments.length ||
        selectedDepartments.includes(department)) &&
      (!selectedDesignations.length ||
        selectedDesignations.includes(designation))
    );
  };
  const filteredScoreRows = scoreRows.filter(matchesOrganizationFilters);
  const filteredScoreHistory = scoreHistory.filter(
    (record) =>
      matchesOrganizationFilters(record),
  );
  const isSelectedMonthComplete = (() => {
    const [currentYear, currentMonth] = currentShift.date.split("-").map(Number);
    return year * 12 + month < currentYear * 12 + currentMonth;
  })();
  const canFinalizeFilteredScores =
    (!selectedEmployeeIds.length &&
      !selectedDepartments.length &&
      !selectedDesignations.length) ||
    (selectedEmployeeIds.length === 1 &&
      filteredScoreRows.some((row) => !row.isFinalized));
  const archiveScores = async () => {
    if (!isSelectedMonthComplete) return;
    const message = selectedEmployeeId
      ? "Archive this employee's monthly score? Imported data and target changes will no longer change this score."
      : "Archive all visible employees' monthly scores? Imported data and target changes will no longer change these scores.";
    if (!window.confirm(message)) return;
    setScoreActionLoading(true);
    setScoreError("");
    try {
      await archiveMonthlyProductivityScores({
        month,
        year,
        ...(selectedEmployeeId ? { employeeId: selectedEmployeeId } : {}),
      });
      setScoreRefreshKey((current) => current + 1);
    } catch (requestError) {
      setScoreError(
        requestError.response?.data?.message || requestError.message,
      );
    } finally {
      setScoreActionLoading(false);
    }
  };

  const saveManagerPoints = async (record) => {
    const managerPoints = Number(
      managerPointDraft[record._id] ?? record.managerPoints ?? 0,
    );
    if (!Number.isFinite(managerPoints) || managerPoints < 0) {
      setScoreError("Manager points must be a non-negative number.");
      return;
    }
    setScoreActionLoading(true);
    setScoreError("");
    try {
      await updateMonthlyManagerPoints(record._id, managerPoints);
      setScoreRefreshKey((current) => current + 1);
    } catch (requestError) {
      setScoreError(
        requestError.response?.data?.message || requestError.message,
      );
    } finally {
      setScoreActionLoading(false);
    }
  };

  const downloadProductivityWorkbook = async () => {
    setExportLoading(true);
    setScoreError("");
    try {
      const blob = await exportProductivityReport({
        month,
        year,
        ...(canViewTeam && selectedEmployeeIds.length
          ? { employeeIds: selectedEmployeeIds.join(",") }
          : {}),
        ...(selectedDepartments.length
          ? { departments: selectedDepartments.join(",") }
          : {}),
        ...(selectedDesignations.length
          ? { designations: selectedDesignations.join(",") }
          : {}),
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `Productivity_${year}_${String(month).padStart(2, "0")}.xlsx`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (requestError) {
      setScoreError(
        requestError.response?.data?.message || requestError.message,
      );
    } finally {
      setExportLoading(false);
    }
  };

  const employeeOptions = employees.map((employee) => ({
    value: String(employee._id),
    label: `${employee.name || employee.username || employee.email}${employee.employeeCode ? ` - ${employee.employeeCode}` : ""}`,
  }));
  const departmentOptions = DEPARTMENTS.map((department) => ({
    value: department,
    label: department,
  }));
  const designationOptions = DESIGNATIONS.map((designation) => ({
    value: designation,
    label: designation,
  }));

  return (
    <main className="space-y-6 p-4 sm:p-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">Productivity</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">Employee Productivity Dashboard</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Uploads count only during the IST shift, 6:30 PM to 5:00 AM.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={downloadProductivityWorkbook}
            disabled={exportLoading}
            className="rounded-lg border border-indigo-200 px-4 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-indigo-500/30 dark:text-indigo-300 dark:hover:bg-indigo-500/10"
          >
            {exportLoading
              ? "Preparing workbook..."
              : "Download productivity workbook"}
          </button>
          {canEditTargets && (
            <Link
              to="/productivity/targets"
              className="rounded-lg bg-indigo-600 px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Configure monthly targets
            </Link>
          )}
        </div>
      </header>

      <section className={`${cardClass} flex flex-wrap items-end gap-3`}>
        <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
          Month
          <select className={selectClass} value={month} onChange={(event) => chooseMonth(event.target.value)}>
            {Array.from({ length: 12 }, (_, index) => (
              <option key={index + 1} value={index + 1}>
                {new Date(Date.UTC(2020, index, 1)).toLocaleString("en", { month: "long", timeZone: "UTC" })}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
          Year
          <input className={selectClass} type="number" min="2000" max="2100" value={year} onChange={(event) => chooseYear(event.target.value)} />
        </label>
        {canViewTeam && (
          <MultiSelectDropdown
            label="Employee"
            options={employeeOptions}
            values={selectedEmployeeIds}
            onChange={setSelectedEmployeeIds}
          />
        )}
        <MultiSelectDropdown
          label="Department"
          options={departmentOptions}
          values={selectedDepartments}
          onChange={setSelectedDepartments}
        />
        <MultiSelectDropdown
          label="Designation"
          options={designationOptions}
          values={selectedDesignations}
          onChange={setSelectedDesignations}
        />
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              Monthly performance
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Backend-calculated scores for {new Date(Date.UTC(year, month - 1, 1)).toLocaleString("en", { month: "long", timeZone: "UTC" })} {year}.
              CDQA counts follow the existing IST shift-date and duplicate handling.
            </p>
          </div>
          {canViewTeam && canFinalizeFilteredScores && isSelectedMonthComplete && scoreRows.some((row) => !row.isFinalized) && (
            <button
              type="button"
              onClick={archiveScores}
              disabled={scoreActionLoading || scoreLoading}
              className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {scoreActionLoading ? "Saving..." : "Finalize monthly scores"}
            </button>
          )}
        </div>

        {scoreError && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            {scoreError}
          </div>
        )}
        {scoreLoading ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">Loading monthly scores...</p>
        ) : filteredScoreRows.length ? (
          <div className="monthly-score-cards">
            {filteredScoreRows.map((record) => {
              const employee = employeesById.get(String(record.employeeId)) ||
                (String(record.employeeId) === String(user?._id || user?.id) ? user : null);
              const configuredTarget = targetsByEmployeeId.get(
                String(record.employeeId),
              );
              const monthlyTarget =
                getFiniteNumber(record.monthlyTarget) ??
                (!record.isFinalized
                  ? getFiniteNumber(configuredTarget?.monthlyTarget)
                  : null);
              const netDays = getScoreNetDays(
                record,
                !record.isFinalized
                  ? getFiniteNumber(configuredTarget?.netDays)
                  : null,
              );
              const dailyTarget = getScoreDailyTarget(
                record,
                monthlyTarget,
                netDays,
              );
              const department = record.department || employee?.department;
              const designation = record.designation || employee?.designation;
              return (
              <article key={record._id} className={`${cardClass} space-y-5`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold uppercase tracking-[0.14em] text-indigo-600">
                      {record.month}/{record.year} performance
                    </p>
                    <h3 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                      {record.employeeName}
                    </h3>
                    <Link
                      to={`/productivity/employee/${record.employeeId}?month=${month}&year=${year}`}
                      className="mt-1 text-left text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-300"
                    >
                      View daily productivity
                    </Link>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      ID: {record.employeeCode || "Not set"} · {department || "Department not set"} · {designation || "Designation not set"}
                    </p>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      DOJ: {formatDateOfJoining(record.dateOfJoining)} · Tenure: {record.tenureYears == null ? "Not available" : `${record.tenureYears} years ${record.tenureMonths} months`}
                    </p>
                  </div>
                  <div className="shrink-0 rounded-xl bg-indigo-50 px-4 py-3 text-right dark:bg-indigo-500/10">
                    <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-300">
                      Total score
                    </p>
                    <p className="mt-1 text-3xl font-bold text-indigo-700 dark:text-indigo-200">
                      {formatNumber(record.totalScore)}
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {record.isFinalized ? "Archived" : "Live"}
                    </p>
                  </div>
                </div>

                <div className="monthly-score-metrics">
                  {[
                    ["Monthly target", formatNumber(monthlyTarget)],
                    ["Net working days", formatNumber(netDays)],
                    ["CDQA count (overall converted)", formatNumber(record.convertedProductivity ?? record.cdqaCount)],
                    ["Productivity", record.productivityPercentage == null ? "N/A" : `${formatNumber(record.productivityPercentage)}%`],
                    ["Quality percentage", `${formatNumber(record.qualityPercentage ?? 0)}%`],
                    ["Attendance", record.attendancePercentage == null ? "N/A" : `${formatNumber(record.attendancePercentage)}%`],
                    ["Manager points", formatNumber(record.managerPoints)],
                    ["Working days", formatNumber(record.totalWorkingDays)],
                    ["Present days", formatNumber(record.presentDays)],
                    ["Absent days", formatNumber(record.absentDays)],
                    ["PL / UPL / Late", "Not tracked"],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-lg bg-slate-50 px-3 py-2.5 dark:bg-slate-800/70">
                      <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
                      <p className="mt-1 font-semibold text-slate-900 dark:text-white">{value}</p>
                    </div>
                  ))}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <div className="mb-1 flex justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Productivity progress</span>
                      <span>{record.productivityPercentage == null ? "No target" : `${formatNumber(record.productivityPercentage)}%`}</span>
                    </div>
                    <ProgressBar percentage={record.productivityPercentage} />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Attendance progress</span>
                      <span>{record.attendancePercentage == null ? "N/A" : `${formatNumber(record.attendancePercentage)}%`}</span>
                    </div>
                    <ProgressBar percentage={record.attendancePercentage} />
                  </div>
                </div>

                {canViewTeam && record.isFinalized && (
                  <div className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Manager points
                      <input
                        className={selectClass}
                        type="number"
                        min="0"
                        step="0.01"
                        value={managerPointDraft[record._id] ?? record.managerPoints ?? 0}
                        onChange={(event) =>
                          setManagerPointDraft((current) => ({
                            ...current,
                            [record._id]: event.target.value,
                          }))
                        }
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => saveManagerPoints(record)}
                      disabled={scoreActionLoading}
                      className="rounded-lg border border-indigo-200 px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-indigo-500/30 dark:text-indigo-300 dark:hover:bg-indigo-500/10"
                    >
                      Save manager points
                    </button>
                  </div>
                )}
              </article>
              );
            })}
          </div>
        ) : (
          <div className={`${cardClass} text-sm text-slate-500 dark:text-slate-400`}>
            No monthly score records match the selected filters and period.
          </div>
        )}
        <p className="text-xs text-slate-500 dark:text-slate-400">
          PL, UPL, and late counts are not tracked by the current attendance system. Approve month-end attendance before finalizing scores; attendance points use the existing approval rule.
        </p>
      </section>

      <section className={`${cardClass} overflow-x-auto`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Monthly score history</h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Finalized snapshots for {year}; later imports and target edits do not change archived values.
            </p>
          </div>
        </div>
        <table className="mt-4 min-w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            <tr>
              {["Month", "Employee", "CDQA count", "Monthly target", "Daily target", "Net working days", "Productivity %", "Productivity points", "Quality points", "Quality %", "Attendance", "Manager", "Total score"].map((heading) => (
                <th key={heading} className="px-4 py-3">{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredScoreHistory.map((record) => (
              <tr key={record._id}>
                <td className="px-4 py-3 font-medium">
                  {new Date(Date.UTC(record.year, record.month - 1, 1)).toLocaleString("en", { month: "short", timeZone: "UTC" })} {record.year}
                </td>
                <td className="px-4 py-3">{record.employeeName}</td>
                <td className="px-4 py-3">{formatNumber(record.cdqaCount)}</td>
                <td className="px-4 py-3">{formatNumber(record.monthlyTarget)}</td>
                <td className="px-4 py-3">{formatNumber(getScoreDailyTarget(record))}</td>
                <td className="px-4 py-3">{formatNumber(getScoreNetDays(record))}</td>
                <td className="px-4 py-3">{record.productivityPercentage == null ? "N/A" : `${formatNumber(record.productivityPercentage)}%`}</td>
                <td className="px-4 py-3">{formatNumber(record.productivityPoints)}</td>
                <td className="px-4 py-3">{formatNumber(record.qualityPoints)}</td>
                <td className="px-4 py-3">{formatNumber(record.qualityPercentage ?? 0)}%</td>
                <td className="px-4 py-3">{record.attendancePercentage == null ? "N/A" : `${formatNumber(record.attendancePercentage)}%`}</td>
                <td className="px-4 py-3">{formatNumber(record.managerPoints)}</td>
                <td className="px-4 py-3 font-bold">{formatNumber(record.totalScore)}</td>
              </tr>
            ))}
            {!filteredScoreHistory.length && (
              <tr>
                <td colSpan={13} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                  No finalized scores for this year.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

    </main>
  );
}

export function DailyProductivity() {
  const { user } = useSelector((state) => state.auth);
  const [searchParams] = useSearchParams();
  const currentShift = useCurrentIstShift();
  const requestedMonth = Number(searchParams.get("month"));
  const requestedYear = Number(searchParams.get("year"));
  const hasRequestedPeriod = requestedMonth && requestedYear;
  const [followsCurrentShift, setFollowsCurrentShift] = useState(
    !searchParams.get("date") && !hasRequestedPeriod,
  );
  const [employeeId, setEmployeeId] = useState(searchParams.get("employeeId") || "");
  const [departmentFilter, setDepartmentFilter] = useState("Operation");
  const [date, setDate] = useState(() => {
    const requestedDate = searchParams.get("date");
    if (requestedDate) return requestedDate;
    if (hasRequestedPeriod) {
      return `${requestedYear}-${String(requestedMonth).padStart(2, "0")}-01`;
    }
    return currentShift.date;
  });
  const [employees, setEmployees] = useState([]);
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");
  const canViewTeam =
    ["Admin", "Manager"].includes(user?.role?.name) &&
    can(user, "productivity", "team");
  const [year, month] = date.split("-").map(Number);

  useEffect(() => {
    if (followsCurrentShift) setDate(currentShift.date);
  }, [followsCurrentShift, currentShift.date]);

  useEffect(() => {
    if (!canViewTeam) return undefined;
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
  }, [canViewTeam]);

  useEffect(() => {
    let active = true;
    setError("");
    getProductivityOverview({ month, year, ...(employeeId ? { employeeId } : {}) })
      .then((result) => {
        if (active) setReport(result);
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || requestError.message);
      });
    return () => {
      active = false;
    };
  }, [month, year, employeeId, currentShift.date, currentShift.active]);

  const dailyRows = (report?.employeeReports || [])
    .map((employee) => {
      const dailyRow = employee.dailyRows.find((item) => item.date === date);
      return {
        ...dailyRow,
        employeeId: employee.employeeId,
        employeeName: employee.employeeName,
        employeeCode: employee.employeeCode,
        department: employee.department,
        profilePhoto: employee.profilePhoto,
        aboveTarget: getAboveTarget(dailyRow?.actual, dailyRow?.dailyTarget),
      };
    })
    .filter((row) => row.date);
  const selectedRow = dailyRows.find((row) => row.employeeId === employeeId) ||
    (dailyRows.length === 1 ? dailyRows[0] : null);
  const filteredDailyRows = dailyRows.filter((row) =>
    !departmentFilter || row.department === departmentFilter,
  );
  const teamDailyActual = filteredDailyRows.reduce((total, row) => total + row.actual, 0);
  const teamDailyConversions = filteredDailyRows.reduce(
    (totals, row) => ({
      cdqa: totals.cdqa + row.cdqaConverted,
      cd: totals.cd + row.cdConverted,
      abm: totals.abm + row.abmConverted,
    }),
    { cdqa: 0, cd: 0, abm: 0 },
  );
  const teamDailyAboveTarget = sumAboveTarget(filteredDailyRows, "aboveTarget");
  const teamChartData = filteredDailyRows
    .slice()
    .sort((left, right) => right.actual - left.actual)
    .slice(0, 10)
    .map((row) => ({
      employee: row.employeeName.length > 12
        ? `${row.employeeName.slice(0, 11)}...`
        : row.employeeName,
      actual: row.actual,
      target: row.dailyTarget || 0,
    }));
  const categoryChartData = selectedRow
    ? [
        { category: "CDQA", productivity: selectedRow.cdqa },
        { category: "CD", productivity: selectedRow.cd / 2.5 },
        { category: "ABM", productivity: selectedRow.abm / 10 },
        ...(selectedRow.extraCategories || []).map((category) => ({
          category: category.categoryName,
          productivity: category.productivity,
        })),
      ]
    : [];
  return (
    <main className="space-y-6 p-4 sm:p-6">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">Productivity</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">Daily productivity</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Daily shift totals use the upload creation time in IST.</p>
      </header>
      <section className={`${cardClass} flex flex-wrap items-end gap-3`}>
        <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
          Shift date
          <input
            className={selectClass}
            type="date"
            value={date}
            onChange={(event) => {
              setFollowsCurrentShift(false);
              setDate(event.target.value);
            }}
          />
        </label>
        {canViewTeam && (
          <label className="grid min-w-64 gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
            Employee
            <select className={selectClass} value={employeeId} onChange={(event) => setEmployeeId(event.target.value)}>
              <option value="">Entire team</option>
              {employees.map((employee) => <option key={employee._id} value={employee._id}>{employee.name || employee.username || employee.email}{employee.employeeCode ? ` - ${employee.employeeCode}` : ""}</option>)}
            </select>
          </label>
        )}
        {canViewTeam && (
          <label className="grid min-w-52 gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
            Department
            <select
              className={selectClass}
              value={departmentFilter}
              onChange={(event) => setDepartmentFilter(event.target.value)}
            >
              <option value="">(Select All)</option>
              {DEPARTMENTS.map((department) => (
                <option key={department} value={department}>{department}</option>
              ))}
            </select>
          </label>
        )}
        <span className="pb-2 text-sm text-slate-500">Shift window: 6:30 PM through 5:00 AM IST</span>
      </section>
      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {selectedRow && (
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <Metric label="Daily target" value={formatNumber(selectedRow.dailyTarget)} />
          <Metric label="Converted productivity" value={formatNumber(selectedRow.actual)} />
          <Metric label="Above target" value={formatNumber(selectedRow.aboveTarget)} detail="Additional converted productivity" />
          <Metric label="Achievement" value={selectedRow.achievementPercentage == null ? "N/A" : `${formatNumber(selectedRow.achievementPercentage)}%`} />
          <Metric label="Status" value={selectedRow.status} detail={`CDQA ${selectedRow.cdqa} | CD ${selectedRow.cd} | ABM ${selectedRow.abm}`} />
        </section>
      )}
      {selectedRow && (
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <CategoryCard period="Daily" name="CDQA" count={selectedRow.cdqa} factor="/ 1" productivity={selectedRow.cdqaConverted} />
          <CategoryCard period="Daily" name="CD" count={selectedRow.cd} factor="/ 2.5" productivity={selectedRow.cdConverted} />
          <CategoryCard period="Daily" name="ABM" count={selectedRow.abm} factor="/ 10" productivity={selectedRow.abmConverted} />
        </section>
      )}
      {selectedRow && (
        <section className={cardClass}>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Daily productivity by category</h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Converted productivity for each upload type on {date}</p>
          </div>
          <div className="mt-5 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryChartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="category" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64748b" }} />
                <YAxis allowDecimals tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64748b" }} />
                <Tooltip formatter={(value) => formatNumber(value)} contentStyle={{ borderRadius: 12, borderColor: "#e2e8f0", fontSize: 12 }} />
                <Bar dataKey="productivity" name="Converted productivity" fill="#ef5b24" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
      {!employeeId && canViewTeam && (
        <section className="grid gap-4 sm:grid-cols-2">
          <Metric
            label="Team daily converted productivity"
            value={formatNumber(teamDailyActual)}
            detail={`CDQA ${formatNumber(teamDailyConversions.cdqa)} | CD ${formatNumber(teamDailyConversions.cd)} | ABM ${formatNumber(teamDailyConversions.abm)}`}
          />
          <Metric label="Team above target" value={formatNumber(teamDailyAboveTarget)} detail="Additional converted productivity" />
        </section>
      )}
      {!employeeId && canViewTeam && (
        <section className={cardClass}>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Team daily target vs actual</h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Top employees by productivity for {date}{departmentFilter ? ` · ${departmentFilter}` : ""}
            </p>
          </div>
          <div className="mt-5 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={teamChartData} layout="vertical" margin={{ top: 4, right: 18, left: 8, bottom: 4 }}>
                <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" allowDecimals tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64748b" }} />
                <YAxis type="category" dataKey="employee" width={92} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: "#64748b" }} />
                <Tooltip formatter={(value) => formatNumber(value)} contentStyle={{ borderRadius: 12, borderColor: "#e2e8f0", fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="actual" name="Daily actual" fill="#ef5b24" radius={[0, 5, 5, 0]} />
                <Bar dataKey="target" name="Daily target" fill="#fdba74" radius={[0, 5, 5, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
      {!employeeId && canViewTeam && (
        <section className={`${cardClass} space-y-4`}>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Employee daily productivity</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {filteredDailyRows.length} employees · {date}{departmentFilter ? ` · ${departmentFilter}` : ""}
            </p>
          </div>
          {filteredDailyRows.length ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredDailyRows.map((row) => (
                <button
                  key={row.employeeId}
                  type="button"
                  onClick={() => setEmployeeId(row.employeeId)}
                  aria-label={`View daily productivity for ${row.employeeName}`}
                  className="rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md dark:border-slate-700 dark:bg-slate-950 dark:hover:border-indigo-500"
                >
                  <div className="flex items-center gap-3">
                    <EmployeeAvatar employee={row} size="h-12 w-12" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold text-slate-900 dark:text-white">{row.employeeName}</p>
                      <p className="truncate text-xs text-slate-500">
                        {row.employeeCode || "No code"} | {row.department || "Department not set"}
                      </p>
                    </div>
                    <StatusBadge status={row.status} />
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <p className="text-slate-500">Daily target</p>
                      <p className="mt-1 font-bold">{formatNumber(row.dailyTarget)}</p>
                    </div>
                    <div>
                      <p className="text-slate-500">Converted total</p>
                      <p className="mt-1 font-bold">{formatNumber(row.actual)}</p>
                    </div>
                    <div>
                      <p className="text-slate-500">CDQA uploaded · converted</p>
                      <p className="mt-1 font-bold">{row.cdqa} · {formatNumber(row.cdqaConverted)}</p>
                    </div>
                    <div>
                      <p className="text-slate-500">CD uploaded · converted</p>
                      <p className="mt-1 font-bold">{row.cd} · {formatNumber(row.cdConverted)}</p>
                    </div>
                    <div>
                      <p className="text-slate-500">ABM uploaded · converted</p>
                      <p className="mt-1 font-bold">{row.abm} · {formatNumber(row.abmConverted)}</p>
                    </div>
                    <div>
                      <p className="text-slate-500">Above target</p>
                      <p className="mt-1 font-bold">{formatNumber(row.aboveTarget)}</p>
                    </div>
                  </div>
                  <div className="mt-4">
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="text-slate-500">Achievement</span>
                      <span className="font-semibold">{row.achievementPercentage == null ? "N/A" : `${formatNumber(row.achievementPercentage)}%`}</span>
                    </div>
                    <ProgressBar percentage={row.achievementPercentage} />
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <p className="rounded-xl bg-slate-50 p-8 text-center text-sm text-slate-500 dark:bg-slate-800">
              No employees match the selected department.
            </p>
          )}
        </section>
      )}
      <p className="text-xs text-amber-700 dark:text-amber-300">{report?.calendarNotice}</p>
    </main>
  );
}
