import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, RefreshCw, Upload } from "lucide-react";
import { useSelector } from "react-redux";
import { useToast } from "../components/Feedbackprovider";
import {
  downloadQualityRectification,
  getQualityRectifications,
  getRectificationQualityUsers,
  reviewQualityRectification,
  uploadQualityRectification,
} from "../services/qualityManagementService";

const MONTHS = Array.from({ length: 12 }, (_, index) =>
  new Date(2025, index, 1).toLocaleString("en", { month: "long" }),
);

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

const valueText = (value) =>
  value === null || value === undefined || value === ""
    ? "—"
    : String(value);

export default function QualityRectificationPage() {
  const { user } = useSelector((state) => state.auth);
  const toast = useToast();
  const now = new Date();
  const isOperation = String(user?.department || "").trim().toLowerCase() === "operation";
  const [period, setPeriod] = useState({
    month: now.getMonth() + 1,
    year: now.getFullYear(),
  });
  const [qualityUsers, setQualityUsers] = useState([]);
  const [rectifications, setRectifications] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [uploadForm, setUploadForm] = useState({
    assignedTo: "",
    file: null,
  });
  const [reviewNote, setReviewNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [items, users] = await Promise.all([
        getQualityRectifications(),
        isOperation ? getRectificationQualityUsers() : Promise.resolve([]),
      ]);
      setRectifications(items);
      setQualityUsers(users);
      if (users.length && !uploadForm.assignedTo) {
        setUploadForm((current) => ({
          ...current,
          assignedTo: String(users[0]._id),
        }));
      }
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to load rectifications.");
    } finally {
      setLoading(false);
    }
  }, [isOperation, toast, uploadForm.assignedTo]);

  useEffect(() => {
    load();
  }, [load]);

  const selected = useMemo(
    () =>
      rectifications.find(
        (rectification) => String(rectification._id) === String(selectedId),
      ),
    [rectifications, selectedId],
  );

  const run = async (action, successMessage) => {
    setBusy(true);
    try {
      await action();
      toast.success(successMessage);
      await load();
    } catch (error) {
      toast.error(error.response?.data?.message || error.message || "Action failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleUpload = (event) => {
    event.preventDefault();
    if (!uploadForm.file || !uploadForm.assignedTo) {
      toast.error("Choose a workbook and Quality Analyst.");
      return;
    }
    run(
      async () => {
        await uploadQualityRectification({
          file: uploadForm.file,
          assignedTo: uploadForm.assignedTo,
          month: period.month,
          year: period.year,
        });
        setUploadForm((current) => ({ ...current, file: null }));
      },
      "Rectification workbook uploaded for Quality review.",
    );
  };

  const handleDownload = async () => {
    if (!selected) return;
    try {
      const blob = await downloadQualityRectification(selected._id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = selected.originalName || "rectification.xlsx";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to download rectification.");
    }
  };

  return (
    <div className="space-y-6">
      <header className="rounded-2xl bg-gradient-to-br from-indigo-700 via-indigo-600 to-blue-600 p-6 text-white shadow-lg">
        <p className="text-sm font-semibold text-orange-100">Month-end rectification</p>
        <h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">Campaign rectification</h1>
        <p className="mt-2 max-w-3xl text-sm text-orange-50">
          Operation users upload corrected campaign leads. Quality Analysts compare before/after values and approve the campaign update.
        </p>
      </header>

      {isOperation && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Upload rectification workbook</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Include Campaign, Employee Code, Employee Name, and corrected field columns.
          </p>
          <form onSubmit={handleUpload} className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <label className="grid gap-1.5 text-sm font-medium">
              Month
              <select value={period.month} onChange={(event) => setPeriod({ ...period, month: Number(event.target.value) })} className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950">
                {MONTHS.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              Year
              <input type="number" min="2000" max="2100" value={period.year} onChange={(event) => setPeriod({ ...period, year: Number(event.target.value) })} className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950" />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              Quality Analyst / Manager
              <select required value={uploadForm.assignedTo} onChange={(event) => setUploadForm({ ...uploadForm, assignedTo: event.target.value })} className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950">
                <option value="">Select Quality Analyst or manager</option>
                {qualityUsers.map((item) => <option key={item._id} value={item._id}>{personName(item)} — {item.designation}</option>)}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              Rectification workbook
              <input key={uploadForm.file ? "file-selected" : "file-empty"} required type="file" accept=".xls,.xlsx" onChange={(event) => setUploadForm({ ...uploadForm, file: event.target.files?.[0] || null })} className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950" />
            </label>
            <div className="md:col-span-2 xl:col-span-4">
              <button disabled={busy} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white">
                <Upload size={16} /> Upload rectification
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Rectification register</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">Uploaded workbooks and review status.</p>
          </div>
          <button type="button" onClick={load} disabled={loading} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold dark:border-slate-700">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {loading ? (
            <p className="text-sm text-slate-500">Loading…</p>
          ) : rectifications.length === 0 ? (
            <p className="text-sm text-slate-500">No rectification workbooks found.</p>
          ) : rectifications.map((item) => (
            <button key={item._id} type="button" onClick={() => setSelectedId(item._id)} className={`rounded-lg border p-4 text-left ${String(selectedId) === String(item._id) ? "border-orange-500 bg-orange-50 dark:bg-orange-950/20" : "border-slate-200 dark:border-slate-700"}`}>
              <p className="font-semibold text-slate-900 dark:text-white">{item.originalName}</p>
              <p className="mt-1 text-xs text-slate-500">{MONTHS[item.month - 1]} {item.year} · {item.changes?.length || 0} changes · {item.unmatchedRows?.length || 0} unmatched</p>
              <p className="mt-1 text-xs text-slate-500">Uploaded by {personName(item.uploadedBy)} · Assigned to {personName(item.assignedTo)}</p>
              <span className="mt-2 inline-flex rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold capitalize dark:bg-slate-800">{item.status}</span>
            </button>
          ))}
        </div>
      </section>

      {selected && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Before / after review</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">{selected.originalName} · {dateTime(selected.createdAt)}</p>
            </div>
            <button type="button" onClick={handleDownload} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold dark:border-slate-700">
              <Download size={15} /> Download workbook
            </button>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-700">
                  <th className="px-3 py-2">Campaign</th>
                  <th className="px-3 py-2">Employee</th>
                  <th className="px-3 py-2">Field</th>
                  <th className="px-3 py-2">Before</th>
                  <th className="px-3 py-2">After</th>
                </tr>
              </thead>
              <tbody>
                {selected.changes?.map((change, index) => (
                  <tr key={`${change.fileId}-${change.sourceRowIndex}-${change.sourceColumnIndex}-${index}`} className="border-b border-slate-100 dark:border-slate-800">
                    <td className="px-3 py-3">{change.campaignName}</td>
                    <td className="px-3 py-3">{change.employeeCode} · {change.employeeName}</td>
                    <td className="px-3 py-3 font-semibold">{change.columnName}</td>
                    <td className="px-3 py-3 text-rose-700 dark:text-rose-300">{valueText(change.before)}</td>
                    <td className="px-3 py-3 text-emerald-700 dark:text-emerald-300">{valueText(change.after)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {selected.unmatchedRows?.length > 0 && (
            <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm dark:border-amber-900 dark:bg-amber-950/30">
              <p className="font-semibold">Unmatched rows: {selected.unmatchedRows.length}</p>
              <p className="mt-1 text-xs">{selected.unmatchedRows.map((row) => `Row ${row.rowNumber}: ${row.reason}`).join(" · ")}</p>
            </div>
          )}
          {selected.status === "pending" && !isOperation && (
            <div className="mt-5 flex flex-wrap items-end gap-3 border-t border-slate-200 pt-5 dark:border-slate-800">
              <label className="grid min-w-72 flex-1 gap-1.5 text-sm font-medium">
                Review note
                <input value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} placeholder="Required when rejecting" className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950" />
              </label>
              <button type="button" disabled={busy} onClick={() => run(() => reviewQualityRectification(selected._id, { action: "apply", note: reviewNote }), "Rectification applied to campaign workbooks.")} className="min-h-10 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white">Approve & update campaign</button>
              <button type="button" disabled={busy || !reviewNote.trim()} onClick={() => run(() => reviewQualityRectification(selected._id, { action: "reject", note: reviewNote }), "Rectification rejected.")} className="min-h-10 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold dark:border-slate-700">Reject</button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
