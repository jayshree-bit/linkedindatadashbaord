import mongoose from "mongoose";

const emailMarketingEvidenceSchema = new mongoose.Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    employeeName: { type: String, trim: true, required: true },
    employeeCode: { type: String, trim: true, default: "" },
    taskDate: { type: Date, required: true },
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true, min: 2000, max: 2100 },
    category: {
      type: String,
      enum: [
        "HTML Testing on V-Mail",
        "File Corrections & Updates",
        "Content Creation & Optimization",
        "Client Content & Updates",
      ],
      required: true,
    },
    file: {
      storageKey: {
        type: String,
        required: true,
        match: /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i,
      },
      fileName: { type: String, trim: true, required: true, maxlength: 255 },
      mimeType: { type: String, trim: true, required: true },
      size: { type: Number, required: true, min: 1, max: 20 * 1024 * 1024 },
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: true },
);

emailMarketingEvidenceSchema.index({ employeeId: 1, year: 1, month: 1, taskDate: 1 });

export default mongoose.model(
  "EmailMarketingEvidence",
  emailMarketingEvidenceSchema,
);
