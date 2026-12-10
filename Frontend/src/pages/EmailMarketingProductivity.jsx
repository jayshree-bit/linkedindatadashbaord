import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useSelector } from "react-redux";
import { can } from "../features/authSlice";
import DataGridPage from "../components/DataGridPage";
import {
  downloadEmailMarketingEvidence,
  downloadEmailPromotionTemplate,
  getEmailMarketingEvidence,
  getEmailPromotionImports,
  getEmailPromotionRecords,
  getProductivityEmployees,
  getProductivityTargets,
  uploadEmailMarketingEvidence,
  uploadEmailPromotionWorkbook,
} from "../services/productivityService";
import { isEmailMarketingDesignation } from "../utils/emailMarketing";

const categories = [
  {
    name: "HTML Testing on V-Mail",
    kind: "image",
  },
  {
    name: "File Corrections & Updates",
    kind: "image",
  },
  {
    name: "Content Creation & Optimization",
    kind: "document",
  },
  {
    name: "Client Content & Updates",
    kind: "document",
  },
];

const getCurrentPeriod = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const values = Object.fromEntries(
    parts.map(({ type, value }) => [type, Number(value)]),
  );
  const shiftDate = new Date(
    Date.UTC(
      values.year,
      values.month - 1,
      values.day - (values.hour * 60 + values.minute < 18 * 60 + 30 ? 1 : 0),
    ),
  );
  return {
    month: shiftDate.getUTCMonth() + 1,
    year: shiftDate.getUTCFullYear(),
  };
};

const formatNumber = (value) =>
  Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
const cardClass =
  "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900";
const inputClass =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";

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

export default function EmailMarketingProductivity() {
  const { user } = useSelector((state) => state.auth);
  const canManageTeam = can(user, "productivity", "team");
  const isEmailMarketingUser = isEmailMarketingDesignation(user?.designation);
  const [period, setPeriod] = useState(getCurrentPeriod);
  const [employees, setEmployees] = useState([]);
  const [employeeId, setEmployeeId] = useState("");
  const [target, setTarget] = useState(null);
  const [promotionData, setPromotionData] = useState({
    monthlyCount: 0,
    imports: [],
  });
  const [selectedImportId, setSelectedImportId] = useState("");
  const [promotionRecords, setPromotionRecords] = useState({
    import: null,
    records: [],
    page: 1,
    limit: 25,
    total: 0,
    totalPages: 0,
  });
  const [recordsPage, setRecordsPage] = useState(1);
  const [recordsLimit, setRecordsLimit] = useState(25);
  const [recordsSearch, setRecordsSearch] = useState("");
  const [recordsSortBy, setRecordsSortBy] = useState("");
  const [recordsSortOrder, setRecordsSortOrder] = useState("asc");
  const [recordsFilters, setRecordsFilters] = useState({});
  const [recordsLoading, setRecordsLoading] = useState(false);
  const [evidence, setEvidence] = useState([]);
  const [promotionFile, setPromotionFile] = useState(null);
  const [promotionImportOpen, setPromotionImportOpen] = useState(false);
  const [evidenceFile, setEvidenceFile] = useState(null);
  const [category, setCategory] = useState(categories[0].name);
  const [taskDate, setTaskDate] = useState(new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const selectedEmployee = employees.find(
    (employee) => String(employee._id) === String(employeeId),
  );
  const selectedPromotionImport = promotionData.imports.find(
    (item) => String(item._id) === selectedImportId,
  );
  const isSelectedEmployeeEmailMarketing = isEmailMarketingDesignation(
    selectedEmployee?.designation || user?.designation,
  );
  const selectedCategory = categories.find((item) => item.name === category);
  const canUploadPromotion =
    isEmailMarketingUser ||
    (canManageTeam && isSelectedEmployeeEmailMarketing);
  const monthStartDate = `${period.year}-${String(period.month).padStart(2, "0")}-01`;
  const monthEndDate = new Date(
    Date.UTC(period.year, period.month, 0),
  )
    .toISOString()
    .slice(0, 10);
  const periodLabel = useMemo(
    () =>
      new Date(Date.UTC(period.year, period.month - 1, 1)).toLocaleString(
        "en",
        { month: "long", year: "numeric", timeZone: "UTC" },
      ),
    [period.month, period.year],
  );
  const promotionPercentage =
    Number(target?.emailPromotionTarget) > 0
      ? (Number(promotionData.monthlyCount) /
          Number(target.emailPromotionTarget)) *
        100
      : null;
  const handlePromotionGridQueryChange = useCallback(
    ({ page, limit, search, sortBy, sortOrder, filters }) => {
      setRecordsPage(page);
      setRecordsLimit(limit);
      setRecordsSearch(search);
      setRecordsSortBy(sortBy);
      setRecordsSortOrder(sortOrder);
      setRecordsFilters(filters);
    },
    [],
  );
  const getPromotionDistinctValues = useCallback(
    (distinctKey, valueSearch, options = {}) =>
      getEmailPromotionRecords({
        month: period.month,
        year: period.year,
        importId: selectedImportId,
        distinctKey,
        valueSearch,
        search: options.search || "",
        filters: JSON.stringify(options.filters || {}),
        ...(employeeId ? { employeeId } : {}),
      }),
    [employeeId, period.month, period.year, selectedImportId],
  );
  const promotionGridFields = useMemo(
    () =>
      (
        selectedPromotionImport?.columns ||
        []
      ).map((column, index) => ({
        key: `column-${index}`,
        name: column || `Column ${index + 1}`,
      })),
    [selectedPromotionImport?.columns],
  );
  const promotionGridRows = useMemo(
    () =>
      promotionRecords.records.map((record) => ({
        ...record,
        ...Object.fromEntries(
          record.values.map((value, index) => [`column-${index}`, value]),
        ),
      })),
    [promotionRecords.records],
  );
  const promotionGridExternalData = useMemo(
    () => ({
      rows: promotionGridRows,
      pagination: {
        page: promotionRecords.page,
        limit: promotionRecords.limit,
        total: promotionRecords.total,
        totalPages: promotionRecords.totalPages,
        hasNextPage: promotionRecords.page < promotionRecords.totalPages,
        hasPrevPage: promotionRecords.page > 1,
      },
      loading: recordsLoading,
      key: selectedImportId,
      onQueryChange: handlePromotionGridQueryChange,
      getDistinct: getPromotionDistinctValues,
    }),
    [
      getPromotionDistinctValues,
      handlePromotionGridQueryChange,
      promotionGridRows,
      promotionRecords.limit,
      promotionRecords.page,
      promotionRecords.total,
      promotionRecords.totalPages,
      recordsLoading,
      selectedImportId,
    ],
  );

  useEffect(() => {
    if (!canManageTeam) {
      setEmployees([]);
      setEmployeeId(String(user?._id || user?.id || ""));
      return undefined;
    }
    let active = true;
    getProductivityEmployees()
      .then((result) => {
        if (!active) return;
        const emailEmployees = result.filter((employee) =>
          isEmailMarketingDesignation(employee.designation),
        );
        setEmployees(emailEmployees);
        setEmployeeId((current) =>
          emailEmployees.some((employee) => String(employee._id) === current)
            ? current
            : String(emailEmployees[0]?._id || ""),
        );
      })
      .catch((requestError) => {
        if (active) {
          setError(requestError.response?.data?.message || requestError.message);
        }
      });
    return () => {
      active = false;
    };
  }, [canManageTeam, user?._id, user?.id]);

  const loadPeriodData = useCallback(async () => {
    if (!isEmailMarketingUser && !canManageTeam) {
      setLoading(false);
      setError("Email Marketing access is required.");
      return;
    }
    if (canManageTeam && !employeeId) {
      setPromotionData({ monthlyCount: 0, imports: [] });
      setSelectedImportId("");
      setPromotionRecords({
        import: null,
        records: [],
        page: 1,
        limit: 25,
        total: 0,
        totalPages: 0,
      });
      setEvidence([]);
      setTarget(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const params = {
        month: period.month,
        year: period.year,
        ...(employeeId ? { employeeId } : {}),
      };
      const [promotionResult, evidenceResult, targets] = await Promise.all([
        getEmailPromotionImports(params),
        getEmailMarketingEvidence(params),
        getProductivityTargets(params),
      ]);
      setRecordsPage(1);
      setPromotionData(promotionResult);
      setSelectedImportId((current) =>
        promotionResult.imports.some((item) => String(item._id) === current)
          ? current
          : String(promotionResult.imports[0]?._id || ""),
      );
      setEvidence(evidenceResult);
      setTarget(
        targets.find(
          (item) => String(item.employeeId) === String(employeeId),
        ) || targets[0] || null,
      );
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message);
    } finally {
      setLoading(false);
    }
  }, [
    canManageTeam,
    employeeId,
    isEmailMarketingUser,
    period.month,
    period.year,
  ]);

  useEffect(() => {
    void loadPeriodData();
  }, [loadPeriodData]);

  useEffect(() => {
    if (!selectedImportId) {
      setPromotionRecords({
        import: null,
        records: [],
        page: 1,
        limit: recordsLimit,
        total: 0,
        totalPages: 0,
      });
      setRecordsLoading(false);
      return undefined;
    }
    if (
      !promotionData.imports.some(
        (item) => String(item._id) === selectedImportId,
      )
    ) {
      setPromotionRecords({
        import: null,
        records: [],
        page: 1,
        limit: recordsLimit,
        total: 0,
        totalPages: 0,
      });
      setRecordsLoading(false);
      return undefined;
    }
    let active = true;
    setRecordsLoading(true);
    setPromotionRecords({
      import: null,
      records: [],
      page: recordsPage,
      limit: recordsLimit,
      total: 0,
      totalPages: 0,
    });
    const timer = window.setTimeout(() => {
      getEmailPromotionRecords({
        month: period.month,
        year: period.year,
        importId: selectedImportId,
        page: recordsPage,
        limit: recordsLimit,
        search: recordsSearch,
        sortBy: recordsSortBy,
        sortOrder: recordsSortOrder,
        filters: JSON.stringify(recordsFilters),
        ...(employeeId ? { employeeId } : {}),
      })
        .then((result) => {
          if (active) setPromotionRecords(result);
        })
        .catch((requestError) => {
          if (active) {
            setError(
              requestError.response?.data?.message || requestError.message,
            );
          }
        })
        .finally(() => {
          if (active) setRecordsLoading(false);
        });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    employeeId,
    period.month,
    period.year,
    promotionData.imports,
    recordsFilters,
    recordsLimit,
    recordsPage,
    recordsSearch,
    recordsSortBy,
    recordsSortOrder,
    selectedImportId,
  ]);

  const uploadPromotion = async (event) => {
    event.preventDefault();
    if (!promotionFile || uploading) return;
    const form = event.currentTarget;
    setUploading(true);
    setError("");
    setNotice("");
    try {
      const importedWorkbook = await uploadEmailPromotionWorkbook(promotionFile, {
        ...period,
        employeeId: canManageTeam ? employeeId : String(user?._id || user?.id),
      });
      setPromotionFile(null);
      setPromotionImportOpen(false);
      setSelectedImportId(String(importedWorkbook._id));
      form.reset();
      setRecordsPage(1);
      setNotice("Promotion workbook imported and its Excel rows are available below.");
      await loadPeriodData();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message);
    } finally {
      setUploading(false);
    }
  };

  const uploadEvidence = async (event) => {
    event.preventDefault();
    if (!evidenceFile || uploading) return;
    setUploading(true);
    setError("");
    setNotice("");
    try {
      await uploadEmailMarketingEvidence({
        taskDate,
        category,
        file: evidenceFile,
      });
      setEvidenceFile(null);
      event.currentTarget.reset();
      setNotice("Activity evidence uploaded. Your manager can view it.");
      await loadPeriodData();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message);
    } finally {
      setUploading(false);
    }
  };

  const downloadTemplate = async () => {
    setError("");
    try {
      const blob = await downloadEmailPromotionTemplate();
      downloadBlob(blob, "Email_Marketing_Promotion_Sample.xlsx");
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message);
    }
  };

  const openEvidence = async (item) => {
    setError("");
    try {
      const blob = await downloadEmailMarketingEvidence(item._id);
      downloadBlob(blob, item.file.fileName);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message);
    }
  };

  const changePeriod = (field, value) => {
    setSelectedImportId("");
    setRecordsPage(1);
    setPeriod((current) => ({ ...current, [field]: Number(value) }));
  };

  if (!isEmailMarketingUser && !canManageTeam) {
    return (
      <main className="p-6">
        <p role="alert" className="text-sm text-red-600">
          Email Marketing access is required.
        </p>
      </main>
    );
  }

  return (
    <main className="space-y-6 p-4 sm:p-6">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">
          Productivity
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
          Email Marketing · {periodLabel}
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Promotion workbooks count toward the monthly Data Promotion target.
          Activity evidence is stored separately and does not add to that count.
        </p>
      </header>

      <section className={`${cardClass} flex flex-wrap items-end gap-3`}>
        <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
          Month
          <select
            className={inputClass}
            value={period.month}
            onChange={(event) => changePeriod("month", event.target.value)}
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
            value={period.year}
            onChange={(event) => changePeriod("year", event.target.value)}
          />
        </label>
        {canManageTeam && (
          <label className="grid min-w-64 gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
            Email Marketing employee
            <select
              className={inputClass}
              value={employeeId}
              onChange={(event) => {
                setSelectedImportId("");
                setRecordsPage(1);
                setEmployeeId(event.target.value);
              }}
            >
              <option value="">Select an employee</option>
              {employees.map((employee) => (
                <option key={employee._id} value={employee._id}>
                  {employee.name || employee.username || employee.email}
                  {employee.employeeCode ? ` · ${employee.employeeCode}` : ""}
                </option>
              ))}
            </select>
          </label>
        )}
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
        >
          {error}
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300"
        >
          {notice}
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-3">
        <article className={cardClass}>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Email Promotions
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {formatNumber(promotionData.monthlyCount)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Monthly target: {formatNumber(target?.emailPromotionTarget)}
          </p>
        </article>
        <article className={cardClass}>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Promotion target achieved
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {promotionPercentage == null
              ? "N/A"
              : `${formatNumber(promotionPercentage)}%`}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Data Promotion KPI is capped at 40 points.
          </p>
        </article>
        <article className={cardClass}>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Activity evidence
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {formatNumber(evidence.length)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Images and documents are tracked separately.
          </p>
        </article>
      </section>

      {canUploadPromotion && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => {
              setError("");
              setPromotionImportOpen(true);
            }}
            className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Import Email Promotion
          </button>
        </div>
      )}

      {promotionImportOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/50 p-4"
            onClick={uploading ? undefined : () => setPromotionImportOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Import Email Promotion workbook"
              className="flex max-h-[calc(100vh-2rem)] w-full max-w-xl flex-col rounded-xl bg-white shadow-2xl dark:bg-slate-900"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-700">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Import Email Promotion workbook
                </h2>
                <button
                  type="button"
                  aria-label="Close"
                  disabled={uploading}
                  onClick={() => setPromotionImportOpen(false)}
                  className="rounded-md px-2 text-2xl leading-none text-slate-500 hover:bg-slate-100 disabled:opacity-40 dark:hover:bg-slate-800"
                >
                  ×
                </button>
              </div>
              <form
                onSubmit={uploadPromotion}
                className="grid gap-4 overflow-y-auto px-5 py-4"
              >
                {error && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
                  >
                    {error}
                  </div>
                )}
                <div className="grid gap-2 rounded-lg border border-indigo-100 bg-indigo-50/60 p-4 text-sm text-indigo-950 dark:border-indigo-500/20 dark:bg-indigo-500/10 dark:text-indigo-100">
                  <h3 className="font-semibold">Import requirements</h3>
                  <p>
                    Each non-empty row after the header adds one promotion.
                    Re-importing the same workbook is prevented.
                  </p>
                  <p>
                    Every non-empty row must have a Date matching the current
                    CDQA shift date (Asia/Kolkata).
                  </p>
                  <p>
                    Email Address is required and must be unique in this
                    workbook and all previous Email Promotion imports for this
                    employee.
                  </p>
                  <p>
                    The selected month and year must match the shift date.
                  </p>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-indigo-200 px-3 py-2 dark:border-indigo-500/30">
                  <span className="text-xs text-slate-600 dark:text-slate-300">
                    Need the correct workbook format?
                  </span>
                  <button
                    type="button"
                    onClick={downloadTemplate}
                    className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-300"
                  >
                    Download sample Excel
                  </button>
                </div>
                <label className="grid gap-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200">
                  Promotion workbook (.xlsx or .xls)
                  <input
                    className={inputClass}
                    type="file"
                    accept=".xlsx,.xls"
                    onChange={(event) =>
                      setPromotionFile(event.target.files?.[0] || null)
                    }
                    disabled={uploading}
                    required
                  />
                </label>
                {promotionFile && (
                  <p className="text-xs text-slate-500">
                    {promotionFile.name} ·{" "}
                    {(promotionFile.size / 1024).toLocaleString(undefined, {
                      maximumFractionDigits: 0,
                    })}{" "}
                    KB
                  </p>
                )}
                <div className="flex justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setPromotionImportOpen(false)}
                    disabled={uploading}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50 dark:border-slate-600 dark:text-slate-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!promotionFile || uploading || loading}
                    className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {uploading ? "Importing..." : "Import workbook"}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )}

      {isEmailMarketingUser && (
        <form onSubmit={uploadEvidence} className={`${cardClass} space-y-4`}>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Upload activity evidence
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              HTML Testing and File Corrections accept images. Content Creation and Client Content updates accept documents. These uploads do not count toward the promotion target.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="grid gap-1 text-sm font-semibold text-slate-700 dark:text-slate-200">
              Activity
              <select
                className={inputClass}
                value={category}
                onChange={(event) => {
                  setCategory(event.target.value);
                  setEvidenceFile(null);
                }}
              >
                {categories.map((item) => (
                  <option key={item.name} value={item.name}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-semibold text-slate-700 dark:text-slate-200">
              Activity date
              <input
                className={inputClass}
                type="date"
                min={monthStartDate}
                max={monthEndDate}
                value={taskDate}
                onChange={(event) => setTaskDate(event.target.value)}
                required
              />
            </label>
            <label className="grid gap-1 text-sm font-semibold text-slate-700 dark:text-slate-200 sm:col-span-2">
              {selectedCategory?.kind === "image" ? "Image" : "Document"}
              <input
                className={inputClass}
                type="file"
                accept={
                  selectedCategory?.kind === "image"
                    ? ".jpg,.jpeg,.png,.webp,.gif"
                    : ".pdf,.doc,.docx,.txt,.rtf"
                }
                onChange={(event) =>
                  setEvidenceFile(event.target.files?.[0] || null)
                }
                required
              />
            </label>
          </div>
          <button
            type="submit"
            disabled={!evidenceFile || uploading}
            className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {uploading ? "Uploading..." : "Upload evidence"}
          </button>
        </form>
      )}

      <section className={`${cardClass} overflow-x-auto`}>
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          Promotion imports
        </h2>
        {loading ? (
          <p className="mt-4 text-sm text-slate-500">Loading imports...</p>
        ) : promotionData.imports.length ? (
          <table className="mt-4 min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800">
              <tr>
                {["Employee", "Workbook", "Shift date", "Rows counted", "Uploaded by", "Imported"].map(
                  (heading) => (
                    <th key={heading} className="px-4 py-3">{heading}</th>
                  ),
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {promotionData.imports.map((item) => (
                <tr key={item._id}>
                  <td className="px-4 py-3">{item.employeeName}</td>
                  <td className="px-4 py-3">{item.fileName}</td>
                  <td className="px-4 py-3">{item.shiftDate || "Not recorded"}</td>
                  <td className="px-4 py-3">{formatNumber(item.rowCount)}</td>
                  <td className="px-4 py-3">{item.uploadedByName}</td>
                  <td className="px-4 py-3">
                    {new Date(item.createdAt).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="mt-4 text-sm text-slate-500">
            No Email Promotion workbook has been imported for this month.
          </p>
        )}
      </section>

      <section className="space-y-4">
        <div className={`${cardClass} flex flex-wrap items-end justify-between gap-4`}>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Email Promotion workbook data
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              View uploaded spreadsheet rows with the original workbook columns.
            </p>
            {selectedPromotionImport?.shiftDate && (
              <p className="mt-1 text-xs text-slate-500">
                Shift date: {selectedPromotionImport.shiftDate} ·{" "}
                {formatNumber(selectedPromotionImport.rowCount)} rows
              </p>
            )}
          </div>
          <label className="grid min-w-64 gap-1 text-sm font-semibold text-slate-700 dark:text-slate-200">
            Workbook
            <select
              className={inputClass}
              value={selectedImportId}
              onChange={(event) => {
                setSelectedImportId(event.target.value);
                setRecordsPage(1);
                setRecordsSearch("");
                setRecordsSortBy("");
                setRecordsSortOrder("asc");
                setRecordsFilters({});
              }}
            >
              <option value="">Select a workbook</option>
              {promotionData.imports.map((item) => (
                <option key={item._id} value={item._id}>
                  {item.fileName} · {item.shiftDate || item.createdAt?.slice(0, 10)}
                </option>
              ))}
            </select>
          </label>
        </div>

        {selectedImportId && promotionGridFields.length ? (
          <DataGridPage
            key={selectedImportId}
            resource="email-promotion"
            title="Email Promotion workbook data"
            fields={promotionGridFields}
            headerSubtitle="Search, filter, sort, and page through the original workbook rows."
            externalData={promotionGridExternalData}
            hideInternalTools
          />
        ) : (
          <div className={cardClass}>
            <p className="text-sm text-slate-500">
              {!selectedImportId
                ? "Select a workbook to view its data rows."
                : "This older import has no saved rows. Re-upload the same workbook to populate its grid without double-counting; its Dates must match the original shift date."}
            </p>
          </div>
        )}
      </section>

      <section className={`${cardClass} overflow-x-auto`}>
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          Activity evidence
        </h2>
        {loading ? (
          <p className="mt-4 text-sm text-slate-500">Loading evidence...</p>
        ) : evidence.length ? (
          <table className="mt-4 min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800">
              <tr>
                {["Employee", "Activity", "Date", "File", "Uploaded"].map(
                  (heading) => (
                    <th key={heading} className="px-4 py-3">{heading}</th>
                  ),
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {evidence.map((item) => (
                <tr key={item._id}>
                  <td className="px-4 py-3">{item.employeeName}</td>
                  <td className="px-4 py-3">{item.category}</td>
                  <td className="px-4 py-3">
                    {new Date(item.taskDate).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      className="font-semibold text-indigo-600 hover:underline dark:text-indigo-300"
                      onClick={() => openEvidence(item)}
                    >
                      {item.file.fileName}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    {new Date(item.createdAt).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="mt-4 text-sm text-slate-500">
            No activity evidence has been submitted for this month.
          </p>
        )}
      </section>
    </main>
  );
}
