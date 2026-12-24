import client from './client';
import { userApi } from './user.api';

const API_PREFIX = '/api/v1/auth';

export const authApi = {
  sendOtp: (data) => client.post(`${API_PREFIX}/send-otp`, data).then((r) => r.data),
  verifyOtp: (otp) => client.post(`${API_PREFIX}/verify-otp`, { otp }).then((r) => r.data),
  login: (email, password) => client.post(`${API_PREFIX}/login`, { email, password }).then((r) => r.data),
  googleAuth: (idToken) => client.post(`${API_PREFIX}/google`, { idToken }).then((r) => r.data),
  getProfile: userApi.getProfile,
  updateProfile: userApi.updateProfile,
  deleteProfile: userApi.deleteProfile,
};
