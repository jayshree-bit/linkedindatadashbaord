import mongoose from "mongoose";

const recordEditSchema = new mongoose.Schema(
  {
    editedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    editedByName: { type: String, trim: true, required: true },
    editedAt: { type: Date, required: true },
    changedFields: { type: [String], required: true },
  },
  { _id: false },
);

const abmSchema = new mongoose.Schema(
  {
    companyName: { type: String, trim: true, default: "" },
    companyNameKey: { type: String, trim: true, lowercase: true, default: "" },
    domain: { type: String, trim: true, lowercase: true, default: "" },
    domainKey: { type: String, trim: true, lowercase: true, default: "" },
    disposition: { type: String, trim: true, required: true },
    employeeCode: { type: String, trim: true, required: true },
    employeeName: { type: String, trim: true, required: true },
    date: { type: Date, default: null },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    uploadedByName: { type: String, trim: true, required: true },
    recordEditHistory: { type: [recordEditSchema], default: [] },
  },
  { timestamps: true },
);

abmSchema.index({ createdAt: -1, _id: -1 });
abmSchema.index({ uploadedBy: 1, createdAt: 1 });
abmSchema.index({ uploadedByName: 1, createdAt: 1 });
abmSchema.index({ employeeCode: 1, createdAt: 1 });
abmSchema.index({ companyNameKey: 1 });
abmSchema.index({ domainKey: 1 });

export default mongoose.model("Abm", abmSchema);
