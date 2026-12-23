
import apiClient from './apiClient';

export const loginApi = async (identifier, password) => {
  const response = await apiClient.post('/auth/login', {
    identifier,
    password,
  });

  return response.data;
};

export const meApi = async () => {
  const response = await apiClient.get('/auth/me');
  return response.data;
};

export const logoutApi = async () => {
  const response = await apiClient.post('/auth/logout');
  return response.data;
};
export const getUserByIdApi = async (userId) => {
  const response = await apiClient.get(`/auth/users/${userId}`);
  return response.data.user;
};