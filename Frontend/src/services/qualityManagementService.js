import api from "./apiClient";

const ROOT = "/private/quality-management";

export const getQualityManagementOverview = () =>
  api.get(`${ROOT}/overview`).then((response) => response.data);

export const getQualityManagementFiles = () =>
  api.get(`${ROOT}/files`).then((response) => response.data);

export const getQualityCampaignFileRows = (fileId, params = {}) =>
  api.get(`${ROOT}/files/${fileId}/rows`, { params }).then((response) => response.data);

export const getQualityManagementAssignments = () =>
  api.get(`${ROOT}/assignments`).then((response) => response.data);

export const getQualityManagementTasks = () =>
  api.get(`${ROOT}/tasks`).then((response) => response.data);

export const getQualityManagementIssues = () =>
  api.get(`${ROOT}/issues`).then((response) => response.data);

export const getQualityManagementUsers = () =>
  api.get(`${ROOT}/users`).then((response) => response.data);

export const getEmailMarketingRecipients = () =>
  api.get(`${ROOT}/email-marketing-users`).then((response) => response.data);

export const getQualityNewsletterHandoffs = (params = {}) =>
  api.get(`${ROOT}/newsletter-handoffs`, { params }).then((response) => response.data);

export const uploadQualityNewsletterHandoff = (input) => {
  const formData = new FormData();
  formData.append("file", input.file);
  formData.append("recipientId", input.recipientId);
  formData.append("title", input.title);
  formData.append("month", String(input.month));
  formData.append("year", String(input.year));
  return api.post(`${ROOT}/newsletter-handoffs`, formData).then((response) => response.data);
};

export const getQualityNewsletterHandoffRows = (handoffId, params = {}) =>
  api
    .get(`${ROOT}/newsletter-handoffs/${handoffId}/rows`, { params })
    .then((response) => response.data);

export const downloadQualityNewsletterHandoffFile = (handoffId) =>
  api
    .get(`${ROOT}/newsletter-handoffs/${handoffId}/download`, {
      responseType: "blob",
    })
    .then((response) => response.data);

export const sendQualityNewsletterHandoff = (assignmentId, recipientId) =>
  api
    .post(`${ROOT}/assignments/${assignmentId}/newsletter-handoff`, { recipientId })
    .then((response) => response.data);

export const getQualityFeedback = (params) =>
  api.get(`${ROOT}/feedback`, { params }).then((response) => response.data);

export const getQualityFeedbackOptions = () =>
  api.get(`${ROOT}/feedback/options`).then((response) => response.data);

export const saveQualityFeedbackTracker = (input) =>
  api.put(`${ROOT}/feedback`, input).then((response) => response.data);

export const submitQualityFeedbackEntry = (trackerId, input) =>
  api.post(`${ROOT}/feedback/${trackerId}/entries`, input).then((response) => response.data);

export const reviewQualityFeedbackEntry = (entryId, input) =>
  api.post(`${ROOT}/feedback/entries/${entryId}/review`, input).then((response) => response.data);

export const getQualityManagementSettings = () =>
  api.get(`${ROOT}/settings`).then((response) => response.data);

export const updateQualityManagementSettings = (settings) =>
  api.put(`${ROOT}/settings`, settings).then((response) => response.data);

export const uploadQualityCampaignFile = (input) => {
  const formData = new FormData();
  Object.entries(input).forEach(([key, value]) => {
    if (value !== undefined && value !== null) formData.append(key, value);
  });
  return api.post(`${ROOT}/files`, formData).then((response) => response.data);
};

export const assignQualityCampaignFile = (fileId, input) =>
  api.post(`${ROOT}/files/${fileId}/assign`, input).then((response) => response.data);

export const downloadQualityCampaignFile = (assignmentId) =>
  api
    .get(`${ROOT}/assignments/${assignmentId}/download`, { responseType: "blob" })
    .then((response) => response.data);

export const downloadQualityAuditFile = (assignmentId) =>
  api
    .get(`${ROOT}/assignments/${assignmentId}/audit-file`, { responseType: "blob" })
    .then((response) => response.data);

export const startQualityAssignment = (assignmentId) =>
  api.post(`${ROOT}/assignments/${assignmentId}/start`).then((response) => response.data);

export const pauseQualityAssignment = (assignmentId, reason) =>
  api
    .post(`${ROOT}/assignments/${assignmentId}/pause`, { reason })
    .then((response) => response.data);

export const resumeQualityAssignment = (assignmentId) =>
  api.post(`${ROOT}/assignments/${assignmentId}/resume`).then((response) => response.data);

export const submitQualityAssignment = (assignmentId, input) => {
  const formData = new FormData();
  formData.append("auditFile", input.auditFile);
  formData.append("auditedLeadCount", input.auditedLeadCount);
  formData.append("errorCount", input.errorCount);
  return api
    .post(`${ROOT}/assignments/${assignmentId}/submit`, formData)
    .then((response) => response.data);
};

export const reviewQualityAssignment = (assignmentId, input) =>
  api.post(`${ROOT}/assignments/${assignmentId}/review`, input).then((response) => response.data);

export const reviewQualitySeniorAssignment = (assignmentId, input) =>
  api
    .post(`${ROOT}/assignments/${assignmentId}/senior-review`, input)
    .then((response) => response.data);

export const requestQualityExtension = (assignmentId, input) =>
  api.post(`${ROOT}/assignments/${assignmentId}/extensions`, input).then((response) => response.data);

export const reviewQualityExtension = (assignmentId, extensionId, input) =>
  api
    .post(`${ROOT}/assignments/${assignmentId}/extensions/${extensionId}/review`, input)
    .then((response) => response.data);

export const createQualityTask = (input) =>
  api.post(`${ROOT}/tasks`, input).then((response) => response.data);

export const startQualityTask = (taskId) =>
  api.post(`${ROOT}/tasks/${taskId}/start`).then((response) => response.data);

export const submitQualityTask = (taskId, input) =>
  api.post(`${ROOT}/tasks/${taskId}/submit`, input).then((response) => response.data);

export const reviewQualityTask = (taskId, input) =>
  api.post(`${ROOT}/tasks/${taskId}/review`, input).then((response) => response.data);

export const createQualityIssue = (input) =>
  api.post(`${ROOT}/issues`, input).then((response) => response.data);

export const reviewQualityIssue = (issueId, input) =>
  api.post(`${ROOT}/issues/${issueId}/review`, input).then((response) => response.data);

export const getQualityMonthlyScores = (params) =>
  api.get(`${ROOT}/scores`, { params }).then((response) => response.data);

export const finalizeQualityMonthlyScore = (employeeId, input) =>
  api.post(`${ROOT}/scores/${employeeId}/finalize`, input).then((response) => response.data);
