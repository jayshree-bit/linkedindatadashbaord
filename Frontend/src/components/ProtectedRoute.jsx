import { Navigate, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { can } from '../features/authSlice';

export default function ProtectedRoute({
  resource,
  action = "view",
  designations,
  departments,
  allowedRoles = [],
  teamPermissionDesignation,
  children,
}) {
  const { user, initialized } = useSelector((state) => state.auth);
  const location = useLocation();

  if (!initialized) {
    return <p>Checking your session...</p>;
  }

  if (!user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location }}
      />
    );
  }

  // Permission checks for other pages.
  if (resource && !can(user, resource, action)) {
    return <p className="p-6 text-red-600">You do not have access to this page.</p>;
  }
  const hasDesignationAccess =
    !designations ||
    designations.includes(user.designation) ||
    allowedRoles.includes(user.role?.name);
  const hasDepartmentAccess =
    !departments ||
    departments.includes(user.department);
  const hasCombinedAccess =
    designations && departments
      ? hasDesignationAccess || hasDepartmentAccess
      : hasDesignationAccess && hasDepartmentAccess;
  if (!hasCombinedAccess) {
    return <p className="p-6 text-red-600">You do not have access to this page.</p>;
  }
  if (
    teamPermissionDesignation &&
    user.designation === teamPermissionDesignation &&
    !can(user, resource, "team") &&
    !allowedRoles.includes(user.role?.name)
  ) {
    return <p className="p-6 text-red-600">You do not have access to this page.</p>;
  }

  return children;
}