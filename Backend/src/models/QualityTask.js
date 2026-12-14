import mongoose from "mongoose";

const taskPauseHistorySchema = new mongoose.Schema(
  {
    reason: { type: String, required: true, trim: true },
    pausedAt: { type: Date, required: true },
    pausedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    resumedAt: { type: Date, default: null },
    resumedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: false },
);

const qualityTaskSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    taskType: {
      type: String,
      enum: ["ad-hoc", "cross-check", "database-cross-check"],
      default: "ad-hoc",
    },
    fileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "QualityFile",
      default: null,
      index: true,
    },
    primaryAssignmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "QualityAssignment",
      default: null,
    },
    primaryOwnerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    assignedAt: { type: Date, default: Date.now },
    dueAt: { type: Date, default: null },
    status: {
      type: String,
      enum: ["assigned", "in_progress", "paused", "submitted", "completed", "returned", "cancelled"],
      default: "assigned",
      index: true,
    },
    startedAt: { type: Date, default: null },
    pauseHistory: { type: [taskPauseHistorySchema], default: [] },
    submittedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reviewedAt: { type: Date, default: null },
    auditedLeadCount: { type: Number, min: 0, default: 0 },
    errorCount: { type: Number, min: 0, default: 0 },
    validated: { type: Boolean, default: false },
    reviewNote: { type: String, default: "" },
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

qualityTaskSchema.index({ employeeId: 1, assignedAt: -1 });

export default mongoose.model("QualityTask", qualityTaskSchema);
