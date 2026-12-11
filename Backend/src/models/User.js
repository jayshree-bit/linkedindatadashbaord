
import mongoose from "mongoose";

const permissionOverride = new mongoose.Schema(
  {
    view: { type: Boolean, default: null },
    edit: { type: Boolean, default: null },
    team: { type: Boolean, default: null },
  },
  { _id: false },
);

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    username: {
      type: String,
      trim: true,
      lowercase: true,
      unique: true,
      sparse: true,
    },
    name: {
      type: String,
      trim: true,
    },
    employeeCode: {
      type: String,
      trim: true,
    },
    dateOfJoining: {
      type: Date,
      default: null,
    },
    department: {
      type: String,
      trim: true,
      default: "",
    },
    designation: {
      type: String,
      trim: true,
      default: "",
      enum: [
        "",
        "Assistant Manager – Operations & MIS",
        "Assistant Manager – Quality",
        "Email Marketing Executive",
        "Lead Generation Executive",
        "MIS Executive",
        "Quality Analyst",
        "Research Analyst",
        "Senior MIS Executive",
        "Senior Quality Analyst",
        "Senior Research Analyst",
        "Subject Matter Expert (SME)",
        "Web Scraper",
      ],
    },
    phone: {
      type: String,
      trim: true,
    },
    profilePhoto: {
      type: String,
      default: null,
    },
    password: {
      type: String,
      required: true,
    },
    role: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Role",
      required: true,
    },
    managerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    permissionOverrides: {
      dashboard: { type: permissionOverride, default: () => ({}) },
      prospect: { type: permissionOverride, default: () => ({}) },
      company: { type: permissionOverride, default: () => ({}) },
      cdqa: { type: permissionOverride, default: () => ({}) },
      cd: { type: permissionOverride, default: () => ({}) },
      qualityManagement: { type: permissionOverride, default: () => ({}) },
      abm: { type: permissionOverride, default: () => ({}) },
      productivity: { type: permissionOverride, default: () => ({}) },
      user: { type: permissionOverride, default: () => ({}) },
    },
  },
  { timestamps: true }
);

userSchema.index({ employeeCode: 1 }, { unique: true, sparse: true });

export default mongoose.model("User", userSchema);
