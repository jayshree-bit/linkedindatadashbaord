import {
  Upload,
  Download,
  Eye,
  // Keep your other existing icons here
} from "lucide-react";
export default function QualityManagementNewsletterTab({ workspace }) {
  const {
    Button,
    Download,
    Field,
    Panel,
    QualityDataGrid,
    Select,
    busy,
    dateTime,
    emailMarketingRecipients,
    files,
    formatNumber,
    handleDownloadNewsletter,
    handleGenerateNewsletterDownload,
    handleNewsletterUpload,
    manager,
    newsletterForm,
    newsletterHandoffs,
    newsletterRowData,
    period,
    personEmail,
    personName,
    qualityEmployee,
    setNewsletterForm,
    setSelectedNewsletterRowId,
  } = workspace;

  return (
  
<div className="w-full min-w-0 space-y-6">
  {(manager || qualityEmployee) && (
    <Panel
      title="Generate Newsletter / Data Promotion"
      description="Select a campaign to generate the standard NP Promotion workbook and assign it directly to an Email Marketing Executive."
    >
      <form className="space-y-5">
        {/* Campaign Information */}
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <Field label="Campaign / Newsletter Title">
            <Select
              required
              className="w-full"
              value={newsletterForm.campaignFileId}
              onChange={(event) => {
                const campaignFileId = event.target.value;
                const campaign = files.find(
                  (file) => String(file._id) === campaignFileId,
                );
                setNewsletterForm({
                  ...newsletterForm,
                  campaignFileId,
                  title: campaign?.campaignName || "",
                });
              }}
            >
              <option value="">Select a previously created campaign</option>
              {files.map((file) => (
                <option key={file._id} value={file._id}>
                  {file.campaignName} — {formatNumber(file.leadCount)} leads
                </option>
              ))}
            </Select>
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

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
          Generate the workbook first, add the lead-wise Asset Name column, then click Upload & Assign to select that edited Excel file.
        </div>

        {/* Upload Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-700">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Verify the campaign and Email Marketing Executive before generating the workbook.
          </p>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={busy || !newsletterForm.campaignFileId}
              onClick={handleGenerateNewsletterDownload}
            >
              <Download size={16} />
              Generate & Download
            </Button>
            <label
              className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-orange-700 ${
                busy ||
                !newsletterForm.title.trim() ||
                !newsletterForm.recipientId ||
                !newsletterForm.campaignFileId
                  ? "pointer-events-none opacity-50"
                  : ""
              }`}
            >
              <Upload size={16} />
              Upload & Assign
              <input
                type="file"
                accept=".xls,.xlsx"
                disabled={
                  busy ||
                  !newsletterForm.title.trim() ||
                  !newsletterForm.recipientId ||
                  !newsletterForm.campaignFileId
                }
                className="sr-only"
                onChange={handleNewsletterUpload}
              />
            </label>
          </div>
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
