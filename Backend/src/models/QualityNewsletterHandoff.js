import mongoose from "mongoose";

const qualityNewsletterHandoffSchema = new mongoose.Schema(
  {
    assignmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "QualityAssignment",
      index: true,
    },
    fileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "QualityFile",
      index: true,
    },
    title: { type: String, default: "", trim: true },
    month: { type: Number, min: 1, max: 12, index: true },
    year: { type: Number, min: 2000, max: 2100, index: true },
    leadCount: { type: Number, default: 0, min: 0 },
    columnNames: { type: [String], default: [] },
    recipientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    sentBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    campaignName: { type: String, default: "", trim: true },
    originalName: { type: String, required: true, trim: true },
    storageKey: { type: String, required: true },
    sentAt: { type: Date, default: Date.now, required: true },
    downloadedAt: { type: Date, default: null },
    lastDownloadedAt: { type: Date, default: null },
    downloadCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

qualityNewsletterHandoffSchema.index({ recipientId: 1, sentAt: -1 });

export default mongoose.model(
  "QualityNewsletterHandoff",
  qualityNewsletterHandoffSchema,
);
