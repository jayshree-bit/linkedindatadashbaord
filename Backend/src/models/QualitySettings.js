import mongoose from "mongoose";

const tatRuleSchema = new mongoose.Schema(
  {
    campaignType: {
      type: String,
      enum: ["database", "day-to-day", "lead-generation"],
      required: true,
    },
    campaignKind: {
      type: String,
      enum: ["CD", "CDQA", "Calling File", "Webinar", "Whitepaper", "MQL", "HQL", "SQL/BANT"],
      default: null,
    },
    minLeads: { type: Number, min: 1, required: true },
    maxLeads: { type: Number, min: 1, default: null },
    hours: { type: Number, min: 0.25, default: null },
    crossCheckHours: { type: Number, min: 0, default: null },
  },
  { _id: false },
);

const designationSchema = new mongoose.Schema(
  {
    designation: {
      type: String,
      enum: ["Quality Analyst", "Senior Quality Analyst"],
      required: true,
    },
    deliveryPoints: { type: Number, default: 35, min: 0 },
    accuracyPoints: { type: Number, default: 12, min: 0 },
    escalationPoints: { type: Number, default: 12, min: 0 },
    adHocPoints: { type: Number, default: 20, min: 0 },
    auditPoints: { type: Number, default: 20, min: 0 },
    attendancePoints: { type: Number, default: 1, min: 0 },
    kpiDeliveryPoints: { type: Number, min: 0 },
    kpiAccuracyPoints: { type: Number, min: 0 },
    kpiEscalationPoints: { type: Number, min: 0 },
    kpiAdHocPoints: { type: Number, min: 0 },
    kpiQualityOperationalImpactPoints: { type: Number, min: 0 },
    kpiRaFeedbackPoints: { type: Number, min: 0 },
    kpiLearningPoints: { type: Number, min: 0 },
    kpiAttendancePoints: { type: Number, min: 0 },
    kpiManagerPoints: { type: Number, min: 0 },
    kpiErrorRatePoints: { type: Number, min: 0 },
    kpiTeamMoralePoints: { type: Number, min: 0 },
    incentiveDeliveryPoints: { type: Number, min: 0 },
    incentiveAccuracyPoints: { type: Number, min: 0 },
    incentiveEscalationPoints: { type: Number, min: 0 },
    incentiveAdHocPoints: { type: Number, min: 0 },
    incentiveAuditPoints: { type: Number, min: 0 },
    incentiveAttendancePoints: { type: Number, min: 0 },
    monthlyAuditTarget: { type: Number, default: 5000, min: 0 },
    accuracyMethod: {
      type: String,
      enum: ["lead-based", "error-tier"],
      default: "lead-based",
    },
    accuracyTiers: {
      type: [
        {
          errors: { type: Number, min: 0, required: true },
          percentage: { type: Number, min: 0, max: 100, required: true },
        },
      ],
      default: [
        { errors: 0, percentage: 100 },
      ],
    },
    monthlyIncentiveAmount: { type: Number, default: 0, min: 0 },
    incentiveMinimumPoints: { type: Number, default: 0, min: 0, max: 100 },
    minimumTenureMonths: { type: Number, default: 3, min: 3 },
  },
  { _id: false },
);

const missedFeedbackTierSchema = new mongoose.Schema(
  {
    maxMissed: { type: Number, min: 0, default: null },
    points: { type: Number, min: 0, required: true },
  },
  { _id: false },
);

const feedbackScoringSchema = new mongoose.Schema(
  {
    maxPoints: { type: Number, min: 0, default: 10 },
    requiredPerResource: { type: Number, min: 1, default: 2 },
    firstHalfThroughDay: { type: Number, min: 1, max: 30, default: 15 },
    incorrectPenalty: { type: Number, min: 0, default: 2 },
    missedFeedbackTiers: {
      type: [missedFeedbackTierSchema],
      default: [
        { maxMissed: 0, points: 10 },
        { maxMissed: 1, points: 9 },
        { maxMissed: 2, points: 8 },
        { maxMissed: 3, points: 7 },
        { maxMissed: 4, points: 6 },
        { maxMissed: null, points: 0 },
      ],
    },
  },
  { _id: false },
);

const feedbackMappingSchema = new mongoose.Schema(
  {
    qaEmployeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    resourceEmployeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { _id: false },
);

const qualitySettingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: "quality-management", unique: true },
    seniorTATPolicyVersion: { type: Number, default: 0 },
    shiftStartTime: {
      type: String,
      default: "18:30",
      match: /^([01]\d|2[0-3]):[0-5]\d$/,
    },
    shiftEndTime: {
      type: String,
      default: "03:30",
      match: /^([01]\d|2[0-3]):[0-5]\d$/,
    },
    tatRules: {
      type: [tatRuleSchema],
      default: [
        { campaignType: "database", minLeads: 1, maxLeads: 499, hours: 24 },
        { campaignType: "database", minLeads: 500, maxLeads: 3000, hours: 24, crossCheckHours: 2 },
        { campaignType: "database", minLeads: 3001, maxLeads: 10000, hours: 36, crossCheckHours: 3 },
        { campaignType: "database", minLeads: 10001, maxLeads: 15000, hours: 48, crossCheckHours: 3.5 },
        { campaignType: "day-to-day", minLeads: 1, maxLeads: 49, hours: 1 },
        { campaignType: "day-to-day", minLeads: 50, maxLeads: 100, hours: 1.5 },
        { campaignType: "day-to-day", minLeads: 101, maxLeads: 300, hours: 2 },
        { campaignType: "day-to-day", minLeads: 301, maxLeads: 500, hours: 2.5 },
        { campaignType: "day-to-day", minLeads: 501, maxLeads: 800, hours: 3 },
        { campaignType: "day-to-day", minLeads: 801, maxLeads: 1000, hours: 3.5 },
        { campaignType: "day-to-day", minLeads: 1001, maxLeads: 1500, hours: 4 },
        { campaignType: "day-to-day", minLeads: 1501, maxLeads: 2000, hours: 4.5 },
      ],
    },
    managerReviewMinutesUnder50: { type: Number, default: 10, min: 0 },
    feedbackScoring: {
      type: feedbackScoringSchema,
      default: () => ({}),
    },
    feedbackMappings: {
      type: [feedbackMappingSchema],
      default: [],
    },
    feedbackMappingPolicyVersion: { type: Number, default: 0 },
    designations: {
      type: [designationSchema],
      default: [
        { designation: "Quality Analyst" },
        { designation: "Senior Quality Analyst" },
      ],
    },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

export default mongoose.model("QualitySettings", qualitySettingsSchema);
