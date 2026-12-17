import mongoose from "mongoose";

const qualityMonthlyScoreSchema = new mongoose.Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    month: { type: Number, min: 1, max: 12, required: true },
    year: { type: Number, min: 2000, required: true },
    designation: { type: String, required: true },
    metrics: { type: mongoose.Schema.Types.Mixed, required: true },
    formulaSnapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    kpiPoints: { type: Number, required: true },
    incentivePoints: { type: Number, required: true },
    incentiveAmount: { type: Number, default: 0 },
    scoringVersion: { type: Number, default: 1, min: 1 },
    managerPoints: { type: Number, default: 0, min: 0, max: 5 },
    learningPercentage: { type: Number, default: 100, min: 0, max: 100 },
    teamSatisfactionPercentage: { type: Number, default: 0, min: 0, max: 100 },
    engagementActivitiesPercentage: { type: Number, default: 0, min: 0, max: 100 },
    reportingQualityChecklist: {
      clarityOfComments: { type: Boolean, default: false },
      properRca: { type: Boolean, default: false },
      completenessOfFields: { type: Boolean, default: false },
      correctErrorCategorization: { type: Boolean, default: false },
    },
    qualityOperationalImpactReviewed: { type: Boolean, default: false },
    managerPoints: { type: Number, default: 0, min: 0, max: 5 },
    finalized: { type: Boolean, default: false, index: true },
    finalizedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    finalizedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

qualityMonthlyScoreSchema.index({ employeeId: 1, month: 1, year: 1 }, { unique: true });

export default mongoose.model("QualityMonthlyScore", qualityMonthlyScoreSchema);
