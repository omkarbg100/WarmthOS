import axios from 'axios';

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api';
export const AUTH_MODE = (import.meta.env.VITE_AUTH_MODE || 'local').toLowerCase();

export const api = axios.create({ baseURL: API_BASE_URL, timeout: 15000 });

export function setAuthToken(token) {
  if (token) api.defaults.headers.common.Authorization = `Bearer ${token}`;
  else delete api.defaults.headers.common.Authorization;
}

api.interceptors.response.use(
  (r) => r,
  (err) => {
    const message = err?.response?.data?.error?.message || err.message || 'Request failed';
    const wrapped = new Error(message);
    wrapped.status = err?.response?.status;
    wrapped.code = err?.response?.data?.error?.code;
    wrapped.details = err?.response?.data?.error?.details;
    wrapped.response = err?.response;
    return Promise.reject(wrapped);
  },
);
