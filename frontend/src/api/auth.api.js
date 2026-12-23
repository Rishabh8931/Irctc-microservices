import client from './client';

const API_PREFIX = '/api/v1/auth';
const USER_API_PREFIX = '/api/v1/users';

export const authApi = {
  sendOtp: (data) => client.post(`${API_PREFIX}/send-otp`, data).then((r) => r.data),
  verifyOtp: (otp) => client.post(`${API_PREFIX}/verify-otp`, { otp }).then((r) => r.data),
  login: (email, password) => client.post(`${API_PREFIX}/login`, { email, password }).then((r) => r.data),
  googleAuth: (idToken) => client.post(`${API_PREFIX}/google`, { idToken }).then((r) => r.data),
  getProfile: () => client.get(`${USER_API_PREFIX}/profile`).then((r) => r.data),
  updateProfile: (data) => client.patch(`${USER_API_PREFIX}/profile`, data).then((r) => r.data),
  deleteProfile: () => client.delete(`${USER_API_PREFIX}/profile`).then((r) => r.data),
};
