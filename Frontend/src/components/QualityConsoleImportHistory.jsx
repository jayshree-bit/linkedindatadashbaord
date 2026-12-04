import { useEffect, useState } from "react";
import { Download, Filter, RotateCcw } from "lucide-react";
import {
  downloadQualityConsoleReportApi,
  downloadQualityConsoleOriginalFileApi,
  getQualityConsoleImportHistoryApi,
} from "../services/qualityConsoleService";

const REPORTS = [
  { type: "updated", label: "Updated", count: "updatedCount" },
  { type: "notFound", label: "Not found", count: "notFoundCount" },
  { type: "mismatch", label: "Mismatch", count: "mismatchCount" },
  { type: "duplicate", label: "Duplicate", count: "duplicateCount" },
  { type: "invalidFailed", label: "Invalid / failed", count: "invalidFailedCount" },
];

const numberFormat = new Intl.NumberFormat();
const errorMessage = (error) =>
  error.response?.data?.message ||
  error.message ||
  "Could not load Quality Console import history.";

const downloadBlob = (blob, fileName) => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const getReportCount = (record, report) =>
  report.type === "invalidFailed"
    ? (record.invalidCount || 0) + (record.failedCount || 0)
    : record[report.count] || 0;

export default function QualityConsoleImportHistory({
  canDownload,
  refreshKey,
}) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [appliedRange, setAppliedRange] = useState({ from: "", to: "" });
  const [imports, setImports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    getQualityConsoleImportHistoryApi(appliedRange)
      .then((records) => {
        if (active) setImports(records);
      })
      .catch((requestError) => {
        if (active) setError(errorMessage(requestError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [appliedRange, refreshKey]);

  const applyFilter = (event) => {
    event.preventDefault();
    if (from && to && from > to) {
      setError("Start date must be on or before end date.");
      return;
    }
    setAppliedRange({ from, to });
  };

  const clearFilter = () => {
    setFrom("");
    setTo("");
    setAppliedRange({ from: "", to: "" });
  };

  const downloadOriginal = async (record) => {
    const key = `${record._id}:original`;
    setDownloading(key);
    setError("");
    try {
      const file = await downloadQualityConsoleOriginalFileApi(record._id);
      downloadBlob(file, record.fileName);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setDownloading("");
    }
  };

  const downloadReport = async (record, report) => {
    const key = `${record._id}:${report.type}`;
    setDownloading(key);
    setError("");
    try {
      const file = await downloadQualityConsoleReportApi(
        record._id,
        report.type,
      );
      downloadBlob(file, `quality-console-${report.type}-${record._id}.xlsx`);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setDownloading("");
    }
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <header className="border-b border-slate-100 px-5 py-4 dark:border-slate-800">
        <h2 className="font-bold text-slate-900 dark:text-white">
          Quality Console import history
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          View upload date and file name, then download the original workbook or its result reports.
        </p>
        <form
          onSubmit={applyFilter}
          className="mt-4 flex flex-wrap items-end gap-3"
        >
          <label className="grid gap-1 text-xs font-medium text-slate-600 dark:text-slate-300">
            From date
            <input
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </label>
          <label className="grid gap-1 text-xs font-medium text-slate-600 dark:text-slate-300">
            To date
            <input
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </label>
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <Filter size={15} />
            Filter
          </button>
          <button
            type="button"
            onClick={clearFilter}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RotateCcw size={15} />
            Clear
          </button>
        </form>
      </header>

      {error && (
        <p role="alert" className="border-b border-rose-100 px-5 py-3 text-sm text-rose-700 dark:border-rose-900 dark:text-rose-300">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status" className="px-5 py-6 text-sm text-slate-500 dark:text-slate-400">
          Loading import history...
        </p>
      ) : !imports.length ? (
        <p className="px-5 py-6 text-sm text-slate-500 dark:text-slate-400">
          No imports found for the selected date range.
        </p>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {imports.map((record) => (
            <article key={record._id} className="space-y-3 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="break-all font-semibold text-slate-900 dark:text-white">
                    {record.fileName}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {new Date(record.createdAt).toLocaleString()} · {record.uploadedByName || "Unknown uploader"} · {record.status} · {numberFormat.format(record.totalRows)} rows
                  </p>
                </div>
                {canDownload && (
                  record.hasOriginalFile ? (
                    <button
                      type="button"
                      disabled={downloading === `${record._id}:original`}
                      onClick={() => void downloadOriginal(record)}
                      className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-indigo-200 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50 dark:border-indigo-800 dark:text-indigo-300 dark:hover:bg-indigo-950/30"
                    >
                      <Download size={14} />
                      {downloading === `${record._id}:original` ? "Preparing..." : "Original Excel"}
                    </button>
                  ) : (
                    <span className="text-xs text-slate-400">
                      Original file unavailable for this older import
                    </span>
                  )
                )}
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300">
                CDQA updated {record.cdqaUpdated || 0} · CD updated {record.cdUpdated || 0} · Not found {record.notFoundCount || 0} · Mismatch {record.mismatchCount || 0} · Duplicate {record.duplicateCount || 0} · Invalid {record.invalidCount || 0} · Failed {record.failedCount || 0}
              </p>

              {canDownload && (
                <div className="flex flex-wrap gap-2">
                  {REPORTS.map((report) => {
                    const count = getReportCount(record, report);
                    const key = `${record._id}:${report.type}`;
                    return (
                      <button
                        key={report.type}
                        type="button"
                        disabled={!count || downloading === key}
                        onClick={() => void downloadReport(record, report)}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        {downloading === key
                          ? "Preparing..."
                          : `${report.label} (${numberFormat.format(count)})`}
                      </button>
                    );
                  })}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
