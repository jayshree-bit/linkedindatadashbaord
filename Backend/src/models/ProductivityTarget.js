import mongoose from "mongoose";

const targetHistorySchema = new mongoose.Schema(
  {
    monthlyTarget: { type: Number, required: true },
    emailPromotionTarget: { type: Number, min: 0 },
    workingDaysExceptPaidLeaves: { type: Number, required: true },
    companyHolidays: { type: Number, required: true },
    netDays: { type: Number, required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    updatedAt: { type: Date, required: true },
  },
  { _id: false },
);

const productivityTargetSchema = new mongoose.Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    employeeName: { type: String, trim: true, required: true },
    employeeCode: { type: String, trim: true, default: "" },
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true, min: 2000, max: 2100 },
    monthlyTarget: { type: Number, required: true, min: 0 },
    emailPromotionTarget: { type: Number, min: 0 },
    workingDaysExceptPaidLeaves: { type: Number, required: true, min: 0 },
    companyHolidays: { type: Number, required: true, min: 0 },
    netDays: { type: Number, required: true, min: 1 },
    dailyTarget: { type: Number, required: true, min: 0 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    changeHistory: { type: [targetHistorySchema], default: [] },
  },
  { timestamps: true },
);

productivityTargetSchema.index(
  { employeeId: 1, month: 1, year: 1 },
  { unique: true },
);

export default mongoose.model("ProductivityTarget", productivityTargetSchema);
