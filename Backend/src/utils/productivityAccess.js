export const getProductivityVisibleUsers = (users, managerId, isAdmin) =>
  isAdmin
    ? users
    : users.filter(
        (user) => String(user.managerId || "") === String(managerId),
      );
