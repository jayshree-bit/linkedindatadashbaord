import { Router } from "express";
import multer from "multer";
import { authorize } from "../middleware/auth.js";
import {
  downloadQualityConsoleOriginalFile,
  downloadQualityConsoleImportReport,
  downloadQualityConsoleTemplate,
  getQualityConsoleImportHistory,
  getQualityConsoleStatusSummary,
  importQualityConsoleUpload,
  previewQualityConsoleUpload,
} from "../controllers/qualityConsole.controller.js";

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!/\.xlsx?$/i.test(file.originalname)) {
      const error = new Error("Choose an .xlsx or .xls file.");
      error.status = 400;
      return callback(error);
    }
    return callback(null, true);
  },
});
const receiveExcel = (req, res, next) => {
  upload.single("file")(req, res, (error) => {
    if (error) {
      if (!error.status) error.status = 400;
      return next(error);
    }
    return next();
  });
};

router.post(
  "/preview",
  authorize("qualityConsole", "edit"),
  receiveExcel,
  previewQualityConsoleUpload,
);
router.post(
  "/imports",
  authorize("qualityConsole", "edit"),
  receiveExcel,
  importQualityConsoleUpload,
);
router.get(
  "/template",
  authorize("qualityConsole", "edit"),
  downloadQualityConsoleTemplate,
);
router.get(
  "/imports",
  authorize("qualityConsole", "edit"),
  getQualityConsoleImportHistory,
);
router.get(
  "/imports/:importId/original",
  authorize("qualityConsole", "edit"),
  downloadQualityConsoleOriginalFile,
);
router.get(
  "/status-summary",
  authorize("qualityConsole", "view"),
  getQualityConsoleStatusSummary,
);
router.get(
  "/imports/:importId/reports/:type",
  authorize("qualityConsole", "edit"),
  downloadQualityConsoleImportReport,
);

export default router;
