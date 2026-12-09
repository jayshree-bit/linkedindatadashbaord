import { useRef, useState } from "react";
import { Download } from "lucide-react";
import {
  downloadQualityConsoleTemplateApi,
  downloadQualityConsoleReportApi,
  importQualityConsoleUploadApi,
  previewQualityConsoleUploadApi,
} from "../services/qualityConsoleService";

const MAX_FILE_SIZE = 50 * 1024 * 1024;
const REPORTS = [
  { type: "updated", label: "Successfully updated", count: "updatedCount" },
  { type: "notFound", label: "Not found", count: "notFoundCount" },
  { type: "mismatch", label: "Email / LinkedIn mismatch", count: "mismatchCount" },
  { type: "duplicate", label: "Duplicate records", count: "duplicateCount" },
  { type: "invalidFailed", label: "Invalid / failed", count: "invalidFailedCount" },
];

const formatSize = (bytes) =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(2)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

const getErrorMessage = (error) =>
  error.response?.data?.message || error.message || "Quality Console upload failed.";

const getReportCount = (record, type) =>
  type === "invalidFailed"
    ? (record.invalidCount || 0) + (record.failedCount || 0)
    : record[REPORTS.find((item) => item.type === type)?.count] || 0;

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

function ReportDownloads({ record, onDownload, downloading }) {
  return (
    <div className="flex flex-wrap gap-2">
      {REPORTS.map((report) => {
        const count = getReportCount(record, report.type);
        const key = `${record._id || record.importId}:${report.type}`;
        return (
          <button
            key={report.type}
            type="button"
            disabled={!count || downloading === key}
            onClick={() => onDownload(record._id || record.importId, report)}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {downloading === key ? "Preparing..." : `${report.label} (${count})`}
          </button>
        );
      })}
    </div>
  );
}

export default function QualityConsoleUploadModal({ onClose, onImported }) {
  const fileInput = useRef(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState("");
  const [templateLoading, setTemplateLoading] = useState(false);

  const selectFile = async (selectedFile) => {
    setError("");
    setPreview(null);
    setResult(null);
    setFile(null);
    if (!selectedFile) return;
    if (!/\.xlsx?$/i.test(selectedFile.name)) {
      setError("Choose an Excel workbook with an .xlsx or .xls extension.");
      return;
    }
    if (selectedFile.size > MAX_FILE_SIZE) {
      setError("The Excel file must be 50 MB or smaller.");
      return;
    }

    setFile(selectedFile);
    setPreviewing(true);
    try {
      const summary = await previewQualityConsoleUploadApi(selectedFile);
      setPreview(summary);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
    } finally {
      setPreviewing(false);
    }
  };

  const upload = async () => {
    if (!file || !preview) {
      setError("Select a valid workbook and wait for preview validation.");
      return;
    }
    setUploading(true);
    setUploadPercent(0);
    setError("");
    try {
      const imported = await importQualityConsoleUploadApi(file, setUploadPercent);
      setResult(imported);
      onImported?.(imported);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setUploading(false);
    }
  };

  const downloadTemplate = async () => {
    setTemplateLoading(true);
    setError("");
    try {
      const blob = await downloadQualityConsoleTemplateApi();
      downloadBlob(blob, "Quality_Console_Import_Template.xlsx");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setTemplateLoading(false);
    }
  };

  const downloadReport = async (importId, report) => {
    const key = `${importId}:${report.type}`;
    setDownloading(key);
    setError("");
    try {
      const blob = await downloadQualityConsoleReportApi(importId, report.type);
      downloadBlob(blob, `quality-console-${report.type}-${importId}.xlsx`);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setDownloading("");
    }
  };

  const close = () => {
    if (!uploading && !previewing) onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="quality-console-title"
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        <header className="flex shrink-0 items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800 sm:px-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.15em] text-indigo-600 dark:text-indigo-300">
              Quality Console
            </p>
            <h2 id="quality-console-title" className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
              Upload audit results
            </h2>
          </div>
          <button
            type="button"
            onClick={close}
            disabled={uploading || previewing}
            aria-label="Close Quality Console upload"
            className="rounded-lg px-3 py-2 text-xl leading-none text-slate-500 hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-800"
          >
            ×
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Upload an Excel workbook to update quality fields on existing CDQA and CD records. Records are matched by exact Date, email, and LinkedIn URL; no new records are created.
          </p>

          <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-indigo-100 bg-indigo-50/60 p-4 dark:border-indigo-900/50 dark:bg-indigo-500/5">
            <div className="max-w-xl space-y-1 text-xs text-slate-600 dark:text-slate-300">
              <p>
                <strong className="text-slate-800 dark:text-slate-100">Date is required:</strong>{" "}
                enter a valid Excel date, DD-MMM-YY (such as 21-Oct-26), DD/MM/YYYY, or YYYY-MM-DD. It must match the existing CDQA/CD record’s Date exactly and determines the month/year filter.
              </p>
              <p>
                Audit Date is optional; if supplied, it must also be a valid date. Blank or invalid Date values are flagged in the preview.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void downloadTemplate()}
              disabled={templateLoading || previewing || uploading}
              className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-indigo-200 bg-white px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-indigo-800 dark:bg-slate-900 dark:text-indigo-300 dark:hover:bg-slate-800"
            >
              <Download size={14} />
              {templateLoading ? "Preparing template..." : "Download Excel template"}
            </button>
          </div>

          <div
            role="button"
            tabIndex={uploading || previewing ? -1 : 0}
            aria-label="Choose or drop a Quality Console Excel file"
            onClick={() => {
              if (!uploading && !previewing) fileInput.current?.click();
            }}
            onKeyDown={(event) => {
              if (["Enter", " "].includes(event.key)) {
                event.preventDefault();
                fileInput.current?.click();
              }
            }}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              void selectFile(event.dataTransfer.files?.[0]);
            }}
            className={`cursor-pointer rounded-xl border-2 border-dashed p-6 text-center transition ${
              dragging
                ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10"
                : "border-slate-300 bg-slate-50 hover:border-indigo-400 dark:border-slate-700 dark:bg-slate-800/50"
            }`}
          >
            <input
              ref={fileInput}
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              disabled={uploading || previewing}
              onClick={(event) => event.stopPropagation()}
              onChange={(event) => {
                void selectFile(event.target.files?.[0]);
              }}
            />
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              Drop your Excel file here or click to browse
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              .xlsx or .xls · Maximum 50 MB
            </p>
            {file && (
              <p className="mt-3 break-all text-sm font-medium text-indigo-700 dark:text-indigo-300">
                {file.name} · {formatSize(file.size)}
              </p>
            )}
          </div>

          {previewing && (
            <p role="status" className="text-sm text-indigo-700 dark:text-indigo-300">
              Validating workbook and counting rows...
            </p>
          )}

          {preview && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["Total Excel Rows", preview.totalRows],
                ["CDQA Rows", preview.cdqaRows],
                ["CD Rows", preview.cdRows],
                ["Invalid Rows", preview.invalidRows],
              ].map(([label, count]) => (
                <div key={label} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
                  <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
                  <p className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                    {count}
                  </p>
                </div>
              ))}
            </div>
          )}

          {uploading && (
            <div role="status" aria-label="Import progress">
              <div className="mb-1 flex justify-between text-xs text-slate-600 dark:text-slate-300">
                <span>{uploadPercent < 100 ? "Uploading workbook" : "Processing rows"}</span>
                <span>{uploadPercent}% uploaded</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                <div
                  className="h-full rounded-full bg-indigo-600 transition-all"
                  style={{ width: `${uploadPercent}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </p>
          )}

          {preview?.invalidDetails?.length > 0 && (
            <details className="rounded-xl border border-amber-200 dark:border-amber-900">
              <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-amber-800 dark:text-amber-300">
                Invalid rows ({preview.invalidRows}) — review before import
              </summary>
              <ul className="max-h-40 space-y-1 overflow-y-auto border-t border-amber-100 px-4 py-3 text-xs text-amber-900 dark:border-amber-900 dark:text-amber-200">
                {preview.invalidDetails.slice(0, 100).map((row) => (
                  <li key={row.rowNumber}>
                    Row {row.rowNumber}: {row.reason}
                  </li>
                ))}
              </ul>
            </details>
          )}

          {result && (
            <section className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900 dark:bg-emerald-950/20">
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white">Import completed</h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  {result.fileName} · {result.totalRows} rows
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                {[
                  ["CDQA Updated", result.cdqaUpdated],
                  ["CD Updated", result.cdUpdated],
                  ["Not Found", result.notFoundCount],
                  ["Mismatch", result.mismatchCount],
                  ["Duplicate", result.duplicateCount],
                  ["Invalid", result.invalidCount],
                  ["Failed", result.failedCount],
                ].map(([label, count]) => (
                  <p key={label} className="rounded-lg bg-white/80 px-3 py-2 dark:bg-slate-900/70">
                    <span className="block text-xs text-slate-500 dark:text-slate-400">{label}</span>
                    <strong className="text-slate-900 dark:text-white">{count}</strong>
                  </p>
                ))}
              </div>
              <ReportDownloads
                record={result}
                onDownload={downloadReport}
                downloading={downloading}
              />
            </section>
          )}

        </div>

        <footer className="flex shrink-0 justify-end gap-3 border-t border-slate-100 px-5 py-4 dark:border-slate-800 sm:px-6">
          <button
            type="button"
            onClick={close}
            disabled={uploading || previewing}
            className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Close
          </button>
          <button
            type="button"
            onClick={upload}
            disabled={!file || !preview || previewing || uploading}
            className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {uploading ? "Importing..." : "Import quality results"}
          </button>
        </footer>
      </section>
    </div>
  );
}
