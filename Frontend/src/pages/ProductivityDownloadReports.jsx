import { useState } from "react";
import {
  exportProductivityIncentiveReport,
  exportProductivityKpiReport,
  exportProductivityReport,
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

const reports = [
  {
    id: "kpi",
    title: "KPI report",
    description:
      "Research Analyst, Senior Research Analyst, and Lead Generation KPI percentages and points, including Learning and Manager points.",
    exportReport: exportProductivityKpiReport,
  },
  {
    id: "incentive",
    title: "Incentive report",
    description:
      "Monthly incentive totals grouped into separate worksheets by designation. Learning and Manager points are not included.",
    exportReport: exportProductivityIncentiveReport,
  },
  {
    id: "productivity",
    title: "Productivity report",
    description:
      "Detailed monthly productivity, attendance, and employee summary workbook.",
    exportReport: exportProductivityReport,
  },
];

const buttonClass =
  "rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60";
const inputClass =
  "rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";

export default function ProductivityDownloadReports({ reportType }) {
  const period = getCurrentIstPeriod();
  const [month, setMonth] = useState(period.month);
  const [year, setYear] = useState(period.year);
  const [loadingReport, setLoadingReport] = useState("");
  const [error, setError] = useState("");
  const selectedReports = reports.filter(
    (report) => report.id === reportType,
  );
  const pageTitle =
    selectedReports[0]?.title || "Productivity downloads";

  const download = async (report) => {
    setLoadingReport(report.id);
    setError("");
    try {
      const blob = await report.exportReport({ month, year });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${report.id === "productivity" ? "Productivity" : report.title.split(" ")[0]}_${year}_${String(month).padStart(2, "0")}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (requestError) {
      setError(
        requestError.response?.data?.message || requestError.message,
      );
    } finally {
      setLoadingReport("");
    }
  };

  return (
    <main className="space-y-6 p-4 sm:p-6">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">
          Reports
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
          {pageTitle}
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Download this monthly report for the employees available to your
          account. Incentive workbooks are grouped into separate worksheets by
          designation.
        </p>
      </header>

      <section className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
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

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
        >
          {error}
        </div>
      )}

      <section className="grid gap-4 lg:grid-cols-3">
        {selectedReports.map((report) => (
          <article
            key={report.id}
            className="flex flex-col justify-between gap-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900"
          >
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {report.title}
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">
                {report.description}
              </p>
            </div>
            <button
              type="button"
              className={buttonClass}
              disabled={Boolean(loadingReport)}
              onClick={() => download(report)}
            >
              {loadingReport === report.id ? "Preparing..." : "Download Excel"}
            </button>
          </article>
        ))}
      </section>
    </main>
  );
}
