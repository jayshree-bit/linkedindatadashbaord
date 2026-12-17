import mongoose from "mongoose";

const rectificationChangeSchema = new mongoose.Schema(
  {
    fileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "QualityFile",
      required: true,
    },
    campaignName: { type: String, required: true, trim: true },
    sourceRowIndex: { type: Number, min: 0, required: true },
    sourceColumnIndex: { type: Number, min: 0, required: true },
    columnName: { type: String, required: true, trim: true },
    employeeCode: { type: String, default: "" },
    employeeName: { type: String, default: "" },
    leadEmailAddress: { type: String, default: "" },
    linkedInProfileLink: { type: String, default: "" },
    before: { type: mongoose.Schema.Types.Mixed, default: "" },
    after: { type: mongoose.Schema.Types.Mixed, default: "" },
  },
  { timestamps: false },
);

const unmatchedRectificationRowSchema = new mongoose.Schema(
  {
    rowNumber: { type: Number, min: 2, required: true },
    campaignName: { type: String, default: "" },
    employeeCode: { type: String, default: "" },
    employeeName: { type: String, default: "" },
    emailAddress: { type: String, default: "" },
    linkedInProfileLink: { type: String, default: "" },
    reason: { type: String, required: true },
  },
  { timestamps: false },
);

const qualityRectificationSchema = new mongoose.Schema(
  {
    month: { type: Number, min: 1, max: 12, required: true },
    year: { type: Number, min: 2000, max: 2100, required: true },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    originalName: { type: String, required: true },
    storageKey: { type: String, required: true, unique: true },
    size: { type: Number, min: 0, required: true },
    status: {
      type: String,
      enum: ["pending", "in_review", "applied", "rejected"],
      default: "pending",
      index: true,
    },
    workingBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    workStartedAt: { type: Date, default: null },
    changes: { type: [rectificationChangeSchema], default: [] },
    unmatchedRows: { type: [unmatchedRectificationRowSchema], default: [] },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reviewedAt: { type: Date, default: null },
    reviewNote: { type: String, default: "" },
    appliedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

qualityRectificationSchema.index({ month: 1, year: 1, status: 1 });

export default mongoose.model("QualityRectification", qualityRectificationSchema);
