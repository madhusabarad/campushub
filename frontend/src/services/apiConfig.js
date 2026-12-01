const rawBaseUrl = import.meta.env.VITE_API_BASE_URL || '';

// Strip trailing slashes so `${API_BASE_URL}/api/...` stays well-formed
export const API_BASE_URL = rawBaseUrl.replace(/\/+$/, '');

export function apiUrl(path) {
  if (!path) return API_BASE_URL;
  if (/^https?:\/\//i.test(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalizedPath}`;
}
