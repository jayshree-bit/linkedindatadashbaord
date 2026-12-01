import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { can } from "../features/authSlice";
import { fetchDashboard } from "../features/dataSlice";
import { fetchAllNotifications } from "../features/notificationSlice";
import {
  getNotificationPresentation,
  isDataUploadNotification,
} from "../utils/notificationPresentation";
import {
  exportFileApi,
  exportStartApi,
  exportStatusApi,
} from "../services/dataService";

/* ---------- helpers ---------- */
const pad = (n) => String(n).padStart(2, "0");
const toISO = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const today = () => toISO(new Date());
const monthStart = () => {
  const d = new Date();
  return toISO(new Date(d.getFullYear(), d.getMonth(), 1));
};
const daysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return toISO(d);
};

const nf = new Intl.NumberFormat("en-IN");
const compact = new Intl.NumberFormat("en-IN", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const shortDate = (iso) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  });
};

/* Fill days with no records so the line is continuous. */
const buildTimeline = (from, to, prospects = [], companies = []) => {
  const p = new Map(prospects.map((r) => [r.date, r.count]));
  const c = new Map(companies.map((r) => [r.date, r.count]));

  let start = from;
  let end = to;
  if (!start || !end) {
    const all = [...p.keys(), ...c.keys()].sort();
    if (!all.length) return [];
    start = start || all[0];
    end = end || all[all.length - 1];
  }

  const out = [];
  const cur = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  for (let i = 0; cur <= last && i < 366; i += 1) {
    const key = cur.toISOString().slice(0, 10);
    out.push({
      date: key,
      label: shortDate(key),
      prospects: p.get(key) || 0,
      companies: c.get(key) || 0,
    });
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
};

const PALETTE = [
  "#ef5b24",
  "#10b981",
  "#f59e0b",
  "#c2410c",
  "#f43f5e",
  "#06b6d4",
  "#ef4444",
  "#84cc16",
];
const AXIS = "#94a3b8";
const GRID = "rgba(148,163,184,0.25)";

const tooltipStyle = {
  contentStyle: {
    borderRadius: 12,
    border: "1px solid rgba(148,163,184,0.3)",
    boxShadow: "0 10px 30px rgba(15,23,42,0.15)",
    fontSize: 12,
  },
  cursor: { fill: "rgba(15,159,146,0.08)" },
};

const cardClass =
  "rounded-2xl border border-slate-200/80 bg-white shadow-sm transition-colors duration-300 dark:border-slate-800 dark:bg-slate-900";

const kpiColors = {
  indigo:
    "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300",
  emerald:
    "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300",
  amber: "bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300",
  violet:
    "bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300",
  sky: "bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300",
  rose: "bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300",
};

/* ---------- small UI pieces ---------- */
function Kpi({ title, value, sub, icon, color, loading }) {
  return (
    <article
      className={`${cardClass} p-5 hover:-translate-y-1 hover:shadow-lg dark:hover:shadow-black/20`}
    >
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
          {title}
        </p>
        <span
          className={`flex h-10 w-10 items-center justify-center rounded-xl text-lg ${kpiColors[color]}`}
        >
          {icon}
        </span>
      </div>
      {loading ? (
        <div className="mt-5 h-8 w-24 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
      ) : (
        <p className="mt-5 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          {value}
        </p>
      )}
      <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">{sub}</p>
    </article>
  );
}

function ChartCard({
  title,
  subtitle,
  loading,
  empty,
  className = "",
  children,
}) {
  return (
    <section className={`${cardClass} p-5 ${className}`}>
      <h3 className="font-bold text-slate-900 dark:text-white">{title}</h3>
      {subtitle && (
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          {subtitle}
        </p>
      )}
      <div className="mt-4 h-72">
        {loading && !children ? (
          <div className="h-full animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
        ) : empty ? (
          <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-slate-200 text-sm text-slate-400 dark:border-slate-700">
            No data for this date range
          </div>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

const truncate = (s, n = 16) =>
  String(s).length > n ? `${String(s).slice(0, n - 1)}…` : s;

function HBar({
  data,
  dataKey = "count",
  labelKey = "label",
  color = "#ef5b24",
  format = nf.format,
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24 }}>
        <CartesianGrid horizontal={false} stroke={GRID} />
        <XAxis
          type="number"
          tick={{ fill: AXIS, fontSize: 11 }}
          tickFormatter={compact.format}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          type="category"
          dataKey={labelKey}
          width={110}
          tick={{ fill: AXIS, fontSize: 11 }}
          tickFormatter={(v) => truncate(v)}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip {...tooltipStyle} formatter={(v) => [format(v), "Count"]} />
        <Bar dataKey={dataKey} radius={[0, 8, 8, 0]} barSize={16}>
          {data.map((_, i) => (
            <Cell
              key={i}
              fill={color === "multi" ? PALETTE[i % PALETTE.length] : color}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
function UploaderTable({ rows }) {
  const sum = (key) => rows.reduce((acc, r) => acc + (r[key] || 0), 0);

  return (
    <div className="h-full overflow-auto rounded-xl border border-slate-200 dark:border-slate-800">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800">
          <tr className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
            <th className="px-4 py-3 text-left font-semibold">Uploaded by</th>
            <th className="px-4 py-3 text-right font-semibold">Qualified</th>
            <th className="px-4 py-3 text-right font-semibold">Disqualified</th>
            <th className="px-4 py-3 text-right font-semibold">Total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map((r) => (
            <tr
              key={r.label}
              className="hover:bg-slate-50 dark:hover:bg-slate-800/50"
            >
              <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                {r.label}
              </td>
              <td className="px-4 py-3 text-right">
                <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300">
                  {nf.format(r.qualified)}
                </span>
              </td>
              <td className="px-4 py-3 text-right">
                <span className="rounded-md bg-rose-50 px-2 py-0.5 font-semibold text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">
                  {nf.format(r.disqualified)}
                </span>
              </td>
              <td className="px-4 py-3 text-right text-slate-600 dark:text-slate-300">
                {nf.format(r.count)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot className="sticky bottom-0 bg-slate-50 font-bold dark:bg-slate-800">
          <tr className="text-slate-900 dark:text-white">
            <td className="px-4 py-3">Total</td>
            <td className="px-4 py-3 text-right">
              {nf.format(sum("qualified"))}
            </td>
            <td className="px-4 py-3 text-right">
              {nf.format(sum("disqualified"))}
            </td>
            <td className="px-4 py-3 text-right">{nf.format(sum("count"))}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
/* ---------- page ---------- */
export default function Dashboard() {
  const dispatch = useDispatch();
  const { user } = useSelector((state) => state.auth);
  const { data, loading, error } = useSelector((state) => state.data.dashboard);
  const {
    allItems: notifications,
    allLoading: notificationsLoading,
    allError: notificationsError,
  } = useSelector((state) => state.notifications);

  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());
  const [exportingResource, setExportingResource] = useState("");
  const [exportProgress, setExportProgress] = useState("");
  const [exportNotice, setExportNotice] = useState(null);
  const exportRunRef = useRef(0);

  const invalidRange = Boolean(from && to && from > to);

  // Call the API whenever a valid date range is selected.
  useEffect(() => {
    if (invalidRange) return undefined;
    const request = dispatch(fetchDashboard({ from, to, limit: 10 }));
    return () => request.abort(); // ignore stale responses when dates change quickly
  }, [dispatch, from, to, invalidRange]);

  useEffect(() => {
    dispatch(fetchAllNotifications({ page: 1, limit: 50 }));
  }, [dispatch]);

  useEffect(
    () => () => {
      exportRunRef.current += 1;
    },
    [],
  );

  const totals = data?.totals;
  const charts = data?.charts;
  const prospectsInRange = totals?.prospectsInRange ?? 0;
  const companiesInRange = totals?.companiesInRange ?? 0;

  const timeline = useMemo(
    () =>
      buildTimeline(
        from,
        to,
        charts?.prospectsOverTime,
        charts?.companiesOverTime,
      ),
    [from, to, charts],
  );

  const uploaderData = useMemo(
    () =>
      (charts?.prospectsByEmployee ?? []).map((r) => ({
        ...r,
        other: Math.max(0, r.count - r.qualified - r.disqualified),
      })),
    [charts],
  );

  const sizeData = charts?.prospectsByEmployeeSize ?? [];
  const jobLevelData = charts?.prospectsByJobLevel ?? [];
  const jobRoleData = charts?.prospectsByJobRole ?? [];
  const showSkeleton = loading && !data;
  const uploadNotifications = useMemo(
    () => notifications.filter(isDataUploadNotification).slice(0, 5),
    [notifications],
  );

  const presets = [
    { label: "Today", from: today(), to: today() },
    { label: "Last 7 days", from: daysAgo(6), to: today() },
    { label: "Last 30 days", from: daysAgo(29), to: today() },
    { label: "This month", from: monthStart(), to: today() },
  ];

  const exportFilteredData = async (resource) => {
    const exportFrom = from;
    const exportTo = to;
    const runId = ++exportRunRef.current;
    setExportingResource(resource);
    setExportProgress("Preparing export...");
    setExportNotice(null);

    try {
      const { jobId } = await exportStartApi(resource, {
        sortBy: "createdAt",
        sortOrder: "desc",
        filters: {
          createdAt: {
            op: "dateRange",
            from: exportFrom,
            to: exportTo,
          },
        },
        columns: [],
      });
      if (runId !== exportRunRef.current) return;
      if (!jobId) throw new Error("The export job could not be started.");

      for (;;) {
        const status = await exportStatusApi(resource, jobId);
        if (runId !== exportRunRef.current) return;
        if (status.state === "failed") {
          throw new Error(status.error || "The export failed.");
        }
        if (status.state === "done") break;
        if (status.state !== "running") {
          throw new Error("The export returned an invalid status.");
        }

        setExportProgress(
          status.processed
            ? `Exporting ${status.processed.toLocaleString()} rows...`
            : "Preparing export...",
        );
        await new Promise((resolve) => window.setTimeout(resolve, 1000));
      }

      setExportProgress("Downloading file...");
      const blob = await exportFileApi(resource, jobId);
      if (runId !== exportRunRef.current) return;

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${resource}-${exportFrom}-to-${exportTo}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      setExportNotice({
        type: "success",
        message: `${resource === "prospect" ? "Prospect" : "Company"} export downloaded.`,
      });
    } catch (exportError) {
      if (runId !== exportRunRef.current) return;
      const apiMessage = exportError?.response?.data?.message;
      setExportNotice({
        type: "error",
        message:
          (typeof apiMessage === "string" && apiMessage) ||
          exportError?.message ||
          "The export failed. Please try again.",
      });
    } finally {
      if (runId === exportRunRef.current) {
        setExportingResource("");
        setExportProgress("");
      }
    }
  };

  const dateInput =
    "rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:focus:ring-indigo-500/30";

  return (
    <div
      className="space-y-8 text-slate-900 transition-colors duration-300 dark:text-slate-100"
      aria-busy={loading}
    >
      {/* Welcome banner */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-indigo-700 via-indigo-600 to-violet-600 p-6 text-white shadow-xl shadow-indigo-200/50 dark:shadow-none sm:p-8">
        <div className="pointer-events-none absolute -right-12 -top-24 h-72 w-72 rounded-full border-[40px] border-white/10" />
        <div className="relative z-10 max-w-2xl">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Welcome back{user?.name ? `, ${user.name}` : ""}!
          </h1>
          <p className="mt-3 text-sm leading-6 text-indigo-100 sm:text-base">
            Track prospect and company activity for any date range.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            {can(user, "prospect", "view") && (
              <Link
                to="/prospects/viewall"
                className="rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-indigo-700 shadow-md transition hover:-translate-y-0.5 hover:bg-indigo-50"
              >
                View prospects →
              </Link>
            )}
            {can(user, "company", "view") && (
              <Link
                to="/companies"
                className="rounded-xl border border-white/30 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-white/20"
              >
                Explore companies
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* Date filter */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Performance overview
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {loading
              ? (
                <span className="inline-flex items-center gap-2" role="status">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-teal-600 border-t-transparent dark:border-teal-400 dark:border-t-transparent" />
                  Updating dashboard data…
                </span>
              )
              : "Select a date range to refresh the dashboard"}
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-wrap gap-2">
            {presets.map((p) => {
              const active = p.from === from && p.to === to;
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setFrom(p.from);
                    setTo(p.to);
                  }}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                    active
                      ? "border-indigo-600 bg-indigo-600 text-white"
                      : "border-slate-200 bg-white text-slate-600 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
            From
            <input
              type="date"
              className={`${dateInput} mt-1 block`}
              value={from}
              max={to || undefined}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
            To
            <input
              type="date"
              className={`${dateInput} mt-1 block`}
              value={to}
              min={from || undefined}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>

          <div className="flex flex-wrap items-center gap-2">
            {can(user, "prospect", "view") && (
              <button
                type="button"
                onClick={() => exportFilteredData("prospect")}
                disabled={
                  invalidRange ||
                  loading ||
                  Boolean(exportingResource) ||
                  !prospectsInRange
                }
                title="Export every prospect matching the selected date range"
                className="rounded-lg bg-teal-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {exportingResource === "prospect"
                  ? exportProgress
                  : `Export prospects (${nf.format(prospectsInRange)})`}
              </button>
            )}
            {can(user, "company", "view") && (
              <button
                type="button"
                onClick={() => exportFilteredData("company")}
                disabled={
                  invalidRange ||
                  loading ||
                  Boolean(exportingResource) ||
                  !companiesInRange
                }
                title="Export every company matching the selected date range"
                className="rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {exportingResource === "company"
                  ? exportProgress
                  : `Export companies (${nf.format(companiesInRange)})`}
              </button>
            )}
          </div>
        </div>
      </section>

      {exportNotice && (
        <p
          role={exportNotice.type === "error" ? "alert" : "status"}
          className={`rounded-xl px-4 py-3 text-sm ${
            exportNotice.type === "error"
              ? "bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
              : "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
          }`}
        >
          {exportNotice.message}
        </p>
      )}

      {invalidRange && (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
          "From" date must be on or before the "To" date.
        </p>
      )}
      {error && (
        <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          {error}
        </p>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="font-semibold text-slate-900 dark:text-white">
              Recent data uploads
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Latest CDQA, CD, and ABM activity
            </p>
          </div>
          <Link
            to="/notifications"
            className="text-sm font-semibold text-orange-600 hover:text-orange-700 dark:text-orange-400"
          >
            View all notifications
          </Link>
        </div>

        {notificationsError && (
          <p
            role="alert"
            className="border-b border-rose-100 px-5 py-3 text-sm text-rose-700 dark:border-rose-900/50 dark:text-rose-300"
          >
            Could not load recent uploads: {notificationsError}
          </p>
        )}

        {notificationsLoading && uploadNotifications.length === 0 ? (
          <p className="px-5 py-6 text-sm text-slate-500 dark:text-slate-400">
            Loading recent uploads...
          </p>
        ) : uploadNotifications.length === 0 ? (
          <p className="px-5 py-6 text-sm text-slate-500 dark:text-slate-400">
            No CDQA, CD, or ABM uploads yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {uploadNotifications.map((item) => {
              const presentation = getNotificationPresentation(item.type);
              const UploadIcon = presentation.Icon;
              return (
                <div
                  key={item.id || item._id}
                  className="flex flex-wrap items-center gap-3 px-5 py-4"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600 dark:bg-orange-950/40 dark:text-orange-300">
                    <UploadIcon aria-hidden="true" size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-slate-900 dark:text-white">
                      {presentation.title}
                    </p>
                    <p className="mt-0.5 truncate text-sm text-slate-500 dark:text-slate-400">
                      {item.message || `Uploaded by ${item.uploaderName || "Unknown user"}`}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                      {Number(item.totalImported ?? 0).toLocaleString()} records
                    </p>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {item.createdAt
                        ? new Date(item.createdAt).toLocaleString()
                        : "Just now"}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* KPI cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          title="Prospects in range"
          value={nf.format(totals?.prospectsInRange ?? 0)}
          sub={`${shortDate(from)} – ${shortDate(to)}`}
          icon="◎"
          color="sky"
          loading={showSkeleton}
        />
        <Kpi
          title="Companies in range"
          value={nf.format(totals?.companiesInRange ?? 0)}
          sub={`${shortDate(from)} – ${shortDate(to)}`}
          icon="◈"
          color="sky"
          loading={showSkeleton}
        />
        <Kpi
          title="Qualified prospects"
          value={nf.format(totals?.qualifiedInRange ?? 0)}
          sub={`${shortDate(from)} – ${shortDate(to)}`}
          icon="✓"
          color="emerald"
          loading={showSkeleton}
        />
        <Kpi
          title="Disqualified prospects"
          value={nf.format(totals?.disqualifiedInRange ?? 0)}
          sub={`${shortDate(from)} – ${shortDate(to)}`}
          icon="×"
          color="rose"
          loading={showSkeleton}
        />
      </section>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <ChartCard
          className="xl:col-span-2"
          title="Records added over time"
          subtitle="Daily prospects and companies"
          loading={showSkeleton}
          empty={
            !showSkeleton && timeline.every((d) => !d.prospects && !d.companies)
          }
        >
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={timeline}
              margin={{ left: -10, right: 10, top: 5 }}
            >
              <defs>
                <linearGradient id="gProspects" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#ef5b24" stopOpacity={0.45} />
                  <stop offset="100%" stopColor="#ef5b24" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="gCompanies" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity={0.4} />
                  <stop offset="100%" stopColor="#10b981" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke={GRID} />
              <XAxis
                dataKey="label"
                tick={{ fill: AXIS, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                minTickGap={24}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: AXIS, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                {...tooltipStyle}
                cursor={{ stroke: AXIS, strokeDasharray: 4 }}
              />
              <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
              <Area
                type="monotone"
                dataKey="prospects"
                name="Prospects"
                stroke="#ef5b24"
                strokeWidth={2.5}
                fill="url(#gProspects)"
                dot={false}
                activeDot={{ r: 5 }}
              />
              <Area
                type="monotone"
                dataKey="companies"
                name="Companies"
                stroke="#10b981"
                strokeWidth={2.5}
                fill="url(#gCompanies)"
                dot={false}
                activeDot={{ r: 5 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="Prospects by employee size"
          subtitle="Share of prospects in range"
          loading={showSkeleton}
          empty={!showSkeleton && !sizeData.length}
        >
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={sizeData}
                dataKey="count"
                nameKey="label"
                innerRadius="55%"
                outerRadius="80%"
                paddingAngle={3}
                cornerRadius={6}
              >
                {sizeData.map((_, i) => (
                  <Cell
                    key={i}
                    fill={PALETTE[i % PALETTE.length]}
                    stroke="none"
                  />
                ))}
              </Pie>
              <Tooltip {...tooltipStyle} />
              <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          className="xl:col-span-2"
          title="Prospects by uploader"
          subtitle="Qualified vs disqualified"
          loading={showSkeleton}
          empty={!showSkeleton && !uploaderData.length}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={uploaderData}
              layout="vertical"
              margin={{ left: 8, right: 24 }}
            >
              <CartesianGrid horizontal={false} stroke={GRID} />
              <XAxis
                type="number"
                allowDecimals={false}
                tick={{ fill: AXIS, fontSize: 11 }}
                tickFormatter={compact.format}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                type="category"
                dataKey="label"
                width={120}
                tick={{ fill: AXIS, fontSize: 11 }}
                tickFormatter={(v) => truncate(v, 18)}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip {...tooltipStyle} />
              <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
              <Bar
                dataKey="qualified"
                name="Qualified"
                stackId="s"
                fill="#10b981"
                barSize={16}
              />
              <Bar
                dataKey="disqualified"
                name="Disqualified"
                stackId="s"
                fill="#f43f5e"
              />
              <Bar
                dataKey="other"
                name="Other"
                stackId="s"
                fill="#94a3b8"
                radius={[0, 8, 8, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="Prospects by country"
          subtitle="Top countries"
          loading={showSkeleton}
          empty={!showSkeleton && !(charts?.prospectsByCountry ?? []).length}
        >
          <HBar data={charts?.prospectsByCountry ?? []} color="multi" />
        </ChartCard>
        <div className="grid grid-cols-1 gap-6 xl:col-span-3 xl:grid-cols-2">
          <ChartCard
            title="Prospects by Job Level"
            subtitle="Top job levels"
            loading={showSkeleton}
            empty={!showSkeleton && !jobLevelData.length}
          >
            <HBar data={jobLevelData} color="multi" />
          </ChartCard>
          <ChartCard
            title="Prospects by Job Function"
            subtitle="Top job roles"
            loading={showSkeleton}
            empty={!showSkeleton && !jobRoleData.length}
          >
            <HBar data={jobRoleData} color="multi" />
          </ChartCard>
        </div>

        <ChartCard
          className="xl:col-span-3"
          title="Uploader-wise prospects"
          subtitle="Qualified and disqualified count per uploader"
          loading={showSkeleton}
          empty={!showSkeleton && !uploaderData.length}
        >
          <UploaderTable rows={uploaderData} />
        </ChartCard>
      </div>
    </div>
  );
}
