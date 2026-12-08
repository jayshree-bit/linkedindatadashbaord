import api from "./apiClient";
export const getUsersApi = () => api.get("/private/users").then((r) => r.data);
export const getRolesApi = () => api.get("/private/roles").then((r) => r.data);
export const addUserApi = (body) =>
  api.post("/private/users", body).then((r) => r.data);
export const updateUserApi = (id, body) =>
  api.put(`/private/users/${id}`, body).then((r) => r.data);
export const uploadUserProfilePhotoApi = (id, file) => {
  const formData = new FormData();
  formData.append("profilePhoto", file);
  return api
    .put(`/private/users/${id}/profile-photo`, formData)
    .then((r) => r.data.user);
};
export const deleteUserApi = (id) =>
  api.delete(`/private/users/${id}`).then((r) => r.data);
export const updateRoleApi = (id, permissions) =>
  api.put(`/private/roles/${id}`, { permissions }).then((r) => r.data);
export const changePasswordApi = (body) =>
  api.patch("/auth/change-password", body).then((r) => r.data);
export const updateMyProfileApi = (body) =>
  api.put("/private/users/me/profile", body).then((r) => r.data);