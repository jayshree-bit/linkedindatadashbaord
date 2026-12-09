import api from "./apiClient";

const fileForm = (file) => {
  const formData = new FormData();
  formData.append("file", file);
  return formData;
};

export const previewQualityConsoleUploadApi = (file, onProgress) =>
  api
    .post("/private/quality-console/preview", fileForm(file), {
      skipGlobalLoader: true,
      onUploadProgress: (event) => {
        if (event.total) {
          onProgress?.(Math.round((event.loaded / event.total) * 100));
        }
      },
    })
    .then((response) => response.data);

export const importQualityConsoleUploadApi = (file, onProgress) =>
  api
    .post("/private/quality-console/imports", fileForm(file), {
      skipGlobalLoader: true,
      onUploadProgress: (event) => {
        if (event.total) {
          onProgress?.(Math.round((event.loaded / event.total) * 100));
        }
      },
    })
    .then((response) => response.data);

export const getQualityConsoleImportHistoryApi = (filters = {}) =>
  api
    .get("/private/quality-console/imports", {
      params: filters,
      skipGlobalLoader: true,
    })
    .then((response) => response.data);

export const getQualityConsoleStatusSummaryApi = (filters = {}) =>
  api
    .get("/private/quality-console/status-summary", {
      params: filters,
      skipGlobalLoader: true,
    })
    .then((response) => response.data);

export const downloadQualityConsoleTemplateApi = () =>
  api
    .get("/private/quality-console/template", {
      responseType: "blob",
      skipGlobalLoader: true,
    })
    .then((response) => response.data);

export const downloadQualityConsoleReportApi = (importId, type) =>
  api
    .get(`/private/quality-console/imports/${importId}/reports/${type}`, {
      responseType: "blob",
      skipGlobalLoader: true,
    })
    .then((response) => response.data);

export const downloadQualityConsoleOriginalFileApi = (importId) =>
  api
    .get(`/private/quality-console/imports/${importId}/original`, {
      responseType: "blob",
      skipGlobalLoader: true,
    })
    .then((response) => response.data);
