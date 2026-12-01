import bcrypt from "bcryptjs";
import User from "../models/User.js";
import Role from "../models/Role.js";

const fail = (msg, status = 400) => {
  const e = new Error(msg);
  e.status = status;
  throw e;
};

const permissionResources = [
  "dashboard",
  "prospect",
  "company",
  "cdqa",
  "cd",
  "abm",
  "productivity",
  "user",
];
const permissionActions = ["view", "edit", "team"];
export const normalizePermissionOverrides = (overrides = {}) => {
  if (!overrides || typeof overrides !== "object" || Array.isArray(overrides)) {
    fail("User permission overrides must be an object.");
  }

  const normalized = {};
  for (const [resource, actions] of Object.entries(overrides)) {
    if (!permissionResources.includes(resource)) {
      fail(`Unknown permission resource: ${resource}.`);
    }
    if (!actions || typeof actions !== "object" || Array.isArray(actions)) {
      fail(`Permissions for ${resource} must be an object.`);
    }

    const resourceOverrides = {};
    for (const [action, value] of Object.entries(actions)) {
      if (!permissionActions.includes(action)) {
        fail(`Unknown permission action: ${action}.`);
      }
      if (action === "team" && resource !== "productivity") {
        if (value === null) continue;
        fail("Team access is only available for productivity.");
      }
      if (value !== null && typeof value !== "boolean") {
        fail(`${resource} ${action} override must be Allow, Deny, or Inherit.`);
      }
      if (typeof value === "boolean") resourceOverrides[action] = value;
    }

    if (
      resourceOverrides.view === false &&
      (resourceOverrides.edit === true || resourceOverrides.team === true)
    ) {
      fail(`${resource} access requires view access.`);
    }
    if (resourceOverrides.edit === true || resourceOverrides.team === true) {
      resourceOverrides.view = true;
    }
    if (resourceOverrides.view === false) {
      resourceOverrides.edit = false;
      if (resource === "productivity") resourceOverrides.team = false;
    }
    if (Object.keys(resourceOverrides).length) {
      normalized[resource] = resourceOverrides;
    }
  }
  return normalized;
};

export const listUsers = () =>
  User.find().select("-password").populate("role").sort("-createdAt");
export const listRoles = () => Role.find().sort("name");

// Keep blank profile fields out of the document; usernames are generated separately.
const optional = ({ name, phone, employeeCode, department }) => {
  const o = {};
  if (name?.trim()) o.name = name.trim();
  if (phone?.trim()) o.phone = phone.trim();
  if (employeeCode?.trim()) o.employeeCode = employeeCode.trim().toUpperCase();
  if (department?.trim()) o.department = department.trim();
  return o;
};

const usernameBase = (name, email) => {
  const source = (name?.trim() || email.trim().split("@")[0])
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  return (
    source
      .replace(/[^a-z0-9]+/g, ".")
      .replace(/^\.+|\.+$/g, "")
      .slice(0, 40)
      .replace(/\.+$/g, "") || "user"
  );
};

const findAvailableUsername = async (base) => {
  let username = base;
  let suffix = 1;
  while (await User.exists({ username })) {
    username = `${base}${suffix}`;
    suffix += 1;
  }
  return username;
};

export const createUser = async ({
  email,
  password,
  roleId,
  permissionOverrides,
  ...rest
}) => {
  if (!email || !password || !roleId)
    fail("Email, password and role are required");
  if (await User.findOne({ email: email.toLowerCase() }))
    fail("Email already exists");
  const extra = optional(rest);
  if (
    extra.employeeCode &&
    (await User.findOne({ employeeCode: extra.employeeCode }))
  )
    fail("Employee code already exists");
  const base = usernameBase(extra.name, email);
  let username = await findAvailableUsername(base);
  const userInput = {
    email,
    password: await bcrypt.hash(password, 10),
    role: roleId,
    permissionOverrides: normalizePermissionOverrides(permissionOverrides),
    ...extra,
  };
  let u;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      u = await User.create({ ...userInput, username });
      break;
    } catch (error) {
      if (error.code !== 11000 || !error.keyPattern?.username || attempt === 2) {
        throw error;
      }
      username = await findAvailableUsername(base);
    }
  }
  return User.findById(u._id).select("-password").populate("role");
};

export const updateUser = async (
  id,
  { roleId, password, permissionOverrides, ...rest },
) => {
  const set = {},
    unset = {};
  if (roleId) set.role = roleId;
  if (password) set.password = await bcrypt.hash(password, 10);
  if (permissionOverrides !== undefined) {
    set.permissionOverrides = normalizePermissionOverrides(permissionOverrides);
  }
  for (const k of ["username", "name", "phone", "employeeCode", "department"]) {
    if (rest[k] === undefined) continue;
    const v = String(rest[k]).trim();
    if (v) {
      set[k] = k === "username"
        ? v.toLowerCase()
        : k === "employeeCode"
          ? v.toUpperCase()
          : v;
    }
    else unset[k] = 1;
  }
  if (set.username) {
    const dup = await User.findOne({
      username: set.username,
      _id: { $ne: id },
    });
    if (dup) fail("Username already exists");
  }
  if (set.employeeCode) {
    const duplicateCode = await User.findOne({
      employeeCode: set.employeeCode,
      _id: { $ne: id },
    });
    if (duplicateCode) fail("Employee code already exists");
  }
  const update = {};
  if (Object.keys(set).length) update.$set = set;
  if (Object.keys(unset).length) update.$unset = unset;
  return User.findByIdAndUpdate(id, update, { new: true })
    .select("-password")
    .populate("role");
};

export const deleteUser = async (id, currentId) => {
  if (String(id) === String(currentId)) fail("You cannot delete yourself");
  await User.findByIdAndDelete(id);
};

export const updateRolePermissions = async (id, permissions) => {
  const role = await Role.findById(id);
  if (!role) fail("Role not found", 404);
  if (role.name === "Admin") fail("Admin permissions cannot be changed", 403);
  role.permissions = permissions;
  return role.save();
};
