import api from '../services/axios';

// Get admin dashboard statistics
export const getAdminStats = async () => {
  const response = await api.get('/admin/stats');
  return response.data;
};

// Get all users (supports optional { search, role, page, limit })
export const getAllUsers = async (params = {}) => {
  const response = await api.get('/admin/users', { params });
  return response.data;
};

// Update a non-admin user's role
export const updateUserRole = async (userId, role) => {
  const response = await api.patch(`/admin/users/${userId}/role`, { role });
  return response.data;
};

// Get all shops
export const getAllShops = async () => {
  const response = await api.get('/admin/shops');
  return response.data;
};

// Get all orders
export const getAllOrders = async () => {
  const response = await api.get('/admin/orders');
  return response.data;
};

// Assign a shopkeeper to a shop
export const assignShopkeeper = async (shopId, shopkeeperId, confirmReplace = false) => {
  const response = await api.patch(
    `/admin/shops/${shopId}/assign-shopkeeper`,
    { shopkeeperId, confirmReplace }
  );
  return response.data;
};