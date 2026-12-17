import mongoose from "mongoose";

const qualityIssueSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ["accuracy", "escalation"], required: true },
    escalationType: {
      type: String,
      enum: ["minor", "major", "none"],
      default: "minor",
    },
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    fileId: { type: mongoose.Schema.Types.ObjectId, ref: "QualityFile" },
    assignmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "QualityAssignment",
    },
    taskId: { type: mongoose.Schema.Types.ObjectId, ref: "QualityTask" },
    leadCount: { type: Number, min: 0, default: 0 },
    errorCount: { type: Number, min: 0, default: 0 },
    description: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ["pending", "confirmed", "dismissed"],
      default: "pending",
      index: true,
    },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    reviewedAt: Date,
    reviewNote: { type: String, default: "" },
  },
  { timestamps: true },
);

qualityIssueSchema.index({ type: 1, employeeId: 1, createdAt: -1 });

export default mongoose.model("QualityIssue", qualityIssueSchema);
