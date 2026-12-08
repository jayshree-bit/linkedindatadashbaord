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

export const createCdqaSchema = ({ requireCallVerified = true } = {}) => {
  const cdqaSchema = new mongoose.Schema(
  {
    employeeCode: { type: String, trim: true, default: "" },
    employeeName: { type: String, trim: true, default: "" },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    uploadedByName: { type: String, trim: true, required: true },
    recordEditHistory: { type: [recordEditSchema], default: [] },
    date: { type: Date, default: null },
    status: { type: String, trim: true, default: "" },
    primaryReason: { type: String, trim: true, default: "" },
    qaComment: { type: String, trim: true, default: "" },
    ebbStatus: { type: String, trim: true, default: "" },
    auditorName: { type: String, trim: true, default: "" },
    auditDate: { type: Date, default: null },
    originalAuditedEmail: { type: String, trim: true, default: "" },
    linkedinLastUpdatedAt: { type: Date, default: null },
    linkedinLastAttemptAt: { type: Date, default: null },
    campaign: { type: String, trim: true, default: "" },

    firstName: { type: String, trim: true, default: "" },
    lastName: { type: String, trim: true, default: "" },
    companyName: { type: String, trim: true, default: "" },
    emailAddress: { type: String, trim: true, lowercase: true, default: "" },

    specificTitle: { type: String, trim: true, default: "" },
    jobLevel: { type: String, trim: true, default: "" },
    jobRole: { type: String, trim: true, default: "" },
    phoneNumber: { type: String, trim: true, default: "" },

    address1: { type: String, trim: true, default: "" },
    address2: { type: String, trim: true, default: "" },
    city: { type: String, trim: true, default: "" },
    state: { type: String, trim: true, default: "" },
    zipcode: { type: String, trim: true, default: "" },
    country: { type: String, trim: true, default: "" },

    mainIndustry: { type: String, trim: true, default: "" },
    industry: { type: String, trim: true, default: "" },
    companyEmployeeCount: { type: String, trim: true, default: "" },
    seeAllEmployeeSize: { type: String, trim: true, default: "" },
    employeeSize: { type: String, trim: true, default: "" },
    exactRevenue: { type: String, trim: true, default: "" },
    revenue: { type: String, trim: true, default: "" },
    competitors: { type: String, trim: true, default: "" },

    companyDomain: { type: String, trim: true, default: "" },
    website: { type: String, trim: true, default: "" },
    companyLinkedinUrl: { type: String, trim: true, default: "" },
    linkedinProfileLink: { type: String, trim: true, default: "" },
    linkedinProfileLinkSN: { type: String, trim: true, default: "" },
    revenueLink: { type: String, trim: true, default: "" },

    sicCode: { type: String, trim: true, default: "" },
    naicsCode: { type: String, trim: true, default: "" },
    linkedinEmploymentStartDate: { type: String, trim: true, default: "" },
    linkedinEmploymentEndDate: { type: String, trim: true, default: "" },
    linkedinLocation: { type: String, trim: true, default: "" },
    linkedinAbout: { type: String, trim: true, default: "" },

    prospectTenure: { type: String, trim: true, default: "" },
    raComment: { type: String, trim: true, default: "" },
    addressLink: { type: String, trim: true, default: "" },
    callNotes: { type: String, trim: true, default: "" },
    dispositions: { type: String, trim: true, default: "" },
    note1: { type: String, trim: true, default: "" },
    note2: { type: String, trim: true, default: "" },
    note3: { type: String, trim: true, default: "" },
    call_verified: {
      type: String,
      trim: true,
      ...(requireCallVerified
        ? { required: [true, "Call Verified is required."] }
        : { default: "" }),
    },
  },
  { timestamps: true },
);

  cdqaSchema.index({ createdAt: -1, _id: -1 });
  cdqaSchema.index({ uploadedBy: 1, createdAt: 1 });
  cdqaSchema.index({ uploadedByName: 1, createdAt: 1 });
  cdqaSchema.index({ employeeCode: 1, createdAt: 1 });
  cdqaSchema.index({ emailAddress: 1 });
  cdqaSchema.index({ linkedinProfileLink: 1 });
  return cdqaSchema;
};

export default mongoose.model("cdqa", createCdqaSchema());
