import mongoose from "mongoose";

const qualityCampaignHandoffSchema = new mongoose.Schema(
  {
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    month: { type: Number, min: 1, max: 12, required: true },
    year: { type: Number, min: 2000, max: 2100, required: true },
    campaignName: { type: String, default: "", trim: true },
    campaignId: { type: String, default: "", trim: true },
    campaignType: {
      type: String,
      enum: ["database", "day-to-day", "lead-generation"],
      default: null,
    },
    campaignKind: {
      type: String,
      enum: ["CD", "CDQA", "Calling File", "Webinar", "Whitepaper", "MQL", "HQL", "SQL/BANT"],
      default: null,
    },
    originalName: { type: String, required: true, trim: true },
    storageKey: { type: String, required: true, unique: true },
    size: { type: Number, min: 0, required: true },
    leadCount: { type: Number, min: 0, required: true },
    columnNames: { type: [String], default: [] },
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
    uploadedAt: { type: Date, default: Date.now, required: true },
    onTime: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ["pending", "created"],
      default: "pending",
      index: true,
    },
    createdFileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "QualityFile",
      default: null,
    },
    createdAtByManager: { type: Date, default: null },
  },
  { timestamps: true },
);

qualityCampaignHandoffSchema.index({ uploadedBy: 1, month: 1, year: 1 });
qualityCampaignHandoffSchema.index({ assignedTo: 1, status: 1 });

export default mongoose.model(
  "QualityCampaignHandoff",
  qualityCampaignHandoffSchema,
);
