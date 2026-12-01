export const hasPermission = (user, resource, action) => {
  const override = user?.permissionOverrides?.[resource]?.[action];
  if (action === "team") {
    const teamOverride = user?.permissionOverrides?.[resource]?.team;
    const canViewTeam =
      typeof teamOverride === "boolean"
        ? teamOverride
        : user?.role?.permissions?.[resource]?.team === true;
    return canViewTeam && hasPermission(user, resource, "view");
  }
  if (action === "edit") {
    const viewOverride = user?.permissionOverrides?.[resource]?.view;
    const canView =
      typeof viewOverride === "boolean"
        ? viewOverride
        : user?.role?.permissions?.[resource]?.view === true;
    if (!canView) return false;
  }
  if (typeof override === "boolean") return override;
  return user?.role?.permissions?.[resource]?.[action] === true;
};
