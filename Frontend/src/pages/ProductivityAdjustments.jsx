import { useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { can } from "../features/authSlice";
import {
  getProductivityOverview,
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

const inputClass =
  "rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";
const cardClass =
  "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900";

export default function ProductivityAdjustments() {
  const { user } = useSelector((state) => state.auth);
  const defaults = useMemo(getCurrentIstPeriod, []);
  const [month, setMonth] = useState(defaults.month);
  const [year, setYear] = useState(defaults.year);
  const [reports, setReports] = useState([]);
  const [values, setValues] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState("");
  const [error, setError] = useState("");
  const canEdit = can(user, "productivity", "edit") ||
    can(user, "productivity", "team");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    Promise.all([
      getProductivityOverview({ month, year }),
      recalculateMonthlyProductivityScores({ month, year }),
    ])
      .then(([report, scoreReport]) => {
        if (!active) return;
        const scoreByEmployeeId = new Map(
          (scoreReport.employeeRows || []).map((score) => [
            String(score.employeeId),
            score,
          ]),
        );
        const rows = (report.employeeReports || []).map((row) => ({
          ...row,
          productivityPercentage:
            scoreByEmployeeId.get(String(row.employeeId))
              ?.productivityPercentage ?? null,
        }));
        setReports(rows);
        setValues(
          Object.fromEntries(
            rows.map((row) => [
              row.employeeId,
              String(row.adjustmentCount || 0),
            ]),
          ),
        );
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
  }, [month, year]);

  const save = async (employee) => {
    const rawCount = values[employee.employeeId] ?? "";
    const adjustmentCount = Number(rawCount);
    if (
      rawCount.trim() === "" ||
      !Number.isSafeInteger(adjustmentCount) ||
      adjustmentCount < 0
    ) {
      setError("Adjustment counts must be non-negative whole numbers.");
      return;
    }

    setSavingId(employee.employeeId);
    setError("");
    try {
      const saved = await saveMonthlyProductivityAdjustment({
        employeeId: employee.employeeId,
        month,
        year,
        adjustmentCount,
      });
      const scoreReport = await recalculateMonthlyProductivityScores({
        employeeId: employee.employeeId,
        month,
        year,
      });
      const updatedScore = scoreReport.employeeRows?.find(
        (score) => String(score.employeeId) === employee.employeeId,
      );
      setReports((current) =>
        current.map((row) =>
          row.employeeId === employee.employeeId
            ? {
                ...row,
                adjustmentCount: saved.adjustmentCount,
                overallCDQA:
                  Number(row.overallCDQA || 0) -
                  Number(row.adjustmentCount || 0) +
                  saved.adjustmentCount,
                productivityPercentage:
                  updatedScore?.productivityPercentage ??
                  row.productivityPercentage,
              }
            : row,
        ),
      );
      setValues((current) => ({
        ...current,
        [employee.employeeId]: String(saved.adjustmentCount),
      }));
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message);
    } finally {
      setSavingId("");
    }
  };

  return (
    <main className="space-y-6 p-4 sm:p-6">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">
          Productivity
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
          Adjustment Counts
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Enter monthly manual adjustments, which are added to each employee’s
          Overall CDQA.
        </p>
      </header>

      <section className={`${cardClass} flex flex-wrap items-end gap-3`}>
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
            onChange={(event) => {
              const nextYear = Number(event.target.value);
              if (Number.isInteger(nextYear) && nextYear >= 2000 && nextYear <= 2100) {
                setYear(nextYear);
              }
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

      <section className={`${cardClass} overflow-x-auto`}>
        {loading ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Loading adjustment counts...
          </p>
        ) : reports.length ? (
          <table className="min-w-[700px] w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              <tr>
                {["Employee", "Department", "Adjustment count", "Overall CDQA", "Productivity %", "Action"].map(
                  (heading) => (
                    <th key={heading} className="px-3 py-3">
                      {heading}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {reports.map((employee) => (
                <tr key={employee.employeeId}>
                  <td className="px-3 py-3 font-medium text-slate-900 dark:text-white">
                    {employee.employeeName}
                    {employee.employeeCode ? ` (${employee.employeeCode})` : ""}
                  </td>
                  <td className="px-3 py-3">{employee.department || "—"}</td>
                  <td className="px-3 py-3">
                    <input
                      className={inputClass}
                      aria-label={`Adjustment count for ${employee.employeeName}`}
                      type="number"
                      min="0"
                      step="1"
                      value={values[employee.employeeId] ?? ""}
                      disabled={!canEdit}
                      onChange={(event) =>
                        setValues((current) => ({
                          ...current,
                          [employee.employeeId]: event.target.value,
                        }))
                      }
                    />
                  </td>
                  <td className="px-3 py-3 font-semibold">
                    {Number(employee.overallCDQA || 0).toLocaleString(
                      undefined,
                      { maximumFractionDigits: 2 },
                    )}
                  </td>
                  <td className="px-3 py-3">
                    {employee.productivityPercentage == null
                      ? "N/A"
                      : `${employee.productivityPercentage}%`}
                  </td>
                  <td className="px-3 py-3">
                    {canEdit && (
                      <button
                        type="button"
                        disabled={savingId === employee.employeeId}
                        onClick={() => save(employee)}
                        className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {savingId === employee.employeeId ? "Saving..." : "Save"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No productivity records are available for this month.
          </p>
        )}
      </section>
    </main>
  );
}
