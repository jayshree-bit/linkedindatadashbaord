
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
    department: {
      type: String,
      trim: true,
      default: "",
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
    permissionOverrides: {
      dashboard: { type: permissionOverride, default: () => ({}) },
      prospect: { type: permissionOverride, default: () => ({}) },
      company: { type: permissionOverride, default: () => ({}) },
      cdqa: { type: permissionOverride, default: () => ({}) },
      cd: { type: permissionOverride, default: () => ({}) },
      abm: { type: permissionOverride, default: () => ({}) },
      productivity: { type: permissionOverride, default: () => ({}) },
      user: { type: permissionOverride, default: () => ({}) },
    },
  },
  { timestamps: true }
);

userSchema.index({ employeeCode: 1 }, { unique: true, sparse: true });

export default mongoose.model("User", userSchema);
