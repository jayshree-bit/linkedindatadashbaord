import api from './apiClient';

export const getDomainHistoryApi = (domain) =>
  api
    .get('/private/company/domain-history', { params: { domain } })
    .then((response) => response.data);

// Fetch paginated, searchable, sortable, column-filtered records.
export const getRowsApi = (
  resource,
  {
    page = 1,
    limit = 10,
    search = '',
    sortBy = '',
    sortOrder = 'asc',
    filters = {},
  } = {}
) =>
  api
    .get(`/private/data/${resource}`, {
      params: {
        page,
        limit,
        search,
        sortBy,
        sortOrder,
        filters: Object.keys(filters).length ? JSON.stringify(filters) : '',
      },
    })
    .then((response) => response.data);

export const getCompanyApi = (id) =>
  api.get(`/private/data/company/${encodeURIComponent(id)}`).then((response) => response.data);

export const getProspectDetailsApi = (id) =>
  api
    .get(`/private/data/prospect/${encodeURIComponent(id)}/details`)
    .then((response) => response.data);

export const addRowApi = (resource, row) =>
  api.post(`/private/data/${resource}`, row).then((response) => response.data);

export const updateRowApi = (resource, id, changes) =>
  api.put(`/private/data/${resource}/${id}`, changes).then((response) => response.data);

export const deleteRowApi = (resource, id) =>
  api.delete(`/private/data/${resource}/${id}`).then((response) => response.data);

export const getDashboardStatsApi = (employeeName = '') =>
  api
    .get('/private/dashboard-stats', {
      params: employeeName ? { employeeName } : {},
    })
    .then((response) => response.data);
// Distinct values for the column filter checklist.
export const getDistinctApi = (
  resource,
  field,
  { search = '', filters = {}, valueSearch = '', limit = 200 } = {}
) =>
  api
    .get(`/private/data/${resource}/distinct/${encodeURIComponent(field)}`, {
      params: {
        search,
        valueSearch,
        limit,
        filters: Object.keys(filters).length ? JSON.stringify(filters) : '',
      },
    })
    .then((response) => response.data);

// Download every record matching the current search / sort / column filters as .xlsx.

const exportParams = ({ columns, filters, ...rest }) => ({
  ...rest,
  filters: JSON.stringify(filters ?? {}),
  columns: JSON.stringify(columns ?? []),
});

export const exportStartApi = async (resource, params) =>
  (await api.get(`/private/data/${resource}/export-start`, { params: exportParams(params) })).data;

export const exportStatusApi = async (resource, jobId) =>
  (await api.get(`/private/data/${resource}/export-status/${jobId}`)).data;

export const exportFileApi = async (resource, jobId) =>
  (await api.get(`/private/data/${resource}/export-file/${jobId}`, {
    responseType: "blob",
    timeout: 0,
  })).data;
export const exportRowsApi = async (resource, params, onProgress) => {
  const { columns, filters, ...rest } = params;

  const res = await api.get(`/private/data/${resource}/export`, {
    params: {
      ...rest,
      filters: JSON.stringify(filters ?? {}),
      columns: JSON.stringify(columns ?? []),
    },
    responseType: 'blob',
    timeout: 0, // no timeout for big exports
    onDownloadProgress: (e) => onProgress?.(e.loaded),
  });

  return res.data;
};


export const importProspectsApi = (status, file,uploadedBy, onProgress) => {
  const formData = new FormData();
  formData.append('status', status);
    formData.append('uploadedBy', uploadedBy);

  formData.append('file', file);

  return api
    .post('/private/data/prospect/import-excel', formData, {
      timeout: 0,
      onUploadProgress: (e) => {
        if (onProgress && e.total) onProgress(Math.round((e.loaded * 100) / e.total));
      },
    })
    .then((response) => response.data);
};

export const importManagedExcelApi = (file, resource) => {
  const formData = new FormData();
  formData.append("file", file);
  return api
    .post(`/private/data/${encodeURIComponent(resource)}/import-excel`, formData, {
      timeout: 0,
    })
    .then((response) => response.data);
};

export const downloadManagedImportTemplateApi = (resource) =>
  api
    .get(`/private/data/${encodeURIComponent(resource)}/import-template`, {
      responseType: "blob",
    })
    .then((response) => response.data);

export const getImportStatusApi = (jobId) =>
  api
    .get(`/private/data/prospect/import-excel/${encodeURIComponent(jobId)}`)
    .then((response) => response.data);

// Dashboard overview (date range). from / to are "YYYY-MM-DD".
export const getDashboardApi = ({ from = '', to = '', limit = 10 } = {}) =>
  api
    .get('/private/dashboard', {
      params: {
        ...(from && { from }),
        ...(to && { to }),
        limit,
      },
    })
    .then((response) => response.data);


export const importCompaniesApi = (file, uploadedBy, onProgress) => {
  const formData = new FormData();
  formData.append('uploadedBy', uploadedBy);
  formData.append('file', file);

  return api
    .post('/private/data/company/import-excel', formData, {
      timeout: 0,
      onUploadProgress: (e) => {
        if (onProgress && e.total) onProgress(Math.round((e.loaded * 100) / e.total));
      },
    })
    .then((response) => response.data);
};

export const getCompanyImportStatusApi = (jobId) =>
  api
    .get(`/private/data/company/import-excel/${encodeURIComponent(jobId)}`)
    .then((response) => response.data);

export const importRawExcelApi = (resource, file, onProgress) => {
  const formData = new FormData();
  formData.append('file', file);

  return api
    .post(`/private/data/${encodeURIComponent(resource)}/import-raw`, formData, {
      timeout: 0,
      onUploadProgress: (event) => {
        if (onProgress && event.total) {
          onProgress(Math.round((event.loaded * 100) / event.total));
        }
      },
    })
    .then((response) => response.data);
};

export const getRawImportStatusApi = (resource, jobId) =>
  api
    .get(
      `/private/data/${encodeURIComponent(resource)}/import-raw/${encodeURIComponent(jobId)}`,
    )
    .then((response) => response.data);

export const getRawImportsApi = (resource) =>
  api
    .get(`/private/data/${encodeURIComponent(resource)}/raw/imports`)
    .then((response) => response.data);

export const getRawRowsApi = (
  resource,
  {
    importId,
    page = 1,
    limit = 25,
    search = '',
    sortBy = '',
    sortOrder = 'asc',
    filters = {},
  } = {},
) =>
  api
    .get(`/private/data/${encodeURIComponent(resource)}/raw`, {
      params: {
        importId,
        page,
        limit,
        search,
        sortBy,
        sortOrder,
        filters: Object.keys(filters).length ? JSON.stringify(filters) : '',
      },
    })
    .then((response) => response.data);

export const getRawDistinctApi = (
  resource,
  {
    importId,
    field,
    search = '',
    filters = {},
    valueSearch = '',
    limit = 200,
  } = {},
) =>
  api
    .get(
      `/private/data/${encodeURIComponent(resource)}/raw/distinct/${encodeURIComponent(field)}`,
      {
        params: {
          importId,
          search,
          valueSearch,
          limit,
          filters: Object.keys(filters).length ? JSON.stringify(filters) : '',
        },
      },
    )
    .then((response) => response.data);

export const exportRawRowsApi = async (resource, params) => {
  const { columns, filters, ...rest } = params;
  const response = await api.get(
    `/private/data/${encodeURIComponent(resource)}/raw/export`,
    {
      params: {
        ...rest,
        filters: JSON.stringify(filters ?? {}),
        columns: JSON.stringify(columns ?? []),
      },
      responseType: 'blob',
      timeout: 0,
    },
  );
  return response.data;
};

export const downloadCompanyImportTemplateApi = () =>
  api
    .get('/private/data/company/import-template', { responseType: 'blob' })
    .then((response) => response.data);


export const uploadCompanyListApi = async (file) => {
  const form = new FormData();
  form.append('file', file);
  const { data } = await api.post('/private/data/prospect/company-list', form);
  return data; // { listId, domainCount, nameCount }
};

export const downloadCompanyListSampleApi = async () => {
  const { data } = await api.get('/private/data/prospect/company-list/sample', {
    responseType: 'blob',
  });
  return data;
};

// Start the LinkedIn update job for the selected prospect records.
export const updateLinkedinProfilesApi = (resource, records) =>
  api
    .post(`/private/${resource}/update-linkedin`, { records })
    .then((r) => r.data); // 202 -> { jobId, ... } from the Python service

// Poll the job status.
export const getLinkedinUpdateStatusApi = (jobId) =>
  api
    .get(`/private/update-linkedin/${encodeURIComponent(jobId)}`, {
      skipGlobalLoader: true,
    })
    .then((r) => r.data);

export const getLinkedinAutoUpdateStatusApi = () =>
  api
    .get("/private/prospect/linkedin-auto-update/status", {
      skipGlobalLoader: true,
    })
    .then((r) => r.data);

export const getLinkedinLogsApi = (params) =>
  api.get("/private/prospect/linkedin-logs", { params }).then((r) => r.data);


export const exportLinkedinLogsApi = (params) =>
  api
    .get("/private/prospect/linkedin-logs/export", { params, responseType: "blob" })
    .then((r) => r.data);

export const getLinkedinStatusReportApi = (params) =>
  api
    .get("/private/prospect/linkedin-logs/report", { params })
    .then((r) => r.data);

export const exportLinkedinStatusReportApi = (params) =>
  api
    .get("/private/prospect/linkedin-logs/report/export", {
      params,
      responseType: "blob",
    })
    .then((r) => r.data);

    // Archive to the disqualified list, then delete (server only accepts DisQualified rows).
export const deleteDisqualifiedApi = (ids) =>
  api.post('/private/prospect/delete', { ids }).then((r) => r.data);

export const deleteRawDisqualifiedProspectsApi = (ids) =>
  api
    .post('/private/prospect/delete', { ids, source: 'raw' })
    .then((r) => r.data);