import mongoose from "mongoose";

const qualityFeedbackEntrySchema = new mongoose.Schema(
  {
    trackerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "QualityFeedbackTracker",
      required: true,
      index: true,
    },
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    resourceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    fileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "QualityFile",
      default: null,
      index: true,
    },
    month: { type: Number, min: 1, max: 12, required: true },
    year: { type: Number, min: 2000, max: 2100, required: true },
    feedbackDate: { type: Date, required: true },
    cycle: { type: String, enum: ["first_half", "second_half"], required: true },
    feedback: { type: String, trim: true, required: true },
    communicatedVerbally: { type: Boolean, default: true },
    documentedByEmail: { type: Boolean, default: true },
    reviewStatus: {
      type: String,
      enum: ["pending", "correct", "incorrect"],
      default: "pending",
      index: true,
    },
    reviewNote: { type: String, default: "" },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

qualityFeedbackEntrySchema.index({ trackerId: 1, feedbackDate: 1 });

export default mongoose.model("QualityFeedbackEntry", qualityFeedbackEntrySchema);
