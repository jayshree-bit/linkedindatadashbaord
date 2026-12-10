import mongoose from "mongoose";

const productivityMonthlyApprovalSchema = new mongoose.Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true, min: 2000, max: 2100 },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    managerPoints: { type: Number, default: 0, min: 0 },
    learningPoints: { type: Number, default: 0, min: 0, max: 100 },
    absentDays: { type: Number, required: true, min: 0 },
    attendancePoint: { type: Number, required: true, min: 0, max: 1 },
    convertedProductivity: { type: Number, required: true, min: 0 },
    uploads: {
      cdqa: { type: Number, required: true, min: 0 },
      cd: { type: Number, required: true, min: 0 },
      abm: { type: Number, required: true, min: 0 },
    },
    conversions: {
      cdqa: { type: Number, required: true, min: 0 },
      cd: { type: Number, required: true, min: 0 },
      abm: { type: Number, required: true, min: 0 },
    },
  },
  { timestamps: true },
);

productivityMonthlyApprovalSchema.index(
  { employeeId: 1, year: 1, month: 1 },
  { unique: true },
);

export default mongoose.model(
  "ProductivityMonthlyApproval",
  productivityMonthlyApprovalSchema,
);
