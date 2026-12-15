import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getAllUsers,
  getAllShops,
  updateUserRole,
  assignShopkeeper,
} from './api/adminApi';

const MANAGED_ROLES = [
  { value: 'student', label: 'Student' },
  { value: 'faculty', label: 'Faculty' },
  { value: 'shopkeeper', label: 'Shopkeeper' },
];

const ROLE_FILTERS = [
  { value: 'all', label: 'All Roles' },
  { value: 'student', label: 'Student' },
  { value: 'faculty', label: 'Faculty' },
  { value: 'shopkeeper', label: 'Shopkeeper' },
  { value: 'admin', label: 'Admin' },
];

const PAGE_LIMIT = 20;

function AdminUsers() {
  const [users, setUsers] = useState([]);
  const [shops, setShops] = useState([]);
  const [roleDrafts, setRoleDrafts] = useState({});
  const [shopDrafts, setShopDrafts] = useState({});
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({
    total: 0,
    page: 1,
    limit: PAGE_LIMIT,
    totalPages: 1,
  });
  const [totalRegistered, setTotalRegistered] = useState(0);
  const [busyUserId, setBusyUserId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const latestRequestRef = useRef(0);

  // Debounce search input so server-side queries stay responsive while typing
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const loadUsers = useCallback(async () => {
    const requestId = ++latestRequestRef.current;

    try {
      setLoading(true);
      setError('');

      const params = { page, limit: PAGE_LIMIT };
      if (debouncedSearch) params.search = debouncedSearch;
      if (roleFilter !== 'all') params.role = roleFilter;

      const [userResult, shopResult] = await Promise.all([
        getAllUsers(params),
        getAllShops().catch(() => ({ data: [] })),
      ]);

      // Ignore stale responses from earlier requests
      if (requestId !== latestRequestRef.current) return;

      const loadedUsers = userResult.data || [];
      const loadedShops = shopResult.data || [];
      setUsers(loadedUsers);
      setShops(loadedShops);
      setTotalRegistered(
        userResult.totalRegisteredUsers ?? userResult.pagination?.total ?? loadedUsers.length
      );
      setPagination(
        userResult.pagination || {
          total: loadedUsers.length,
          page: 1,
          limit: PAGE_LIMIT,
          totalPages: 1,
        }
      );

      const nextRoles = {};
      const nextShops = {};
      for (const u of loadedUsers) {
        nextRoles[u._id] = u.role;
        const assignedShop = loadedShops.find(
          (s) => s.shopkeeperId && String(s.shopkeeperId._id || s.shopkeeperId) === String(u._id)
        );
        if (assignedShop) {
          nextShops[u._id] = assignedShop._id;
        }
      }
      setRoleDrafts(nextRoles);
      setShopDrafts(nextShops);
    } catch (err) {
      if (requestId !== latestRequestRef.current) return;
      setError(
        err.response?.data?.message || 'Unable to load users.'
      );
    } finally {
      if (requestId === latestRequestRef.current) {
        setLoading(false);
      }
    }
  }, [page, debouncedSearch, roleFilter]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleSearchChange = (e) => {
    setSearchQuery(e.target.value);
    setPage(1);
  };

  const handleClearSearch = () => {
    setSearchQuery('');
    setDebouncedSearch('');
    setPage(1);
  };

  const handleClearAllFilters = () => {
    setSearchQuery('');
    setDebouncedSearch('');
    setRoleFilter('all');
    setPage(1);
  };

  const assignSelectedShop = async (user, shopId) => {
    if (!shopId) return null;

    const targetShop = shops.find((s) => s._id === shopId);
    const existingKeeper = targetShop?.shopkeeperId;
    const existingKeeperId = existingKeeper?._id || existingKeeper;
    let confirmReplace = false;

    if (existingKeeperId && String(existingKeeperId) !== String(user._id)) {
      const ok = window.confirm(
        `${targetShop.name} is already assigned to ${existingKeeper?.name || 'another shopkeeper'}. Replace the existing shopkeeper?`
      );
      if (!ok) return null;
      confirmReplace = true;
    }

    return assignShopkeeper(shopId, user._id, confirmReplace);
  };

  const handleSaveRole = async (user) => {
    const nextRole = roleDrafts[user._id] || user.role;
    const selectedShopId = shopDrafts[user._id] || '';

    try {
      setBusyUserId(user._id);
      setError('');
      setMessage('');

      if (nextRole !== user.role) {
        await updateUserRole(user._id, nextRole);
      }

      if (nextRole === 'shopkeeper' && selectedShopId) {
        const assignedResult = await assignSelectedShop(user, selectedShopId);
        if (assignedResult) {
          setMessage(
            `${user.name} is now a shopkeeper and assigned to ${assignedResult.data?.name || 'the selected shop'}.`
          );
        } else if (nextRole !== user.role) {
          setMessage(`Updated ${user.name}'s role to ${nextRole}.`);
        }
      } else if (nextRole !== user.role) {
        setMessage(
          nextRole !== 'shopkeeper' && user.role === 'shopkeeper'
            ? `Updated ${user.name}'s role to ${nextRole} and cleared previous shop assignment.`
            : `Updated ${user.name}'s role to ${nextRole}.`
        );
      } else {
        setMessage(`No role changes to save for ${user.name}.`);
      }

      await loadUsers();
    } catch (err) {
      setError(
        err.response?.data?.message || 'Unable to update user role.'
      );
    } finally {
      setBusyUserId(null);
    }
  };

  const handleAssignShopOnly = async (user) => {
    const selectedShopId = shopDrafts[user._id] || '';
    if (!selectedShopId) {
      setError('Please select a shop to assign.');
      return;
    }

    try {
      setBusyUserId(user._id);
      setError('');
      setMessage('');

      if (user.role !== 'shopkeeper') {
        await updateUserRole(user._id, 'shopkeeper');
      }

      const assignedResult = await assignSelectedShop(user, selectedShopId);
      if (assignedResult) {
        setMessage(
          `Assigned ${user.name} to ${assignedResult.data?.name || 'selected shop'}.`
        );
      }
      await loadUsers();
    } catch (err) {
      setError(
        err.response?.data?.message || 'Unable to assign shop.'
      );
    } finally {
      setBusyUserId(null);
    }
  };

  const hasActiveFilters = Boolean(debouncedSearch) || roleFilter !== 'all';

  return (
    <div className="min-h-screen bg-background p-6 text-text">
      <div className="mx-auto max-w-6xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="mb-1 text-3xl font-bold text-primary">
              User Management
            </h1>
            <p className="text-muted-text">
              View registered users, search accounts, manage roles, and assign shopkeepers to shops.
            </p>
          </div>

          <button
            type="button"
            onClick={loadUsers}
            className="cursor-pointer rounded-lg bg-primary px-4 py-2 font-medium text-white transition hover:bg-primary-hover"
          >
            Refresh Users
          </button>
        </div>

        {/* Search & Role Filter Bar */}
        <section
          aria-label="Search and filter users"
          className="mb-6 rounded-2xl border border-border bg-surface p-4 shadow-xs"
        >
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative flex flex-1 items-center gap-2">
              <input
                type="search"
                value={searchQuery}
                onChange={handleSearchChange}
                placeholder="Search by full name, email address, or college ID..."
                aria-label="Search users by name, email, or college ID"
                className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm text-text placeholder:text-muted-text/60 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="cursor-pointer whitespace-nowrap rounded-xl border border-border bg-surface-muted px-3.5 py-2.5 text-xs font-semibold text-text transition hover:bg-surface-hover"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <label
                htmlFor="role-filter"
                className="whitespace-nowrap text-xs font-semibold uppercase tracking-wider text-muted-text"
              >
                Role
              </label>
              <select
                id="role-filter"
                value={roleFilter}
                onChange={(e) => {
                  setRoleFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-text outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 md:w-44"
              >
                {ROLE_FILTERS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-text">
            <span>
              Showing <strong className="text-text">{pagination.total}</strong>{' '}
              matching {pagination.total === 1 ? 'user' : 'users'} out of{' '}
              <strong className="text-text">{totalRegistered}</strong> total registered{' '}
              {totalRegistered === 1 ? 'user' : 'users'}
            </span>
            {pagination.totalPages > 1 && (
              <span>
                Page <strong className="text-text">{pagination.page}</strong> of{' '}
                <strong className="text-text">{pagination.totalPages}</strong>
              </span>
            )}
          </div>
        </section>

        {message && (
          <p className="mb-4 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
            {message}
          </p>
        )}

        {error && (
          <p className="mb-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </p>
        )}

        {loading ? (
          <p className="text-muted-text">Loading users...</p>
        ) : users.length === 0 ? (
          <div className="rounded-xl border border-border bg-surface p-8 text-center">
            <p className="text-base font-semibold text-text">
              {hasActiveFilters
                ? 'No matching users found.'
                : 'No users found.'}
            </p>
            <p className="mt-1 text-sm text-muted-text">
              {hasActiveFilters
                ? 'Try adjusting your search term or selecting a different role filter.'
                : 'Registered users will appear here once accounts are created.'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClearAllFilters}
                className="mt-4 cursor-pointer rounded-xl border border-border bg-surface-muted px-4 py-2 text-xs font-semibold text-text transition hover:bg-surface-hover"
              >
                Clear Search &amp; Filters
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto rounded-xl border border-border bg-surface shadow">
              <table className="w-full text-left">
                <thead className="bg-primary text-white">
                  <tr>
                    <th className="p-4">Name</th>
                    <th className="p-4">Email</th>
                    <th className="p-4">College ID</th>
                    <th className="p-4">Role</th>
                    <th className="p-4">Manage Role &amp; Shop</th>
                  </tr>
                </thead>

                <tbody>
                  {users.map((user) => {
                    const draftRole = roleDrafts[user._id] ?? user.role;
                    const isBusy = busyUserId === user._id;
                    const isAdminAccount = user.role === 'admin';

                    return (
                      <tr
                        key={user._id}
                        className="border-b border-border align-top hover:bg-surface-hover transition"
                      >
                        <td className="p-4 font-medium text-text">{user.name}</td>
                        <td className="p-4 text-muted-text">{user.email}</td>
                        <td className="p-4 text-muted-text">
                          {user.collegeId || '—'}
                        </td>
                        <td className="p-4 capitalize text-text">
                          {user.role}
                        </td>
                        <td className="p-4">
                          {isAdminAccount ? (
                            <span className="inline-block rounded-lg border border-border bg-surface-muted px-3 py-1.5 text-xs font-semibold text-muted-text">
                              Admin (Protected)
                            </span>
                          ) : (
                            <div className="flex flex-col gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <select
                                  aria-label={`Role for ${user.name}`}
                                  value={draftRole}
                                  disabled={isBusy}
                                  onChange={(e) =>
                                    setRoleDrafts((prev) => ({
                                      ...prev,
                                      [user._id]: e.target.value,
                                    }))
                                  }
                                  className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm text-text focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-60"
                                >
                                  {MANAGED_ROLES.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleSaveRole(user)}
                                  className="cursor-pointer rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                  {isBusy ? 'Saving...' : 'Save Role'}
                                </button>
                              </div>

                              {draftRole === 'shopkeeper' && shops.length > 0 && (
                                <div className="flex flex-wrap items-center gap-2">
                                  <select
                                    aria-label={`Assign shop for ${user.name}`}
                                    value={shopDrafts[user._id] || ''}
                                    disabled={isBusy}
                                    onChange={(e) =>
                                      setShopDrafts((prev) => ({
                                        ...prev,
                                        [user._id]: e.target.value,
                                      }))
                                    }
                                    className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-text focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-60"
                                  >
                                    <option value="">Select a shop to assign</option>
                                    {shops.map((shop) => {
                                      const keeper = shop.shopkeeperId;
                                      const keeperName = keeper?.name;
                                      const isCurrent =
                                        keeper &&
                                        String(keeper._id || keeper) === String(user._id);
                                      return (
                                        <option key={shop._id} value={shop._id}>
                                          {shop.name}
                                          {isCurrent
                                            ? ' (Current)'
                                            : keeperName
                                              ? ` (Assigned: ${keeperName})`
                                              : ' (Unassigned)'}
                                        </option>
                                      );
                                    })}
                                  </select>

                                  <button
                                    type="button"
                                    disabled={isBusy || !shopDrafts[user._id]}
                                    onClick={() => handleAssignShopOnly(user)}
                                    className="cursor-pointer rounded-lg border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary transition hover:bg-primary hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                                  >
                                    Assign Shop
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {pagination.totalPages > 1 && (
              <div className="mt-5 flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="cursor-pointer rounded-xl border border-border bg-surface px-4 py-2 text-xs font-semibold text-text transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
                >
                  ← Previous
                </button>
                <span className="text-xs text-muted-text">
                  Page {pagination.page} of {pagination.totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= pagination.totalPages}
                  onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                  className="cursor-pointer rounded-xl border border-border bg-surface px-4 py-2 text-xs font-semibold text-text transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Next →
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default AdminUsers;
