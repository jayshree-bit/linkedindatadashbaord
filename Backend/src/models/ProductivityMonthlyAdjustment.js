import mongoose from "mongoose";

const productivityMonthlyAdjustmentSchema = new mongoose.Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true, min: 2000, max: 2100 },
    adjustmentCount: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isInteger,
    },
    remark: { type: String, trim: true, required: true, maxlength: 1000 },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reviewedAt: { type: Date, default: null },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: true },
);

productivityMonthlyAdjustmentSchema.index(
  { employeeId: 1, month: 1, year: 1 },
  { unique: true },
);

export default mongoose.model(
  "ProductivityMonthlyAdjustment",
  productivityMonthlyAdjustmentSchema,
);
