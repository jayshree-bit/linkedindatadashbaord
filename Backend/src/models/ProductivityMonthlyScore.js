import mongoose from "mongoose";

const productivityMonthlyScoreSchema = new mongoose.Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    employeeName: { type: String, trim: true, required: true },
    employeeCode: { type: String, trim: true, default: "" },
    department: { type: String, trim: true, default: "" },
    designation: { type: String, trim: true, default: "" },
    dateOfJoining: { type: Date, default: null },
    tenureYears: { type: Number, default: null, min: 0 },
    tenureMonths: { type: Number, default: null, min: 0, max: 11 },
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true, min: 2000, max: 2100 },
    monthlyTarget: { type: Number, default: null, min: 0 },
    dailyTarget: { type: Number, default: null, min: 0 },
    netDays: { type: Number, default: null, min: 0 },
    cdqaCount: { type: Number, required: true, min: 0 },
    convertedProductivity: { type: Number, default: null, min: 0 },
    productivityPercentage: { type: Number, default: null, min: 0 },
    productivityPoints: { type: Number, required: true, min: 0 },
    qualityPercentage: { type: Number, default: 0, min: 0, max: 100 },
    qualityPoints: { type: Number, default: 0, min: 0 },
    totalWorkingDays: { type: Number, required: true, min: 0 },
    presentDays: { type: Number, required: true, min: 0 },
    absentDays: { type: Number, required: true, min: 0 },
    paidLeaveDays: { type: Number, default: null, min: 0 },
    unpaidLeaveDays: { type: Number, default: null, min: 0 },
    lateCount: { type: Number, default: null, min: 0 },
    attendancePercentage: { type: Number, default: null, min: 0, max: 100 },
    attendancePoints: { type: Number, default: 0, min: 0 },
    attendanceApproved: { type: Boolean, default: false },
    attendanceApprovalStatus: { type: String, default: "Pending approval" },
    managerPoints: { type: Number, default: 0, min: 0 },
    managerPointsUpdatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    managerPointsUpdatedAt: { type: Date, default: null },
    totalScore: { type: Number, required: true, min: 0 },
    isFinalized: { type: Boolean, default: false },
    finalizedAt: { type: Date, default: null },
    finalizedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    archivedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

productivityMonthlyScoreSchema.index(
  { employeeId: 1, month: 1, year: 1 },
  { unique: true },
);

export default mongoose.model(
  "ProductivityMonthlyScore",
  productivityMonthlyScoreSchema,
);
