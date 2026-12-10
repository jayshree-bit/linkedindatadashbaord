import mongoose from "mongoose";

const emailPromotionImportSchema = new mongoose.Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    employeeName: { type: String, trim: true, required: true },
    employeeCode: { type: String, trim: true, default: "" },
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true, min: 2000, max: 2100 },
    shiftDate: { type: String, trim: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    columns: { type: [String], default: [] },
    fileName: { type: String, trim: true, required: true, maxlength: 255 },
    fileHash: { type: String, required: true, match: /^[a-f\d]{64}$/i },
    rowCount: { type: Number, required: true, min: 1 },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    uploadedByName: { type: String, trim: true, required: true },
  },
  { timestamps: true },
);

emailPromotionImportSchema.index(
  { employeeId: 1, month: 1, year: 1, fileHash: 1 },
  { unique: true },
);

export default mongoose.model(
  "EmailPromotionImport",
  emailPromotionImportSchema,
);
