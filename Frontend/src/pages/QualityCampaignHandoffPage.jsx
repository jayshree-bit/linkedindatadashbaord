import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { useToast } from "../components/Feedbackprovider";
import {
  getQualityCampaignWorkTypes,
  QUALITY_CAMPAIGN_TYPES,
} from "../constants/qualityCampaignTypes";
import {
  createQualityCampaignFromHandoff,
  downloadQualityCampaignHandoff,
  getQualityCampaignHandoffRows,
  getQualityCampaignHandoffs,
  getQualityManagementFiles,
} from "../services/qualityManagementService";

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

export default function QualityCampaignHandoffPage() {
  const toast = useToast();
  const [handoffs, setHandoffs] = useState([]);
  const [campaignFiles, setCampaignFiles] = useState([]);
  const [existingCampaignId, setExistingCampaignId] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [rowData, setRowData] = useState(null);
  const [campaignForm, setCampaignForm] = useState({
    campaignName: "",
    campaignDate: "",
    campaignType: "database",
    campaignKind: "CDQA",
    priority: "normal",
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [handoffRows, files] = await Promise.all([
        getQualityCampaignHandoffs(),
        getQualityManagementFiles(),
      ]);
      setHandoffs(handoffRows);
      setCampaignFiles(files);
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to load campaign handoffs.");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const selected = useMemo(
    () =>
      handoffs.find(
        (handoff) => String(handoff._id) === String(selectedId),
      ),
    [handoffs, selectedId],
  );

  const handleDownload = async () => {
    if (!selected) return;
    try {
      const blob = await downloadQualityCampaignHandoff(selected._id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = selected.originalName || "campaign.xlsx";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to download campaign file.");
    }
  };

  const handleViewRows = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      setRowData(
        await getQualityCampaignHandoffRows(selected._id, {
          offset: 0,
          limit: 500,
        }),
      );
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to view campaign rows.");
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCampaign = async (event) => {
    event.preventDefault();
    if (!selected || !campaignForm.campaignName.trim()) {
      toast.error("Select a handoff and enter the campaign name.");
      return;
    }
    setBusy(true);
    try {
      await createQualityCampaignFromHandoff(selected._id, {
        ...campaignForm,
        existingCampaignId,
      });
      toast.success("Campaign created from the SME handoff.");
      setCampaignForm({
        campaignName: "",
        campaignDate: "",
        campaignType: "database",
        campaignKind: "CDQA",
        priority: "normal",
      });
      await load();
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to create campaign.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <header className="rounded-2xl bg-gradient-to-br from-indigo-700 via-indigo-600 to-blue-600 p-6 text-white shadow-lg">
        <p className="text-sm font-semibold text-orange-100">SME campaign delivery</p>
        <h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">Campaign handoffs</h1>
        <p className="mt-2 max-w-3xl text-sm text-orange-50">
          Download or view SME campaign files, then create a Quality Management campaign.
        </p>
      </header>

      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Received campaign files</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">Select a file to download, view rows, or create a campaign.</p>
          </div>
          <button type="button" onClick={load} disabled={loading} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold dark:border-slate-700">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {loading ? (
            <p className="text-sm text-slate-500">Loading…</p>
          ) : handoffs.length === 0 ? (
            <p className="text-sm text-slate-500">No campaign files have been sent.</p>
          ) : handoffs.map((handoff) => (
            <button key={handoff._id} type="button" onClick={() => { setSelectedId(handoff._id); setRowData(null); }} className={`rounded-lg border p-4 text-left ${String(selectedId) === String(handoff._id) ? "border-orange-500 bg-orange-50 dark:bg-orange-950/20" : "border-slate-200 dark:border-slate-700"}`}>
              <p className="font-semibold text-slate-900 dark:text-white">{handoff.originalName}</p>
              <p className="mt-1 text-xs text-slate-500">Sent by {personName(handoff.uploadedBy)} · {dateTime(handoff.uploadedAt)} · {handoff.leadCount} leads</p>
              <p className="mt-1 text-xs text-slate-500">{handoff.onTime ? "Sent before 12 PM" : "Sent after 12 PM"} · {handoff.status}</p>
            </button>
          ))}
        </div>
      </section>

      {selected && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">{selected.originalName}</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">Sent by {personName(selected.uploadedBy)} · {dateTime(selected.uploadedAt)}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={handleDownload} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold dark:border-slate-700">
                <Download size={15} /> Download file
              </button>
              <button type="button" disabled={busy} onClick={handleViewRows} className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold dark:border-slate-700">View rows</button>
            </div>
          </div>

          {rowData && (
            <div className="mt-5 overflow-x-auto">
              <p className="mb-3 text-sm font-semibold">{rowData.leadCount} lead rows</p>
              <table className="min-w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-700">
                    {rowData.columns.map((column) => <th key={column.key} className="px-3 py-2">{column.name}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {rowData.rows.map((row) => (
                    <tr key={row.id} className="border-b border-slate-100 dark:border-slate-800">
                      {rowData.columns.map((column) => <td key={column.key} className="whitespace-nowrap px-3 py-2">{row[column.key] || "—"}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {selected.status !== "created" ? (
            <form onSubmit={handleCreateCampaign} className="mt-5 grid gap-4 border-t border-slate-200 pt-5 dark:border-slate-800 md:grid-cols-2 xl:grid-cols-5">
              <label className="grid gap-1.5 text-sm font-medium">
                Existing campaign
                <select
                  value={existingCampaignId}
                  onChange={(event) => {
                    const campaignId = event.target.value;
                    setExistingCampaignId(campaignId);
                    const existing = campaignFiles.find(
                      (file) => String(file.campaignId || file.campaignKey) === campaignId,
                    );
                    if (existing) {
                      setCampaignForm((current) => ({
                        ...current,
                        campaignName: existing.campaignName,
                        campaignType: existing.campaignType,
                        campaignKind: existing.campaignKind,
                        priority: existing.priority,
                      }));
                    }
                  }}
                  className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">Create new campaign</option>
                  {campaignFiles.map((file) => {
                    const campaignId = String(file.campaignId || file.campaignKey);
                    return (
                      <option key={campaignId} value={campaignId}>
                        {file.campaignName}
                      </option>
                    );
                  })}
                </select>
              </label>
              <label className="grid gap-1.5 text-sm font-medium">Campaign name<input required value={campaignForm.campaignName} onChange={(event) => setCampaignForm({ ...campaignForm, campaignName: event.target.value })} className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950" /></label>
              <label className="grid gap-1.5 text-sm font-medium">Campaign date<input type="date" value={campaignForm.campaignDate} onChange={(event) => setCampaignForm({ ...campaignForm, campaignDate: event.target.value })} className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950" /></label>
              <label className="grid gap-1.5 text-sm font-medium">
                Campaign type
                <select
                  value={campaignForm.campaignType}
                  onChange={(event) => {
                    const campaignType = event.target.value;
                    const workTypes = getQualityCampaignWorkTypes(campaignType);
                    setCampaignForm((current) => ({
                      ...current,
                      campaignType,
                      campaignKind: workTypes.some(
                        (option) => option.value === current.campaignKind,
                      )
                        ? current.campaignKind
                        : workTypes[0]?.value || "",
                    }));
                  }}
                  className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                >
                  {QUALITY_CAMPAIGN_TYPES.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1.5 text-sm font-medium">Work type<select value={campaignForm.campaignKind} onChange={(event) => setCampaignForm({ ...campaignForm, campaignKind: event.target.value })} className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950">{getQualityCampaignWorkTypes(campaignForm.campaignType).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
              <label className="grid gap-1.5 text-sm font-medium">Priority<select value={campaignForm.priority} onChange={(event) => setCampaignForm({ ...campaignForm, priority: event.target.value })} className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select></label>
              <div className="md:col-span-2 xl:col-span-5"><button disabled={busy} className="min-h-10 rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white">Create campaign</button></div>
            </form>
          ) : (
            <p className="mt-5 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300">Campaign created: {selected.createdFileId?.campaignName || "Campaign"}</p>
          )}
        </section>
      )}
    </div>
  );
}
