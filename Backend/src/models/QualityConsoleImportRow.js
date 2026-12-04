import mongoose from "mongoose";

const qualityConsoleImportRowSchema = new mongoose.Schema(
  {
    importId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "QualityConsoleImport",
      required: true,
    },
    rowNumber: { type: Number, required: true, min: 2 },
    result: {
      type: String,
      enum: ["updated", "notFound", "mismatch", "duplicate", "invalid", "failed"],
      required: true,
    },
    leadType: { type: String, default: "" },
    emailAddress: { type: String, default: "" },
    linkedinProfileLink: { type: String, default: "" },
    reason: { type: String, default: "" },
    changedFields: { type: [String], default: [] },
    source: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: false },
);

qualityConsoleImportRowSchema.index({ importId: 1, result: 1, rowNumber: 1 });

export default mongoose.model(
  "QualityConsoleImportRow",
  qualityConsoleImportRowSchema,
);
