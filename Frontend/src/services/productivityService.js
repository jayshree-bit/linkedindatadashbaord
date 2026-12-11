import api from "./apiClient";

const ROOT = "/private/productivity";

export const getProductivityOverview = (params) =>
  api.get(`${ROOT}/overview`, { params }).then((response) => response.data);

export const getProductivityEmployees = () =>
  api.get(`${ROOT}/employees`).then((response) => response.data);

export const getProductivityTargets = (params) =>
  api.get(`${ROOT}/targets`, { params }).then((response) => response.data);

export const getProductivityPointSettings = () =>
  api.get(`${ROOT}/point-settings`).then((response) => response.data);

export const saveProductivityPointSettings = (setting) =>
  api.put(`${ROOT}/point-settings`, setting).then((response) => response.data);

export const previewProductivityPointSettings = (input) =>
  api
    .post(`${ROOT}/point-settings/preview`, input)
    .then((response) => response.data);

export const getEmailPromotionImports = (params) =>
  api
    .get(`${ROOT}/email-marketing/promotions`, { params })
    .then((response) => response.data);

export const getEmailPromotionRecords = (params) =>
  api
    .get(`${ROOT}/email-marketing/promotions/records`, { params })
    .then((response) => response.data);

export const uploadEmailPromotionWorkbook = (
  file,
  { month, year, employeeId },
) => {
  const formData = new FormData();
  formData.append("month", String(month));
  formData.append("year", String(year));
  if (employeeId) formData.append("employeeId", employeeId);
  formData.append("file", file);
  return api
    .post(`${ROOT}/email-marketing/promotions`, formData)
    .then((response) => response.data);
};

export const getQualityNewsletterHandoffs = () =>
  api
    .get(`${ROOT}/email-marketing/newsletter-handoffs`)
    .then((response) => response.data);

export const getQualityNewsletterHandoffRows = (handoffId, params = {}) =>
  api
    .get(`${ROOT}/email-marketing/newsletter-handoffs/${handoffId}/rows`, {
      params,
    })
    .then((response) => response.data);

export const downloadQualityNewsletterHandoff = (handoffId) =>
  api
    .get(`${ROOT}/email-marketing/newsletter-handoffs/${handoffId}/download`, {
      responseType: "blob",
    })
    .then((response) => response.data);

export const downloadEmailPromotionTemplate = () =>
  api
    .get(`${ROOT}/email-marketing/promotions/template`, {
      responseType: "blob",
    })
    .then((response) => response.data);

export const getEmailMarketingEvidence = (params) =>
  api
    .get(`${ROOT}/email-marketing/evidence`, { params })
    .then((response) => response.data);

export const uploadEmailMarketingEvidence = (input) => {
  const formData = new FormData();
  formData.append("taskDate", input.taskDate);
  formData.append("category", input.category);
  formData.append("file", input.file);
  return api
    .post(`${ROOT}/email-marketing/evidence`, formData)
    .then((response) => response.data);
};

export const downloadEmailMarketingEvidence = (id) =>
  api
    .get(`${ROOT}/email-marketing/evidence/${id}/file`, {
      responseType: "blob",
    })
    .then((response) => response.data);

export const saveProductivityTarget = (target, id) =>
  id
    ? api.put(`${ROOT}/targets/${id}`, target).then((response) => response.data)
    : api.post(`${ROOT}/targets`, target).then((response) => response.data);

export const deleteProductivityTarget = (id) =>
  api.delete(`${ROOT}/targets/${id}`).then((response) => response.data);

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

export const exportProductivityKpiReport = (params) =>
  api
    .get(`${ROOT}/export/kpi`, { params, responseType: "blob" })
    .then((response) => response.data);

export const exportProductivityIncentiveReport = (params) =>
  api
    .get(`${ROOT}/export/incentive`, { params, responseType: "blob" })
    .then((response) => response.data);

export const exportProductivityAttendance = (params) =>
  api
    .get(`${ROOT}/reports/attendance/export`, { params, responseType: "blob" })
    .then((response) => response.data);

export const uploadProductivityAttendance = (file, { month, year }) => {
  const formData = new FormData();
  formData.append("file", file);
  return api
    .post(`${ROOT}/attendance/import`, formData, { params: { month, year } })
    .then((response) => response.data);
};

export const approveProductivityMonth = (input) =>
  api.post(`${ROOT}/reviews/approve`, input).then((response) => response.data);

export const recalculateMonthlyProductivityScores = (params) =>
  api
    .post(`${ROOT}/scores/recalculate`, {}, { params })
    .then((response) => response.data);

export const getMonthlyProductivityScoreHistory = (params) =>
  api.get(`${ROOT}/scores/history`, { params }).then((response) => response.data);

export const archiveMonthlyProductivityScores = (input) =>
  api.post(`${ROOT}/scores/archive`, input).then((response) => response.data);

export const updateMonthlyManagerPoints = (
  id,
  managerPoints,
  learningPoints,
) =>
  api
    .put(`${ROOT}/scores/${id}/manager-points`, {
      managerPoints,
      ...(learningPoints == null ? {} : { learningPoints }),
    })
    .then((response) => response.data);

export const getSmeAdhocTasks = (params) =>
  api.get(`${ROOT}/sme/tasks`, { params }).then((response) => response.data);

export const getSmeTeam = (params) =>
  api.get(`${ROOT}/sme/team`, { params }).then((response) => response.data);

export const createSmeAdhocTask = (task) => {
  const formData = new FormData();
  formData.append("taskDate", task.taskDate);
  formData.append("taskName", task.taskName);
  formData.append("status", task.status);
  if (task.document) formData.append("document", task.document);
  return api
    .post(`${ROOT}/sme/tasks`, formData)
    .then((response) => response.data);
};

export const downloadSmeAdhocTaskDocument = (id) =>
  api
    .get(`${ROOT}/sme/tasks/${id}/document`, { responseType: "blob" })
    .then((response) => response.data);

export const updateSmeAdhocTask = (id, task) =>
  api.put(`${ROOT}/sme/tasks/${id}`, task).then((response) => response.data);

export const reviewSmeAdhocTask = (id, approved) =>
  api
    .put(`${ROOT}/sme/tasks/${id}/review`, { approved })
    .then((response) => response.data);

export const updateSmeDeliveryPoints = (input) =>
  api.put(`${ROOT}/sme/deliveries`, input).then((response) => response.data);

export const getMonthlyProductivityAdjustmentRequests = (params) =>
  api.get(`${ROOT}/adjustments`, { params }).then((response) => response.data);

export const submitMonthlyProductivityAdjustment = (adjustment) =>
  api
    .put(`${ROOT}/adjustments`, adjustment)
    .then((response) => response.data);

export const reviewMonthlyProductivityAdjustment = (id, status) =>
  api
    .put(`${ROOT}/adjustments/${id}/review`, { status })
    .then((response) => response.data);
