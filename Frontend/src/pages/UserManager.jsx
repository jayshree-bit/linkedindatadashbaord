import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  fetchUsers,
  fetchRoles,
  addUser,
  editUser,
  changeUserRole,
  changePassword,
  removeUser,
  saveRolePermissions,
  uploadUserProfilePhoto,
  clearError,
} from "../features/usersSlice";
import { can, fetchMe } from "../features/authSlice";
import { Link } from "react-router-dom";
import { DEPARTMENTS } from "../constants/departments";
import { DESIGNATIONS } from "../constants/designations";
import { LayoutGrid, List, Plus, X } from "lucide-react";

const RESOURCES = [
  "dashboard",
  "prospect",
  "company",
  "cdqa",
  "cd",
  "qualityConsole",
  "qualityManagement",
  "abm",
  "productivity",
  "user",
];
const RESOURCE_LABELS = {
  dashboard: "Dashboard",
  prospect: "Prospects",
  company: "Companies",
  cdqa: "CDQA",
  cd: "CD",
  qualityConsole: "Quality Console",
  qualityManagement: "Quality Management",
  abm: "ABM",
  productivity: "Productivity",
  user: "User management",
};
const getPermissionActions = (resource) =>
  ["productivity", "qualityManagement"].includes(resource)
    ? ["view", "edit", "team"]
    : ["view", "edit"];
const generatedUsernameBase = (name, email) => {
  const source = (name?.trim() || email?.trim().split("@")[0] || "user")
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
const previewUsername = (name, email, users) => {
  const base = generatedUsernameBase(name, email);
  const existing = new Set(
    users.map((user) => user.username?.toLowerCase()).filter(Boolean),
  );
  let username = base;
  let suffix = 1;
  while (existing.has(username)) {
    username = `${base}${suffix}`;
    suffix += 1;
  }
  return username;
};

const inputClass =
  "w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-indigo-500/20";

const selectClass =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 disabled:cursor-not-allowed disabled:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:ring-indigo-500/20 dark:disabled:bg-slate-800/50";

const buttonClass =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-4 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:opacity-60";

const cardClass =
  "overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-colors dark:border-slate-700 dark:bg-slate-900";
const formatDateOfJoining = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString(undefined, {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      });
};

const profilePhotoOrigin = (
  import.meta.env.VITE_API_URL || "http://192.168.1.142:5000/api"
).replace(/\/api\/?$/i, "");

const getProfilePhotoSrc = (photo) => {
  if (!photo) return "";
  return /^(https?:|blob:|data:)/i.test(photo)
    ? photo
    : `${profilePhotoOrigin}${photo}`;
};

const getInitials = (name) =>
  String(name || "?")
    .trim()
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("") || "?";

function UserAvatar({ name, photo, className }) {
  const [imageFailed, setImageFailed] = useState(false);
  const photoSrc = getProfilePhotoSrc(photo);

  useEffect(() => {
    setImageFailed(false);
  }, [photoSrc]);

  return (
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-indigo-50 text-sm font-bold uppercase text-indigo-700 ring-1 ring-indigo-100 dark:bg-indigo-500/10 dark:text-indigo-300 dark:ring-indigo-500/20 ${className}`}
      aria-label={`${name || "User"} profile photo`}
    >
      {getInitials(name)}
      {photoSrc && !imageFailed && (
        <img
          src={photoSrc}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          onError={() => setImageFailed(true)}
        />
      )}
    </div>
  );
}

function ProfilePhotoField({ id, name, photo, file, onChange }) {
  const [previewUrl, setPreviewUrl] = useState("");
  const [validationError, setValidationError] = useState("");

  useEffect(() => {
    if (!file) {
      setPreviewUrl("");
      return undefined;
    }

    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  return (
    <div className="flex items-center gap-4 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
      <UserAvatar
        name={name}
        photo={previewUrl || photo}
        className="h-16 w-16 text-lg"
      />
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className={labelClass}>
          Profile photo
        </label>
        <input
          id={id}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(event) => {
            const selectedFile = event.target.files?.[0] || null;
            if (
              selectedFile &&
              !["image/jpeg", "image/png", "image/webp"].includes(
                selectedFile.type,
              )
            ) {
              setValidationError("Choose a JPG, PNG, or WebP image.");
              onChange(null);
              return;
            }
            if (selectedFile && selectedFile.size > 5 * 1024 * 1024) {
              setValidationError("Profile photos must be 5 MB or smaller.");
              onChange(null);
              return;
            }
            setValidationError("");
            onChange(selectedFile);
          }}
          className={`${inputClass} file:mr-3 file:rounded-md file:border-0 file:bg-indigo-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-indigo-700 dark:file:bg-indigo-500/10 dark:file:text-indigo-300`}
        />
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          JPG, PNG, or WebP; maximum 5 MB.
        </p>
        {validationError && (
          <p role="alert" className="mt-1 text-xs text-rose-600 dark:text-rose-300">
            {validationError}
          </p>
        )}
      </div>
    </div>
  );
}

const labelClass =
  "mb-2 block text-sm font-semibold text-slate-700 dark:text-slate-200";

function SectionHeading({ eyebrow, title, description, count, titleId }) {
  return (
    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-600 dark:text-indigo-400">
          {eyebrow}
        </p>
        <h2 id={titleId} className="mt-1 text-lg font-bold tracking-tight text-slate-900 dark:text-white">
          {title}
        </h2>
        {description && (
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {description}
          </p>
        )}
      </div>

      {count !== undefined && (
        <span className="inline-flex w-fit items-center rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          {count} records
        </span>
      )}
    </div>
  );
}

function PermissionOverridesEditor({ value = {}, onChange, idPrefix }) {
  const setOverride = (resource, action, selected) => {
    const updated = { ...value };
    const resourceOverrides = { ...(updated[resource] || {}) };
    const override = selected === "inherit" ? null : selected === "allow";

    if (override === null) delete resourceOverrides[action];
    else resourceOverrides[action] = override;

    if ((action === "edit" || action === "team") && override === true) {
      resourceOverrides.view = true;
    }
    if (action === "view" && override === false) {
      resourceOverrides.edit = false;
      if (["productivity", "qualityManagement"].includes(resource)) {
        resourceOverrides.team = false;
      }
    }

    if (Object.keys(resourceOverrides).length) {
      updated[resource] = resourceOverrides;
    } else {
      delete updated[resource];
    }
    onChange(updated);
  };

  const getValue = (resource, action) => {
    const override = value?.[resource]?.[action];
    if (override === true) return "allow";
    if (override === false) return "deny";
    return "inherit";
  };

  return (
    <details className="rounded-xl border border-slate-200 dark:border-slate-700">
      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-slate-700 dark:text-slate-200">
        Custom user permissions
        <span className="ml-2 text-xs font-normal text-slate-500 dark:text-slate-400">
          (optional; otherwise inherits the assigned role)
        </span>
      </summary>
      <div className="overflow-x-auto border-t border-slate-200 dark:border-slate-700">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            <tr>
              <th className="px-4 py-2 text-left">Resource</th>
              <th className="px-4 py-2 text-left">View</th>
              <th className="px-4 py-2 text-left">Edit</th>
              <th className="px-4 py-2 text-left">Team</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {RESOURCES.map((resource) => (
              <tr key={resource}>
                <th className="px-4 py-2 text-left font-medium text-slate-700 dark:text-slate-200">
                  {RESOURCE_LABELS[resource]}
                </th>
                {getPermissionActions(resource).map((action) => {
                  const id = `${idPrefix}-${resource}-${action}`;
                  return (
                    <td key={action} className="px-4 py-2">
                      <select
                        id={id}
                        aria-label={`${RESOURCE_LABELS[resource]} ${action === "team" ? "team access" : `${action} override`}`}
                        className={selectClass}
                        value={getValue(resource, action)}
                        onChange={(event) =>
                          setOverride(resource, action, event.target.value)
                        }
                      >
                        <option value="inherit">Inherit role</option>
                        <option value="allow">Allow</option>
                        <option value="deny">Deny</option>
                      </select>
                    </td>
                  );
                })}
                {!["productivity", "qualityManagement"].includes(resource) && (
                  <td className="px-4 py-2" aria-hidden="true" />
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function EditUserModal({ user, roles, managers, onClose, onSaved }) {
  const dispatch = useDispatch();
  const { error } = useSelector((state) => state.users);
  const departmentOptions =
    user.department && !DEPARTMENTS.includes(user.department)
      ? [user.department, ...DEPARTMENTS]
      : DEPARTMENTS;
  const designationOptions =
    user.designation && !DESIGNATIONS.includes(user.designation)
      ? [user.designation, ...DESIGNATIONS]
      : DESIGNATIONS;
  const [form, setForm] = useState({
    name: user.name || "",
    username: user.username || "",
    phone: user.phone || "",
    employeeCode: user.employeeCode || "",
    dateOfJoining: String(user.dateOfJoining || "").slice(0, 10),
    department: user.department || "",
    designation: user.designation || "",
    roleId: user.role?._id || "",
    managerId: user.managerId?._id || "",
    permissionOverrides: user.permissionOverrides || {},
    password: "",
  });
  const [saving, setSaving] = useState(false);
  const [profilePhotoFile, setProfilePhotoFile] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    const body = { ...form };
    if (!body.password) delete body.password; // blank = keep current password
    const res = await dispatch(editUser({ id: user._id, body }));
    if (!res.error && profilePhotoFile) {
      const photoResult = await dispatch(
        uploadUserProfilePhoto({ id: user._id, file: profilePhotoFile }),
      );
      if (photoResult.error) {
        setSaving(false);
        return;
      }
    }
    setSaving(false);
    if (!res.error) {
      onSaved?.(user._id);
      onClose();
    }
  };

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const selectedRole = roles.find((role) => role._id === form.roleId);
  const setRole = (event) => {
    const roleId = event.target.value;
    const role = roles.find((item) => item._id === roleId);
    setForm((current) => ({
      ...current,
      roleId,
      managerId: role?.name === "User" ? current.managerId : "",
    }));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4">
      <form
        onSubmit={submit}
        className={`${cardClass} flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col`}
      >
        <div className="shrink-0 border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">
            Edit {user.email}
          </h3>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-6">
          {error && (
            <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
              {error}
            </p>
          )}
          <ProfilePhotoField
            id="edit-profile-photo"
            name={form.name || user.name || user.email}
            photo={user.profilePhoto}
            file={profilePhotoFile}
            onChange={setProfilePhotoFile}
          />
          <div>
            <label htmlFor="edit-name" className={labelClass}>
              Full name
            </label>
            <input
              id="edit-name"
              className={inputClass}
              value={form.name}
              onChange={set("name")}
            />
          </div>

          <div>
            <label htmlFor="edit-username" className={labelClass}>
              Username
            </label>
            <input
              id="edit-username"
              className={inputClass}
              value={form.username}
              onChange={set("username")}
            />
          </div>

          <div>
            <label htmlFor="edit-phone" className={labelClass}>
              Phone
            </label>
            <input
              id="edit-phone"
              className={inputClass}
              type="tel"
              value={form.phone}
              onChange={set("phone")}
            />
          </div>

          <div>
            <label htmlFor="edit-employee-code" className={labelClass}>
              Employee code
            </label>
            <input
              id="edit-employee-code"
              className={inputClass}
              value={form.employeeCode}
              onChange={set("employeeCode")}
            />
          </div>

          <div>
            <label htmlFor="edit-date-of-joining" className={labelClass}>
              Date of joining
            </label>
            <input
              id="edit-date-of-joining"
              className={inputClass}
              type="date"
              value={form.dateOfJoining}
              onChange={set("dateOfJoining")}
            />
          </div>

          <div>
            <label htmlFor="edit-department" className={labelClass}>
              Department
            </label>
            <select
              id="edit-department"
              className={selectClass}
              value={form.department}
              onChange={set("department")}
            >
              <option value="">Select department</option>
              {departmentOptions.map((department) => (
                <option key={department} value={department}>
                  {department}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="edit-designation" className={labelClass}>
              Designation
            </label>
            <select
              id="edit-designation"
              className={selectClass}
              value={form.designation}
              onChange={set("designation")}
            >
              <option value="">Select designation</option>
              {designationOptions.map((designation) => (
                <option key={designation} value={designation}>
                  {designation}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="edit-role" className={labelClass}>
              Role
            </label>
            <select
              id="edit-role"
              className={selectClass}
              value={form.roleId}
              onChange={setRole}
            >
              {roles.map((r) => (
                <option key={r._id} value={r._id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          {selectedRole?.name === "User" && (
            <div>
              <label htmlFor="edit-manager" className={labelClass}>
                Reporting manager <span className="text-red-500">*</span>
              </label>
              <select
                id="edit-manager"
                className={selectClass}
                value={form.managerId}
                onChange={set("managerId")}
                required
              >
                <option value="">Select manager</option>
                {managers.map((manager) => (
                  <option key={manager._id} value={manager._id}>
                    {manager.name || manager.username || manager.email}
                    {manager.employeeCode ? ` - ${manager.employeeCode}` : ""}
                  </option>
                ))}
              </select>
              {!managers.length && (
                <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                  Create a Manager account before assigning this employee.
                </p>
              )}
            </div>
          )}

          <PermissionOverridesEditor
            idPrefix="edit-user-permissions"
            value={form.permissionOverrides}
            onChange={(permissionOverrides) =>
              setForm((current) => ({ ...current, permissionOverrides }))
            }
          />

          <div>
            <label htmlFor="edit-password" className={labelClass}>
              New password (optional)
            </label>
            <input
              id="edit-password"
              className={inputClass}
              type="password"
              minLength={8}
              autoComplete="new-password"
              placeholder="Leave blank to keep current"
              value={form.password}
              onChange={set("password")}
            />
          </div>
        </div>

        <div className="flex shrink-0 justify-end gap-3 border-t border-slate-100 px-6 py-4 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button type="submit" disabled={saving} className={buttonClass}>
            {saving ? "Saving..." : "Save changes"}
          </button>
        </div>
      </form>
    </div>
  );
}

function ChangePasswordCard() {
  const dispatch = useDispatch();
  const [f, setF] = useState({
    currentPassword: "",
    newPassword: "",
    confirm: "",
  });
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setMsg("");
    if (f.newPassword !== f.confirm) return setMsg("Passwords do not match");

    setSaving(true);
    const res = await dispatch(
      changePassword({
        currentPassword: f.currentPassword,
        newPassword: f.newPassword,
      }),
    );
    setSaving(false);

    if (!res.error) {
      setMsg("Password changed successfully");
      setF({ currentPassword: "", newPassword: "", confirm: "" });
    }
  };

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  return (
    <section className={cardClass}>
      <div className="border-b border-slate-100 px-5 py-5 dark:border-slate-800 sm:px-6">
        <SectionHeading
          eyebrow="Account"
          title="Change my password"
          description="Use at least 8 characters. You will stay signed in."
        />
      </div>

      <form onSubmit={submit} className="space-y-5 p-5 sm:p-6">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
          <div>
            <label htmlFor="cp-current" className={labelClass}>
              Current password
            </label>
            <input
              id="cp-current"
              className={inputClass}
              type="password"
              autoComplete="current-password"
              value={f.currentPassword}
              onChange={set("currentPassword")}
              required
            />
          </div>

          <div>
            <label htmlFor="cp-new" className={labelClass}>
              New password
            </label>
            <input
              id="cp-new"
              className={inputClass}
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={f.newPassword}
              onChange={set("newPassword")}
              required
            />
          </div>

          <div>
            <label htmlFor="cp-confirm" className={labelClass}>
              Confirm new password
            </label>
            <input
              id="cp-confirm"
              className={inputClass}
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={f.confirm}
              onChange={set("confirm")}
              required
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">{msg}</p>
          <button type="submit" disabled={saving} className={buttonClass}>
            {saving ? "Updating..." : "Update password"}
          </button>
        </div>
      </form>
    </section>
  );
}

export default function UserManager() {
  const dispatch = useDispatch();

  const { user: me } = useSelector((s) => s.auth);
  const { list = [], roles = [], error } = useSelector((s) => s.users);

  const canEdit = can(me, "user", "edit");
  const canEditProductivity = can(me, "productivity", "edit");
  const managers = list.filter((user) => user.role?.name === "Manager");

  const [editing, setEditing] = useState(null);
  const [addUserOpen, setAddUserOpen] = useState(false);
  const [createdUser, setCreatedUser] = useState(null);
  const [profilePhotoFile, setProfilePhotoFile] = useState(null);
  const [userListView, setUserListView] = useState("table");

  const [form, setForm] = useState({
    email: "",
    password: "",
    roleId: "",
    name: "",
    phone: "",
    employeeCode: "",
    dateOfJoining: "",
    department: "",
    designation: "",
    managerId: "",
    permissionOverrides: {},
  });
  const selectedRole = roles.find((role) => role._id === form.roleId);

  const [search, setSearch] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    dispatch(fetchUsers());
    dispatch(fetchRoles());
  }, [dispatch]);

  useEffect(() => {
    if (roles.length && !form.roleId) {
      const defaultRole =
        roles.find((role) => role.name === "User") || roles[0];

      setForm((current) => ({
        ...current,
        roleId: defaultRole._id,
      }));
    }
  }, [roles, form.roleId]);

  const filteredUsers = list.filter((user) => {
    const query = search.trim().toLowerCase();

    if (!query) return true;

    return [
      user.email,
      user.username,
      user.name,
      user.phone,
      user.employeeCode,
      user.department,
      user.designation,
      user.role?.name,
      user.managerId?.name,
      user.managerId?.email,
    ].some((value) =>
      String(value || "")
        .toLowerCase()
        .includes(query),
    );
  });

  const submit = async (event) => {
    event.preventDefault();
    if (submitting) return;

    setSubmitting(true);

    try {
      const result = await dispatch(addUser(form));

      if (!result.error) {
        let newUser = result.payload;
        if (profilePhotoFile) {
          const photoResult = await dispatch(
            uploadUserProfilePhoto({
              id: result.payload._id,
              file: profilePhotoFile,
            }),
          );
          newUser = photoResult.error
            ? {
                ...result.payload,
                profilePhotoUploadError: photoResult.payload,
              }
            : photoResult.payload;
        }
        setCreatedUser(newUser);
        setAddUserOpen(false);
        setProfilePhotoFile(null);
        setForm((current) => ({
          ...current,
          email: "",
          password: "",
          name: "",
          phone: "",
          employeeCode: "",
          dateOfJoining: "",
          department: "",
          designation: "",
          managerId: "",
          permissionOverrides: {},
        }));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const togglePerm = async (role, resource, action) => {
    const permissions = JSON.parse(JSON.stringify(role.permissions || {}));

    permissions[resource] = {
      view: false,
      edit: false,
      ...(permissions[resource] || {}),
    };

    permissions[resource][action] = !permissions[resource][action];

    // Editing or viewing team data requires view access.
    if (
      (action === "edit" || action === "team") &&
      permissions[resource][action]
    ) {
      permissions[resource].view = true;
    }

    // View access cannot be disabled while edit or team access is enabled.
    if (action === "view" && !permissions[resource].view) {
      permissions[resource].edit = false;
      if (["productivity", "qualityManagement"].includes(resource)) {
        permissions[resource].team = false;
      }
    }

    const result = await dispatch(
      saveRolePermissions({
        id: role._id,
        permissions,
      }),
    );
    if (
      !result.error &&
      String(me?.role?._id || "") === String(role._id)
    ) {
      dispatch(fetchMe());
    }
  };

  const handleChangeRole = async (user, roleId) => {
    const result = await dispatch(changeUserRole({ id: user._id, roleId }));
    if (
      !result.error &&
      String(user._id) === String(me?.id || me?._id || "")
    ) {
      dispatch(fetchMe());
    }
  };

  const handleUserSaved = (userId) => {
    if (String(userId) === String(me?.id || me?._id || "")) {
      dispatch(fetchMe());
    }
  };

  const handleDelete = (user) => {
    if (user._id === (me?.id || me?._id)) return;

    if (window.confirm(`Are you sure you want to delete ${user.email}?`)) {
      dispatch(removeUser(user._id));
    }
  };

  const adminCount = list.filter((user) => user.role?.name === "Admin").length;

  return (
    <div className="mx-auto max-w-[1600px] space-y-7 text-slate-900 dark:text-slate-100">
      {/* Page header */}
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
            <span>Dashboard</span>
            <span>/</span>
            <span className="font-medium text-indigo-600 dark:text-indigo-400">
              User Management
            </span>
          </div>

          <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
            User Management
          </h1>

          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500 dark:text-slate-400">
            Manage team members, assign roles, and configure role or individual access.
          </p>
        </div>

        <div className="flex w-fit items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm transition-colors dark:border-slate-700 dark:bg-slate-900">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-5 w-5"
              aria-hidden="true"
            >
              <path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="10" cy="7" r="4" />
              <path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Total team members
            </p>
            <p className="text-xl font-bold text-slate-900 dark:text-white">
              {list.length}
            </p>
          </div>
        </div>
      </header>

      {/* Summary cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-colors dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Total users
            </p>
            <span className="rounded-lg bg-indigo-50 p-2 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                className="h-5 w-5"
              >
                <circle cx="9" cy="8" r="4" />
                <path d="M2 21v-2a7 7 0 0 1 14 0v2M19 8v6M22 11h-6" />
              </svg>
            </span>
          </div>
          <p className="mt-4 text-3xl font-bold text-slate-900 dark:text-white">
            {list.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Registered team members
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-colors dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Admin accounts
            </p>
            <span className="rounded-lg bg-violet-50 p-2 text-violet-600 dark:bg-violet-500/10 dark:text-violet-400">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                className="h-5 w-5"
              >
                <path d="m12 3 8 4v5c0 5-3.4 8-8 9-4.6-1-8-4-8-9V7l8-4Z" />
                <path d="m9 12 2 2 4-4" />
              </svg>
            </span>
          </div>
          <p className="mt-4 text-3xl font-bold text-slate-900 dark:text-white">
            {adminCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Users with the Admin role
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-colors dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Available roles
            </p>
            <span className="rounded-lg bg-emerald-50 p-2 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                className="h-5 w-5"
              >
                <rect x="3" y="4" width="18" height="16" rx="2" />
                <path d="M8 9h8M8 13h5" />
              </svg>
            </span>
          </div>
          <p className="mt-4 text-3xl font-bold text-slate-900 dark:text-white">
            {roles.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Configured access roles
          </p>
        </div>
      </section>

      {/* Error message */}
      {error && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300"
        >
          <div className="flex gap-2">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="mt-0.5 h-5 w-5 shrink-0"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v5M12 16h.01" />
            </svg>
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => dispatch(clearError())}
            className="rounded-md px-2 py-1 font-semibold hover:bg-red-100 dark:hover:bg-red-900/50"
            aria-label="Dismiss error"
          >
            ✕
          </button>
        </div>
      )}

      {canEdit && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {createdUser ? (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
              <span>{createdUser.name || createdUser.email} was added.</span>
              {createdUser.profilePhotoUploadError && (
                <span role="alert">
                  Profile photo upload failed: {createdUser.profilePhotoUploadError}. You can retry from Edit.
                </span>
              )}
              {canEditProductivity && (
                <Link
                  to={`/productivity/targets?employeeId=${createdUser._id}`}
                  className="font-semibold underline"
                >
                  Configure monthly target
                </Link>
              )}
            </div>
          ) : <span />}
          <button
            type="button"
            onClick={() => {
              dispatch(clearError());
              setProfilePhotoFile(null);
              setAddUserOpen(true);
            }}
            className={buttonClass}
          >
            <Plus aria-hidden="true" size={17} />
            Add user
          </button>
        </div>
      )}

      {/* Add user */}
      {canEdit && addUserOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/60 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !submitting) {
              setAddUserOpen(false);
              setProfilePhotoFile(null);
            }
          }}
        >
        <section
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-user-title"
          className={`${cardClass} flex max-h-[calc(100dvh-2rem)] w-full max-w-3xl flex-col`}
        >
          <div className="flex shrink-0 items-center justify-between border-b border-slate-100 bg-white px-5 py-5 dark:border-slate-800 dark:bg-slate-900 sm:px-6">
            <SectionHeading
              eyebrow="Team administration"
              title="Add a new user"
              titleId="add-user-title"
              description="Create an account and assign role or user-specific access."
            />
            <button
              type="button"
              onClick={() => {
                setAddUserOpen(false);
                setProfilePhotoFile(null);
              }}
              disabled={submitting}
              aria-label="Close add user form"
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-800"
            >
              <X size={18} />
            </button>
          </div>

          <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
            {error && (
              <p
                role="alert"
                className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
              >
                {error}
              </p>
            )}
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              <div className="sm:col-span-2 lg:col-span-3">
                <ProfilePhotoField
                  id="new-profile-photo"
                  name={form.name || form.email}
                  file={profilePhotoFile}
                  onChange={setProfilePhotoFile}
                />
              </div>
              <div>
                <label htmlFor="new-email" className={labelClass}>
                  Email address <span className="text-red-500">*</span>
                </label>
                <input
                  id="new-email"
                  className={inputClass}
                  type="email"
                  placeholder="name@company.com"
                  autoComplete="off"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  required
                />
              </div>

              <div>
                <label htmlFor="new-password" className={labelClass}>
                  Password <span className="text-red-500">*</span>
                </label>
                <input
                  id="new-password"
                  className={inputClass}
                  type="password"
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                  value={form.password}
                  onChange={(e) =>
                    setForm({ ...form, password: e.target.value })
                  }
                  minLength={8}
                  required
                />
              </div>

              <div>
                <label htmlFor="new-role" className={labelClass}>
                  Assign role <span className="text-red-500">*</span>
                </label>
                <select
                  id="new-role"
                  className={selectClass}
                  value={form.roleId}
                  onChange={(e) => {
                    const roleId = e.target.value;
                    const role = roles.find((item) => item._id === roleId);
                    setForm((current) => ({
                      ...current,
                      roleId,
                      managerId: role?.name === "User" ? current.managerId : "",
                    }));
                  }}
                  required
                >
                  {roles.map((role) => (
                    <option key={role._id} value={role._id}>
                      {role.name}
                    </option>
                  ))}
                </select>
              </div>

              {selectedRole?.name === "User" && (
                <div>
                  <label htmlFor="new-manager" className={labelClass}>
                    Reporting manager <span className="text-red-500">*</span>
                  </label>
                  <select
                    id="new-manager"
                    className={selectClass}
                    value={form.managerId}
                    onChange={(e) =>
                      setForm({ ...form, managerId: e.target.value })
                    }
                    required
                  >
                    <option value="">Select manager</option>
                    {managers.map((manager) => (
                      <option key={manager._id} value={manager._id}>
                        {manager.name || manager.username || manager.email}
                        {manager.employeeCode ? ` - ${manager.employeeCode}` : ""}
                      </option>
                    ))}
                  </select>
                  {!managers.length && (
                    <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                      Create a Manager account before assigning this employee.
                    </p>
                  )}
                </div>
              )}

              <div>
                <label htmlFor="new-username" className={labelClass}>
                  Username (auto-generated)
                </label>
                <input
                  id="new-username"
                  className={`${inputClass} bg-slate-50 dark:bg-slate-800/70`}
                  value={previewUsername(form.name, form.email, list)}
                  readOnly
                />
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Generated from the full name, or the email if no name is entered.
                </p>
              </div>

              <div>
                <label htmlFor="new-name" className={labelClass}>
                  Full name
                </label>
                <input
                  id="new-name"
                  className={inputClass}
                  placeholder="John Doe"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>

              <div>
                <label htmlFor="new-phone" className={labelClass}>
                  Phone number
                </label>
                <input
                  id="new-phone"
                  className={inputClass}
                  type="tel"
                  placeholder="+91 98765 43210"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </div>

              <div>
                <label htmlFor="new-employee-code" className={labelClass}>
                  Employee code
                </label>
                <input
                  id="new-employee-code"
                  className={inputClass}
                  placeholder="EMP001"
                  value={form.employeeCode}
                  onChange={(e) => setForm({ ...form, employeeCode: e.target.value })}
                />
              </div>

              <div>
                <label htmlFor="new-date-of-joining" className={labelClass}>
                  Date of joining
                </label>
                <input
                  id="new-date-of-joining"
                  className={inputClass}
                  type="date"
                  value={form.dateOfJoining}
                  onChange={(e) => setForm({ ...form, dateOfJoining: e.target.value })}
                />
              </div>

              <div>
                <label htmlFor="new-department" className={labelClass}>
                  Department
                </label>
                <select
                  id="new-department"
                  className={selectClass}
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                >
                  <option value="">Select department</option>
                  {DEPARTMENTS.map((department) => (
                    <option key={department} value={department}>
                      {department}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="new-designation" className={labelClass}>
                  Designation
                </label>
                <select
                  id="new-designation"
                  className={selectClass}
                  value={form.designation}
                  onChange={(e) => setForm({ ...form, designation: e.target.value })}
                >
                  <option value="">Select designation</option>
                  {DESIGNATIONS.map((designation) => (
                    <option key={designation} value={designation}>
                      {designation}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <PermissionOverridesEditor
              idPrefix="new-user-permissions"
              value={form.permissionOverrides}
              onChange={(permissionOverrides) =>
                setForm((current) => ({ ...current, permissionOverrides }))
              }
            />
            </div>

            <div className="flex shrink-0 flex-col gap-3 border-t border-slate-100 bg-white/95 px-5 py-4 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <p className="text-xs leading-5 text-slate-500 dark:text-slate-400">
                Fields marked with * are required.
              </p>
              <button
                type="submit"
                disabled={submitting || !roles.length}
                className={buttonClass}
              >
                {submitting ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                    Creating user...
                  </>
                ) : (
                  <>
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      className="h-4 w-4"
                    >
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                    Create user
                  </>
                )}
              </button>
            </div>
          </form>
        </section>
        </div>
      )}

      {/* Users table */}
      <section className={cardClass}>
        <div className="border-b border-slate-100 p-5 dark:border-slate-800 sm:px-6">
          <SectionHeading
            eyebrow="Directory"
            title="Team members"
            description="View team details and manage assigned roles."
            count={filteredUsers.length}
          />

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[min(100%,18rem)] max-w-md flex-1">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m16 16 4 4" />
              </svg>
              <input
                aria-label="Search users"
                className={`${inputClass} pl-9`}
                placeholder="Search name, email, phone, or role..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div
              role="group"
              aria-label="User list layout"
              className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800"
            >
              <button
                type="button"
                aria-label="Show users as table"
                aria-pressed={userListView === "table"}
                onClick={() => setUserListView("table")}
                className={`rounded-md p-2 ${
                  userListView === "table"
                    ? "bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300"
                    : "text-slate-500 dark:text-slate-400"
                }`}
              >
                <List aria-hidden="true" size={17} />
              </button>
              <button
                type="button"
                aria-label="Show users as cards"
                aria-pressed={userListView === "cards"}
                onClick={() => setUserListView("cards")}
                className={`rounded-md p-2 ${
                  userListView === "cards"
                    ? "bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300"
                    : "text-slate-500 dark:text-slate-400"
                }`}
              >
                <LayoutGrid aria-hidden="true" size={17} />
              </button>
            </div>
          </div>
        </div>

        {userListView === "table" ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
              <tr>
                <th className="px-6 py-4 font-semibold">User</th>
                <th className="px-5 py-4 font-semibold">Username</th>
                <th className="px-5 py-4 font-semibold">Phone</th>
                <th className="px-5 py-4 font-semibold">Date of joining</th>
                <th className="px-5 py-4 font-semibold">Role</th>
                <th className="px-5 py-4 font-semibold">Reporting manager</th>
                {canEdit && (
                  <th className="px-6 py-4 text-right font-semibold">
                    Actions
                  </th>
                )}
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredUsers.map((user) => {
                const isMe = String(user._id) === String(me?.id || me?._id || "");

                return (
                  <tr
                    key={user._id}
                    className="transition hover:bg-slate-50/80 dark:hover:bg-slate-800/50"
                  >
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <UserAvatar
                          name={user.name || user.username || user.email}
                          photo={user.profilePhoto}
                          className="h-10 w-10"
                        />
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-800 dark:text-slate-100">
                            {user.name || "—"}
                            {isMe && (
                              <span className="ml-2 text-xs font-medium text-indigo-600 dark:text-indigo-400">
                                You
                              </span>
                            )}
                          </p>
                          <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
                            {user.email}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-5 py-4 text-slate-600 dark:text-slate-300">
                      {user.username || "—"}
                    </td>

                    <td className="px-5 py-4 text-slate-600 dark:text-slate-300">
                      {user.phone || "—"}
                    </td>

                    <td className="px-5 py-4 text-slate-600 dark:text-slate-300">
                      {formatDateOfJoining(user.dateOfJoining)}
                    </td>

                    <td className="px-5 py-4">
                      {canEdit ? (
                        <select
                          aria-label={`Role for ${user.email}`}
                          className="max-w-40 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:ring-indigo-500/20"
                          value={user.role?._id || ""}
                          onChange={(event) =>
                            handleChangeRole(user, event.target.value)
                          }
                        >
                          {!user.role?._id && <option value="">No role</option>}
                          {roles.map((role) => (
                            <option key={role._id} value={role._id}>
                              {role.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span
                          className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
                            user.role?.name === "Admin"
                              ? "bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300"
                              : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                          }`}
                        >
                          {user.role?.name || "Unassigned"}
                        </span>
                      )}
                    </td>

                    <td className="px-5 py-4 text-slate-600 dark:text-slate-300">
                      {user.managerId?.name ||
                        user.managerId?.username ||
                        user.managerId?.email ||
                        "—"}
                    </td>

                    {canEdit && (
                      <td className="px-6 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            dispatch(clearError());
                            setEditing(user);
                          }}
                          className="mr-1 rounded-lg px-3 py-2 text-xs font-semibold text-indigo-600 transition hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/60"
                        >
                          Edit
                        </button>
                        {isMe ? (
                          <span className="text-xs text-slate-400 dark:text-slate-500">
                            Current account
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleDelete(user)}
                            className="rounded-lg px-3 py-2 text-xs font-semibold text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/60"
                          >
                            Delete
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}

              {filteredUsers.length === 0 && (
                <tr>
                  <td
                    colSpan={canEdit ? 7 : 6}
                    className="px-6 py-14 text-center"
                  >
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        className="h-6 w-6"
                      >
                        <circle cx="11" cy="11" r="7" />
                        <path d="m16 16 4 4" />
                      </svg>
                    </div>
                    <p className="mt-3 font-semibold text-slate-800 dark:text-slate-100">
                      No users found
                    </p>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      Try a different search term.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        ) : (
          <div className="grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {filteredUsers.map((user) => {
              const isMe = String(user._id) === String(me?.id || me?._id || "");
              const displayName = user.name || user.username || user.email || "?";

              return (
                <article
                  key={user._id}
                  className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900"
                >
                  <div className="flex items-center gap-3">
                    <UserAvatar
                      name={displayName}
                      photo={user.profilePhoto}
                      className="h-11 w-11"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-slate-900 dark:text-white">
                        {user.name || "Unnamed user"}{isMe ? " (You)" : ""}
                      </p>
                      <p className="truncate text-sm text-slate-500 dark:text-slate-400">
                        {user.email}
                      </p>
                    </div>
                  </div>

                  <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <dt className="text-xs text-slate-500 dark:text-slate-400">Username</dt>
                      <dd className="mt-0.5 truncate text-slate-700 dark:text-slate-200">
                        {user.username || "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500 dark:text-slate-400">Phone</dt>
                      <dd className="mt-0.5 truncate text-slate-700 dark:text-slate-200">
                        {user.phone || "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500 dark:text-slate-400">Date of joining</dt>
                      <dd className="mt-0.5 truncate text-slate-700 dark:text-slate-200">
                        {formatDateOfJoining(user.dateOfJoining)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500 dark:text-slate-400">Employee code</dt>
                      <dd className="mt-0.5 truncate text-slate-700 dark:text-slate-200">
                        {user.employeeCode || "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500 dark:text-slate-400">Department</dt>
                      <dd className="mt-0.5 truncate text-slate-700 dark:text-slate-200">
                        {user.department || "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500 dark:text-slate-400">Designation</dt>
                      <dd className="mt-0.5 truncate text-slate-700 dark:text-slate-200">
                        {user.designation || "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500 dark:text-slate-400">Reporting manager</dt>
                      <dd className="mt-0.5 truncate text-slate-700 dark:text-slate-200">
                        {user.managerId?.name ||
                          user.managerId?.username ||
                          user.managerId?.email ||
                          "—"}
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <p className="mb-1 text-xs font-medium text-slate-500 dark:text-slate-400">Role</p>
                    {canEdit ? (
                      <select
                        aria-label={`Role for ${user.email}`}
                        className={selectClass}
                        value={user.role?._id || ""}
                        onChange={(event) => handleChangeRole(user, event.target.value)}
                      >
                        {!user.role?._id && <option value="">No role</option>}
                        {roles.map((role) => (
                          <option key={role._id} value={role._id}>{role.name}</option>
                        ))}
                      </select>
                    ) : (
                      <span className="inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {user.role?.name || "Unassigned"}
                      </span>
                    )}
                  </div>

                  {canEdit && (
                    <div className="mt-3 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          dispatch(clearError());
                          setEditing(user);
                        }}
                        className="rounded-lg px-3 py-2 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/60"
                      >
                        Edit
                      </button>
                      {isMe ? (
                        <span className="self-center text-xs text-slate-400">Current account</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleDelete(user)}
                          className="rounded-lg px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/60"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
            {filteredUsers.length === 0 && (
              <p className="col-span-full py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No users found. Try a different search term.
              </p>
            )}
          </div>
        )}

        <div className="border-t border-slate-100 bg-slate-50/60 px-6 py-3 dark:border-slate-800 dark:bg-slate-800/40">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Showing {filteredUsers.length} of {list.length} users
          </p>
        </div>
      </section>

      {/* Role permissions */}
      <section className={cardClass}>
        <div className="border-b border-slate-100 p-5 dark:border-slate-800 sm:px-6">
          <SectionHeading
            eyebrow="Access control"
            title="Role permissions"
            description="Control role access, including team productivity and Quality Management."
            count={roles.length}
          />
        </div>

        <div className="border-b border-slate-100 bg-slate-50/70 px-5 py-3 dark:border-slate-800 dark:bg-slate-800/40 sm:px-6">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-sm bg-indigo-500" />
              View access
            </span>
            <span className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
              Edit access
            </span>
            <span>Edit and team access also enable view access.</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[650px] text-left text-sm">
            <thead>
              <tr className="bg-white text-xs uppercase tracking-wider text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                <th
                  rowSpan={2}
                  className="min-w-40 border-b border-r border-slate-100 px-6 py-4 font-semibold dark:border-slate-800"
                >
                  Role
                </th>

                {RESOURCES.map((resource) => (
                  <th
                    key={resource}
                    colSpan={getPermissionActions(resource).length}
                    className="border-b border-r border-slate-100 px-4 py-4 text-center font-semibold capitalize last:border-r-0 dark:border-slate-800"
                  >
                    {resource}
                  </th>
                ))}
              </tr>

              <tr className="bg-slate-50/70 text-xs text-slate-500 dark:bg-slate-800/40 dark:text-slate-400">
                {RESOURCES.flatMap((resource) =>
                  getPermissionActions(resource).map((action) => (
                    <th
                      key={`${resource}-${action}`}
                      className="border-b border-r border-slate-100 px-4 py-3 text-center font-medium dark:border-slate-800"
                    >
                      {action === "team" ? "Team" : action}
                    </th>
                  )),
                )}
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {roles.map((role) => {
                const isAdmin = role.name === "Admin";

                return (
                  <tr
                    key={role._id}
                    className="transition hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                  >
                    <td className="border-r border-slate-100 px-6 py-4 dark:border-slate-800">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          {role.name}
                        </span>
                        {isAdmin && (
                          <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">
                            Protected
                          </span>
                        )}
                      </div>
                    </td>

                    {RESOURCES.flatMap((resource) =>
                      getPermissionActions(resource).map((action) => {
                        const checked =
                          !!role.permissions?.[resource]?.[action];

                        return (
                          <td
                            key={`${resource}-${action}`}
                            className="border-r border-slate-100 px-4 py-4 text-center last:border-r-0 dark:border-slate-800"
                          >
                            <label className="inline-flex cursor-pointer items-center justify-center">
                              <input
                                type="checkbox"
                                aria-label={`${role.name} ${resource} ${action}`}
                                checked={checked}
                                disabled={!canEdit || isAdmin}
                                onChange={() =>
                                  togglePerm(role, resource, action)
                                }
                                className="h-4 w-4 cursor-pointer rounded border-slate-300 text-indigo-600 accent-indigo-600 focus:ring-2 focus:ring-indigo-500/30 disabled:cursor-not-allowed disabled:opacity-40"
                              />
                            </label>
                          </td>
                        );
                      }),
                    )}
                  </tr>
                );
              })}

              {roles.length === 0 && (
                <tr>
                  <td
                    colSpan={
                      RESOURCES.reduce(
                        (total, resource) =>
                          total + getPermissionActions(resource).length,
                        1,
                      )
                    }
                    className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    No roles available.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {!canEdit && (
          <div className="border-t border-amber-100 bg-amber-50 px-5 py-3 dark:border-amber-900/50 dark:bg-amber-950/40 sm:px-6">
            <p className="text-xs text-amber-800 dark:text-amber-300">
              You have read-only access to user management and role permissions.
            </p>
          </div>
        )}
      </section>

      {/* Change my password (available to every role) */}
      <ChangePasswordCard />

      {/* Edit user modal */}
      {editing && (
        <EditUserModal
          user={editing}
          roles={roles}
          managers={managers}
          onClose={() => setEditing(null)}
          onSaved={handleUserSaved}
        />
      )}
    </div>
  );
}
