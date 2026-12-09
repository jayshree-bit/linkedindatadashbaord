import mongoose from "mongoose";

const taskDocumentSchema = new mongoose.Schema(
  {
    storageKey: {
      type: String,
      required: true,
      match: /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i,
    },
    fileName: { type: String, trim: true, required: true, maxlength: 255 },
    size: { type: Number, required: true, min: 0, max: 20 * 1024 * 1024 },
  },
  { _id: false },
);

const smeAdhocTaskSchema = new mongoose.Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    taskDate: { type: Date, required: true },
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true, min: 2000, max: 2100 },
    taskName: { type: String, trim: true, required: true, maxlength: 300 },
    status: { type: String, enum: ["On-time", "Delay"], required: true },
    managerApproved: { type: Boolean, default: false },
    points: { type: Number, default: 0, min: 0, max: 1 },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reviewedAt: { type: Date, default: null },
    document: { type: taskDocumentSchema, default: null },
  },
  { timestamps: true },
);

smeAdhocTaskSchema.index({ employeeId: 1, year: 1, month: 1, taskDate: 1 });

export default mongoose.model("SmeAdhocTask", smeAdhocTaskSchema);
