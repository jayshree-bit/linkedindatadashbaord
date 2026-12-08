import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import {
  getProductivityOverview,
  getProductivityTargets,
  recalculateMonthlyProductivityScores,
  saveMonthlyProductivityAdjustment,
} from "../services/productivityService";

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
  const { user, can } = useAuth();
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
  const [configuredTarget, setConfiguredTarget] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [adjustmentInput, setAdjustmentInput] = useState("0");
  const [adjustmentError, setAdjustmentError] = useState("");
  const [savingAdjustment, setSavingAdjustment] = useState(false);
  const canEditAdjustment =
    can(user, "productivity", "edit") || can(user, "productivity", "team");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setEmployeeReport(null);
    setMonthlyScore(null);
    setConfiguredTarget(null);
    Promise.all([
      getProductivityOverview({ employeeId, month, year }),
      recalculateMonthlyProductivityScores({ employeeId, month, year }),
      getProductivityTargets({ employeeId, month, year }),
    ])
      .then(([report, scoreReport, targets]) => {
        if (!active) return;
        const selected =
          report.employeeReports?.find(
            (employee) => String(employee.employeeId) === employeeId,
          ) ||
          report.selectedEmployee ||
          report.employeeReports?.[0] ||
          null;
        setEmployeeReport(selected);
        setAdjustmentInput(String(selected?.adjustmentCount || 0));
        setMonthlyScore(
          scoreReport.employeeRows?.find(
            (score) => String(score.employeeId) === employeeId,
          ) || null,
        );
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
  const saveAdjustment = async (event) => {
    event.preventDefault();
    setAdjustmentError("");
    const count = Number(adjustmentInput);
    if (
      adjustmentInput.trim() === "" ||
      !Number.isSafeInteger(count) ||
      count < 0
    ) {
      setAdjustmentError("Adjustment count must be a non-negative whole number.");
      return;
    }
    setSavingAdjustment(true);
    try {
      const adjustment = await saveMonthlyProductivityAdjustment({
        employeeId,
        month,
        year,
        adjustmentCount: count,
      });
      const scoreReport = await recalculateMonthlyProductivityScores({
        employeeId,
        month,
        year,
      });
      setMonthlyScore(
        scoreReport.employeeRows?.find(
          (score) => String(score.employeeId) === employeeId,
        ) || null,
      );
      setEmployeeReport((current) =>
        current ? { ...current, adjustmentCount: adjustment.adjustmentCount } : current,
      );
      setAdjustmentInput(String(adjustment.adjustmentCount));
    } catch (requestError) {
      setAdjustmentError(
        requestError.response?.data?.message || requestError.message,
      );
    } finally {
      setSavingAdjustment(false);
    }
  };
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

          {canEditAdjustment && (
            <form
              onSubmit={saveAdjustment}
              className={`${cardClass} flex flex-wrap items-end gap-3`}
            >
              <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                Monthly adjustment count
                <input
                  className={selectClass}
                  type="number"
                  min="0"
                  step="1"
                  value={adjustmentInput}
                  onChange={(event) => setAdjustmentInput(event.target.value)}
                />
              </label>
              <button
                type="submit"
                disabled={savingAdjustment}
                className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {savingAdjustment ? "Saving..." : "Save adjustment"}
              </button>
              {adjustmentError && (
                <p role="alert" className="w-full text-sm text-red-600 dark:text-red-300">
                  {adjustmentError}
                </p>
              )}
            </form>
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
