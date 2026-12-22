import mongoose from "mongoose";

const qualityFileSchema = new mongoose.Schema(
  {
    campaignName: { type: String, required: true, trim: true },
    campaignKey: { type: String, required: true, trim: true, lowercase: true },
    campaignId: {
      type: String,
      trim: true,
      index: true,
      default: null,
    },
    campaignDate: { type: Date, default: null },
    campaignType: {
      type: String,
      enum: ["database", "day-to-day", "lead-generation"],
      required: true,
    },
    campaignKind: {
      type: String,
      enum: ["CD", "CDQA", "Calling File", "Webinar", "Whitepaper", "MQL", "HQL", "SQL/BANT"],
      required: true,
    },
    campaignKinds: {
      type: [String],
      enum: ["CD", "CDQA", "Calling File", "Webinar", "Whitepaper", "MQL", "HQL", "SQL/BANT"],
      default: [],
    },
    priority: {
      type: String,
      enum: ["normal", "high", "urgent"],
      default: "normal",
    },
    originalName: { type: String, required: true },
    storageKey: { type: String, required: true, unique: true },
    contentHash: { type: String, required: true },
    size: { type: Number, required: true },
    leadCount: { type: Number, min: 0, required: true },
    columnNames: { type: [String], default: [] },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    primaryAssignmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "QualityAssignment",
      default: null,
    },
    status: {
      type: String,
      enum: [
        "unassigned",
        "assigned",
        "in_progress",
        "submitted",
        "senior_review",
        "manager_review",
        "rework",
        "approved",
        "cancelled",
      ],
      default: "unassigned",
      index: true,
    },
    managerNotes: { type: String, default: "" },
  },
  { timestamps: true },
);

qualityFileSchema.index({ campaignKey: 1, contentHash: 1 }, { unique: true });
qualityFileSchema.index({ createdAt: -1 });

export default mongoose.model("QualityFile", qualityFileSchema);
