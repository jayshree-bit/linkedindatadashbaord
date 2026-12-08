import { useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { can } from "../features/authSlice";
import {
  getMonthlyProductivityAdjustmentRequests,
  reviewMonthlyProductivityAdjustment,
  submitMonthlyProductivityAdjustment,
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

const getEmployeeId = (request) => {
  const employee = request.employeeId;
  return String(
    typeof employee === "object"
      ? employee?._id || employee?.id || ""
      : employee || "",
  );
};

const inputClass =
  "rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";
const cardClass =
  "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900";
const statusClass = {
  pending:
    "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  approved:
    "bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300",
  rejected: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300",
};

export default function ProductivityAdjustmentRequests() {
  const { user } = useSelector((state) => state.auth);
  const userId = String(user?.id || user?._id || "");
  const canReview = can(user, "productivity", "team");
  const defaults = useMemo(getCurrentIstPeriod, []);
  const [month, setMonth] = useState(defaults.month);
  const [year, setYear] = useState(defaults.year);
  const [requests, setRequests] = useState([]);
  const [count, setCount] = useState("0");
  const [remark, setRemark] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [reviewingId, setReviewingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    getMonthlyProductivityAdjustmentRequests({ month, year })
      .then(({ requests: loadedRequests = [] }) => {
        if (!active) return;
        setRequests(loadedRequests);
        const ownRequest = loadedRequests.find(
          (request) => getEmployeeId(request) === userId,
        );
        setCount(String(ownRequest?.adjustmentCount ?? 0));
        setRemark(ownRequest?.remark || "");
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
  }, [month, year, userId]);

  const ownRequest = requests.find(
    (request) => getEmployeeId(request) === userId,
  );
  const teamRequests = requests.filter(
    (request) => getEmployeeId(request) !== userId,
  );
  const canSubmit =
    !ownRequest || ["pending", "rejected"].includes(ownRequest.status);

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    const adjustmentCount = Number(count);
    if (
      count.trim() === "" ||
      !Number.isSafeInteger(adjustmentCount) ||
      adjustmentCount < 0
    ) {
      setError("Adjustment count must be a non-negative whole number.");
      return;
    }
    if (!remark.trim()) {
      setError("Add a comment or remark explaining this adjustment.");
      return;
    }

    setSubmitting(true);
    try {
      const request = await submitMonthlyProductivityAdjustment({
        month,
        year,
        adjustmentCount,
        remark: remark.trim(),
      });
      setRequests((current) => [
        ...current.filter((item) => getEmployeeId(item) !== userId),
        { ...request, employeeId: userId },
      ]);
      setNotice("Adjustment request sent to your reporting manager.");
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message);
    } finally {
      setSubmitting(false);
    }
  };

  const review = async (request, status) => {
    setError("");
    setNotice("");
    setReviewingId(String(request._id));
    try {
      const updated = await reviewMonthlyProductivityAdjustment(
        request._id,
        status,
      );
      setRequests((current) =>
        current.map((item) =>
          String(item._id) === String(updated._id) ? updated : item,
        ),
      );
      setNotice(
        status === "approved"
          ? "Adjustment approved and added to productivity."
          : "Adjustment rejected; its count was not added.",
      );
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message);
    } finally {
      setReviewingId("");
    }
  };

  const updateYear = (value) => {
    const nextYear = Number(value);
    if (Number.isInteger(nextYear) && nextYear >= 2000 && nextYear <= 2100) {
      setYear(nextYear);
    }
  };

  return (
    <main className="space-y-6 p-4 sm:p-6">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">
          Productivity
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
          Adjustment Requests
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Submit a monthly count and remark for your reporting manager. Only
          approved requests are included in Overall CDQA and productivity.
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
            onChange={(event) => updateYear(event.target.value)}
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
      {notice && (
        <div
          role="status"
          className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700 dark:border-green-900 dark:bg-green-950/40 dark:text-green-300"
        >
          {notice}
        </div>
      )}

      <section className={cardClass}>
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          Your adjustment request
        </h2>
        {ownRequest && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-slate-500 dark:text-slate-400">
              Current status:
            </span>
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                statusClass[ownRequest.status] || statusClass.pending
              }`}
            >
              {ownRequest.status}
            </span>
            {ownRequest.reviewedBy?.name && (
              <span className="text-slate-500 dark:text-slate-400">
                Reviewed by {ownRequest.reviewedBy.name}
              </span>
            )}
          </div>
        )}
        {loading ? (
          <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
            Loading requests...
          </p>
        ) : (
          <form onSubmit={submit} className="mt-4 grid gap-4 sm:max-w-2xl">
            <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
              Adjustment count
              <input
                className={inputClass}
                type="number"
                min="0"
                step="1"
                value={count}
                disabled={!canSubmit || submitting}
                onChange={(event) => setCount(event.target.value)}
                required
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
              Comment / Remark
              <textarea
                className={inputClass}
                rows="3"
                maxLength="1000"
                value={remark}
                disabled={!canSubmit || submitting}
                onChange={(event) => setRemark(event.target.value)}
                placeholder="Explain why this adjustment is being requested"
                required
              />
            </label>
            {canSubmit ? (
              <button
                type="submit"
                disabled={submitting}
                className="w-fit rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting
                  ? "Submitting..."
                  : ownRequest?.status === "pending"
                    ? "Update pending request"
                    : ownRequest?.status === "rejected"
                      ? "Resubmit request"
                      : "Submit for approval"}
              </button>
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                This request is approved and cannot be changed.
              </p>
            )}
          </form>
        )}
      </section>

      {canReview && (
        <section className={`${cardClass} overflow-x-auto`}>
          <h2 className="mb-4 text-lg font-bold text-slate-900 dark:text-white">
            Reporting manager review
          </h2>
          {teamRequests.length ? (
            <table className="min-w-[850px] w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                <tr>
                  {[
                    "Employee",
                    "Adjustment count",
                    "Comment / Remark",
                    "Status",
                    "Review",
                  ].map((heading) => (
                    <th key={heading} className="px-3 py-3">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {teamRequests.map((request) => {
                  const employee = request.employeeId || {};
                  const pending = request.status === "pending";
                  return (
                    <tr key={request._id}>
                      <td className="px-3 py-3 font-medium text-slate-900 dark:text-white">
                        {employee.name || "Employee"}
                        {employee.employeeCode
                          ? ` (${employee.employeeCode})`
                          : ""}
                      </td>
                      <td className="px-3 py-3">{request.adjustmentCount}</td>
                      <td className="max-w-sm whitespace-pre-wrap px-3 py-3">
                        {request.remark || "—"}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                            statusClass[request.status] || statusClass.pending
                          }`}
                        >
                          {request.status}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        {pending ? (
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={reviewingId === String(request._id)}
                              onClick={() => review(request, "approved")}
                              className="rounded-lg bg-green-600 px-3 py-2 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-60"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={reviewingId === String(request._id)}
                              onClick={() => review(request, "rejected")}
                              className="rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          request.reviewedBy?.name || "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No team adjustment requests for this month.
            </p>
          )}
        </section>
      )}
    </main>
  );
}
