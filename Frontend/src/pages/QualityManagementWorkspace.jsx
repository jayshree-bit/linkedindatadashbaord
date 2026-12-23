import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import DataGridPage from "../components/DataGridPage";
import {
  AlertTriangle,
  BadgeCheck,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  ListChecks,
  RefreshCw,
  Settings,
  Upload,
  Users,
} from "lucide-react";
import { useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { useConfirm, useToast } from "../components/Feedbackprovider";
import { can } from "../features/authSlice";
import ReactSelect from "react-select";
import {
  getQualityCampaignWorkTypes,
  QUALITY_CAMPAIGN_TYPES,
} from "../constants/qualityCampaignTypes";
import {
  assignQualityCampaignFile,
  createQualityCampaignFromHandoff,
  renameQualityCampaign,
  createQualityIssue,
  createQualityTask,
  downloadQualityAuditFile,
  downloadQualityCampaignWorkbook,
  downloadQualityCampaignHandoff,
  getQualityAuditFileRows,
  downloadQualityCampaignFile,
  getEmailMarketingRecipients,
  getQualityNewsletterHandoffs,
  getQualityNewsletterHandoffRows,
  downloadQualityNewsletterHandoffFile,
  generateQualityNewsletterHandoff,
  uploadQualityNewsletterHandoff,
  finalizeQualityMonthlyScore,
  saveQualityManagerPoints,
  getQualityCampaignFileRows,
  getQualityCampaignHandoffs,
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
  pauseQualitySeniorReview,
  requestQualityExtension,
  resumeQualityAssignment,
  resumeQualitySeniorReview,
  resumeQualityTask,
  reviewQualityAssignment,
  reviewQualityExtension,
  reviewQualityIssue,
  reviewQualityFeedbackEntry,
  reviewQualitySeniorAssignment,
  pauseQualityTask,
  reviewQualityTask,
  startQualityAssignment,
  startQualitySeniorReview,
  startQualityTask,
  revokeQualityCampaignAssignment,
  saveQualityFeedbackTracker,
  submitQualityFeedbackEntry,
  submitQualityAssignment,
  uploadQualityManagerReviewRpf,
  uploadQualitySeniorReviewRpf,
  submitQualityTask,
  updateQualityManagementSettings,
  uploadQualityCampaignFile,
} from "../services/qualityManagementService";

const initialForm = {
  campaignName: "",
  campaignDate: "",
  campaignType: "database",
  campaignKind: "CDQA",
  priority: "normal",
};
import QualityManagementFilesTab from "./qualityManagementTabs/QualityManagementFilesTab";
import QualityManagementNewsletterTab from "./qualityManagementTabs/QualityManagementNewsletterTab";
import QualityManagementAssignmentsTab from "./qualityManagementTabs/QualityManagementAssignmentsTab";
import QualityManagementTasksTab from "./qualityManagementTabs/QualityManagementTasksTab";
import QualityManagementIssuesTab from "./qualityManagementTabs/QualityManagementIssuesTab";
import QualityManagementFeedbackTab from "./qualityManagementTabs/QualityManagementFeedbackTab";
import QualityManagementReportsTab from "./qualityManagementTabs/QualityManagementReportsTab";
import QualityManagementSettingsTab from "./qualityManagementTabs/QualityManagementSettingsTab";
const formatActiveElapsed = (startedAt, pauseHistory = [], status, now) => {
  const start = new Date(startedAt).getTime();
  if (!startedAt || Number.isNaN(start)) return "Not started";
  const latestPause = pauseHistory.at(-1);
  const end = status === "paused" && latestPause?.pausedAt
    ? new Date(latestPause.pausedAt).getTime()
    : now;
  let pausedMilliseconds = 0;
  pauseHistory.forEach((pause) => {
    if (!pause?.resumedAt) return;
    const pausedAt = new Date(pause.pausedAt).getTime();
    const resumedAt = new Date(pause.resumedAt).getTime();
    if (
      Number.isNaN(pausedAt) ||
      Number.isNaN(resumedAt) ||
      pausedAt < start ||
      resumedAt > end
    ) return;
    pausedMilliseconds += Math.max(0, resumedAt - pausedAt);
  });
  const elapsedSeconds = Math.max(0, Math.floor((end - start - pausedMilliseconds) / 1000));
  const hours = Math.floor(elapsedSeconds / 3600);
  const minutes = Math.floor((elapsedSeconds % 3600) / 60);
  const seconds = elapsedSeconds % 60;
  return [hours, minutes, seconds]
    .map((value, index) => index === 0 ? String(value).padStart(2, "0") : String(value).padStart(2, "0"))
    .join(":");
};

const formatTaskDuration = (task, now) => {
  if (!task?.startedAt) return "—";
  const start = new Date(task.startedAt).getTime();
  const latestPause = task.pauseHistory?.at(-1);
  const endValue = task.completedAt
    || task.submittedAt
    || (task.status === "paused" ? latestPause?.pausedAt : now);
  const end = new Date(endValue).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return "—";
  let pausedMilliseconds = 0;
  task.pauseHistory?.forEach((pause) => {
    const pausedAt = new Date(pause.pausedAt).getTime();
    const resumedAt = pause.resumedAt ? new Date(pause.resumedAt).getTime() : end;
    if (
      Number.isNaN(pausedAt) ||
      Number.isNaN(resumedAt) ||
      pausedAt >= end
    ) return;
    pausedMilliseconds += Math.max(0, Math.min(resumedAt, end) - pausedAt);
  });
  const elapsedSeconds = Math.max(0, Math.floor((end - start - pausedMilliseconds) / 1000));
  const hours = Math.floor(elapsedSeconds / 3600);
  const minutes = Math.floor((elapsedSeconds % 3600) / 60);
  const seconds = elapsedSeconds % 60;
  return [hours, minutes, seconds]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
};

const formatAssignedToCompleted = (task) => {
  if (!task?.assignedAt || !task?.completedAt) return "—";
  const assignedAt = new Date(task.assignedAt).getTime();
  const completedAt = new Date(task.completedAt).getTime();
  if (Number.isNaN(assignedAt) || Number.isNaN(completedAt)) return "—";
  const elapsedSeconds = Math.max(0, Math.floor((completedAt - assignedAt) / 1000));
  const hours = Math.floor(elapsedSeconds / 3600);
  const minutes = Math.floor((elapsedSeconds % 3600) / 60);
  const seconds = elapsedSeconds % 60;
  return [hours, minutes, seconds]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
};

const formatDurationBetween = (startAt, endAt, pauseHistory = []) => {
  if (!startAt || !endAt) return "—";
  const start = new Date(startAt).getTime();
  const end = new Date(endAt).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return "—";
  let pausedMilliseconds = 0;
  pauseHistory.forEach((pause) => {
    const pausedAt = new Date(pause.pausedAt).getTime();
    const resumedAt = pause.resumedAt
      ? new Date(pause.resumedAt).getTime()
      : end;
    if (
      Number.isNaN(pausedAt) ||
      Number.isNaN(resumedAt) ||
      pausedAt >= end
    ) return;
    pausedMilliseconds += Math.max(0, Math.min(resumedAt, end) - pausedAt);
  });
  const elapsedSeconds = Math.max(
    0,
    Math.floor((end - start - pausedMilliseconds) / 1000),
  );
  const hours = Math.floor(elapsedSeconds / 3600);
  const minutes = Math.floor((elapsedSeconds % 3600) / 60);
  const seconds = elapsedSeconds % 60;
  return [hours, minutes, seconds]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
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
const optionalPersonName = (person) => person ? personName(person) : "—";
const personEmail = (person) => person?.email || "Email unavailable";
const referenceId = (value) => String(value?._id || value?.id || value || "");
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
  "senior-review-paused": "Senior QA review paused",
  "senior-review-resumed": "Senior QA review resumed",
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
  const warning = ["submitted", "senior_review", "manager_review", "in_progress", "paused", "pending", "rework", "manager_rework", "returned"].includes(value);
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

function TaskStatusProgress({ value }) {
  const steps = [
    { key: "assigned", label: "Assigned" },
    { key: "started", label: "Started" },
    { key: "submitted", label: "Submitted" },
    { key: "completed", label: "Completed" },
  ];
  const currentIndex = {
    assigned: 0,
    in_progress: 1,
    paused: 1,
    submitted: 2,
    returned: 2,
    completed: 3,
  }[value] ?? -1;
  if (currentIndex < 0) return <StatusBadge value={value} />;
  return (
    <div className="min-w-64">
      <div className="mb-1 flex items-center justify-between gap-2">
        <StatusBadge value={value} />
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
          {value === "paused" ? "Paused" : value === "returned" ? "Returned" : ""}
        </span>
      </div>
      <div className="flex items-center">
        {steps.map((step, index) => {
          const complete = index < currentIndex || value === "completed";
          const active = index === currentIndex && value !== "completed";
          return (
            <div key={step.key} className="flex min-w-0 flex-1 items-center last:flex-none">
              <div
                title={step.label}
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold ${
                  complete
                    ? "border-emerald-600 bg-emerald-600 text-white"
                    : active
                      ? "border-orange-500 bg-orange-50 text-orange-700 dark:bg-orange-950 dark:text-orange-300"
                      : "border-slate-300 bg-white text-slate-400 dark:border-slate-600 dark:bg-slate-900"
                }`}
              >
                {complete ? "✓" : index + 1}
              </div>
              {index < steps.length - 1 && (
                <div className={`h-1 min-w-5 flex-1 ${complete ? "bg-emerald-500" : "bg-slate-200 dark:bg-slate-700"}`} />
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex justify-between text-[9px] text-slate-500 dark:text-slate-400">
        {steps.map((step) => <span key={step.key}>{step.label}</span>)}
      </div>
    </div>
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

export default function QualityManagementWorkspace({ tab }) {
  const { user } = useSelector((state) => state.auth);
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const manager = user?.role?.name === "Admin" ||
    (user?.designation === "Assistant Manager – Quality" &&
      can(user, "qualityManagement", "team"));
  const currentUserId = referenceId(user);
  const qualityEmployee = ["Quality Analyst", "Senior Quality Analyst"].includes(user?.designation) &&
    can(user, "qualityManagement", "view");
  const isQualityAnalyst = user?.designation === "Quality Analyst" &&
    can(user, "qualityManagement", "view");
  const canCreateTasks = manager || qualityEmployee;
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
  const [campaignHandoffs, setCampaignHandoffs] = useState([]);
  const [selectedCampaignHandoffId, setSelectedCampaignHandoffId] = useState("");
  const [selectedNewsletterRowId, setSelectedNewsletterRowId] = useState("");
  const [newsletterRowData, setNewsletterRowData] = useState(null);
  const [newsletterForm, setNewsletterForm] = useState({
    title: "",
    campaignFileId: "",
    recipientId: "",
    file: null,
  });
  const [settings, setSettings] = useState(null);
  const [scores, setScores] = useState([]);
  const [qualityManagerPointsDraft, setQualityManagerPointsDraft] = useState({});
  const [feedbackTrackers, setFeedbackTrackers] = useState([]);
  const [feedbackOptions, setFeedbackOptions] = useState({ qualityAnalysts: [], researchResources: [] });
  const [period, setPeriod] = useState(defaultMonth);
  const [uploadForm, setUploadForm] = useState(initialForm);
  const [upload, setUpload] = useState(null);
  const [campaignEdit, setCampaignEdit] = useState(null);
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
  const [taskPauseReason, setTaskPauseReason] = useState("");
  const [clockNow, setClockNow] = useState(Date.now());
  const [workForm, setWorkForm] = useState({ qaCommentFile: null, rpfFile: null });
  const [seniorRpfFile, setSeniorRpfFile] = useState(null);
  const [managerRpfFile, setManagerRpfFile] = useState(null);
  const [auditRowData, setAuditRowData] = useState(null);
  const [auditRowsLoading, setAuditRowsLoading] = useState(false);
  const [pauseReason, setPauseReason] = useState("");
  const [extensionForm, setExtensionForm] = useState({ requestedHours: "1", reason: "" });
  const [reviewNote, setReviewNote] = useState("");
  const [seniorReviewPauseReason, setSeniorReviewPauseReason] = useState("");
  const [approvedExtensionHours, setApprovedExtensionHours] = useState("");
  const [feedbackTrackerForm, setFeedbackTrackerForm] = useState({ employeeId: "", assignedRaIds: [] });
  const [feedbackEntryForm, setFeedbackEntryForm] = useState({
    resourceId: "",
    campaigns: [],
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
    assignmentId: "",
    campaigns: [],
    escalationType: "none",
    leadCount: "0",
    errorCount: "0",
    description: "",
  });
  const canReviewTasks = tasks.some(
    (task) => referenceId(task.assignedBy) === currentUserId,
  );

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
        (manager || qualityEmployee)
          ? getEmailMarketingRecipients()
          : Promise.resolve([]),
        getQualityNewsletterHandoffs({ month: period.month, year: period.year }),
        manager ? getQualityCampaignHandoffs() : Promise.resolve([]),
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
      setCampaignHandoffs(results[9]);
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
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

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
        manager || isQualityAnalyst
          ? getQualityFeedbackOptions()
          : Promise.resolve(null),
      ]);
      setFeedbackTrackers(trackers);
      if (options) {
        setFeedbackOptions(options);
        setFeedbackTrackerForm((current) => {
          const firstAnalyst = options.qualityAnalysts[0];
          const employeeId = current.employeeId || String(firstAnalyst?._id || "");
          const mappedResourceIds = (options.feedbackMappings || [])
            .filter(
              (mapping) =>
                String(mapping.qaEmployeeId?._id || mapping.qaEmployeeId) ===
                employeeId,
            )
            .map((mapping) =>
              String(
                mapping.resourceEmployeeId?._id ||
                  mapping.resourceEmployeeId ||
                  "",
              ),
            );
          return {
            ...current,
            employeeId,
            assignedRaIds: mappedResourceIds,
          };
        });
      }
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to load monthly RA feedback.");
    }
  }, [isQualityAnalyst, manager, period, toast]);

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
  const primaryAssignment = selectedFile?.primaryAssignmentId;
  const isWholeFileAssignmentActive =
    primaryAssignment &&
    !["approved", "reassigned", "cancelled"].includes(primaryAssignment.status) &&
    (primaryAssignment.assignedLeadCount ?? selectedFile.leadCount) >= selectedFile.leadCount;
  const canReassignUnstartedFile =
    isWholeFileAssignmentActive &&
    primaryAssignment.status === "assigned" &&
    !primaryAssignment.auditStartedAt;
  const hasStartedWholeFileAssignment =
    isWholeFileAssignmentActive && !canReassignUnstartedFile;
  const hasActiveWholeFileAssignment =
    canReassignUnstartedFile || hasStartedWholeFileAssignment;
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
  const selectedTask = useMemo(
    () => tasks.find((task) => String(task._id) === String(selectedTaskId)),
    [tasks, selectedTaskId],
  );
  const taskEmployeeName = (task) => {
    const employeeId = referenceId(task.employeeId);
    const employee = users.find((userOption) => referenceId(userOption) === employeeId)
      || (typeof task.employeeId === "object" ? task.employeeId : null);
    return personName(employee);
  };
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
    ["assigned", "in_progress", "paused", "submitted", "senior_review", "manager_review", "rework", "manager_rework"].includes(assignment.status),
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
  const canAssignCampaign = manager || seniorReviewer;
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
    if (!upload && !selectedCampaignHandoffId) {
      toast.error("Choose a received campaign file or upload an Excel workbook.");
      return;
    }
    run(async () => {
      if (selectedCampaignHandoffId) {
        await createQualityCampaignFromHandoff(
          selectedCampaignHandoffId,
          uploadForm,
        );
      } else {
        await uploadQualityCampaignFile({
          ...uploadForm,
          existingCampaignId: selectedFileId || undefined,
          file: upload,
        });
      }
      setUpload(null);
      setSelectedCampaignHandoffId("");
      setUploadForm(initialForm);
    }, selectedCampaignHandoffId
      ? "Campaign created from the received SME file."
      : "Campaign file uploaded.");
  };

  const handleRenameCampaign = (file) => {
    setCampaignEdit({
      fileId: file._id,
      campaignName: file.campaignName || "",
      campaignType: file.campaignType || "database",
      campaignKinds: file.campaignKinds?.length
        ? file.campaignKinds
        : [file.campaignKind].filter(Boolean),
      priority: file.priority || "normal",
    });
  };

  const handleSaveCampaignEdit = async (event) => {
    event.preventDefault();
    if (!campaignEdit?.campaignName.trim()) {
      toast.error("Campaign name is required.");
      return;
    }
    if (!campaignEdit.campaignKinds.length) {
      toast.error("Choose at least one work type.");
      return;
    }
    setBusy(true);
    try {
      await renameQualityCampaign(campaignEdit.fileId, {
        campaignName: campaignEdit.campaignName.trim(),
        campaignType: campaignEdit.campaignType,
        campaignKinds: campaignEdit.campaignKinds,
        priority: campaignEdit.priority,
      });
      setCampaignEdit(null);
      toast.success("Campaign details updated.");
      await refresh();
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to update campaign details.");
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadCampaignHandoff = async (handoff) => {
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

  const handleDownloadCampaignWorkbook = async (file) => {
    try {
      const { blob, filename } = await downloadQualityCampaignWorkbook(file._id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename || file.originalName || "campaign.xlsx";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to download campaign workbook.");
    }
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
    const file = event.target.files?.[0] || null;
    if (!file) return;
    if (!/\.(xls|xlsx)$/i.test(file.name)) {
      toast.error("Choose an Excel workbook (.xls or .xlsx).");
      event.target.value = "";
      return;
    }
    if (
      !newsletterForm.campaignFileId ||
      !newsletterForm.recipientId ||
      !newsletterForm.title.trim()
    ) {
      toast.error("Select the campaign, recipient, and campaign title first.");
      event.target.value = "";
      return;
    }
    run(
      async () => {
        const handoff = await uploadQualityNewsletterHandoff({
          ...newsletterForm,
          file,
          month: period.month,
          year: period.year,
        });
        setNewsletterHandoffs((current) => [
          handoff,
          ...current.filter((item) => String(item._id) !== String(handoff._id)),
        ]);
        setNewsletterForm({
          title: "",
          campaignFileId: "",
          recipientId: "",
          file: null,
        });
        event.target.value = "";
      },
      "NP Promotion workbook uploaded and assigned.",
    );
  };

  const handleGenerateNewsletterDownload = async () => {
    if (!newsletterForm.campaignFileId) {
      toast.error("Select a campaign first.");
      return;
    }
    try {
      const blob = await generateQualityNewsletterHandoff({
        fileId: newsletterForm.campaignFileId,
        month: period.month,
        year: period.year,
      });
      const campaign = files.find(
        (file) => String(file._id) === newsletterForm.campaignFileId,
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${String(campaign?.campaignName || "Campaign").replace(/[<>:"/\\|?*]/g, "_")} - NP Promotion.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success("NP Promotion Excel workbook generated and downloaded.");
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          "Unable to generate the NP Promotion workbook.",
      );
    }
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
      : canReassignUnstartedFile
        ? "Unstarted assignment revoked and reassigned; assignment history has been retained."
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

  const handleRevokeCampaignAssignment = async (assignment) => {
    if (!selectedFile || assignment?.status !== "assigned" || assignment.auditStartedAt) return;
    await confirm({
      title: "Revoke unstarted campaign assignment?",
      message: `Revoke ${formatNumber(assignment.assignedLeadCount ?? selectedFile.leadCount)} leads from ${personName(assignment.employeeId)} on ${selectedFile.campaignName}? Other analysts' assigned leads will remain unchanged.`,
      confirmLabel: "Revoke assignment",
      onConfirm: () =>
        run(async () => {
          await revokeQualityCampaignAssignment(assignment._id);
          setSelectedLeadIndices([]);
          setPreviewData(null);
          setPreviewLoading(true);
          setPreviewRequestKey((current) => current + 1);
        }, "Unstarted assignment revoked. You can now assign this file to another Quality Analyst."),
    });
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

  const handleDownloadAudit = async (
    assignment,
    fileType,
    uploadId,
    originalName,
  ) => {
    try {
      const blob = await downloadQualityAuditFile(
        assignment._id,
        fileType,
        uploadId,
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      const upload = fileType
        ? [...(assignment.auditFileUploads || [])].reverse().find(
            (item) => item.fileType === fileType,
          )
        : assignment.auditFileUploads?.at(-1);
      link.download = originalName || (assignment.reviewGroupCount
        ? `${assignment.fileId?.campaignName || "Campaign"} - combined ${fileType || "audit"}.xlsx`
        : upload?.originalName || "quality-audit.xlsx");
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      if (!uploadId && fileType === "rpf") {
        await refresh();
      }
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to download the completed audit workbook.");
    }
  };

  const handleUploadSeniorRpf = (event) => {
    event.preventDefault();
    if (!selectedAssignment || !seniorRpfFile) {
      toast.error("Choose the updated combined RPF workbook.");
      return;
    }
    run(async () => {
      await uploadQualitySeniorReviewRpf(selectedAssignment._id, seniorRpfFile);
      setSeniorRpfFile(null);
    }, "Updated combined RPF uploaded.");
  };

  const handleUploadManagerRpf = (event) => {
    event.preventDefault();
    if (!selectedAssignment || !managerRpfFile) {
      toast.error("Choose the updated combined RPF workbook.");
      return;
    }
    run(async () => {
      await uploadQualityManagerReviewRpf(selectedAssignment._id, managerRpfFile);
      setManagerRpfFile(null);
    }, "Updated combined RPF uploaded.");
  };

  const handleViewAuditRows = async (fileType) => {
    if (!selectedAssignment) {
      toast.error("Select an assignment first.");
      return;
    }
    setAuditRowsLoading(true);
    try {
      const data = await getQualityAuditFileRows(selectedAssignment._id, { fileType });
      setAuditRowData(data);
    } catch (error) {
      toast.error(error.response?.data?.message || "Unable to view the audit workbook rows.");
    } finally {
      setAuditRowsLoading(false);
    }
  };

  const handleSubmitAssignment = (event) => {
    event.preventDefault();
    if (!selectedAssignment) {
      toast.error("Select an assignment first.");
      return;
    }
    const wasSeniorRework = selectedAssignment.status === "rework";
    const wasManagerRework = selectedAssignment.status === "manager_rework";
    const wasRework = wasSeniorRework || wasManagerRework;
    if (!workForm.qaCommentFile || (!wasRework && !workForm.rpfFile)) {
      toast.error(
        wasRework
          ? "Choose the QA Audit/Comment workbook."
          : "Choose both the QA comment workbook and RPF workbook.",
      );
      return;
    }
    run(
      async () => {
        await submitQualityAssignment(
          selectedAssignment._id,
          wasRework ? { qaCommentFile: workForm.qaCommentFile } : workForm,
        );
        setWorkForm({ qaCommentFile: null, rpfFile: null });
      },
      wasRework
        ? wasManagerRework
          ? "Updated QA comments uploaded. The campaign returns directly to Manager review."
          : "QA rework file uploaded. Latest RPF retained; Senior QA can continue reviewing."
        : "Both workbooks uploaded. Combined Senior QA review opens after all assigned analysts submit.",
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

  const handlePauseTask = (event) => {
    event.preventDefault();
    if (!selectedTask) {
      toast.error("Select a task first.");
      return;
    }
    if (!taskPauseReason.trim()) {
      toast.error("Add a remark before pausing this task.");
      return;
    }
    run(async () => {
      await pauseQualityTask(selectedTask._id, taskPauseReason.trim());
      setTaskPauseReason("");
    }, "Task paused. The deadline will extend by the paused shift time.");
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

  const handlePauseSeniorReview = (event) => {
    event.preventDefault();
    if (!selectedAssignment) {
      toast.error("Select an assignment first.");
      return;
    }
    if (!seniorReviewPauseReason.trim()) {
      toast.error("Add a remark before pausing Senior QA review.");
      return;
    }
    run(async () => {
      await pauseQualitySeniorReview(
        selectedAssignment._id,
        seniorReviewPauseReason.trim(),
      );
      setSeniorReviewPauseReason("");
    }, "Senior QA review paused.");
  };

  const handleStartSeniorReview = () => {
    if (!selectedAssignment) {
      toast.error("Select an assignment first.");
      return;
    }
    run(
      () => startQualitySeniorReview(selectedAssignment._id),
      "Senior QA review started. The due time is calculated from this start time.",
    );
  };

  const handleResumeSeniorReview = () => {
    if (!selectedAssignment) {
      toast.error("Select an assignment first.");
      return;
    }
    run(
      () => resumeQualitySeniorReview(selectedAssignment._id),
      "Senior QA review resumed.",
    );
  };

  const handleResumeTask = () => {
    if (!selectedTask) {
      toast.error("Select a task first.");
      return;
    }
    run(
      () => resumeQualityTask(selectedTask._id),
      "Task resumed and the deadline was adjusted for the pause.",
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
    if (
      issueForm.campaigns.some(
        (campaign) =>
          !String(campaign.description || "").trim() ||
          (issueForm.type === "accuracy" &&
            (!campaign.leadCount || !campaign.errorCount)),
      )
    ) {
      toast.error("Complete the description and audit counts for every selected campaign.");
      return;
    }
    run(async () => {
      await createQualityIssue({
        ...issueForm,
        campaigns: issueForm.campaigns.map((campaign) => ({
          ...campaign,
          leadCount: campaign.leadCount || "0",
          errorCount: campaign.errorCount || "0",
        })),
        fileId: issueForm.fileId || undefined,
      });
      setIssueForm((current) => ({
        ...current,
        fileId: "",
        assignmentId: "",
        campaigns: [],
        escalationType: "none",
        errorCount: "0",
        description: "",
      }));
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
    if (!feedbackEntryForm.resourceId || !feedbackEntryForm.campaigns.length) {
      toast.error("Choose an Operation user and at least one campaign.");
      return;
    }
    if (
      feedbackEntryForm.campaigns.some(
        (campaign) =>
          !campaign.feedbackDate ||
          !String(campaign.feedback || "").trim(),
      )
    ) {
      toast.error("Enter a feedback date and description for each selected campaign.");
      return;
    }
    run(
      async () => {
        await submitQualityFeedbackEntry({
          ...feedbackEntryForm,
          month: period.month,
          year: period.year,
          communicatedVerbally: true,
          documentedByEmail: true,
        });
        setFeedbackEntryForm((current) => ({
          ...current,
          campaigns: [],
        }));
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
          feedbackMappings: (settings.feedbackMappings || []).map((mapping) => ({
            qaEmployeeId: String(mapping.qaEmployeeId?._id || mapping.qaEmployeeId || ""),
            resourceEmployeeId: String(
              mapping.resourceEmployeeId?._id || mapping.resourceEmployeeId || "",
            ),
          })),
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

  const handleSaveManagerPoints = async (score) => {
    const employeeId = String(score.employeeId?._id || score.employeeId);
    const managerPoints = Number(
      qualityManagerPointsDraft[employeeId] ?? score.managerPoints ?? 0,
    );
    const learningPercentage = Number(
      qualityManagerPointsDraft[`${employeeId}-learning`] ??
      score.learningPercentage ??
      100,
    );
    const teamSatisfactionPercentage = Number(
      qualityManagerPointsDraft[`${employeeId}-team-satisfaction`] ??
      score.teamSatisfactionPercentage ??
      0,
    );
    const engagementActivitiesPercentage = Number(
      qualityManagerPointsDraft[`${employeeId}-engagement-activities`] ??
      score.engagementActivitiesPercentage ??
      0,
    );
    const reportingQualityChecklist =
      qualityManagerPointsDraft[`${employeeId}-reporting-checklist`] ??
      score.reportingQualityChecklist ??
      {};
    const managerPointsLimit =
      settings?.designations?.find(
        (config) => config.designation === score.designation,
      )?.kpiManagerPoints ?? 5;
    if (
      !Number.isFinite(managerPoints) ||
      managerPoints < 0 ||
      managerPoints > managerPointsLimit
    ) {
      toast.error(`Manager points must be between 0 and ${managerPointsLimit}.`);
      return;
    }
    if (
      [teamSatisfactionPercentage, engagementActivitiesPercentage].some(
        (value) => !Number.isFinite(value) || value < 0 || value > 100,
      )
    ) {
      toast.error("Team satisfaction and engagement activities must be between 0 and 100%.");
      return;
    }
    run(
      async () => {
        await saveQualityManagerPoints(employeeId, {
          month: period.month,
          year: period.year,
          managerPoints,
          learningPercentage,
          teamSatisfactionPercentage,
          engagementActivitiesPercentage,
          reportingQualityChecklist: {
            clarityOfComments: reportingQualityChecklist.clarityOfComments === true,
            properRca: reportingQualityChecklist.properRca === true,
            completenessOfFields:
              reportingQualityChecklist.completenessOfFields === true,
            correctErrorCategorization:
              reportingQualityChecklist.correctErrorCategorization === true,
          },
        });
        await loadScores();
      },
      "Appraisal inputs saved.",
    );
  };

  const fileColumns = useMemo(() => [
    { key: "campaignName", name: "Campaign", width: 190 },
    { key: "campaignKind", name: "Type", width: 90 },
    { key: "campaignType", name: "Campaign category", width: 140 },
    { key: "leadCount", name: "Leads", width: 90, renderCell: ({ row }) => formatNumber(row.leadCount) },
    { key: "priority", name: "Priority", width: 100 },
    {
      key: "owner",
      name: "Quality analysts",
      width: 220,
      getValue: (row) => personName(row.primaryAssignmentId?.employeeId),
      renderCell: ({ row }) => {
        const currentAssignments = (row.assignmentSummaries || []).filter(
          (assignment) => !["reassigned", "cancelled", "approved"].includes(assignment.status),
        );
        const visibleAssignments = currentAssignments.length
          ? currentAssignments
          : row.assignmentSummaries || [];
        return visibleAssignments.length ? (
          <div className="space-y-1">
            {visibleAssignments.map((assignment) => (
              <p key={assignment._id}>
                {personName(assignment.employeeId)}
                <span className="text-xs text-slate-500">
                  {" "}· {formatNumber(assignment.assignedLeadCount ?? row.leadCount)} leads
                </span>
              </p>
            ))}
          </div>
        ) : personName(row.primaryAssignmentId?.employeeId);
      },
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
    {
      key: "history",
      name: "File history",
      width: 125,
      renderCell: ({ row }) => {
        const primaryAssignmentId =
          referenceId(row.primaryAssignmentId) || row.assignmentSummaries?.[0]?._id;
        return primaryAssignmentId ? (
          <button
            type="button"
            onClick={() => {
              setSelectedHistoryId(primaryAssignmentId);
              navigate("/quality-management/assignments");
            }}
            className="rounded-md bg-slate-100 px-2 py-1 font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            View history
          </button>
        ) : (
          <span className="text-slate-400">—</span>
        );
      },
    },
    {
      key: "editCampaign",
      name: "Campaign details",
      width: 150,
      renderCell: ({ row }) =>
        manager || seniorReviewer ? (
          <button
          type="button"
          onClick={() => handleRenameCampaign(row)}
          className="rounded-md bg-slate-100 px-2 py-1 font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          Edit details
        </button>
        ) : (
          <span className="text-slate-400">—</span>
        ),
    },
    ...(manager || seniorReviewer ? [{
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
  ], [manager, seniorReviewer]);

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
          ? {
              ...rule,
              [key]:
                key === "campaignType" || key === "campaignKind"
                  ? value
                  : value === ""
                    ? ""
                    : Number(value),
            }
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

  const numberOfFiles = Number(overview.files) || 0;
  const lastDayOfPeriod = new Date(period.year, period.month, 0).getDate();
  const displayName = user?.name || user?.username || user?.email || "Quality team";
  const monthAssignments = assignments.filter((assignment) =>
    isInReportingMonth(assignment.assignedAt, period.month, period.year),
  );
  const monthTasks = tasks.filter((task) =>
    isInReportingMonth(task.assignedAt, period.month, period.year),
  );
  const monthIssues = issues.filter((issue) =>
    isInReportingMonth(issue.createdAt, period.month, period.year),
  );
  const monthFiles = files.filter((file) =>
    isInReportingMonth(file.createdAt, period.month, period.year),
  );

    const workspace = {
    BadgeCheck,
    Button,
    Download,
    EmptyState,
    Field,
    Input,
    Panel,
    QualityDataGrid,
    RefreshCw,
    ReactSelect,
    Select,
    Settings,
    StatusBadge,
    TaskStatusProgress,
    Upload,
    Users,
    activeAssignments,
    addFeedbackTier,
    addTATRule,
    allocatedLeadCount,
    approvedExtensionHours,
    assignmentForm,
    assignments: monthAssignments,
    auditRowData,
    busy,
    campaignHandoffs,
    campaignHasLeadAllocations,
    canAssignCampaign,
    canReassignUnstartedFile,
    hasActiveWholeFileAssignment,
    canCreateTasks,
    canReviewTasks,
    clockNow,
    currentUserId,
    dateTime,
    emailMarketingRecipients,
    extensionForm,
    feedbackEntries,
    feedbackEntryForm,
    feedbackOptions,
    feedbackReviewNotes,
    feedbackTracker,
    isQualityAnalyst,
    feedbackTrackerForm,
    feedbackTrackers,
    fileColumns,
    files: monthFiles,
    formatActiveElapsed,
    formatAssignedToCompleted,
    formatAuditUploadResult,
    formatDurationBetween,
    formatElapsedMinutes,
    formatNumber,
    formatShiftTime,
    formatTaskDuration,
    handleAssign,
    handleAssignSelectedLeads,
    handleRevokeCampaignAssignment,
    hasStartedWholeFileAssignment,
    handleCreateIssue,
    handleCreateTask,
    handleDownload,
    handleDownloadAudit,
    handleUploadManagerRpf,
    handleDownloadCampaignHandoff,
    handleDownloadCampaignWorkbook,
    handleRenameCampaign,
    handleDownloadNewsletter,
    handleGenerateNewsletterDownload,
    handleFinalize,
    handleSaveManagerPoints,
    handleNewsletterUpload,
    handlePauseAssignment,
    handlePauseSeniorReview,
    handleStartSeniorReview,
    handlePauseTask,
    handleRequestExtension,
    handleResumeAssignment,
    handleResumeSeniorReview,
    handleResumeTask,
    handleReviewFeedbackEntry,
    handleSaveFeedbackTracker,
    handleSubmitAssignment,
    handleUploadSeniorRpf,
    handleSubmitFeedbackEntry,
    handleUpload,
    handleViewAuditRows,
    historyAssignment,
    isCampaignFullyAssigned,
    isInReportingMonth,
    issueForm,
    issues: monthIssues,
    lastDayOfPeriod,
    leadSelectionCount,
    loadFeedback,
    loadScores,
    loading,
    manager,
    monthlyAssignmentRows,
    monthlyCreatedFileCount,
    monthlyWorkflowMetrics,
    newsletterForm,
    newsletterHandoffs,
    newsletterRowData,
    optionalPersonName,
    pauseReason,
    pendingExtensions,
    qualityEmployee,
    period,
    personEmail,
    personName,
    previewData,
    previewError,
    previewFile,
    previewLeadOwners,
    previewLoading,
    previewOffset,
    qualityHistoryLabel,
    referenceId,
    remainingLeadCount,
    removeFeedbackTier,
    removeTATRule,
    reviewNote,
    reviewPersonForAssignment,
    reviewQualityAssignment,
    reviewQualityExtension,
    reviewQualityIssue,
    reviewQualitySeniorAssignment,
    reviewQualityTask,
    run,
    saveSettings,
    scores,
    selectedAssignment,
    selectedAssignmentId,
    managerRpfFile,
    setManagerRpfFile,
    seniorRpfFile,
    setSeniorRpfFile,
    selectedCampaignHandoffId,
    selectedFile,
    selectedFileId,
    selectedLeadIndices,
    selectedTask,
    selectedTaskId,
    seniorReviewPauseReason,
    seniorReviewer,
    setApprovedExtensionHours,
    setAssignmentForm,
    setExtensionForm,
    setFeedbackEntryForm,
    setFeedbackReviewNotes,
    setFeedbackTrackerForm,
    setIssueForm,
    setLeadSelectionCount,
    setNewsletterForm,
    setPauseReason,
    setPeriod,
    qualityManagerPointsDraft,
    setQualityManagerPointsDraft,
    setPreviewData,
    setPreviewFile,
    setPreviewOffset,
    setReviewNote,
    setSelectedAssignmentId,
    setSelectedCampaignHandoffId,
    setSelectedFileId,
    setSelectedHistoryId,
    setSelectedLeadIndices,
    setSelectedNewsletterRowId,
    setSelectedTaskId,
    setSeniorReviewPauseReason,
    setSettings,
    setTaskForm,
    setTaskPauseReason,
    setTaskWorkForm,
    setUpload,
    setUploadForm,
    setWorkForm,
    settings,
    startQualityAssignment,
    startQualityTask,
    submitQualityTask,
    taskEmployeeName,
    taskForm,
    taskPauseReason,
    taskWorkForm,
    tasks: monthTasks,
    toast,
    updateAccuracyTier,
    updateDesignation,
    updateFeedbackScoring,
    updateFeedbackTier,
    updateTATRule,
    upload,
    uploadForm,
    user,
    users,
    workForm,
  };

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

      <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Reporting period</p>
          <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
            {new Date(period.year, period.month - 1, 1).toLocaleString("en", { month: "long" })} {period.year}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
            Month
            <select
              value={period.month}
              onChange={(event) => setPeriod((current) => ({ ...current, month: Number(event.target.value) }))}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              {Array.from({ length: 12 }, (_, index) => (
                <option key={index + 1} value={index + 1}>
                  {new Date(2025, index, 1).toLocaleString("en", { month: "long" })}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
            Year
            <input
              type="number"
              min="2000"
              max="2100"
              value={period.year}
              onChange={(event) => setPeriod((current) => ({ ...current, year: Number(event.target.value) }))}
              className="min-h-10 w-28 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </label>
        </div>
      </div>

      {tab === "files" && <QualityManagementFilesTab workspace={workspace} />}

      {tab === "assignments" && <QualityManagementAssignmentsTab workspace={workspace} />}

      {tab === "newsletter" && <QualityManagementNewsletterTab workspace={workspace} />}

      {tab === "tasks" && <QualityManagementTasksTab workspace={workspace} />}

      {tab === "issues" && <QualityManagementIssuesTab workspace={workspace} />}

      {tab === "feedback" && <QualityManagementFeedbackTab workspace={workspace} />}

      {tab === "reports" && <QualityManagementReportsTab workspace={workspace} />}

      {tab === "settings" && manager && settings && <QualityManagementSettingsTab workspace={workspace} />}
      {tab === "settings" && manager && !settings && <EmptyState>Loading Quality settings…</EmptyState>}
      {campaignEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleSaveCampaignEdit}
            className="w-full max-w-2xl space-y-4 rounded-2xl bg-white p-6 shadow-2xl dark:bg-slate-900"
          >
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">Edit campaign details</h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Changes apply to every workbook in this campaign.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">
                Campaign name
                <input
                  required
                  value={campaignEdit.campaignName}
                  onChange={(event) =>
                    setCampaignEdit((current) => ({
                      ...current,
                      campaignName: event.target.value,
                    }))
                  }
                  className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
              <label className="grid gap-1.5 text-sm font-medium">
                Campaign type
                <select
                  value={campaignEdit.campaignType}
                  onChange={(event) =>
                    setCampaignEdit((current) => {
                      const campaignType = event.target.value;
                      const allowedKinds = getQualityCampaignWorkTypes(campaignType)
                        .map((option) => option.value);
                      const campaignKinds = current.campaignKinds.filter((kind) =>
                        allowedKinds.includes(kind),
                      );
                      return {
                        ...current,
                        campaignType,
                        campaignKinds: campaignKinds.length
                          ? campaignKinds
                          : allowedKinds.slice(0, 1),
                      };
                    })
                  }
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
                  options={getQualityCampaignWorkTypes(campaignEdit.campaignType)}
                  value={getQualityCampaignWorkTypes(campaignEdit.campaignType).filter((option) =>
                    campaignEdit.campaignKinds.includes(option.value),
                  )}
                  onChange={(selected) =>
                    setCampaignEdit((current) => ({
                      ...current,
                      campaignKinds: (selected || []).map((option) => option.value),
                    }))
                  }
                  classNamePrefix="campaign-work-type"
                />
              </label>
              <label className="grid gap-1.5 text-sm font-medium">
                Priority
                <select
                  value={campaignEdit.priority}
                  onChange={(event) =>
                    setCampaignEdit((current) => ({
                      ...current,
                      priority: event.target.value,
                    }))
                  }
                  className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </label>
            </div>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setCampaignEdit(null)}
                disabled={busy}
                className="min-h-10 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-10 rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                {busy ? "Saving…" : "Save changes"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
