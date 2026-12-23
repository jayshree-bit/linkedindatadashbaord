import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, RefreshCw, Upload } from "lucide-react";
import { useSelector } from "react-redux";
import { useToast } from "../components/Feedbackprovider";
import {
  claimQualityRectification,
  downloadQualityRectification,
  getQualityRectifications,
  reanalyzeQualityRectification,
  reviewQualityRectification,
  uploadQualityRectification,
  uploadQualityRectificationReview,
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

const personId = (person) =>
  String(person?._id || person?.id || person || "");

const dateTime = (value) =>
  value
    ? new Date(value).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })
    : "—";

const valueText = (value) =>
  value === null || value === undefined || value === ""
    ? "—"
    : String(value);

const statusLabel = (status) =>
  status === "applied"
    ? "Approved"
    : String(status || "").replace(/_/g, " ");

export default function QualityRectificationPage() {
  const { user } = useSelector((state) => state.auth);
  const toast = useToast();
  const now = new Date();
  const currentUserId = personId(user);
  const isOperation = String(user?.department || "").trim().toLowerCase() === "operation";
  const [period, setPeriod] = useState({
    month: now.getMonth() + 1,
    year: now.getFullYear(),
  });
  const [rectifications, setRectifications] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [uploadForm, setUploadForm] = useState({ file: null });
  const [reviewNote, setReviewNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRectifications(await getQualityRectifications());
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to load rectifications.");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const refreshRegister = useCallback(async () => {
    try {
      setRectifications(await getQualityRectifications());
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to refresh rectifications.");
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") refreshRegister();
    }, 15000);
    return () => window.clearInterval(intervalId);
  }, [refreshRegister]);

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
    if (!uploadForm.file) {
      toast.error("Choose a rectification workbook.");
      return;
    }
    run(
      async () => {
        await uploadQualityRectification({
          file: uploadForm.file,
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
      const baseName = (selected.originalName || "rectification").replace(
        /\.(xlsx|xls)$/i,
        "",
      );
      link.download = `${baseName} - rectification review.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to download rectification.");
    }
  };

  const handleUpdatedReviewUpload = async (event) => {
    const file = event.target.files?.[0] || null;
    event.target.value = "";
    if (!file || !selected) return;
    if (!/\.(xls|xlsx)$/i.test(file.name)) {
      toast.error("Choose an Excel review workbook (.xls or .xlsx).");
      return;
    }
    await run(
      () => uploadQualityRectificationReview(selected._id, file),
      "Updated review workbook uploaded. Before / after values are refreshed.",
    );
  };

  return (
    <div className="space-y-6">
      <header className="rounded-2xl bg-gradient-to-br from-indigo-700 via-indigo-600 to-blue-600 p-6 text-white shadow-lg">
        <p className="text-sm font-semibold text-orange-100">Month-end rectification</p>
        <h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">Campaign rectification</h1>
        <p className="mt-2 max-w-3xl text-sm text-orange-50">
          Operation users upload corrected campaign leads. Each workbook is assigned to the mapped Quality Analyst from QA reporting settings; managers and Senior QA retain oversight.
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
              <p className="mt-1 text-xs text-slate-500">
                Uploaded by {personName(item.uploadedBy)} · {item.assignedTo ? `Assigned to ${personName(item.assignedTo)}` : "Shared with all Quality reviewers"}
              </p>
              {item.status === "in_review" && (
                <p className="mt-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
                  Working now: {personName(item.workingBy)}
                </p>
              )}
              <span className="mt-2 inline-flex rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold capitalize dark:bg-slate-800">{statusLabel(item.status)}</span>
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
              <p className="mt-1 text-sm font-medium text-slate-700 dark:text-slate-300">
                Status: {statusLabel(selected.status)}
                {" · "}
                {selected.status === "in_review"
                  ? `Working by ${personName(selected.workingBy)}`
                  : selected.status === "pending"
                    ? "Not currently claimed"
                    : `Reviewed by ${personName(selected.reviewedBy)}`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={handleDownload} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold dark:border-slate-700">
                <Download size={15} /> Download color-coded review
              </button>
              {!isOperation && (
                <label className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white ${busy || !["pending", "in_review"].includes(selected.status) || (selected.status === "in_review" && personId(selected.workingBy) !== currentUserId) ? "pointer-events-none opacity-50" : ""}`}>
                  <Upload size={15} /> Upload updated review
                  <input
                    type="file"
                    accept=".xls,.xlsx"
                    disabled={
                      busy ||
                      !["pending", "in_review"].includes(selected.status) ||
                      (
                        selected.status === "in_review" &&
                        personId(selected.workingBy) !== currentUserId
                      )
                    }
                    className="sr-only"
                    onChange={handleUpdatedReviewUpload}
                  />
                </label>
              )}
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2 text-sm">
            <span className="rounded-full bg-emerald-50 px-3 py-1 font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
              {selected.changes?.length || 0} field changes
            </span>
            <span className={`rounded-full px-3 py-1 font-semibold ${selected.unmatchedRows?.length ? "bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200" : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"}`}>
              {selected.unmatchedRows?.length || 0} unmatched rows
            </span>
          </div>
          {selected.status === "pending" &&
            !isOperation &&
            selected.unmatchedRows?.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run(
                    () => reanalyzeQualityRectification(selected._id),
                    "Row matching refreshed against this month's campaign workbooks.",
                  )
                }
                className="mt-3 min-h-9 rounded-lg border border-indigo-300 px-3 py-1.5 text-sm font-semibold text-indigo-700 dark:border-indigo-800 dark:text-indigo-300"
              >
                Recheck row matching
              </button>
            )}
          {selected.changes?.length ? (
            <div className="mt-3 max-h-[30rem] overflow-auto rounded-lg border border-slate-200 dark:border-slate-700">
              <table className="min-w-full text-left text-sm">
                <thead className="sticky top-0 bg-slate-100 text-xs uppercase tracking-wide text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-2">Campaign</th>
                    <th className="px-3 py-2">Employee</th>
                    <th className="px-3 py-2">Lead email</th>
                    <th className="px-3 py-2">LinkedIn profile</th>
                    <th className="px-3 py-2">Updated field</th>
                    <th className="px-3 py-2">Before</th>
                    <th className="px-3 py-2">Proposed</th>
                    <th className="px-3 py-2">Campaign row</th>
                  </tr>
                </thead>
                <tbody>
                  {selected.changes.map((change, index) => (
                    <tr key={`${change.fileId}-${change.sourceRowIndex}-${change.sourceColumnIndex}-${index}`} className="border-t border-slate-100 dark:border-slate-800">
                      <td className="px-3 py-3">{change.campaignName}</td>
                      <td className="px-3 py-3">{change.employeeCode} · {change.employeeName}</td>
                      <td className="max-w-64 break-all px-3 py-3">{valueText(change.leadEmailAddress)}</td>
                      <td className="max-w-64 break-all px-3 py-3">{valueText(change.linkedInProfileLink)}</td>
                      <td className="px-3 py-3 font-semibold">{change.columnName}</td>
                      <td className="bg-rose-50 px-3 py-3 text-rose-800 dark:bg-rose-950/30 dark:text-rose-200">{valueText(change.before)}</td>
                      <td className="bg-emerald-50 px-3 py-3 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">{valueText(change.after)}</td>
                      <td className="px-3 py-3">{change.sourceRowIndex}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300">
              No matching field changes were found. Check the unmatched rows or download the review workbook for details.
            </p>
          )}
          {selected.unmatchedRows?.length > 0 && (
            <div className="mt-4 overflow-hidden rounded-lg border border-amber-200 dark:border-amber-900">
              <div className="border-b border-amber-200 bg-amber-50 px-4 py-3 dark:border-amber-900 dark:bg-amber-950/30">
                <h3 className="font-semibold text-amber-900 dark:text-amber-200">
                  Unmatched rows ({selected.unmatchedRows.length})
                </h3>
                <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">
                  These rows were not included in the proposed update.
                </p>
              </div>
              <div className="max-h-80 overflow-auto">
                <table className="min-w-full text-left text-sm">
                  <thead className="sticky top-0 bg-white text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2">Workbook row</th>
                      <th className="px-3 py-2">Campaign</th>
                      <th className="px-3 py-2">Employee</th>
                      <th className="px-3 py-2">Email address</th>
                      <th className="px-3 py-2">LinkedIn profile</th>
                      <th className="px-3 py-2">Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selected.unmatchedRows.map((row) => (
                      <tr key={row.rowNumber} className="border-t border-slate-100 dark:border-slate-800">
                        <td className="px-3 py-2">{row.rowNumber}</td>
                        <td className="px-3 py-2">{row.campaignName || "(not provided)"}</td>
                        <td className="px-3 py-2">{row.employeeCode} · {row.employeeName}</td>
                        <td className="max-w-64 break-all px-3 py-2">{valueText(row.emailAddress)}</td>
                        <td className="max-w-64 break-all px-3 py-2">{valueText(row.linkedInProfileLink)}</td>
                        <td className="px-3 py-2 text-amber-800 dark:text-amber-200">{row.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          {selected.status === "pending" && !isOperation && (
            <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-slate-200 pt-5 dark:border-slate-800">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run(
                    () =>
                      claimQualityRectification(selected._id, {
                        action: "start",
                      }),
                    "You are now working on this rectification.",
                  )
                }
                className="min-h-10 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white"
              >
                Start working
              </button>
              <button
                type="button"
                disabled={
                  busy ||
                  !selected.changes?.length ||
                  selected.unmatchedRows?.length > 0
                }
                onClick={() =>
                  run(
                    () =>
                      reviewQualityRectification(selected._id, {
                        action: "apply",
                        note: reviewNote,
                      }),
                    "Approved and updated the campaign data.",
                  )
                }
                className="min-h-10 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                Approve & update data
              </button>
              {selected.unmatchedRows?.length > 0 && (
                <p className="w-full text-sm text-amber-700 dark:text-amber-300">
                  Recheck and match all rows before approval is enabled.
                </p>
              )}
            </div>
          )}
          {selected.status === "in_review" &&
            personId(selected.workingBy) !== currentUserId && (
              <p className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                This rectification is being worked on by{" "}
                {personName(selected.workingBy)}.
              </p>
            )}
          {selected.status === "in_review" &&
            personId(selected.workingBy) === currentUserId && (
              <div className="mt-5 flex flex-wrap items-end gap-3 border-t border-slate-200 pt-5 dark:border-slate-800">
                <label className="grid min-w-72 flex-1 gap-1.5 text-sm font-medium">
                  Review note
                  <input value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} placeholder="Required when rejecting" className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950" />
                </label>
                <button type="button" disabled={busy || !selected.changes?.length || selected.unmatchedRows?.length > 0} onClick={() => run(() => reviewQualityRectification(selected._id, { action: "apply", note: reviewNote }), "Approved and updated the campaign data.")} className="min-h-10 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">Approve & update data</button>
                <button type="button" disabled={busy || !reviewNote.trim()} onClick={() => run(() => reviewQualityRectification(selected._id, { action: "reject", note: reviewNote }), "Rectification rejected.")} className="min-h-10 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold dark:border-slate-700">Reject</button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    run(
                      () =>
                        claimQualityRectification(selected._id, {
                          action: "stop",
                        }),
                      "You released this rectification for another reviewer.",
                    )
                  }
                  className="min-h-10 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold dark:border-slate-700"
                >
                  Release work
                </button>
              </div>
            )}
        </section>
      )}
    </div>
  );
}
