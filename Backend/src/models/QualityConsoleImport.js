import mongoose from "mongoose";

const qualityConsoleImportSchema = new mongoose.Schema(
  {
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    uploadedByName: { type: String, trim: true, required: true },
    fileName: { type: String, trim: true, required: true },
    originalFileKey: { type: String, trim: true, default: "" },
    status: {
      type: String,
      enum: ["processing", "completed", "failed"],
      default: "processing",
    },
    totalRows: { type: Number, default: 0, min: 0 },
    cdqaRows: { type: Number, default: 0, min: 0 },
    cdRows: { type: Number, default: 0, min: 0 },
    updatedCount: { type: Number, default: 0, min: 0 },
    cdqaUpdated: { type: Number, default: 0, min: 0 },
    cdUpdated: { type: Number, default: 0, min: 0 },
    notFoundCount: { type: Number, default: 0, min: 0 },
    mismatchCount: { type: Number, default: 0, min: 0 },
    duplicateCount: { type: Number, default: 0, min: 0 },
    invalidCount: { type: Number, default: 0, min: 0 },
    failedCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

qualityConsoleImportSchema.index({ createdAt: -1 });

export default mongoose.model(
  "QualityConsoleImport",
  qualityConsoleImportSchema,
);
