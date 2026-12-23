
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User.js";

export const publicUser = (u) => ({
  id: u._id,
  email: u.email,
  username: u.username,
  name: u.name,
  employeeCode: u.employeeCode || "",
  profilePhoto: u.profilePhoto || null,
  department: u.department || "",
  designation: u.designation || "",
  phone: u.phone,
  permissionOverrides: u.permissionOverrides || {},
  role: u.role,
});

export const login = async (identifier, password) => {
  const normalizedIdentifier = String(identifier || "").trim().toLowerCase();
  if (!normalizedIdentifier) {
    const e = new Error("Email or username is required");
    e.status = 400;
    throw e;
  }
  const user = await User.findOne({
    $or: [
      { email: normalizedIdentifier },
      { username: normalizedIdentifier },
    ],
  }).populate("role");

  if (!user || !(await bcrypt.compare(password, user.password))) {
    const e = new Error("Invalid email/username or password");
    e.status = 401;
    throw e;
  }

  const token = jwt.sign(
  {
    id: user._id.toString(),
    email: user.email,
    username: user.username,
    name: user.name,
    phone: user.phone,
    role: user.role?._id?.toString(),
  },
  process.env.JWT_SECRET,
  { expiresIn: process.env.JWT_EXPIRES || "1d" }
);

  return { token, user: publicUser(user) };
};

export const getUserById = async (userId) => {
  const user = await User.findById(userId).populate("role");

  if (!user) {
    const error = new Error("User not found");
    error.status = 404;
    throw error;
  }

  return publicUser(user);
};