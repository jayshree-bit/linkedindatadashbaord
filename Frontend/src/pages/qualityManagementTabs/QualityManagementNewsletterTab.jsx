import {
  Upload,
  FileSpreadsheet,
  X,
  Download,
  Eye,
  // Keep your other existing icons here
} from "lucide-react";
export default function QualityManagementNewsletterTab({ workspace }) {
  const {
    Button,
    Download,
    Field,
    Input,
    Panel,
    QualityDataGrid,
    Select,
    busy,
    dateTime,
    emailMarketingRecipients,
    formatNumber,
    handleDownloadNewsletter,
    handleNewsletterUpload,
    manager,
    newsletterForm,
    newsletterHandoffs,
    newsletterRowData,
    period,
    personEmail,
    personName,
    setNewsletterForm,
    setSelectedNewsletterRowId,
    user,
  } = workspace;

  return (
  
<div className="w-full min-w-0 space-y-6">
  {(manager || user?.designation === "Senior Quality Analyst") && (
    <Panel
      title="Upload Newsletter / Data Promotion"
      description="Upload a monthly Excel workbook and assign it directly to an Email Marketing Executive."
    >
      <form
        onSubmit={handleNewsletterUpload}
        className="space-y-5"
      >
        {/* Campaign Information */}
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <Field label="Campaign / Newsletter Title">
            <Input
              required
              className="w-full"
              placeholder="Enter campaign or newsletter title"
              value={newsletterForm.title}
              onChange={(event) =>
                setNewsletterForm({
                  ...newsletterForm,
                  title: event.target.value,
                })
              }
            />
          </Field>

          <Field label="Email Marketing Executive">
            <Select
              required
              className="w-full"
              value={newsletterForm.recipientId}
              onChange={(event) =>
                setNewsletterForm({
                  ...newsletterForm,
                  recipientId: event.target.value,
                })
              }
            >
              <option value="">Select executive</option>
              {emailMarketingRecipients.map((recipient) => (
                <option key={recipient._id} value={recipient._id}>
                  {personName(recipient)} — {personEmail(recipient)}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        {/* Excel File Upload */}
        <div className="space-y-2">
          <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">
            Excel Workbook
          </label>

          <label
            htmlFor="newsletter-workbook-upload"
            className={`group flex min-h-[190px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
              newsletterForm.file
                ? "border-emerald-400 bg-emerald-50/50 dark:border-emerald-700 dark:bg-emerald-950/20"
                : "border-slate-300 bg-slate-50 hover:border-indigo-400 hover:bg-indigo-50/50 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-indigo-500"
            }`}
          >
            <input
              id="newsletter-workbook-upload"
              type="file"
              accept=".xls,.xlsx"
              required={!newsletterForm.file}
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0] || null;

                if (file && !/\.(xls|xlsx)$/i.test(file.name)) {
                  toast.error("Please select an Excel workbook (.xls or .xlsx).");
                  event.target.value = "";
                  return;
                }

                setNewsletterForm({
                  ...newsletterForm,
                  file,
                });
              }}
            />

            {newsletterForm.file ? (
              <>
                <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
                  <FileSpreadsheet size={30} />
                </div>

                <p className="max-w-full break-all text-sm font-semibold text-slate-800 dark:text-white">
                  {newsletterForm.file.name}
                </p>

                <p className="mt-1 text-xs text-slate-500">
                  {(newsletterForm.file.size / (1024 * 1024)).toFixed(2)} MB
                  {" "}· Excel Workbook
                </p>

                <p className="mt-3 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  File selected successfully · Click to replace
                </p>
              </>
            ) : (
              <>
                <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-xl bg-indigo-100 text-indigo-600 dark:bg-indigo-900/40 dark:text-indigo-300">
                  <Upload size={28} />
                </div>

                <p className="text-sm font-semibold text-slate-800 dark:text-white">
                  Click to browse or choose your Excel file
                </p>

                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  Supported formats: .XLS and .XLSX
                </p>

                <p className="mt-1 text-xs text-slate-400">
                  Select one workbook to upload
                </p>
              </>
            )}
          </label>

          {/* Selected file actions */}
          {newsletterForm.file && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
              <div className="flex min-w-0 items-center gap-2">
                <FileSpreadsheet
                  size={20}
                  className="shrink-0 text-emerald-600"
                />
                <span className="truncate text-sm text-slate-700 dark:text-slate-200">
                  {newsletterForm.file.name}
                </span>
              </div>

              <div className="flex shrink-0 gap-2">
                <label
                  htmlFor="newsletter-workbook-upload"
                  className="cursor-pointer rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Replace
                </label>

                <Button
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    setNewsletterForm({
                      ...newsletterForm,
                      file: null,
                    })
                  }
                >
                  Remove
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Upload Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-700">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Verify the campaign title, executive, and workbook before uploading.
          </p>

          <Button
            type="submit"
            disabled={
              busy ||
              !newsletterForm.title.trim() ||
              !newsletterForm.recipientId ||
              !newsletterForm.file
            }
          >
            <Upload size={16} />
            Upload and Assign
          </Button>
        </div>
      </form>
    </Panel>
  )}

  {/* Newsletter Assignment Register */}
  <Panel
    title="Newsletter / Data Promotion Assignments"
    description="View monthly assignments, download history, and first-download timestamps."
  >
    <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-900">
      <p className="font-semibold text-slate-800 dark:text-white">
        {new Date(
          period.year,
          period.month - 1,
          1,
        ).toLocaleString("en", { month: "long" })}{" "}
        {period.year} Newsletter Promotion Files
      </p>
    </div>

    <div className="w-full min-w-0 overflow-x-auto">
      <QualityDataGrid
        title="Newsletter Promotion Files"
        rows={newsletterHandoffs}
        rowKeyGetter={(row) => row._id}
        emptyMessage="No newsletter promotion files found."
        columns={[
          {
            key: "title",
            name: "Title",
            width: 200,
            getValue: (row) => row.title || row.campaignName,
            renderCell: ({ row }) =>
              row.title || row.campaignName,
          },
          {
            key: "recipient",
            name: "Email Marketing Executive",
            width: 240,
            getValue: (row) =>
              `${personName(row.recipientId)} ${personEmail(row.recipientId)}`,
            renderCell: ({ row }) => (
              <div className="min-w-0">
                <p className="font-medium">
                  {personName(row.recipientId)}
                </p>
                <p className="break-all text-xs text-slate-500">
                  {personEmail(row.recipientId)}
                </p>
              </div>
            ),
          },
          {
            key: "sentBy",
            name: "Uploaded By",
            width: 220,
            getValue: (row) =>
              `${personName(row.sentBy)} ${personEmail(row.sentBy)}`,
            renderCell: ({ row }) => (
              <div className="min-w-0">
                <p>{personName(row.sentBy)}</p>
                <p className="break-all text-xs text-slate-500">
                  {personEmail(row.sentBy)}
                </p>
              </div>
            ),
          },
          {
            key: "sentAt",
            name: "Assigned",
            width: 180,
            dateFilter: true,
            getValue: (row) => row.sentAt,
            renderCell: ({ row }) => dateTime(row.sentAt),
          },
          {
            key: "leadCount",
            name: "Rows",
            width: 90,
            getValue: (row) => row.leadCount,
            renderCell: ({ row }) =>
              formatNumber(row.leadCount),
          },
          {
            key: "downloadedAt",
            name: "Downloaded",
            width: 180,
            dateFilter: true,
            getValue: (row) => row.lastDownloadedAt,
            renderCell: ({ row }) =>
              row.lastDownloadedAt
                ? dateTime(row.lastDownloadedAt)
                : "Not downloaded",
          },
          {
            key: "downloadCount",
            name: "Downloads",
            width: 100,
            getValue: (row) => row.downloadCount || 0,
            renderCell: ({ row }) =>
              formatNumber(row.downloadCount || 0),
          },
          {
            key: "actions",
            name: "Actions",
            width: 260,
            getValue: () => "",
            renderCell: ({ row }) => (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => handleDownloadNewsletter(row)}
                >
                  <Download size={14} />
                  Download
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    setSelectedNewsletterRowId(row._id)
                  }
                >
                  View Rows
                </Button>
              </div>
            ),
          },
        ]}
      />
    </div>
  </Panel>

  {/* Workbook Preview */}
  {newsletterRowData && (
    <Panel
      title={`Workbook Rows — ${
        newsletterRowData.title || "Newsletter Promotion"
      }`}
      description={`${formatNumber(newsletterRowData.leadCount)} rows`}
    >
      <div className="w-full min-w-0 overflow-x-auto">
        <QualityDataGrid
          title="Newsletter Workbook Rows"
          rows={newsletterRowData.rows}
          rowKeyGetter={(row) => row.id}
          emptyMessage="No workbook rows found."
          columns={newsletterRowData.columns}
        />
      </div>
    </Panel>
  )}
</div>

  );
}
