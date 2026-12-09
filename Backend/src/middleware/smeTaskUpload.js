import crypto from "node:crypto";
import fs from "node:fs";
import multer from "multer";
import path from "node:path";
import { isSmeDesignation } from "../utils/smeKpi.js";

export const SME_TASK_UPLOAD_DIRECTORY = path.resolve("uploads/sme-tasks");
fs.mkdirSync(SME_TASK_UPLOAD_DIRECTORY, { recursive: true });

const taskDocumentUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) => {
      callback(null, SME_TASK_UPLOAD_DIRECTORY);
    },
    filename: (_req, _file, callback) => {
      callback(null, crypto.randomUUID());
    },
  }),
  limits: { fileSize: 20 * 1024 * 1024, files: 1 },
});

export const uploadSmeTaskDocument = (req, res, next) => {
  if (!isSmeDesignation(req.user?.designation)) {
    return res.status(403).json({
      message: "Only SME employees can upload task documents.",
    });
  }

  taskDocumentUpload.single("document")(req, res, (error) => {
    if (error?.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({
        message: "Task documents must be 20 MB or smaller.",
      });
    }
    if (error) {
      error.status = 400;
      return next(error);
    }
    return next();
  });
};
