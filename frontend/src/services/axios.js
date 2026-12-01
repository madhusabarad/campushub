import axios from 'axios';
import { apiUrl } from './apiConfig';

const api = axios.create({
  baseURL: apiUrl('/api'),
});

// Automatically attach login token
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('campushub_token');

    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
  },
  (error) => Promise.reject(error)
);

export default api;