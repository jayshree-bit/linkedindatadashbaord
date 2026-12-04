import { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import DataGridPage from "../components/DataGridPage";
import { saveBlob } from "../components/LinkedinLogPanel";
import { addRow } from "../features/dataSlice";
import { can } from "../features/authSlice";
import {
  downloadManagedImportTemplateApi,
  importManagedExcelApi,
} from "../services/dataService";
import { useToast } from "../components/Feedbackprovider";

const CDQA_FIELDS = [
  ["employeeCode", "Employee Code"],
  ["employeeName", "Employee Name"],
 
  ["date", "Date"],
  ["campaign", "Campaign"],
  ["firstName", "First Name"],
  ["lastName", "Last Name"],
  ["companyName", "Company Name"],
  ["emailAddress", "Email Address"],
  ["specificTitle", "Specific Title"],
  ["jobLevel", "Job Level"],
  ["jobRole", "Job Role"],
  ["phoneNumber", "Phone Number"],
  ["address1", "Address 1"],
  ["address2", "Address 2"],
  ["city", "City"],
  ["state", "State"],
  ["zipcode", "Zipcode"],
  ["country", "Country"],
  ["mainIndustry", "Main Industry"],
  ["industry", "Industry"],
  ["companyEmployeeCount", "Company Employee Count"],
  ["employeeSize", "Employee Size Range"],
  ["exactRevenue", "Exact Revenue"],
  ["competitors", "Competitors"],
  ["companyDomain", "Company Domain"],
  ["website", "Website"],
  ["companyLinkedinUrl", "Company LinkedIn URL"],
  ["linkedinProfileLink", "LinkedIn Profile Link"],
  ["linkedinProfileLinkSN", "LinkedIn Profile Link SN"],
  ["revenueLink", "Revenue Link"],
  ["sicCode", "SIC Code"],
  ["naicsCode", "NAICS Code"],
  ["prospectTenure", "Prospect Tenure"],
  ["raComment", "RA Comment"],
  ["addressLink", "Address Link"],
  ["callNotes", "Call Notes"],
  ["status", "Status"],
  ["primaryReason", "Primary Reason"],
  ["qaComment", "QA Comment"],
  ["ebbStatus", "EBB Status"],
  ["auditorName", "Auditor Name"],
  ["auditDate", "Audit Date"],
  ["originalAuditedEmail", "Original Audited Email"],
  ["dispositions", "Dispositions"],
  ["note1", "Note 1"],
  ["note2", "Note 2"],
  ["note3", "Note 3"],
  ["call_verified", "Call Verified"],
   ["uploadedByName", "Uploaded By Name"],
].map(([key, name]) => ({ key, name }));

const dateFields = new Set(["date", "auditDate"]);
const MANAGER_ONLY_FIELDS = new Set(["employeeName", "uploadedByName"]);
const formatUpdatedField = (field) =>
  field
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
    .replace(/\bLinkedin\b/g, "LinkedIn")
    .replace(/\bUrl\b/g, "URL");
const MAX_FILE_SIZE = 100 * 1024 * 1024;
const emptyRecord = () =>
  Object.fromEntries(CDQA_FIELDS.map(({ key }) => [key, ""]));
const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100";

function CdqaCreateModal({
  resource,
  title,
  allowBlankCallVerified,
  uploadedByName,
  onClose,
  onCreated,
}) {
  const dispatch = useDispatch();
  const [values, setValues] = useState(emptyRecord);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    const verified = String(values.call_verified || "").trim();
    if (
      !allowBlankCallVerified &&
      (!verified || verified.toLowerCase() === "na" || verified === "-")
    ) {
      setError("Call Verified is required and cannot be blank, NA, or -.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      await dispatch(
        addRow({
          resource,
          row: {
            ...values,
            call_verified: verified,
          },
        }),
      ).unwrap();
      onCreated();
    } catch (requestError) {
      setError(
        typeof requestError === "string"
          ? requestError
          : requestError?.message || `Could not save this ${title} record.`,
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/50 p-4"
      onClick={saving ? undefined : onClose}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label={`Create ${title} record`}
        onSubmit={submit}
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[calc(100vh-2rem)] w-full max-w-5xl flex-col rounded-xl bg-white shadow-2xl"
      >
        <header className="flex items-center justify-between border-b px-5 py-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Create {title} record
          </h2>
          <button
            type="button"
            className="rounded px-2 text-2xl leading-none text-slate-500 hover:bg-slate-100"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
          >
            ×
          </button>
        </header>
        <div className="grid gap-4 overflow-y-auto p-5 sm:grid-cols-2 lg:grid-cols-3">
          {CDQA_FIELDS.filter(({ key }) => key !== "uploadedByName").map(
            ({ key, name }) => (
            <label key={key} className="grid gap-1">
              <span className="text-xs font-medium text-slate-600">
                {name}
                {key === "call_verified" && !allowBlankCallVerified ? " *" : ""}
              </span>
              <input
                type={dateFields.has(key) ? "date" : "text"}
                required={
                  key === "call_verified" && !allowBlankCallVerified
                }
                value={values[key]}
                onChange={(event) => {
                  setValues((current) => ({
                    ...current,
                    [key]: event.target.value,
                  }));
                  if (key === "call_verified") setError("");
                }}
                className={inputClass}
              />
            </label>
            ),
          )}
          <div className="sm:col-span-2 lg:col-span-3">
            <p className="text-xs text-slate-500">
              Uploaded By Name:{" "}
              <span className="font-medium text-slate-700">
                {uploadedByName || "—"}
              </span>
            </p>
          </div>
        </div>
        {error && (
          <p role="alert" className="px-5 pb-2 text-sm text-red-600">
            {error}
          </p>
        )}
        <footer className="flex justify-end gap-2 border-t px-5 py-4">
          <button
            type="button"
            className="rounded-lg border px-4 py-2 text-sm font-medium"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            disabled={saving}
          >
            {saving ? "Saving..." : `Create ${title}`}
          </button>
        </footer>
      </form>
    </div>
  );
}

function CdqaImportModal({
  resource,
  title,
  allowBlankCallVerified,
  onClose,
  onImported,
}) {
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const downloadTemplate = async () => {
    setDownloadingTemplate(true);
    setError("");
    try {
      const template = await downloadManagedImportTemplateApi(resource);
      saveBlob(template, `${title}_Import_Template.xlsx`);
    } catch (requestError) {
      setError(
        requestError?.message ||
          `Could not download the ${title} template.`,
      );
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const upload = async (event) => {
    event.preventDefault();
    if (!file) {
      setError("Choose an .xlsx file.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const response = await importManagedExcelApi(file, resource);
      setResult(response);
      onImported(response);
    } catch (requestError) {
      const message =
        requestError?.response?.data?.message ||
          requestError?.message ||
          "Excel import failed.";
      const invalidRows = requestError?.response?.data?.invalidRows ?? [];
      const details = invalidRows
        .slice(0, 5)
        .map((row) => `Row ${row.rowNumber}: ${row.message}`)
        .join(" ");
      setError(details ? `${message} ${details}` : message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/50 p-4"
      onClick={loading || downloadingTemplate ? undefined : onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Import ${title} from Excel`}
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[calc(100vh-2rem)] w-full max-w-2xl flex-col rounded-xl bg-white shadow-2xl"
      >
        <header className="flex items-center justify-between border-b px-5 py-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Import {title} from Excel
          </h2>
          <button
            type="button"
            className="rounded px-2 text-2xl leading-none text-slate-500 hover:bg-slate-100"
            onClick={onClose}
            disabled={loading || downloadingTemplate}
            aria-label="Close"
          >
            ×
          </button>
        </header>
        <form onSubmit={upload} className="grid gap-4 overflow-y-auto p-5">
          <p className="text-sm text-slate-600">
            Upload an .xlsx file with the same {title} fields.{" "}
            {allowBlankCallVerified
              ? "Include the Call Verified column; its values may be blank or NA."
              : "Call Verified must contain a value for every row and cannot be blank, NA, or -."}{" "}
            Records owned by someone else or from an earlier month are skipped.
            Uploaded By Name is assigned from your account.
          </p>
          <button
            type="button"
            className="justify-self-start rounded-lg border border-indigo-200 px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-60"
            onClick={downloadTemplate}
            disabled={downloadingTemplate}
          >
            {downloadingTemplate
              ? "Preparing template..."
              : "Download sample Excel template"}
          </button>
          <input
            type="file"
            accept=".xlsx"
            onChange={(event) => {
              const selected = event.target.files?.[0] ?? null;
              if (selected && !/\.xlsx$/i.test(selected.name)) {
                setFile(null);
                setError("Only .xlsx files are supported.");
              } else if (selected && selected.size > MAX_FILE_SIZE) {
                setFile(null);
                setError("File is larger than 100 MB.");
              } else {
                setFile(selected);
                setError("");
              }
              setResult(null);
            }}
            disabled={loading || downloadingTemplate}
            className="block w-full rounded-lg border border-slate-300 text-sm text-slate-700 file:mr-3 file:border-0 file:bg-indigo-50 file:px-4 file:py-2 file:font-medium file:text-indigo-700"
          />
          {error && (
            <p role="alert" className="text-sm text-red-600">
              {error}
            </p>
          )}
          {result && (
            <div className="grid gap-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
              <p>
                Imported {result.importedCount}; updated {result.updatedCount || 0}; unchanged{" "}
                {result.unchangedCount || 0}; skipped{" "}
                {result.duplicateCount} duplicate row(s); ignored{" "}
                {result.blankRowCount} blank row(s).
              </p>
              {result.updatedRecords?.length > 0 && (
                <div className="grid gap-2">
                  <p className="font-semibold">Updated records and fields</p>
                  <div className="max-h-48 overflow-auto rounded border bg-white">
                    {result.updatedRecords.map((record) => (
                      <div
                        key={`${record.rowNumber}-${record.emailAddress}-${record.linkedinProfileLink}`}
                        className="border-b px-3 py-2 last:border-b-0"
                      >
                        <p className="font-medium">
                          Row {record.rowNumber}
                          {record.firstName || record.lastName
                            ? ` — ${[record.firstName, record.lastName]
                                .filter(Boolean)
                                .join(" ")}`
                            : ""}
                        </p>
                        {record.emailAddress && <p>Email: {record.emailAddress}</p>}
                        {record.linkedinProfileLink && (
                          <p>LinkedIn: {record.linkedinProfileLink}</p>
                        )}
                        <p>
                          Updated fields:{" "}
                          {record.changedFields.map(formatUpdatedField).join(", ")}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {result.duplicates?.length > 0 && (
                <div className="max-h-48 overflow-auto rounded border bg-white">
                  {result.duplicates.map((duplicate) => (
                    <div
                      key={`${duplicate.rowNumber}-${duplicate.reason}`}
                      className="border-b px-3 py-2 last:border-b-0"
                    >
                      <p className="font-medium">
                        Row {duplicate.rowNumber}
                        {duplicate.firstName || duplicate.lastName
                          ? ` — ${[duplicate.firstName, duplicate.lastName]
                              .filter(Boolean)
                              .join(" ")}`
                          : ""}
                      </p>
                      {duplicate.emailAddress && (
                        <p>Email: {duplicate.emailAddress}</p>
                      )}
                      {duplicate.linkedinProfileLink && (
                        <p>LinkedIn: {duplicate.linkedinProfileLink}</p>
                      )}
                      <p className="text-amber-700">{duplicate.reason}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          <footer className="flex justify-end gap-2 border-t pt-4">
            <button
              type="button"
              className="rounded-lg border px-4 py-2 text-sm font-medium"
              onClick={onClose}
              disabled={loading}
            >
              Close
            </button>
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              disabled={loading}
            >
              {loading ? "Importing..." : "Import file"}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}

function CdDataPage({ resource, title, allowBlankCallVerified = false }) {
  const toast = useToast();
  const { user } = useSelector((state) => state.auth);
  const canEditData = can(user, resource, "edit");
  const canViewManagerOnlyFields = ["admin", "manager"].includes(
    user?.role?.name?.toLowerCase(),
  );
  const visibleFields = CDQA_FIELDS.filter(
    ({ key }) => !MANAGER_ONLY_FIELDS.has(key) || canViewManagerOnlyFields,
  );
  const uploadedByName =
    user?.name || user?.fullName || user?.employeeName || user?.username || user?.email || "";
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [gridKey, setGridKey] = useState(0);

  const refreshGrid = () => setGridKey((current) => current + 1);
  const afterCreate = () => {
    setCreateOpen(false);
    refreshGrid();
    toast.success(`${title} record created.`);
  };
  const afterImport = (result) => {
    refreshGrid();
    toast.success(
      `${result.importedCount} ${title} record(s) imported; ${result.updatedCount || 0} updated.`,
    );
  };

  return (
    <>
      <DataGridPage
        key={gridKey}
        resource={resource}
        title={title}
        fields={visibleFields}
        headerSubtitle="Create and import require edit permission. Excel updates match by email address or LinkedIn profile link."
        headerActions={canEditData ? (
          <>
            <button
              type="button"
              className="dgp-btn"
              onClick={() => setImportOpen(true)}
            >
              Import Excel
            </button>
            <button
              type="button"
              className="dgp-btn dgp-btn-primary"
              onClick={() => setCreateOpen(true)}
            >
              Create {title}
            </button>
          </>
        ) : null}
      />
      {createOpen && (
        <CdqaCreateModal
          resource={resource}
          title={title}
          allowBlankCallVerified={allowBlankCallVerified}
          uploadedByName={uploadedByName}
          onClose={() => setCreateOpen(false)}
          onCreated={afterCreate}
        />
      )}
      {importOpen && (
        <CdqaImportModal
          resource={resource}
          title={title}
          allowBlankCallVerified={allowBlankCallVerified}
          onClose={() => setImportOpen(false)}
          onImported={afterImport}
        />
      )}
    </>
  );
}

export default function Cdqa() {
  return <CdDataPage resource="cdqa" title="CDQA" />;
}

export function Cd() {
  return (
    <CdDataPage
      resource="cd"
      title="CD"
      allowBlankCallVerified
    />
  );
}
