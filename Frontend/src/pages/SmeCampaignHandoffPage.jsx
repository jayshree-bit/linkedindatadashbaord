import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, RefreshCw, Upload } from "lucide-react";
import ReactSelect from "react-select";
import { useToast } from "../components/Feedbackprovider";
import {
  getQualityCampaignWorkTypes,
  QUALITY_CAMPAIGN_TYPES,
} from "../constants/qualityCampaignTypes";
import {
  downloadQualityCampaignHandoff,
  getQualityCampaignGroups,
  getQualityCampaignHandoffs,
  renameQualityCampaign,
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
  const [campaignGroups, setCampaignGroups] = useState([]);
  const [campaignSelection, setCampaignSelection] = useState("");
  const [campaignName, setCampaignName] = useState("");
  const [campaignType, setCampaignType] = useState("database");
  const [campaignKind, setCampaignKind] = useState("CDQA");
  const [campaignKinds, setCampaignKinds] = useState(["CDQA"]);
  const [campaignPriority, setCampaignPriority] = useState("normal");
  const [handoffs, setHandoffs] = useState([]);
  const [file, setFile] = useState(null);
  const [sentAt, setSentAt] = useState(() => localDateTimeValue(new Date()));
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [campaignRows, handoffRows] = await Promise.all([
        getQualityCampaignGroups(),
        getQualityCampaignHandoffs(),
      ]);
      setCampaignGroups(campaignRows);
      setHandoffs(handoffRows);
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to load campaign sends.");
    } finally {
      setLoading(false);
    }
  }, [toast]);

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
    if (!file || !campaignSelection) {
      toast.error("Choose a campaign and workbook.");
      return;
    }
    if (campaignSelection === "new" && !campaignName.trim()) {
      toast.error("Enter a campaign name.");
      return;
    }
    setBusy(true);
    try {
      await uploadQualityCampaignHandoff({
        file,
        month: period.month,
        year: period.year,
        sentAt,
        campaignName: campaignSelection === "new"
          ? campaignName
          : campaignGroups.find(
              (group) => group.campaignId === campaignSelection,
            )?.campaignName || "",
        campaignId:
          campaignSelection !== "new" ? campaignSelection : "",
        campaignType,
        campaignKind,
        campaignKinds,
        campaignPriority,
      });
      setFile(null);
      setCampaignSelection("");
      setCampaignName("");
      toast.success("Campaign created successfully.");
      await load();
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to send campaign file.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCampaign = async () => {
    const campaign = campaignGroups.find(
      (group) => group.campaignId === campaignSelection,
    );
    if (!campaign?.fileId || !campaignName.trim()) {
      toast.error("Choose an existing campaign and enter its name.");
      return;
    }
    if (!campaignKinds.length) {
      toast.error("Choose at least one work type.");
      return;
    }
    setBusy(true);
    try {
      await renameQualityCampaign(campaign.fileId, {
        campaignName: campaignName.trim(),
        campaignType,
        campaignKinds,
        priority: campaignPriority,
      });
      toast.success("Campaign details updated.");
      await load();
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to update campaign details.");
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
        <h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">Create Campaign</h1>
        <p className="mt-2 max-w-3xl text-sm text-orange-50">
          Create a campaign workbook and send it to Quality Management by 12:00 AM IST (midnight).
        </p>
      </header>

      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">Create campaign and upload file</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Files uploaded after 12:00 AM IST (midnight) are not accepted for on-time delivery.
        </p>
        <form onSubmit={handleUpload} className="mt-4 space-y-4">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          <label className="grid gap-1.5 text-sm font-medium md:col-span-2 xl:col-span-2">
            Campaign
            <select
              required
              value={campaignSelection}
              onChange={(event) => {
                const value = event.target.value;
                setCampaignSelection(value);
                if (value === "new") {
                  setCampaignName("");
                  setCampaignType("database");
                  setCampaignKind("CDQA");
                  setCampaignKinds(["CDQA"]);
                  setCampaignPriority("normal");
                  return;
                }
                if (!value) {
                  setCampaignName("");
                  return;
                }
                const group = campaignGroups.find(
                  (item) => item.campaignId === value,
                );
                if (group) {
                  setCampaignName(group.campaignName);
                  setCampaignType(group.campaignType);
                  setCampaignKind(group.campaignKind);
                  setCampaignKinds(
                    group.campaignKinds?.length
                      ? group.campaignKinds
                      : [group.campaignKind].filter(Boolean),
                  );
                  setCampaignPriority(group.priority);
                }
              }}
              className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">Select campaign</option>
              {campaignGroups.map((group) => (
                <option key={group.campaignId} value={group.campaignId}>
                  {group.campaignName}
                </option>
              ))}
              <option value="new">Create new campaign</option>
            </select>
          </label>
          {campaignSelection && (
            <>
              <label className="grid min-w-0 gap-1.5 text-sm font-medium md:col-span-2 xl:col-span-2">
                {campaignSelection === "new" ? "New campaign name" : "Campaign name"}
                <input
                  required
                  value={campaignName}
                  onChange={(event) => setCampaignName(event.target.value)}
                  className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
              <label className="grid min-w-0 gap-1.5 text-sm font-medium">
                Campaign type
                <select
                  value={campaignType}
                  onChange={(event) => {
                    const nextType = event.target.value;
                    const allowedKinds = getQualityCampaignWorkTypes(nextType)
                      .map((option) => option.value);
                    const nextKinds = campaignKinds.filter((kind) =>
                      allowedKinds.includes(kind),
                    );
                    setCampaignType(nextType);
                    setCampaignKinds(nextKinds.length ? nextKinds : allowedKinds.slice(0, 1));
                    setCampaignKind(
                      nextKinds[0] || allowedKinds[0] || "",
                    );
                  }}
                  className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                >
                  {QUALITY_CAMPAIGN_TYPES.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </label>
              <label className="grid min-w-0 gap-1.5 text-sm font-medium">
                Work type
                <ReactSelect
                  isMulti
                  closeMenuOnSelect={false}
                  options={getQualityCampaignWorkTypes(campaignType)}
                  value={getQualityCampaignWorkTypes(campaignType).filter((option) =>
                    campaignKinds.includes(option.value),
                  )}
                  onChange={(selected) =>
                    {
                      const kinds = (selected || []).map((option) => option.value);
                      setCampaignKinds(kinds);
                      setCampaignKind(kinds[0] || "");
                    }
                  }
                  placeholder="Select CD, CDQA, or Calling File"
                  classNamePrefix="campaign-work-type"
                />
              </label>
              <label className="grid min-w-0 gap-1.5 text-sm font-medium">
                Priority
                <select
                  value={campaignPriority}
                  onChange={(event) => setCampaignPriority(event.target.value)}
                  className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </label>
            </>
          )}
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
            <div className="flex min-h-10 items-center gap-3 rounded-lg border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-950">
              <label className="cursor-pointer rounded-md bg-orange-600 px-3 py-2 text-xs font-semibold text-white">
                Choose file
                <input
                  key={file ? "file-selected" : "file-empty"}
                  required
                  type="file"
                  accept=".xls,.xlsx"
                  onChange={(event) => setFile(event.target.files?.[0] || null)}
                  className="sr-only"
                />
              </label>
              <span className="min-w-0 truncate text-xs text-slate-500 dark:text-slate-400">
                {file?.name || "No file chosen"}
              </span>
            </div>
          </label>
          <div className="md:col-span-2 xl:col-span-5">
            {campaignSelection && campaignSelection !== "new" && (
              <button
                type="button"
                onClick={handleSaveCampaign}
                disabled={busy}
                className="mr-3 inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200"
              >
                Save campaign details
              </button>
            )}
            <button disabled={busy} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white">
              <Upload size={16} /> Send campaign file
            </button>
          </div>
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
                <th className="px-3 py-2">Campaign</th>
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
                  <td className="px-3 py-3">{handoff.campaignName || "Campaign"}</td>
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
