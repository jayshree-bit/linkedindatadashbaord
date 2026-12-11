import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import DataGridPage from "../components/DataGridPage";
import {
  AlertTriangle,
  BadgeCheck,
  BarChart3,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  ListChecks,
  MessageSquareText,
  RefreshCw,
  Settings,
  Upload,
  Users,
} from "lucide-react";
import { useSelector } from "react-redux";
import { useConfirm, useToast } from "../components/Feedbackprovider";
import { can } from "../features/authSlice";
import {
  assignQualityCampaignFile,
  createQualityIssue,
  createQualityTask,
  downloadQualityAuditFile,
  downloadQualityCampaignFile,
  getEmailMarketingRecipients,
  getQualityNewsletterHandoffs,
  getQualityNewsletterHandoffRows,
  downloadQualityNewsletterHandoffFile,
  uploadQualityNewsletterHandoff,
  finalizeQualityMonthlyScore,
  getQualityCampaignFileRows,
  getQualityManagementAssignments,
  getQualityManagementFiles,
  getQualityManagementIssues,
  getQualityManagementOverview,
  getQualityManagementSettings,
  getQualityManagementTasks,
  getQualityManagementUsers,
  getQualityFeedback,
  getQualityFeedbackOptions,
  getQualityMonthlyScores,
  pauseQualityAssignment,
  requestQualityExtension,
  resumeQualityAssignment,
  reviewQualityAssignment,
  reviewQualityExtension,
  reviewQualityIssue,
  reviewQualityFeedbackEntry,
  reviewQualitySeniorAssignment,
  reviewQualityTask,
  startQualityAssignment,
  startQualityTask,
  saveQualityFeedbackTracker,
  submitQualityFeedbackEntry,
  submitQualityAssignment,
  sendQualityNewsletterHandoff,
  submitQualityTask,
  updateQualityManagementSettings,
  uploadQualityCampaignFile,
} from "../services/qualityManagementService";

const TABS = [
  { id: "files", label: "Campaign files", icon: FileSpreadsheet },
  { id: "newsletter", label: "Newsletter Promotion", icon: Upload },
  { id: "assignments", label: "Assignments", icon: ClipboardCheck },
  { id: "tasks", label: "Ad-hoc tasks", icon: ListChecks },
  { id: "issues", label: "Accuracy & escalations", icon: AlertTriangle },
  { id: "feedback", label: "RA feedback KPI", icon: MessageSquareText, qualityAnalystOnly: true },
  { id: "reports", label: "Monthly KPI", icon: BarChart3 },
  { id: "settings", label: "Settings", icon: Settings, managerOnly: true },
];

const initialForm = {
  campaignName: "",
  campaignDate: "",
  campaignType: "database",
  campaignKind: "CDQA",
  priority: "normal",
};

const defaultMonth = () => {
  const now = new Date();
  return { month: now.getMonth() + 1, year: now.getFullYear() };
};

const dateTime = (value) =>
  value ? new Date(value).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "—";
const formatNumber = (value) => new Intl.NumberFormat("en-IN").format(Number(value) || 0);
const isInReportingMonth = (value, month, year) => {
  if (!value) return false;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "numeric",
  }).formatToParts(date);
  return Number(parts.find((part) => part.type === "month")?.value) === month &&
    Number(parts.find((part) => part.type === "year")?.value) === year;
};
const formatShiftTime = (value) => {
  const [hours, minutes] = String(value || "").split(":").map(Number);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return value || "—";
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`;
};
const formatElapsedMinutes = (value) => {
  if (value == null) return "—";
  const days = Math.floor(value / 1440);
  const hours = Math.floor((value % 1440) / 60);
  const minutes = value % 60;
  return [
    days ? `${days}d` : "",
    hours ? `${hours}h` : "",
    minutes ? `${minutes}m` : "",
  ].filter(Boolean).join(" ") || "0m";
};
const formatAuditUploadResult = (assignment) => {
  if (!assignment?.auditFileUploads?.length) return "Not uploaded";
  if (assignment.auditUploadOnTime === true) return "Delivered on time — no delay";
  const delayMinutes = Number(assignment.auditUploadDelayMinutes) || 0;
  return delayMinutes > 0
    ? `Delayed by ${formatElapsedMinutes(delayMinutes)}`
    : "Delayed by less than 1m";
};
const personName = (person) =>
  person?.name || person?.username || person?.employeeCode || person?.email || "Unassigned";
const personEmail = (person) => person?.email || "Email unavailable";
const reviewPersonForAssignment = (assignment, currentUser) =>
  assignment?.seniorReviewerId ||
  (["submitted", "senior_review"].includes(assignment?.status) ? currentUser : null);
const qualityHistoryLabel = (event) => ({
  assigned: "Campaign assigned",
  reassigned: "Campaign reassigned",
  downloaded: "Original campaign downloaded",
  "source-downloaded-by-senior-reviewer": "Original campaign downloaded by Senior QA",
  started: "Audit started",
  "audit-file-uploaded": "Audit workbook uploaded",
  paused: "Audit paused",
  resumed: "Audit resumed",
  "sent-for-senior-review": "Sent for Senior QA review",
  "senior-approved": "Senior QA approved",
  "senior-returned": "Returned by Senior QA",
  approved: "Manager approved",
  returned: "Returned by manager",
}[event] || String(event || "Activity").replaceAll("-", " ").replaceAll("_", " "));

function Field({ label, children, className = "" }) {
  return (
    <label className={`grid gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-200 ${className}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}

function Input({ className = "", ...props }) {
  return (
    <input
      {...props}
      className={`min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:ring-orange-950 ${className}`}
    />
  );
}

function Select({ className = "", children, ...props }) {
  return (
    <select
      {...props}
      className={`min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-orange-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 ${className}`}
    >
      {children}
    </select>
  );
}

function Button({ children, variant = "primary", className = "", ...props }) {
  const styles = variant === "secondary"
    ? "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
    : variant === "danger"
      ? "bg-rose-600 text-white hover:bg-rose-700"
      : "bg-orange-600 text-white hover:bg-orange-700";
  return (
    <button
      {...props}
      className={`inline-flex min-h-9 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${styles} ${className}`}
    >
      {children}
    </button>
  );
}

function Panel({ title, description, actions, children }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">{title}</h2>
          {description && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

function StatusBadge({ value }) {
  const good = ["approved", "completed", "confirmed"].includes(value);
  const warning = ["submitted", "senior_review", "manager_review", "in_progress", "paused", "pending", "rework", "returned"].includes(value);
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${
      good
        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
        : warning
          ? "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"
          : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
    }`}>
      {String(value || "unknown").replaceAll("_", " ")}
    </span>
  );
}

function EmptyState({ children }) {
  return <div className="rounded-xl border border-dashed border-slate-300 px-5 py-10 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">{children}</div>;
}

const gridValueText = (value) => {
  if (value == null) return "";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
};

const matchesQualityColumnFilter = (value, filter) => {
  if (filter.values != null) {
    if (!filter.values.some((selected) => gridValueText(selected) === gridValueText(value))) {
      return false;
    }
  }
  const text = gridValueText(value).toLocaleLowerCase();
  const query = String(filter.text || "").toLocaleLowerCase();
  switch (filter.op) {
    case "equals":
      return text === query;
    case "notEqual":
      return text !== query;
    case "notContains":
      return !text.includes(query);
    case "startsWith":
      return text.startsWith(query);
    case "endsWith":
      return text.endsWith(query);
    case "blank":
      return !text;
    case "notBlank":
      return Boolean(text);
    case "dateRange": {
      if (value == null || value === "") return false;
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return false;
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).formatToParts(date);
      const dateValue = `${parts.find((part) => part.type === "year")?.value}-${parts.find((part) => part.type === "month")?.value}-${parts.find((part) => part.type === "day")?.value}`;
      return (!filter.from || dateValue >= filter.from) &&
        (!filter.to || dateValue <= filter.to);
    }
    default:
      return !query || text.includes(query);
  }
};

function QualityDataGrid({
  title,
  columns,
  rows,
  rowKeyGetter,
  emptyMessage,
}) {
  const [query, setQuery] = useState({
    page: 1,
    limit: 25,
    search: "",
    sortBy: "",
    sortOrder: "asc",
    filters: {},
  });
  const renderersRef = useRef(new Map());
  renderersRef.current = new Map(columns.map((column) => [column.key, column.renderCell]));
  const columnsKey = JSON.stringify(columns.map((column) => [
    column.key,
    column.name,
    column.width,
    column.minWidth,
    column.maxWidth,
    column.dateFilter,
    column.filterType,
  ]));
  const fields = useMemo(
    () => columns.map((column) => ({
      key: column.key,
      name: column.name,
      width: column.width,
      minWidth: column.minWidth,
      maxWidth: column.maxWidth,
      dateFilter: column.dateFilter,
      filterType: column.filterType,
      ...(column.renderCell
        ? {
            renderCell: ({ row, rowIdx }) =>
              renderersRef.current.get(column.key)?.({ row: row.__qualityOriginal, rowIdx }),
          }
        : {}),
    })),
    [columnsKey],
  );
  const gridRows = useMemo(
    () => rows.map((row) => {
      const gridRow = { _id: rowKeyGetter(row), __qualityOriginal: row };
      columns.forEach((column) => {
        const value = column.getValue ? column.getValue(row) : row[column.key];
        gridRow[column.key] = value ?? "";
      });
      return gridRow;
    }),
    [columns, rowKeyGetter, rows],
  );
  const onQueryChange = useCallback((nextQuery) => {
    setQuery(nextQuery);
  }, []);
  const filteredRows = useMemo(() => {
    const search = String(query.search || "").toLocaleLowerCase();
    const activeFilters = Object.entries(query.filters || {});
    let result = gridRows.filter((row) => {
      if (
        search &&
        !fields.some((field) => gridValueText(row[field.key]).toLocaleLowerCase().includes(search))
      ) {
        return false;
      }
      return activeFilters.every(([key, filter]) =>
        matchesQualityColumnFilter(row[key], filter),
      );
    });
    if (query.sortBy) {
      const direction = query.sortOrder === "desc" ? -1 : 1;
      result = [...result].sort((left, right) => {
        const a = left[query.sortBy];
        const b = right[query.sortBy];
        const aNumber = Number(a);
        const bNumber = Number(b);
        const order = a !== "" && b !== "" && Number.isFinite(aNumber) && Number.isFinite(bNumber)
          ? aNumber - bNumber
          : gridValueText(a).localeCompare(gridValueText(b), undefined, { numeric: true, sensitivity: "base" });
        return direction * order;
      });
    }
    return result;
  }, [fields, gridRows, query]);
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / query.limit));
  const currentPage = Math.min(query.page, totalPages);
  useEffect(() => {
    if (query.page > totalPages) {
      setQuery((current) => ({ ...current, page: totalPages }));
    }
  }, [query.page, totalPages]);
  const pageRows = filteredRows.slice(
    (currentPage - 1) * query.limit,
    currentPage * query.limit,
  );
  const pagination = {
    page: currentPage,
    limit: query.limit,
    total: filteredRows.length,
    totalPages,
    hasNextPage: currentPage < totalPages,
    hasPrevPage: currentPage > 1,
  };
  const getDistinct = useCallback(
    async (key, valueSearch, options = {}) => {
      const search = String(options.search || "").toLocaleLowerCase();
      const otherFilters = Object.entries(options.filters || {});
      const distinctRows = gridRows.filter((row) => {
        if (
          search &&
          !fields.some((field) => gridValueText(row[field.key]).toLocaleLowerCase().includes(search))
        ) {
          return false;
        }
        return otherFilters.every(([filterKey, filter]) =>
          matchesQualityColumnFilter(row[filterKey], filter),
        );
      });
      const valueQuery = String(valueSearch || "").toLocaleLowerCase();
      const values = [...new Set(distinctRows.map((row) => row[key]))]
        .filter((value) => !valueQuery || gridValueText(value).toLocaleLowerCase().includes(valueQuery))
        .sort((left, right) =>
          gridValueText(left).localeCompare(gridValueText(right), undefined, { numeric: true, sensitivity: "base" }),
        );
      return { values: values.slice(0, 200), hasMore: values.length > 200 };
    },
    [fields, gridRows],
  );
  const externalData = useMemo(
    () => ({
      key: `${title}:${columnsKey}`,
      rows: pageRows,
      pagination,
      onQueryChange,
      getDistinct,
      emptyMessage,
    }),
    [columnsKey, emptyMessage, getDistinct, onQueryChange, pageRows, pagination, title],
  );

  return (
    <DataGridPage
      resource="quality-management"
      title={title}
      fields={fields}
      externalData={externalData}
      embedded
      hideInternalTools
      />
  );
}

export default function QualityManagementPage() {
  const { user } = useSelector((state) => state.auth);
  const toast = useToast();
  const confirm = useConfirm();
  const manager = user?.role?.name === "Admin" ||
    (user?.designation === "Assistant Manager – Quality" &&
      can(user, "qualityManagement", "team"));
  const qualityEmployee = ["Quality Analyst", "Senior Quality Analyst"].includes(user?.designation) &&
    can(user, "qualityManagement", "view");
  const canCreateTasks = manager || qualityEmployee;
  const [tab, setTab] = useState("files");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [overview, setOverview] = useState({});
  const [files, setFiles] = useState([]);
  const [previewFile, setPreviewFile] = useState(null);
  const [previewOffset, setPreviewOffset] = useState(0);
  const [previewData, setPreviewData] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [previewRequestKey, setPreviewRequestKey] = useState(0);
  const [assignments, setAssignments] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [issues, setIssues] = useState([]);
  const [users, setUsers] = useState([]);
  const [emailMarketingRecipients, setEmailMarketingRecipients] = useState([]);
  const [newsletterHandoffs, setNewsletterHandoffs] = useState([]);
  const [selectedNewsletterRowId, setSelectedNewsletterRowId] = useState("");
  const [newsletterRowData, setNewsletterRowData] = useState(null);
  const [newsletterForm, setNewsletterForm] = useState({
    title: "",
    recipientId: "",
    file: null,
  });
  const [settings, setSettings] = useState(null);
  const [scores, setScores] = useState([]);
  const [feedbackTrackers, setFeedbackTrackers] = useState([]);
  const [feedbackOptions, setFeedbackOptions] = useState({ qualityAnalysts: [], researchResources: [] });
  const [period, setPeriod] = useState(defaultMonth);
  const [uploadForm, setUploadForm] = useState(initialForm);
  const [upload, setUpload] = useState(null);
  const [selectedFileId, setSelectedFileId] = useState("");
  const [selectedLeadIndices, setSelectedLeadIndices] = useState([]);
  const [leadSelectionCount, setLeadSelectionCount] = useState("250");
  const [assignmentForm, setAssignmentForm] = useState({
    employeeId: "",
    seniorReviewerId: "",
    tatHours: "",
  });
  const [selectedAssignmentId, setSelectedAssignmentId] = useState("");
  const [selectedHistoryId, setSelectedHistoryId] = useState("");
  const [selectedTaskId, setSelectedTaskId] = useState("");
  const [workForm, setWorkForm] = useState({ auditedLeadCount: "", errorCount: "0" });
  const [pauseReason, setPauseReason] = useState("");
  const [extensionForm, setExtensionForm] = useState({ requestedHours: "1", reason: "" });
  const [reviewNote, setReviewNote] = useState("");
  const [newsletterRecipientId, setNewsletterRecipientId] = useState("");
  const [approvedExtensionHours, setApprovedExtensionHours] = useState("");
  const [feedbackTrackerForm, setFeedbackTrackerForm] = useState({ employeeId: "", assignedRaIds: [] });
  const [feedbackEntryForm, setFeedbackEntryForm] = useState({
    resourceId: "",
    feedbackDate: "",
    feedback: "",
  });
  const [feedbackReviewNotes, setFeedbackReviewNotes] = useState({});
  const [taskForm, setTaskForm] = useState({
    title: "",
    taskType: "ad-hoc",
    employeeId: "",
    fileId: "",
    dueHours: "",
  });
  const [taskWorkForm, setTaskWorkForm] = useState({ auditedLeadCount: "0", errorCount: "0" });
  const [issueForm, setIssueForm] = useState({
    type: "accuracy",
    employeeId: "",
    fileId: "",
    leadCount: "0",
    errorCount: "0",
    description: "",
  });

  const refresh = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const results = await Promise.all([
        getQualityManagementOverview(),
        getQualityManagementFiles(),
        getQualityManagementAssignments(),
        getQualityManagementTasks(),
        getQualityManagementIssues(),
        getQualityManagementSettings(),
        canCreateTasks ? getQualityManagementUsers() : Promise.resolve([]),
        (manager || user?.designation === "Senior Quality Analyst")
          ? getEmailMarketingRecipients()
          : Promise.resolve([]),
        getQualityNewsletterHandoffs({ month: period.month, year: period.year }),
      ]);
      setOverview(results[0]);
      setFiles(results[1]);
      setAssignments(results[2]);
      setTasks(results[3]);
      setIssues(results[4]);
      setSettings(results[5]);
      setUsers(results[6]);
      setEmailMarketingRecipients(results[7]);
      setNewsletterHandoffs(results[8]);
      if (results[6].length) {
        const analyst = results[6].find((employee) => employee.designation === "Quality Analyst");
        const senior = results[6].find((employee) => employee.designation === "Senior Quality Analyst");
        setAssignmentForm((current) => ({
          ...current,
          employeeId: current.employeeId || String(analyst?._id || ""),
          seniorReviewerId: current.seniorReviewerId || String(senior?._id || ""),
        }));
        setTaskForm((current) => ({ ...current, employeeId: String(results[6][0]._id) }));
        setIssueForm((current) => ({ ...current, employeeId: String(results[6][0]._id) }));
      }
    } catch (error) {
      const message = error.response?.data?.message || error.message || "Unable to load Quality Management.";
      setLoadError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, [canCreateTasks, manager, toast, user?.designation, period.month, period.year]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const loadScores = useCallback(async () => {
    try {
      const rows = await getQualityMonthlyScores(period);
      setScores(rows);
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to calculate monthly Quality scores.");
    }
  }, [period, toast]);

  useEffect(() => {
    if (tab === "reports") loadScores();
  }, [tab, loadScores]);

  const loadFeedback = useCallback(async () => {
    try {
      const [trackers, options] = await Promise.all([
        getQualityFeedback(period),
        manager ? getQualityFeedbackOptions() : Promise.resolve(null),
      ]);
      setFeedbackTrackers(trackers);
      if (options) {
        setFeedbackOptions(options);
        setFeedbackTrackerForm((current) => {
          const firstAnalyst = options.qualityAnalysts[0];
          const employeeId = current.employeeId || String(firstAnalyst?._id || "");
          const currentTracker = trackers.find(
            (tracker) => String(tracker.employeeId?._id || tracker.employeeId) === employeeId,
          );
          return {
            ...current,
            employeeId,
            assignedRaIds: (currentTracker?.assignedRaIds || []).map((resource) =>
              String(resource._id || resource),
            ),
          };
        });
      }
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to load monthly RA feedback.");
    }
  }, [manager, period, toast]);

  useEffect(() => {
    if (tab === "feedback") loadFeedback();
  }, [tab, loadFeedback]);

  useEffect(() => {
    if (!selectedNewsletterRowId) {
      setNewsletterRowData(null);
      return;
    }
    getQualityNewsletterHandoffRows(selectedNewsletterRowId, { offset: 0, limit: 500 })
      .then(setNewsletterRowData)
      .catch((error) =>
        toast.error(error.response?.data?.message || "Unable to load newsletter workbook rows."),
      );
  }, [selectedNewsletterRowId, toast]);

  const previewFileId = String(previewFile?._id || "");
  useEffect(() => {
    if (!previewFileId) return undefined;
    let active = true;
    setPreviewLoading(true);
    setPreviewError("");
    getQualityCampaignFileRows(previewFileId, { offset: previewOffset, limit: 200 })
      .then((result) => {
        if (active) setPreviewData(result);
      })
      .catch((error) => {
        if (active) {
          setPreviewError(error.response?.data?.message || error.message || "Unable to load campaign rows.");
        }
      })
      .finally(() => {
        if (active) setPreviewLoading(false);
      });
    return () => {
      active = false;
    };
  }, [previewFileId, previewOffset, previewRequestKey]);

  const selectedFile = useMemo(
    () => files.find((file) => String(file._id) === String(selectedFileId)),
    [files, selectedFileId],
  );
  const previewLeadOwners = useMemo(
    () => new Map((previewData?.assignedLeadOwners || []).map(({ index, employee }) => [index, employee])),
    [previewData?.assignedLeadOwners],
  );
  const campaignHasLeadAllocations = String(selectedFileId) === String(previewFile?._id) &&
    Boolean(previewData?.allRowsAssigned || previewData?.assignedLeadIndices?.length);
  const allocatedLeadCount = previewData
    ? Math.min(
        previewData.leadCount,
        previewData.allRowsAssigned
          ? previewData.leadCount
          : new Set(previewData.assignedLeadIndices || []).size,
      )
    : 0;
  const remainingLeadCount = previewData
    ? Math.max(0, previewData.leadCount - allocatedLeadCount)
    : 0;
  const isCampaignFullyAssigned =
    String(selectedFileId) === String(previewFile?._id) &&
    Boolean(previewData) &&
    remainingLeadCount === 0;
  const selectedAssignment = useMemo(
    () => assignments.find((assignment) => String(assignment._id) === String(selectedAssignmentId)),
    [assignments, selectedAssignmentId],
  );
  const historyAssignment = useMemo(
    () => assignments.find((assignment) => String(assignment._id) === String(selectedHistoryId)),
    [assignments, selectedHistoryId],
  );
  const feedbackTracker = feedbackTrackers.find((tracker) =>
    String(tracker.employeeId?._id || tracker.employeeId) === String(user?._id),
  );
  const feedbackEntries = feedbackTrackers.flatMap((tracker) =>
    (tracker.entries || []).map((entry) => ({
      ...entry,
      qualityAnalyst: tracker.employeeId,
      trackerId: tracker._id,
    })),
  );
  const activeAssignments = assignments.filter((assignment) =>
    ["assigned", "in_progress", "paused", "submitted", "senior_review", "manager_review", "rework"].includes(assignment.status),
  );
  const monthlyAssignmentRows = useMemo(
    () => assignments.filter((assignment) =>
      isInReportingMonth(assignment.assignedAt, period.month, period.year),
    ),
    [assignments, period.month, period.year],
  );
  const monthlyCreatedFileCount = useMemo(
    () => files.filter((file) => isInReportingMonth(file.createdAt, period.month, period.year)).length,
    [files, period.month, period.year],
  );
  const monthlyWorkflowMetrics = useMemo(() => {
    const average = (field) => {
      const values = monthlyAssignmentRows
        .map((assignment) => assignment[field])
        .filter((value) => Number.isFinite(value));
      return values.length
        ? values.reduce((total, value) => total + value, 0) / values.length
        : null;
    };
    return {
      downloaded: monthlyAssignmentRows.filter((assignment) => assignment.downloadedAt).length,
      submitted: monthlyAssignmentRows.filter((assignment) => assignment.auditFileUploads?.length).length,
      approved: monthlyAssignmentRows.filter((assignment) => assignment.status === "approved").length,
      averageDownloadDelay: average("downloadDelayMinutes"),
      averageUploadDelay: average("auditUploadDelayMinutes"),
    };
  }, [monthlyAssignmentRows]);
  const seniorReviewer = user?.designation === "Senior Quality Analyst" &&
    can(user, "qualityManagement", "view");
  const pendingExtensions = assignments.flatMap((assignment) =>
    assignment.extensions
      ?.filter((extension) => extension.status === "pending")
      .map((extension) => ({ ...extension, assignment })) || [],
  );

  const run = async (action, successMessage) => {
    setBusy(true);
    try {
      await action();
      if (successMessage) toast.success(successMessage);
      await refresh();
      if (tab === "feedback") await loadFeedback();
      if (tab === "reports") await loadScores();
    } catch (error) {
      toast.error(error.response?.data?.message || error.message || "The action could not be completed.");
    } finally {
      setBusy(false);
    }
  };

  const handleUpload = (event) => {
    event.preventDefault();
    if (!upload) {
      toast.error("Choose an Excel workbook first.");
      return;
    }
    run(async () => {
      await uploadQualityCampaignFile({ ...uploadForm, file: upload });
      setUpload(null);
      setUploadForm(initialForm);
    }, "Campaign file uploaded.");
  };

  const handleDownloadNewsletter = async (handoff) => {
    try {
      const blob = await downloadQualityNewsletterHandoffFile(handoff._id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = handoff.originalName || "newsletter-promotion.xlsx";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      const downloadedAt = new Date().toISOString();
      setNewsletterHandoffs((current) =>
        current.map((item) =>
          String(item._id) === String(handoff._id)
            ? {
                ...item,
                downloadedAt: item.downloadedAt || downloadedAt,
                lastDownloadedAt: downloadedAt,
                downloadCount: Number(item.downloadCount || 0) + 1,
              }
            : item,
        ),
      );
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to download the newsletter file.");
    }
  };

  const handleNewsletterUpload = (event) => {
    event.preventDefault();
    if (!newsletterForm.file || !newsletterForm.recipientId || !newsletterForm.title.trim()) {
      toast.error("Title, recipient, and workbook are required.");
      return;
    }
    run(
      async () => {
        const handoff = await uploadQualityNewsletterHandoff({
          ...newsletterForm,
          month: period.month,
          year: period.year,
        });
        setNewsletterForm({ title: "", recipientId: "", file: null });
        setNewsletterHandoffs((current) => [
          handoff,
          ...current.filter((item) => String(item._id) !== String(handoff._id)),
        ]);
      },
      "Newsletter/Data Promotion file uploaded and assigned.",
    );
  };

  const submitCampaignAssignment = async (leadRowIndices = []) => {
    if (!selectedFileId) {
      toast.error("Select a campaign file to assign.");
      return;
    }
    if (!assignmentForm.employeeId || !assignmentForm.seniorReviewerId) {
      toast.error("Select a Quality Analyst and Senior Quality Analyst reviewer.");
      return;
    }
    await run(async () => {
      await assignQualityCampaignFile(selectedFileId, {
        ...assignmentForm,
        ...(leadRowIndices.length ? { leadRowIndices } : {}),
      });
      setSelectedLeadIndices([]);
      if (String(previewFile?._id) === String(selectedFileId)) {
        setPreviewData(null);
        setPreviewLoading(true);
        setPreviewRequestKey((current) => current + 1);
      }
    }, leadRowIndices.length
      ? `${formatNumber(leadRowIndices.length)} leads assigned; assignment history has been retained.`
      : "Campaign assigned; assignment history has been retained.");
  };

  const handleAssign = (event) => {
    event.preventDefault();
    const assignedLeadIndices = String(selectedFileId) === String(previewFile?._id)
      ? selectedLeadIndices
      : [];
    void submitCampaignAssignment(assignedLeadIndices);
  };

  const handleAssignSelectedLeads = () => {
    if (!selectedLeadIndices.length) {
      toast.error("Select at least one unassigned lead first.");
      return;
    }
    void submitCampaignAssignment(selectedLeadIndices);
  };

  const handleDownload = async (assignment) => {
    try {
      const blob = await downloadQualityCampaignFile(assignment._id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      const originalName = assignment.fileId?.originalName || "quality-campaign.xlsx";
      link.download = assignment.leadRowIndices?.length
        ? `${originalName.replace(/\.[^.]+$/, "")} - assigned leads.xlsx`
        : originalName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      await refresh();
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to download this campaign file.");
    }
  };

  const handleDownloadAudit = async (assignment) => {
    try {
      const blob = await downloadQualityAuditFile(assignment._id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = assignment.auditFileUploads?.at(-1)?.originalName || "quality-audit.xlsx";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to download the completed audit workbook.");
    }
  };

  const handleSubmitAssignment = (event) => {
    event.preventDefault();
    if (!selectedAssignment) {
      toast.error("Select an assignment first.");
      return;
    }
    if (!workForm.auditFile) {
      toast.error("Choose the completed audit workbook before submitting.");
      return;
    }
    run(
      async () => {
        await submitQualityAssignment(selectedAssignment._id, workForm);
        setWorkForm({ auditedLeadCount: "", errorCount: "0", auditFile: null });
      },
      "Completed workbook uploaded for Senior QA review.",
    );
  };

  const handleRequestExtension = (event) => {
    event.preventDefault();
    if (!selectedAssignment) {
      toast.error("Select an assignment first.");
      return;
    }
    run(async () => {
      await requestQualityExtension(selectedAssignment._id, extensionForm);
      setExtensionForm({ requestedHours: "1", reason: "" });
    }, "Extension request sent.");
  };

  const handlePauseAssignment = (event) => {
    event.preventDefault();
    if (!selectedAssignment) {
      toast.error("Select an assignment first.");
      return;
    }
    if (!pauseReason.trim()) {
      toast.error("Add a remark before pausing this audit.");
      return;
    }
    run(async () => {
      await pauseQualityAssignment(selectedAssignment._id, pauseReason.trim());
      setPauseReason("");
    }, "Audit paused. The deadline will extend by the paused shift time.");
  };

  const handleResumeAssignment = () => {
    if (!selectedAssignment) {
      toast.error("Select an assignment first.");
      return;
    }
    run(
      () => resumeQualityAssignment(selectedAssignment._id),
      "Audit resumed and the deadline was adjusted for the pause.",
    );
  };

  const handleCreateTask = (event) => {
    event.preventDefault();
    run(async () => {
      await createQualityTask({
        ...taskForm,
        fileId: taskForm.fileId || undefined,
        dueHours: taskForm.dueHours || undefined,
      });
      setTaskForm((current) => ({ ...current, title: "", fileId: "", dueHours: "" }));
    }, "Quality task assigned.");
  };

  const handleCreateIssue = (event) => {
    event.preventDefault();
    run(async () => {
      await createQualityIssue({
        ...issueForm,
        fileId: issueForm.fileId || undefined,
      });
      setIssueForm((current) => ({ ...current, description: "", errorCount: "0" }));
    }, "Issue recorded for manager validation.");
  };

  const handleSaveFeedbackTracker = (event) => {
    event.preventDefault();
    if (!feedbackTrackerForm.employeeId || !feedbackTrackerForm.assignedRaIds.length) {
      toast.error("Choose a Quality Analyst and at least one assigned Research Analyst.");
      return;
    }
    run(
      () => saveQualityFeedbackTracker({
        ...feedbackTrackerForm,
        month: period.month,
        year: period.year,
      }),
      `RA feedback tracker saved for ${period.month}/${period.year}.`,
    );
  };

  const handleSubmitFeedbackEntry = (event) => {
    event.preventDefault();
    if (!feedbackTracker) {
      toast.error("Ask the Quality manager to create your monthly feedback tracker first.");
      return;
    }
    run(
      async () => {
        await submitQualityFeedbackEntry(feedbackTracker._id, {
          ...feedbackEntryForm,
          communicatedVerbally: true,
          documentedByEmail: true,
        });
        setFeedbackEntryForm((current) => ({ ...current, feedback: "" }));
      },
      "RA feedback submitted for manager validation.",
    );
  };

  const handleReviewFeedbackEntry = (entry, action) => {
    const note = feedbackReviewNotes[entry._id] || "";
    run(
      async () => {
        await reviewQualityFeedbackEntry(entry._id, { action, note });
        setFeedbackReviewNotes((current) => ({ ...current, [entry._id]: "" }));
      },
      action === "incorrect" ? "Feedback verified as incorrect." : "Feedback verified as correct.",
    );
  };

  const saveSettings = async (event) => {
    event.preventDefault();
    if (settings.shiftStartTime === settings.shiftEndTime) {
      toast.error("Shift start and end times must be different.");
      return;
    }
    if (settings.designations.some((config) =>
      config.accuracyMethod === "error-tier" &&
      (
        config.accuracyTiers.some((tier) => tier.errors === "" || tier.percentage === "") ||
        !config.accuracyTiers.some((tier) => Number(tier.errors) === 0) ||
        !config.accuracyTiers.some((tier) => Number(tier.errors) > 0)
      ),
    )) {
      toast.error("Complete the accuracy tiers and define both a zero-error score and at least one nonzero threshold.");
      return;
    }
    const saved = await confirm({
      title: "Save Quality scoring settings?",
      message: "New settings affect future calculations only. Finalized monthly scores keep their saved formula snapshot.",
      confirmLabel: "Save settings",
      onConfirm: async () => {
        const payload = {
          shiftStartTime: settings.shiftStartTime,
          shiftEndTime: settings.shiftEndTime,
          tatRules: settings.tatRules.map((rule) => ({
            ...rule,
            minLeads: Number(rule.minLeads),
            maxLeads: rule.maxLeads === "" || rule.maxLeads == null ? null : Number(rule.maxLeads),
            hours: Number(rule.hours),
            crossCheckHours: rule.crossCheckHours === "" || rule.crossCheckHours == null
              ? null
              : Number(rule.crossCheckHours),
          })),
          managerReviewMinutesUnder50: Number(settings.managerReviewMinutesUnder50),
          feedbackScoring: {
            ...settings.feedbackScoring,
            maxPoints: Number(settings.feedbackScoring.maxPoints),
            requiredPerResource: Number(settings.feedbackScoring.requiredPerResource),
            firstHalfThroughDay: Number(settings.feedbackScoring.firstHalfThroughDay),
            incorrectPenalty: Number(settings.feedbackScoring.incorrectPenalty),
            missedFeedbackTiers: settings.feedbackScoring.missedFeedbackTiers.map((tier) => ({
              maxMissed: tier.maxMissed === "" || tier.maxMissed == null
                ? null
                : Number(tier.maxMissed),
              points: Number(tier.points),
            })),
          },
          designations: settings.designations.map((config) => ({
            ...config,
            accuracyTiers: config.accuracyTiers.map((tier) => ({
              errors: Number(tier.errors),
              percentage: Number(tier.percentage),
            })),
          })),
        };
        const updated = await updateQualityManagementSettings(payload);
        setSettings(updated);
      },
    });
    if (saved) toast.success("Quality Management settings saved.");
  };

  const handleFinalize = async (score) => {
    const employeeId = String(score.employeeId?._id || score.employeeId);
    await confirm({
      title: "Finalize monthly Quality score?",
      message: `${score.employeeName || personName(users.find((employee) => String(employee._id) === employeeId))} — ${period.month}/${period.year}. Finalized scores cannot be recalculated when settings change.`,
      confirmLabel: "Finalize score",
      onConfirm: () => finalizeQualityMonthlyScore(employeeId, period),
    }).then(async (saved) => {
      if (saved) {
        toast.success("Monthly score finalized and locked.");
        await loadScores();
      }
    });
  };

  const fileColumns = useMemo(() => [
    { key: "campaignName", name: "Campaign", width: 190 },
    { key: "campaignKind", name: "Type", width: 90 },
    { key: "campaignType", name: "Campaign category", width: 140 },
    { key: "leadCount", name: "Leads", width: 90, renderCell: ({ row }) => formatNumber(row.leadCount) },
    { key: "priority", name: "Priority", width: 100 },
    {
      key: "owner",
      name: "Primary QA",
      width: 170,
      getValue: (row) => personName(row.primaryAssignmentId?.employeeId),
      renderCell: ({ row }) => personName(row.primaryAssignmentId?.employeeId),
    },
    { key: "status", name: "Status", width: 120, getValue: (row) => row.status, renderCell: ({ row }) => <StatusBadge value={row.status} /> },
    { key: "createdAt", name: "Uploaded", width: 170, renderCell: ({ row }) => dateTime(row.createdAt) },
    {
      key: "viewRows",
      name: "Workbook data",
      width: 135,
      renderCell: ({ row }) => (
        <button
          type="button"
          onClick={() => {
            setPreviewFile(row);
            setSelectedFileId(String(row._id));
            setSelectedLeadIndices([]);
            setPreviewOffset(0);
            setPreviewData(null);
            setPreviewRequestKey((current) => current + 1);
            document.getElementById("quality-workbook-preview")?.scrollIntoView({ behavior: "smooth", block: "center" });
          }}
          className="rounded-md bg-indigo-50 px-2 py-1 font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/10 dark:text-indigo-300"
        >
          View rows
        </button>
      ),
    },
    ...(manager ? [{
      key: "assign",
      name: "Assign",
      width: 110,
      renderCell: ({ row }) => (
        <button
          type="button"
          onClick={() => {
            setSelectedFileId(row._id);
            document.getElementById("quality-assign-form")?.scrollIntoView({ behavior: "smooth", block: "center" });
          }}
          className="rounded-md bg-orange-50 px-2 py-1 font-semibold text-orange-700 hover:bg-orange-100 dark:bg-orange-500/10 dark:text-orange-300"
        >
          Assign
        </button>
      ),
    }] : []),
  ], [manager]);

  const updateDesignation = (index, key, value) => {
    setSettings((current) => ({
      ...current,
      designations: current.designations.map((config, configIndex) =>
        configIndex === index
          ? { ...config, [key]: key === "accuracyMethod" ? value : Number(value) }
          : config,
      ),
    }));
  };

  const updateAccuracyTier = (index, tierIndex, key, value) => {
    setSettings((current) => ({
      ...current,
      designations: current.designations.map((config, configIndex) =>
        configIndex !== index
          ? config
          : {
              ...config,
              accuracyTiers: config.accuracyTiers.map((tier, currentTierIndex) =>
                currentTierIndex === tierIndex
                  ? { ...tier, [key]: value === "" ? "" : Number(value) }
                  : tier,
              ),
            },
      ),
    }));
  };

  const updateTATRule = (index, key, value) => {
    setSettings((current) => ({
      ...current,
      tatRules: current.tatRules.map((rule, ruleIndex) =>
        ruleIndex === index
          ? { ...rule, [key]: key === "campaignType" ? value : value === "" ? "" : Number(value) }
          : rule,
      ),
    }));
  };

  const addTATRule = () => {
    setSettings((current) => ({
      ...current,
      tatRules: [
        ...current.tatRules,
        { campaignType: "day-to-day", minLeads: 2001, maxLeads: "", hours: 5, crossCheckHours: "" },
      ],
    }));
  };

  const removeTATRule = (index) => {
    setSettings((current) => ({
      ...current,
      tatRules: current.tatRules.filter((_, ruleIndex) => ruleIndex !== index),
    }));
  };

  const updateFeedbackScoring = (key, value) => {
    setSettings((current) => ({
      ...current,
      feedbackScoring: {
        ...current.feedbackScoring,
        [key]: value === "" ? "" : Number(value),
      },
    }));
  };

  const updateFeedbackTier = (index, key, value) => {
    setSettings((current) => ({
      ...current,
      feedbackScoring: {
        ...current.feedbackScoring,
        missedFeedbackTiers: current.feedbackScoring.missedFeedbackTiers.map(
          (tier, tierIndex) =>
            tierIndex === index
              ? {
                  ...tier,
                  [key]: value === "" ? "" : Number(value),
                }
              : tier,
        ),
      },
    }));
  };

  const addFeedbackTier = () => {
    setSettings((current) => {
      const tiers = current.feedbackScoring.missedFeedbackTiers;
      const finiteTiers = tiers.filter((tier) => tier.maxMissed != null);
      const nextThreshold = finiteTiers.length
        ? Math.max(...finiteTiers.map((tier) => Number(tier.maxMissed))) + 1
        : 0;
      return {
        ...current,
        feedbackScoring: {
          ...current.feedbackScoring,
          missedFeedbackTiers: [
            ...tiers.slice(0, -1),
            { maxMissed: nextThreshold, points: "" },
            tiers[tiers.length - 1],
          ],
        },
      };
    });
  };

  const removeFeedbackTier = (index) => {
    setSettings((current) => ({
      ...current,
      feedbackScoring: {
        ...current.feedbackScoring,
        missedFeedbackTiers: current.feedbackScoring.missedFeedbackTiers.filter(
          (_, tierIndex) => tierIndex !== index,
        ),
      },
    }));
  };

  const tabs = TABS.filter((item) =>
    (!item.managerOnly || manager) &&
    (!item.qualityAnalystOnly || manager || user?.designation === "Quality Analyst"),
  );
  const numberOfFiles = Number(overview.files) || 0;
  const lastDayOfPeriod = new Date(period.year, period.month, 0).getDate();
  const displayName = user?.name || user?.username || user?.email || "Quality team";

  return (
    <div className="space-y-6">
     
      <header className="flex flex-col justify-between gap-4 rounded-2xl bg-gradient-to-br from-indigo-700 via-indigo-600 to-blue-600 p-6 text-white shadow-lg sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-semibold text-orange-100">Quality &amp; Performance</p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">Quality Management</h1>
          <p className="mt-2 max-w-2xl text-sm text-orange-50">
            {manager
              ? "Upload and assign campaigns, review audit work, track TAT, and manage monthly scoring."
              : `Welcome, ${displayName}. Your assigned campaign files and Quality tasks are listed here.`}
          </p>
        </div>
        <Button variant="secondary" onClick={refresh} disabled={loading} className="border-white/30 bg-white/10 text-white hover:bg-white/20 dark:border-white/30 dark:bg-white/10 dark:text-white">
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} /> Refresh
        </Button>
      </header>

      {loadError && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
          {loadError}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Campaign files", numberOfFiles, FileSpreadsheet],
          ["Open assignments", overview.assignments || 0, ClipboardCheck],
          ["Open tasks", overview.tasks || 0, ListChecks],
          ["Issues awaiting review", overview.pendingIssues || 0, AlertTriangle],
        ].map(([label, value, Icon]) => (
          <div key={label} className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-50 text-orange-700 dark:bg-orange-500/10 dark:text-orange-300"><Icon size={20} /></div>
            <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</p><p className="mt-1 text-xl font-bold text-slate-900 dark:text-white">{formatNumber(value)}</p></div>
          </div>
        ))}
      </div>

      <div className="flex gap-2 overflow-x-auto border-b border-slate-200 pb-2 dark:border-slate-800">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            type="button"
            key={id}
            onClick={() => setTab(id)}
            className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition ${
              tab === id
                ? "bg-orange-600 text-white"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            <Icon size={16} /> {label}
          </button>
        ))}
      </div>

      {tab === "files" && (
        <div className="space-y-5">
          {manager && (
            <Panel title="Upload campaign file" description="Upload an Excel workbook. Lead count is read from the first worksheet after its header row.">
              <form onSubmit={handleUpload} className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                <Field label="Campaign name"><Input required value={uploadForm.campaignName} onChange={(event) => setUploadForm({ ...uploadForm, campaignName: event.target.value })} /></Field>
                <Field label="Campaign date"><Input type="date" value={uploadForm.campaignDate} onChange={(event) => setUploadForm({ ...uploadForm, campaignDate: event.target.value })} /></Field>
                <Field label="Campaign category">
                  <Select value={uploadForm.campaignType} onChange={(event) => setUploadForm({ ...uploadForm, campaignType: event.target.value })}>
                    <option value="database">Database</option><option value="day-to-day">Day-to-day</option>
                  </Select>
                </Field>
                <Field label="Work type"><Select value={uploadForm.campaignKind} onChange={(event) => setUploadForm({ ...uploadForm, campaignKind: event.target.value })}><option>CDQA</option><option>CD</option></Select></Field>
                <Field label="Priority"><Select value={uploadForm.priority} onChange={(event) => setUploadForm({ ...uploadForm, priority: event.target.value })}><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></Select></Field>
                <Field label="Excel workbook (.xls or .xlsx)"><Input key={upload ? "campaign-file-selected" : "campaign-file-empty"} required type="file" accept=".xls,.xlsx" onChange={(event) => setUpload(event.target.files?.[0] || null)} /></Field>
                <div className="md:col-span-2 xl:col-span-3"><Button disabled={busy}><Upload size={16} /> Upload campaign</Button></div>
              </form>
            </Panel>
          )}
          {manager && files.length > 0 && (
            <Panel title="Assign campaign file" description="Select leads in the workbook preview to split a campaign among analysts. Leave the selection empty to assign the entire unassigned file.">
              <form id="quality-assign-form" onSubmit={handleAssign} className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
                <Field label="Campaign file">
                  <Select required value={selectedFileId} onChange={(event) => {
                    const fileId = event.target.value;
                    setSelectedFileId(fileId);
                    setSelectedLeadIndices([]);
                    setLeadSelectionCount("250");
                    setPreviewOffset(0);
                    setPreviewData(null);
                    setPreviewFile(files.find((file) => String(file._id) === String(fileId)) || null);
                  }}>
                    <option value="">Select a file</option>
                    {files.map((file) => <option key={file._id} value={file._id}>{file.campaignName} · {formatNumber(file.leadCount)} leads</option>)}
                  </Select>
                </Field>
                <Field label="Quality Analyst">
                  <Select required value={assignmentForm.employeeId} onChange={(event) => setAssignmentForm({ ...assignmentForm, employeeId: event.target.value })}>
                    <option value="">Select employee</option>
                    {users.filter((employee) => employee.designation === "Quality Analyst").map((employee) => <option key={employee._id} value={employee._id}>{personName(employee)}</option>)}
                  </Select>
                </Field>
                <Field label="Senior Quality Analyst reviewer">
                  <Select required value={assignmentForm.seniorReviewerId} onChange={(event) => setAssignmentForm({ ...assignmentForm, seniorReviewerId: event.target.value })}>
                    <option value="">Select reviewer</option>
                    {users.filter((employee) => employee.designation === "Senior Quality Analyst").map((employee) => <option key={employee._id} value={employee._id}>{personName(employee)} — {personEmail(employee)}</option>)}
                  </Select>
                </Field>
                <Field label="TAT override (hours, optional)">
                  <Input min="0.25" max="720" step="0.25" type="number" placeholder={selectedFile ? "Default from lead-count rule" : ""} value={assignmentForm.tatHours} onChange={(event) => setAssignmentForm({ ...assignmentForm, tatHours: event.target.value })} />
                </Field>
                <div className="flex items-end"><Button disabled={busy || previewLoading || isCampaignFullyAssigned || !selectedFileId || !assignmentForm.employeeId || !assignmentForm.seniorReviewerId || (campaignHasLeadAllocations && !selectedLeadIndices.length)}><Users size={16} /> {selectedLeadIndices.length && String(selectedFileId) === String(previewFile?._id) ? `Assign ${formatNumber(selectedLeadIndices.length)} selected leads` : isCampaignFullyAssigned ? "All leads assigned" : campaignHasLeadAllocations ? "Select unassigned leads" : "Assign entire file"}</Button></div>
              </form>
              {selectedFile && <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">Selected file: {selectedFile.campaignName}. TAT counts only configured Quality shift hours. If no configured lead-count band matches, enter a TAT override or add a rule in Settings.</p>}
            </Panel>
          )}
          <Panel title="Campaign file register" description="Upload details, lead counts, current primary owner, and workflow status.">
            {loading ? <EmptyState>Loading campaign files…</EmptyState> : files.length === 0 ? <EmptyState>No campaign files are available yet.</EmptyState> : (
              <QualityDataGrid
                title="Campaign files"
                columns={fileColumns}
                rows={files}
                rowKeyGetter={(row) => row._id}
              />
            )}
          </Panel>
          {previewFile && (
            <Panel
              title={`Workbook rows · ${previewFile.campaignName}`}
              description={`Showing campaign lead data from the uploaded workbook. ${formatNumber(previewData?.leadCount ?? previewFile.leadCount)} total leads.`}
              actions={
                <Button type="button" variant="secondary" onClick={() => {
                  setPreviewFile(null);
                  setSelectedFileId("");
                  setSelectedLeadIndices([]);
                }}>
                  Close preview
                </Button>
              }
            >
              {previewLoading ? (
                <EmptyState>Loading workbook rows…</EmptyState>
              ) : previewError ? (
                <div role="alert" className="rounded-lg bg-rose-50 p-4 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                  {previewError}
                </div>
              ) : previewData?.rows?.length ? (
                <>
                  {manager && (
                    <div className="mb-4 space-y-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm dark:border-slate-700 dark:bg-slate-800">
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <strong className="text-slate-900 dark:text-white">Lead assignment progress</strong>
                          <span>
                            {formatNumber(allocatedLeadCount)} / {formatNumber(previewData.leadCount)} assigned ·{" "}
                            {formatNumber(remainingLeadCount)} remaining
                          </span>
                        </div>
                        <div
                          className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
                          role="progressbar"
                          aria-label="Campaign lead assignment progress"
                          aria-valuemin={0}
                          aria-valuemax={previewData.leadCount}
                          aria-valuenow={allocatedLeadCount}
                        >
                          <div
                            className="h-full rounded-full bg-orange-600 transition-all"
                            style={{
                              width: `${previewData.leadCount
                                ? (allocatedLeadCount / previewData.leadCount) * 100
                                : 0}%`,
                            }}
                          />
                        </div>
                      </div>
                      {remainingLeadCount > 0 ? (
                        <div className="flex flex-wrap items-center gap-3">
                          <span>{formatNumber(selectedLeadIndices.length)} leads selected</span>
                          <label className="flex items-center gap-2">
                            Quality Analyst
                            <Select
                              className="min-w-52"
                              value={assignmentForm.employeeId}
                              onChange={(event) =>
                                setAssignmentForm({
                                  ...assignmentForm,
                                  employeeId: event.target.value,
                                })
                              }
                            >
                              <option value="">Select analyst</option>
                              {users
                                .filter((employee) => employee.designation === "Quality Analyst")
                                .map((employee) => (
                                  <option key={employee._id} value={employee._id}>
                                    {personName(employee)}
                                  </option>
                                ))}
                            </Select>
                          </label>
                          <label className="flex items-center gap-2">
                            Senior reviewer
                            <Select
                              className="min-w-52"
                              value={assignmentForm.seniorReviewerId}
                              onChange={(event) =>
                                setAssignmentForm({
                                  ...assignmentForm,
                                  seniorReviewerId: event.target.value,
                                })
                              }
                            >
                              <option value="">Select reviewer</option>
                              {users
                                .filter((employee) => employee.designation === "Senior Quality Analyst")
                                .map((employee) => (
                                  <option key={employee._id} value={employee._id}>
                                    {personName(employee)} — {personEmail(employee)}
                                  </option>
                                ))}
                            </Select>
                          </label>
                          <label className="flex items-center gap-2">
                            Select next
                            <Input
                              aria-label="Number of next unassigned leads to select"
                              className="min-h-8 w-24"
                              type="number"
                              min="1"
                              max={remainingLeadCount}
                              step="1"
                              value={leadSelectionCount}
                              onChange={(event) => setLeadSelectionCount(event.target.value)}
                            />
                            available leads
                          </label>
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => {
                              const requestedCount = Number(leadSelectionCount);
                              if (!Number.isInteger(requestedCount) || requestedCount < 1) {
                                toast.error("Enter a whole number of leads to select.");
                                return;
                              }
                              const assigned = new Set(previewData.assignedLeadIndices || []);
                              const selected = new Set(selectedLeadIndices);
                              const nextIndices = [];
                              for (
                                let index = 0;
                                index < previewData.leadCount && nextIndices.length < requestedCount;
                                index += 1
                              ) {
                                if (!assigned.has(index) && !selected.has(index)) {
                                  nextIndices.push(index);
                                }
                              }
                              setSelectedLeadIndices((current) =>
                                [...new Set([...current, ...nextIndices])].sort((a, b) => a - b),
                              );
                            }}
                            disabled={Number(leadSelectionCount) < 1}
                          >
                            Select next available
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => {
                              const assigned = new Set(previewData.assignedLeadIndices || []);
                              const visibleAvailable = previewData.rows
                                .map((row) => row.id - 1)
                                .filter((index) => !assigned.has(index));
                              setSelectedLeadIndices((current) =>
                                [...new Set([...current, ...visibleAvailable])].sort((a, b) => a - b),
                              );
                            }}
                          >
                            Select available leads on this page
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => setSelectedLeadIndices([])}
                            disabled={!selectedLeadIndices.length}
                          >
                            Clear selection
                          </Button>
                          {selectedLeadIndices.length > 0 && (
                            <Button
                              type="button"
                              disabled={
                                busy ||
                                previewLoading ||
                                !assignmentForm.employeeId ||
                                !assignmentForm.seniorReviewerId
                              }
                              onClick={handleAssignSelectedLeads}
                            >
                              <Users size={16} /> Assign {formatNumber(selectedLeadIndices.length)} selected leads
                            </Button>
                          )}
                        </div>
                      ) : (
                        <p className="font-semibold text-emerald-700 dark:text-emerald-300">
                          All campaign leads are assigned. No more leads are available to assign.
                        </p>
                      )}
                    </div>
                  )}
                  <QualityDataGrid
                    title="Workbook rows"
                    columns={[
                      ...(manager
                        ? [{
                            key: "selectLead",
                            name: "Assign",
                            width: 90,
                            getValue: (row) => row.id,
                            renderCell: ({ row }) => {
                              const index = row.id - 1;
                              const assigned = previewData.allRowsAssigned ||
                                (previewData.assignedLeadIndices || []).includes(index);
                              return (
                                <input
                                  aria-label={`Select lead ${row.id} for Quality assignment`}
                                  type="checkbox"
                                  disabled={assigned}
                                  checked={selectedLeadIndices.includes(index)}
                                  onChange={(event) => {
                                    setSelectedLeadIndices((current) =>
                                      event.target.checked
                                        ? [...new Set([...current, index])].sort((a, b) => a - b)
                                        : current.filter((value) => value !== index),
                                    );
                                  }}
                                />
                              );
                            },
                          }, {
                            key: "assignedTo",
                            name: "Assigned to",
                            width: 160,
                            getValue: (row) =>
                              personName(previewLeadOwners.get(row.id - 1) || previewData.defaultAssignedTo),
                            renderCell: ({ row }) => {
                              const employee = previewLeadOwners.get(row.id - 1) || previewData.defaultAssignedTo;
                              return employee ? personName(employee) : "Unassigned";
                            },
                          }]
                        : []),
                      ...previewData.columns,
                    ]}
                    rows={previewData.rows}
                    rowKeyGetter={(row) => row.id}
                  />
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      Rows {previewOffset + 1}–{previewOffset + previewData.rows.length} of {formatNumber(previewData.leadCount)}
                    </span>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={previewOffset === 0 || previewLoading}
                        onClick={() => setPreviewOffset((offset) => Math.max(0, offset - 200))}
                      >
                        Previous
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={!previewData.hasMore || previewLoading}
                        onClick={() => setPreviewOffset((offset) => offset + 200)}
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                </>
              ) : (
                <EmptyState>No lead rows found in this workbook.</EmptyState>
              )}
            </Panel>
          )}
        </div>
      )}

      {tab === "assignments" && (
        <div className="space-y-5">
          {!manager && !seniorReviewer && (
            <Panel title="Submit assignment work" description="Download and start your assigned campaign, complete the audit, and upload the workbook for Senior QA review.">
              <div className="grid gap-4 md:grid-cols-3">
                <Field label="Your assignment">
                  <Select value={selectedAssignmentId} onChange={(event) => setSelectedAssignmentId(event.target.value)}>
                    <option value="">Select an assignment</option>
                    {activeAssignments.map((assignment) => <option key={assignment._id} value={assignment._id}>{assignment.fileId?.campaignName || "Campaign"} — {formatNumber(assignment.assignedLeadCount ?? assignment.fileId?.leadCount)} leads — {assignment.status}</option>)}
                  </Select>
                </Field>
                <div className="flex flex-wrap items-end gap-2">
                  <Button type="button" disabled={!selectedAssignment || busy} onClick={() => handleDownload(selectedAssignment)}>
                    <Download size={16} /> Export assigned file
                  </Button>
                  <Button type="button" variant="secondary" disabled={!selectedAssignment || busy || !["assigned", "rework"].includes(selectedAssignment.status)} onClick={() => run(() => startQualityAssignment(selectedAssignment._id), "Assignment started.")}>Start audit</Button>
                </div>
                {selectedAssignment && <p className="text-sm text-slate-600 dark:text-slate-300">Assigned {dateTime(selectedAssignment.assignedAt)} · Due {dateTime(selectedAssignment.dueAt)} · Shift {formatShiftTime(selectedAssignment.shiftStartTime)}–{formatShiftTime(selectedAssignment.shiftEndTime)} · {selectedAssignment.downloadedAt ? `First downloaded ${dateTime(selectedAssignment.downloadedAt)} · Shift download delay ${formatElapsedMinutes(selectedAssignment.downloadDelayMinutes)}` : "Not downloaded yet"}</p>}
              </div>
              {selectedAssignment?.status === "in_progress" && (
                <form onSubmit={handlePauseAssignment} className="mt-4 grid gap-3 border-t border-slate-200 pt-4 sm:grid-cols-[1fr_auto] dark:border-slate-800">
                  <Field label="Pause remark (required)">
                    <Input
                      required
                      value={pauseReason}
                      onChange={(event) => setPauseReason(event.target.value)}
                      placeholder="Why does this audit need to be paused?"
                    />
                  </Field>
                  <div className="flex items-end">
                    <Button type="submit" variant="secondary" disabled={busy || !pauseReason.trim()}>
                      Pause audit
                    </Button>
                  </div>
                </form>
              )}
              {selectedAssignment?.status === "paused" && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm dark:border-amber-900 dark:bg-amber-950/30">
                  <div>
                    <p className="font-semibold text-amber-900 dark:text-amber-200">
                      Audit paused since {dateTime(selectedAssignment.pauseHistory?.at(-1)?.pausedAt)}.
                    </p>
                    <p className="mt-1 text-amber-800 dark:text-amber-300">
                      Remark: {selectedAssignment.pauseHistory?.at(-1)?.reason || "—"} · Paused shift time extends the deadline.
                    </p>
                  </div>
                  <Button type="button" disabled={busy} onClick={handleResumeAssignment}>
                    Resume audit
                  </Button>
                </div>
              )}
              {selectedAssignment && selectedAssignment.status === "in_progress" && (
                <form onSubmit={handleSubmitAssignment} className="mt-5 grid gap-4 border-t border-slate-200 pt-5 dark:border-slate-800 sm:grid-cols-2 xl:grid-cols-4">
                  <Field label="Leads audited"><Input required min="0" max={selectedAssignment.assignedLeadCount ?? selectedAssignment.fileId?.leadCount} type="number" value={workForm.auditedLeadCount} onChange={(event) => setWorkForm({ ...workForm, auditedLeadCount: event.target.value })} /></Field>
                  <Field label="Errors identified"><Input required min="0" type="number" value={workForm.errorCount} onChange={(event) => setWorkForm({ ...workForm, errorCount: event.target.value })} /></Field>
                  <Field label="Completed audit workbook (.xls or .xlsx)"><Input key={workForm.auditFile ? "audit-file-selected" : "audit-file-empty"} required type="file" accept=".xls,.xlsx" onChange={(event) => setWorkForm({ ...workForm, auditFile: event.target.files?.[0] || null })} /></Field>
                  <div className="flex items-end"><Button disabled={busy}>Upload for Senior QA review</Button></div>
                </form>
              )}
              {selectedAssignment?.auditFileUploads?.length > 0 && (
                <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
                  Latest workbook uploaded {dateTime(selectedAssignment.auditFileUploads.at(-1).uploadedAt)}
                  {" · "}{formatAuditUploadResult(selectedAssignment)}
                  {selectedAssignment.reviewNote ? ` · Review note: ${selectedAssignment.reviewNote}` : ""}
                </p>
              )}
              {selectedAssignment && (
                <form onSubmit={handleRequestExtension} className="mt-5 grid gap-4 border-t border-slate-200 pt-5 dark:border-slate-800 sm:grid-cols-3">
                  <Field label="Extension (hours)"><Input required min="0.25" max="720" step="0.25" type="number" value={extensionForm.requestedHours} onChange={(event) => setExtensionForm({ ...extensionForm, requestedHours: event.target.value })} /></Field>
                  <Field label="Reason"><Input required value={extensionForm.reason} onChange={(event) => setExtensionForm({ ...extensionForm, reason: event.target.value })} placeholder="Database issue, correction, priority change…" /></Field>
                  <div className="flex items-end"><Button variant="secondary" disabled={busy}>Request extension</Button></div>
                </form>
              )}
            </Panel>
          )}
          {seniorReviewer && (
            <Panel title="Senior QA review" description="Assigned campaigns appear here immediately. Download the original campaign while the analyst is working; review actions unlock after the completed workbook is uploaded.">
              <div className="grid gap-4 md:grid-cols-3">
                <Field label="Campaign assigned to you">
                  <Select value={selectedAssignmentId} onChange={(event) => setSelectedAssignmentId(event.target.value)}>
                    <option value="">Select an assignment</option>
                  {assignments.filter((item) => ["assigned", "in_progress", "paused", "rework", "senior_review"].includes(item.status)).map((assignment) => {
                    const reviewer = reviewPersonForAssignment(assignment, user);
                    return <option key={assignment._id} value={assignment._id}>{assignment.fileId?.campaignName} — {formatNumber(assignment.assignedLeadCount ?? assignment.fileId?.leadCount)} leads — QA: {personName(assignment.employeeId)} ({personEmail(assignment.employeeId)}) — Reviewer: {personName(reviewer)} ({personEmail(reviewer)}) — {assignment.status.replaceAll("_", " ")}</option>;
                  })}
                  </Select>
                </Field>
                <Field label="Review note"><Input value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} placeholder="Required when returning for rework" /></Field>
                <Field label="Send Newsletter/Data Promotion file to">
                  <Select value={newsletterRecipientId} onChange={(event) => setNewsletterRecipientId(event.target.value)}>
                    <option value="">Select Email Marketing Executive</option>
                    {emailMarketingRecipients.map((recipient) => (
                      <option key={recipient._id} value={recipient._id}>
                        {personName(recipient)} — {personEmail(recipient)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <div className="flex flex-wrap items-end gap-2">
                  <Button type="button" variant="secondary" disabled={!selectedAssignment || busy} onClick={() => handleDownload(selectedAssignment)}>
                    <Download size={16} /> Download assigned campaign
                  </Button>
                  <Button type="button" variant="secondary" disabled={!selectedAssignment || selectedAssignment.status !== "senior_review" || busy} onClick={() => handleDownloadAudit(selectedAssignment)}>
                    <Download size={16} /> Download uploaded audit
                  </Button>
                  <Button type="button" disabled={!selectedAssignment || selectedAssignment.status !== "senior_review" || busy} onClick={() => run(() => reviewQualitySeniorAssignment(selectedAssignment._id, { action: "approve", note: reviewNote }), "Workbook approved for manager review.")}>
                    <BadgeCheck size={16} /> Approve
                  </Button>
                  <Button type="button" variant="secondary" disabled={!selectedAssignment || selectedAssignment.status !== "senior_review" || busy || !reviewNote.trim()} onClick={() => run(() => reviewQualitySeniorAssignment(selectedAssignment._id, { action: "rework", note: reviewNote }), "Workbook returned to the analyst for rework.")}>Return</Button>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={!selectedAssignment || !["senior_review", "manager_review", "approved"].includes(selectedAssignment.status) || !newsletterRecipientId || busy}
                    onClick={() => run(
                      () => sendQualityNewsletterHandoff(selectedAssignment._id, newsletterRecipientId),
                      "Newsletter/Data Promotion file sent to Email Marketing.",
                    )}
                  >
                    Send to Email Marketing
                  </Button>
                </div>
              </div>
              {selectedAssignment && (
                <div className="mt-3 grid gap-1 text-sm text-slate-600 dark:text-slate-300 sm:grid-cols-2">
                  <p><strong>Review person:</strong> {personName(reviewPersonForAssignment(selectedAssignment, user))} · {personEmail(reviewPersonForAssignment(selectedAssignment, user))}</p>
                  <p><strong>Assigned by:</strong> {personName(selectedAssignment.assignedBy)} · {personEmail(selectedAssignment.assignedBy)}</p>
                  <p><strong>Primary Quality Analyst:</strong> {personName(selectedAssignment.employeeId)} · {personEmail(selectedAssignment.employeeId)}</p>
                </div>
              )}
              {selectedAssignment && selectedAssignment.status !== "senior_review" && (
                <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
                  Assigned {dateTime(selectedAssignment.assignedAt)} · Analyst: {personName(selectedAssignment.employeeId)}
                  {" · "}Current status: {selectedAssignment.status.replaceAll("_", " ")}
                  {" · "}Waiting for the analyst to upload the completed audit workbook.
                </p>
              )}
              {selectedAssignment?.status === "senior_review" && (
                <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
                  Uploaded {dateTime(selectedAssignment.auditFileUploads?.at(-1)?.uploadedAt)}
                  {" · "}{formatAuditUploadResult(selectedAssignment)}
                  {" · "}{formatNumber(selectedAssignment.auditedLeadCount)} leads audited / {formatNumber(selectedAssignment.errorCount)} errors
                </p>
              )}
            </Panel>
          )}
          {manager && (
            <Panel title="Final manager approval" description="Download the Senior-QA-reviewed workbook, then approve the assignment or return it to the primary analyst.">
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Assignment ready for approval">
                  <Select value={selectedAssignmentId} onChange={(event) => setSelectedAssignmentId(event.target.value)}>
                    <option value="">Select an assignment</option>
                    {assignments.filter((item) => item.status === "manager_review" || (item.status === "submitted" && !item.seniorReviewerId)).map((assignment) => <option key={assignment._id} value={assignment._id}>{assignment.fileId?.campaignName} — {formatNumber(assignment.assignedLeadCount ?? assignment.fileId?.leadCount)} leads — {personName(assignment.employeeId)}</option>)}
                  </Select>
                </Field>
                <Field label="Review note"><Input value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} placeholder="Required when returning for rework" /></Field>
                <div className="flex items-end gap-2">
                  <Button type="button" variant="secondary" disabled={!selectedAssignment || !(selectedAssignment.status === "manager_review" || (selectedAssignment.status === "submitted" && !selectedAssignment.seniorReviewerId)) || !selectedAssignment.auditFileUploads?.length || busy} onClick={() => handleDownloadAudit(selectedAssignment)}><Download size={16} /> Download workbook</Button>
                  <Button type="button" disabled={!selectedAssignment || !(selectedAssignment.status === "manager_review" || (selectedAssignment.status === "submitted" && !selectedAssignment.seniorReviewerId)) || busy} onClick={() => run(() => reviewQualityAssignment(selectedAssignment._id, { action: "approve", note: reviewNote }), "Assignment approved.")}><BadgeCheck size={16} /> Approve</Button>
                  <Button type="button" variant="secondary" disabled={!selectedAssignment || !(selectedAssignment.status === "manager_review" || (selectedAssignment.status === "submitted" && !selectedAssignment.seniorReviewerId)) || busy || !reviewNote.trim()} onClick={() => run(() => reviewQualityAssignment(selectedAssignment._id, { action: "rework", note: reviewNote }), "Assignment returned for rework.")}>Return</Button>
                </div>
              </div>
            </Panel>
          )}
          {manager && (
            <Panel title="TAT extension requests" description="Approved extensions add shift hours using the schedule saved on each assignment.">
              <QualityDataGrid
                title="TAT extension requests"
                rows={pendingExtensions}
                rowKeyGetter={(row) => row._id}
                emptyMessage="No pending extension requests."
                rowHeight={52}
                columns={[
                  {
                    key: "campaign",
                    name: "Campaign",
                    width: 180,
                    getValue: (row) => row.assignment.fileId?.campaignName || "Campaign",
                    renderCell: ({ row }) => row.assignment.fileId?.campaignName || "Campaign",
                  },
                  {
                    key: "analyst",
                    name: "Analyst",
                    width: 170,
                    getValue: (row) => personName(row.assignment.employeeId),
                    renderCell: ({ row }) => personName(row.assignment.employeeId),
                  },
                  { key: "reason", name: "Request", width: 240 },
                  {
                    key: "requestedHours",
                    name: "Requested",
                    width: 110,
                    getValue: (row) => row.requestedHours,
                    renderCell: ({ row }) => `${row.requestedHours} hours`,
                  },
                  {
                    key: "decision",
                    name: "Decision",
                    width: 330,
                    getValue: () => "",
                    renderCell: ({ row }) => (
                      <div className="flex items-center gap-2">
                        <Input
                          aria-label="Approved hours"
                          placeholder="Hours"
                          className="w-24"
                          value={approvedExtensionHours}
                          onChange={(event) => setApprovedExtensionHours(event.target.value)}
                        />
                        <Button
                          disabled={busy}
                          onClick={() => run(
                            () => reviewQualityExtension(
                              row.assignment._id,
                              row._id,
                              { action: "approve", approvedHours: approvedExtensionHours || row.requestedHours },
                            ),
                            "Extension approved.",
                          )}
                        >
                          Approve
                        </Button>
                        <Button
                          variant="secondary"
                          disabled={busy}
                          onClick={() => run(
                            () => reviewQualityExtension(
                              row.assignment._id,
                              row._id,
                              { action: "reject", note: reviewNote || "Not approved" },
                            ),
                            "Extension rejected.",
                          )}
                        >
                          Reject
                        </Button>
                      </div>
                    ),
                  },
                ]}
              />
            </Panel>
          )}
            {historyAssignment && (
              <Panel
                title={`File history — ${historyAssignment.fileId?.campaignName || "Campaign"}`}
                description="Complete assignment, download, upload, Senior QA, and manager-review timeline."
                actions={<Button type="button" variant="secondary" onClick={() => setSelectedHistoryId("")}>Close history</Button>}
              >
                <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    ["Primary Quality Analyst", `${personName(historyAssignment.employeeId)} · ${personEmail(historyAssignment.employeeId)}`],
                    ["Senior reviewer", `${personName(reviewPersonForAssignment(historyAssignment, user))} · ${personEmail(reviewPersonForAssignment(historyAssignment, user))}`],
                    ["Assigned by", `${personName(historyAssignment.assignedBy)} · ${personEmail(historyAssignment.assignedBy)}`],
                    ["Current status", historyAssignment.status.replaceAll("_", " ")],
                    ["Download delay", formatElapsedMinutes(historyAssignment.downloadDelayMinutes)],
                    ["Upload delivery", formatAuditUploadResult(historyAssignment)],
                    ["TAT due", dateTime(historyAssignment.dueAt)],
                    ["Audited / errors", `${formatNumber(historyAssignment.auditedLeadCount)} / ${formatNumber(historyAssignment.errorCount)}`],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
                      <p className="mt-1 break-words text-sm font-bold text-slate-900 dark:text-white">{value}</p>
                    </div>
                  ))}
                </div>
                <div className="overflow-x-auto">
                  <table className="min-w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-700">
                        <th className="px-3 py-2">Time</th>
                        <th className="px-3 py-2">Action</th>
                        <th className="px-3 py-2">Person</th>
                        <th className="px-3 py-2">Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(historyAssignment.activity || [])
                        .slice()
                        .sort((left, right) => new Date(left.at).getTime() - new Date(right.at).getTime())
                        .map((entry, index) => (
                          <tr key={`${entry.at}-${index}`} className="border-b border-slate-100 dark:border-slate-800">
                            <td className="whitespace-nowrap px-3 py-3">{dateTime(entry.at)}</td>
                            <td className="px-3 py-3 font-semibold">{qualityHistoryLabel(entry.event)}</td>
                            <td className="px-3 py-3">
                              {personName(entry.actorId)}
                              <span className="block text-xs text-slate-500">{personEmail(entry.actorId)}</span>
                            </td>
                            <td className="px-3 py-3">{entry.note || "—"}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
                {(historyAssignment.auditFileUploads || []).length > 0 && (
                  <div className="mt-5">
                    <h3 className="mb-2 text-sm font-bold text-slate-900 dark:text-white">Re-uploaded audit files</h3>
                    <div className="space-y-2">
                      {historyAssignment.auditFileUploads.map((upload, index) => (
                        <div key={`${upload.uploadedAt}-${index}`} className="rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
                          <p className="font-semibold">{upload.originalName}</p>
                          <p className="mt-1 text-xs text-slate-500">
                            Uploaded {dateTime(upload.uploadedAt)} · {personName(upload.uploadedBy)} · {personEmail(upload.uploadedBy)}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </Panel>
            )}
          <Panel title={manager ? "Assignment register" : seniorReviewer ? "Assignments for Senior QA review" : "My assignments"} description="Assignment, download, workbook upload, review, and shift-based TAT timestamps.">
            <QualityDataGrid
              title={manager ? "Assignment register" : seniorReviewer ? "Senior QA assignments" : "My assignments"}
              rows={assignments}
              rowKeyGetter={(row) => row._id}
              emptyMessage="No assignments found."
              columns={[
                { key: "campaign", name: "Campaign", width: 180, getValue: (row) => row.fileId?.campaignName || "Campaign", renderCell: ({ row }) => row.fileId?.campaignName || "Campaign" },
                { key: "employee", name: "Primary QA", width: 170, getValue: (row) => personName(row.employeeId), renderCell: ({ row }) => personName(row.employeeId) },
                { key: "seniorReviewer", name: "Senior reviewer", width: 240, getValue: (row) => `${personName(reviewPersonForAssignment(row, user))} ${personEmail(reviewPersonForAssignment(row, user))}`, renderCell: ({ row }) => {
                  const reviewer = reviewPersonForAssignment(row, user);
                  return <div><p>{personName(reviewer)}</p><p className="text-xs text-slate-500">{personEmail(reviewer)}</p></div>;
                } },
                { key: "assignedAt", name: "Assigned", width: 180, dateFilter: true, getValue: (row) => row.assignedAt, renderCell: ({ row }) => dateTime(row.assignedAt) },
                { key: "downloadedAt", name: "Downloaded", width: 190, dateFilter: true, getValue: (row) => row.downloadedAt, renderCell: ({ row }) => row.downloadedAt ? `${dateTime(row.downloadedAt)}${row.downloadCount > 1 ? ` · ${row.downloadCount} downloads` : ""}` : "—" },
                { key: "downloadDelay", name: "Download delay", width: 140, getValue: (row) => row.downloadDelayMinutes, renderCell: ({ row }) => formatElapsedMinutes(row.downloadDelayMinutes) },
                { key: "auditStartedAt", name: "Started", width: 180, dateFilter: true, getValue: (row) => row.auditStartedAt, renderCell: ({ row }) => dateTime(row.auditStartedAt) },
                { key: "submittedAt", name: "Submitted", width: 180, dateFilter: true, getValue: (row) => row.submittedAt, renderCell: ({ row }) => dateTime(row.submittedAt) },
                { key: "auditUploadDelay", name: "Upload delivery", width: 190, getValue: (row) => row.auditUploadDelayMinutes, renderCell: ({ row }) => row.auditFileUploads?.length ? `${dateTime(row.auditFileUploads.at(-1).uploadedAt)} · ${formatAuditUploadResult(row)}` : "Not uploaded" },
                { key: "seniorReview", name: "Senior QA review", width: 240, getValue: (row) => row.seniorReviewNote, renderCell: ({ row }) => row.seniorReviewedAt ? `${dateTime(row.seniorReviewedAt)}${row.seniorReviewNote ? ` · ${row.seniorReviewNote}` : ""}` : "Pending" },
                { key: "dueAt", name: "Due", width: 180, dateFilter: true, getValue: (row) => row.dueAt, renderCell: ({ row }) => dateTime(row.dueAt) },
                { key: "managerReview", name: "Manager review", width: 240, getValue: (row) => row.managerReviewDueAt, renderCell: ({ row }) => row.managerReviewDueAt ? `${dateTime(row.managerReviewedAt)} / ${dateTime(row.managerReviewDueAt)}` : "—" },
                { key: "audited", name: "Audited", width: 170, getValue: (row) => `${formatNumber(row.auditedLeadCount)} leads / ${formatNumber(row.errorCount)} errors`, renderCell: ({ row }) => `${formatNumber(row.auditedLeadCount)} leads / ${formatNumber(row.errorCount)} errors` },
                { key: "history", name: "File history", width: 150, getValue: () => "", renderCell: ({ row }) => <Button type="button" variant="secondary" onClick={() => setSelectedHistoryId(row._id)}>View history</Button> },
                { key: "status", name: "Status", width: 140, getValue: (row) => row.status, renderCell: ({ row }) => <StatusBadge value={row.status} /> },
              ]}
            />
          </Panel>
        </div>
      )}

      {tab === "newsletter" && (
        <div className="space-y-5">
          {(manager || user?.designation === "Senior Quality Analyst") && (
            <Panel title="Upload and assign Newsletter / Data Promotion file" description="Upload a separate monthly workbook and assign it directly to an Email Marketing Executive.">
              <form onSubmit={handleNewsletterUpload} className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                <Field label="Campaign / newsletter title"><Input required value={newsletterForm.title} onChange={(event) => setNewsletterForm({ ...newsletterForm, title: event.target.value })} /></Field>
                <Field label="Email Marketing Executive">
                  <Select required value={newsletterForm.recipientId} onChange={(event) => setNewsletterForm({ ...newsletterForm, recipientId: event.target.value })}>
                    <option value="">Select executive</option>
                    {emailMarketingRecipients.map((recipient) => (
                      <option key={recipient._id} value={recipient._id}>{personName(recipient)} — {personEmail(recipient)}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Excel workbook (.xls or .xlsx)"><Input key={newsletterForm.file ? "newsletter-file-selected" : "newsletter-file-empty"} required type="file" accept=".xls,.xlsx" onChange={(event) => setNewsletterForm({ ...newsletterForm, file: event.target.files?.[0] || null })} /></Field>
                <div className="flex items-end"><Button disabled={busy}>Upload and assign</Button></div>
              </form>
            </Panel>
          )}
          <Panel title="Newsletter / Data Promotion assignments" description="Filtered by the selected month and year. Download and first-download timestamps are tracked.">
            <QualityDataGrid
              title={`${new Date(period.year, period.month - 1, 1).toLocaleString("en", { month: "long" })} ${period.year} Newsletter Promotion files`}
              rows={newsletterHandoffs}
              rowKeyGetter={(row) => row._id}
              emptyMessage="No newsletter promotion files found."
              columns={[
                { key: "title", name: "Title", width: 200, getValue: (row) => row.title || row.campaignName, renderCell: ({ row }) => row.title || row.campaignName },
                { key: "recipient", name: "Email Marketing Executive", width: 240, getValue: (row) => `${personName(row.recipientId)} ${personEmail(row.recipientId)}`, renderCell: ({ row }) => <div><p>{personName(row.recipientId)}</p><p className="text-xs text-slate-500">{personEmail(row.recipientId)}</p></div> },
                { key: "sentBy", name: "Uploaded by", width: 220, getValue: (row) => `${personName(row.sentBy)} ${personEmail(row.sentBy)}`, renderCell: ({ row }) => <div><p>{personName(row.sentBy)}</p><p className="text-xs text-slate-500">{personEmail(row.sentBy)}</p></div> },
                { key: "sentAt", name: "Assigned", width: 180, dateFilter: true, getValue: (row) => row.sentAt, renderCell: ({ row }) => dateTime(row.sentAt) },
                { key: "leadCount", name: "Rows", width: 90, getValue: (row) => row.leadCount, renderCell: ({ row }) => formatNumber(row.leadCount) },
                { key: "downloadedAt", name: "Downloaded", width: 180, dateFilter: true, getValue: (row) => row.lastDownloadedAt, renderCell: ({ row }) => row.lastDownloadedAt ? dateTime(row.lastDownloadedAt) : "Not downloaded" },
                { key: "downloadCount", name: "Downloads", width: 100, getValue: (row) => row.downloadCount || 0, renderCell: ({ row }) => formatNumber(row.downloadCount || 0) },
                { key: "actions", name: "Actions", width: 260, getValue: () => "", renderCell: ({ row }) => (
                  <div className="flex gap-2">
                    <Button type="button" variant="secondary" onClick={() => handleDownloadNewsletter(row)}><Download size={14} /> Download</Button>
                    <Button type="button" variant="secondary" onClick={() => setSelectedNewsletterRowId(row._id)}>View rows</Button>
                  </div>
                ) },
              ]}
            />
          </Panel>
          {newsletterRowData && (
            <Panel title={`Workbook rows — ${newsletterRowData.title || "Newsletter Promotion"}`} description={`${formatNumber(newsletterRowData.leadCount)} rows`}>
              <QualityDataGrid
                title="Newsletter workbook rows"
                rows={newsletterRowData.rows}
                rowKeyGetter={(row) => row.id}
                emptyMessage="No workbook rows found."
                columns={newsletterRowData.columns}
              />
            </Panel>
          )}
        </div>
      )}

      {tab === "tasks" && (
        <div className="space-y-5">
          {manager && (
            <Panel title="Assign an ad-hoc or cross-check task" description="Tasks are separate records and never change the file's primary QA owner.">
              <form onSubmit={handleCreateTask} className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                <Field label="Task title"><Input required value={taskForm.title} onChange={(event) => setTaskForm({ ...taskForm, title: event.target.value })} /></Field>
                <Field label="Task category"><Select value={taskForm.taskType} onChange={(event) => setTaskForm({ ...taskForm, taskType: event.target.value })}><option value="ad-hoc">Ad-hoc</option><option value="cross-check">Cross-check</option><option value="database-cross-check">Database cross-check</option></Select></Field>
                <Field label="Assigned analyst"><Select required value={taskForm.employeeId} onChange={(event) => setTaskForm({ ...taskForm, employeeId: event.target.value })}><option value="">Select employee</option>{users.map((employee) => <option key={employee._id} value={employee._id}>{personName(employee)} — {employee.designation}</option>)}</Select></Field>
                <Field label="Related campaign (optional)"><Select value={taskForm.fileId} onChange={(event) => setTaskForm({ ...taskForm, fileId: event.target.value })}><option value="">None</option>{files.map((file) => <option key={file._id} value={file._id}>{file.campaignName}</option>)}</Select></Field>
                <Field label="Task TAT (hours, optional)"><Input min="0.25" max="720" step="0.25" type="number" value={taskForm.dueHours} onChange={(event) => setTaskForm({ ...taskForm, dueHours: event.target.value })} /></Field>
                <div className="flex items-end"><Button disabled={busy}>Assign task</Button></div>
              </form>
            </Panel>
          )}
          {!manager && (
            <Panel title="Submit task work" description="Start an assigned task, then submit audited leads and any errors for manager validation.">
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Your task"><Select value={selectedTaskId} onChange={(event) => setSelectedTaskId(event.target.value)}><option value="">Select task</option>{tasks.map((task) => <option key={task._id} value={task._id}>{task.title} — {task.status}</option>)}</Select></Field>
                <div className="flex items-end"><Button type="button" variant="secondary" disabled={!selectedTaskId} onClick={() => run(() => startQualityTask(selectedTaskId), "Task started.")}>Start task</Button></div>
              </div>
              {tasks.find((task) => String(task._id) === String(selectedTaskId))?.status === "in_progress" && (
                <form onSubmit={(event) => {
                  event.preventDefault();
                  run(() => submitQualityTask(selectedTaskId, taskWorkForm), "Task submitted for review.");
                }} className="mt-4 grid gap-4 border-t border-slate-200 pt-4 sm:grid-cols-3">
                  <Field label="Leads audited"><Input min="0" type="number" value={taskWorkForm.auditedLeadCount} onChange={(event) => setTaskWorkForm({ ...taskWorkForm, auditedLeadCount: event.target.value })} /></Field>
                  <Field label="Errors found"><Input min="0" type="number" value={taskWorkForm.errorCount} onChange={(event) => setTaskWorkForm({ ...taskWorkForm, errorCount: event.target.value })} /></Field>
                  <div className="flex items-end"><Button disabled={busy}>Submit task</Button></div>
                </form>
              )}
            </Panel>
          )}
          {manager && (
            <Panel title="Review submitted task" description="The manager who assigned the task reviews it, adds a remark, and validates completion. Admins can review any submitted task.">
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Submitted task"><Select value={selectedTaskId} onChange={(event) => setSelectedTaskId(event.target.value)}><option value="">Select task</option>{tasks.filter((task) => task.status === "submitted" && (user?.role?.name === "Admin" || String(task.assignedBy?._id || task.assignedBy) === String(user?._id))).map((task) => <option key={task._id} value={task._id}>{task.title} — {personName(task.employeeId)}</option>)}</Select></Field>
                <Field label="Review remark"><Input value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} placeholder="Optional for validation; required when returning" /></Field>
                <div className="flex items-end gap-2"><Button disabled={!selectedTaskId || busy} onClick={() => run(() => reviewQualityTask(selectedTaskId, { action: "approve", note: reviewNote }), "Task validated and marked complete.")}>Validate complete</Button><Button variant="secondary" disabled={!selectedTaskId || !reviewNote.trim() || busy} onClick={() => run(() => reviewQualityTask(selectedTaskId, { action: "return", note: reviewNote }), "Task returned.")}>Return</Button></div>
              </div>
            </Panel>
          )}
          <Panel title={manager ? "Quality task register" : "My Quality tasks"} description="Ad-hoc, cross-check, and database cross-check tasks are tracked independently from primary campaign assignment.">
            <QualityDataGrid
              title={manager ? "Quality task register" : "My Quality tasks"}
              rows={tasks}
              rowKeyGetter={(row) => row._id}
              emptyMessage="No Quality tasks found."
              columns={[
                { key: "title", name: "Task", width: 220 },
                { key: "taskType", name: "Category", width: 170 },
                { key: "employee", name: "Analyst", width: 180, getValue: (row) => personName(row.employeeId), renderCell: ({ row }) => personName(row.employeeId) },
                { key: "assignedBy", name: "Assigned by", width: 170, getValue: (row) => personName(row.assignedBy), renderCell: ({ row }) => personName(row.assignedBy) },
                { key: "campaign", name: "Related campaign", width: 190, getValue: (row) => row.fileId?.campaignName || "—", renderCell: ({ row }) => row.fileId?.campaignName || "—" },
                { key: "primaryOwner", name: "Primary owner", width: 180, getValue: (row) => personName(row.primaryOwnerId), renderCell: ({ row }) => personName(row.primaryOwnerId) },
                { key: "dueAt", name: "Due", width: 180, dateFilter: true, getValue: (row) => row.dueAt, renderCell: ({ row }) => dateTime(row.dueAt) },
                { key: "audited", name: "Audited", width: 170, getValue: (row) => `${formatNumber(row.auditedLeadCount)} leads / ${formatNumber(row.errorCount)} errors`, renderCell: ({ row }) => `${formatNumber(row.auditedLeadCount)} leads / ${formatNumber(row.errorCount)} errors` },
                { key: "validated", name: "Validated", width: 110, getValue: (row) => row.validated ? "Yes" : "No", renderCell: ({ row }) => row.validated ? "Yes" : "No" },
                { key: "reviewNote", name: "Review remark", width: 240, getValue: (row) => row.reviewNote || "—", renderCell: ({ row }) => row.reviewNote || "—" },
                { key: "reviewedBy", name: "Reviewed by", width: 170, getValue: (row) => personName(row.reviewedBy), renderCell: ({ row }) => row.reviewedBy ? personName(row.reviewedBy) : "—" },
                { key: "status", name: "Status", width: 140, getValue: (row) => row.status, renderCell: ({ row }) => <StatusBadge value={row.status} /> },
              ]}
            />
          </Panel>
        </div>
      )}

      {tab === "issues" && (
        <div className="space-y-5">
          {manager && (
            <Panel title="Record accuracy finding or client escalation" description="Items remain pending until confirmed; only confirmed items are used in scoring.">
              <form onSubmit={handleCreateIssue} className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                <Field label="Record type"><Select value={issueForm.type} onChange={(event) => setIssueForm({ ...issueForm, type: event.target.value })}><option value="accuracy">Accuracy error</option><option value="escalation">Client escalation</option></Select></Field>
                <Field label="Quality Analyst"><Select required value={issueForm.employeeId} onChange={(event) => setIssueForm({ ...issueForm, employeeId: event.target.value })}><option value="">Select employee</option>{users.map((employee) => <option key={employee._id} value={employee._id}>{personName(employee)} — {employee.designation}</option>)}</Select></Field>
                <Field label="Related campaign (optional)"><Select value={issueForm.fileId} onChange={(event) => setIssueForm({ ...issueForm, fileId: event.target.value })}><option value="">None</option>{files.map((file) => <option key={file._id} value={file._id}>{file.campaignName}</option>)}</Select></Field>
                {issueForm.type === "accuracy" && <><Field label="Audited leads"><Input min="0" type="number" value={issueForm.leadCount} onChange={(event) => setIssueForm({ ...issueForm, leadCount: event.target.value })} /></Field><Field label="Error count"><Input min="0" type="number" value={issueForm.errorCount} onChange={(event) => setIssueForm({ ...issueForm, errorCount: event.target.value })} /></Field></>}
                <Field label="Description"><Input required value={issueForm.description} onChange={(event) => setIssueForm({ ...issueForm, description: event.target.value })} /></Field>
                <div className="flex items-end"><Button disabled={busy}>Record for review</Button></div>
              </form>
            </Panel>
          )}
          {manager && issues.some((issue) => issue.status === "pending") && (
            <Panel title="Validate pending issues" description="Confirm to include in Quality scoring, or dismiss to exclude.">
              <div className="space-y-3">
                {issues.filter((issue) => issue.status === "pending").map((issue) => (
                  <div key={issue._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                    <div><p className="font-semibold text-slate-900 dark:text-white">{issue.type} · {personName(issue.employeeId)}</p><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{issue.description} · {issue.errorCount} errors / {issue.leadCount} audited leads</p></div>
                    <div className="flex gap-2"><Button onClick={() => run(() => reviewQualityIssue(issue._id, { action: "confirm" }), "Issue confirmed.")}>Confirm</Button><Button variant="secondary" onClick={() => run(() => reviewQualityIssue(issue._id, { action: "dismiss" }), "Issue dismissed.")}>Dismiss</Button></div>
                  </div>
                ))}
              </div>
            </Panel>
          )}
          <Panel title="Accuracy and escalation register" description="Scoring includes manager-confirmed items only.">
            <QualityDataGrid
              title="Accuracy and escalation register"
              rows={issues}
              rowKeyGetter={(row) => row._id}
              emptyMessage="No accuracy findings or escalations recorded."
              columns={[
                { key: "createdAt", name: "Date", width: 180, dateFilter: true, getValue: (row) => row.createdAt, renderCell: ({ row }) => dateTime(row.createdAt) },
                { key: "employee", name: "Analyst", width: 180, getValue: (row) => personName(row.employeeId), renderCell: ({ row }) => personName(row.employeeId) },
                { key: "type", name: "Type", width: 130, getValue: (row) => row.type, renderCell: ({ row }) => String(row.type || "").replace(/^./, (value) => value.toUpperCase()) },
                { key: "campaign", name: "Campaign", width: 190, getValue: (row) => row.fileId?.campaignName || "—", renderCell: ({ row }) => row.fileId?.campaignName || "—" },
                { key: "description", name: "Description", width: 300 },
                { key: "count", name: "Errors / audited", width: 150, getValue: (row) => row.type === "accuracy" ? `${row.errorCount} / ${row.leadCount}` : "—", renderCell: ({ row }) => row.type === "accuracy" ? `${row.errorCount} / ${row.leadCount}` : "—" },
                { key: "status", name: "Status", width: 140, getValue: (row) => row.status, renderCell: ({ row }) => <StatusBadge value={row.status} /> },
              ]}
            />
          </Panel>
        </div>
      )}

      {tab === "feedback" && (
        <div className="space-y-5">
          <Panel
            title="Monthly RA feedback KPI"
            description="The feedback score is calculated separately out of 10; it does not change the existing 100-point KPI or incentive amount."
          >
            <div className="mb-5 flex flex-wrap items-end gap-3">
              <Field label="Month">
                <Select value={period.month} onChange={(event) => setPeriod({ ...period, month: Number(event.target.value) })}>
                  {Array.from({ length: 12 }, (_, index) => <option key={index + 1} value={index + 1}>{new Date(2025, index, 1).toLocaleString("en", { month: "long" })}</option>)}
                </Select>
              </Field>
              <Field label="Year"><Input type="number" min="2000" max="2100" value={period.year} onChange={(event) => setPeriod({ ...period, year: Number(event.target.value) })} /></Field>
              <Button type="button" variant="secondary" onClick={loadFeedback}><RefreshCw size={15} /> Refresh feedback</Button>
            </div>
            {manager ? (
              <form onSubmit={handleSaveFeedbackTracker} className="grid gap-4 border-t border-slate-200 pt-5 dark:border-slate-800 md:grid-cols-3">
                <Field label="Quality Analyst">
                  <Select
                    required
                    value={feedbackTrackerForm.employeeId}
                    onChange={(event) => {
                      const employeeId = event.target.value;
                      const current = feedbackTrackers.find(
                        (tracker) => String(tracker.employeeId?._id || tracker.employeeId) === employeeId,
                      );
                      setFeedbackTrackerForm({
                        employeeId,
                        assignedRaIds: (current?.assignedRaIds || []).map((resource) =>
                          String(resource._id || resource),
                        ),
                      });
                    }}
                  >
                    <option value="">Select Quality Analyst</option>
                    {feedbackOptions.qualityAnalysts.map((employee) => <option key={employee._id} value={employee._id}>{personName(employee)}</option>)}
                  </Select>
                </Field>
                <Field label="Assigned Research Analysts">
                  <Select
                    required
                    multiple
                    size={4}
                    className="min-h-28"
                    value={feedbackTrackerForm.assignedRaIds}
                    onChange={(event) => setFeedbackTrackerForm({
                      ...feedbackTrackerForm,
                      assignedRaIds: [...event.target.selectedOptions].map((option) => option.value),
                    })}
                  >
                    {feedbackOptions.researchResources.map((resource) => <option key={resource._id} value={resource._id}>{personName(resource)} — {resource.designation}</option>)}
                  </Select>
                </Field>
                <div className="flex items-end"><Button disabled={busy || !feedbackTrackerForm.employeeId || !feedbackTrackerForm.assignedRaIds.length}>Save monthly assignments</Button></div>
              </form>
            ) : feedbackTracker ? (
              <form onSubmit={handleSubmitFeedbackEntry} className="grid gap-4 border-t border-slate-200 pt-5 dark:border-slate-800 md:grid-cols-2 xl:grid-cols-4">
                <Field label="Research Analyst">
                  <Select required value={feedbackEntryForm.resourceId} onChange={(event) => setFeedbackEntryForm({ ...feedbackEntryForm, resourceId: event.target.value })}>
                    <option value="">Select assigned resource</option>
                    {feedbackTracker.assignedRaIds.map((resource) => <option key={resource._id} value={resource._id}>{personName(resource)}</option>)}
                  </Select>
                </Field>
                <Field label="Feedback date">
                  <Input required type="date" min={`${period.year}-${String(period.month).padStart(2, "0")}-01`} max={`${period.year}-${String(period.month).padStart(2, "0")}-${String(lastDayOfPeriod).padStart(2, "0")}`} value={feedbackEntryForm.feedbackDate} onChange={(event) => setFeedbackEntryForm({ ...feedbackEntryForm, feedbackDate: event.target.value })} />
                </Field>
                <Field label="Feedback details">
                  <textarea
                    required
                    rows={3}
                    value={feedbackEntryForm.feedback}
                    onChange={(event) => setFeedbackEntryForm({ ...feedbackEntryForm, feedback: event.target.value })}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-orange-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    placeholder="Audit observations, recurring errors, or data-quality issues"
                  />
                </Field>
                <div className="flex flex-col justify-end gap-2">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Feedback must be communicated verbally and documented by email.</p>
                  <Button disabled={busy || !feedbackEntryForm.resourceId}>Submit feedback</Button>
                </div>
              </form>
            ) : (
              <EmptyState>The Quality manager has not assigned your Research Analyst resources for this month.</EmptyState>
            )}
          </Panel>

          <Panel title="Feedback KPI by Quality Analyst" description={`Requirement: ${settings?.feedbackScoring?.requiredPerResource || 2} feedbacks per assigned resource each month. One must be recorded by day ${settings?.feedbackScoring?.firstHalfThroughDay || 15}, and one after that day.`}>
            {feedbackTrackers.length ? (
              <QualityDataGrid
                title="Monthly RA feedback KPI"
                rows={feedbackTrackers}
                rowKeyGetter={(row) => row._id}
                columns={[
                  { key: "qualityAnalyst", name: "Quality Analyst", width: 180, getValue: (row) => personName(row.employeeId), renderCell: ({ row }) => personName(row.employeeId) },
                  { key: "assignedResources", name: "Assigned RAs", width: 120, getValue: (row) => row.scoring?.assignedResources, renderCell: ({ row }) => formatNumber(row.scoring?.assignedResources) },
                  { key: "requiredFeedbacks", name: "Required", width: 110, getValue: (row) => row.scoring?.requiredFeedbacks, renderCell: ({ row }) => formatNumber(row.scoring?.requiredFeedbacks) },
                  { key: "feedbackGiven", name: "Feedback given", width: 130, getValue: (row) => row.scoring?.feedbackGiven, renderCell: ({ row }) => formatNumber(row.scoring?.feedbackGiven) },
                  { key: "missedFeedbacks", name: "Missed", width: 100, getValue: (row) => row.scoring?.missedFeedbacks, renderCell: ({ row }) => formatNumber(row.scoring?.missedFeedbacks) },
                  { key: "incorrectFeedback", name: "Verified incorrect", width: 140, getValue: (row) => row.scoring?.incorrectFeedbackCount, renderCell: ({ row }) => formatNumber(row.scoring?.incorrectFeedbackCount) },
                  { key: "feedbackPoints", name: "Feedback KPI points", width: 160, getValue: (row) => row.scoring?.points, renderCell: ({ row }) => `${Number(row.scoring?.points || 0).toFixed(2)} / ${Number(row.scoring?.maxPoints || 10).toFixed(2)}` },
                ]}
              />
            ) : (
              <EmptyState>No monthly RA feedback trackers have been assigned for this period.</EmptyState>
            )}
          </Panel>

          <Panel title="Individual RA feedback records" description="Managers validate each entry. Verified incorrect entries deduct the configured feedback penalty.">
            {feedbackEntries.length ? (
              <QualityDataGrid
                title="Individual RA feedback records"
                rows={feedbackEntries}
                rowKeyGetter={(row) => row._id}
                columns={[
                  ...(manager ? [{ key: "qualityAnalyst", name: "Quality Analyst", width: 170, getValue: (row) => personName(row.qualityAnalyst), renderCell: ({ row }) => personName(row.qualityAnalyst) }] : []),
                  { key: "resource", name: "Research Analyst", width: 170, getValue: (row) => personName(row.resourceId), renderCell: ({ row }) => personName(row.resourceId) },
                  { key: "feedbackDate", name: "Date", width: 170, dateFilter: true, getValue: (row) => row.feedbackDate, renderCell: ({ row }) => dateTime(row.feedbackDate) },
                  { key: "cycle", name: "Half of month", width: 130, getValue: (row) => row.cycle, renderCell: ({ row }) => row.cycle === "first_half" ? "First half" : "Second half" },
                  { key: "feedback", name: "Feedback", width: 300 },
                  { key: "communication", name: "Communicated", width: 160, getValue: (row) => "Verbal + email", renderCell: () => "Verbal + email" },
                  { key: "validation", name: "Validation", width: 130, getValue: (row) => row.reviewStatus, renderCell: ({ row }) => <StatusBadge value={row.reviewStatus} /> },
                  ...(manager ? [{
                    key: "reviewAction",
                    name: "Manager validation",
                    width: 360,
                    getValue: (row) => row.reviewNote || "",
                    renderCell: ({ row }) => row.reviewStatus === "pending" ? (
                      <div className="flex items-center gap-2">
                        <Input
                          aria-label={`Review note for ${personName(row.resourceId)}`}
                          placeholder="Reason required if incorrect"
                          className="w-44"
                          value={feedbackReviewNotes[row._id] || ""}
                          onChange={(event) => setFeedbackReviewNotes((current) => ({ ...current, [row._id]: event.target.value }))}
                        />
                        <Button type="button" disabled={busy} onClick={() => handleReviewFeedbackEntry(row, "correct")}>Correct</Button>
                        <Button type="button" variant="secondary" disabled={busy || !feedbackReviewNotes[row._id]?.trim()} onClick={() => handleReviewFeedbackEntry(row, "incorrect")}>Incorrect</Button>
                      </div>
                    ) : row.reviewNote || "—",
                  }] : []),
                ]}
              />
            ) : (
              <EmptyState>No feedback records have been submitted for this month.</EmptyState>
            )}
          </Panel>
        </div>
      )}

      {tab === "reports" && (
        <div className="space-y-5">
          <Panel title="Monthly Quality KPI and incentive report" description="Scores show the current formula and metrics. Finalized periods retain a snapshot and cannot be recalculated.">
            <div className="mb-5 flex flex-wrap items-end gap-3">
              <Field label="Month"><Select value={period.month} onChange={(event) => setPeriod({ ...period, month: Number(event.target.value) })}>{Array.from({ length: 12 }, (_, index) => <option key={index + 1} value={index + 1}>{new Date(2025, index, 1).toLocaleString("en", { month: "long" })}</option>)}</Select></Field>
              <Field label="Year"><Input type="number" min="2000" max="2100" value={period.year} onChange={(event) => setPeriod({ ...period, year: Number(event.target.value) })} /></Field>
              <Button variant="secondary" onClick={loadScores}><RefreshCw size={15} /> Recalculate draft scores</Button>
            </div>
            {scores.length === 0 ? <EmptyState>No Quality analysts or scores are available for this period.</EmptyState> : (
              <div className="space-y-4">
                {scores.map((score) => {
                  const employeeId = String(score.employeeId?._id || score.employeeId);
                  const employee = users.find((person) => String(person._id) === employeeId);
                  const metrics = score.metrics || {};
                  const points = metrics.components || {};
                  return (
                    <article key={employeeId} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div><h3 className="font-bold text-slate-900 dark:text-white">{score.employeeName || personName(employee)}</h3><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{score.employeeCode || employee?.employeeCode || ""} · {score.designation || employee?.designation}</p></div>
                        <div className="flex items-center gap-3"><p className="text-lg font-extrabold text-orange-700 dark:text-orange-300">{Number(score.kpiPoints || 0).toFixed(2)} / 100 KPI</p>{score.finalized ? <StatusBadge value="approved" /> : manager && <Button onClick={() => handleFinalize(score)}>Finalize</Button>}</div>
                      </div>
                      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {[
                          ["Delivery", points.delivery, `${metrics.onTimeFiles || 0}/${metrics.eligibleFiles || 0} on time`],
                          ["Accuracy", points.accuracy, `${metrics.accuracyPercentage || 0}% · ${metrics.confirmedErrors || 0} errors`],
                          ["Escalations", points.escalation, `${metrics.confirmedEscalations || 0} confirmed`],
                          ["Ad-hoc tasks", points.adHocTasks, `${metrics.completedAdHocTasks || 0} validated`],
                          ["File auditing", points.fileAuditing, `${formatNumber(metrics.auditedLeads)} / ${formatNumber(metrics.auditTarget)} leads`],
                          ["Attendance", points.attendance, `${metrics.attendancePercentage || 0}%`],
                        ].map(([label, value, detail]) => <div key={label} className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-1 font-bold text-slate-900 dark:text-white">{Number(value || 0).toFixed(2)} points</p><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{detail}</p></div>)}
                      </div>
                      {metrics.feedbackKpi && (
                        <div className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50 p-3 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                          <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">Standalone RA Feedback KPI</p>
                          <p className="mt-1 font-bold text-slate-900 dark:text-white">
                            {Number(metrics.feedbackKpi.points || 0).toFixed(2)} / {Number(metrics.feedbackKpi.maxPoints || 10).toFixed(2)} points
                          </p>
                          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                            {formatNumber(metrics.feedbackKpi.feedbackGiven)} / {formatNumber(metrics.feedbackKpi.requiredFeedbacks)} feedbacks · {formatNumber(metrics.feedbackKpi.missedFeedbacks)} missed · {formatNumber(metrics.feedbackKpi.incorrectFeedbackCount)} verified incorrect
                          </p>
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Displayed separately; not included in the existing overall KPI or incentive amount.</p>
                        </div>
                      )}
                      <div className="mt-4 rounded-lg bg-orange-50 p-3 text-sm text-orange-900 dark:bg-orange-500/10 dark:text-orange-100">
                        <p><strong>Incentive points:</strong> {Number(score.incentivePoints || 0).toFixed(2)} · <strong>Calculated amount:</strong> ₹{formatNumber(score.incentiveAmount || 0)}</p>
                        <p className="mt-1 text-xs">Incentive payout is configurable by monthly amount, minimum points, and tenure; amount is prorated by KPI points.</p>
                      </div>
                      <details className="mt-4">
                        <summary className="cursor-pointer text-sm font-semibold text-slate-700 dark:text-slate-200">Show calculation formula</summary>
                        <div className="mt-3 grid gap-2 text-xs text-slate-600 dark:text-slate-300 sm:grid-cols-2">
                          {Object.entries(score.formulaSnapshot || {}).filter(([, value]) => typeof value === "string").map(([label, formula]) => <p key={label}><strong className="capitalize">{label}:</strong> {formula}</p>)}
                        </div>
                      </details>
                    </article>
                  );
                })}
              </div>
            )}
          </Panel>
          <Panel
            title="Monthly campaign assignment and delay report"
            description="Campaign creation is grouped by file creation date. Assignment counts, completion status, and download/upload delays are grouped by assignment date in Asia/Kolkata time."
          >
            <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["Campaign files created", monthlyCreatedFileCount],
                ["Files assigned", monthlyAssignmentRows.length],
                ["Files downloaded", monthlyWorkflowMetrics.downloaded],
                ["Audit workbooks uploaded", monthlyWorkflowMetrics.submitted],
                ["Manager approved", monthlyWorkflowMetrics.approved],
                ["Average download delay", monthlyWorkflowMetrics.averageDownloadDelay == null ? "—" : formatElapsedMinutes(Math.round(monthlyWorkflowMetrics.averageDownloadDelay))],
                ["Average assignment-to-upload delay", monthlyWorkflowMetrics.averageUploadDelay == null ? "—" : formatElapsedMinutes(Math.round(monthlyWorkflowMetrics.averageUploadDelay))],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
                  <p className="mt-1 font-bold text-slate-900 dark:text-white">
                    {typeof value === "number" ? formatNumber(value) : value}
                  </p>
                </div>
              ))}
            </div>
            <QualityDataGrid
              title={`${new Date(period.year, period.month - 1, 1).toLocaleString("en", { month: "long" })} ${period.year} campaign assignments`}
              rows={monthlyAssignmentRows}
              rowKeyGetter={(row) => row._id}
              emptyMessage="No campaign assignments were made during this month."
              columns={[
                { key: "campaign", name: "Campaign", width: 180, getValue: (row) => row.fileId?.campaignName || "Campaign", renderCell: ({ row }) => row.fileId?.campaignName || "Campaign" },
                { key: "fileCreated", name: "Campaign created", width: 180, dateFilter: true, getValue: (row) => row.fileId?.createdAt, renderCell: ({ row }) => dateTime(row.fileId?.createdAt) },
                { key: "assignedAt", name: "Assigned", width: 180, dateFilter: true, getValue: (row) => row.assignedAt, renderCell: ({ row }) => dateTime(row.assignedAt) },
                { key: "employee", name: "Primary QA", width: 170, getValue: (row) => personName(row.employeeId), renderCell: ({ row }) => personName(row.employeeId) },
                { key: "downloadedAt", name: "Downloaded", width: 180, dateFilter: true, getValue: (row) => row.downloadedAt, renderCell: ({ row }) => dateTime(row.downloadedAt) },
                { key: "downloadDelay", name: "Download delay", width: 140, getValue: (row) => row.downloadDelayMinutes, renderCell: ({ row }) => formatElapsedMinutes(row.downloadDelayMinutes) },
                { key: "submittedAt", name: "Audit uploaded", width: 180, dateFilter: true, getValue: (row) => row.submittedAt, renderCell: ({ row }) => dateTime(row.submittedAt) },
                { key: "uploadDelay", name: "Upload delivery", width: 190, getValue: (row) => row.auditUploadDelayMinutes, renderCell: ({ row }) => formatAuditUploadResult(row) },
                { key: "seniorReviewedAt", name: "Senior reviewed", width: 180, dateFilter: true, getValue: (row) => row.seniorReviewedAt, renderCell: ({ row }) => dateTime(row.seniorReviewedAt) },
                { key: "managerReviewedAt", name: "Manager reviewed", width: 180, dateFilter: true, getValue: (row) => row.managerReviewedAt, renderCell: ({ row }) => dateTime(row.managerReviewedAt) },
                { key: "status", name: "Status", width: 140, getValue: (row) => row.status, renderCell: ({ row }) => <StatusBadge value={row.status} /> },
              ]}
            />
          </Panel>
        </div>
      )}

      {tab === "settings" && manager && settings && (
        <form onSubmit={saveSettings} className="space-y-5">
          <Panel title="KPI points and incentive configuration" description="Each designation's KPI weights must total exactly 100 points. Finalized scores retain their saved settings.">
            <div className="grid gap-5 lg:grid-cols-2">
              {settings.designations.map((config, index) => {
                const total = ["deliveryPoints", "accuracyPoints", "escalationPoints", "adHocPoints", "auditPoints", "attendancePoints"].reduce((sum, field) => sum + Number(config[field] || 0), 0);
                return (
                  <div key={config.designation} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-slate-900 dark:text-white">{config.designation}</h3><span className={`text-sm font-bold ${Math.abs(total - 100) < 0.01 ? "text-emerald-600" : "text-rose-600"}`}>Total {total.toFixed(2)} / 100</span></div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {[["Delivery", "deliveryPoints"], ["Accuracy", "accuracyPoints"], ["Escalations", "escalationPoints"], ["Ad-hoc tasks", "adHocPoints"], ["File auditing", "auditPoints"], ["Attendance", "attendancePoints"]].map(([label, key]) => <Field key={key} label={`${label} points`}><Input min="0" max="100" step="0.25" type="number" value={config[key]} onChange={(event) => updateDesignation(index, key, event.target.value)} /></Field>)}
                      <Field label="Monthly audited-lead target"><Input min="0" type="number" value={config.monthlyAuditTarget} onChange={(event) => updateDesignation(index, "monthlyAuditTarget", event.target.value)} /></Field>
                      <Field label="Accuracy formula"><Select value={config.accuracyMethod} onChange={(event) => updateDesignation(index, "accuracyMethod", event.target.value)}><option value="lead-based">Lead-based percentage</option><option value="error-tier">Error-count tiers</option></Select></Field>
                      <Field label="Monthly incentive amount (₹)"><Input min="0" type="number" value={config.monthlyIncentiveAmount} onChange={(event) => updateDesignation(index, "monthlyIncentiveAmount", event.target.value)} /></Field>
                      <Field label="Minimum KPI points for incentive"><Input min="0" max="100" step="0.25" type="number" value={config.incentiveMinimumPoints} onChange={(event) => updateDesignation(index, "incentiveMinimumPoints", event.target.value)} /></Field>
                      <Field label="Minimum tenure (months)"><Input min="0" type="number" value={config.minimumTenureMonths} onChange={(event) => updateDesignation(index, "minimumTenureMonths", event.target.value)} /></Field>
                    </div>
                    <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">Lead-based accuracy: (audited leads − confirmed errors) ÷ audited leads × accuracy points. Escalations: max(0, points − 3 × confirmed escalations). Incentive amount is prorated by KPI points after eligibility.</p>
                    {config.accuracyMethod === "error-tier" && (
                      <div className="mt-4 space-y-2">
                        <div className="flex items-center justify-between">
                          <p className="text-sm font-semibold">Accuracy error tiers</p>
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => setSettings((current) => ({
                              ...current,
                              designations: current.designations.map((item, currentIndex) =>
                                currentIndex === index
                                  ? { ...item, accuracyTiers: [...item.accuracyTiers, { errors: "", percentage: "" }] }
                                  : item,
                              ),
                            }))}
                          >
                            Add tier
                          </Button>
                        </div>
                        {config.accuracyTiers.map((tier, tierIndex) => (
                          <div key={tierIndex} className="grid grid-cols-[1fr_1fr_auto] items-end gap-3">
                            <Field label="Confirmed errors">
                              <Input min="0" type="number" value={tier.errors} onChange={(event) => updateAccuracyTier(index, tierIndex, "errors", event.target.value)} />
                            </Field>
                            <Field label="Accuracy percentage">
                              <Input min="0" max="100" type="number" value={tier.percentage} onChange={(event) => updateAccuracyTier(index, tierIndex, "percentage", event.target.value)} />
                            </Field>
                            <Button
                              type="button"
                              variant="danger"
                              onClick={() => setSettings((current) => ({
                                ...current,
                                designations: current.designations.map((item, currentIndex) =>
                                  currentIndex === index
                                    ? { ...item, accuracyTiers: item.accuracyTiers.filter((_, currentTierIndex) => currentTierIndex !== tierIndex) }
                                    : item,
                                ),
                              }))}
                            >
                              Remove
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Panel>
          <Panel title="Monthly RA feedback KPI points" description="This standalone score is shown separately from the existing 100-point KPI and incentive calculation. New feedback trackers save a snapshot of these settings.">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Maximum feedback KPI points">
                <Input min="0" max="100" step="0.25" type="number" value={settings.feedbackScoring.maxPoints} onChange={(event) => updateFeedbackScoring("maxPoints", event.target.value)} />
              </Field>
              <Field label="Required feedbacks per RA each month">
                <Input type="number" value={settings.feedbackScoring.requiredPerResource} disabled />
              </Field>
              <Field label="First-half cutoff day">
                <Input min="1" max="30" type="number" value={settings.feedbackScoring.firstHalfThroughDay} onChange={(event) => updateFeedbackScoring("firstHalfThroughDay", event.target.value)} />
              </Field>
              <Field label="Deduction per verified incorrect feedback">
                <Input min="0" max="100" step="0.25" type="number" value={settings.feedbackScoring.incorrectPenalty} onChange={(event) => updateFeedbackScoring("incorrectPenalty", event.target.value)} />
              </Field>
            </div>
            <div className="mt-5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-white">Points by missed-feedback count</h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">The final row applies to the threshold shown and all higher counts.</p>
                </div>
                <Button type="button" variant="secondary" onClick={addFeedbackTier}>Add tier</Button>
              </div>
              {settings.feedbackScoring.missedFeedbackTiers.map((tier, index) => (
                <div key={index} className="grid grid-cols-[1fr_1fr_auto] items-end gap-3">
                  <Field label="Maximum missed feedbacks">
                    <Input
                      min="0"
                      type="number"
                      disabled={tier.maxMissed == null}
                      placeholder={tier.maxMissed == null ? "Unlimited" : ""}
                      value={tier.maxMissed ?? ""}
                      onChange={(event) => updateFeedbackTier(index, "maxMissed", event.target.value)}
                    />
                  </Field>
                  <Field label="Points awarded">
                    <Input min="0" max={settings.feedbackScoring.maxPoints} step="0.25" type="number" value={tier.points} onChange={(event) => updateFeedbackTier(index, "points", event.target.value)} />
                  </Field>
                  <Button type="button" variant="danger" disabled={tier.maxMissed == null} onClick={() => removeFeedbackTier(index)}>Remove</Button>
                </div>
              ))}
            </div>
          </Panel>
          <Panel title="Shift-based TAT rules" description={`TAT counts only ${formatShiftTime(settings.shiftStartTime)}–${formatShiftTime(settings.shiftEndTime)} Asia/Kolkata shift hours, every calendar day. Existing assignments keep the shift schedule they were created with.`}>
            <div className="mb-4 grid gap-3 sm:grid-cols-2">
              <Field label="Shift starts (Asia/Kolkata)">
                <Input
                  required
                  type="time"
                  value={settings.shiftStartTime}
                  onChange={(event) => setSettings({ ...settings, shiftStartTime: event.target.value })}
                />
              </Field>
              <Field label="Shift ends (Asia/Kolkata)">
                <Input
                  required
                  type="time"
                  value={settings.shiftEndTime}
                  onChange={(event) => setSettings({ ...settings, shiftEndTime: event.target.value })}
                />
              </Field>
            </div>
            <div className="mb-4 flex justify-end"><Button type="button" variant="secondary" onClick={addTATRule}>Add TAT rule</Button></div>
            <div className="space-y-3">
              {settings.tatRules.map((rule, index) => <div key={`${rule.campaignType}-${index}`} className="grid gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800 sm:grid-cols-2 lg:grid-cols-6">
                <Field label="Campaign type"><Select value={rule.campaignType} onChange={(event) => updateTATRule(index, "campaignType", event.target.value)}><option value="database">Database</option><option value="day-to-day">Day-to-day</option></Select></Field>
                <Field label="Minimum leads"><Input min="1" type="number" value={rule.minLeads} onChange={(event) => updateTATRule(index, "minLeads", event.target.value)} /></Field>
                <Field label="Maximum leads (blank = unlimited)"><Input min={rule.minLeads} type="number" value={rule.maxLeads ?? ""} onChange={(event) => updateTATRule(index, "maxLeads", event.target.value)} /></Field>
                <Field label="TAT hours"><Input min="0.25" step="0.25" type="number" value={rule.hours} onChange={(event) => updateTATRule(index, "hours", event.target.value)} /></Field>
                <Field label="Cross-check hours"><Input min="0" step="0.25" type="number" value={rule.crossCheckHours ?? ""} onChange={(event) => updateTATRule(index, "crossCheckHours", event.target.value)} /></Field>
                <div className="flex items-end"><Button type="button" variant="danger" onClick={() => removeTATRule(index)}>Remove</Button></div>
              </div>)}
            </div>
            <div className="mt-4 max-w-xs"><Field label="Manager review below 50 leads (minutes)"><Input min="0" type="number" value={settings.managerReviewMinutesUnder50} onChange={(event) => setSettings({ ...settings, managerReviewMinutesUnder50: Number(event.target.value) })} /></Field></div>
          </Panel>
          <div className="flex justify-end"><Button disabled={busy}><Settings size={16} /> Save Quality settings</Button></div>
        </form>
      )}
      {tab === "settings" && manager && !settings && <EmptyState>Loading Quality settings…</EmptyState>}
    </div>
  );
}
