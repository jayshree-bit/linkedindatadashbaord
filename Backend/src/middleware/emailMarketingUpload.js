import crypto from "node:crypto";
import fs from "node:fs";
import multer from "multer";
import path from "node:path";
import { isEmailMarketingDesignation } from "../utils/emailMarketing.js";

export const EMAIL_MARKETING_EVIDENCE_DIRECTORY = path.resolve(
  "uploads/email-marketing-evidence",
);
fs.mkdirSync(EMAIL_MARKETING_EVIDENCE_DIRECTORY, { recursive: true });

const evidenceCategories = new Set([
  "HTML Testing on V-Mail",
  "File Corrections & Updates",
  "Content Creation & Optimization",
  "Client Content & Updates",
]);
const imageExtensions = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif"]);
const documentExtensions = new Set([".pdf", ".doc", ".docx", ".txt", ".rtf"]);

const promotionWorkbookUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    if (![".xlsx", ".xls"].includes(extension)) {
      return callback(new Error("Promotion workbooks must be .xlsx or .xls files."));
    }
    return callback(null, true);
  },
});

const evidenceUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, callback) => {
    if (!evidenceCategories.has(req.body?.category)) {
      return callback(new Error("Select a valid Email Marketing activity category."));
    }
    const extension = path.extname(file.originalname).toLowerCase();
    const isImageCategory = [
      "HTML Testing on V-Mail",
      "File Corrections & Updates",
    ].includes(req.body.category);
    const allowed = isImageCategory
      ? imageExtensions.has(extension) && file.mimetype.startsWith("image/")
      : documentExtensions.has(extension) &&
        (file.mimetype.startsWith("application/") ||
          file.mimetype.startsWith("text/"));
    if (!allowed) {
      return callback(
        new Error(
          isImageCategory
            ? "Upload a JPG, PNG, WEBP, or GIF image for this activity."
            : "Upload a PDF, Word, TXT, or RTF document for this activity.",
        ),
      );
    }
    return callback(null, true);
  },
});

const handleUpload = (upload, field) => (req, res, next) => {
  upload.single(field)(req, res, (error) => {
    if (error?.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({
        message: "Email Marketing uploads must be 20 MB or smaller.",
      });
    }
    if (error) {
      error.status = 400;
      return next(error);
    }
    return next();
  });
};

export const uploadEmailPromotionWorkbook = handleUpload(
  promotionWorkbookUpload,
  "file",
);

export const uploadEmailMarketingEvidence = (req, res, next) => {
  if (!isEmailMarketingDesignation(req.user?.designation)) {
    return res.status(403).json({
      message: "Only Email Marketing employees can upload activity evidence.",
    });
  }
  return handleUpload(evidenceUpload, "file")(req, res, next);
};

export const createEvidenceStorageKey = () => crypto.randomUUID();
