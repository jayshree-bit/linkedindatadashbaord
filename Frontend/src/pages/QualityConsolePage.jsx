
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BadgeCheck,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  RefreshCw,
  ShieldCheck,
  Target,
  TrendingUp,
  Upload,
  Users,
  XCircle,
  AlertCircle,
} from "lucide-react";

import QualityConsoleImportHistory from "../components/QualityConsoleImportHistory";
import QualityConsoleUploadModal from "../components/QualityConsoleUploadModal";
import { useToast } from "../components/Feedbackprovider";
import { can } from "../features/authSlice";
import {
  getQualityConsoleStatusSummaryApi,
} from "../services/qualityConsoleService";

const numberFormat = new Intl.NumberFormat("en-IN");

const getErrorMessage = (error) =>
  error.response?.data?.message ||
  error.message ||
  "Could not load employee quality counts.";

const formatNumber = (value) =>
  numberFormat.format(Number(value) || 0);

const getCurrentIstMonthValue = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );
  return `${values.year}-${values.month}`;
};

const designationGroups = [
  {
    id: "research",
    label: "Research",
    designations: ["Research Analyst", "Senior Research Analyst"],
  },
  {
    id: "email-marketing",
    label: "Email Marketing",
    designations: ["Email Marketing Executive"],
  },
  {
    id: "lead-generation",
    label: "Lead Generation",
    designations: ["Lead Generation Executive"],
  },
  {
    id: "sme",
    label: "SME",
    designations: ["Subject Matter Expert (SME)"],
  },
];

const normalizeDesignation = (value) => String(value || "").trim().toLowerCase();

const belongsToDesignationGroup = (employee, group) => {
  const designation = normalizeDesignation(employee.designation);
  return group.designations.some(
    (value) => normalizeDesignation(value) === designation,
  );
};

const apiOrigin = (
  import.meta.env.VITE_API_URL || "http://192.168.1.142:5000/api"
).replace(/\/api\/?$/, "");

const getInitialTotals = () => ({
  cdqaTotal: 0,
  cdqaQualified: 0,
  cdqaDisqualified: 0,
  cdQualified: 0,
  cdDisqualified: 0,
  qualified: 0,
  disqualified: 0,
});

const calculateQuality = (qualified, total, cdDisqualified) => {
  const converted = Math.round((Number(cdDisqualified) || 0) / 2.5);
  const denominator = (Number(total) || 0) + converted;

  if (!denominator) return null;

  return ((Number(qualified) / denominator) * 100).toFixed(2);
};

function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  color = "indigo",
  loading = false,
}) {
  const colors = {
    indigo: {
      icon: "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400",
      accent: "bg-indigo-500",
      text: "text-indigo-600 dark:text-indigo-400",
    },
    emerald: {
      icon: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400",
      accent: "bg-emerald-500",
      text: "text-emerald-600 dark:text-emerald-400",
    },
    rose: {
      icon: "bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400",
      accent: "bg-rose-500",
      text: "text-rose-600 dark:text-rose-400",
    },
    blue: {
      icon: "bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400",
      accent: "bg-blue-500",
      text: "text-blue-600 dark:text-blue-400",
    },
    amber: {
      icon: "bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400",
      accent: "bg-amber-500",
      text: "text-amber-600 dark:text-amber-400",
    },
  };

  const theme = colors[color];

  return (
    <div className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-lg dark:border-slate-800 dark:bg-slate-900">
      <div className={`absolute left-0 top-0 h-1 w-full ${theme.accent}`} />

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
            {title}
          </p>

          {loading ? (
            <div className="mt-3 h-9 w-24 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
          ) : (
            <h3 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              {value}
            </h3>
          )}

          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {subtitle}
          </p>
        </div>

        <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${theme.icon}`}>
          <Icon size={23} />
        </div>
      </div>
    </div>
  );
}

function QualityBadge({ value }) {
  if (value == null) {
    return (
      <span className="text-slate-400 dark:text-slate-500">
        —
      </span>
    );
  }

  const percentage = Number(value);

  const color =
    percentage >= 80
      ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-300"
      : percentage >= 60
        ? "bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-500/10 dark:text-amber-300"
        : "bg-rose-50 text-rose-700 ring-rose-600/20 dark:bg-rose-500/10 dark:text-rose-300";

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ring-1 ring-inset ${color}`}>
      <Activity size={13} />
      {percentage.toFixed(2)}%
    </span>
  );
}

function EmployeeAvatar({ employee }) {
  const [failedSource, setFailedSource] = useState("");
  const name = employee.employeeName || "Unknown Employee";
  const photo = employee.profilePhoto;
  const photoSource = photo
    ? /^https?:\/\//i.test(photo)
      ? photo
      : `${apiOrigin}${photo.startsWith("/") ? "" : "/"}${photo}`
    : "";
  const initials = name.trim().charAt(0).toUpperCase() || "U";

  return (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-indigo-500 to-blue-600 text-xs font-bold text-white shadow-sm">
      {photoSource && failedSource !== photoSource ? (
        <img
          src={photoSource}
          alt={`${name} profile`}
          className="h-full w-full object-cover"
          onError={() => setFailedSource(photoSource)}
        />
      ) : (
        initials
      )}
    </div>
  );
}

function CountCell({ value, type = "default" }) {
  const colors = {
    default: "text-slate-700 dark:text-slate-200",
    success: "text-emerald-700 dark:text-emerald-400",
    danger: "text-rose-700 dark:text-rose-400",
    warning: "text-amber-700 dark:text-amber-400",
  };

  return (
    <td className={`whitespace-nowrap px-4 py-4 text-right font-semibold tabular-nums ${colors[type]}`}>
      {formatNumber(value)}
    </td>
  );
}

function TableSkeleton() {
  return (
    <div className="space-y-3 p-5">
      {[1, 2, 3, 4].map((item) => (
        <div
          key={item}
          className="flex animate-pulse gap-4"
        >
          <div className="h-10 flex-1 rounded-lg bg-slate-100 dark:bg-slate-800" />
          <div className="h-10 w-20 rounded-lg bg-slate-100 dark:bg-slate-800" />
          <div className="h-10 w-20 rounded-lg bg-slate-100 dark:bg-slate-800" />
          <div className="h-10 w-20 rounded-lg bg-slate-100 dark:bg-slate-800" />
        </div>
      ))}
    </div>
  );
}

export default function QualityConsolePage() {
  const { user } = useSelector((state) => state.auth);
  const toast = useToast();

  const [uploadOpen, setUploadOpen] = useState(false);
  const [statusSummary, setStatusSummary] = useState([]);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState("");
  const [selectedMonth, setSelectedMonth] = useState(
    getCurrentIstMonthValue,
  );
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const [selectedDesignationGroup, setSelectedDesignationGroup] = useState(
    designationGroups[0].id,
  );

  const canUpload = can(user, "qualityConsole", "edit");
  const canViewTeam = can(user, "productivity", "team");

  const loadStatusSummary = useCallback(async () => {
    setSummaryLoading(true);
    setSummaryError("");

    try {
      const [year, month] = selectedMonth.split("-");
      const response = await getQualityConsoleStatusSummaryApi(
        selectedMonth ? { month, year } : {},
      );
      setStatusSummary(Array.isArray(response) ? response : []);
    } catch (error) {
      setSummaryError(getErrorMessage(error));
    } finally {
      setSummaryLoading(false);
    }
  }, [selectedMonth]);

  useEffect(() => {
    void loadStatusSummary();
  }, [loadStatusSummary]);

  const designationGroupCounts = useMemo(
    () =>
      new Map(
        designationGroups.map((group) => [
          group.id,
          statusSummary.filter((employee) =>
            belongsToDesignationGroup(employee, group),
          ).length,
        ]),
      ),
    [statusSummary],
  );

  const filteredStatusSummary = useMemo(() => {
    if (!canViewTeam) return statusSummary;

    const group = designationGroups.find(
      (item) => item.id === selectedDesignationGroup,
    );
    return group
      ? statusSummary.filter((employee) =>
          belongsToDesignationGroup(employee, group),
        )
      : statusSummary;
  }, [canViewTeam, statusSummary, selectedDesignationGroup]);

  const totals = useMemo(() => {
    return filteredStatusSummary.reduce(
      (result, employee) => ({
        cdqaTotal: result.cdqaTotal + (Number(employee.cdqaTotal) || 0),
        cdqaQualified: result.cdqaQualified + (Number(employee.cdqaQualified) || 0),
        cdqaDisqualified: result.cdqaDisqualified + (Number(employee.cdqaDisqualified) || 0),
        cdQualified: result.cdQualified + (Number(employee.cdQualified) || 0),
        cdDisqualified: result.cdDisqualified + (Number(employee.cdDisqualified) || 0),
        qualified: result.qualified + (Number(employee.qualified) || 0),
        disqualified: result.disqualified + (Number(employee.disqualified) || 0),
      }),
      getInitialTotals()
    );
  }, [filteredStatusSummary]);

  const researchSummary =
    selectedMonth &&
    filteredStatusSummary.length > 0 &&
    filteredStatusSummary.every((employee) =>
      ["research analyst", "senior research analyst"].includes(
        normalizeDesignation(employee.designation),
      ),
    );
  const researchQualityTotal = researchSummary
    ? filteredStatusSummary.reduce(
        (total, employee) =>
          total + Math.round(Number(employee.overallCDQA) || 0),
        0,
      )
    : 0;
  const overallQuality = researchSummary
    ? researchQualityTotal > 0
      ? (
          (Math.max(0, researchQualityTotal - totals.cdqaDisqualified) /
            researchQualityTotal) *
          100
        ).toFixed(2)
      : null
    : calculateQuality(
        totals.cdqaTotal - totals.cdqaDisqualified,
        totals.cdqaTotal,
        totals.cdDisqualified,
      );

  const employeeCount = filteredStatusSummary.length;
  const activeDesignationGroupLabel = canViewTeam
    ? designationGroups.find((group) => group.id === selectedDesignationGroup)?.label ||
      "All employees"
    : "My data";

  const handleImportComplete = (result) => {
    toast.success(
      `Quality Console updated ${result.updatedCount} record(s).`
    );

    void loadStatusSummary();
    setHistoryRefreshKey((current) => current + 1);
  };

  return (
    <main className="min-h-screen w-full space-y-6  px-3 py-5 sm:px-5 lg:px-7 dark:bg-slate-950">

      {/* PAGE HEADER */}
      <header className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-700 via-indigo-600 to-blue-600 p-6 shadow-lg shadow-indigo-900/10 sm:p-8">
        <div className="absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
        <div className="absolute -bottom-28 right-40 h-64 w-64 rounded-full bg-blue-300/20 blur-3xl" />

        <div className="relative z-10 flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <div className="mb-4 inline-flex text-white items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-indigo-50 backdrop-blur">
              <ShieldCheck size={14} />
            <span className="text-white">  Quality Management System</span>
            </div>

            <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Quality Console
            </h1>

            <p className="mt-3 max-w-xl text-sm leading-6 text-indigo-100 sm:text-base">
              Monitor employee quality performance, manage audit results,
              and maintain accurate CDQA and CD records in one place.
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-3 text-xs text-indigo-100">
              <span className="inline-flex items-center gap-1.5">
                <Users size={14} />
                {formatNumber(employeeCount)} Employees
              </span>
              <span className="h-1 w-1 rounded-full bg-indigo-200" />
              <span className="inline-flex items-center gap-1.5">
                <ClipboardCheck size={14} />
                Quality Audit Dashboard
              </span>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap gap-3">
            <button
              type="button"
              onClick={() => void loadStatusSummary()}
              disabled={summaryLoading}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/10 px-4 py-3 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw
                size={17}
                className={summaryLoading ? "animate-spin" : ""}
              />
              Refresh Data
            </button>

            {canUpload && (
              <button
                type="button"
                onClick={() => setUploadOpen(true)}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-indigo-700 shadow-md transition hover:-translate-y-0.5 hover:bg-indigo-50"
              >
                <Upload size={17} />
                Upload Excel
              </button>
            )}
          </div>
        </div>
      </header>

      {/* SUMMARY CARDS */}
      <section>
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Performance Overview
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Consolidated employee quality statistics
            </p>
          </div>

          <span className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            {activeDesignationGroupLabel}
          </span>
        </div>

        {canViewTeam && (
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            {designationGroups.map((group) => {
              const active = selectedDesignationGroup === group.id;

              return (
                <button
                  key={group.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedDesignationGroup(group.id)}
                  className={`rounded-xl border p-3 text-left transition ${
                    active
                      ? "border-indigo-600 bg-indigo-600 text-white shadow-md shadow-indigo-600/20"
                      : "border-slate-200 bg-white text-slate-700 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  }`}
                >
                  <span className="block truncate text-xs font-semibold">
                    {group.label}
                  </span>
                  <span className="mt-1 block text-xl font-bold tabular-nums">
                    {summaryLoading && !statusSummary.length
                      ? "—"
                      : formatNumber(designationGroupCounts.get(group.id))}
                  </span>
                  <span className={`text-[11px] ${active ? "text-indigo-100" : "text-slate-500 dark:text-slate-400"}`}>
                    employees
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <StatCard
            title="Total CDQA Leads"
            value={formatNumber(totals.cdqaTotal)}
            subtitle="Total audited CDQA records"
            icon={FileSpreadsheet}
            color="indigo"
            loading={summaryLoading && !statusSummary.length}
          />

          <StatCard
            title="CDQA Qualified"
            value={formatNumber(totals.cdqaQualified)}
            subtitle="Qualified CDQA leads"
            icon={CheckCircle2}
            color="emerald"
            loading={summaryLoading && !statusSummary.length}
          />

          <StatCard
            title="CDQA Disqualified"
            value={formatNumber(totals.cdqaDisqualified)}
            subtitle="Disqualified CDQA leads"
            icon={XCircle}
            color="rose"
            loading={summaryLoading && !statusSummary.length}
          />

          <StatCard
            title="CD Qualified"
            value={formatNumber(totals.cdQualified)}
            subtitle="Qualified CD leads"
            icon={BadgeCheck}
            color="blue"
            loading={summaryLoading && !statusSummary.length}
          />

          <StatCard
            title="Overall Quality"
            value={overallQuality == null ? "—" : `${overallQuality}%`}
            subtitle="Combined quality percentage"
            icon={Target}
            color="amber"
            loading={summaryLoading && !statusSummary.length}
          />
        </div>
      </section>

      {/* EMPLOYEE QUALITY TABLE */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">

        <div className="flex flex-col justify-between gap-4 border-b border-slate-100 px-5 py-5 sm:flex-row sm:items-center dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400">
                <BarChart3 size={21} />
              </div>

              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Employee Quality Performance
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Employee-wise qualified and disqualified lead summary
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
              Data Date month / year
              <input
                type="month"
                value={selectedMonth}
                onChange={(event) => setSelectedMonth(event.target.value)}
                className="bg-transparent text-slate-800 outline-none dark:text-slate-100"
              />
            </label>
            {summaryLoading && (
              <span
                role="status"
                className="inline-flex items-center gap-2 px-2 py-2 text-xs font-medium text-indigo-600 dark:text-indigo-300"
              >
                <RefreshCw size={14} className="animate-spin" />
                {selectedMonth ? "Loading month data..." : "Loading quality data..."}
              </span>
            )}
            {selectedMonth && (
              <button
                type="button"
                onClick={() => setSelectedMonth("")}
                className="rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                All months
              </button>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
              <ArrowUpRight size={14} />
              Qualified: {formatNumber(totals.qualified)}
            </span>

            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
              <ArrowDownRight size={14} />
              Disqualified: {formatNumber(totals.disqualified)}
            </span>
          </div>
        </div>

        {summaryError ? (
          <div className="m-5 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 dark:border-rose-900/50 dark:bg-rose-500/10">
            <AlertCircle className="mt-0.5 shrink-0 text-rose-600 dark:text-rose-400" size={20} />

            <div className="flex-1">
              <p className="text-sm font-bold text-rose-800 dark:text-rose-300">
                Unable to load quality data
              </p>
              <p className="mt-1 text-sm text-rose-700 dark:text-rose-400">
                {summaryError}
              </p>
              <button
                type="button"
                onClick={() => void loadStatusSummary()}
                className="mt-3 text-xs font-bold text-rose-700 underline dark:text-rose-300"
              >
                Try again
              </button>
            </div>
          </div>
        ) : summaryLoading && !statusSummary.length ? (
          <TableSkeleton />
        ) : !filteredStatusSummary.length ? (
          <div className="flex flex-col items-center justify-center px-5 py-16 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800">
              <FileSpreadsheet size={30} />
            </div>
            <h3 className="mt-4 font-bold text-slate-800 dark:text-white">
              No {activeDesignationGroupLabel.toLowerCase()} found
            </h3>
            <p className="mt-2 max-w-sm text-sm text-slate-500 dark:text-slate-400">
              Employee quality statistics for this group will appear here once records are available.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1250px] text-sm">
              <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                <tr>
                  <th className="sticky left-0 z-20 min-w-[190px] bg-slate-50 px-5 py-4 text-left font-bold dark:bg-slate-800">
                    Employee
                  </th>
                  <th className="px-4 py-4 text-left font-bold">
                    Employee ID
                  </th>
                  <th className="px-4 py-4 text-right font-bold">
                    Total CDQA
                  </th>
                  <th className="px-4 py-4 text-right font-bold">
                    CDQA Qualified
                  </th>
                  <th className="px-4 py-4 text-right font-bold">
                    CDQA Disqualified
                  </th>
                  <th className="px-4 py-4 text-right font-bold">
                    Quality %
                  </th>
                  <th className="px-4 py-4 text-right font-bold">
                    CD Qualified
                  </th>
                  <th className="px-4 py-4 text-right font-bold">
                    CD Disqualified
                  </th>
                  <th className="px-4 py-4 text-right font-bold">
                    CD Converted
                  </th>
                  <th className="px-4 py-4 text-right font-bold">
                    Total Qualified
                  </th>
                  <th className="px-4 py-4 text-right font-bold">
                    Total Disqualified
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredStatusSummary.map((employee) => (
                  <tr
                    key={employee.employeeId}
                    className="group transition-colors hover:bg-indigo-50/40 dark:hover:bg-indigo-500/5"
                  >
                    <td className="sticky left-0 z-[1] bg-white px-5 py-4 group-hover:bg-indigo-50/40 dark:bg-slate-900 dark:group-hover:bg-slate-800">
                      <div className="flex items-center gap-3">
                        <EmployeeAvatar employee={employee} />

                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          {employee.employeeName || "Unknown Employee"}
                        </span>
                      </div>
                    </td>

                    <td className="whitespace-nowrap px-4 py-4 text-slate-500 dark:text-slate-400">
                      {employee.employeeCode || "No ID"}
                    </td>

                    <CountCell value={employee.cdqaTotal} />
                    <CountCell value={employee.cdqaQualified} type="success" />
                    <CountCell value={employee.cdqaDisqualified} type="danger" />

                    <td className="px-4 py-4 text-right">
                      <QualityBadge value={employee.overallQualityPercentage} />
                    </td>

                    <CountCell value={employee.cdQualified} type="success" />
                    <CountCell value={employee.cdDisqualified} type="danger" />
                    <CountCell value={employee.cdDisqualifiedConverted} type="warning" />
                    <CountCell value={employee.qualified} type="success" />
                    <CountCell value={employee.disqualified} type="danger" />
                  </tr>
                ))}
              </tbody>

              <tfoot className="border-t-2 border-indigo-100 bg-indigo-50/70 dark:border-indigo-500/20 dark:bg-indigo-500/10">
                <tr>
                  <td className="sticky left-0 z-[1] bg-indigo-50 px-5 py-4 font-bold text-indigo-900 dark:bg-slate-800 dark:text-indigo-300" colSpan={2}>
                    <div className="flex items-center gap-2">
                      <TrendingUp size={16} />
                      Grand Total
                    </div>
                  </td>

                  <CountCell value={totals.cdqaTotal} />
                  <CountCell value={totals.cdqaQualified} type="success" />
                  <CountCell value={totals.cdqaDisqualified} type="danger" />

                  <td className="px-4 py-4 text-right">
                    <QualityBadge
                      value={
                        calculateQuality(
                          totals.cdqaTotal - totals.cdqaDisqualified,
                          totals.cdqaTotal,
                          totals.cdDisqualified
                        )
                      }
                    />
                  </td>

                  <CountCell value={totals.cdQualified} type="success" />
                  <CountCell value={totals.cdDisqualified} type="danger" />

                  <CountCell
                    value={Math.round(totals.cdDisqualified / 2.5)}
                    type="warning"
                  />

                  <CountCell value={totals.qualified} type="success" />
                  <CountCell value={totals.disqualified} type="danger" />
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {filteredStatusSummary.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-5 py-3 dark:border-slate-800 dark:bg-slate-800/30">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Showing {formatNumber(employeeCount)} employees
            </p>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              CD disqualified conversion: 1 lead per 2.5 leads
            </p>
          </div>
        )}
      </section>


     
      {/* IMPORT HISTORY */}
      {canUpload && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400">
              <FileSpreadsheet size={20} />
            </div>

            <div>
              <h2 className="font-bold text-slate-900 dark:text-white">
                Import History
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Track previous Quality Console imports
              </p>
            </div>
          </div>

          <div className="p-3 sm:p-5">
            <QualityConsoleImportHistory
              canDownload={canUpload}
              refreshKey={historyRefreshKey}
            />
          </div>
        </section>
      )}

      {/* CURRENT USER */}
      <footer className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <ShieldCheck size={15} className="text-emerald-500" />
          Signed in as
          <span className="font-semibold text-slate-700 dark:text-slate-200">
            {user?.name || user?.username || user?.email || "Account"}
          </span>
        </div>

        <span className="text-xs text-slate-400">
          Quality Management System
        </span>
      </footer>

      {/* UPLOAD MODAL */}
      {uploadOpen && (
        <QualityConsoleUploadModal
          onClose={() => setUploadOpen(false)}
          onImported={handleImportComplete}
        />
      )}
    </main>
  );
}
