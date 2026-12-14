import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useToast } from "../components/Feedbackprovider";
import { getResearchAnalystFeedback } from "../services/qualityManagementService";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const personName = (person) =>
  person?.name ||
  person?.username ||
  person?.employeeCode ||
  person?.email ||
  "—";

const dateTime = (value) =>
  value
    ? new Date(value).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })
    : "—";

const statusStyle = (status) => {
  if (status === "correct") {
    return "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300";
  }
  if (status === "incorrect") {
    return "bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300";
  }
  return "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300";
};

export default function ResearchAnalystFeedbackPage() {
  const toast = useToast();
  const now = new Date();
  const [period, setPeriod] = useState({
    month: now.getMonth() + 1,
    year: now.getFullYear(),
  });
  const [trackers, setTrackers] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadFeedback = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getResearchAnalystFeedback(period);
      setTrackers(data);
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to load your feedback.");
    } finally {
      setLoading(false);
    }
  }, [period, toast]);

  useEffect(() => {
    loadFeedback();
  }, [loadFeedback]);

  const entries = useMemo(
    () =>
      trackers
        .flatMap((tracker) =>
          (tracker.entries || []).map((entry) => ({
            ...entry,
            qualityAnalyst: tracker.employeeId,
          })),
        )
        .sort(
          (left, right) =>
            new Date(right.feedbackDate).getTime() -
            new Date(left.feedbackDate).getTime(),
        ),
    [trackers],
  );

  return (
    <div className="space-y-6">
      <header className="rounded-2xl bg-gradient-to-br from-indigo-700 via-indigo-600 to-blue-600 p-6 text-white shadow-lg">
        <p className="text-sm font-semibold text-orange-100">Quality feedback</p>
        <h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">My RA feedback</h1>
        <p className="mt-2 max-w-2xl text-sm text-orange-50">
          View monthly Quality feedback, the Quality Analyst who added it, and manager validation.
        </p>
      </header>

      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-200">
              Month
              <select
                value={period.month}
                onChange={(event) =>
                  setPeriod({ ...period, month: Number(event.target.value) })
                }
                className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {MONTHS.map((name, index) => (
                  <option key={name} value={index + 1}>{name}</option>
                ))}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-200">
              Year
              <input
                type="number"
                min="2000"
                max="2100"
                value={period.year}
                onChange={(event) =>
                  setPeriod({ ...period, year: Number(event.target.value) })
                }
                className="min-h-10 w-28 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
          </div>
          <button
            type="button"
            onClick={loadFeedback}
            disabled={loading}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold dark:border-slate-700"
          >
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 p-5 dark:border-slate-800">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Feedback records</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {MONTHS[period.month - 1]} {period.year}
          </p>
        </div>
        {loading ? (
          <p className="p-6 text-sm text-slate-500">Loading feedback…</p>
        ) : entries.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">No feedback has been added for this month.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-700">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Quality Analyst</th>
                  <th className="px-4 py-3">Campaign</th>
                  <th className="px-4 py-3">Added by</th>
                  <th className="px-4 py-3">Feedback</th>
                  <th className="px-4 py-3">Validation</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry._id} className="border-b border-slate-100 dark:border-slate-800">
                    <td className="whitespace-nowrap px-4 py-3">{dateTime(entry.feedbackDate)}</td>
                    <td className="px-4 py-3 font-semibold">{personName(entry.qualityAnalyst)}</td>
                    <td className="px-4 py-3">{entry.fileId?.campaignName || "—"}</td>
                    <td className="px-4 py-3">
                      {personName(entry.submittedBy)}
                      {entry.submittedBy?.employeeCode && (
                        <span className="block text-xs text-slate-500">{entry.submittedBy.employeeCode}</span>
                      )}
                    </td>
                    <td className="min-w-72 px-4 py-3">{entry.feedback}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${statusStyle(entry.reviewStatus)}`}>
                        {entry.reviewStatus}
                      </span>
                      {entry.reviewNote && (
                        <span className="mt-1 block text-xs text-slate-500">{entry.reviewNote}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
