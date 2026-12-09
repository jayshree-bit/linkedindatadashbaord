import { useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { Link } from "react-router-dom";
import { getSmeTeam } from "../services/productivityService";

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

const cardClass =
  "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900";
const inputClass =
  "rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";
const formatDate = (value) => {
  if (!value) return "Not set";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Not set"
    : date.toLocaleDateString();
};

export default function SmeTeam() {
  const { user } = useSelector((state) => state.auth);
  const isSme =
    String(user?.designation || "").trim().toLowerCase() ===
    "subject matter expert (sme)";
  const period = useMemo(getCurrentIstPeriod, []);
  const [month, setMonth] = useState(period.month);
  const [year, setYear] = useState(period.year);
  const [team, setTeam] = useState([]);
  const [hasReportingManager, setHasReportingManager] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isSme) {
      setLoading(false);
      return undefined;
    }
    let active = true;
    setLoading(true);
    setError("");
    getSmeTeam({ month, year })
      .then((result) => {
        if (active) {
          setTeam(result.team || []);
          setHasReportingManager(result.hasReportingManager !== false);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(
            requestError.response?.data?.message ||
              requestError.message ||
              "Could not load your team.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isSme, month, year]);

  if (!isSme) {
    return (
      <main className="p-5">
        <p role="alert" className="text-sm text-rose-700">
          My Team is available only to SME employees.
        </p>
      </main>
    );
  }

  return (
    <main className="space-y-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">
            Productivity · SME
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
            My Team
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Research Analysts and Senior Research Analysts in your reporting manager&apos;s team.
          </p>
        </div>
        <Link
          to="/productivity/sme"
          className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          Monthly tasks
        </Link>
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
            onChange={(event) => setYear(Number(event.target.value))}
          />
        </label>
      </section>

      <p className="text-sm text-slate-500 dark:text-slate-400">
        Supervision counts a team member only when the selected month is complete, they have completed at least six months of service by month-end, and their monthly score is finalized.
      </p>

      {error && (
        <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-950/30 dark:text-rose-300">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status" className="text-sm text-slate-500">
          Loading your team...
        </p>
      ) : (
        <section className={`${cardClass} overflow-x-auto`}>
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase text-slate-500">
                <th className="px-3 py-2">Team member</th>
                <th className="px-3 py-2">Designation</th>
                <th className="px-3 py-2">Date joined</th>
                <th className="px-3 py-2">Completed service</th>
                <th className="px-3 py-2">Supervision status</th>
              </tr>
            </thead>
            <tbody>
              {team.map((employee) => (
                <tr
                  key={employee._id}
                  className="border-b border-slate-100 dark:border-slate-800"
                >
                  <td className="px-3 py-3">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {employee.name || employee.username || employee.email}
                    </p>
                    <p className="text-xs text-slate-500">
                      {employee.employeeCode || employee.email || "No ID"}
                    </p>
                  </td>
                  <td className="px-3 py-3">{employee.designation}</td>
                  <td className="px-3 py-3">{formatDate(employee.dateOfJoining)}</td>
                  <td className="px-3 py-3">
                    {employee.completedServiceMonths == null
                      ? "Not available"
                      : `${employee.completedServiceMonths} month(s)`}
                  </td>
                  <td className="px-3 py-3">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                        employee.supervisionEligible
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                          : "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
                      }`}
                    >
                      {employee.supervisionStatus}
                    </span>
                  </td>
                </tr>
              ))}
              {!team.length && (
                <tr>
                  <td
                    className="px-3 py-8 text-center text-slate-500"
                    colSpan={5}
                  >
                    {hasReportingManager
                      ? "No eligible Research Analyst or Senior Research Analyst team members found for this month."
                      : "A reporting manager is not configured for your account."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      )}
    </main>
  );
}
