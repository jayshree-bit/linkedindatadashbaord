
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useSelector } from "react-redux";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { can } from "../features/authSlice";
import { DEPARTMENTS } from "../constants/departments";
import {
  getSmeDeliveryPercentage,
  isResearchKpiDesignation,
} from "../utils/productivity";
import { isEmailMarketingDesignation } from "../utils/emailMarketing";

import {
  archiveMonthlyProductivityScores,
  exportProductivityIncentiveReport,
  exportProductivityKpiReport,
  exportProductivityReport,
  getMonthlyProductivityScoreHistory,
  getProductivityEmployees,
  getProductivityOverview,
  getProductivityTargets,
  recalculateMonthlyProductivityScores,
  updateMonthlyManagerPoints,
} from "../services/productivityService";
import { getQualityConsoleStatusSummaryApi } from "../services/qualityConsoleService";
import { getQualityMonthlyScores } from "../services/qualityManagementService";
import { Users, TrendingUp, Target, Wallet } from "lucide-react";

// ======================================================
// DATE HELPERS
// ======================================================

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

  const values = Object.fromEntries(
    parts.map(({ type, value }) => [type, value])
  );

  const minutes =
    Number(values.hour) * 60 + Number(values.minute);

  const date = new Date(
    Date.UTC(
      Number(values.year),
      Number(values.month) - 1,
      Number(values.day)
    )
  );

  if (minutes <= 5 * 60) {
    date.setUTCDate(date.getUTCDate() - 1);
  }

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
  const [year, month] = getIstShiftState().date
    .split("-")
    .map(Number);

  return { year, month };
};

function useCurrentIstShift() {
  const [shift, setShift] = useState(getIstShiftState);

  useEffect(() => {
    const updateShift = () => {
      setShift((current) => {
        const next = getIstShiftState();

        return current.date === next.date &&
          current.active === next.active
          ? current
          : next;
      });
    };

    const intervalId = window.setInterval(updateShift, 30000);

    document.addEventListener("visibilitychange", updateShift);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", updateShift);
    };
  }, []);

  return shift;
}

// ======================================================
// DESIGNATION GROUPS
// ======================================================

const DESIGNATION_GROUPS = [
  {
    id: "all",
    label: "All employees",
    shortLabel: "All employees",
    designations: [],
  },
  {
    id: "research",
    label: "Research Analyst",
    shortLabel: "Research",
    designations: [
      "Research Analyst",
      "Senior Research Analyst",
    ],
  },
  {
    id: "email-marketing",
    label: "Email Marketing Executive",
    shortLabel: "Email Marketing",
    designations: ["Email Marketing Executive"],
  },
  {
    id: "lead-generation",
    label: "Lead Generation Executive",
    shortLabel: "Lead Generation",
    designations: ["Lead Generation Executive"],
  },
  {
    id: "sme",
    label: "Subject Matter Expert (SME)",
    shortLabel: "SME",
    designations: ["Subject Matter Expert (SME)"],
  },
  {
    id: "quality",
    label: "Quality & Performance",
    shortLabel: "Quality",
    designations: [
      "Quality Analyst",
      "Assistant Manager – Quality",
      "Senior Quality Analyst",
    ],
  },
  {
    id: "other",
    label: "Other",
    shortLabel: "Other",
    designations: [],
  },
];

const matchesDesignation = (designation, group) => {
  const normalizedDesignation = String(designation || "").trim().toLowerCase();
  if (group.id === "all") return true;

  const specificGroups = DESIGNATION_GROUPS.filter(
    (item) => item.id !== "all" && item.id !== "other",
  );
  if (group.id === "other") {
    return !specificGroups.some((item) =>
      item.designations.some(
        (value) => value.toLowerCase() === normalizedDesignation,
      ),
    );
  }

  return group.designations.some(
    (value) => value.toLowerCase() === normalizedDesignation,
  );
};

// ======================================================
// FORMATTERS
// ======================================================

const getFiniteNumber = (value) => {
  if (value == null || value === "") return null;

  const parsed =
    typeof value === "string"
      ? Number(value.replace(/,/g, ""))
      : Number(value);

  return Number.isFinite(parsed) ? parsed : null;
};

const formatQualityCategory = (points, percentage, maximum) => {
  const pointValue = getFiniteNumber(points) ?? 0;
  const maxValue = getFiniteNumber(maximum);
  const percentageValue =
    getFiniteNumber(percentage) ??
    (maxValue > 0 ? (pointValue / maxValue) * 100 : 0);
  return `${formatNumber(pointValue)} pts · ${formatNumber(percentageValue)}%`;
};

const formatNumber = (value) => {
  const number = getFiniteNumber(value);

  return number == null
    ? "N/A"
    : number.toLocaleString(undefined, {
        maximumFractionDigits: 2,
      });
};

const POINT_CATEGORY_LABELS = {
  productivity: "Productivity / CDQA",
  dataPromotion: "Data promotion",
  quality: "Quality",
  attendance: "Attendance",
  learning: "Learning",
  manager: "Manager",
  supervision: "Supervision",
  delivery: "Delivery",
  adhoc: "Ad-hoc tasks",
};

const getMonthlyPointRows = (record, type) => {
  const isIncentive = type === "incentive";
  const weights = isIncentive
    ? record.pointSetting?.incentivePoints || {}
    : record.pointSetting?.kpiPoints || {};
  const kpiBreakdown = record.kpiBreakdown || {};
  const pointsByCategory = isIncentive
    ? {
        productivity: record.incentiveProductivityPoints,
        dataPromotion: record.incentiveDataPromotionPoints,
        quality: record.incentiveQualityPoints,
        attendance: record.incentiveAttendancePoints,
        supervision: record.incentiveSupervisionPoints,
        delivery: record.incentiveDeliveryPoints,
      }
    : {
        productivity: kpiBreakdown.productivity ?? record.productivityPoints,
        dataPromotion: kpiBreakdown.dataPromotion ?? record.dataPromotionPoints,
        quality: kpiBreakdown.quality ?? record.qualityPoints,
        attendance: kpiBreakdown.attendance ?? record.attendancePoints,
        learning: kpiBreakdown.learning ?? record.learningPoints,
        manager: kpiBreakdown.manager ?? record.managerPoints,
        supervision: kpiBreakdown.supervision ?? record.supervisionPoints,
        delivery: kpiBreakdown.delivery ?? record.deliveryKpiPoints,
        adhoc: kpiBreakdown.adhoc ?? record.adhocTaskPoints,
      };
  const percentagesByCategory = {
    productivity: record.productivityPercentage,
    dataPromotion: record.emailPromotionPercentage,
    quality: record.qualityPercentage,
    attendance: record.attendancePercentage,
    learning: null,
    manager: null,
    supervision: record.supervisionPercentage,
    delivery: record.deliveryPercentage ?? getSmeDeliveryPercentage(record),
    adhoc: null,
  };

  return Object.entries(weights)
    .filter(([, maximum]) => Number(maximum) > 0)
    .map(([key, maximum]) => {
      const points = Number(pointsByCategory[key]) || 0;
      const directPercentage = getFiniteNumber(percentagesByCategory[key]);
      return {
        key,
        label: POINT_CATEGORY_LABELS[key] || key,
        points,
        maximum: Number(maximum),
        percentage: directPercentage ??
          (Number(maximum) > 0 ? (points / Number(maximum)) * 100 : null),
      };
    });
};

const formatCurrency = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);

const formatDateOfJoining = (value) => {
  if (!value) return "Not set";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "Not set"
    : date.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      });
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
  netDaysFallback = null
) => {
  const dailyTarget = getFiniteNumber(record.dailyTarget);

  if (dailyTarget != null) return dailyTarget;

  const monthlyTarget =
    getFiniteNumber(record.monthlyTarget) ??
    monthlyTargetFallback;

  const netDays = getScoreNetDays(record, netDaysFallback);

  return monthlyTarget != null && Number(netDays) > 0
    ? Number(monthlyTarget) / Number(netDays)
    : null;
};

const getAboveTarget = (actual, target) =>
  target == null || target <= 0
    ? null
    : Math.max(Number(actual || 0) - target, 0);

const sumAboveTarget = (employees, field) => {
  const values = employees
    .map((employee) => employee[field])
    .filter((value) => value != null);

  return values.length
    ? values.reduce((total, value) => total + value, 0)
    : null;
};

// ======================================================
// DESIGN SYSTEM
// ======================================================

const cardClass =
  "rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900";

const selectClass =
  "rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:ring-indigo-500/20";

const primaryButton =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50";

const secondaryButton =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700";

// ======================================================
// COMMON COMPONENTS
// ======================================================

function Metric({ label, value, detail, icon, color = "indigo" }) {
  const colors = {
    indigo: "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-300",
    emerald: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300",
    amber: "bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300",
    blue: "bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-300",
  };

  return (
    <div className={`${cardClass} p-5 transition hover:-translate-y-0.5 hover:shadow-md`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
            {label}
          </p>

          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {value}
          </p>

          {detail && (
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {detail}
            </p>
          )}
        </div>

        {icon && (
          <div className={`rounded-xl p-3 ${colors[color] || colors.indigo}`}>
            <span className="text-xl">{icon}</span>
          </div>
        )}
      </div>
    </div>
  );
}

function ProgressBar({ percentage, color = "indigo" }) {
  const width = Math.min(
    Math.max(Number(percentage) || 0, 0),
    100
  );

  const colors = {
    indigo: "bg-indigo-600",
    emerald: "bg-emerald-500",
    amber: "bg-amber-500",
    rose: "bg-rose-500",
  };

  return (
    <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
      <div
        className={`h-full rounded-full transition-all duration-500 ${colors[color] || colors.indigo}`}
        style={{ width: `${width}%` }}
      />
    </div>
  );
}

function StatusBadge({ status }) {
  const styles = {
    Achieved:
      "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
    "In progress":
      "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
    Pending:
      "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
    Missed:
      "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
    Upcoming:
      "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
    "No target":
      "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
    "No data":
      "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
  };

  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${
        styles[status] || styles["No data"]
      }`}
    >
      {status || "No data"}
    </span>
  );
}

function EmployeeAvatar({ employee, size = "h-14 w-14" }) {
  const photo = employee?.profilePhoto;

  const apiOrigin = (
    import.meta.env.VITE_API_URL ||
    "http://192.168.1.142:5000/api"
  ).replace(/\/api\/?$/, "");

  const source = photo
    ? photo.startsWith("http")
      ? photo
      : `${apiOrigin}${photo}`
    : "";

  return (
    <div
      className={`${size} flex shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-indigo-100 font-bold text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300`}
    >
      {source ? (
        <img
          src={source}
          alt={`${employee?.employeeName || employee?.name || "Employee"} profile`}
          className="h-full w-full object-cover"
        />
      ) : (
        <span className="text-xl">
          {(employee?.employeeName || employee?.name || "E")
            .charAt(0)
            .toUpperCase()}
        </span>
      )}
    </div>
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
        : [...values, value]
    );
  };

  return (
    <details className="relative min-w-48">
      <summary
        className={`${selectClass} flex cursor-pointer list-none items-center justify-between gap-3`}
      >
        <span className="truncate">{summary}</span>
        <span>▾</span>
      </summary>

      <div className="absolute left-0 top-full z-30 mt-2 max-h-64 min-w-full w-max max-w-80 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900">
        <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800">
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
            className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-800"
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

function SectionTitle({ title, description, children }) {
  return (
    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
      <div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          {title}
        </h2>
        {description && (
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {description}
          </p>
        )}
      </div>
      {children}
    </div>
  );
}

// ======================================================
// EMPLOYEE MONTHLY PERFORMANCE CARD
// ======================================================

function EmployeePerformanceCard({
  record,
  employee,
  qualityScore,
  configuredTarget,
  month,
  year,
  canViewTeam,
  managerPointDraft,
  setManagerPointDraft,
  learningPointDraft,
  setLearningPointDraft,
  saveManagerPoints,
  scoreActionLoading,
  isFlipped,
  setFlipped,
}) {
  const monthlyTarget =
    getFiniteNumber(record.monthlyTarget) ??
    (!record.isFinalized
      ? getFiniteNumber(configuredTarget?.monthlyTarget)
      : null);

  const netDays = getScoreNetDays(
    record,
    !record.isFinalized
      ? getFiniteNumber(configuredTarget?.netDays)
      : null
  );

  const designation =
    record.designation || employee?.designation || "Designation not set";
  const isResearchKpi = isResearchKpiDesignation(designation);
  const isEmailMarketingKpi = isEmailMarketingDesignation(designation);
  const isSmeKpi =
    String(designation).trim().toLowerCase() ===
    "subject matter expert (sme)";
  const isQualityAnalyst =
    ["Quality Analyst", "Senior Quality Analyst"].includes(
      String(designation).trim(),
    );
  const cardKpiPoints =
    isQualityAnalyst && qualityScore
      ? qualityScore.kpiPoints
      : record.totalScore;
  const cardIncentivePoints =
    isQualityAnalyst && qualityScore
      ? qualityScore.incentivePoints
      : record.finalPoints;
  const qualityComponents = qualityScore?.metrics?.components || {};
  const qualityIncentiveComponents =
    qualityScore?.metrics?.incentiveComponents || {};
  const qualityMetrics = qualityScore?.metrics || {};
  const qualitySnapshot = qualityScore?.formulaSnapshot || {};
  const qualityCategory = (points, percentage, maximum) =>
    formatQualityCategory(points, percentage, maximum);
  const managerPointMaximum =
    Number(record.pointSetting?.kpiPoints?.manager ?? 5);
  const learningPointMaximum =
    Number(record.pointSetting?.kpiPoints?.learning ?? 4);

  const department =
    record.department || employee?.department || "Department not set";

  const completedMonths = getFiniteNumber(
    record.incentiveCompletedMonths
  );

  const completedTenure =
    completedMonths == null
      ? "Not available"
      : `${Math.floor(completedMonths / 12)} years ${
          completedMonths % 12
        } months`;

  const incentiveEligible = record.incentiveEligible === true;

  const detailUrl = `/productivity/employee/${record.employeeId}?month=${month}&year=${year}`;

  const productivityPercentage = getFiniteNumber(
    record.productivityPercentage
  );

  const attendancePercentage = getFiniteNumber(
    record.attendancePercentage
  );

  const pointsPercentage = (points, maximum) => {
    const value = getFiniteNumber(points);
    return value == null
      ? null
      : Math.min(Math.max((value / maximum) * 100, 0), 100);
  };
  const formatPointsPercentage = (points, maximum) => {
    const percentage = pointsPercentage(points, maximum);
    return percentage == null ? "N/A" : `${formatNumber(percentage)}%`;
  };

  const hasTarget = monthlyTarget != null && monthlyTarget > 0;
  return (
    <div className="productivity-flip-container">
      <div
        className={`productivity-flip-inner ${
          isFlipped ? "flipperRotate" : ""
        }`}
      >
        {/* FRONT SIDE */}

        <article
          className={`${cardClass} productivity-flip-face overflow-hidden p-5 transition hover:border-indigo-300 hover:shadow-lg dark:hover:border-indigo-500/50`}
        >
          {/* Employee header */}

          <div className="flex items-start justify-between gap-3">
            <Link
              to={detailUrl}
              className="group flex min-w-0 flex-1 items-center gap-3 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <EmployeeAvatar
                employee={{
                  ...employee,
                  employeeName: record.employeeName,
                }}
              />
            
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-base font-bold text-slate-900 transition group-hover:text-indigo-600 dark:text-white dark:group-hover:text-indigo-300">
                  {record.employeeName}
                </h3>

                <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                  {record.employeeCode || "No ID"} · {department}
                </p>

                <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
                  {designation}
                </p>

                <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-300">
                  View employee details
                  <span className="transition-transform group-hover:translate-x-1">
                    →
                  </span>
                </span>
              </div>
            </Link>


<div
  className={`group relative shrink-0 overflow-hidden rounded-xl border px-4 py-3 text-right shadow-md transition-all duration-500 hover:-translate-y-1 hover:shadow-xl ${
    record.isFinalized
      ? "border-emerald-300/60 bg-gradient-to-br from-emerald-50 via-teal-50 to-cyan-100 shadow-emerald-500/10 dark:border-emerald-500/30 dark:from-emerald-950/60 dark:via-teal-950/40 dark:to-cyan-950/50"
      : "border-indigo-300/60 bg-gradient-to-br from-indigo-50 via-violet-50 to-blue-100 shadow-indigo-500/20 dark:border-indigo-500/30 dark:from-indigo-950/60 dark:via-violet-950/40 dark:to-blue-950/50"
  }`}
>
  {/* Animated gradient background */}
  <div
    className={`absolute inset-0 animate-gradient-flow bg-[length:200%_200%] opacity-70 ${
      record.isFinalized
        ? "bg-gradient-to-r from-emerald-200/40 via-cyan-200/50 to-teal-200/40 dark:from-emerald-500/10 dark:via-cyan-500/20 dark:to-teal-500/10"
        : "bg-gradient-to-r from-indigo-200/50 via-purple-200/50 to-blue-200/50 dark:from-indigo-500/15 dark:via-purple-500/20 dark:to-blue-500/15"
    }`}
  />

  {/* Flashing light effect */}
  <div className="pointer-events-none absolute -inset-y-10 -left-1/2 w-1/3 rotate-12 bg-white/50 blur-xl transition-all duration-1000 group-hover:left-[130%] dark:bg-white/10" />

  {/* Animated glow */}
  <div
    className={`absolute inset-0 rounded-xl animate-pulse opacity-20 ${
      record.isFinalized
        ? "bg-emerald-400"
        : "bg-indigo-400"
    }`}
  />

  {/* Content */}
  <div className="relative z-10">
    <p
      className={`text-[10px] font-extrabold uppercase tracking-[0.16em] ${
        record.isFinalized
          ? "text-emerald-700 dark:text-emerald-300"
          : "text-indigo-700 dark:text-indigo-300"
      }`}
    >
      ✦ KPI Final Points
    </p>

    <p
      className={`mt-1 text-3xl font-black tracking-tight tabular-nums ${
        record.isFinalized
          ? "text-emerald-700 dark:text-emerald-200"
          : "text-indigo-700 dark:text-indigo-200"
      }`}
    >
      {formatNumber(cardKpiPoints)}
    </p>

    <p className="mt-1 text-[10px] font-bold text-slate-600 dark:text-slate-300">
      Incentive Final Points: {formatNumber(cardIncentivePoints)}
    </p>

    <div className="mt-1 flex items-center justify-end gap-1.5">
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          record.isFinalized
            ? "animate-pulse bg-emerald-500"
            : "animate-ping bg-indigo-500"
        }`}
      />
      <p className="text-[10px] font-bold text-slate-600 dark:text-slate-300">
        {record.isFinalized ? "Archived" : "Live"}
      </p>
    </div>
  </div>
          </div>

          </div>

          {/* DOJ and tenure */}

          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 rounded-xl bg-slate-50 px-3 py-2.5 text-xs dark:bg-slate-800/70">
            <span className="text-slate-500 dark:text-slate-400">
              DOJ:{" "}
              <strong className="text-slate-800 dark:text-slate-200">
                {formatDateOfJoining(record.dateOfJoining)}
              </strong>
            </span>

            <span className="text-slate-500 dark:text-slate-400">
              Tenure:{" "}
              <strong className="text-slate-800 dark:text-slate-200">
                {record.tenureYears == null
                  ? "Not available"
                  : `${record.tenureYears}y ${record.tenureMonths || 0}m`}
              </strong>
            </span>
          </div>

          {/* Main performance metrics */}

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[
              {
                label: "Monthly target",
                value: formatNumber(monthlyTarget),
              },
              ...(isEmailMarketingKpi
                ? [
                    {
                      label: "Email Promotion target",
                      value: formatNumber(
                        record.emailPromotionTarget ??
                          configuredTarget?.emailPromotionTarget,
                      ),
                    },
                    {
                      label: "Email Promotions",
                      value: formatNumber(record.emailPromotionCount),
                    },
                    {
                      label: "Email Promotion",
                      value:
                        record.emailPromotionPercentage == null
                          ? "N/A"
                          : `${formatNumber(record.emailPromotionPercentage)}%`,
                    },
                  ]
                : []),
              {
                label: "Net working days",
                value: formatNumber(netDays),
              },
              {
                label: "Attendance",
                value:
                  attendancePercentage == null
                    ? "N/A"
                    : `${formatNumber(attendancePercentage)}%`,
              },
              ...(isQualityAnalyst && qualityScore
                ? [
                    {
                      label: "Delivery KPI",
                      value: qualityCategory(
                        qualityComponents.delivery,
                        qualityMetrics.deliveryPercentage,
                        qualitySnapshot.kpiDeliveryPoints,
                      ),
                    },
                    {
                      label: "Accuracy KPI",
                      value: qualityCategory(
                        qualityComponents.accuracy,
                        qualityMetrics.scoredAccuracyPercentage,
                        qualitySnapshot.kpiAccuracyPoints,
                      ),
                    },
                    ...(isQualityAnalyst
                      ? [
                          {
                            label: "Client escalation KPI",
                            value: qualityCategory(
                              qualityComponents.clientEscalation,
                              qualitySnapshot.kpiEscalationPoints
                                ? (qualityComponents.clientEscalation /
                                    qualitySnapshot.kpiEscalationPoints) *
                                    100
                                : 0,
                              qualitySnapshot.kpiEscalationPoints,
                            ),
                          },
                        ]
                      : []),
                    {
                      label: "Ad-hoc KPI",
                      value: qualityCategory(
                        qualityComponents.adHocTasks,
                        qualityMetrics.adhocPercentage,
                        qualitySnapshot.kpiAdHocPoints,
                      ),
                    },
                    {
                      label:
                        String(designation).trim() === "Senior Quality Analyst"
                          ? "Error rate KPI"
                          : "Quality operational impact KPI",
                      value: qualityCategory(
                        String(designation).trim() === "Senior Quality Analyst"
                          ? qualityComponents.errorRate
                          : qualityComponents.qualityOperationalImpact,
                        String(designation).trim() === "Senior Quality Analyst"
                          ? qualityMetrics.auditedLeads
                            ? Math.max(
                                0,
                                100 -
                                  (qualityMetrics.confirmedErrors /
                                    qualityMetrics.auditedLeads) *
                                    100,
                              )
                            : 0
                          : 100,
                        String(designation).trim() === "Senior Quality Analyst"
                          ? qualitySnapshot.kpiErrorRatePoints
                          : qualitySnapshot.kpiQualityOperationalImpactPoints,
                      ),
                    },
                    {
                      label:
                        String(designation).trim() === "Senior Quality Analyst"
                          ? "Team morale KPI"
                          : "RA feedback KPI",
                      value: qualityCategory(
                        String(designation).trim() === "Senior Quality Analyst"
                          ? qualityComponents.teamMorale
                          : qualityComponents.raFeedback,
                        String(designation).trim() === "Senior Quality Analyst"
                          ? 100
                          : qualityScore.metrics?.feedbackKpi?.maxPoints
                            ? (qualityScore.metrics.feedbackKpi.points /
                                qualityScore.metrics.feedbackKpi.maxPoints) *
                              100
                            : 0,
                        String(designation).trim() === "Senior Quality Analyst"
                          ? qualitySnapshot.kpiTeamMoralePoints
                          : qualitySnapshot.kpiRaFeedbackPoints,
                      ),
                    },
                    {
                      label: "Learning KPI",
                      value: qualityCategory(
                        qualityComponents.learning,
                        qualityMetrics.learningPercentage ?? 100,
                        qualitySnapshot.kpiLearningPoints,
                      ),
                    },
                    {
                      label: "Attendance KPI",
                      value: qualityCategory(
                        qualityComponents.attendance,
                        qualityMetrics.attendancePercentage,
                        qualitySnapshot.kpiAttendancePoints,
                      ),
                    },
                    {
                      label: "Manager KPI",
                      value: qualityCategory(
                        qualityComponents.manager,
                        100,
                        qualitySnapshot.kpiManagerPoints,
                      ),
                    },
                    {
                      label: "Incentive delivery",
                      value: qualityCategory(
                        qualityIncentiveComponents.delivery,
                        qualityMetrics.deliveryPercentage,
                        qualitySnapshot.incentiveDeliveryPoints,
                      ),
                    },
                    {
                      label: "Incentive accuracy",
                      value: qualityCategory(
                        qualityIncentiveComponents.accuracy,
                        qualityMetrics.scoredAccuracyPercentage,
                        qualitySnapshot.incentiveAccuracyPoints,
                      ),
                    },
                    ...(isQualityAnalyst
                      ? [
                          {
                            label: "Incentive client escalation",
                            value: qualityCategory(
                              qualityIncentiveComponents.clientEscalation,
                              qualitySnapshot.incentiveEscalationPoints
                                ? (qualityIncentiveComponents.clientEscalation /
                                    qualitySnapshot.incentiveEscalationPoints) *
                                    100
                                : 0,
                              qualitySnapshot.incentiveEscalationPoints,
                            ),
                          },
                        ]
                      : []),
                    {
                      label: "Incentive ad-hoc",
                      value: qualityCategory(
                        qualityIncentiveComponents.adHocTasks,
                        qualityMetrics.adhocPercentage,
                        qualitySnapshot.incentiveAdHocPoints,
                      ),
                    },
                    {
                      label: "Incentive file auditing",
                      value: qualityCategory(
                        qualityIncentiveComponents.fileAuditing,
                        qualityMetrics.auditPercentage,
                        qualitySnapshot.incentiveAuditPoints,
                      ),
                    },
                    {
                      label: "Incentive attendance",
                      value: qualityCategory(
                        qualityIncentiveComponents.attendance,
                        qualityMetrics.attendancePercentage,
                        qualitySnapshot.incentiveAttendancePoints,
                      ),
                    },
                  ]
                : []),
              ...(isSmeKpi
                ? [
                    {
                      label: "Supervision",
                      value:
                        record.supervisionPercentage == null
                          ? "N/A"
                          : `${formatNumber(record.supervisionPercentage)}%`,
                    },
                    {
                      label: "Deliveries",
                      value:
                        getSmeDeliveryPercentage(record) == null
                          ? "N/A"
                          : `${formatNumber(record.deliveryKpiPoints)} / 6 KPI points · ${formatNumber(record.deliveryOnTimeCount)} / ${formatNumber(record.deliveryTaskCount)} by 12:00 AM IST`,
                    },
                    {
                      label: "Ad-hoc tasks",
                      value: formatPointsPercentage(record.adhocTaskPoints, 8),
                    },
                  ]
                : []),
              ...(isResearchKpi
                ? [
                    {
                      label: "Learning points",
                      value: formatNumber(record.learningPoints ?? 0),
                    },
                  ]
                : []),
              {
                label: "Manager points",
                value: formatNumber(record.managerPoints ?? 0),
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-slate-100 bg-white p-3 dark:border-slate-700 dark:bg-slate-800/60"
              >
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {item.label}
                </p>
                <p className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                  {item.value}
                </p>
              </div>
            ))}
          </div>

          {!canViewTeam && (
            <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-indigo-100 bg-indigo-50/70 px-4 py-3 dark:border-indigo-500/20 dark:bg-indigo-500/10">
              <div>
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Monthly incentive
                </p>
                <p className="mt-1 text-xl font-bold text-indigo-700 dark:text-indigo-300">
                  {record.incentiveAmount == null
                    ? "Pending"
                    : formatCurrency(record.incentiveAmount)}
                </p>
              </div>
              <span
                className={`rounded-full px-3 py-1.5 text-xs font-bold ${
                  incentiveEligible
                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                    : "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
                }`}
              >
                {record.incentiveEligibilityStatus ||
                  (incentiveEligible ? "Eligible" : "Not eligible")}
              </span>
            </div>
          )}

          {/* Productivity progress */}

          <div className="mt-5 space-y-4">
            <div>
              <div className="mb-2 flex justify-between text-xs">
                <span className="font-medium text-slate-600 dark:text-slate-300">
                  Productivity progress
                </span>
                <strong className="text-slate-900 dark:text-white">
                  {productivityPercentage == null
                    ? "No target"
                    : `${formatNumber(productivityPercentage)}%`}
                </strong>
              </div>

              <ProgressBar
                percentage={productivityPercentage}
                color="indigo"
              />
            </div>

            <div>
              <div className="mb-2 flex justify-between text-xs">
                <span className="font-medium text-slate-600 dark:text-slate-300">
                  Attendance progress
                </span>
                <strong className="text-slate-900 dark:text-white">
                  {attendancePercentage == null
                    ? "N/A"
                    : `${formatNumber(attendancePercentage)}%`}
                </strong>
              </div>

              <ProgressBar
                percentage={attendancePercentage}
                color="emerald"
              />
            </div>
          </div>

          {!hasTarget && (
            <div className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
              Monthly target is not configured for this employee.
            </div>
          )}

          {/* Manager points */}

          {canViewTeam && record.isFinalized && (
            <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                {isResearchKpi || isSmeKpi || isEmailMarketingKpi
                  ? `Manager points (max ${managerPointMaximum})`
                  : "Manager points"}
                <input
                  className={`${selectClass} w-32`}
                  type="number"
                  min="0"
                  max={managerPointMaximum}
                  step="0.01"
                  value={
                    managerPointDraft[record._id] ??
                    record.managerPoints ??
                    0
                  }
                  onChange={(event) =>
                    setManagerPointDraft((current) => ({
                      ...current,
                      [record._id]: event.target.value,
                    }))
                  }
                />
              </label>
              {isResearchKpi && (
                <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Learning points (max {learningPointMaximum})
                  <input
                    className={`${selectClass} w-32`}
                    type="number"
                    min="0"
                    max={learningPointMaximum}
                    step="0.01"
                    value={
                      learningPointDraft[record._id] ??
                      record.learningPoints ??
                      0
                    }
                    onChange={(event) =>
                      setLearningPointDraft((current) => ({
                        ...current,
                        [record._id]: event.target.value,
                      }))
                    }
                  />
                </label>
              )}

              <button
                type="button"
                onClick={() => saveManagerPoints(record)}
                disabled={scoreActionLoading}
                className={secondaryButton}
              >
                Save points
              </button>
            </div>
          )}

          {/* Footer actions */}

          <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-3">
              <Link
                to={detailUrl}
                className="text-sm font-semibold text-indigo-600 hover:underline dark:text-indigo-300"
              >
                Open full details →
              </Link>
              {canViewTeam && isSmeKpi && (
                <Link
                  to={`/productivity/sme?employeeId=${record.employeeId}`}
                  className="text-sm font-semibold text-emerald-700 hover:underline dark:text-emerald-300"
                >
                  SME tasks →
                </Link>
              )}
            </div>

            <button
              type="button"
              onClick={() => setFlipped(true)}
              className="rounded-lg bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100 dark:bg-indigo-500/10 dark:text-indigo-300 dark:hover:bg-indigo-500/20"
            >
              Incentive details ↗
            </button>
          </div>
        </article>

        {/* BACK SIDE: INCENTIVE */}

        <article
          className={`${cardClass} productivity-flip-face productivity-flip-back overflow-hidden p-5`}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                Monthly Incentive
              </h3>

              <p className="mt-1 text-sm font-semibold text-slate-700 dark:text-slate-200">
                {record.employeeName}
              </p>

              <p className="mt-1 text-xs text-slate-500">
                {record.employeeCode || "No ID"} · {designation}
              </p>
            </div>

            <span
              className={`rounded-full px-3 py-1 text-xs font-bold ${
                incentiveEligible
                  ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                  : "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
              }`}
            >
              {record.incentiveEligibilityStatus ||
                (incentiveEligible ? "Eligible" : "Not Eligible")}
            </span>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3">
            {[
              ["Employee ID", record.employeeCode || "No ID"],
              ["Designation", designation],
              ["Date of Joining", formatDateOfJoining(record.dateOfJoining)],
              ["Completed tenure", completedTenure],
              ["Monthly incentive", formatCurrency(record.monthlyIncentive)],
              ...(isEmailMarketingKpi
                ? [
                    [
                      "Email Promotion",
                      record.emailPromotionPercentage == null
                        ? "N/A"
                        : `${formatNumber(record.emailPromotionPercentage)}%`,
                    ],
                  ]
                : []),
              ...(isSmeKpi
                ? [
                    [
                      "Supervision",
                      record.supervisionPercentage == null
                        ? "N/A"
                        : `${formatNumber(record.supervisionPercentage)}% (${formatNumber(record.incentiveSupervisionPoints)} / 16 points)`,
                    ],
                    [
                      "Deliveries",
                      `${getSmeDeliveryPercentage(record) == null ? "N/A" : `${formatNumber(getSmeDeliveryPercentage(record))}%`} (${formatNumber(record.incentiveDeliveryPoints)} / 8 points) · ${formatNumber(record.deliveryOnTimeCount)} / ${formatNumber(record.deliveryTaskCount)} by 12:00 AM IST`,
                    ],
                  ]
                : []),
              [
                "Attendance",
                attendancePercentage == null
                  ? "N/A"
                  : `${formatNumber(attendancePercentage)}%`,
              ],
              ...(isQualityAnalyst && qualityScore
                ? [
                    ["Quality KPI", `${formatNumber(qualityScore.kpiPoints)} / 100`],
                    ["Quality incentive KPI", `${formatNumber(qualityScore.incentivePoints)} / 100`],
                    [
                      "Incentive delivery",
                      qualityCategory(
                        qualityIncentiveComponents.delivery,
                        qualityMetrics.deliveryPercentage,
                        qualitySnapshot.incentiveDeliveryPoints,
                      ),
                    ],
                    [
                      "Incentive accuracy",
                      qualityCategory(
                        qualityIncentiveComponents.accuracy,
                        qualityMetrics.scoredAccuracyPercentage,
                        qualitySnapshot.incentiveAccuracyPoints,
                      ),
                    ],
                    [
                      "Incentive ad-hoc",
                      qualityCategory(
                        qualityIncentiveComponents.adHocTasks,
                        qualityMetrics.adhocPercentage,
                        qualitySnapshot.incentiveAdHocPoints,
                      ),
                    ],
                    [
                      "Incentive file auditing",
                      qualityCategory(
                        qualityIncentiveComponents.fileAuditing,
                        qualityMetrics.auditPercentage,
                        qualitySnapshot.incentiveAuditPoints,
                      ),
                    ],
                    [
                      "Incentive attendance",
                      qualityCategory(
                        qualityIncentiveComponents.attendance,
                        qualityMetrics.attendancePercentage,
                        qualitySnapshot.incentiveAttendancePoints,
                      ),
                    ],
                    ["Quality incentive amount", formatCurrency(qualityScore.incentiveAmount)],
                  ]
                : []),
              [
                "Incentive final points",
                formatNumber(
                  isQualityAnalyst && qualityScore
                    ? qualityScore.incentivePoints
                    : record.finalPoints,
                ),
              ],
              [
                "Minimum required points",
                formatNumber(record.incentiveThreshold ?? 79.99),
              ],
            ].map(([label, value]) => (
              <div
                key={label}
                className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800"
              >
                <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                  {label}
                </p>
                <p className="mt-1 break-words text-sm font-bold text-slate-900 dark:text-white">
                  {value}
                </p>
              </div>
            ))}
          </div>

          {!incentiveEligible && (
            <p className="mt-4 rounded-xl bg-amber-50 px-3 py-3 text-xs font-medium text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
              {record.incentiveEligibilityReason ||
                "This employee does not qualify for the monthly incentive."}
            </p>
          )}

          <div className="mt-5 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-700 p-5 text-center text-white shadow-lg">
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-100">
              Calculated incentive
            </p>

            <p className="mt-2 text-3xl font-bold">
              {formatCurrency(record.incentiveAmount)}
            </p>

            <p className="mt-2 text-xs text-indigo-100">
              Incentive month:{" "}
              {record.incentiveMonth ||
                `${year}-${String(month).padStart(2, "0")}`}
            </p>
          </div>

          <div className="mt-5 flex justify-between border-t border-slate-100 pt-4 dark:border-slate-800">
            <Link
              to={detailUrl}
              className="text-sm font-semibold text-indigo-600 hover:underline dark:text-indigo-300"
            >
              Employee details →
            </Link>

            <button
              type="button"
              onClick={() => setFlipped(false)}
              className={secondaryButton}
            >
              ← Back to performance
            </button>
          </div>
        </article>
      </div>
    </div>
  );
}

// ======================================================
// PRODUCTIVITY DASHBOARD
// ======================================================

export function ProductivityDashboard() {
  const { user } = useSelector((state) => state.auth);
  const [searchParams] = useSearchParams();

  const currentShift = useCurrentIstShift();
  const defaults = useMemo(getIstMonthYear, []);

  const [followsCurrentShift, setFollowsCurrentShift] = useState(
    !searchParams.get("month") && !searchParams.get("year")
  );

  const [month, setMonth] = useState(
    Number(searchParams.get("month")) || defaults.month
  );

  const [year, setYear] = useState(
    Number(searchParams.get("year")) || defaults.year
  );

  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState(() => {
    const values =
      searchParams.get("employeeIds") ||
      searchParams.get("employeeId") ||
      "";

    return values.split(",").filter(Boolean);
  });

  const [selectedDepartments, setSelectedDepartments] = useState([]);
  const [departmentDefaultInitialized, setDepartmentDefaultInitialized] =
    useState(false);

  const [selectedDesignationGroup, setSelectedDesignationGroup] = useState(
    DESIGNATION_GROUPS[0].id
  );

  const [employees, setEmployees] = useState([]);
  const [targetRows, setTargetRows] = useState([]);
  const [scoreReport, setScoreReport] = useState(null);
  const [scoreHistory, setScoreHistory] = useState([]);
  const [qualitySummary, setQualitySummary] = useState([]);
  const [qualitySummaryError, setQualitySummaryError] = useState("");
  const [qualitySummaryLoading, setQualitySummaryLoading] = useState(true);
  const [qualityKpiRows, setQualityKpiRows] = useState([]);
  const [qualityKpiError, setQualityKpiError] = useState("");
  const [qualityKpiLoading, setQualityKpiLoading] = useState(false);

  const [scoreLoading, setScoreLoading] = useState(true);
  const [scoreError, setScoreError] = useState("");
  const [scoreActionLoading, setScoreActionLoading] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);

  const [dashboardTab, setDashboardTab] = useState("performance");
  const [monthlyView, setMonthlyView] = useState("cards");

  const [flippedScoreCards, setFlippedScoreCards] = useState({});
  const [managerPointDraft, setManagerPointDraft] = useState({});
  const [learningPointDraft, setLearningPointDraft] = useState({});

  const [scoreRefreshKey, setScoreRefreshKey] = useState(0);

  const canViewTeam = can(user, "productivity", "team");
  const canEditTargets = can(user, "productivity", "edit");
  const canViewQualityConsole = can(user, "qualityConsole", "view");
  const isAdminUser =
    String(user?.role?.name || "").toLowerCase() === "admin";
  const canViewQualityManagement = isAdminUser ||
    can(user, "qualityManagement", "team");
  const isQualityDepartmentSelected = selectedDepartments.includes(
    "Quality & Performance",
  );

  useEffect(() => {
    if (!canViewQualityConsole) {
      setQualitySummary([]);
      setQualitySummaryLoading(false);
      return undefined;
    }

    let active = true;
    setQualitySummaryLoading(true);
    setQualitySummaryError("");

    getQualityConsoleStatusSummaryApi()
      .then((result) => {
        if (active) setQualitySummary(result);
      })
      .catch((error) => {
        if (active) {
          setQualitySummaryError(
            error.response?.data?.message ||
              error.message ||
              "Could not load CDQA quality percentages.",
          );
        }
      })
      .finally(() => {
        if (active) setQualitySummaryLoading(false);
      });

    return () => {
      active = false;
    };
  }, [canViewQualityConsole]);

  useEffect(() => {
    if (!isQualityDepartmentSelected || !canViewQualityManagement) {
      setQualityKpiRows([]);
      setQualityKpiError("");
      setQualityKpiLoading(false);
      return undefined;
    }

    let active = true;
    setQualityKpiLoading(true);
    setQualityKpiError("");
    getQualityMonthlyScores({ month, year })
      .then((rows) => {
        if (active) setQualityKpiRows(rows);
      })
      .catch((error) => {
        if (active) {
          setQualityKpiError(
            error.response?.data?.message ||
              error.message ||
              "Could not load Quality Analyst KPI information.",
          );
        }
      })
      .finally(() => {
        if (active) setQualityKpiLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    canViewQualityManagement,
    isQualityDepartmentSelected,
    month,
    year,
  ]);

  const selectedEmployeeId =
    canViewTeam && selectedEmployeeIds.length === 1
      ? selectedEmployeeIds[0]
      : "";

  // Follow current IST shift.

  useEffect(() => {
    if (!followsCurrentShift) return;

    const [nextYear, nextMonth] = currentShift.date
      .split("-")
      .map(Number);

    setYear((current) =>
      current === nextYear ? current : nextYear
    );

    setMonth((current) =>
      current === nextMonth ? current : nextMonth
    );
  }, [followsCurrentShift, currentShift.date]);

  // Employee list.

  useEffect(() => {
    if (!canViewTeam) return undefined;

    let active = true;

    getProductivityEmployees()
      .then((result) => {
        if (active) setEmployees(result);
      })
      .catch((error) => {
        if (active) {
          setScoreError(
            error.response?.data?.message || error.message
          );
        }
      });

    return () => {
      active = false;
    };
  }, [canViewTeam]);

  useEffect(() => {
    if (
      !canViewTeam ||
      isAdminUser ||
      departmentDefaultInitialized ||
      !employees.length
    ) {
      return;
    }

    const departmentCounts = new Map();
    for (const employee of employees) {
      const department = String(employee.department || "").trim();
      if (department) {
        departmentCounts.set(
          department,
          (departmentCounts.get(department) || 0) + 1,
        );
      }
    }
    const defaultDepartment = [...departmentCounts.entries()].sort(
      ([departmentA, countA], [departmentB, countB]) =>
        countB - countA || departmentA.localeCompare(departmentB),
    )[0]?.[0];
    if (defaultDepartment) setSelectedDepartments([defaultDepartment]);
    setDepartmentDefaultInitialized(true);
  }, [
    canViewTeam,
    departmentDefaultInitialized,
    employees,
    isAdminUser,
  ]);

  // Monthly scores, history and targets.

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
      ...(selectedEmployeeId
        ? { employeeId: selectedEmployeeId }
        : {}),
    };

    Promise.all([
      recalculateMonthlyProductivityScores(params),

      getMonthlyProductivityScoreHistory({
        year,
        ...(selectedEmployeeId
          ? { employeeId: selectedEmployeeId }
          : {}),
      }),

      getProductivityTargets(params),
    ])
      .then(([scores, history, targets]) => {
        if (!active) return;

        setScoreReport(scores);
        setScoreHistory(history.records || []);
        setTargetRows(targets);
      })
      .catch((error) => {
        if (active) {
          setScoreError(
            error.response?.data?.message || error.message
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
    canViewTeam,
    currentShift.date,
    currentShift.active,
    scoreRefreshKey,
  ]);

  const chooseMonth = (value) => {
    setFollowsCurrentShift(false);
    setMonth(Number(value));
  };

  const chooseYear = (value) => {
    setFollowsCurrentShift(false);
    setYear(Number(value));
  };
  const chooseDepartments = (values) => {
    setSelectedDepartments(values);
    setDepartmentDefaultInitialized(true);
  };

  // Memoized lookups.

  const scoreRows = scoreReport?.employeeRows || [];

  const employeesById = useMemo(
    () =>
      new Map(
        employees.map((employee) => [
          String(employee._id),
          employee,
        ])
      ),
    [employees]
  );

  const targetsByEmployeeId = useMemo(
    () =>
      new Map(
        targetRows.map((target) => [
          String(target.employeeId),
          target,
        ])
      ),
    [targetRows]
  );

  const overallQualityByEmployeeId = useMemo(
    () =>
      new Map(
        qualitySummary.map((summary) => [
          String(summary.employeeId),
          summary.overallQualityPercentage,
        ]),
      ),
    [qualitySummary],
  );

  const filteredQualityKpiRows = useMemo(
    () =>
      qualityKpiRows.filter((row) =>
        !selectedEmployeeIds.length ||
        selectedEmployeeIds.includes(String(row.employeeId?._id || row.employeeId)),
      ),
    [qualityKpiRows, selectedEmployeeIds],
  );
  const qualityScoreByEmployeeId = useMemo(
    () =>
      new Map(
        qualityKpiRows.map((row) => [
          String(row.employeeId?._id || row.employeeId),
          row,
        ]),
      ),
    [qualityKpiRows],
  );

  const activeDesignationGroup = DESIGNATION_GROUPS.find(
    (group) => group.id === selectedDesignationGroup
  );
  const availableDesignationGroups = useMemo(() => {
    const departmentEmployees = employees.filter((employee) => {
      const matchesDepartment =
        !selectedDepartments.length ||
        selectedDepartments.includes(String(employee.department || "").trim());
      const matchesEmployee =
        !selectedEmployeeIds.length ||
        selectedEmployeeIds.includes(String(employee._id));
      return matchesDepartment && matchesEmployee;
    });
    return DESIGNATION_GROUPS.filter(
      (group) =>
        group.id === "all" ||
        departmentEmployees.some((employee) =>
          matchesDesignation(employee.designation, group),
        ),
    );
  }, [employees, selectedDepartments, selectedEmployeeIds]);

  useEffect(() => {
    if (
      !availableDesignationGroups.some(
        (group) => group.id === selectedDesignationGroup,
      )
    ) {
      setSelectedDesignationGroup("all");
    }
  }, [availableDesignationGroups, selectedDesignationGroup]);

  const matchesOrganizationFilters = (record) => {
    const ownId = String(user?._id || user?.id);

    if (
      !canViewTeam &&
      String(record.employeeId) !== ownId
    ) {
      return false;
    }

    const employee =
      employeesById.get(String(record.employeeId)) ||
      (String(record.employeeId) === ownId ? user : null);

    const department =
      record.department || employee?.department || "";

    return (
      (!canViewTeam ||
        !selectedEmployeeIds.length ||
        selectedEmployeeIds.includes(String(record.employeeId))) &&
      (!canViewTeam ||
        !selectedDepartments.length ||
        selectedDepartments.includes(department))
    );
  };

  const matchesDesignationGroup = (record) => {
    const employee = employeesById.get(
      String(record.employeeId)
    );

    const designation = String(
      record.designation || employee?.designation || ""
    )
      .trim()
      .toLowerCase();

    return activeDesignationGroup
      ? matchesDesignation(designation, activeDesignationGroup)
      : true;
  };

  const rowsMatchingOrganizationFilters = useMemo(
    () => scoreRows.filter(matchesOrganizationFilters),
    [
      scoreRows,
      canViewTeam,
      selectedEmployeeIds,
      selectedDepartments,
      employeesById,
      user,
    ]
  );

  const filteredScoreRows = useMemo(
    () =>
      canViewTeam
        ? rowsMatchingOrganizationFilters.filter(
            matchesDesignationGroup
          )
        : rowsMatchingOrganizationFilters,
    [
      canViewTeam,
      rowsMatchingOrganizationFilters,
      selectedDesignationGroup,
      employeesById,
    ]
  );

  const filteredScoreHistory = useMemo(
    () =>
      scoreHistory.filter(
        (record) =>
          matchesOrganizationFilters(record) &&
          (!canViewTeam || matchesDesignationGroup(record))
      ),
    [
      scoreHistory,
      canViewTeam,
      selectedEmployeeIds,
      selectedDepartments,
      selectedDesignationGroup,
      employeesById,
      user,
    ]
  );

  const designationGroupCounts = useMemo(
    () =>
      new Map(
        DESIGNATION_GROUPS.map((group) => [
          group.id,
          rowsMatchingOrganizationFilters.filter((record) => {
            const employee = employeesById.get(
              String(record.employeeId)
            );

            const designation = String(
              record.designation || employee?.designation || ""
            )
              .trim()
              .toLowerCase();

            return matchesDesignation(designation, group);
          }).length,
        ])
      ),
    [rowsMatchingOrganizationFilters, employeesById]
  );

  // Overview metrics.

  const overview = useMemo(() => {
    const rows = filteredScoreRows;

    const validProductivity = rows
      .map((row) => getFiniteNumber(row.productivityPercentage))
      .filter((value) => value != null);

    const averageProductivity = validProductivity.length
      ? validProductivity.reduce((sum, value) => sum + value, 0) /
        validProductivity.length
      : 0;

    const achieved = rows.filter(
      (row) =>
        getFiniteNumber(row.productivityPercentage) != null &&
        getFiniteNumber(row.productivityPercentage) >= 100
    ).length;

    const incentiveTotal = rows.reduce(
      (sum, row) => sum + (Number(row.incentiveAmount) || 0),
      0
    );

    return {
      totalEmployees: rows.length,
      averageProductivity,
      achieved,
      incentiveTotal,
    };
  }, [filteredScoreRows]);

  const isSelectedMonthComplete = (() => {
    const [currentYear, currentMonth] = currentShift.date
      .split("-")
      .map(Number);

    return (
      year * 12 + month <
      currentYear * 12 + currentMonth
    );
  })();

  const canFinalizeFilteredScores =
    selectedEmployeeIds.length === 1 &&
    filteredScoreRows.some((row) => !row.isFinalized);

  // Archive scores.

  const archiveScores = async () => {
    if (!isSelectedMonthComplete) return;

    const message = selectedEmployeeId
      ? "Archive this employee's monthly score?"
      : "Archive all visible employees' monthly scores?";

    if (!window.confirm(message)) return;

    setScoreActionLoading(true);
    setScoreError("");

    try {
      await archiveMonthlyProductivityScores({
        month,
        year,
        ...(selectedEmployeeId
          ? { employeeId: selectedEmployeeId }
          : {}),
      });

      setScoreRefreshKey((current) => current + 1);
    } catch (error) {
      setScoreError(
        error.response?.data?.message || error.message
      );
    } finally {
      setScoreActionLoading(false);
    }
  };

  // Save manager points.

  const saveManagerPoints = async (record) => {
    const isResearchKpi = isResearchKpiDesignation(record.designation);
    const managerPointMaximum =
      Number(record.pointSetting?.kpiPoints?.manager) || 0;
    const learningPointMaximum =
      Number(record.pointSetting?.kpiPoints?.learning) || 0;
    const managerPoints = Number(
      managerPointDraft[record._id] ??
        record.managerPoints ??
        0
    );
    const learningPoints = Number(
      learningPointDraft[record._id] ??
        record.learningPoints ??
        0
    );

    if (
      !Number.isFinite(managerPoints) ||
      managerPoints < 0 ||
      managerPoints > managerPointMaximum ||
      (isResearchKpi &&
        (!Number.isFinite(learningPoints) ||
          learningPoints < 0 ||
          learningPoints > learningPointMaximum))
    ) {
      setScoreError(
        isResearchKpi
          ? `Research and Lead Generation points cannot exceed ${managerPointMaximum} manager points or ${learningPointMaximum} learning points.`
          : `Manager points must be between 0 and ${managerPointMaximum}.`
      );
      return;
    }

    setScoreActionLoading(true);
    setScoreError("");

    try {
      await updateMonthlyManagerPoints(
        record._id,
        managerPoints,
        isResearchKpi ? learningPoints : undefined
      );

      setScoreRefreshKey((current) => current + 1);
    } catch (error) {
      setScoreError(
        error.response?.data?.message || error.message
      );
    } finally {
      setScoreActionLoading(false);
    }
  };

  const getExportParams = () => ({
    month,
    year,
    ...(canViewTeam && selectedEmployeeIds.length
      ? { employeeIds: selectedEmployeeIds.join(",") }
      : {}),
    ...(canViewTeam && selectedDepartments.length
      ? { departments: selectedDepartments.join(",") }
      : {}),
    ...(activeDesignationGroup
      ? { designations: activeDesignationGroup.designations.join(",") }
      : {}),
  });

  const downloadWorkbook = async (exporter, reportName) => {
    setExportLoading(true);
    setScoreError("");

    try {
      const blob = await exporter(getExportParams());

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download = `${reportName}_${year}_${String(month).padStart(2, "0")}.xlsx`;

      document.body.appendChild(link);
      link.click();
      link.remove();

      window.setTimeout(
        () => URL.revokeObjectURL(url),
        1000
      );
    } catch (error) {
      setScoreError(
        error.response?.data?.message || error.message
      );
    } finally {
      setExportLoading(false);
    }
  };

  const downloadProductivityWorkbook = () =>
    downloadWorkbook(exportProductivityReport, "Productivity");
  const downloadKpiWorkbook = () =>
    downloadWorkbook(exportProductivityKpiReport, "KPI");
  const downloadIncentiveWorkbook = () =>
    downloadWorkbook(exportProductivityIncentiveReport, "Incentive");

  const employeeOptions = employees.map((employee) => ({
    value: String(employee._id),
    label: `${
      employee.name || employee.username || employee.email
    }${
      employee.employeeCode
        ? ` - ${employee.employeeCode}`
        : ""
    }`,
  }));

  const departmentOptions = DEPARTMENTS.map((department) => ({
    value: department,
    label: department,
  }));

  const monthLabel = new Date(
    Date.UTC(year, month - 1, 1)
  ).toLocaleString("en", {
    month: "long",
    timeZone: "UTC",
  });

  return (
    <main className="min-h-screen space-y-6  sm:p-5 dark:bg-slate-950">
      {/* HEADER */}

      <header className={`${cardClass} overflow-hidden`}>
        <div className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center sm:p-6">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-lg bg-indigo-100 px-2.5 py-1 text-xs font-bold uppercase tracking-wider text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                Productivity
              </span>

              <span className="rounded-full bg-emerald-100 px-2 py-1 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                IST Shift
              </span>
            </div>

            <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
              Employee Productivity
            </h1>

            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Monitor monthly performance, employee scores and incentives.
            </p>

            <p className="mt-2 text-xs text-slate-400">
              Shift window: 6:30 PM to 5:00 AM IST
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={downloadKpiWorkbook}
              disabled={exportLoading}
              className={secondaryButton}
            >
              {exportLoading ? "Preparing..." : "↓ KPI report"}
            </button>
            <button
              type="button"
              onClick={downloadIncentiveWorkbook}
              disabled={exportLoading}
              className={secondaryButton}
            >
              {exportLoading ? "Preparing..." : "↓ Incentive report"}
            </button>
            <button
              type="button"
              onClick={downloadProductivityWorkbook}
              disabled={exportLoading}
              className={secondaryButton}
            >
              {exportLoading ? "Preparing..." : "↓ Productivity details"}
            </button>

            {canEditTargets && (
              <Link
                to="/productivity/targets"
                className={primaryButton}
              >
                + Configure targets
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* FILTERS */}

      <section
        className={`${cardClass} sticky top-2 z-20 flex flex-wrap items-end gap-3 p-4`}
      >
        <label className="grid gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
          Month

          <select
            className={selectClass}
            value={month}
            onChange={(event) =>
              chooseMonth(event.target.value)
            }
          >
            {Array.from({ length: 12 }, (_, index) => (
              <option key={index + 1} value={index + 1}>
                {new Date(
                  Date.UTC(2020, index, 1)
                ).toLocaleString("en", {
                  month: "long",
                  timeZone: "UTC",
                })}
              </option>
            ))}
          </select>
        </label>

        <label className="grid gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
          Year

          <input
            className={selectClass}
            type="number"
            min="2000"
            max="2100"
            value={year}
            onChange={(event) =>
              chooseYear(event.target.value)
            }
          />
        </label>

        {canViewTeam && (
          <MultiSelectDropdown
            label="Employee"
            options={employeeOptions}
            values={selectedEmployeeIds}
            onChange={setSelectedEmployeeIds}
          />
        )}

        {canViewTeam && (
          <MultiSelectDropdown
            label="Department"
            options={departmentOptions}
            values={selectedDepartments}
            onChange={chooseDepartments}
          />
        )}

        <div className="ml-auto pb-1 text-xs text-slate-500 dark:text-slate-400">
          Showing: <strong>{monthLabel} {year}</strong>
        </div>
      </section>

      {/* DESIGNATION TABS */}

      {canViewTeam && (
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {availableDesignationGroups.map((group) => {
            const active =
              selectedDesignationGroup === group.id;

            return (
              <button
                key={group.id}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  setSelectedDesignationGroup(group.id)
                }
                className={`flex items-center justify-between gap-3 rounded-xl border p-4 text-left transition ${
                  active
                    ? "border-indigo-600 bg-indigo-600 text-white shadow-md shadow-indigo-600/20"
                    : "border-slate-200 bg-white text-slate-700 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                }`}
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">
                    {group.shortLabel}
                  </span>
                  <span
                    className={`mt-1 block text-[11px] ${
                      active
                        ? "text-indigo-100"
                        : "text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    Employees
                  </span>
                </span>
                <span className="shrink-0 text-2xl font-bold tabular-nums">
                  {designationGroupCounts.get(group.id) || 0}
                </span>
              </button>
            );
          })}
        </section>
      )}

      {/* OVERVIEW */}

      <section className="space-y-3">
        <SectionTitle
          title="Performance overview"
          description={`${monthLabel} ${year} · ${overview.totalEmployees} employees`}
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
  label="Total employees"
  value={formatNumber(overview.totalEmployees)}
  detail="Employees matching filters"
  icon={<Users size={20} />}
  color="indigo"
/>
<Metric
  label="Average productivity"
  value={`${formatNumber(overview.averageProductivity)}%`}
  detail="Average productivity percentage"
  icon={<TrendingUp size={20} />}
  color="blue"
/>

<Metric
  label="Target achievers"
  value={formatNumber(overview.achieved)}
  detail="Employees achieving 100% or more"
  icon={<Target size={20} />}
  color="emerald"
/>

<Metric
  label="Total incentive"
  value={formatCurrency(overview.incentiveTotal)}
  detail="Calculated incentive for filtered employees"
  icon={<Wallet size={20} />}
  color="amber"
/>
        </div>
      </section>

      {/* ERRORS */}

      {scoreError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
        >
          <span>{scoreError}</span>

          <button
            type="button"
            onClick={() =>
              setScoreRefreshKey((current) => current + 1)
            }
            className="font-semibold underline"
          >
            Retry
          </button>
        </div>
      )}

      {qualitySummaryError && (
        <p
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
        >
          Could not load CDQA quality percentages: {qualitySummaryError}
        </p>
      )}

      {/* PERFORMANCE / HISTORY TABS */}

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              Employee performance
            </h2>

            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Monthly scores and archived performance history.
            </p>
          </div>

          <div className="flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setDashboardTab("performance")}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
                dashboardTab === "performance"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              Monthly performance
            </button>

            <button
              type="button"
              onClick={() => setDashboardTab("history")}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
                dashboardTab === "history"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              Score history
            </button>
          </div>
        </div>

        {dashboardTab === "performance" ? (
          <>
            {/* CARD / TABLE SWITCH */}

            <div className={`${cardClass} flex flex-wrap items-center justify-between gap-3 p-3`}>
              <div>
                <p className="text-sm font-bold text-slate-800 dark:text-white">
                  Monthly employee scores
                </p>
                <p className="text-xs text-slate-500">
                  Select an employee to view their daily performance.
                </p>
              </div>

              {canViewTeam && (
                <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setMonthlyView("cards")}
                    className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                      monthlyView === "cards"
                        ? "bg-white text-indigo-700 shadow dark:bg-slate-700 dark:text-indigo-300"
                        : "text-slate-500"
                    }`}
                  >
                    ▦ Cards
                  </button>

                  <button
                    type="button"
                    onClick={() => setMonthlyView("table")}
                    className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                      monthlyView === "table"
                        ? "bg-white text-indigo-700 shadow dark:bg-slate-700 dark:text-indigo-300"
                        : "text-slate-500"
                    }`}
                  >
                    ☷ Table
                  </button>
                </div>
              )}

              {canViewTeam &&
                canFinalizeFilteredScores &&
                isSelectedMonthComplete &&
                scoreRows.some((row) => !row.isFinalized) && (
                  <button
                    type="button"
                    onClick={archiveScores}
                    disabled={scoreActionLoading || scoreLoading}
                    className={primaryButton}
                  >
                    {scoreActionLoading
                      ? "Saving..."
                      : "Finalize monthly scores"}
                  </button>
                )}
            </div>

            {/* LOADING */}

            {scoreLoading ? (
              <div className={`${cardClass} grid gap-4 p-5 md:grid-cols-2`}>
                {Array.from({ length: 4 }).map((_, index) => (
                  <div
                    key={index}
                    className="animate-pulse space-y-4 rounded-xl border border-slate-100 p-5 dark:border-slate-800"
                  >
                    <div className="h-5 w-1/2 rounded bg-slate-200 dark:bg-slate-700" />
                    <div className="h-4 w-3/4 rounded bg-slate-200 dark:bg-slate-700" />
                    <div className="h-20 rounded-xl bg-slate-100 dark:bg-slate-800" />
                    <div className="h-2 rounded bg-slate-200 dark:bg-slate-700" />
                  </div>
                ))}
              </div>
            ) : !filteredScoreRows.length ? (
              <div className={`${cardClass} px-5 py-16 text-center`}>
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-2xl dark:bg-slate-800">
                  📊
                </div>

                <h3 className="mt-4 font-bold text-slate-900 dark:text-white">
                  No productivity records found
                </h3>

                <p className="mt-1 text-sm text-slate-500">
                  No employee score records match the selected filters.
                </p>
              </div>
            ) : monthlyView === "cards" ? (
              <div
                className={
                  canViewTeam
                    ? "grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3"
                    : "mx-auto grid w-full max-w-3xl grid-cols-1 gap-5"
                }
              >

                {filteredScoreRows.map((record) => (
                  <EmployeePerformanceCard
                    key={record._id}
                    record={record}
                    qualityScore={qualityScoreByEmployeeId.get(String(record.employeeId))}
                    employee={
                      employeesById.get(String(record.employeeId)) ||
                      (String(record.employeeId) ===
                      String(user?._id || user?.id)
                        ? user
                        : null)
                    }
                    configuredTarget={targetsByEmployeeId.get(
                      String(record.employeeId)
                    )}
                    month={month}
                    year={year}
                    canViewTeam={canViewTeam}
                    managerPointDraft={managerPointDraft}
                    setManagerPointDraft={setManagerPointDraft}
                    learningPointDraft={learningPointDraft}
                    setLearningPointDraft={setLearningPointDraft}
                    saveManagerPoints={saveManagerPoints}
                    scoreActionLoading={scoreActionLoading}
                    isFlipped={Boolean(
                      flippedScoreCards[record._id]
                    )}
                    setFlipped={(value) =>
                      setFlippedScoreCards((current) => ({
                        ...current,
                        [record._id]: value,
                      }))
                    }
                  />
                ))}
              </div>
            ) : (
              /* TABLE VIEW */

              <div className={`${cardClass} overflow-x-auto`}>
                <table className="min-w-[1200px] w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                    <tr>
                      {[
                        "Employee",
                        "Total score",
                        "KPI points by category",
                        "Incentive points by category",
                        "Monthly target",
                        "Net days",
                        "Converted productivity",
                        "Productivity %",
                        ...(canViewQualityConsole
                          ? ["Quality"]
                          : []),
                        "Attendance %",
                        "Present",
                        "Absent",
                        "Manager points",
                        "Status",
                        "Action",
                      ].map((heading) => (
                        <th
                          key={heading}
                          className="px-3 py-3"
                        >
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredScoreRows.map((record) => {
                      const isResearchKpi = isResearchKpiDesignation(
                        record.designation,
                      );
                      const isSmeKpi =
                        String(record.designation || "").trim().toLowerCase() ===
                        "subject matter expert (sme)";
                      const isEmailMarketingKpi =
                        isEmailMarketingDesignation(record.designation);
                      const kpiPointRows = getMonthlyPointRows(record, "kpi");
                      const incentivePointRows = getMonthlyPointRows(record, "incentive");
                      const target = targetsByEmployeeId.get(
                        String(record.employeeId)
                      );

                      const monthlyTarget =
                        getFiniteNumber(record.monthlyTarget) ??
                        (!record.isFinalized
                          ? getFiniteNumber(target?.monthlyTarget)
                          : null);

                      const netDays = getScoreNetDays(
                        record,
                        !record.isFinalized
                          ? getFiniteNumber(target?.netDays)
                          : null
                      );

                      return (
                        <tr
                          key={record._id}
                          className="transition hover:bg-slate-50 dark:hover:bg-slate-800/50"
                        >
                          <td className="px-3 py-3">
                            <p className="font-semibold text-slate-900 dark:text-white">
                              {record.employeeName}
                            </p>
                            <p className="text-[10px] text-slate-500">
                              {record.employeeCode || "No ID"}
                            </p>
                          </td>

                          <td className="px-3 py-3 font-bold text-indigo-600">
                            {formatNumber(record.totalScore)}
                          </td>

                          <td className="px-3 py-3">
                            <div className="min-w-52 space-y-1">
                              {kpiPointRows.map((row) => (
                                <p key={row.key}>
                                  {row.label}: {row.percentage == null ? "N/A" : `${formatNumber(row.percentage)}%`}
                                  {" · "}{formatNumber(row.points)}/{formatNumber(row.maximum)}
                                </p>
                              ))}
                            </div>
                          </td>

                          <td className="px-3 py-3">
                            <div className="min-w-52 space-y-1">
                              {incentivePointRows.map((row) => (
                                <p key={row.key}>
                                  {row.label}: {row.percentage == null ? "N/A" : `${formatNumber(row.percentage)}%`}
                                  {" · "}{formatNumber(row.points)}/{formatNumber(row.maximum)}
                                </p>
                              ))}
                            </div>
                          </td>

                          <td className="px-3 py-3">
                            {formatNumber(monthlyTarget)}
                          </td>

                          <td className="px-3 py-3">
                            {formatNumber(netDays)}
                          </td>

                          <td className="px-3 py-3">
                            {formatNumber(
                              record.convertedProductivity ??
                                record.cdqaCount
                            )}
                          </td>

                          <td className="px-3 py-3">
                            {record.productivityPercentage == null
                              ? "N/A"
                              : `${formatNumber(record.productivityPercentage)}%`}
                          </td>

                          {canViewQualityConsole && (
                            <td className="px-3 py-3">
                              {qualitySummaryLoading
                                ? "Loading..."
                                : overallQualityByEmployeeId.get(
                                    String(record.employeeId),
                                  ) == null
                                  ? "N/A"
                                  : `${formatNumber(
                                      overallQualityByEmployeeId.get(
                                        String(record.employeeId),
                                      ),
                                    )}%`}
                            </td>
                          )}

                          <td className="px-3 py-3">
                            {record.attendancePercentage == null
                              ? "N/A"
                              : `${formatNumber(record.attendancePercentage)}%`}
                          </td>

                          <td className="px-3 py-3">
                            {formatNumber(record.presentDays)}
                          </td>

                          <td className="px-3 py-3">
                            {formatNumber(record.absentDays)}
                          </td>

                          <td className="px-3 py-3">
                            {canViewTeam && record.isFinalized ? (
                              isSmeKpi || isEmailMarketingKpi ? (
                                <input
                                  aria-label={`${record.employeeName} manager KPI points`}
                                  className={`${selectClass} w-24 !px-2 !py-1`}
                                  type="number"
                                  min="0"
                                  max={Number(record.pointSetting?.kpiPoints?.manager ?? 5)}
                                  step="0.01"
                                  value={
                                    managerPointDraft[record._id] ??
                                    record.managerPoints ??
                                    0
                                  }
                                  onChange={(event) =>
                                    setManagerPointDraft((current) => ({
                                      ...current,
                                      [record._id]: event.target.value,
                                    }))
                                  }
                                />
                              ) : isResearchKpi ? (
                                <div className="grid gap-1">
                                  <input
                                    aria-label={`${record.employeeName} manager KPI points`}
                                    className={`${selectClass} w-24 !px-2 !py-1`}
                                    type="number"
                                    min="0"
                                    max={Number(record.pointSetting?.kpiPoints?.manager ?? 5)}
                                    step="0.01"
                                    value={
                                      managerPointDraft[record._id] ??
                                      record.managerPoints ??
                                      0
                                    }
                                    onChange={(event) =>
                                      setManagerPointDraft((current) => ({
                                        ...current,
                                        [record._id]: event.target.value,
                                      }))
                                    }
                                  />
                                  <input
                                    aria-label={`${record.employeeName} learning KPI points`}
                                    className={`${selectClass} w-24 !px-2 !py-1`}
                                    type="number"
                                    min="0"
                                    max={Number(record.pointSetting?.kpiPoints?.learning ?? 4)}
                                    step="0.01"
                                    value={
                                      learningPointDraft[record._id] ??
                                      record.learningPoints ??
                                      0
                                    }
                                    onChange={(event) =>
                                      setLearningPointDraft((current) => ({
                                        ...current,
                                        [record._id]: event.target.value,
                                      }))
                                    }
                                  />
                                </div>
                              ) : (
                                <input
                                  className={`${selectClass} w-24 !px-2 !py-1`}
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={
                                    managerPointDraft[record._id] ??
                                    record.managerPoints ??
                                    0
                                  }
                                  onChange={(event) =>
                                    setManagerPointDraft((current) => ({
                                      ...current,
                                      [record._id]: event.target.value,
                                    }))
                                  }
                                />
                              )
                            ) : (
                              isResearchKpiDesignation(record.designation)
                                ? "—"
                                : formatNumber(record.managerPoints)
                            )}
                          </td>

                          <td className="px-3 py-3">
                            <StatusBadge
                              status={
                                record.isFinalized
                                  ? "Achieved"
                                  : "In progress"
                              }
                            />
                          </td>

                          <td className="px-3 py-3">
                            <div className="flex items-center gap-2">
                              <Link
                                to={`/productivity/employee/${record.employeeId}?month=${month}&year=${year}`}
                                className="font-semibold text-indigo-600 hover:underline dark:text-indigo-300"
                              >
                                Details
                              </Link>

                              {canViewTeam &&
                                String(record.designation || "")
                                  .trim()
                                  .toLowerCase() ===
                                  "subject matter expert (sme)" && (
                                  <Link
                                    to={`/productivity/sme?employeeId=${record.employeeId}`}
                                    className="whitespace-nowrap font-semibold text-emerald-700 hover:underline dark:text-emerald-300"
                                  >
                                    SME tasks
                                  </Link>
                                )}

                              {canViewTeam &&
                                record.isFinalized && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      saveManagerPoints(record)
                                    }
                                    disabled={scoreActionLoading}
                                    className="whitespace-nowrap rounded-lg border border-indigo-200 px-2 py-1 font-semibold text-indigo-700 dark:border-indigo-500/30 dark:text-indigo-300"
                                  >
                                    Save
                                  </button>
                                )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <p className="text-xs text-slate-500 dark:text-slate-400">
              PL, UPL, and late counts are not tracked by the current
              attendance system. Approve month-end attendance before
              finalizing scores; attendance points use the existing
              approval rule.
            </p>
          </>
        ) : (
          /* SCORE HISTORY */

          <section className={`${cardClass} overflow-x-auto`}>
            <div className="border-b border-slate-100 p-4 dark:border-slate-800">
              <h2 className="font-bold text-slate-900 dark:text-white">
                Monthly score history
              </h2>

              <p className="mt-1 text-xs text-slate-500">
                Finalized snapshots for {year}; later imports and target
                edits do not change archived values.
              </p>
            </div>

            <table className="min-w-[1500px] w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                <tr>
                  {[
                    "Month",
                    "Employee",
                    "CDQA count",
                    "Monthly target",
                    "Daily target",
                    "Net days",
                    "Productivity %",
                    "Productivity points",
                    "Quality points",
                    "Quality %",
                    "Attendance",
                    "Manager",
                    "Total score",
                    "Incentive final points",
                    "Monthly incentive",
                    "Eligibility",
                    "Calculated incentive",
                  ].map((heading) => (
                    <th key={heading} className="px-3 py-3">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredScoreHistory.map((record) => {
                  const isResearchKpi = isResearchKpiDesignation(
                    record.designation,
                  );
                const isSmeKpi =
                  String(record.designation || "").trim().toLowerCase() ===
                  "subject matter expert (sme)";
                  return (
                  <tr
                    key={record._id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <td className="px-3 py-3">
                      {new Date(
                        Date.UTC(record.year, record.month - 1, 1)
                      ).toLocaleString("en", {
                        month: "short",
                        timeZone: "UTC",
                      })}{" "}
                      {record.year}
                    </td>

                    <td className="px-3 py-3 font-semibold">
                      {record.employeeName}
                    </td>

                    <td className="px-3 py-3">
                      {formatNumber(record.cdqaCount)}
                    </td>

                    <td className="px-3 py-3">
                      {formatNumber(record.monthlyTarget)}
                    </td>

                    <td className="px-3 py-3">
                      {formatNumber(getScoreDailyTarget(record))}
                    </td>

                    <td className="px-3 py-3">
                      {formatNumber(getScoreNetDays(record))}
                    </td>

                    <td className="px-3 py-3">
                      {record.productivityPercentage == null
                        ? "N/A"
                        : `${formatNumber(record.productivityPercentage)}%`}
                    </td>

                    <td className="px-3 py-3">
                      {isResearchKpi ? "—" : formatNumber(record.productivityPoints)}
                    </td>

                    <td className="px-3 py-3">
                      {isResearchKpi ? "—" : formatNumber(record.qualityPoints)}
                    </td>

                    <td className="px-3 py-3">
                      {record.qualityPercentage == null
                        ? "N/A"
                        : `${formatNumber(record.qualityPercentage)}%`}
                    </td>

                    <td className="px-3 py-3">
                      {record.attendancePercentage == null
                        ? "N/A"
                        : `${formatNumber(record.attendancePercentage)}%`}
                    </td>

                    <td className="px-3 py-3">
                      {isResearchKpi ? "—" : formatNumber(record.managerPoints)}
                    </td>

                    <td className="px-3 py-3 font-bold">
                      {formatNumber(record.totalScore)}
                    </td>

                    <td className="px-3 py-3">
                      {formatNumber(record.finalPoints)}
                    </td>

                    <td className="px-3 py-3">
                      {formatCurrency(record.monthlyIncentive)}
                    </td>

                    <td className="px-3 py-3">
                      {record.incentiveEligibilityStatus ||
                        "Not Eligible"}
                    </td>

                    <td className="px-3 py-3 font-semibold">
                      {formatCurrency(record.incentiveAmount)}
                    </td>
                  </tr>
                  );
                })}

                {!filteredScoreHistory.length && (
                  <tr>
                    <td
                      colSpan={17}
                      className="px-4 py-10 text-center text-slate-500"
                    >
                      No finalized scores for this year.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
        )}
      </section>
    </main>
  );
}

// ======================================================
// DAILY PRODUCTIVITY
// ======================================================

function CategoryCard({
  name,
  count,
  factor,
  productivity,
  period = "Selected day",
}) {
  return (
    <article className={`${cardClass} p-5 transition hover:shadow-md`}>
      <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">
        {name}
      </p>

      <p className="mt-3 text-3xl font-bold text-slate-900 dark:text-white">
        {formatNumber(count)}
      </p>

      <p className="mt-1 text-xs text-slate-500">
        {period} upload count
      </p>

      <div className="mt-4 flex items-end justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
        <span className="text-xs text-slate-500">
          Conversion: {factor}
        </span>

        <span className="text-lg font-bold text-indigo-600 dark:text-indigo-400">
          {formatNumber(productivity)}
        </span>
      </div>

      <p className="text-right text-[11px] text-slate-500">
        Converted count
      </p>
    </article>
  );
}

export function DailyProductivity() {
  const { user } = useSelector((state) => state.auth);
  const [searchParams] = useSearchParams();

  const currentShift = useCurrentIstShift();

  const requestedMonth = Number(searchParams.get("month"));
  const requestedYear = Number(searchParams.get("year"));

  const hasRequestedPeriod =
    requestedMonth && requestedYear;

  const [followsCurrentShift, setFollowsCurrentShift] =
    useState(
      !searchParams.get("date") && !hasRequestedPeriod
    );

  const [employeeId, setEmployeeId] = useState(
    searchParams.get("employeeId") || ""
  );

  const [departmentFilter, setDepartmentFilter] =
    useState("Operation");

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
  const [loading, setLoading] = useState(true);

  const canViewTeam =
    ["Admin", "Manager"].includes(user?.role?.name) &&
    can(user, "productivity", "team");

  const [year, month] = date.split("-").map(Number);

  // Current shift.

  useEffect(() => {
    if (followsCurrentShift) {
      setDate(currentShift.date);
    }
  }, [followsCurrentShift, currentShift.date]);

  // Employee list.

  useEffect(() => {
    if (!canViewTeam) return undefined;

    let active = true;

    getProductivityEmployees()
      .then((result) => {
        if (active) setEmployees(result);
      })
      .catch((error) => {
        if (active) {
          setError(
            error.response?.data?.message || error.message
          );
        }
      });

    return () => {
      active = false;
    };
  }, [canViewTeam]);

  // Productivity report.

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
      .catch((error) => {
        if (active) {
          setError(
            error.response?.data?.message || error.message
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    month,
    year,
    employeeId,
    currentShift.date,
    currentShift.active,
  ]);

  const dailyRows = useMemo(
    () =>
      (report?.employeeReports || [])
        .map((employee) => {
          const dailyRow = employee.dailyRows.find(
            (item) => item.date === date
          );

          return {
            ...dailyRow,
            employeeId: employee.employeeId,
            employeeName: employee.employeeName,
            employeeCode: employee.employeeCode,
            department: employee.department,
            profilePhoto: employee.profilePhoto,
            aboveTarget: getAboveTarget(
              dailyRow?.actual,
              dailyRow?.dailyTarget
            ),
          };
        })
        .filter((row) => row.date),
    [report, date]
  );

  const selectedRow =
    dailyRows.find(
      (row) => String(row.employeeId) === String(employeeId)
    ) ||
    (dailyRows.length === 1 ? dailyRows[0] : null);

  const filteredDailyRows = useMemo(
    () =>
      dailyRows.filter(
        (row) =>
          !departmentFilter ||
          row.department === departmentFilter
      ),
    [dailyRows, departmentFilter]
  );

  const teamDailyActual = filteredDailyRows.reduce(
    (total, row) => total + (Number(row.actual) || 0),
    0
  );

  const teamDailyConversions = filteredDailyRows.reduce(
    (totals, row) => ({
      cdqa: totals.cdqa + (Number(row.cdqaConverted) || 0),
      cd: totals.cd + (Number(row.cdConverted) || 0),
      abm: totals.abm + (Number(row.abmConverted) || 0),
    }),
    { cdqa: 0, cd: 0, abm: 0 }
  );

  const teamDailyAboveTarget = sumAboveTarget(
    filteredDailyRows,
    "aboveTarget"
  );

  const teamChartData = filteredDailyRows
    .slice()
    .sort((left, right) => right.actual - left.actual)
    .slice(0, 10)
    .map((row) => ({
      employee:
        row.employeeName.length > 12
          ? `${row.employeeName.slice(0, 11)}...`
          : row.employeeName,
      actual: row.actual,
      target: row.dailyTarget || 0,
    }));

  const categoryChartData = selectedRow
    ? [
        {
          category: "CDQA",
          productivity: selectedRow.cdqa,
        },
        {
          category: "CD",
          productivity: selectedRow.cd / 2.5,
        },
        {
          category: "ABM",
          productivity: selectedRow.abm / 10,
        },
        ...(selectedRow.extraCategories || []).map(
          (category) => ({
            category: category.categoryName,
            productivity: category.productivity,
          })
        ),
      ]
    : [];

  return (
    <main className="min-h-screen space-y-6 bg-slate-50 p-3 sm:p-5 dark:bg-slate-950">
      {/* HEADER */}

      <header className={`${cardClass} p-5`}>
        <span className="rounded-lg bg-indigo-100 px-3 py-1 text-xs font-bold uppercase tracking-wider text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
          Productivity
        </span>

        <h1 className="mt-3 text-2xl font-bold text-slate-900 dark:text-white">
          Daily productivity
        </h1>

        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Monitor daily employee uploads and converted productivity.
        </p>
      </header>

      {/* FILTERS */}

      <section className={`${cardClass} flex flex-wrap items-end gap-3 p-4`}>
        <label className="grid gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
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
          <label className="grid min-w-64 gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
            Employee

            <select
              className={selectClass}
              value={employeeId}
              onChange={(event) =>
                setEmployeeId(event.target.value)
              }
            >
              <option value="">Entire team</option>

              {employees.map((employee) => (
                <option key={employee._id} value={employee._id}>
                  {employee.name ||
                    employee.username ||
                    employee.email}
                  {employee.employeeCode
                    ? ` - ${employee.employeeCode}`
                    : ""}
                </option>
              ))}
            </select>
          </label>
        )}

        {canViewTeam && (
          <label className="grid min-w-52 gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
            Department

            <select
              className={selectClass}
              value={departmentFilter}
              onChange={(event) =>
                setDepartmentFilter(event.target.value)
              }
            >
              <option value="">All departments</option>

              {DEPARTMENTS.map((department) => (
                <option key={department} value={department}>
                  {department}
                </option>
              ))}
            </select>
          </label>
        )}

        <span className="pb-2 text-xs text-slate-500">
          Shift: 6:30 PM – 5:00 AM IST
        </span>
      </section>

      {/* ERROR */}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {/* LOADING */}

      {loading ? (
        <div className={`${cardClass} p-10 text-center text-sm text-slate-500`}>
          Loading daily productivity...
        </div>
      ) : (
        <>
          {/* SELECTED EMPLOYEE METRICS */}

          {selectedRow && (
            <>
              <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                <Metric
                  label="Daily target"
                  value={formatNumber(selectedRow.dailyTarget)}
                  icon="🎯"
                />

                <Metric
                  label="Converted productivity"
                  value={formatNumber(selectedRow.actual)}
                  icon="📊"
                  color="blue"
                />

                <Metric
                  label="Above target"
                  value={formatNumber(selectedRow.aboveTarget)}
                  icon="📈"
                  color="emerald"
                />

                <Metric
                  label="Achievement"
                  value={
                    selectedRow.achievementPercentage == null
                      ? "N/A"
                      : `${formatNumber(selectedRow.achievementPercentage)}%`
                  }
                  icon="⚡"
                  color="amber"
                />

                <Metric
                  label="Status"
                  value={selectedRow.status || "No data"}
                  detail={`CDQA ${selectedRow.cdqa} | CD ${selectedRow.cd} | ABM ${selectedRow.abm}`}
                />
              </section>

              {/* CATEGORY CARDS */}

              <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <CategoryCard
                  period="Daily"
                  name="CDQA"
                  count={selectedRow.cdqa}
                  factor="/ 1"
                  productivity={selectedRow.cdqaConverted}
                />

                <CategoryCard
                  period="Daily"
                  name="CD"
                  count={selectedRow.cd}
                  factor="/ 2.5"
                  productivity={selectedRow.cdConverted}
                />

                <CategoryCard
                  period="Daily"
                  name="ABM"
                  count={selectedRow.abm}
                  factor="/ 10"
                  productivity={selectedRow.abmConverted}
                />
              </section>

              {/* CATEGORY CHART */}

              <section className={`${cardClass} p-5`}>
                <SectionTitle
                  title="Daily productivity by category"
                  description={`Converted productivity for ${date}`}
                />

                <div className="mt-5 h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={categoryChartData}
                      margin={{
                        top: 8,
                        right: 12,
                        left: -16,
                        bottom: 0,
                      }}
                    >
                      <CartesianGrid
                        stroke="#e2e8f0"
                        strokeDasharray="3 3"
                        vertical={false}
                      />

                      <XAxis
                        dataKey="category"
                        tickLine={false}
                        axisLine={false}
                        tick={{
                          fontSize: 11,
                          fill: "#64748b",
                        }}
                      />

                      <YAxis
                        allowDecimals
                        tickLine={false}
                        axisLine={false}
                        tick={{
                          fontSize: 11,
                          fill: "#64748b",
                        }}
                      />

                      <Tooltip
                        formatter={(value) =>
                          formatNumber(value)
                        }
                        contentStyle={{
                          borderRadius: 12,
                          borderColor: "#e2e8f0",
                          fontSize: 12,
                        }}
                      />

                      <Bar
                        dataKey="productivity"
                        name="Converted productivity"
                        fill="#4f46e5"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>
            </>
          )}

          {/* TEAM METRICS */}

          {!employeeId && canViewTeam && (
            <section className="grid gap-3 sm:grid-cols-2">
              <Metric
                label="Team daily converted productivity"
                value={formatNumber(teamDailyActual)}
                detail={`CDQA ${formatNumber(teamDailyConversions.cdqa)} | CD ${formatNumber(teamDailyConversions.cd)} | ABM ${formatNumber(teamDailyConversions.abm)}`}
                icon="👥"
              />

              <Metric
                label="Team above target"
                value={formatNumber(teamDailyAboveTarget)}
                detail="Additional converted productivity"
                icon="🎯"
                color="emerald"
              />
            </section>
          )}

          {/* TEAM CHART */}

          {!employeeId && canViewTeam && (
            <section className={`${cardClass} p-5`}>
              <SectionTitle
                title="Team daily target vs actual"
                description={`Top employees by productivity · ${date}`}
              />

              <div className="mt-5 h-80 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={teamChartData}
                    layout="vertical"
                    margin={{
                      top: 4,
                      right: 18,
                      left: 8,
                      bottom: 4,
                    }}
                  >
                    <CartesianGrid
                      stroke="#e2e8f0"
                      strokeDasharray="3 3"
                      horizontal={false}
                    />

                    <XAxis
                      type="number"
                      allowDecimals
                      tickLine={false}
                      axisLine={false}
                      tick={{
                        fontSize: 11,
                        fill: "#64748b",
                      }}
                    />

                    <YAxis
                      type="category"
                      dataKey="employee"
                      width={100}
                      tickLine={false}
                      axisLine={false}
                      tick={{
                        fontSize: 10,
                        fill: "#64748b",
                      }}
                    />

                    <Tooltip
                      formatter={(value) =>
                        formatNumber(value)
                      }
                    />

                    <Legend />

                    <Bar
                      dataKey="actual"
                      name="Daily actual"
                      fill="#4f46e5"
                      radius={[0, 5, 5, 0]}
                    />

                    <Bar
                      dataKey="target"
                      name="Daily target"
                      fill="#93c5fd"
                      radius={[0, 5, 5, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          {/* EMPLOYEE DAILY CARDS */}

          {!employeeId && canViewTeam && (
            <section className={`${cardClass} space-y-4 p-5`}>
              <SectionTitle
                title="Employee daily productivity"
                description={`${filteredDailyRows.length} employees · ${date}`}
              />

              {filteredDailyRows.length ? (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {filteredDailyRows.map((row) => (
                    <button
                      key={row.employeeId}
                      type="button"
                      onClick={() =>
                        setEmployeeId(row.employeeId)
                      }
                      className="group rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:-translate-y-1 hover:border-indigo-300 hover:shadow-lg dark:border-slate-700 dark:bg-slate-950 dark:hover:border-indigo-500"
                    >
                      <div className="flex items-center gap-3">
                        <EmployeeAvatar
                          employee={row}
                          size="h-12 w-12"
                        />

                        <div className="min-w-0 flex-1">
                          <p className="truncate font-bold text-slate-900 dark:text-white">
                            {row.employeeName}
                          </p>

                          <p className="truncate text-xs text-slate-500">
                            {row.employeeCode || "No code"} ·{" "}
                            {row.department || "Department not set"}
                          </p>
                        </div>

                        <StatusBadge status={row.status} />
                      </div>

                      <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                        <div>
                          <p className="text-slate-500">
                            Daily target
                          </p>
                          <p className="mt-1 font-bold text-slate-900 dark:text-white">
                            {formatNumber(row.dailyTarget)}
                          </p>
                        </div>

                        <div>
                          <p className="text-slate-500">
                            Converted total
                          </p>
                          <p className="mt-1 font-bold text-slate-900 dark:text-white">
                            {formatNumber(row.actual)}
                          </p>
                        </div>

                        <div>
                          <p className="text-slate-500">
                            CDQA uploaded · converted
                          </p>
                          <p className="mt-1 font-bold">
                            {formatNumber(row.cdqa)} ·{" "}
                            {formatNumber(row.cdqaConverted)}
                          </p>
                        </div>

                        <div>
                          <p className="text-slate-500">
                            CD uploaded · converted
                          </p>
                          <p className="mt-1 font-bold">
                            {formatNumber(row.cd)} ·{" "}
                            {formatNumber(row.cdConverted)}
                          </p>
                        </div>

                        <div>
                          <p className="text-slate-500">
                            ABM uploaded · converted
                          </p>
                          <p className="mt-1 font-bold">
                            {formatNumber(row.abm)} ·{" "}
                            {formatNumber(row.abmConverted)}
                          </p>
                        </div>

                        <div>
                          <p className="text-slate-500">
                            Above target
                          </p>
                          <p className="mt-1 font-bold">
                            {formatNumber(row.aboveTarget)}
                          </p>
                        </div>
                      </div>

                      <div className="mt-4">
                        <div className="mb-2 flex justify-between text-xs">
                          <span className="text-slate-500">
                            Achievement
                          </span>

                          <strong>
                            {row.achievementPercentage == null
                              ? "N/A"
                              : `${formatNumber(row.achievementPercentage)}%`}
                          </strong>
                        </div>

                        <ProgressBar
                          percentage={row.achievementPercentage}
                        />
                      </div>

                      <div className="mt-4 flex justify-end border-t border-slate-100 pt-3 text-xs font-semibold text-indigo-600 dark:border-slate-800 dark:text-indigo-300">
                        View employee details
                        <span className="ml-1 transition-transform group-hover:translate-x-1">
                          →
                        </span>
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
        </>
      )}

      <p className="text-xs text-amber-700 dark:text-amber-300">
        {report?.calendarNotice}
      </p>
    </main>
  );
}
