import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  getProductivityOverview,
  getProductivityTargets,
  recalculateMonthlyProductivityScores,
} from "../services/productivityService";
import {
  getSmeDeliveryPercentage,
  isResearchKpiDesignation,
} from "../utils/productivity";
import { isEmailMarketingDesignation } from "../utils/emailMarketing";
import { getQualityMonthlyScores } from "../services/qualityManagementService";

const getCurrentIstPeriod = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );
  return { month: Number(values.month), year: Number(values.year) };
};

const getFiniteNumber = (value) => {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const formatNumber = (value) => {
  const number = getFiniteNumber(value);
  return number == null
    ? "N/A"
    : number.toLocaleString(undefined, { maximumFractionDigits: 2 });
};

const getConversions = (row) => {
  const cdqa = Number(row.cdqaConverted ?? row.cdqa) || 0;
  const cd = Number(row.cdConverted) || 0;
  const abm = Number(row.abmConverted) || 0;
  return { cdqa, cd, abm, overall: cdqa + cd + abm };
};

const cardClass =
  "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900";
const selectClass =
  "rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";

export default function ProductivityEmployeeDetails() {
  const { employeeId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const defaults = useMemo(getCurrentIstPeriod, []);
  const initialYear = Number(searchParams.get("year")) || defaults.year;
  const [month, setMonth] = useState(
    Number(searchParams.get("month")) || defaults.month,
  );
  const [year, setYear] = useState(initialYear);
  const [yearInput, setYearInput] = useState(String(initialYear));
  const [employeeReport, setEmployeeReport] = useState(null);
  const [monthlyScore, setMonthlyScore] = useState(null);
  const [qualityScore, setQualityScore] = useState(null);
  const [configuredTarget, setConfiguredTarget] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setEmployeeReport(null);
    setMonthlyScore(null);
    setQualityScore(null);
    setConfiguredTarget(null);
    Promise.all([
      getProductivityOverview({ employeeId, month, year }),
      recalculateMonthlyProductivityScores({ employeeId, month, year }),
      getProductivityTargets({ employeeId, month, year }),
      getQualityMonthlyScores({ month, year })
        .then((rows) =>
          rows.find((row) =>
            String(row.employeeId?._id || row.employeeId) === employeeId,
          ) || null,
        )
        .catch(() => null),
    ])
      .then(([report, scoreReport, targets, qualityMonthlyScore]) => {
        if (!active) return;
        const selected =
          report.employeeReports?.find(
            (employee) => String(employee.employeeId) === employeeId,
          ) ||
          report.selectedEmployee ||
          report.employeeReports?.[0] ||
          null;
        setEmployeeReport(selected);
        setMonthlyScore(
          scoreReport.employeeRows?.find(
            (score) => String(score.employeeId) === employeeId,
          ) || null,
        );
        setQualityScore(qualityMonthlyScore);
        setConfiguredTarget(targets[0] || null);
      })
      .catch((requestError) => {
        if (active) {
          setError(
            requestError.response?.data?.message || requestError.message,
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [employeeId, month, year]);

  const dailyRows = employeeReport?.dailyRows || [];
  const isArchived = monthlyScore?.isFinalized === true;
  const isResearchKpi = isResearchKpiDesignation(
    monthlyScore?.designation || employeeReport?.designation,
  );
  const isSmeKpi =
    String(monthlyScore?.designation || employeeReport?.designation || "")
      .trim()
      .toLowerCase() === "subject matter expert (sme)";
  const isEmailMarketingKpi = isEmailMarketingDesignation(
    monthlyScore?.designation || employeeReport?.designation,
  );
  const isQualityAnalyst =
    String(monthlyScore?.designation || employeeReport?.designation || "")
      .trim() === "Quality Analyst";
  const deliveryPercentage = getSmeDeliveryPercentage(monthlyScore);
  const netWorkingDays =
    getFiniteNumber(monthlyScore?.netDays) ??
    (isArchived
      ? getFiniteNumber(monthlyScore?.totalWorkingDays)
      : getFiniteNumber(monthlyScore?.monthlyTarget) == null
      ? getFiniteNumber(employeeReport?.netDays) ??
        getFiniteNumber(configuredTarget?.netDays)
      : getFiniteNumber(monthlyScore?.totalWorkingDays));
  const dailyTarget =
    getFiniteNumber(monthlyScore?.dailyTarget) ??
    (getFiniteNumber(monthlyScore?.monthlyTarget) != null &&
    getFiniteNumber(netWorkingDays) > 0
      ? getFiniteNumber(monthlyScore.monthlyTarget) /
        getFiniteNumber(netWorkingDays)
      : isArchived
        ? null
        : getFiniteNumber(employeeReport?.dailyTarget) ??
          getFiniteNumber(configuredTarget?.dailyTarget));
  const archivedMonthlyTarget =
    getFiniteNumber(dailyTarget) != null &&
    getFiniteNumber(netWorkingDays) != null
      ? getFiniteNumber(dailyTarget) * getFiniteNumber(netWorkingDays)
      : null;
  const monthlyTarget =
    getFiniteNumber(monthlyScore?.monthlyTarget) ??
    (isArchived
      ? archivedMonthlyTarget
      : getFiniteNumber(employeeReport?.monthlyTarget) ??
        getFiniteNumber(configuredTarget?.monthlyTarget));
  const emailPromotionTarget =
    getFiniteNumber(monthlyScore?.emailPromotionTarget) ??
    getFiniteNumber(employeeReport?.emailPromotionTarget) ??
    getFiniteNumber(configuredTarget?.emailPromotionTarget);
  const emailPromotionCount =
    getFiniteNumber(monthlyScore?.emailPromotionCount) ?? 0;
  const totals = dailyRows.reduce(
    (result, row) => {
      const conversions = getConversions(row);
      return {
        cdqaCount: result.cdqaCount + (Number(row.cdqa) || 0),
        cdCount: result.cdCount + (Number(row.cd) || 0),
        abmCount: result.abmCount + (Number(row.abm) || 0),
        cdqaConverted: result.cdqaConverted + conversions.cdqa,
        cdConverted: result.cdConverted + conversions.cd,
        abmConverted: result.abmConverted + conversions.abm,
        overall: result.overall + conversions.overall,
      };
    },
    {
      cdqaCount: 0,
      cdCount: 0,
      abmCount: 0,
      cdqaConverted: 0,
      cdConverted: 0,
      abmConverted: 0,
      overall: 0,
    },
  );
  const adjustmentCount = Number(employeeReport?.adjustmentCount) || 0;
  totals.adjustmentCount = adjustmentCount;
  totals.overall += adjustmentCount;
  const updatePeriod = (nextMonth, nextYear) => {
    setMonth(nextMonth);
    setYear(nextYear);
    setYearInput(String(nextYear));
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("month", String(nextMonth));
    nextParams.set("year", String(nextYear));
    setSearchParams(nextParams, { replace: true });
  };

  return (
    <main className="space-y-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">
            Productivity
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
            Daily productivity · {employeeReport?.employeeName || "Employee"}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Daily CDQA, CD, and ABM upload counts and converted productivity.
          </p>
        </div>
        <Link
          to={`/productivity/dashboard`}
          className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          Back to dashboard
        </Link>
      </header>

      <section className={`${cardClass} flex flex-wrap items-end gap-3`}>
        <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
          Month
          <select
            className={selectClass}
            value={month}
            onChange={(event) =>
              updatePeriod(Number(event.target.value), year)
            }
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
            className={selectClass}
            type="number"
            min="2000"
            max="2100"
            value={yearInput}
            onChange={(event) => setYearInput(event.target.value)}
            onBlur={() => {
              const nextYear = Number(yearInput);
              if (Number.isInteger(nextYear) && nextYear >= 2000 && nextYear <= 2100) {
                updatePeriod(month, nextYear);
              } else {
                setYearInput(String(year));
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
            }}
          />
        </label>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
        >
          {error}
        </div>
      )}
      {loading ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Loading daily productivity...
        </p>
      ) : employeeReport ? (
        <>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["CDQA converted", totals.cdqaConverted],
              ["CD converted", totals.cdConverted],
              ["ABM converted", totals.abmConverted],
              ["Adjustment count", totals.adjustmentCount],
              ["Overall CDQA", totals.overall],
              [
                "Productivity %",
                monthlyScore?.productivityPercentage == null
                  ? "N/A"
                  : `${formatNumber(monthlyScore.productivityPercentage)}%`,
              ],
              ["Monthly target", formatNumber(monthlyTarget)],
              ["Daily target", formatNumber(dailyTarget)],
              ["Net working days", formatNumber(netWorkingDays)],
              ["Score status", isArchived ? "Archived" : monthlyScore ? "Live — not archived" : "Unavailable"],
              ...(isEmailMarketingKpi
                ? [
                    ["Email promotions", formatNumber(emailPromotionCount)],
                    ["Email Promotion target", formatNumber(emailPromotionTarget)],
                    [
                      "Data Promotion %",
                      monthlyScore?.emailPromotionPercentage == null
                        ? "N/A"
                        : `${formatNumber(monthlyScore.emailPromotionPercentage)}%`,
                    ],
                  ]
                : []),
            ].map(([label, value]) => (
              <article key={label} className={cardClass}>
                <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                  {label}
                </p>
                <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                  {typeof value === "string" ? value : formatNumber(value)}
                </p>
              </article>
            ))}
          </section>

          {isQualityAnalyst && (
            <section className={cardClass}>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Quality Analyst KPI and incentive · {month}/{year}
              </h2>
              {qualityScore ? (
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    ["Quality KPI final points", `${formatNumber(qualityScore.kpiPoints)} / 100`],
                    ["Quality incentive final points", `${formatNumber(qualityScore.incentivePoints)} / 100`],
                    ["Calculated incentive", formatNumber(qualityScore.incentiveAmount)],
                    ["Delivery", `${formatNumber(qualityScore.metrics?.deliveryPercentage)}% · ${formatNumber(qualityScore.metrics?.components?.delivery)} points`],
                    ["Accuracy", `${formatNumber(qualityScore.metrics?.accuracyPercentage)}% · ${formatNumber(qualityScore.metrics?.components?.accuracy)} points`],
                    ["Client escalations", `${formatNumber(qualityScore.metrics?.confirmedMinorEscalations)} minor · ${formatNumber(qualityScore.metrics?.confirmedMajorEscalations)} major · KPI ${formatNumber(qualityScore.metrics?.components?.clientEscalation)} pts · incentive ${formatNumber(qualityScore.metrics?.incentiveComponents?.clientEscalation)} pts`],
                    ["Ad-hoc tasks", `${formatNumber(qualityScore.metrics?.completedAdHocTasks)} · ${formatNumber(qualityScore.metrics?.components?.adHocTasks)} points`],
                    ["File auditing incentive", `${formatNumber(qualityScore.metrics?.auditedLeads)} / ${formatNumber(qualityScore.metrics?.auditTarget)} · ${formatNumber(qualityScore.metrics?.incentiveComponents?.fileAuditing)} points`],
                    ["Attendance", `${formatNumber(qualityScore.metrics?.attendancePercentage)}% · ${formatNumber(qualityScore.metrics?.components?.attendance)} points`],
                    ["RA feedback KPI", `${formatNumber(qualityScore.metrics?.feedbackKpi?.points)} / ${formatNumber(qualityScore.metrics?.feedbackKpi?.maxPoints)} points`],
                  ].map(([label, value]) => (
                    <article key={label} className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</p>
                      <p className="mt-2 text-lg font-bold text-slate-900 dark:text-white">{value}</p>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">No Quality Analyst monthly score is available for this month.</p>
              )}
            </section>
          )}

          {isResearchKpi && (
            <section className={cardClass}>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Research / Lead Generation KPI
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Monthly productivity, QC quality, and attendance percentages.
                KPI points are available after the month is finalized.
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                {[
                  ["Productivity", monthlyScore?.productivityPercentage],
                  ["Quality", monthlyScore?.qualityPercentage],
                  ["Attendance", monthlyScore?.attendancePercentage],
                ].map(([label, value]) => (
                  <article
                    key={label}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800"
                  >
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {label}
                    </p>
                    <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                      {value == null ? "N/A" : `${formatNumber(value)}%`}
                    </p>
                  </article>
                ))}
              </div>
              {isArchived && (
                <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-700">
                  <h3 className="font-semibold text-slate-900 dark:text-white">
                    Final KPI points · {formatNumber(monthlyScore.totalScore)} / 100
                  </h3>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    {[
                      ["Productivity", monthlyScore.productivityPoints, 45],
                      ["Quality", monthlyScore.qualityPoints, 45],
                      ["Attendance", monthlyScore.attendancePoints, 1],
                      ["Learning", monthlyScore.learningPoints, 4],
                      ["Manager", monthlyScore.managerPoints, 5],
                    ].map(([label, points, maximum]) => (
                      <article
                        key={label}
                        className="rounded-xl border border-slate-200 p-3 dark:border-slate-700"
                      >
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          {label}
                        </p>
                        <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                          {formatNumber(points)} / {maximum}
                        </p>
                      </article>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {isEmailMarketingKpi && (
            <section className={cardClass}>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Email Marketing KPI and incentive · {month}/{year}
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Data Promotion points use the monthly promotion target. Activity evidence files do not count as promoted leads.
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  ["Data Promotion", monthlyScore?.emailPromotionPercentage, monthlyScore?.dataPromotionPoints, 40],
                  ["CDQA Productivity", monthlyScore?.productivityPercentage, monthlyScore?.productivityPoints, 30],
                  ["Quality", monthlyScore?.qualityPercentage, monthlyScore?.qualityPoints, 24],
                  ["Attendance", monthlyScore?.attendancePercentage, monthlyScore?.attendancePoints, 1],
                ].map(([label, percentage, points, maximum]) => (
                  <article
                    key={label}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800"
                  >
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {label}
                    </p>
                    <p className="mt-2 text-xl font-bold text-slate-900 dark:text-white">
                      {percentage == null ? "N/A" : `${formatNumber(percentage)}%`}
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {formatNumber(points)} / {maximum} KPI points
                    </p>
                  </article>
                ))}
                {[
                  ["Manager", monthlyScore?.managerPoints, 5],
                  ["Incentive Data Promotion", monthlyScore?.incentiveDataPromotionPoints, 40],
                  ["Incentive CDQA", monthlyScore?.incentiveProductivityPoints, 30],
                  ["Incentive Quality", monthlyScore?.incentiveQualityPoints, 29],
                  ["Incentive Attendance", monthlyScore?.incentiveAttendancePoints, 1],
                ].map(([label, points, maximum]) => (
                  <article
                    key={label}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800"
                  >
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {label}
                    </p>
                    <p className="mt-2 text-xl font-bold text-slate-900 dark:text-white">
                      {formatNumber(points)} / {maximum} points
                    </p>
                  </article>
                ))}
                <article className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                  <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-300">
                    Final KPI
                  </p>
                  <p className="mt-2 text-xl font-bold text-slate-900 dark:text-white">
                    {formatNumber(monthlyScore?.totalScore)} / 100
                  </p>
                </article>
                <article className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                  <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-300">
                    Final incentive
                  </p>
                  <p className="mt-2 text-xl font-bold text-slate-900 dark:text-white">
                    {formatNumber(monthlyScore?.finalPoints)} / 100
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Amount: {formatNumber(monthlyScore?.incentiveAmount)}
                  </p>
                </article>
              </div>
            </section>
          )}

          {isSmeKpi && (
            <section className={cardClass}>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                SME KPI and incentive · {month}/{year}
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Percentages and points below are calculated for the selected month.
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  ["Productivity", monthlyScore?.productivityPercentage, monthlyScore?.productivityPoints, 30],
                  ["Quality", monthlyScore?.qualityPercentage, monthlyScore?.qualityPoints, 40],
                  ["Supervision", monthlyScore?.supervisionPercentage, monthlyScore?.supervisionPoints, 10],
                  ["Attendance", monthlyScore?.attendancePercentage, monthlyScore?.attendancePoints, 1],
                ].map(([label, percentage, points, maximum]) => (
                  <article
                    key={label}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800"
                  >
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {label}
                    </p>
                    <p className="mt-2 text-xl font-bold text-slate-900 dark:text-white">
                      {percentage == null ? "N/A" : `${formatNumber(percentage)}%`}
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {formatNumber(points)} / {maximum} KPI points
                    </p>
                  </article>
                ))}
                {[
                  ["Delivery KPI", monthlyScore?.deliveryKpiPoints, 6, deliveryPercentage],
                  ["Ad-hoc tasks", monthlyScore?.adhocTaskPoints, 8],
                  ["Manager", monthlyScore?.managerPoints, 5],
                  ["Delivery incentive", monthlyScore?.deliveryIncentivePoints, 8, deliveryPercentage],
                  ["Incentive productivity", monthlyScore?.incentiveProductivityPoints, 55],
                  ["Incentive quality", monthlyScore?.incentiveQualityPoints, 20],
                  ["Incentive supervision", monthlyScore?.incentiveSupervisionPoints, 16],
                  ["Incentive attendance", monthlyScore?.incentiveAttendancePoints, 1],
                ].map(([label, points, maximum, percentage]) => (
                  <article
                    key={label}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800"
                  >
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {label}
                    </p>
                    <p className="mt-2 text-xl font-bold text-slate-900 dark:text-white">
                      {formatNumber(points)} / {maximum} points
                    </p>
                    {percentage != null && (
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {formatNumber(percentage)}% delivery rating
                      </p>
                    )}
                  </article>
                ))}
                <article className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                  <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-300">
                    Final KPI
                  </p>
                  <p className="mt-2 text-xl font-bold text-slate-900 dark:text-white">
                    {formatNumber(monthlyScore?.totalScore)} / 100
                  </p>
                </article>
                <article className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                  <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-300">
                    Final incentive
                  </p>
                  <p className="mt-2 text-xl font-bold text-slate-900 dark:text-white">
                    {formatNumber(monthlyScore?.finalPoints)} / 100
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Amount: {formatNumber(monthlyScore?.incentiveAmount)}
                  </p>
                </article>
              </div>
            </section>
          )}

          <section className={`${cardClass} overflow-x-auto`}>
            <div className="mb-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Daily counts and conversions
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Monthly Overall CDQA = CDQA converted + CD converted + ABM
                converted + monthly adjustment count. Adjustments are not
                assigned to a specific day. Productivity % = Overall CDQA ÷
                monthly target × 100.
                CD conversion uses count ÷ 2.5; ABM conversion uses count ÷ 10.
                Daily target is monthly target ÷ net working days; finalized
                months use the archived target.
              </p>
            </div>
            <table className="min-w-[1150px] w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                <tr>
                  {[
                    "Date",
                    "Daily target",
                    "CDQA count",
                    "CDQA converted",
                    "CD count",
                    "CD converted",
                    "ABM count",
                    "ABM converted",
                    "Adjustment count",
                    "Overall CDQA",
                    "Target status",
                  ].map((heading) => (
                    <th key={heading} className="px-3 py-3">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {dailyRows.map((row) => {
                  const conversions = getConversions(row);
                  const target = getFiniteNumber(dailyTarget ?? row.dailyTarget);
                  const targetAchieved =
                    target != null && target > 0
                      ? conversions.overall >= target
                      : null;
                  return (
                    <tr key={row.date}>
                      <td className="px-3 py-2.5 font-medium">{row.date}</td>
                      <td className="px-3 py-2.5">{formatNumber(target)}</td>
                      <td className="px-3 py-2.5">{formatNumber(row.cdqa)}</td>
                      <td className="px-3 py-2.5">
                        {formatNumber(conversions.cdqa)}
                      </td>
                      <td className="px-3 py-2.5">{formatNumber(row.cd)}</td>
                      <td className="px-3 py-2.5">
                        {formatNumber(conversions.cd)}
                      </td>
                      <td className="px-3 py-2.5">{formatNumber(row.abm)}</td>
                      <td className="px-3 py-2.5">
                        {formatNumber(conversions.abm)}
                      </td>
                      <td className="px-3 py-2.5">—</td>
                      <td className="px-3 py-2.5 font-bold">
                        {formatNumber(conversions.overall)}
                      </td>
                      <td className="px-3 py-2.5">
                        {targetAchieved == null ? (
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
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-bold dark:border-slate-700 dark:bg-slate-800">
                <tr>
                  <td className="px-3 py-3">Monthly total</td>
                  <td className="px-3 py-3">{formatNumber(dailyTarget)}</td>
                  <td className="px-3 py-3">{formatNumber(totals.cdqaCount)}</td>
                  <td className="px-3 py-3">{formatNumber(totals.cdqaConverted)}</td>
                  <td className="px-3 py-3">{formatNumber(totals.cdCount)}</td>
                  <td className="px-3 py-3">{formatNumber(totals.cdConverted)}</td>
                  <td className="px-3 py-3">{formatNumber(totals.abmCount)}</td>
                  <td className="px-3 py-3">{formatNumber(totals.abmConverted)}</td>
                  <td className="px-3 py-3">{formatNumber(totals.adjustmentCount)}</td>
                  <td className="px-3 py-3">{formatNumber(totals.overall)}</td>
                  <td className="px-3 py-3">—</td>
                </tr>
              </tfoot>
            </table>
          </section>
        </>
      ) : (
        <section className={`${cardClass} text-sm text-slate-500 dark:text-slate-400`}>
          No productivity data is available for this employee and month.
        </section>
      )}
    </main>
  );
}
