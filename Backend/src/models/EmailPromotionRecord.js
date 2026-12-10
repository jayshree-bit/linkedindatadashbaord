import mongoose from "mongoose";

const emailPromotionRecordSchema = new mongoose.Schema(
  {
    importId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "EmailPromotionImport",
      required: true,
    },
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true, min: 2000, max: 2100 },
    shiftDate: { type: String, trim: true, required: true },
    rowNumber: { type: Number, required: true, min: 2 },
    emailAddress: { type: String, trim: true, lowercase: true, required: true },
    values: { type: [String], default: [] },
  },
  { timestamps: true },
);

emailPromotionRecordSchema.index({ importId: 1, rowNumber: 1 }, { unique: true });
emailPromotionRecordSchema.index({ employeeId: 1, month: 1, year: 1, shiftDate: -1 });
emailPromotionRecordSchema.index(
  { employeeId: 1, month: 1, year: 1, emailAddress: 1 },
  { unique: true },
);

export default mongoose.model("EmailPromotionRecord", emailPromotionRecordSchema);
