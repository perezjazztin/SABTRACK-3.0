'use client';

import { Pagination } from '@/components/ui/Pagination';
import { useDebouncedSearch, usePagedListing } from '@/lib/pagination';
import React, { useState, useEffect, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { PortalNavigationSkeleton, SkeletonTableRows } from '@/components/ui/SystemStates';
import { useAuth } from '@/lib/auth-context';
import { MIN_PASSWORD_LENGTH, evaluatePasswordPolicy } from '@/lib/password-policy';
import { useOptionalNotifications } from '@/lib/notification-context';
import {
  MarkAllReadButton,
  ModuleNotificationBanner,
  UnreadDotPill,
} from '@/components/dashboard/UnreadControls';
import {
  AdminPageHeader,
  AdminKpiCard,
  AdminFeedbackBanner,
  AdminModal,
  AdminConfirmDialog,
  ADMIN_SURFACE,
  ADMIN_INPUT,
  ADMIN_SELECT,
  ADMIN_BTN_PRIMARY,
  ADMIN_BTN_LIME,
  ADMIN_BTN_SECONDARY,
  ADMIN_BTN_GHOST_LIGHT,
  ADMIN_TH,
  ADMIN_DISPLAY,
} from '@/components/admin/AdminUI';
import {
  getUsers,
  getUserDetail,
  createUser,
  updateUserStatus,
  updateUserRole,
  archiveUser,
  restoreUser,
  deleteUser,
} from '@/lib/api-client';
import { AdminUserItem, UserCreatePayload, UserDetailItem } from '@/types/users';
import { UserRole } from '@/types/auth';
import {
  Users,
  UserPlus,
  Shield,
  Search,
  RefreshCw,
  Lock,
  Mail,
  UserCheck,
  ShieldAlert,
  Trash2,
  Archive,
  RotateCcw,
  Eye,
} from 'lucide-react';

const ROLE_BADGES: Record<
  UserRole,
  { label: string; bg: string; text: string; border: string }
> = {
  RESIDENT: {
    label: 'Resident',
    bg: 'bg-emerald-50',
    text: 'text-emerald-800',
    border: 'border-emerald-200',
  },
  BARANGAY_STAFF: {
    label: 'Barangay Staff',
    bg: 'bg-sky-50',
    text: 'text-sky-800',
    border: 'border-sky-200',
  },
  BARANGAY_ADMIN: {
    label: 'Barangay Admin',
    bg: 'bg-violet-50',
    text: 'text-violet-800',
    border: 'border-violet-200',
  },
};

function AdminUsersContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user: currentUser, hasPermission } = useAuth();
  const { isEntityUnread, markEntityRead } = useOptionalNotifications();

  const isAdmin =
    currentUser?.role === 'BARANGAY_ADMIN' && hasPermission('users:manage');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const queryRole = searchParams?.get('role');
  useEffect(() => {
    if (queryRole) {
      const upper = queryRole.toUpperCase();
      if (['ALL', 'RESIDENT', 'BARANGAY_STAFF', 'BARANGAY_ADMIN'].includes(upper)) {
        setRoleFilter(upper);
      }
    } else {
      setRoleFilter('ALL');
    }
  }, [queryRole]);

  const handleRoleFilterChange = (role: string) => {
    setRoleFilter(role);
    const url = role === 'ALL' ? '/admin/users' : `/admin/users?role=${role}`;
    router.replace(url, { scroll: false });
  };

  // Modal & confirm state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [toggleTarget, setToggleTarget] = useState<AdminUserItem | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<AdminUserItem | null>(null);
  const [archiveReason, setArchiveReason] = useState('');
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<AdminUserItem | null>(null);
  const [restoreReason, setRestoreReason] = useState('');
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [inspectDetail, setInspectDetail] = useState<UserDetailItem | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AdminUserItem | null>(null);
  const [formData, setFormData] = useState<UserCreatePayload>({
    email: '',
    password: '',
    full_name: '',
    role: 'BARANGAY_STAFF',
  });

  const showToast = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    if (type === 'success') {
      setTimeout(() => setFeedback(null), 5000);
    }
  };

  const canReadUsers = currentUser?.role === 'BARANGAY_ADMIN' && hasPermission('users:read');
  const query = useDebouncedSearch(search);
  const loadPage = useCallback((page: number, pageSize: number) => getUsers({
    role: roleFilter !== 'ALL' ? roleFilter : undefined,
    isActive: statusFilter === 'ACTIVE' ? true : statusFilter === 'DEACTIVATED' ? false : undefined,
    lifecycle:
      statusFilter === 'ARCHIVED'
        ? 'ARCHIVED'
        : statusFilter === 'ALL_INCLUDING_ARCHIVED'
        ? 'ALL'
        : undefined,
    search: query || undefined,
    page, pageSize,
  }), [roleFilter, statusFilter, query]);
  const { data, loading, error, refresh: loadUsers, controls } = usePagedListing(
    loadPage, JSON.stringify([roleFilter, statusFilter, query]), 20, canReadUsers,
  );
  const users = data?.items ?? [];

  const handleInspectUser = async (targetUser: AdminUserItem) => {
    setInspectLoading(true);
    try {
      const detail = await getUserDetail(targetUser.id);
      setInspectDetail(detail);
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to load account details.');
    } finally {
      setInspectLoading(false);
    }
  };

  const requestArchiveUser = (targetUser: AdminUserItem) => {
    if (targetUser.id === currentUser?.id) {
      showToast('error', 'You cannot archive your own administrative account.');
      return;
    }
    setArchiveReason('');
    setArchiveError(null);
    setArchiveTarget(targetUser);
  };

  const handleConfirmArchiveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!archiveTarget) return;
    const cleanReason = archiveReason.trim();
    if (cleanReason.length < 3) {
      setArchiveError('Please provide an administrative reason (at least 3 characters).');
      return;
    }
    setArchiveError(null);
    setIsSubmitting(true);
    try {
      await archiveUser(archiveTarget.id, cleanReason);
      showToast(
        'success',
        `${archiveTarget.full_name} has been archived. System access was revoked while historical records remain preserved.`,
      );
      setArchiveTarget(null);
      setArchiveReason('');
      await loadUsers();
    } catch (err: unknown) {
      setArchiveError(err instanceof Error ? err.message : 'Failed to archive account.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const requestRestoreUser = (targetUser: AdminUserItem) => {
    setRestoreReason('');
    setRestoreError(null);
    setRestoreTarget(targetUser);
  };

  const handleConfirmRestoreUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restoreTarget) return;
    const cleanReason = restoreReason.trim();
    if (cleanReason.length < 3) {
      setRestoreError('Please provide restoration remarks (at least 3 characters).');
      return;
    }
    setRestoreError(null);
    setIsSubmitting(true);
    try {
      await restoreUser(restoreTarget.id, cleanReason);
      showToast('success', `${restoreTarget.full_name} has been restored cleanly.`);
      setRestoreTarget(null);
      setRestoreReason('');
      setInspectDetail(null);
      await loadUsers();
    } catch (err: unknown) {
      setRestoreError(err instanceof Error ? err.message : 'Failed to restore account.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const requestToggleStatus = (targetUser: AdminUserItem) => {
    if (targetUser.id === currentUser?.id && targetUser.is_active) {
      showToast('error', 'You cannot deactivate your own administrative account.');
      return;
    }
    setToggleTarget(targetUser);
  };

  const handleConfirmToggleStatus = async () => {
    if (!toggleTarget) return;
    setIsSubmitting(true);
    try {
      await updateUserStatus(toggleTarget.id, !toggleTarget.is_active);
      showToast(
        'success',
        toggleTarget.is_active
          ? `${toggleTarget.full_name} has been deactivated.`
          : `${toggleTarget.full_name} has been reactivated.`
      );
      setToggleTarget(null);
      await loadUsers();
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to update user status');
    } finally {
      setIsSubmitting(false);
    }
  };

  const requestDeleteUser = (targetUser: AdminUserItem) => {
    if (targetUser.id === currentUser?.id) {
      showToast('error', 'You cannot delete your own administrative account.');
      return;
    }
    setDeleteTarget(targetUser);
  };

  const handleConfirmDeleteUser = async () => {
    if (!deleteTarget) return;
    setIsSubmitting(true);
    try {
      await deleteUser(deleteTarget.id, 'Unused account removal verified via admin audit');
      showToast('success', `${deleteTarget.full_name} has been permanently deleted.`);
      setDeleteTarget(null);
      setInspectDetail(null);
      await loadUsers();
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to delete user account');
      setDeleteTarget(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRoleChange = async (targetUser: AdminUserItem, newRole: UserRole) => {
    if (targetUser.id === currentUser?.id && newRole !== 'BARANGAY_ADMIN') {
      showToast('error', 'You cannot revoke your own administrative privileges.');
      return;
    }

    try {
      await updateUserRole(targetUser.id, newRole);
      showToast('success', `Updated role for ${targetUser.full_name}.`);
      await loadUsers();
    } catch (err: unknown) {
      showToast('error', err instanceof Error ? err.message : 'Failed to update user role');
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const passwordCheck = evaluatePasswordPolicy(formData.password);
    if (!passwordCheck.valid) {
      setFormError(
        passwordCheck.errorMessage ??
          'Password must be at least 6 characters with an uppercase letter, lowercase letter, and number.'
      );
      return;
    }
    setIsSubmitting(true);
    try {
      await createUser(formData);
      setIsCreateOpen(false);
      setFormData({
        email: '',
        password: '',
        full_name: '',
        role: 'BARANGAY_STAFF',
      });
      showToast('success', 'New system account provisioned successfully.');
      await loadUsers();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Failed to provision account');
    } finally {
      setIsSubmitting(false);
    }
  };

  // KPI Calculations
  const totalCount = data?.total ?? 0;
  const staffAdminCount = data?.counts?.personnel ?? users.filter((u) =>
    ['BARANGAY_STAFF', 'BARANGAY_ADMIN'].includes(u.role)
  ).length;
  const residentCount = data?.counts?.residents ?? users.filter((u) => u.role === 'RESIDENT').length;
  const archivedCount = data?.counts?.archived ?? users.filter((u) => u.is_archived).length;
  const deactivatedCount = data?.counts?.deactivated ?? users.filter((u) => !u.is_active && !u.is_archived).length;

  return (
    <ProtectedRoute
      requiredRole={['BARANGAY_ADMIN']}
      requiredPermission="users:read"
      moduleName="User & Access Management"
    >
      <div className="space-y-6">
        <AdminPageHeader
          badge={isAdmin ? 'Barangay Admin Authorization' : 'Governance Overview'}
          subtitleTag="Barangay Sabang RBAC"
          title="User & Personnel Governance"
          description={
            isAdmin
              ? 'Manage least-privilege role assignments, provision Barangay Staff accounts, and govern active citizen access across SABTRACK.'
              : 'Barangay Sabang personnel and resident directory summary view.'
          }
          icon={Users}
          actions={
            <>
              {isAdmin && <MarkAllReadButton module="users" />}
              <button
                type="button"
                onClick={() => loadUsers()}
                disabled={loading}
                className={ADMIN_BTN_GHOST_LIGHT}
                title="Refresh roster"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setFormError(null);
                    setIsCreateOpen(true);
                  }}
                  className={ADMIN_BTN_LIME}
                >
                  <UserPlus className="h-4 w-4" />
                  Provision Account
                </button>
              )}
            </>
          }
        />

        {feedback && (
          <AdminFeedbackBanner
            type={feedback.type}
            text={feedback.text}
            onDismiss={() => setFeedback(null)}
          />
        )}

        {/* Summary Metric Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <AdminKpiCard
            label="Total Accounts"
            value={totalCount}
            hint="System identities on record"
            icon={Users}
            tone="slate"
          />
          <AdminKpiCard
            label="Barangay Personnel"
            value={staffAdminCount}
            hint="Staff review & Admin council"
            icon={Shield}
            tone="sky"
          />
          <AdminKpiCard
            label="Community Residents"
            value={residentCount}
            hint="Verified reporting citizens"
            icon={UserCheck}
            tone="emerald"
          />
          <AdminKpiCard
            label="Deactivated & Archived"
            value={deactivatedCount + archivedCount}
            hint={`${deactivatedCount} suspended · ${archivedCount} archived`}
            icon={ShieldAlert}
            tone={deactivatedCount + archivedCount > 0 ? 'rose' : 'slate'}
          />
        </div>

        {isAdmin ? (
          <>
            {/* Filter and Search Bar */}
            <section className={`${ADMIN_SURFACE} p-5`}>
              <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                <div className="relative w-full xl:max-w-sm">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search by full name or email..."
                    aria-label="Search accounts"
                    value={search} maxLength={255}
                    onChange={(e) => setSearch(e.target.value)}
                    className={`${ADMIN_INPUT} py-2 pl-10 pr-4 text-xs`}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <div className="inline-flex flex-wrap rounded-xl border border-emerald-900/10 bg-[#f0f7f2] p-1">
                    <button
                      type="button"
                      onClick={() => setStatusFilter('ALL')}
                      className={`rounded-lg px-2.5 py-1 font-bold transition-colors ${
                        statusFilter !== 'ARCHIVED' && statusFilter !== 'ALL_INCLUDING_ARCHIVED'
                          ? 'bg-[#082f23] text-white'
                          : 'text-slate-600 hover:text-emerald-900'
                      }`}
                    >
                      Active &amp; Suspended
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusFilter('ARCHIVED')}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-bold transition-colors ${
                        statusFilter === 'ARCHIVED'
                          ? 'bg-[#082f23] text-white'
                          : 'text-slate-600 hover:text-emerald-900'
                      }`}
                    >
                      <Archive className="h-3 w-3" />
                      Archived{archivedCount > 0 ? ` (${archivedCount})` : ''}
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusFilter('ALL_INCLUDING_ARCHIVED')}
                      className={`rounded-lg px-2.5 py-1 font-bold transition-colors ${
                        statusFilter === 'ALL_INCLUDING_ARCHIVED'
                          ? 'bg-[#082f23] text-white'
                          : 'text-slate-600 hover:text-emerald-900'
                      }`}
                    >
                      All Accounts
                    </button>
                  </div>

                  <select
                    value={roleFilter}
                    onChange={(e) => handleRoleFilterChange(e.target.value)}
                    aria-label="Filter by account role"
                    className={`${ADMIN_SELECT} w-auto py-2 text-xs font-semibold`}
                  >
                    <option value="ALL">All Roles</option>
                    <option value="RESIDENT">Residents</option>
                    <option value="BARANGAY_STAFF">Barangay Staff</option>
                    <option value="BARANGAY_ADMIN">Barangay Admin</option>
                  </select>

                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    aria-label="Filter by account status"
                    className={`${ADMIN_SELECT} w-auto py-2 text-xs font-semibold`}
                  >
                    <option value="ALL">Operational Statuses</option>
                    <option value="ACTIVE">Active Only</option>
                    <option value="DEACTIVATED">Suspended Only</option>
                    <option value="ARCHIVED">Archived Only</option>
                    <option value="ALL_INCLUDING_ARCHIVED">All Lifecycle States</option>
                  </select>
                </div>
              </div>
            </section>

            {error && (
              <div className="flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
                <span className="font-semibold">{error}</span>
                <button
                  type="button"
                  onClick={() => loadUsers()}
                  className="font-bold underline hover:no-underline"
                >
                  Retry
                </button>
              </div>
            )}

            {/* User Roster Table */}
            <section className={`${ADMIN_SURFACE} overflow-hidden`}>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-emerald-900/10 bg-[#f0f7f2]">
                      <th className={ADMIN_TH}>User</th>
                      <th className={ADMIN_TH}>Role Assignment</th>
                      <th className={ADMIN_TH}>Account Status</th>
                      <th className={ADMIN_TH}>Created Date</th>
                      <th className={`${ADMIN_TH} text-right`}>Access Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {loading && users.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-0">
                          <SkeletonTableRows rows={5} columns={5} />
                        </td>
                      </tr>
                    ) : users.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-12 text-center text-slate-400">
                          No accounts found matching search criteria.
                        </td>
                      </tr>
                    ) : (
                      users.map((u) => {
                        const roleBadge = ROLE_BADGES[u.role] || ROLE_BADGES.RESIDENT;
                        const isSelf = u.id === currentUser?.id;
                        const unread = isEntityUnread('user', u.id);

                        return (
                          <tr
                            key={u.id}
                            onClick={() => unread && void markEntityRead('user', u.id)}
                            className={`transition-colors hover:bg-emerald-50/40 ${
                              unread ? 'cursor-pointer bg-[#f6fee8]' : ''
                            }`}
                          >
                            <td className="px-4 py-3.5">
                              <div className="space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-bold text-slate-900">{u.full_name}</span>
                                  {isSelf && (
                                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                                      You
                                    </span>
                                  )}
                                  {unread && <UnreadDotPill label="New" />}
                                </div>
                                <p className="flex items-center gap-1 text-[11px] text-slate-500">
                                  <Mail className="h-3 w-3 text-slate-400" />
                                  <span>{u.email}</span>
                                </p>
                              </div>
                            </td>

                            <td className="px-4 py-3.5" onClick={(e) => e.stopPropagation()}>
                              <select
                                value={u.role}
                                disabled={isSelf || Boolean(u.is_archived)}
                                aria-label={`Role for ${u.full_name}`}
                                onChange={(e) => {
                                  if (unread) void markEntityRead('user', u.id);
                                  handleRoleChange(u, e.target.value as UserRole);
                                }}
                                className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-bold focus:outline-none focus:ring-2 focus:ring-emerald-600/20 disabled:opacity-80 ${roleBadge.bg} ${roleBadge.text} ${roleBadge.border}`}
                              >
                                <option value="RESIDENT">Resident</option>
                                <option value="BARANGAY_STAFF">Barangay Staff</option>
                                <option value="BARANGAY_ADMIN">Barangay Admin</option>
                              </select>
                            </td>

                            <td className="px-4 py-3.5">
                              {u.is_archived ? (
                                <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                                  <span className="mr-1.5 h-1.5 w-1.5 rounded-full bg-amber-500" />
                                  Archived
                                </span>
                              ) : u.is_active ? (
                                <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                                  <span className="mr-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500" />
                                  Active
                                </span>
                              ) : (
                                <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-800">
                                  <span className="mr-1.5 h-1.5 w-1.5 rounded-full bg-rose-500" />
                                  Deactivated
                                </span>
                              )}
                            </td>

                            <td className="px-4 py-3.5 text-[11px] text-slate-500">
                              {new Date(u.created_at).toLocaleDateString()}
                            </td>

                            <td
                              className="px-4 py-3.5 text-right"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center gap-1.5">
                                {unread && (
                                  <button
                                    type="button"
                                    onClick={() => void markEntityRead('user', u.id)}
                                    className="rounded-full border border-emerald-700/20 bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-900 hover:bg-[#b6f23a]/35"
                                  >
                                    Mark read
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={inspectLoading}
                                  onClick={() => {
                                    if (unread) void markEntityRead('user', u.id);
                                    void handleInspectUser(u);
                                  }}
                                  aria-label={`Inspect ${u.full_name}`}
                                  title={`Inspect ${u.full_name} details & historical records`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
                                >
                                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                                {u.is_archived ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (unread) void markEntityRead('user', u.id);
                                      requestRestoreUser(u);
                                    }}
                                    aria-label={`Restore ${u.full_name}`}
                                    className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50/80 px-2.5 py-1.5 text-xs font-bold text-emerald-800 transition-colors hover:bg-emerald-100"
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                    Restore
                                  </button>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (unread) void markEntityRead('user', u.id);
                                        requestToggleStatus(u);
                                      }}
                                      disabled={isSelf && u.is_active}
                                      className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                                        u.is_active
                                          ? 'border-rose-200 bg-rose-50/70 text-rose-700 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-35'
                                          : 'border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100'
                                      }`}
                                    >
                                      {u.is_active ? 'Deactivate' : 'Reactivate'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (unread) void markEntityRead('user', u.id);
                                        requestArchiveUser(u);
                                      }}
                                      disabled={isSelf}
                                      aria-label={`Archive ${u.full_name}`}
                                      title={isSelf ? 'Cannot archive your own account' : `Archive ${u.full_name}`}
                                      className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-xs font-bold text-amber-800 transition-colors hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-35"
                                    >
                                      <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                                      Archive
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
                <div className="p-3"><Pagination {...controls} total={totalCount} label="accounts" /></div>
              </div>
            </section>
          </>
        ) : (
          <div className="space-y-4">
            <ModuleNotificationBanner module="users" title="Account activity updates" />
            <section className={`${ADMIN_SURFACE} space-y-5 p-8 text-center sm:p-12`}>
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl border border-emerald-900/10 bg-emerald-50 text-emerald-800">
                <Lock className="h-7 w-7" />
              </div>
              <div className="mx-auto max-w-md space-y-2">
                <h2 className={`${ADMIN_DISPLAY} text-base font-extrabold text-emerald-950 sm:text-lg`}>
                  User Roster &amp; Access Controls Restricted
                </h2>
                <p className="text-xs leading-relaxed text-slate-600">
                  The detailed user directory table, role assignments, and account deactivation controls are restricted to Barangay Administrators in accordance with local governance protocols.
                </p>
              </div>
              <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-900/10 bg-slate-100 px-4 py-2 font-mono text-xs font-semibold text-slate-700">
                <Shield className="h-4 w-4 text-emerald-700" />
                <span>Administrative Role Level Required: BARANGAY_ADMIN</span>
              </div>
            </section>
          </div>
        )}

        {/* Account Provisioning Modal */}
        <AdminModal
          isOpen={isAdmin && isCreateOpen}
          onClose={() => setIsCreateOpen(false)}
          title="Provision System Account"
          subtitle="Create a new authenticated Barangay Staff, Admin, or Resident account."
          icon={UserPlus}
        >
          <form onSubmit={handleCreateSubmit} className="space-y-4 text-xs">
            {formError && (
              <AdminFeedbackBanner
                type="error"
                text={formError}
                onDismiss={() => setFormError(null)}
              />
            )}

            <div>
              <label className="mb-1.5 block font-bold uppercase tracking-wider text-slate-600">
                Full Name
              </label>
              <input
                type="text"
                required
                placeholder="e.g., Kagawad Maria Santos"
                value={formData.full_name}
                onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                className={ADMIN_INPUT}
              />
            </div>

            <div>
              <label className="mb-1.5 block font-bold uppercase tracking-wider text-slate-600">
                Email Address
              </label>
              <input
                type="email"
                required
                placeholder="maria.santos@sabtrack.local"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className={ADMIN_INPUT}
              />
            </div>

            <div>
              <label className="mb-1.5 block font-bold uppercase tracking-wider text-slate-600">
                Assign Role
              </label>
              <select
                value={formData.role}
                onChange={(e) => setFormData({ ...formData, role: e.target.value as UserRole })}
                className={ADMIN_SELECT}
              >
                <option value="BARANGAY_STAFF">Barangay Staff (Complaint Reviewer)</option>
                <option value="BARANGAY_ADMIN">Barangay Admin (Full Council Privileges)</option>
                <option value="RESIDENT">Resident (Reporting &amp; Gamification)</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block font-bold uppercase tracking-wider text-slate-600">
                Initial Password
              </label>
              <input
                type="password"
                required
                minLength={MIN_PASSWORD_LENGTH}
                placeholder="At least 6 characters (A-Z, a-z, 0-9)"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                className={ADMIN_INPUT}
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Requires at least 6 characters, one uppercase letter, one lowercase letter, and one number.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className={ADMIN_BTN_SECONDARY}
              >
                Cancel
              </button>
              <button type="submit" disabled={isSubmitting} className={ADMIN_BTN_PRIMARY}>
                {isSubmitting ? 'Provisioning...' : 'Confirm Account'}
              </button>
            </div>
          </form>
        </AdminModal>

        {/* Deactivate / Reactivate Account Confirmation */}
        <AdminConfirmDialog
          isOpen={Boolean(toggleTarget)}
          title={
            toggleTarget?.is_active
              ? `Deactivate ${toggleTarget.full_name}?`
              : `Reactivate ${toggleTarget?.full_name}?`
          }
          message={
            toggleTarget?.is_active
              ? 'This account will immediately lose sign-in access until reactivated by a Barangay Administrator.'
              : 'This restores portal sign-in permissions for this user.'
          }
          confirmLabel={toggleTarget?.is_active ? 'Deactivate Account' : 'Reactivate Account'}
          tone={toggleTarget?.is_active ? 'danger' : 'primary'}
          busy={isSubmitting}
          onConfirm={handleConfirmToggleStatus}
          onCancel={() => setToggleTarget(null)}
        />

        {/* Archive Account Confirmation with Mandatory Remarks */}
        <AdminModal
          isOpen={Boolean(archiveTarget)}
          onClose={() => setArchiveTarget(null)}
          title="Archive account?"
          subtitle={archiveTarget ? `${archiveTarget.full_name} (${archiveTarget.email})` : undefined}
          icon={Archive}
          maxWidthClass="max-w-md"
        >
          <form onSubmit={handleConfirmArchiveUser} className="space-y-4 text-xs">
            <p className="leading-relaxed text-slate-600">
              This account will no longer be able to access SABTRACK. Existing announcements, operational activities, and necessary historical records will be preserved.
            </p>
            {archiveError && (
              <AdminFeedbackBanner
                type="error"
                text={archiveError}
                onDismiss={() => setArchiveError(null)}
              />
            )}
            <div>
              <label
                htmlFor="archive-account-reason"
                className="mb-1.5 block font-bold uppercase tracking-wider text-slate-600"
              >
                Archival Reason / Administrative Remarks *
              </label>
              <textarea
                id="archive-account-reason"
                rows={3}
                value={archiveReason}
                onChange={(e) => setArchiveReason(e.target.value)}
                placeholder="e.g., Staff term ended; preserving official barangay bulletins and review logs."
                className={ADMIN_INPUT}
                required
              />
            </div>
            <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setArchiveTarget(null)}
                disabled={isSubmitting}
                className={ADMIN_BTN_SECONDARY}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-amber-700 disabled:opacity-50"
              >
                {isSubmitting ? 'Archiving...' : 'Confirm Archive'}
              </button>
            </div>
          </form>
        </AdminModal>

        {/* Restore Account Confirmation with Mandatory Remarks */}
        <AdminModal
          isOpen={Boolean(restoreTarget)}
          onClose={() => setRestoreTarget(null)}
          title="Restore archived account?"
          subtitle={restoreTarget ? `${restoreTarget.full_name} (${restoreTarget.role})` : undefined}
          icon={RotateCcw}
          maxWidthClass="max-w-md"
        >
          <form onSubmit={handleConfirmRestoreUser} className="space-y-4 text-xs">
            <p className="leading-relaxed text-slate-600">
              Restoring re-enables account access under its assigned role while preserving historical records. Previously revoked sessions remain invalidated.
            </p>
            {restoreError && (
              <AdminFeedbackBanner
                type="error"
                text={restoreError}
                onDismiss={() => setRestoreError(null)}
              />
            )}
            <div>
              <label
                htmlFor="restore-account-reason"
                className="mb-1.5 block font-bold uppercase tracking-wider text-slate-600"
              >
                Restoration Reason / Remarks *
              </label>
              <textarea
                id="restore-account-reason"
                rows={3}
                value={restoreReason}
                onChange={(e) => setRestoreReason(e.target.value)}
                placeholder="e.g., Reappointed to Barangay Sabang personnel duties."
                className={ADMIN_INPUT}
                required
              />
            </div>
            <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setRestoreTarget(null)}
                disabled={isSubmitting}
                className={ADMIN_BTN_SECONDARY}
              >
                Cancel
              </button>
              <button type="submit" disabled={isSubmitting} className={ADMIN_BTN_PRIMARY}>
                {isSubmitting ? 'Restoring...' : 'Restore Account'}
              </button>
            </div>
          </form>
        </AdminModal>

        {/* Account Lifecycle & Historical Contributions Inspector Modal */}
        <AdminModal
          isOpen={Boolean(inspectDetail)}
          onClose={() => setInspectDetail(null)}
          title={inspectDetail ? inspectDetail.full_name : 'Account Details'}
          subtitle={inspectDetail ? `${inspectDetail.email} · ${inspectDetail.role}` : undefined}
          icon={Eye}
          maxWidthClass="max-w-xl"
        >
          {inspectDetail && (
            <div className="space-y-4 text-xs">
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/75 p-3.5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-800">Account Lifecycle Status</span>
                  {inspectDetail.is_archived ? (
                    <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                      Archived
                    </span>
                  ) : inspectDetail.is_active ? (
                    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                      Active
                    </span>
                  ) : (
                    <span className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-800">
                      Deactivated
                    </span>
                  )}
                </div>
                {inspectDetail.archived_at && (
                  <p className="text-slate-600">
                    Archived on {new Date(inspectDetail.archived_at).toLocaleString()}
                    {inspectDetail.archived_by_name ? ` by ${inspectDetail.archived_by_name}` : ''}
                    {inspectDetail.archive_reason ? ` — Reason: ${inspectDetail.archive_reason}` : ''}
                  </p>
                )}
                {inspectDetail.restored_at && (
                  <p className="text-emerald-800">
                    Last restored on {new Date(inspectDetail.restored_at).toLocaleString()}
                    {inspectDetail.restored_by_name ? ` by ${inspectDetail.restored_by_name}` : ''}
                    {inspectDetail.restore_reason ? ` — Remarks: ${inspectDetail.restore_reason}` : ''}
                  </p>
                )}
              </div>

              <div>
                <h4 className="mb-2 font-bold uppercase tracking-wider text-slate-600">
                  Preserved Historical Contributions
                </h4>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                    <span className="text-slate-500">Announcements</span>
                    <p className="text-sm font-extrabold text-slate-900">{inspectDetail.contributions.announcements_count}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                    <span className="text-slate-500">Waste Reports</span>
                    <p className="text-sm font-extrabold text-slate-900">{inspectDetail.contributions.reports_submitted_count}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                    <span className="text-slate-500">Report Reviews</span>
                    <p className="text-sm font-extrabold text-slate-900">{inspectDetail.contributions.report_status_changes_count}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                    <span className="text-slate-500">Claims / Reviews</span>
                    <p className="text-sm font-extrabold text-slate-900">
                      {inspectDetail.contributions.claims_submitted_count + inspectDetail.contributions.claims_reviewed_count}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                    <span className="text-slate-500">Points Ledger</span>
                    <p className="text-sm font-extrabold text-slate-900">
                      {inspectDetail.contributions.points_ledger_count + inspectDetail.contributions.article_awards_count}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                    <span className="text-slate-500">Advisories &amp; Rewards</span>
                    <p className="text-sm font-extrabold text-slate-900">
                      {inspectDetail.contributions.advisories_created_count +
                        inspectDetail.contributions.redemptions_submitted_count +
                        inspectDetail.contributions.redemptions_reviewed_count}
                    </p>
                  </div>
                </div>
              </div>

              {inspectDetail.audit_trail.length > 0 && (
                <div>
                  <h4 className="mb-1.5 font-bold uppercase tracking-wider text-slate-600">
                    Recent Governance Audit Log
                  </h4>
                  <ul className="max-h-36 space-y-1.5 overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
                    {inspectDetail.audit_trail.map((entry) => (
                      <li key={entry.id} className="text-[11px] text-slate-600">
                        <span className="font-bold text-slate-800">{entry.event_type}</span>
                        {entry.actor_name ? ` by ${entry.actor_name}` : ''} ·{' '}
                        {new Date(entry.created_at).toLocaleString()}
                        {entry.details ? ` — ${entry.details}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                {inspectDetail.contributions.has_protected_records ? (
                  <p className="text-[11px] font-medium text-amber-800">
                    Protected historical records exist. Permanent deletion is blocked; use Archive / Restore instead.
                  </p>
                ) : inspectDetail.id !== currentUser?.id ? (
                  <button
                    type="button"
                    onClick={() => requestDeleteUser(inspectDetail)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Permanently Delete Unused Account
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  {inspectDetail.is_archived ? (
                    <button
                      type="button"
                      onClick={() => {
                        const target = inspectDetail;
                        setInspectDetail(null);
                        requestRestoreUser(target);
                      }}
                      className={ADMIN_BTN_PRIMARY}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Restore Account
                    </button>
                  ) : inspectDetail.id !== currentUser?.id ? (
                    <button
                      type="button"
                      onClick={() => {
                        const target = inspectDetail;
                        setInspectDetail(null);
                        requestArchiveUser(target);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      Archive
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setInspectDetail(null)}
                    className={ADMIN_BTN_SECONDARY}
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          )}
        </AdminModal>

        {/* Guarded Permanent Deletion Confirmation (Unused Accounts Only) */}
        <AdminConfirmDialog
          isOpen={Boolean(deleteTarget)}
          title={deleteTarget ? `Permanently delete ${deleteTarget.full_name}?` : 'Delete account?'}
          message="Only accounts without historical records can be permanently removed. This unused account and its temporary authentication artifacts will be erased."
          confirmLabel="Delete Unused Account"
          tone="danger"
          busy={isSubmitting}
          onConfirm={handleConfirmDeleteUser}
          onCancel={() => setDeleteTarget(null)}
        />
      </div>
    </ProtectedRoute>
  );
}

export default function AdminUsersPage() {
  return (
    <Suspense
      fallback={
        <PortalNavigationSkeleton
          mode="content"
          label="Loading user directory..."
        />
      }
    >
      <AdminUsersContent />
    </Suspense>
  );
}
