import mongoose from "mongoose";

const missedFeedbackTierSchema = new mongoose.Schema(
  {
    maxMissed: { type: Number, min: 0, default: null },
    points: { type: Number, min: 0, required: true },
  },
  { _id: false },
);

const scoringSnapshotSchema = new mongoose.Schema(
  {
    maxPoints: { type: Number, min: 0, default: 10 },
    requiredPerResource: { type: Number, min: 1, default: 2 },
    firstHalfThroughDay: { type: Number, min: 1, max: 30, default: 15 },
    incorrectPenalty: { type: Number, min: 0, default: 2 },
    missedFeedbackTiers: { type: [missedFeedbackTierSchema], default: [] },
  },
  { _id: false },
);

const qualityFeedbackTrackerSchema = new mongoose.Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    managerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    month: { type: Number, min: 1, max: 12, required: true },
    year: { type: Number, min: 2000, max: 2100, required: true },
    assignedRaIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    scoringSnapshot: { type: scoringSnapshotSchema, required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

qualityFeedbackTrackerSchema.index(
  { employeeId: 1, month: 1, year: 1 },
  { unique: true },
);

export default mongoose.model("QualityFeedbackTracker", qualityFeedbackTrackerSchema);
