import client from './client';

const USER_API_PREFIX = '/api/v1/users';

export const userApi = {
  getProfile: () => client.get(`${USER_API_PREFIX}/profile`).then((r) => r.data),
  updateProfile: (data) => client.patch(`${USER_API_PREFIX}/profile`, data).then((r) => r.data),
  deleteProfile: () => client.delete(`${USER_API_PREFIX}/profile`).then((r) => r.data),
};

