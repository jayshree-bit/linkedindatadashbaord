import { Router } from "express";
import multer from "multer";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  uploadEmailMarketingEvidence,
  uploadEmailPromotionWorkbook,
} from "../middleware/emailMarketingUpload.js";
import { uploadSmeTaskDocument } from "../middleware/smeTaskUpload.js";
import * as productivity from "../controllers/productivity.controller.js";

const router = Router();
const attendanceUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});
router.use(authenticate);
router.get("/employees", authorize("productivity", "view"), productivity.employees);
router.get("/overview", authorize("productivity", "view"), productivity.overview);
router.get("/targets", authorize("productivity", "view"), productivity.targets);
router.get("/point-settings", productivity.getProductivityPointSettings);
router.put("/point-settings", productivity.saveProductivityPointSettings);
router.post(
  "/point-settings/preview",
  productivity.previewProductivityPointSettings,
);
router.get(
  "/email-marketing/promotions/template",
  authorize("productivity", "view"),
  productivity.downloadEmailPromotionTemplate,
);
router.get(
  "/email-marketing/promotions",
  authorize("productivity", "view"),
  productivity.getEmailPromotionImports,
);
router.get(
  "/email-marketing/promotions/records",
  authorize("productivity", "view"),
  productivity.getEmailPromotionRecords,
);
router.get(
  "/email-marketing/newsletter-handoffs",
  authorize("productivity", "view"),
  productivity.getQualityNewsletterHandoffs,
);
router.get(
  "/email-marketing/newsletter-handoffs/:handoffId/rows",
  authorize("productivity", "view"),
  productivity.getQualityNewsletterHandoffRows,
);
router.get(
  "/email-marketing/newsletter-handoffs/:handoffId/download",
  authorize("productivity", "view"),
  productivity.downloadQualityNewsletterHandoff,
);
router.post(
  "/email-marketing/promotions",
  authorize("productivity", "view"),
  uploadEmailPromotionWorkbook,
  productivity.uploadEmailPromotionWorkbook,
);
router.get(
  "/email-marketing/evidence",
  authorize("productivity", "view"),
  productivity.getEmailMarketingEvidence,
);
router.get(
  "/email-marketing/evidence/:id/file",
  authorize("productivity", "view"),
  productivity.getEmailMarketingEvidenceFile,
);
router.post(
  "/email-marketing/evidence",
  authorize("productivity", "view"),
  uploadEmailMarketingEvidence,
  productivity.uploadEmailMarketingEvidence,
);
router.post("/targets/bulk", authorize("productivity", "edit"), productivity.createTargetsForAll);
router.post("/targets", authorize("productivity", "edit"), productivity.createTarget);
router.put("/targets/:id", authorize("productivity", "edit"), productivity.updateTarget);
router.delete("/targets/:id", authorize("productivity", "edit"), productivity.deleteTarget);
router.post("/scores/recalculate", authorize("productivity", "view"), productivity.monthlyScores);
router.get("/scores/history", authorize("productivity", "view"), productivity.monthlyScoreHistory);
router.post("/scores/archive", authorize("productivity", "team"), productivity.archiveMonthlyScores);
router.put("/scores/:id/manager-points", authorize("productivity", "team"), productivity.updateMonthlyManagerPoints);
router.get("/sme/team", authorize("productivity", "view"), productivity.getSmeTeam);
router.get("/sme/tasks", authorize("productivity", "view"), productivity.getSmeAdhocTasks);
router.get("/sme/tasks/:id/document", authorize("productivity", "view"), productivity.getSmeAdhocTaskDocument);
router.post(
  "/sme/tasks",
  authorize("productivity", "view"),
  uploadSmeTaskDocument,
  productivity.createSmeAdhocTask,
);
router.put("/sme/tasks/:id", authorize("productivity", "view"), productivity.updateSmeAdhocTask);
router.put("/sme/tasks/:id/review", authorize("productivity", "team"), productivity.reviewSmeAdhocTask);
router.put("/sme/deliveries", authorize("productivity", "team"), productivity.updateSmeDeliveryPoints);
router.get("/adjustments", productivity.monthlyAdjustmentRequests);
router.put("/adjustments", productivity.submitMonthlyAdjustmentRequest);
router.put(
  "/adjustments/:id/review",
  authorize("productivity", "team"),
  productivity.reviewMonthlyAdjustmentRequest,
);
router.get("/reports/monthly", authorize("productivity", "view"), productivity.monthlyReports);
router.get("/reports/yearly", authorize("productivity", "view"), productivity.yearlyReports);
router.post("/reviews/approve", authorize("productivity", "view"), productivity.approveMonthlyReview);
router.get("/reports/attendance/export", authorize("productivity", "view"), productivity.exportAttendance);
router.get("/export/kpi", authorize("productivity", "view"), productivity.exportKpiReport);
router.get("/export/incentive", authorize("productivity", "view"), productivity.exportIncentiveReport);
router.post(
  "/attendance/import",
  authorize("productivity", "team"),
  attendanceUpload.single("file"),
  productivity.importAttendance,
);
router.get("/export", authorize("productivity", "view"), productivity.exportReport);

export default router;
