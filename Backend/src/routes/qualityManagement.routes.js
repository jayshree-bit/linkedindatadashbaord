import { Router } from "express";
import multer from "multer";
import {
  assignQualityFile,
  createQualityIssue,
  createQualityTask,
  downloadQualityAuditFile,
  downloadQualityFile,
  finalizeQualityScore,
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
  listQualityAssignments,
  listQualityFiles,
  listQualityFeedback,
  listQualityIssues,
  listQualityTasks,
  listQualityUsers,
  qualityAccess,
  qualityManagerAccess,
  pauseQualityAssignment,
  requestQualityExtension,
  resumeQualityAssignment,
  reviewQualityAssignment,
  reviewQualitySeniorAssignment,
  sendQualityNewsletterHandoff,
  uploadAndAssignNewsletter,
  reviewQualityExtension,
  reviewQualityIssue,
  reviewQualityFeedbackEntry,
  reviewQualityTask,
  startQualityAssignment,
  startQualityTask,
  submitQualityAssignment,
  submitQualityTask,
  saveQualityFeedbackTracker,
  updateQualitySettings,
  uploadQualityFile,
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

router.use((req, res, next) => {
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
router.get("/feedback/options", qualityManagerAccess, getQualityFeedbackOptions);
router.put("/feedback", qualityManagerAccess, saveQualityFeedbackTracker);
router.post("/feedback/:trackerId/entries", createQualityFeedbackEntry);
router.post(
  "/feedback/entries/:entryId/review",
  qualityManagerAccess,
  reviewQualityFeedbackEntry,
);
router.get("/files", listQualityFiles);
router.get("/files/:fileId/rows", getQualityFileRows);
router.post("/files", qualityManagerAccess, upload.single("file"), uploadQualityFile);
router.post("/files/:fileId/assign", qualityManagerAccess, assignQualityFile);
router.get("/assignments", listQualityAssignments);
router.get("/assignments/:assignmentId/download", downloadQualityFile);
router.get(
  "/assignments/:assignmentId/audit-file",
  downloadQualityAuditFile,
);
router.post("/assignments/:assignmentId/start", startQualityAssignment);
router.post("/assignments/:assignmentId/pause", pauseQualityAssignment);
router.post("/assignments/:assignmentId/resume", resumeQualityAssignment);
router.post(
  "/assignments/:assignmentId/submit",
  upload.single("auditFile"),
  submitQualityAssignment,
);
router.post("/assignments/:assignmentId/review", qualityManagerAccess, reviewQualityAssignment);
router.post("/assignments/:assignmentId/senior-review", reviewQualitySeniorAssignment);
router.post("/assignments/:assignmentId/newsletter-handoff", sendQualityNewsletterHandoff);
router.get("/newsletter-handoffs", listQualityNewsletterHandoffs);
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
router.post("/tasks/:taskId/submit", submitQualityTask);
router.post("/tasks/:taskId/review", reviewQualityTask);
router.get("/issues", listQualityIssues);
router.post("/issues", qualityManagerAccess, createQualityIssue);
router.post("/issues/:issueId/review", qualityManagerAccess, reviewQualityIssue);
router.get("/settings", getQualitySettings);
router.put("/settings", qualityManagerAccess, updateQualitySettings);
router.get("/scores", getQualityScores);
router.post("/scores/:employeeId/finalize", qualityManagerAccess, finalizeQualityScore);

export default router;
