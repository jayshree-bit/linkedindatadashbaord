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
  );
}
