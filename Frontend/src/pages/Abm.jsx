import { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import DataGridPage from "../components/DataGridPage";
import { saveBlob } from "../components/LinkedinLogPanel";
import { useToast } from "../components/Feedbackprovider";
import { addRow } from "../features/dataSlice";
import { can } from "../features/authSlice";
import {
  downloadManagedImportTemplateApi,
  importManagedExcelApi,
} from "../services/dataService";

const ABM_FIELDS = [
   { key: "employeeCode", name: "Employee Code" },
     { key: "employeeName", name: "Employee Name" },

  { key: "companyName", name: "Company Name" },
  { key: "domain", name: "Domain" },
  { key: "disposition", name: "Disposition" },
 
  { key: "date", name: "Date" },
  { key: "uploadedByName", name: "Uploaded By Name" },
];
const MAX_FILE_SIZE = 100 * 1024 * 1024;
const MANAGER_ONLY_FIELDS = new Set(["employeeName", "uploadedByName"]);
 
const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100";

function AbmCreateModal({ uploadedByName, onClose, onCreated }) {
  const dispatch = useDispatch();
  const [values, setValues] = useState({
    companyName: "",
    domain: "",
    disposition: "",
    employeeCode: "",
    employeeName: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    if (!values.companyName.trim() && !values.domain.trim()) {
      setError("Enter a Company Name or Domain.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      await dispatch(addRow({ resource: "abm", row: values })).unwrap();
      onCreated();
    } catch (requestError) {
      setError(
        typeof requestError === "string"
          ? requestError
          : requestError?.message || "Could not create the ABM record.",
      );
    } finally {
      setSaving(false);
    }
  };

  const fields = [
    { key: "companyName", label: "Company Name" },
    { key: "domain", label: "Domain" },
    { key: "disposition", label: "Disposition", required: true },
    { key: "employeeCode", label: "Employee Code", required: true },
    { key: "employeeName", label: "Employee Name", required: true },
  ];

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/50 p-4"
      onClick={saving ? undefined : onClose}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Create ABM record"
        onSubmit={submit}
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[calc(100vh-2rem)] w-full max-w-3xl flex-col rounded-xl bg-white shadow-2xl"
      >
        <header className="flex items-center justify-between border-b px-5 py-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Create ABM record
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
        <div className="grid gap-4 overflow-y-auto p-5 sm:grid-cols-2">
          <p className="sm:col-span-2 text-xs text-slate-500">
            Enter at least one of Company Name or Domain. Uploaded By Name is
            set from your account:{" "}
            <strong className="text-slate-700">{uploadedByName || "—"}</strong>
          </p>
          {fields.map(({ key, label, required }) => (
            <label key={key} className="grid gap-1">
              <span className="text-xs font-medium text-slate-600">
                {label}
                {required ? " *" : ""}
              </span>
              <input
                type="text"
                required={required}
                value={values[key]}
                onChange={(event) => {
                  setValues((current) => ({
                    ...current,
                    [key]: event.target.value,
                  }));
                  setError("");
                }}
                className={inputClass}
              />
            </label>
          ))}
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
            {saving ? "Saving..." : "Create ABM"}
          </button>
        </footer>
      </form>
    </div>
  );
}

function AbmImportModal({ onClose, onImported }) {
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const downloadTemplate = async () => {
    setDownloading(true);
    setError("");
    try {
      const template = await downloadManagedImportTemplateApi("abm");
      saveBlob(template, "ABM_Import_Template.xlsx");
    } catch (requestError) {
      setError(
        requestError?.message || "Could not download the ABM template.",
      );
    } finally {
      setDownloading(false);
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
      const imported = await importManagedExcelApi(file, "abm");
      setResult(imported);
      onImported(imported);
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
      onClick={loading || downloading ? undefined : onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Import ABM from Excel"
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[calc(100vh-2rem)] w-full max-w-2xl flex-col rounded-xl bg-white shadow-2xl"
      >
        <header className="flex items-center justify-between border-b px-5 py-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Import ABM from Excel
          </h2>
          <button
            type="button"
            className="rounded px-2 text-2xl leading-none text-slate-500 hover:bg-slate-100"
            onClick={onClose}
            disabled={loading || downloading}
            aria-label="Close"
          >
            ×
          </button>
        </header>
        <form onSubmit={upload} className="grid gap-4 overflow-y-auto p-5">
          <p className="text-sm text-slate-600">
            Company Name or Domain is required (either one is enough).
            Disposition, Employee Code, and Employee Name are required for every
            row. Uploaded By Name is assigned from your login. Matching company
            names or domains with the same disposition are skipped as duplicates.
            Edit existing records directly in the table when you are the uploader
            and have edit permission.
          </p>
          <button
            type="button"
            className="justify-self-start rounded-lg border border-indigo-200 px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-60"
            onClick={downloadTemplate}
            disabled={downloading}
          >
            {downloading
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
            disabled={loading || downloading}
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
                Imported {result.importedCount}; skipped{" "}
                {result.duplicateCount} duplicates; ignored{" "}
                {result.blankRowCount} blank rows.
              </p>
              {result.duplicates?.length > 0 && (
                <div className="max-h-56 overflow-auto rounded border bg-white">
                  {result.duplicates.map((duplicate) => (
                    <div
                      key={`${duplicate.rowNumber}-${duplicate.reason}`}
                      className="border-b px-3 py-2 last:border-b-0"
                    >
                      <p className="font-medium">
                        Row {duplicate.rowNumber}
                        {duplicate.companyName
                          ? ` — ${duplicate.companyName}`
                          : ""}
                      </p>
                      {duplicate.domain && <p>Domain: {duplicate.domain}</p>}
                      {duplicate.employeeCode && (
                        <p>Employee Code: {duplicate.employeeCode}</p>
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
              disabled={loading || downloading}
            >
              Close
            </button>
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              disabled={loading || downloading}
            >
              {loading ? "Importing..." : "Import file"}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}

export default function Abm() {
  const toast = useToast();
  const { user } = useSelector((state) => state.auth);
 const canViewManagerOnlyFields = ["admin", "manager"].includes(
    user?.role?.name?.toLowerCase(),
  );
  const visibleFields = canViewManagerOnlyFields
    ? ABM_FIELDS
    : ABM_FIELDS.filter(({ key }) => !MANAGER_ONLY_FIELDS.has(key));
  const canEditData = can(user, "abm", "edit");
  const uploadedByName =
    user?.name ||
    user?.fullName ||
    user?.employeeName ||
    user?.username ||
    user?.email ||
    "";
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [gridKey, setGridKey] = useState(0);
  const refreshGrid = () => setGridKey((current) => current + 1);
  const afterImport = (result) => {
    refreshGrid();
    toast.success(
      `${result.importedCount} ABM record(s) imported; ${result.duplicateCount || 0} duplicates skipped.`,
    );
  };
  const afterCreate = () => {
    setCreateOpen(false);
    refreshGrid();
    toast.success("ABM record created.");
  };

  return (
    <>
      <DataGridPage
        key={gridKey}
        resource="abm"
        title="ABM"
        fields={visibleFields}
        headerSubtitle="Create and import require edit permission. ABM imports skip matching company/domain and disposition. Existing records can be edited directly by the uploader through the end of the upload month."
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
              Create ABM
            </button>
          </>
        ) : null}
      />
      {createOpen && (
        <AbmCreateModal
          uploadedByName={uploadedByName}
          onClose={() => setCreateOpen(false)}
          onCreated={afterCreate}
        />
      )}
      {importOpen && (
        <AbmImportModal
          onClose={() => setImportOpen(false)}
          onImported={afterImport}
        />
      )}
    </>
  );
}
