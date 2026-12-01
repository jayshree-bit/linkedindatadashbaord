import api from "./apiClient";

const ROOT = "/private/productivity";

export const getProductivityOverview = (params) =>
  api.get(`${ROOT}/overview`, { params }).then((response) => response.data);

export const getProductivityEmployees = () =>
  api.get(`${ROOT}/employees`).then((response) => response.data);

export const getProductivityTargets = (params) =>
  api.get(`${ROOT}/targets`, { params }).then((response) => response.data);

export const saveProductivityTarget = (target, id) =>
  id
    ? api.put(`${ROOT}/targets/${id}`, target).then((response) => response.data)
    : api.post(`${ROOT}/targets`, target).then((response) => response.data);

export const saveProductivityTargetForAll = (target) =>
  api.post(`${ROOT}/targets/bulk`, target).then((response) => response.data);

export const getMonthlyProductivityReports = (params) =>
  api.get(`${ROOT}/reports/monthly`, { params }).then((response) => response.data);

export const getYearlyProductivityReports = (params) =>
  api.get(`${ROOT}/reports/yearly`, { params }).then((response) => response.data);

export const exportProductivityReport = (params) =>
  api
    .get(`${ROOT}/export`, { params, responseType: "blob" })
    .then((response) => response.data);
