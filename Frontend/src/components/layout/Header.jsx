import { useEffect, useState, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  ChevronDown,
  Eye,
  EyeOff,
  LogOut,
  LockKeyhole,
  Menu,
  Moon,
  Sun,
  X,
} from "lucide-react";
import {
  can,
  logoutUser,
  profileUpdated,
  sessionEnded,
} from "../../features/authSlice";
import { io } from "socket.io-client";
import {
  fetchNotifications,
  markAllNotificationsRead,
  clearAllNotifications,
  addNotification,
} from "../../features/notificationSlice";
import { uploadProfilePhoto } from "../../services/profileService";
import { changePassword, updateMyProfile } from "../../features/usersSlice";
import {
  getNotificationPresentation,
  isAdjustmentNotification,
} from "../../utils/notificationPresentation";
function getInitialTheme() {
  try {
    const savedTheme = localStorage.getItem("theme");

    if (savedTheme === "dark" || savedTheme === "light") {
      return savedTheme;
    }
  } catch {
    // Fall back to the system preference.
  }

  return window.matchMedia?.("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export default function Header({ user, onMenuClick }) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const workspaceTitle = location.pathname.startsWith("/productivity")
    ? "Productivity, KPI & Incentives Workspace"
    : "MIS Database";

  const [loggingOut, setLoggingOut] = useState(false);
  const [theme, setTheme] = useState(getInitialTheme);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const photoInputRef = useRef(null);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [uploadedProfilePhoto, setUploadedProfilePhoto] = useState(null);
  const [failedProfilePhotoSrc, setFailedProfilePhotoSrc] = useState(null);

const [editingProfile, setEditingProfile] = useState(false);
const [profileName, setProfileName] = useState(user?.name || "");
const [profilePhone, setProfilePhone] = useState(user?.phone || "");
const [savingProfile, setSavingProfile] = useState(false);
const [profileSaveError, setProfileSaveError] = useState("");
const [profileSaveSuccess, setProfileSaveSuccess] = useState("");
const [changingPassword, setChangingPassword] = useState(false);
const [currentPassword, setCurrentPassword] = useState("");
const [newPassword, setNewPassword] = useState("");
const [confirmNewPassword, setConfirmNewPassword] = useState("");
const [visiblePasswordFields, setVisiblePasswordFields] = useState({});
const [passwordSaveError, setPasswordSaveError] = useState("");
const [passwordSaveSuccess, setPasswordSaveSuccess] = useState("");
const [savingPassword, setSavingPassword] = useState(false);
const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
const [changePasswordModalOpen, setChangePasswordModalOpen] = useState(false);
const resetPasswordForm = () => {
  setChangingPassword(false);
  setCurrentPassword("");
  setNewPassword("");
  setConfirmNewPassword("");
  setVisiblePasswordFields({});
  setPasswordSaveError("");
  setPasswordSaveSuccess("");
};

const handleChangePassword = async (event) => {
  event.preventDefault();
  setPasswordSaveError("");
  setPasswordSaveSuccess("");

  if (newPassword.length < 8) {
    setPasswordSaveError("New password must be at least 8 characters.");
    return;
  }
  if (newPassword !== confirmNewPassword) {
    setPasswordSaveError("New password and confirmation do not match.");
    return;
  }

  setSavingPassword(true);
  try {
    const result = await dispatch(
      changePassword({ currentPassword, newPassword }),
    ).unwrap();
    dispatch(sessionEnded());
  resetPasswordForm();
setChangePasswordModalOpen(false);
setProfileOpen(false);
setProfileDropdownOpen(false);
    navigate("/login", {
      replace: true,
      state: {
        loginNotice:
          result.message || "Password changed successfully. Please sign in again.",
      },
    });
  } catch (requestError) {
    setPasswordSaveError(
      typeof requestError === "string"
        ? requestError
        : requestError?.message || "Failed to change password.",
    );
  } finally {
    setSavingPassword(false);
  }
};

const handleEditProfile = () => {
  setProfileName(user?.name || "");
  setProfilePhone(user?.phone || "");
  setProfileSaveError("");
  setProfileSaveSuccess("");
  setEditingProfile(true);
};

const handleCancelProfileEdit = () => {
  setProfileName(user?.name || "");
  setProfilePhone(user?.phone || "");
  setProfileSaveError("");
  setEditingProfile(false);
};

const handleSaveProfile = async () => {
  if (!profileName.trim()) {
    setProfileSaveError("Full name is required.");
    return;
  }

  setSavingProfile(true);
  setProfileSaveError("");
  setProfileSaveSuccess("");

  try {
    console.log("Step 1: Updating profile");

    const result = await dispatch(
      updateMyProfile({
        name: profileName.trim(),
        phone: profilePhone.trim(),
      })
    ).unwrap();

    console.log("Step 2: Profile updated", result);
    console.log("Step 3: Refreshing authenticated user");

dispatch(profileUpdated(result.user));

    console.log("Step 4: User refreshed");

    setEditingProfile(false);
    setProfileSaveSuccess("Profile updated successfully.");
  } catch (error) {
    console.error("Profile update failed:", error);
    setProfileSaveError(
      typeof error === "string"
        ? error
        : error?.message || "Failed to update profile."
    );
  } finally {
    setSavingProfile(false);
  }
};

  const handleProfilePhotoUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setPhotoError("Only JPG, PNG, and WebP images are allowed.");
      event.target.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setPhotoError("Image size must be 5 MB or less.");
      event.target.value = "";
      return;
    }

    setPhotoError("");
    setPhotoUploading(true);

    try {
      const updatedUser = await uploadProfilePhoto(file);
      console.log("profilephottoss>>>", updatedUser);
      // Adapt this to your existing AuthContext or Redux state
      // if the logged-in user is not managed with local useState.
      setUploadedProfilePhoto(updatedUser?.profilePhoto || null);
      setFailedProfilePhotoSrc(null);
    } catch (error) {
      console.error("Profile photo upload failed:", error);

      setPhotoError(
        error.response?.data?.message ||
          error.message ||
          "Failed to upload profile photo.",
      );
    } finally {
      setPhotoUploading(false);
      event.target.value = "";
    }
  };

  const {
    items: notifications,
    unreadCount,
    loading: notificationsLoading,
  } = useSelector((state) => state.notifications);

  useEffect(() => {
    dispatch(fetchNotifications());

    const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

    const socket = io(apiUrl.replace(/\/api\/?$/, ""), {
      withCredentials: true,
    });

    socket.on("import:notification", (notification) => {
      dispatch(addNotification(notification));
    });

    socket.on("connect_error", (error) => {
      console.error("Socket connection failed:", error.message);
    });

    return () => {
      socket.disconnect();
    };
  }, [dispatch]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");

    document.documentElement.style.colorScheme = theme;

    try {
      localStorage.setItem("theme", theme);
    } catch {
      // Theme still works for the current session.
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((current) => (current === "dark" ? "light" : "dark"));
  };

  const handleOpenNotifications = () => {
    const opening = !notificationsOpen;
    setNotificationsOpen(opening);

    if (opening && unreadCount > 0) {
      dispatch(markAllNotificationsRead());
    }
  };

  const handleClearNotifications = async () => {
    const result = await dispatch(clearAllNotifications());

    if (clearAllNotifications.fulfilled.match(result)) {
      dispatch(fetchNotifications());
    }
  };

  const handleLogout = async () => {
    if (loggingOut) return;

    setLoggingOut(true);

    try {
      await dispatch(logoutUser()).unwrap();
      navigate("/login", { replace: true });
    } catch (error) {
      console.error("Logout failed:", error);
      setLoggingOut(false);
    }
  };

  const initialsSource = [user?.name, user?.username, user?.email?.split("@")[0]]
    .find((value) => typeof value === "string" && value.trim()) || "U";
  const initials = initialsSource
    .trim()
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  const profilePhoto = uploadedProfilePhoto || user?.profilePhoto;
  const apiOrigin = (import.meta.env.VITE_API_URL || "http://localhost:5000/api")
    .replace(/\/api\/?$/, "");
  const profilePhotoSrc = profilePhoto
    ? /^https?:\/\//i.test(profilePhoto)
      ? profilePhoto
      : `${apiOrigin}${profilePhoto}`
    : null;

  const isDark = theme === "dark";

  return (
    <>
      <header className="app-topbar sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 text-slate-900 backdrop-blur-xl transition-colors duration-300 dark:border-slate-700 dark:bg-slate-900/90 dark:text-slate-100">
        <div className="flex h-20 items-center justify-between gap-3 px-4 sm:gap-4 sm:px-6 lg:px-8">
          {/* Workspace title and mobile navigation */}
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onMenuClick}
              aria-label="Open navigation"
              className="rounded-xl border border-slate-200 p-2 text-xl text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 lg:hidden"
            >
              <Menu aria-hidden="true" size={18} />
            </button>

            <div className="min-w-0">
              <h2 className="truncate text-lg font-bold text-slate-900 dark:text-white sm:text-xl">
                {workspaceTitle}
              </h2>
              <p className="hidden text-xs text-slate-500 dark:text-slate-400 sm:block">
                Operations workspace
              </p>
            </div>
          </div>

          {/* Workspace search */}
          {/* <div className="hidden max-w-xs flex-1 md:block">
            <label className="relative block">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                ⌕
              </span>
              <input
                type="search"
                placeholder="Search workspace..."
                aria-label="Search workspace"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-500 dark:focus:bg-slate-800 dark:focus:ring-indigo-950"
              />
            </label>
          </div> */}

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {/* Theme toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                isDark ? "Switch to light mode" : "Switch to dark mode"
              }
              aria-pressed={isDark}
              title={isDark ? "Switch to light mode" : "Switch to dark mode"}
              className="flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <span className="text-lg" aria-hidden="true">
                {isDark ? <Sun size={18} /> : <Moon size={18} />}
              </span>
              <span className="hidden sm:inline">
                {isDark ? "Light" : "Dark"}
              </span>
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                aria-label="Notifications"
                aria-expanded={notificationsOpen}
                title="Notifications"
                onClick={handleOpenNotifications}
                className="relative rounded-xl border border-slate-200 p-2.5 text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Bell aria-hidden="true" size={18} />

                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <div className="absolute right-0 top-12 z-50 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
                  <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-700">
                    <div>
                      <h3 className="font-semibold text-slate-900 dark:text-white">
                        Notifications
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Latest 10 import notifications
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setNotificationsOpen(false)}
                      aria-label="Close notifications"
                      className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <X aria-hidden="true" size={16} />
                    </button>
                  </div>

                  <div className="max-h-96 overflow-y-auto">
                    {notificationsLoading && notifications.length === 0 ? (
                      <p className="px-4 py-8 text-center text-sm text-slate-500">
                        Loading notifications...
                      </p>
                    ) : notifications.length === 0 ? (
                      <div className="px-4 py-10 text-center">
                        <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                          No notifications yet
                        </p>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          Import activity will appear here.
                        </p>
                      </div>
                    ) : (
                      notifications.slice(0, 10).map((item) => {
                        const presentation = getNotificationPresentation(item.type);
                        const NotificationIcon = presentation.Icon;
                        return (
                          <div
                            key={item.id || item._id}
                            className="border-b border-slate-100 px-4 py-3 last:border-b-0 dark:border-slate-800"
                          >
                          <div className="flex items-start gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-lg dark:bg-indigo-950">
                              <NotificationIcon
                                aria-hidden="true"
                                className="text-indigo-600 dark:text-indigo-300"
                                size={18}
                              />
                            </div>

                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                                {presentation.title}
                              </p>

                              <p className="mt-1 break-words text-sm text-slate-600 dark:text-slate-300">
                                {item.message ||
                                  `${item.uploaderName || "A user"} completed an import.`}
                              </p>

                              {isAdjustmentNotification(item) ? (
                                item.totalImported != null && (
                                  <p className="mt-1 text-xs font-medium text-indigo-600 dark:text-indigo-400">
                                    {presentation.countLabel}: {item.totalImported}
                                  </p>
                                )
                              ) : (
                                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                  Uploaded by:{" "}
                                  {item.uploaderName || "Unknown user"}
                                </p>
                              )}

                              {item.type === "prospect" && (
                                <div className="mt-2 flex flex-wrap gap-2">
                                  <span className="rounded-md bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                                    Qualified: {item.qualifiedCount ?? 0}
                                  </span>
                                  <span className="rounded-md bg-rose-50 px-2 py-1 text-xs font-medium text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                                    Disqualified: {item.disqualifiedCount ?? 0}
                                  </span>
                                </div>
                              )}

                              {item.type === "company" && (
                                <p className="mt-2 text-xs font-medium text-indigo-600 dark:text-indigo-400">
                                  Companies imported:{" "}
                                  {item.companyCount ?? item.totalImported ?? 0}
                                </p>
                              )}
                              {presentation.dataUpload && (
                                <p className="mt-2 text-xs font-medium text-indigo-600 dark:text-indigo-400">
                                  {presentation.countLabel}: {item.totalImported ?? 0}
                                </p>
                              )}

                              <p className="mt-2 text-xs text-slate-400">
                                {item.createdAt
                                  ? new Date(item.createdAt).toLocaleString()
                                  : "Just now"}
                              </p>
                            </div>

                            <span
                              className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-semibold ${
                                item.status === "success"
                                  ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                                  : item.status === "failed"
                                    ? "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300"
                                    : "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                              }`}
                            >
                              {item.status || "info"}
                            </span>
                          </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  <div className="space-y-1 border-t border-slate-200 p-3 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => {
                        setNotificationsOpen(false);
                        navigate("/notifications");
                      }}
                      className="w-full rounded-lg px-3 py-2 text-sm font-semibold text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-slate-800"
                    >
                      View all notifications
                    </button>

                    {notifications.length > 0 && (
                      <button
                        type="button"
                        onClick={handleClearNotifications}
                        className="w-full rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        Clear notifications
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="hidden h-9 w-px bg-slate-200 dark:bg-slate-700 sm:block" />

            {/* User profile */}
           {/* User profile dropdown */}
<div className="relative">
  <button
    type="button"
    onClick={() => setProfileDropdownOpen((prev) => !prev)}
    aria-expanded={profileDropdownOpen}
    aria-label="Open user menu"
    className="flex items-center gap-2 rounded-full border border-slate-200 py-1 pl-1 pr-2 text-left transition hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
  >
    <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-orange-500 to-amber-600 text-sm font-bold text-white">
      {profilePhotoSrc && failedProfilePhotoSrc !== profilePhotoSrc ? (
        <img
          src={profilePhotoSrc}
          alt=""
          className="h-full w-full object-cover"
          onError={() => setFailedProfilePhotoSrc(profilePhotoSrc)}
        />
      ) : (
        <span>{initials}</span>
      )}
    </div>

    <div className="hidden max-w-32 sm:block">
      <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
        {user?.name || user?.username || "User"}
      </p>
      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
        {user?.role?.name || "Member"}
      </p>
    </div>

    <ChevronDown size={15} className="text-slate-400" />
  </button>

  {profileDropdownOpen && (
    <div className="absolute right-0 top-12 z-50 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white py-2 shadow-xl dark:border-slate-700 dark:bg-slate-900">

      <button
        type="button"
        onClick={() => {
          setProfileDropdownOpen(false);
          handleEditProfile();
          setProfileOpen(true);
        }}
        className="flex w-full items-center gap-3 px-4 py-3 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        <Eye size={17} />
        My Profile
      </button>

      <button
        type="button"
        onClick={() => {
          setProfileDropdownOpen(false);
          resetPasswordForm();
          setChangePasswordModalOpen(true);
        }}
        className="flex w-full items-center gap-3 px-4 py-3 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        <LockKeyhole size={17} />
        Change Password
      </button>
    </div>
  )}
</div>

            {/* Logout */}
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:border-rose-900 dark:hover:bg-rose-950 dark:hover:text-rose-400"
            >
              <span className="hidden sm:inline">
                {loggingOut ? "Signing out..." : "Log out"}
              </span>
              <LogOut aria-hidden="true" className="sm:hidden" size={17} />
            </button>
          </div>
        </div>
      </header>

     
{profileOpen && (
  <div
    className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
    onClick={() => setProfileOpen(false)}
  >
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Modal header */}
      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 py-5 dark:border-slate-700 dark:bg-slate-800">
        <div>
          <h2
            id="profile-modal-title"
            className="text-lg font-bold text-slate-900 dark:text-white"
          >
            My Profile
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            View and update your personal information
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setProfileOpen(false);
            setEditingProfile(false);
            setProfileSaveError("");
            setProfileSaveSuccess("");
            resetPasswordForm();
          }}
          aria-label="Close profile"
          className="rounded-lg p-2 text-xl text-slate-500 transition hover:bg-slate-200 dark:hover:bg-slate-700"
        >
          &times;
        </button>
      </div>

      {/* Profile details */}
      <div className="max-h-[75vh] overflow-y-auto p-6">
        {/* Profile photo and user name */}
        <div className="mb-6 flex items-center gap-4">
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              disabled={photoUploading}
              aria-label="Upload or change profile photo"
              className="group relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-xl font-bold text-white ring-2 ring-slate-200 transition hover:ring-indigo-400 disabled:cursor-wait dark:ring-slate-700"
            >
              {profilePhotoSrc && failedProfilePhotoSrc !== profilePhotoSrc ? (
                <img
                  src={profilePhotoSrc}
                  alt="Profile"
                  className="h-full w-full object-cover"
                  onError={() => setFailedProfilePhotoSrc(profilePhotoSrc)}
                />
              ) : (
                <span>{initials}</span>
              )}

              <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-xs font-semibold opacity-0 transition group-hover:opacity-100">
                {photoUploading ? "Uploading..." : "Change"}
              </span>
            </button>

            {/* Camera icon */}
            <span className="pointer-events-none absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-indigo-600 text-white dark:border-slate-900">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="h-3.5 w-3.5"
              >
                <path d="M14 4h-4L8 7H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2-3Z" />
                <circle cx="12" cy="13" r="3" />
              </svg>
            </span>

            {/* Hidden file input */}
            <input
              ref={photoInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleProfilePhotoUpload}
              className="hidden"
              disabled={photoUploading}
            />
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="truncate text-lg font-bold text-slate-900 dark:text-white">
              {user?.name || user?.username || "User"}
            </h3>

            <p className="truncate text-sm text-slate-500 dark:text-slate-400">
              {user?.role?.name || "Member"}
            </p>

            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {photoUploading
                ? "Uploading profile photo..."
                : "Click the photo to upload or change"}
            </p>

            {photoError && (
              <p role="alert" className="mt-1 text-xs text-red-500">
                {photoError}
              </p>
            )}
          </div>
        </div>

        {/* Save feedback */}
        {profileSaveError && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
          >
            {profileSaveError}
          </div>
        )}

        {profileSaveSuccess && (
          <div
            role="status"
            className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
          >
            {profileSaveSuccess}
          </div>
        )}

    

        {/* Account information */}
        <div className="space-y-4">
          {/* Full Name - editable */}
          <div>
            <label
              htmlFor="profile-full-name"
              className="mb-1.5 block text-sm font-medium text-slate-600 dark:text-slate-300"
            >
              Full Name <span className="text-red-500">*</span>
            </label>

            <input
              id="profile-full-name"
              type="text"
              value={editingProfile ? profileName : user?.name || ""}
              onChange={(e) => setProfileName(e.target.value)}
              readOnly={!editingProfile}
              required
              maxLength={100}
              autoComplete="name"
              placeholder="Enter your full name"
              className={`w-full rounded-lg border px-3 py-2.5 text-sm text-slate-800 outline-none transition dark:text-slate-100 ${
                editingProfile
                  ? "border-indigo-300 bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 dark:border-slate-600 dark:bg-slate-800 dark:focus:ring-indigo-950"
                  : "border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/60"
              }`}
            />
          </div>

          {/* Username - read only */}
          <div>
            <label
              htmlFor="profile-username"
              className="mb-1.5 block text-sm font-medium text-slate-600 dark:text-slate-300"
            >
              Username
            </label>

            <input
              id="profile-username"
              type="text"
              value={user?.username || ""}
              readOnly
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400"
            />
          </div>

          {/* Email - read only */}
          <div>
            <label
              htmlFor="profile-email"
              className="mb-1.5 block text-sm font-medium text-slate-600 dark:text-slate-300"
            >
              Email Address
            </label>

            <input
              id="profile-email"
              type="email"
              value={user?.email || ""}
              readOnly
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400"
            />
          </div>

          {/* Phone Number - editable */}
          <div>
            <label
              htmlFor="profile-phone"
              className="mb-1.5 block text-sm font-medium text-slate-600 dark:text-slate-300"
            >
              Phone Number
            </label>

            <input
              id="profile-phone"
              type="tel"
              value={editingProfile ? profilePhone : user?.phone || ""}
              onChange={(e) => setProfilePhone(e.target.value)}
              readOnly={!editingProfile}
              maxLength={20}
              autoComplete="tel"
              placeholder="Enter your phone number"
              className={`w-full rounded-lg border px-3 py-2.5 text-sm text-slate-800 outline-none transition dark:text-slate-100 ${
                editingProfile
                  ? "border-indigo-300 bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 dark:border-slate-600 dark:bg-slate-800 dark:focus:ring-indigo-950"
                  : "border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/60"
              }`}
            />
          </div>

          {/* Role - read only */}
          <div>
            <label
              htmlFor="profile-role"
              className="mb-1.5 block text-sm font-medium text-slate-600 dark:text-slate-300"
            >
              Role
            </label>

            <input
              id="profile-role"
              type="text"
              value={user?.role?.name || ""}
              readOnly
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400"
            />
          </div>
        </div>

        {/* Role permissions */}
        <div className="mt-5 rounded-xl bg-slate-50 p-4 dark:bg-slate-800">
          <h4 className="mb-3 text-sm font-semibold text-slate-800 dark:text-white">
            My Permissions
          </h4>

          <div className="space-y-3">
            {[
              "dashboard",
              "prospect",
              "company",
              "cdqa",
              "cd",
              "abm",
              "productivity",
              "user",
            ].map((resource) => (
              <div
                key={resource}
                className="flex items-center justify-between gap-3"
              >
                <span className="text-sm capitalize text-slate-600 dark:text-slate-300">
                  {resource}
                </span>

                <div className="flex gap-2">
                  {(resource === "productivity"
                    ? ["view", "edit", "team"]
                    : ["view", "edit"]
                  ).map((action) => {
                    const allowed = can(user, resource, action);

                    return (
                      <span
                        key={action}
                        className={`rounded-md px-2 py-1 text-xs font-medium ${
                          allowed
                            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                            : "bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400"
                        }`}
                      >
                        {action === "team" ? "Team view" : action}: {allowed ? "Yes" : "No"}
                      </span>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
 
        {/* Action buttons */}
        <div className="mt-6 flex flex-wrap justify-end gap-3 border-t border-slate-200 pt-5 dark:border-slate-700">
          {editingProfile ? (
            <>
              <button
                type="button"
                onClick={handleCancelProfileEdit}
                disabled={savingProfile}
                className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleSaveProfile}
                disabled={savingProfile || !profileName.trim()}
                className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {savingProfile ? "Saving..." : "Save Profile"}
              </button>
            </>
          ) : (
            <>
              {!changingPassword && (
                <button
                  type="button"
                  onClick={() => {
                    setPasswordSaveError("");
                    setPasswordSaveSuccess("");
                    setChangingPassword(true);
                  }}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <LockKeyhole size={16} aria-hidden="true" />
                  Change Password
                </button>
              )}
              <button
                type="button"
                onClick={handleEditProfile}
                className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
              >
                Edit Profile
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  </div>
)}


 {changePasswordModalOpen && (
  <div
    className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
    onClick={() => {
      if (!savingPassword) {
        setChangePasswordModalOpen(false);
        resetPasswordForm();
      }
    }}
  >
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-password-title"
      onClick={(e) => e.stopPropagation()}
      className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-6 py-5 dark:border-slate-700">
        <div>
          <h2
            id="change-password-title"
            className="text-lg font-bold text-slate-900 dark:text-white"
          >
            Change Password
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Update your account password securely.
          </p>
        </div>

        <button
          type="button"
          disabled={savingPassword}
          onClick={() => {
            setChangePasswordModalOpen(false);
            resetPasswordForm();
          }}
          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X size={20} />
        </button>
      </div>

      <form onSubmit={handleChangePassword} className="space-y-4 p-6">
        {[
          {
            id: "current-password",
            label: "Current Password",
            value: currentPassword,
            setValue: setCurrentPassword,
            autoComplete: "current-password",
          },
          {
            id: "new-password",
            label: "New Password",
            value: newPassword,
            setValue: setNewPassword,
            autoComplete: "new-password",
          },
          {
            id: "confirm-new-password",
            label: "Confirm New Password",
            value: confirmNewPassword,
            setValue: setConfirmNewPassword,
            autoComplete: "new-password",
          },
        ].map((field) => (
          <div key={field.id}>
            <label
              htmlFor={field.id}
              className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              {field.label}
            </label>

            <div className="relative">
              <input
                id={field.id}
                type={visiblePasswordFields[field.id] ? "text" : "password"}
                autoComplete={field.autoComplete}
                required
                minLength={
                  field.id === "current-password" ? undefined : 8
                }
                value={field.value}
                onChange={(e) => field.setValue(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 pr-11 text-sm text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:ring-indigo-950"
              />

              <button
                type="button"
                aria-label={
                  visiblePasswordFields[field.id]
                    ? "Hide password"
                    : "Show password"
                }
                onClick={() =>
                  setVisiblePasswordFields((prev) => ({
                    ...prev,
                    [field.id]: !prev[field.id],
                  }))
                }
                className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-indigo-600"
              >
                {visiblePasswordFields[field.id] ? (
                  <EyeOff size={18} />
                ) : (
                  <Eye size={18} />
                )}
              </button>
            </div>
          </div>
        ))}

        {passwordSaveError && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-600 dark:bg-red-950/40 dark:text-red-300">
            {passwordSaveError}
          </p>
        )}

        <div className="flex justify-end gap-3 border-t border-slate-200 pt-5 dark:border-slate-700">
          <button
            type="button"
            disabled={savingPassword}
            onClick={() => {
              setChangePasswordModalOpen(false);
              resetPasswordForm();
            }}
            className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-600 dark:text-slate-200"
          >
            Cancel
          </button>

          <button
            type="submit"
            disabled={
              savingPassword ||
              !currentPassword ||
              !newPassword ||
              !confirmNewPassword
            }
            className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {savingPassword ? "Changing..." : "Update Password"}
          </button>
        </div>
      </form>
    </div>
  </div>
)}




    </>
  );
}
