import { Router } from "express";
import multer from "multer";
import {
  assignQualityFile,
  claimQualityRectification,
  createQualityIssue,
  createQualityTask,
  downloadQualityAuditFile,
  downloadQualityRectification,
  downloadQualityCampaignHandoff,
  downloadQualityCampaignWorkbook,
  getQualityAuditFileRows,
  downloadQualityFile,
  finalizeQualityScore,
  saveQualityManagerPoints,
  createQualityFeedbackEntry,
  getQualityFileRows,
  getQualityFeedbackOptions,
  getQualityOverview,
  getQualityScores,
  getQualitySettings,
  getQualityNewsletterHandoffRows,
  downloadQualityNewsletterHandoffFile,
  listEmailMarketingRecipients,
  listQualityNewsletterHandoffs,
  listQualityRectifications,
  listQualityCampaignHandoffs,
  listQualityCampaignManagers,
  listQualityCampaignGroups,
  listQualityAssignments,
  listQualityFiles,
  listQualityFeedback,
  listQualityIssues,
  listQualityTasks,
  listQualityUsers,
  pauseQualityTask,
  qualityAccess,
  qualityCampaignAssignmentAccess,
  qualityCampaignMetadataAccess,
  qualityManagerAccess,
  pauseQualityAssignment,
  pauseQualitySeniorReview,
  requestQualityExtension,
  resumeQualityAssignment,
  resumeQualitySeniorReview,
  reviewQualityAssignment,
  reviewQualitySeniorAssignment,
  sendQualityNewsletterHandoff,
  uploadAndAssignNewsletter,
  generateNewsletterWorkbook,
  reviewQualityExtension,
  reviewQualityIssue,
  reviewQualityFeedbackEntry,
  reviewQualityTask,
  reviewQualityRectification,
  reanalyzeQualityRectification,
  createQualityCampaignFromHandoff,
  resumeQualityTask,
  startQualityAssignment,
  startQualitySeniorReview,
  renameQualityCampaign,
  revokeQualityCampaignAssignment,
  startQualityTask,
  submitQualityAssignment,
  uploadQualityManagerReviewRpf,
  uploadQualitySeniorReviewRpf,
  submitQualityTask,
  saveQualityFeedbackTracker,
  updateQualitySettings,
  uploadQualityFile,
  uploadQualityRectification,
  uploadQualityRectificationReview,
  uploadQualityCampaignHandoff,
  getQualityCampaignHandoffRows,
} from "../controllers/qualityManagement.controller.js";

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (req, file, callback) => {
    if (!/\.(xlsx|xls)$/i.test(file.originalname)) {
      return callback(new Error("Upload an .xlsx or .xls workbook."));
    }
    callback(null, true);
  },
});

const isOperationUser = (user) =>
  String(user?.department || "").trim().toLowerCase() === "operation";

const isSmeUser = (user) =>
  String(user?.designation || "").trim().toLowerCase() ===
  "subject matter expert (sme)";

router.use((req, res, next) => {
  if (
    String(req.user?.department || "").trim().toLowerCase() === "operation" &&
    req.path.startsWith("/feedback/resource")
  ) {
    return next();
  }
  if (
    isOperationUser(req.user) &&
    req.path.startsWith("/rectifications")
  ) {
    return next();
  }
  if (
    isOperationUser(req.user) &&
    (
      req.path.startsWith("/campaign-handoffs") ||
      req.path.startsWith("/campaign-handoff-managers") ||
      req.path.startsWith("/campaign-groups")
    )
  ) {
    return next();
  }
  if (
    isSmeUser(req.user) &&
    (
      req.path.startsWith("/campaign-handoffs") ||
      req.path.startsWith("/campaign-handoff-managers") ||
      req.path.startsWith("/campaign-groups") ||
      /^\/files\/[^/]+\/rename$/.test(req.path)
    )
  ) {
    return next();
  }
  if (
    req.user?.designation === "Email Marketing Executive" &&
    req.path.startsWith("/newsletter-handoffs")
  ) {
    return next();
  }
  return qualityAccess(req, res, next);
});
router.get("/overview", getQualityOverview);
router.get("/users", qualityAccess, listQualityUsers);
router.get("/email-marketing-users", qualityAccess, listEmailMarketingRecipients);
router.get("/feedback", listQualityFeedback);
router.get("/feedback/resource", listQualityFeedback);
router.get("/campaign-handoff-managers", listQualityCampaignManagers);
router.get("/campaign-groups", listQualityCampaignGroups);
router.get("/campaign-handoffs", listQualityCampaignHandoffs);
router.post(
  "/campaign-handoffs",
  upload.single("file"),
  uploadQualityCampaignHandoff,
);
router.get(
  "/campaign-handoffs/:handoffId/rows",
  getQualityCampaignHandoffRows,
);
router.get(
  "/campaign-handoffs/:handoffId/download",
  downloadQualityCampaignHandoff,
);
router.post(
  "/campaign-handoffs/:handoffId/create-campaign",
  createQualityCampaignFromHandoff,
);
router.get("/rectifications", listQualityRectifications);
router.post(
  "/rectifications",
  upload.single("file"),
  uploadQualityRectification,
);
router.post(
  "/rectifications/:rectificationId/review-upload",
  upload.single("file"),
  uploadQualityRectificationReview,
);
router.get(
  "/rectifications/:rectificationId/download",
  downloadQualityRectification,
);
router.post(
  "/rectifications/:rectificationId/reanalyze",
  reanalyzeQualityRectification,
);
router.post(
  "/rectifications/:rectificationId/work",
  claimQualityRectification,
);
router.post(
  "/rectifications/:rectificationId/review",
  reviewQualityRectification,
);
router.get("/feedback/options", qualityAccess, getQualityFeedbackOptions);
router.put("/feedback", qualityManagerAccess, saveQualityFeedbackTracker);
router.post("/feedback/:trackerId/entries", createQualityFeedbackEntry);
router.post("/feedback/entries", createQualityFeedbackEntry);
router.post(
  "/feedback/entries/:entryId/review",
  qualityManagerAccess,
  reviewQualityFeedbackEntry,
);
router.get("/files", listQualityFiles);
router.get("/files/:fileId/rows", getQualityFileRows);
router.get("/files/:fileId/download", downloadQualityCampaignWorkbook);
router.post("/files", qualityCampaignAssignmentAccess, upload.single("file"), uploadQualityFile);
router.put("/files/:fileId/rename", qualityCampaignMetadataAccess, renameQualityCampaign);
router.post("/files/:fileId/assign", qualityCampaignAssignmentAccess, assignQualityFile);
router.get("/assignments", listQualityAssignments);
router.post(
  "/assignments/:assignmentId/revoke",
  qualityCampaignAssignmentAccess,
  revokeQualityCampaignAssignment,
);
router.get("/assignments/:assignmentId/download", downloadQualityFile);
router.get(
  "/assignments/:assignmentId/audit-file",
  downloadQualityAuditFile,
);
router.post("/assignments/:assignmentId/start", startQualityAssignment);
router.post("/assignments/:assignmentId/pause", pauseQualityAssignment);
router.post("/assignments/:assignmentId/resume", resumeQualityAssignment);
router.post(
  "/assignments/:assignmentId/senior-review/start",
  startQualitySeniorReview,
);
router.post(
  "/assignments/:assignmentId/senior-review/pause",
  pauseQualitySeniorReview,
);
router.post(
  "/assignments/:assignmentId/senior-review/resume",
  resumeQualitySeniorReview,
);
router.post(
  "/assignments/:assignmentId/submit",
  upload.fields([
    { name: "qaCommentFile", maxCount: 1 },
    { name: "rpfFile", maxCount: 1 },
  ]),
  submitQualityAssignment,
);
router.post(
  "/assignments/:assignmentId/senior-review/rpf",
  upload.single("file"),
  uploadQualitySeniorReviewRpf,
);
router.post(
  "/assignments/:assignmentId/manager-review/rpf",
  qualityManagerAccess,
  upload.single("file"),
  uploadQualityManagerReviewRpf,
);
router.get(
  "/assignments/:assignmentId/audit-file/rows",
  getQualityAuditFileRows,
);
router.post("/assignments/:assignmentId/review", qualityManagerAccess, reviewQualityAssignment);
router.post("/assignments/:assignmentId/senior-review", reviewQualitySeniorAssignment);
router.post("/assignments/:assignmentId/newsletter-handoff", sendQualityNewsletterHandoff);
router.get("/newsletter-handoffs", listQualityNewsletterHandoffs);
router.post("/newsletter-handoffs/generate", generateNewsletterWorkbook);
router.post(
  "/newsletter-handoffs",
  upload.single("file"),
  uploadAndAssignNewsletter,
);
router.get(
  "/newsletter-handoffs/:handoffId/rows",
  getQualityNewsletterHandoffRows,
);
router.get(
  "/newsletter-handoffs/:handoffId/download",
  downloadQualityNewsletterHandoffFile,
);
router.post("/assignments/:assignmentId/extensions", requestQualityExtension);
router.post(
  "/assignments/:assignmentId/extensions/:extensionId/review",
  qualityManagerAccess,
  reviewQualityExtension,
);
router.get("/tasks", listQualityTasks);
router.post("/tasks", createQualityTask);
router.post("/tasks/:taskId/start", startQualityTask);
router.post("/tasks/:taskId/pause", pauseQualityTask);
router.post("/tasks/:taskId/resume", resumeQualityTask);
router.post("/tasks/:taskId/submit", submitQualityTask);
router.post("/tasks/:taskId/review", reviewQualityTask);
router.get("/issues", listQualityIssues);
router.post("/issues", qualityManagerAccess, createQualityIssue);
router.post("/issues/:issueId/review", qualityManagerAccess, reviewQualityIssue);
router.get("/settings", getQualitySettings);
router.put("/settings", qualityManagerAccess, updateQualitySettings);
router.get("/scores", getQualityScores);
router.post("/scores/:employeeId/finalize", qualityManagerAccess, finalizeQualityScore);
router.put(
  "/scores/:employeeId/manager-points",
  qualityManagerAccess,
  saveQualityManagerPoints,
);

export default router;
