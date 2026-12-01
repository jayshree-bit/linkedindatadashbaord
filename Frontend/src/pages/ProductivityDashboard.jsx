import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useSelector } from "react-redux";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { can } from "../features/authSlice";
import { DEPARTMENTS } from "../constants/departments";
import {
  getProductivityEmployees,
  getProductivityOverview,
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
  if (minutes <= 3 * 60 + 30) date.setUTCDate(date.getUTCDate() - 1);
  const shiftDate = [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  ].join("-");
  return {
    date: shiftDate,
    active: minutes <= 3 * 60 + 30 || minutes >= 18 * 60 + 30,
  };
};

const getIstMonthYear = () => {
  const [year, month] = getIstShiftState().date.split("-").map(Number);
  return { year, month };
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

const formatNumber = (value) =>
  value == null ? "N/A" : Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 });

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

export function ProductivityDashboard() {
  const { user } = useSelector((state) => state.auth);
  const [searchParams] = useSearchParams();
  const currentShift = useCurrentIstShift();
  const defaults = useMemo(getIstMonthYear, []);
  const [followsCurrentShift, setFollowsCurrentShift] = useState(
    !searchParams.get("date") && !searchParams.get("month") && !searchParams.get("year"),
  );
  const [month, setMonth] = useState(Number(searchParams.get("month")) || defaults.month);
  const [year, setYear] = useState(Number(searchParams.get("year")) || defaults.year);
  const [employeeId, setEmployeeId] = useState(searchParams.get("employeeId") || "");
  const [selectedDate, setSelectedDate] = useState(searchParams.get("date") || "");
  const [employees, setEmployees] = useState([]);
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("Operation");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(0);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const canViewTeam =
    ["Admin", "Manager"].includes(user?.role?.name) &&
    can(user, "productivity", "team");
  const canEditTargets = can(user, "productivity", "edit");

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
        if (active) setError(requestError.response?.data?.message || requestError.message);
      });
    return () => {
      active = false;
    };
  }, [canViewTeam]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    getProductivityOverview({
      month,
      year,
      ...(employeeId ? { employeeId } : {}),
    })
      .then((result) => {
        if (active) setReport(result);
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
  }, [month, year, employeeId, currentShift.date, currentShift.active]);

  const selectedEmployee =
    report?.selectedEmployee ||
    (employeeId ? report?.employeeReports?.[0] : null) ||
    (!canViewTeam ? report?.employeeReports?.[0] : null);
  const summary = selectedEmployee || report?.teamSummary;
  const reportRows = report?.employeeRows || [];
  const date = selectedDate || (followsCurrentShift ? currentShift.date : report?.currentShiftDate || "");
  const dailyRow = selectedEmployee?.dailyRows?.find((row) => row.date === date);
  const dateRowsByEmployee = new Map(
    (report?.employeeReports || []).map((employee) => [
      employee.employeeId,
      employee.dailyRows.find((row) => row.date === date),
    ]),
  );
  const rowsForDate = reportRows.map((employee) => {
    const dateRow = dateRowsByEmployee.get(employee.employeeId);
    return {
      ...employee,
      dailyActual: dateRow?.actual ?? 0,
      dailyCdqa: dateRow?.cdqa ?? 0,
      dailyCd: dateRow?.cd ?? 0,
      dailyAbm: dateRow?.abm ?? 0,
      dailyCdqaConverted: dateRow?.cdqaConverted ?? 0,
      dailyCdConverted: dateRow?.cdConverted ?? 0,
      dailyAbmConverted: dateRow?.abmConverted ?? 0,
      monthlyAboveTarget: getAboveTarget(employee.actual, employee.monthlyTarget),
      dailyAboveTarget: getAboveTarget(dateRow?.actual, dateRow?.dailyTarget),
      currentShiftStatus: dateRow?.status || (employee.monthlyTarget == null ? "No target" : "No data"),
    };
  });
  const teamDailyActual = rowsForDate.reduce((total, employee) => total + employee.dailyActual, 0);
  const teamDailyConversions = rowsForDate.reduce(
    (totals, employee) => ({
      cdqa: totals.cdqa + employee.dailyCdqaConverted,
      cd: totals.cd + employee.dailyCdConverted,
      abm: totals.abm + employee.dailyAbmConverted,
    }),
    { cdqa: 0, cd: 0, abm: 0 },
  );
  const teamMonthlyAboveTarget = sumAboveTarget(rowsForDate, "monthlyAboveTarget");
  const teamDailyAboveTarget = sumAboveTarget(rowsForDate, "dailyAboveTarget");
  const filteredEmployees = rowsForDate.filter((employee) => {
    const query = employeeSearch.trim().toLowerCase();
    const matchesSearch = !query ||
      [employee.employeeName, employee.employeeCode, employee.department]
        .some((value) => String(value || "").toLowerCase().includes(query));
    const matchesDepartment = !departmentFilter || employee.department === departmentFilter;
    const status = employee.currentShiftStatus;
    const matchesStatus = !statusFilter ||
      (statusFilter === "Pending"
        ? ["Pending", "Missed", "In progress"].includes(status)
        : status === statusFilter);
    return matchesSearch && matchesDepartment && matchesStatus;
  });
  const pageSize = 9;
  const pageCount = Math.ceil(filteredEmployees.length / pageSize);
  const employeeCards = filteredEmployees.slice(page * pageSize, (page + 1) * pageSize);
  const employeeTrend = (selectedEmployee?.dailyRows || []).map((row) => ({
    day: row.date.slice(-2),
    actual: row.actual,
    target: row.dailyTarget,
  }));
  const teamChartData = filteredEmployees
    .slice()
    .sort((left, right) => right.dailyActual - left.dailyActual)
    .slice(0, 8)
    .map((employee) => ({
      employee: employee.employeeName.length > 12
        ? `${employee.employeeName.slice(0, 11)}...`
        : employee.employeeName,
      actual: employee.dailyActual,
      target: employee.dailyTarget || 0,
    }));

  const chooseDate = (value) => {
    setFollowsCurrentShift(false);
    setSelectedDate(value);
    if (!value) return;
    const [nextYear, nextMonth] = value.split("-").map(Number);
    if (nextYear !== year) setYear(nextYear);
    if (nextMonth !== month) setMonth(nextMonth);
  };

  const chooseMonth = (value) => {
    setFollowsCurrentShift(false);
    const nextMonth = Number(value);
    setMonth(nextMonth);
    setSelectedDate(`${year}-${String(nextMonth).padStart(2, "0")}-01`);
    setPage(0);
  };

  const chooseYear = (value) => {
    setFollowsCurrentShift(false);
    const nextYear = Number(value);
    setYear(nextYear);
    setSelectedDate(`${nextYear}-${String(month).padStart(2, "0")}-01`);
    setPage(0);
  };

  const selectEmployee = (id) => {
    setEmployeeId(id);
    setPage(0);
  };

  return (
    <main className="space-y-6 p-4 sm:p-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">Productivity</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">Monthly dashboard</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Uploads count only during the IST shift, 6:30 PM to 3:30 AM.
          </p>
        </div>
        {canEditTargets && (
          <Link
            to="/productivity/targets"
            className="rounded-lg bg-indigo-600 px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Configure monthly targets
          </Link>
        )}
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
          <label className="grid min-w-56 gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
            Employee
            <select className={selectClass} value={employeeId} onChange={(event) => selectEmployee(event.target.value)}>
              <option value="">Entire team</option>
              {employees.map((employee) => (
                <option key={employee._id} value={employee._id}>
                  {employee.name || employee.username || employee.email}{employee.employeeCode ? ` - ${employee.employeeCode}` : ""}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
          Productivity date
          <input className={selectClass} type="date" value={date} onChange={(event) => chooseDate(event.target.value)} />
        </label>
        {employeeId && (
          <Link className="pb-2 text-sm font-semibold text-indigo-600 hover:underline" to={`/productivity/daily?employeeId=${employeeId}&month=${month}&year=${year}&date=${date}`}>
            Daily view
          </Link>
        )}
      </section>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {loading ? (
        <p className="text-sm text-slate-500">Loading productivity...</p>
      ) : (
        <>
          {selectedEmployee ? (
            <>
              <section className={`${cardClass} flex flex-wrap items-center gap-4`}>
                <EmployeeAvatar employee={selectedEmployee} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-indigo-600">Employee profile</p>
                  <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">{selectedEmployee.employeeName}</h2>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    Code: {selectedEmployee.employeeCode || "N/A"} | Department: {selectedEmployee.department || "Not set"}
                  </p>
                </div>
                {canViewTeam && employeeId && (
                  <button type="button" onClick={() => selectEmployee("")} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-indigo-600 dark:border-slate-700">
                    Back to team
                  </button>
                )}
              </section>

              <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
                <Metric label="Monthly RA lead target" value={formatNumber(selectedEmployee.monthlyTarget)} detail={`${month}/${year}`} />
                <Metric label="Daily RA lead target" value={formatNumber(dailyRow?.dailyTarget ?? selectedEmployee.dailyTarget)} detail={`Net working days: ${selectedEmployee.netDays ?? "N/A"}`} />
                <Metric label="Monthly achievement" value={selectedEmployee.achievementPercentage == null ? "N/A" : `${formatNumber(selectedEmployee.achievementPercentage)}%`} detail={`Actual: ${formatNumber(selectedEmployee.actual)}`} />
                <Metric label="Remaining monthly target" value={formatNumber(selectedEmployee.monthlyTarget == null ? null : selectedEmployee.remainingTarget)} detail="Actual productivity is not capped" />
                <Metric label="Monthly above target" value={formatNumber(getAboveTarget(selectedEmployee.actual, selectedEmployee.monthlyTarget))} detail="Additional converted productivity" />
              </section>

              <div className="space-y-4">
                <section>
                  <h2 className="mb-3 text-sm font-bold text-slate-700 dark:text-slate-200">Monthly conversion counts</h2>
                  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    <CategoryCard period="Monthly" name="CDQA" count={selectedEmployee.cdqa} factor="/ 1" productivity={selectedEmployee.cdqaConverted} />
                    <CategoryCard period="Monthly" name="CD" count={selectedEmployee.cd} factor="/ 2.5" productivity={selectedEmployee.cdConverted} />
                    <CategoryCard period="Monthly" name="ABM" count={selectedEmployee.abm} factor="/ 10" productivity={selectedEmployee.abmConverted} />
                  </div>
                </section>
                <section>
                  <h2 className="mb-3 text-sm font-bold text-slate-700 dark:text-slate-200">Daily conversion counts</h2>
                  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    <CategoryCard period="Daily" name="CDQA" count={dailyRow?.cdqa ?? 0} factor="/ 1" productivity={dailyRow?.cdqaConverted ?? 0} />
                    <CategoryCard period="Daily" name="CD" count={dailyRow?.cd ?? 0} factor="/ 2.5" productivity={dailyRow?.cdConverted ?? 0} />
                    <CategoryCard period="Daily" name="ABM" count={dailyRow?.abm ?? 0} factor="/ 10" productivity={dailyRow?.abmConverted ?? 0} />
                    {dailyRow?.extraCategories?.map((category) => (
                      <CategoryCard
                        key={category.categoryName}
                        period="Daily"
                        name={category.categoryName}
                        count={category.uploadedCount}
                        factor={category.conversionFactor ? `/ ${category.conversionFactor}` : "Not configured"}
                        productivity={category.productivity}
                      />
                    ))}
                  </div>
                </section>
              </div>

              <section className={cardClass}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">Monthly productivity trend</h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Daily converted productivity compared with the daily target</p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{month}/{year}</span>
                </div>
                <div className="mt-5 h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={employeeTrend} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                      <defs>
                        <linearGradient id="dailyProductivityFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#ef5b24" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="#ef5b24" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64748b" }} />
                      <YAxis allowDecimals tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64748b" }} />
                      <Tooltip
                        formatter={(value) => formatNumber(value)}
                        labelFormatter={(label) => `Day ${label}`}
                        contentStyle={{ borderRadius: 12, borderColor: "#e2e8f0", fontSize: 12 }}
                      />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Area type="monotone" dataKey="actual" name="Actual productivity" stroke="#ef5b24" strokeWidth={2.5} fill="url(#dailyProductivityFill)" activeDot={{ r: 4 }} />
                      <Line type="monotone" dataKey="target" name="Daily target" stroke="#9a3412" strokeWidth={2} strokeDasharray="5 5" dot={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </section>

              <section className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-600 to-violet-700 p-6 text-white shadow-lg dark:border-indigo-500/30">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-indigo-100">Daily total productivity</p>
                    <p className="mt-2 text-4xl font-bold">{formatNumber(dailyRow?.actual ?? 0)}</p>
                    <p className="mt-1 text-xs text-indigo-100">Converted productivity for shift date {date || "N/A"}</p>
                  </div>
                  <StatusBadge status={dailyRow?.status || (selectedEmployee.monthlyTarget == null ? "No target" : "No data")} />
                </div>
                <div className="mt-6 grid gap-4 sm:grid-cols-4">
                  <div><p className="text-xs text-indigo-100">Daily target</p><p className="mt-1 text-xl font-bold">{formatNumber(dailyRow?.dailyTarget ?? selectedEmployee.dailyTarget)}</p></div>
                  <div><p className="text-xs text-indigo-100">Remaining</p><p className="mt-1 text-xl font-bold">{formatNumber(dailyRow?.remainingTarget)}</p></div>
                  <div><p className="text-xs text-indigo-100">Above target</p><p className="mt-1 text-xl font-bold">{formatNumber(getAboveTarget(dailyRow?.actual, dailyRow?.dailyTarget))}</p></div>
                  <div><p className="text-xs text-indigo-100">Achievement</p><p className="mt-1 text-xl font-bold">{dailyRow?.achievementPercentage == null ? "N/A" : `${formatNumber(dailyRow.achievementPercentage)}%`}</p></div>
                </div>
                <div className="mt-4"><ProgressBar percentage={dailyRow?.achievementPercentage} /></div>
              </section>
              <p className="text-xs text-amber-700 dark:text-amber-300">{report.calendarNotice}</p>

              <section className={`${cardClass} overflow-x-auto p-0`}>
                <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">Date-wise productivity history</h2>
                  <span className="text-xs text-slate-500">CDQA x 1 | CD / 2.5 | ABM / 10</span>
                </div>
                <table className="mt-4 min-w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    <tr>{["Date", "CDQA uploaded", "CD uploaded", "ABM uploaded", "Extra", "Total productivity", "Daily target", "Above target", "Achievement", "Status"].map((heading) => <th key={heading} className="px-4 py-3">{heading}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {selectedEmployee.dailyRows.map((row) => (
                      <tr key={row.date} className={row.date === date ? "bg-indigo-50/70 dark:bg-indigo-500/10" : ""}>
                        <td className="px-4 py-3 font-medium">{row.date}</td>
                        <td className="px-4 py-3">{row.cdqa}</td><td className="px-4 py-3">{row.cd}</td><td className="px-4 py-3">{row.abm}</td>
                        <td className="px-4 py-3">{(row.extraCategories || []).reduce((total, category) => total + category.uploadedCount, 0)}</td>
                        <td className="px-4 py-3">{formatNumber(row.actual)}</td><td className="px-4 py-3">{formatNumber(row.dailyTarget)}</td>
                        <td className="px-4 py-3">{formatNumber(getAboveTarget(row.actual, row.dailyTarget))}</td>
                        <td className="px-4 py-3">{row.achievementPercentage == null ? "N/A" : `${formatNumber(row.achievementPercentage)}%`}</td>
                        <td className="px-4 py-3"><StatusBadge status={row.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            </>
          ) : (
            <>
              <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <Metric label="Team monthly target" value={formatNumber(summary?.monthlyTarget)} />
                <Metric
                  label="Team monthly converted productivity"
                  value={formatNumber(summary?.actual)}
                  detail={`CDQA ${formatNumber(summary?.cdqaConverted)} | CD ${formatNumber(summary?.cdConverted)} | ABM ${formatNumber(summary?.abmConverted)}`}
                />
                <Metric label="Team achievement" value={summary?.achievementPercentage == null ? "N/A" : `${formatNumber(summary.achievementPercentage)}%`} />
                <Metric label="Team monthly above target" value={formatNumber(teamMonthlyAboveTarget)} detail="Additional converted productivity" />
                <Metric
                  label="Team daily converted productivity"
                  value={formatNumber(teamDailyActual)}
                  detail={`CDQA ${formatNumber(teamDailyConversions.cdqa)} | CD ${formatNumber(teamDailyConversions.cd)} | ABM ${formatNumber(teamDailyConversions.abm)} · ${date || "N/A"}`}
                />
                <Metric label="Team daily above target" value={formatNumber(teamDailyAboveTarget)} detail="Additional converted productivity" />
              </section>

              <section className={cardClass}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">Daily team performance</h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Top employees by actual productivity for {date || "the selected date"}</p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{departmentFilter || "All departments"}</span>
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

              <section className={`${cardClass} space-y-4`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">Employee productivity</h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400">{filteredEmployees.length} employees match the filters</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input className={selectClass} value={employeeSearch} onChange={(event) => { setEmployeeSearch(event.target.value); setPage(0); }} placeholder="Search name or code" aria-label="Search employee name or code" />
                    <select className={selectClass} value={departmentFilter} onChange={(event) => { setDepartmentFilter(event.target.value); setPage(0); }} aria-label="Filter by department">
                      <option value="">(Select All)</option>
                      {DEPARTMENTS.map((department) => <option key={department} value={department}>{department}</option>)}
                    </select>
                    <select className={selectClass} value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(0); }} aria-label="Filter by target status">
                      <option value="">All statuses</option><option value="Achieved">Achieved</option><option value="Pending">Pending</option><option value="No target">No target</option>
                    </select>
                  </div>
                </div>
                {employeeCards.length ? (
                  <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {employeeCards.map((employee) => (
                      <button
                        key={employee.employeeId}
                        type="button"
                        onClick={() => selectEmployee(employee.employeeId)}
                        className="rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md dark:border-slate-700 dark:bg-slate-950 dark:hover:border-indigo-500"
                      >
                        <div className="flex items-center gap-3">
                          <EmployeeAvatar employee={employee} size="h-12 w-12" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-bold text-slate-900 dark:text-white">{employee.employeeName}</p>
                            <p className="truncate text-xs text-slate-500">{employee.employeeCode || "No code"} | {employee.department || "Department not set"}</p>
                          </div>
                          <StatusBadge status={employee.currentShiftStatus} />
                        </div>
                        <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                          <div><p className="text-slate-500">Monthly target</p><p className="mt-1 font-bold">{formatNumber(employee.monthlyTarget)}</p></div>
                          <div><p className="text-slate-500">Daily target</p><p className="mt-1 font-bold">{formatNumber(employee.dailyTarget)}</p></div>
                          <div><p className="text-slate-500">Uploads (CDQA / CD / ABM)</p><p className="mt-1 font-bold">{employee.cdqa} / {employee.cd} / {employee.abm}</p></div>
                          <div><p className="text-slate-500">Daily actual</p><p className="mt-1 font-bold">{formatNumber(employee.dailyActual)}</p></div>
                          <div><p className="text-slate-500">Daily above target</p><p className="mt-1 font-bold">{formatNumber(employee.dailyAboveTarget)}</p></div>
                          <div><p className="text-slate-500">Monthly above target</p><p className="mt-1 font-bold">{formatNumber(employee.monthlyAboveTarget)}</p></div>
                        </div>
                        <div className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                          <p>
                            Monthly converted: CDQA {formatNumber(employee.cdqaConverted)} · CD {formatNumber(employee.cdConverted)} · ABM {formatNumber(employee.abmConverted)} = {formatNumber(employee.actual)}
                          </p>
                          <p>
                            Daily converted: CDQA {formatNumber(employee.dailyCdqaConverted)} · CD {formatNumber(employee.dailyCdConverted)} · ABM {formatNumber(employee.dailyAbmConverted)} = {formatNumber(employee.dailyActual)}
                          </p>
                        </div>
                        <div className="mt-4">
                          <div className="mb-1 flex justify-between text-xs"><span>Monthly actual {formatNumber(employee.actual)}</span><span>{employee.achievementPercentage == null ? "N/A" : `${formatNumber(employee.achievementPercentage)}%`}</span></div>
                          <ProgressBar percentage={employee.achievementPercentage} />
                        </div>
                      </button>
                    ))}
                  </div>
                ) : <p className="rounded-xl bg-slate-50 p-8 text-center text-sm text-slate-500 dark:bg-slate-800">No employees match the selected filters.</p>}
                {pageCount > 1 && (
                  <div className="flex items-center justify-between border-t border-slate-100 pt-4 text-sm dark:border-slate-800">
                    <span>Page {page + 1} of {pageCount}</span>
                    <div className="flex gap-2">
                      <button type="button" disabled={page === 0} onClick={() => setPage((value) => value - 1)} className="rounded-lg border px-3 py-1.5 disabled:opacity-40">Previous</button>
                      <button type="button" disabled={page + 1 >= pageCount} onClick={() => setPage((value) => value + 1)} className="rounded-lg border px-3 py-1.5 disabled:opacity-40">Next</button>
                    </div>
                  </div>
                )}
              </section>
            </>
          )}
        </>
      )}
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
        <span className="pb-2 text-sm text-slate-500">Shift window: 6:30 PM through 3:30 AM IST</span>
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
