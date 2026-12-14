import { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  BarChart3,
  Briefcase,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  ClipboardCheck,
  FileBarChart,
  FileText,
  History,
  LayoutDashboard,
  Mail,
  Settings,
  Target,
  RefreshCw,
  UserRound,
  Users,
} from "lucide-react";
import { can } from "../../features/authSlice";

const navigation = [
  {
    label: "Overview",
    items: [
      {
        name: "Dashboard",
        path: "/dashboard",
        icon: LayoutDashboard,
        resource: "dashboard",
      },
    ],
  },
  {
    label: "Sales workspace",
    items: [
      {
        name: "Prospects",
        path: "/prospects",
        icon: Briefcase,
        resource: "prospect",
        children: [
          { name: "Overview", path: "/prospects/dashbaord" },
          { name: "All Prospects", path: "/prospects/viewall" },
          { name: "Raw Prospects", path: "/prospects/raw" },
        ],
      },
      {
        name: "Companies",
        path: "/companies",
        icon: Building2,
        resource: "company",
        children: [
          { name: "All Companies", path: "/companies" },
          { name: "Raw Companies", path: "/companies/raw" },
        ],
      },
    ],
  },
  {
    label: "Productivity ",
    items: [
      {
        name: "Productivity",
        path: "/productivity/dashboard",
        icon: BarChart3,
        children: [
          {
            name: "Dashboard",
            path: "/productivity/dashboard",
            resource: "productivity",
          },
          {
            name: "Attendance",
            path: "/productivity/attendance",
            resource: "productivity",
          },
          {
            name: "Adjustment Counts",
            path: "/productivity/adjustments",
          },
          {
            name: "SME Monthly Tasks",
            path: "/productivity/sme",
            resource: "productivity",
            designation: "Subject Matter Expert (SME)",
          },
          {
            name: "Campaign Send File",
            path: "/productivity/sme/campaign-handoffs",
            resource: "productivity",
            designation: "Subject Matter Expert (SME)",
          },
          {
            name: "My Team",
            path: "/productivity/sme/team",
            icon: Users,
            resource: "productivity",
            designation: "Subject Matter Expert (SME)",
          },
        ],
      },
    ],
  },
  {
    label: "Reports",
    items: [
      {
        name: "Productivity Reports",
        path: "/productivity/reports/monthly",
        icon: FileText,
        resource: "productivity",
        children: [
          {
            name: "Monthly Reports",
            path: "/productivity/reports/monthly",
            resource: "productivity",
          },
          {
            name: "Employee Reports",
            path: "/productivity/reports/employees",
            resource: "productivity",
          },
          {
            name: "KPI Productivity",
            path: "/productivity/reports/kpi",
            resource: "productivity",
          },
          {
            name: "Incentive Productivity",
            path: "/productivity/reports/incentive",
            resource: "productivity",
          },
          {
            name: "Productivity report",
            path: "/productivity/reports/download",
            resource: "productivity",
          },
        ],
      },
    ],
  },
  {
    label: "Approvals",
    items: [
      {
        name: "Month-end approval",
        path: "/productivity/reviews",
        icon: ClipboardCheck,
        resource: "productivity",
        action: "team",
      },
    ],
  },
  {
    label: "Settings",
    items: [
      {
        name: "Settings",
        path: "/settings",
        icon: Settings,
        children: [
          {
            name: "Monthly target setting",
            path: "/productivity/targets",
            resource: "productivity",
            action: "edit",
          },
          {
            name: "KPI & Incentive points",
            path: "/productivity/point-settings",
            resource: "productivity",
            actions: ["edit", "team"],
          },
        ],
      },
    ],
  },
  {
    label: "Data entry",
    items: [
      {
        name: "Email Promotion",
        path: "/productivity/email-marketing",
        icon: Mail,
        resource: "productivity",
        designation: "Email Marketing Executive",
        teamOverride: true,
      },
      { name: "CDQA", path: "/cdqa", icon: ClipboardList, resource: "cdqa" },
      { name: "CD", path: "/cd", icon: FileBarChart, resource: "cd" },
      { name: "ABM", path: "/abm", icon: Target, resource: "abm" },
      {
        name: "Quality Console",
        path: "/quality-console",
        icon: ClipboardCheck,
        resource: "qualityConsole",
      },
    ],
  },
  {
    label: "Quality Operations",
    items: [
      {
        name: "My RA feedback",
        path: "/ra-feedback",
        icon: Mail,
        departments: ["Operation"],
      },
      {
        name: "Rectification",
        path: "/quality-rectification",
        icon: RefreshCw,
        designations: [
          "Assistant Manager – Quality",
          "Quality Analyst",
          "Senior Quality Analyst",
        ],
        departments: ["Operation"],
        allowedRoles: ["Admin"],
      },
      {
        name: "Quality Management",
        path: "/quality-management",
        icon: ClipboardCheck,
        resource: "qualityManagement",
        designations: [
          "Assistant Manager – Quality",
          "Quality Analyst",
          "Senior Quality Analyst",
        ],
        teamPermissionDesignation: "Assistant Manager – Quality",
        allowedRoles: ["Admin"],
        children: [
          { name: "Campaign files", path: "/quality-management/files" },
          {
            name: "SME campaign handoffs",
            path: "/quality-campaign-handoff",
            managerOnly: true,
          },
          { name: "Newsletter Promotion", path: "/quality-management/newsletter" },
          { name: "Assignments", path: "/quality-management/assignments" },
          { name: "Ad-hoc tasks", path: "/quality-management/tasks" },
          { name: "Accuracy & escalations", path: "/quality-management/issues" },
          {
            name: "RA feedback KPI",
            path: "/quality-management/feedback",
            qualityAnalystOnly: true,
          },
          { name: "Monthly KPI", path: "/quality-management/reports" },
          {
            name: "Settings",
            path: "/quality-management/settings",
            managerOnly: true,
          },
        ],
      },
    ],
  },
  {
    label: "Administration",
    items: [
      { name: "User management", path: "/users", icon: Users, resource: "user" },
      { name: "User activity", path: "/user-activities", icon: History, resource: "user" },
    ],
  },
];

export default function Sidebar({
  user,
  isOpen,
  isMini,
  onToggleMini,
  onClose,
}) {
  const location = useLocation();
  const [hovered, setHovered] = useState(false);
  const [expandedMenus, setExpandedMenus] = useState({});

  const expanded = hovered || isOpen || !isMini;
  const mini = !expanded;
  const isQualityManager =
    user?.role?.name === "Admin" ||
    (user?.designation === "Assistant Manager – Quality" &&
      can(user, "qualityManagement", "team"));

  const workspaceTitle = location.pathname.startsWith("/productivity")
    ? "Productivity"
    : location.pathname.startsWith("/quality-management")
      ? "Quality Management"
    : location.pathname.startsWith("/quality-console")
      ? "Quality Console"
    : "MIS Database";
  const displayName = user?.name || user?.username || user?.email || "Workspace user";
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");

  const handleMouseEnter = () => setHovered(true);

  const handleMouseLeave = () => {
    setHovered(false);
    setExpandedMenus({}); // reset manual toggles; the active section re-opens by itself
  };

  // After choosing a page: collapse back to mini and close the mobile drawer
  const handleNavigate = () => {
    setHovered(false);
    setExpandedMenus({});
    onClose?.();
  };

  const toggleSubmenu = (name, isExpanded) => {
    setExpandedMenus((previous) => ({
      ...previous,
      [name]: !isExpanded,
    }));
  };

  return (
    <>
      {isOpen && (
        <button
          type="button"
          aria-label="Close sidebar"
          onClick={onClose}
          className="fixed inset-0 z-40 bg-black/30 dark:bg-black/60 lg:hidden"
        />
      )}

      <aside
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        className={`app-sidebar fixed inset-y-0 left-0 z-50 flex flex-col
          border-r border-slate-200 bg-white text-slate-700
          transition-all duration-300
          dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200
          ${mini ? "w-20" : "w-60 shadow-2xl"}
          lg:translate-x-0
          ${isOpen ? "translate-x-0" : "-translate-x-full"}`}
      >
        {/* Brand */}
        <div
          className={`flex h-24 shrink-0 items-center border-b border-slate-200 dark:border-slate-800
            ${mini ? "justify-center px-2" : "justify-center px-3"}`}
        >
          {mini ? (
            <div className="flex items-center">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-600 text-lg font-extrabold text-white shadow-sm ring-4 ring-orange-50 dark:ring-orange-500/10">
                M
              </div>
              <button
                type="button"
                aria-label="Expand sidebar"
                title="Expand sidebar"
                onClick={() => {
                  setHovered(false);
                  setExpandedMenus({});
                  onToggleMini?.();
                }}
                className="hidden h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white lg:flex"
              >
                <ChevronRight size={17} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="w-full">
              <div className="flex h-11 w-full items-center justify-center rounded-lg bg-white px-2">
                <img
                  src="/logo.webp"
                  alt="Valasys Media"
                  className="max-h-10 min-w-0 flex-1 object-contain"
                />
                <button
                  type="button"
                  aria-label="Collapse sidebar"
                  title="Collapse sidebar"
                  onClick={() => {
                    setHovered(false);
                    setExpandedMenus({});
                    onToggleMini?.();
                  }}
                  className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white lg:flex"
                >
                  <ChevronLeft size={17} aria-hidden="true" />
                </button>
              </div>
              <p className="mt-1 text-center text-xs font-extrabold tracking-wide text-orange-700 dark:text-orange-400">
                {workspaceTitle}
              </p>
            </div>
          )}
        </div>

        {/* Navigation */}
        <div
          className={`flex-1 overflow-y-auto overflow-x-hidden py-5 ${mini ? "px-2" : "px-3"}`}
        >
          {navigation.map((group, groupIndex) => {
            const visibleItems = group.items
              .map((item) => ({
                ...item,
                children: item.children?.filter((child) => {
                  if (
                    child.managerOnly &&
                    !isQualityManager
                  ) {
                    return false;
                  }
                  if (
                    child.departments &&
                    !child.departments.includes(user?.department)
                  ) {
                    return false;
                  }
                  if (
                    child.qualityAnalystOnly &&
                    !isQualityManager &&
                    user?.designation !== "Quality Analyst"
                  ) {
                    return false;
                  }
                  if (
                    child.designation &&
                    String(user?.designation || "").trim().toLowerCase() !==
                      child.designation.toLowerCase() &&
                    !(child.teamOverride && can(user, child.resource, "team"))
                  ) {
                    return false;
                  }
                  return child.resource
                    ? child.actions
                      ? child.actions.some((action) =>
                          can(user, child.resource, action),
                        )
                      : can(user, child.resource, child.action || "view")
                    : child.action
                      ? can(user, item.resource, child.action)
                      : true;
                }),
              }))
              .filter((item) => {
                const hasDesignationAccess =
                  !item.designations ||
                  item.designations.includes(user?.designation) ||
                  item.allowedRoles?.includes(user?.role?.name);
                const hasDepartmentAccess =
                  !item.departments ||
                  item.departments.includes(user?.department);
                const hasCombinedAccess =
                  item.designations && item.departments
                    ? hasDesignationAccess || hasDepartmentAccess
                    : hasDesignationAccess && hasDepartmentAccess;
                return (
                  hasCombinedAccess &&
                  (!item.teamPermissionDesignation ||
                    user?.designation !== item.teamPermissionDesignation ||
                    can(user, item.resource, "team") ||
                    item.allowedRoles?.includes(user?.role?.name)) &&
                  (!item.designation ||
                    String(user?.designation || "").trim().toLowerCase() ===
                      item.designation.toLowerCase() ||
                    (item.teamOverride &&
                      can(user, item.resource, "team"))) &&
                  (!item.resource ||
                    can(user, item.resource, item.action || "view")) &&
                  (!item.children || item.children.length > 0)
                );
              });

            if (!visibleItems.length) return null;

            return (
              <div key={group.label} className="mb-6 last:mb-0">
                {mini ? (
                  groupIndex > 0 && (
                    <div className="mx-3 mb-3 border-t border-slate-200 dark:border-slate-800" />
                  )
                ) : (
                  <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400 dark:text-slate-500">
                    {group.label}
                  </p>
                )}

                <nav aria-label={group.label} className="space-y-1">
                  {visibleItems.map((item) => {
                    const hasChildren = Boolean(item.children?.length);
                    const isParentActive = hasChildren
                      ? location.pathname === item.path ||
                        item.children.some((child) => child.path === location.pathname)
                      : location.pathname === item.path;
                    const isExpanded = expandedMenus[item.name] ?? isParentActive;
                    const Icon = item.icon;
                    const submenuId = `sidebar-${item.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

                    const iconBox = (
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                          isParentActive
                            ? "bg-white/80 text-indigo-600 dark:bg-slate-900/60 dark:text-indigo-300"
                            : "text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                      </span>
                    );

                    return (
                      <div key={item.path}>
                        <div
                          className={`flex items-center rounded-lg border transition-all duration-200
                            ${
                              isParentActive
                                ? "border-indigo-100 bg-indigo-50 text-indigo-700 shadow-sm dark:border-indigo-400/30 dark:bg-indigo-500/15 dark:text-indigo-300"
                                : "border-transparent text-slate-600 hover:bg-slate-100/80 dark:text-slate-300 dark:hover:bg-slate-800/80"
                            }`}
                        >
                          {hasChildren ? (
                            <button
                              type="button"
                              title={mini ? item.name : undefined}
                              aria-expanded={!mini && isExpanded}
                              aria-controls={submenuId}
                              onClick={() => {
                                // On touch devices there is no hover: first tap expands the sidebar
                                if (mini) {
                                  setHovered(true);
                                  setExpandedMenus((previous) => ({
                                    ...previous,
                                    [item.name]: true,
                                  }));
                                  return;
                                }
                                toggleSubmenu(item.name, isExpanded);
                              }}
                              className={`flex min-h-11 min-w-0 flex-1 items-center text-left text-[13px] font-semibold
                                ${mini ? "justify-center px-2" : "gap-3 px-3"}`}
                            >
                              {iconBox}
                              {!mini && (
                                <>
                                  <span className="flex-1 truncate">{item.name}</span>
                                  <ChevronDown
                                    size={15}
                                    aria-hidden="true"
                                    className={`shrink-0 text-slate-400 transition-transform duration-200 ${
                                      isExpanded ? "rotate-180" : ""
                                    }`}
                                  />
                                </>
                              )}
                            </button>
                          ) : (
                            <NavLink
                              to={item.path}
                              onClick={handleNavigate}
                              title={mini ? item.name : undefined}
                              className={`flex min-h-11 min-w-0 flex-1 items-center text-[13px] font-semibold
                                ${mini ? "justify-center px-2" : "gap-3 px-3"}`}
                            >
                              {iconBox}
                              {!mini && <span className="truncate">{item.name}</span>}
                            </NavLink>
                          )}
                        </div>

                        {/* Submenu (only visible when the sidebar is expanded) */}
                        {hasChildren && !mini && isExpanded && (
                          <div
                            id={submenuId}
                            className="ml-7 mt-1.5 space-y-1 border-l border-slate-200 pl-3 dark:border-slate-700"
                          >
                            {item.children.map((child) => (
                              <NavLink
                                key={child.path}
                                to={child.path}
                                onClick={handleNavigate}
                                end
                                className={({ isActive }) =>
                                  `flex min-h-9 items-center gap-2.5 rounded-lg px-3 py-2 text-[11px] font-medium transition-colors ${
                                    isActive
                                      ? "bg-indigo-50 font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                                      : "text-slate-500 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/80 dark:hover:text-white"
                                  }`
                                }
                              >
                                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-70" />
                                <span className="truncate">{child.name}</span>
                              </NavLink>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </nav>
              </div>
            );
          })}
        </div>

        {/* Workspace status */}
        {!mini ? (
          <div className="shrink-0 border-t border-slate-200 p-3 dark:border-slate-800">
            <div className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-xs font-bold text-indigo-700 shadow-sm dark:bg-slate-800 dark:text-indigo-300">
                {initials || <UserRound size={16} aria-hidden="true" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                  {displayName}
                </p>
                <p className="mt-0.5 flex items-center gap-1.5 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  {user?.role?.name || "Workspace member"}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex shrink-0 justify-center border-t border-slate-200 py-3 dark:border-slate-800">
            <span
              title={`${displayName} — ${user?.role?.name || "Workspace member"}`}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold text-indigo-700 dark:bg-slate-800 dark:text-indigo-300"
            >
              {initials || <UserRound size={16} aria-hidden="true" />}
            </span>
          </div>
        )}
      </aside>
    </>
  );
}