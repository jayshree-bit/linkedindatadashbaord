import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, RefreshCw, Upload } from "lucide-react";
import { useToast } from "../components/Feedbackprovider";
import {
  downloadQualityCampaignHandoff,
  getQualityCampaignManagers,
  getQualityCampaignHandoffs,
  uploadQualityCampaignHandoff,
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

const localDateTimeValue = (date) => {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

export default function SmeCampaignHandoffPage() {
  const toast = useToast();
  const now = new Date();
  const [period, setPeriod] = useState({
    month: now.getMonth() + 1,
    year: now.getFullYear(),
  });
  const [managers, setManagers] = useState([]);
  const [handoffs, setHandoffs] = useState([]);
  const [assignedTo, setAssignedTo] = useState("");
  const [file, setFile] = useState(null);
  const [sentAt, setSentAt] = useState(() => localDateTimeValue(new Date()));
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [managerRows, handoffRows] = await Promise.all([
        getQualityCampaignManagers(),
        getQualityCampaignHandoffs(),
      ]);
      setManagers(managerRows);
      setHandoffs(handoffRows);
      if (managerRows.length && !assignedTo) {
        setAssignedTo(String(managerRows[0]._id));
      }
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to load campaign sends.");
    } finally {
      setLoading(false);
    }
  }, [assignedTo, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const filteredHandoffs = useMemo(
    () =>
      handoffs.filter(
        (handoff) =>
          Number(handoff.month) === period.month &&
          Number(handoff.year) === period.year,
      ),
    [handoffs, period.month, period.year],
  );

  const handleUpload = async (event) => {
    event.preventDefault();
    if (!file || !assignedTo) {
      toast.error("Choose a campaign workbook and Quality Analyst manager.");
      return;
    }
    setBusy(true);
    try {
      await uploadQualityCampaignHandoff({
        file,
        assignedTo,
        month: period.month,
        year: period.year,
        sentAt,
      });
      setFile(null);
      toast.success("Campaign file sent to the Quality Analyst manager.");
      await load();
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to send campaign file.");
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = async (handoff) => {
    try {
      const blob = await downloadQualityCampaignHandoff(handoff._id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = handoff.originalName || "campaign.xlsx";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to download campaign file.");
    }
  };

  return (
    <div className="space-y-6">
      <header className="rounded-2xl bg-gradient-to-br from-indigo-700 via-indigo-600 to-blue-600 p-6 text-white shadow-lg">
        <p className="text-sm font-semibold text-orange-100">SME delivery</p>
        <h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">Campaign Send File</h1>
        <p className="mt-2 max-w-3xl text-sm text-orange-50">
          Upload and send campaign files to the Quality Analyst manager before 12:00 PM EST (10:30 PM IST).
        </p>
      </header>

      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">Send campaign file</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Files uploaded after 12:00 PM EST (10:30 PM IST) are not accepted for on-time delivery.
        </p>
        <form onSubmit={handleUpload} className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-5">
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
            Quality Analyst manager
            <select required value={assignedTo} onChange={(event) => setAssignedTo(event.target.value)} className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950">
              <option value="">Select manager</option>
              {managers.map((manager) => <option key={manager._id} value={manager._id}>{personName(manager)}</option>)}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Send date/time
            <input
              required
              type="datetime-local"
              value={sentAt}
              onChange={(event) => setSentAt(event.target.value)}
              className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
            />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Campaign workbook
            <input key={file ? "file-selected" : "file-empty"} required type="file" accept=".xls,.xlsx" onChange={(event) => setFile(event.target.files?.[0] || null)} className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950" />
          </label>
          <div className="md:col-span-2 xl:col-span-5">
            <button disabled={busy} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white">
              <Upload size={16} /> Send campaign file
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Sent campaign files</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">{MONTHS[period.month - 1]} {period.year}</p>
          </div>
          <button type="button" onClick={load} disabled={loading} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold dark:border-slate-700">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-700">
                <th className="px-3 py-2">File</th>
                <th className="px-3 py-2">Sent</th>
                <th className="px-3 py-2">Manager</th>
                <th className="px-3 py-2">Rows</th>
                <th className="px-3 py-2">Delivery</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredHandoffs.map((handoff) => (
                <tr key={handoff._id} className="border-b border-slate-100 dark:border-slate-800">
                  <td className="px-3 py-3 font-semibold">{handoff.originalName}</td>
                  <td className="px-3 py-3">{dateTime(handoff.uploadedAt)}</td>
                  <td className="px-3 py-3">{personName(handoff.assignedTo)}</td>
                  <td className="px-3 py-3">{handoff.leadCount}</td>
                  <td className="px-3 py-3">{handoff.onTime ? "Before 12 PM EST" : "After 12 PM EST"}</td>
                  <td className="px-3 py-3 capitalize">{handoff.status}</td>
                  <td className="px-3 py-3">
                    <button type="button" onClick={() => handleDownload(handoff)} className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2 py-1 text-xs font-semibold dark:border-slate-700">
                      <Download size={13} /> Download
                    </button>
                  </td>
                </tr>
              ))}
              {!filteredHandoffs.length && (
                <tr><td colSpan={7} className="px-3 py-6 text-center text-slate-500">No campaign files sent for this month.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
