import api from "./apiClient";

const ROOT = "/private/quality-management";

export const getQualityManagementOverview = () =>
  api.get(`${ROOT}/overview`).then((response) => response.data);

export const getQualityManagementFiles = () =>
  api.get(`${ROOT}/files`).then((response) => response.data);

export const getQualityCampaignFileRows = (fileId, params = {}) =>
  api.get(`${ROOT}/files/${fileId}/rows`, { params }).then((response) => response.data);

export const downloadQualityCampaignWorkbook = (fileId) =>
  api
    .get(`${ROOT}/files/${fileId}/download`, { responseType: "blob" })
    .then((response) => ({
      blob: response.data,
      filename:
        /filename="([^"]*)"/i.exec(
          response.headers["content-disposition"] || "",
        )?.[1] || "",
    }));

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
  formData.append("fileId", input.campaignFileId);
  formData.append("recipientId", input.recipientId);
  formData.append("title", input.title);
  formData.append("month", String(input.month));
  formData.append("year", String(input.year));
  return api.post(`${ROOT}/newsletter-handoffs`, formData).then((response) => response.data);
};

export const generateQualityNewsletterHandoff = (input) =>
  api
    .post(`${ROOT}/newsletter-handoffs/generate`, input, {
      responseType: "blob",
    })
    .then((response) => response.data);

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

export const getQualityCampaignManagers = () =>
  api.get(`${ROOT}/campaign-handoff-managers`).then((response) => response.data);

export const getQualityCampaignGroups = () =>
  api.get(`${ROOT}/campaign-groups`).then((response) => response.data);

export const getQualityCampaignHandoffs = () =>
  api.get(`${ROOT}/campaign-handoffs`).then((response) => response.data);

export const uploadQualityCampaignHandoff = (input) => {
  const formData = new FormData();
  formData.append("file", input.file);
  formData.append("month", String(input.month));
  formData.append("year", String(input.year));
  formData.append("assignedTo", input.assignedTo);
  if (input.campaignName) formData.append("campaignName", input.campaignName);
  if (input.campaignId) formData.append("campaignId", input.campaignId);
  if (input.campaignType) formData.append("campaignType", input.campaignType);
  if (input.campaignKind) formData.append("campaignKind", input.campaignKind);
  if (input.campaignKinds?.length) {
    input.campaignKinds.forEach((kind) =>
      formData.append("campaignKinds", kind),
    );
  }
  if (input.campaignPriority) formData.append("priority", input.campaignPriority);
  formData.append("sentAt", input.sentAt);
  return api
    .post(`${ROOT}/campaign-handoffs`, formData)
    .then((response) => response.data);
};

export const getQualityCampaignHandoffRows = (handoffId, params = {}) =>
  api
    .get(`${ROOT}/campaign-handoffs/${handoffId}/rows`, { params })
    .then((response) => response.data);

export const downloadQualityCampaignHandoff = (handoffId) =>
  api
    .get(`${ROOT}/campaign-handoffs/${handoffId}/download`, {
      responseType: "blob",
    })
    .then((response) => response.data);

export const createQualityCampaignFromHandoff = (handoffId, input) =>
  api
    .post(`${ROOT}/campaign-handoffs/${handoffId}/create-campaign`, input)
    .then((response) => response.data);

export const getQualityRectifications = () =>
  api.get(`${ROOT}/rectifications`).then((response) => response.data);

export const uploadQualityRectification = (input) => {
  const formData = new FormData();
  formData.append("file", input.file);
  formData.append("month", String(input.month));
  formData.append("year", String(input.year));
  return api
    .post(`${ROOT}/rectifications`, formData)
    .then((response) => response.data);
};

export const downloadQualityRectification = (rectificationId) =>
  api
    .get(`${ROOT}/rectifications/${rectificationId}/download`, {
      responseType: "blob",
    })
    .then((response) => response.data);

export const uploadQualityRectificationReview = (rectificationId, file) => {
  const formData = new FormData();
  formData.append("file", file);
  return api
    .post(`${ROOT}/rectifications/${rectificationId}/review-upload`, formData)
    .then((response) => response.data);
};

export const reanalyzeQualityRectification = (rectificationId) =>
  api
    .post(`${ROOT}/rectifications/${rectificationId}/reanalyze`)
    .then((response) => response.data);

export const claimQualityRectification = (rectificationId, input) =>
  api
    .post(`${ROOT}/rectifications/${rectificationId}/work`, input)
    .then((response) => response.data);

export const reviewQualityRectification = (rectificationId, input) =>
  api
    .post(`${ROOT}/rectifications/${rectificationId}/review`, input)
    .then((response) => response.data);

export const getResearchAnalystFeedback = (params) =>
  api.get(`${ROOT}/feedback/resource`, { params }).then((response) => response.data);

export const getQualityFeedbackOptions = () =>
  api.get(`${ROOT}/feedback/options`).then((response) => response.data);

export const saveQualityFeedbackTracker = (input) =>
  api.put(`${ROOT}/feedback`, input).then((response) => response.data);

export const submitQualityFeedbackEntry = (input) =>
  api.post(`${ROOT}/feedback/entries`, input).then((response) => response.data);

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

export const revokeQualityCampaignAssignment = (assignmentId) =>
  api
    .post(`${ROOT}/assignments/${assignmentId}/revoke`)
    .then((response) => response.data);

export const renameQualityCampaign = (fileId, input) =>
  api
    .put(`${ROOT}/files/${fileId}/rename`, input)
    .then((response) => response.data);

export const downloadQualityCampaignFile = (assignmentId) =>
  api
    .get(`${ROOT}/assignments/${assignmentId}/download`, { responseType: "blob" })
    .then((response) => response.data);

export const downloadQualityAuditFile = (assignmentId, fileType, uploadId) =>
  api
    .get(`${ROOT}/assignments/${assignmentId}/audit-file`, {
      params: {
        ...(fileType ? { fileType } : {}),
        ...(uploadId ? { uploadId } : {}),
      },
      responseType: "blob",
    })
    .then((response) => response.data);

export const getQualityAuditFileRows = (assignmentId, params = {}) =>
  api
    .get(`${ROOT}/assignments/${assignmentId}/audit-file/rows`, { params })
    .then((response) => response.data);

export const startQualityAssignment = (assignmentId) =>
  api.post(`${ROOT}/assignments/${assignmentId}/start`).then((response) => response.data);

export const pauseQualityAssignment = (assignmentId, reason) =>
  api
    .post(`${ROOT}/assignments/${assignmentId}/pause`, { reason })
    .then((response) => response.data);

export const resumeQualityAssignment = (assignmentId) =>
  api.post(`${ROOT}/assignments/${assignmentId}/resume`).then((response) => response.data);

export const pauseQualitySeniorReview = (assignmentId, reason) =>
  api
    .post(`${ROOT}/assignments/${assignmentId}/senior-review/pause`, { reason })
    .then((response) => response.data);

export const resumeQualitySeniorReview = (assignmentId) =>
  api
    .post(`${ROOT}/assignments/${assignmentId}/senior-review/resume`)
    .then((response) => response.data);

export const startQualitySeniorReview = (assignmentId) =>
  api
    .post(`${ROOT}/assignments/${assignmentId}/senior-review/start`)
    .then((response) => response.data);

export const submitQualityAssignment = (assignmentId, input) => {
  const formData = new FormData();
  formData.append("qaCommentFile", input.qaCommentFile);
  if (input.rpfFile) formData.append("rpfFile", input.rpfFile);
  return api
    .post(`${ROOT}/assignments/${assignmentId}/submit`, formData)
    .then((response) => response.data);
};

export const uploadQualitySeniorReviewRpf = (assignmentId, file) => {
  const formData = new FormData();
  formData.append("file", file);
  return api
    .post(`${ROOT}/assignments/${assignmentId}/senior-review/rpf`, formData)
    .then((response) => response.data);
};

export const uploadQualityManagerReviewRpf = (assignmentId, file) => {
  const formData = new FormData();
  formData.append("file", file);
  return api
    .post(`${ROOT}/assignments/${assignmentId}/manager-review/rpf`, formData)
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

export const pauseQualityTask = (taskId, reason) =>
  api.post(`${ROOT}/tasks/${taskId}/pause`, { reason }).then((response) => response.data);

export const resumeQualityTask = (taskId) =>
  api.post(`${ROOT}/tasks/${taskId}/resume`).then((response) => response.data);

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

export const saveQualityManagerPoints = (employeeId, input) =>
  api
    .put(`${ROOT}/scores/${employeeId}/manager-points`, input)
    .then((response) => response.data);
