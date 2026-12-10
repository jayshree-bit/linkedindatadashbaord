import mongoose from "mongoose";

const productivityPointSettingSchema = new mongoose.Schema(
  {
    designation: { type: String, trim: true, required: true },
    kpiPoints: { type: mongoose.Schema.Types.Mixed, required: true },
    incentivePoints: { type: mongoose.Schema.Types.Mixed, required: true },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: true },
);

productivityPointSettingSchema.index({ designation: 1 }, { unique: true });

export default mongoose.model(
  "ProductivityPointSetting",
  productivityPointSettingSchema,
);
