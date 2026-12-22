import mongoose from "mongoose";

const extensionSchema = new mongoose.Schema(
  {
    reason: { type: String, required: true, trim: true },
    requestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    requestedAt: { type: Date, default: Date.now },
    requestedHours: { type: Number, min: 0.25, required: true },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
    },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    reviewedAt: Date,
    reviewNote: { type: String, default: "" },
    approvedHours: { type: Number, min: 0 },
  },
  { timestamps: false },
);

const auditFileUploadSchema = new mongoose.Schema(
  {
    fileType: {
      type: String,
      enum: ["qa-comment", "rpf", "senior-rpf", "manager-rpf", "legacy"],
      default: "legacy",
    },
    storageKey: { type: String, required: true },
    originalName: { type: String, required: true, trim: true },
    size: { type: Number, min: 0, required: true },
    uploadedAt: { type: Date, default: Date.now, required: true },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: false },
);

const pauseHistorySchema = new mongoose.Schema(
  {
    reason: { type: String, required: true, trim: true },
    pausedAt: { type: Date, required: true },
    pausedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    resumedAt: { type: Date, default: null },
    resumedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: false },
);

const qualityAssignmentSchema = new mongoose.Schema(
  {
    fileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "QualityFile",
      required: true,
      index: true,
    },
    leadRowIndices: { type: [Number], default: undefined },
    revokedLeadRowIndices: { type: [Number], default: undefined },
    assignedLeadCount: { type: Number, min: 0, default: null },
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    seniorReviewerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      index: true,
    },
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    assignedAt: { type: Date, default: Date.now, required: true },
    tatHours: { type: Number, min: 0, required: true },
    shiftStartTime: { type: String, default: "18:30" },
    shiftEndTime: { type: String, default: "03:30" },
    crossCheckHours: { type: Number, min: 0, default: null },
    managerReviewMinutes: { type: Number, min: 0, default: null },
    dueAt: { type: Date, default: null },
    downloadedAt: { type: Date, default: null },
    lastDownloadedAt: { type: Date, default: null },
    lastDownloadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    downloadCount: { type: Number, default: 0, min: 0 },
    auditFileUploads: { type: [auditFileUploadSchema], default: [] },
    auditStartedAt: { type: Date, default: null },
    seniorReviewDownloadedAt: { type: Date, default: null },
    seniorReviewStartedAt: { type: Date, default: null },
    seniorReviewDueAt: { type: Date, default: null },
    seniorReviewStatus: {
      type: String,
      enum: ["not_started", "in_progress", "paused"],
      default: "not_started",
    },
    seniorReviewPauseHistory: { type: [pauseHistorySchema], default: [] },
    managerReviewStartedAt: { type: Date, default: null },
    managerReworkCompletedAt: { type: Date, default: null },
    pauseHistory: { type: [pauseHistorySchema], default: [] },
    submittedAt: { type: Date, default: null },
    seniorReviewedAt: { type: Date, default: null },
    seniorReviewNote: { type: String, default: "" },
    approvedAt: { type: Date, default: null },
    managerReviewDueAt: { type: Date, default: null },
    managerReviewedAt: { type: Date, default: null },
    auditedLeadCount: { type: Number, default: 0, min: 0 },
    errorCount: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: [
        "assigned",
        "in_progress",
        "paused",
        "submitted",
        "senior_review",
        "manager_review",
        "rework",
        "manager_rework",
        "approved",
        "reassigned",
        "cancelled",
      ],
      default: "assigned",
      index: true,
    },
    reviewNote: { type: String, default: "" },
    extensions: { type: [extensionSchema], default: [] },
    activity: [
      {
        event: { type: String, required: true },
        actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        at: { type: Date, default: Date.now },
        note: { type: String, default: "" },
      },
    ],
  },
  { timestamps: true },
);

qualityAssignmentSchema.index({ employeeId: 1, assignedAt: -1 });
qualityAssignmentSchema.index({ status: 1, dueAt: 1 });
qualityAssignmentSchema.index(
  { fileId: 1, leadRowIndices: 1 },
  { unique: true, partialFilterExpression: { leadRowIndices: { $exists: true } } },
);

export default mongoose.model("QualityAssignment", qualityAssignmentSchema);
