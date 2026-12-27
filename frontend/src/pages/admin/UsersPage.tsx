import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  UserPlus,
  X,
} from 'lucide-react';
import { api } from '../../services/api';
import {
  fetchUsersFromFirestore,
  provisionUserDirectInFirebase,
  updateUserInFirestore,
} from '../../services/firestoreUsers';
import { useAuth } from '../../context/AuthContext';
import {
  ALL_DEPARTMENTS,
  DEPARTMENT_NAMES,
  ROLE_DISPLAY_NAMES,
  type AccountStatus,
  type DepartmentId,
  type UserProfile,
  type UserRole,
} from '../../types';
import { CustomSelect } from '../../components/ui/CustomSelect';
import {
  EmptyState,
  ErrorState,
  LedgerStrip,
  LoadingState,
} from '../../components/ui/Primitives';

/* ---------- Helpers ---------- */

function getInitials(name: string): string {
  const parts = (name || '?').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getPasswordStrength(pw: string): { score: number; label: string } {
  if (!pw) return { score: 0, label: '' };
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw) || /[^A-Za-z0-9]/.test(pw)) score++;
  if (score <= 1) return { score: 1, label: 'Weak' };
  if (score === 2) return { score: 2, label: 'Fair' };
  if (score === 3) return { score: 3, label: 'Good' };
  return { score: 4, label: 'Strong' };
}

function getStatusDot(status: AccountStatus): { dot: string; label: string } {
  if (status === 'active') return { dot: 'bg-[#168C83]', label: 'Active' };
  if (status === 'pending_approval') return { dot: 'bg-[#C98924]', label: 'Pending' };
  if (status === 'suspended') return { dot: 'bg-[#C98924]', label: 'Suspended' };
  if (status === 'deactivated') return { dot: 'bg-[#788794]', label: 'Inactive' };
  return { dot: 'bg-[#A93636]', label: 'Rejected' };
}

const PasswordStrengthLine: React.FC<{ password: string }> = ({ password }) => {
  if (!password) return null;
  const { score, label } = getPasswordStrength(password);
  return (
    <div className="mt-1.5 flex items-center gap-2">
      <div className="flex flex-1 gap-1">
        {[1, 2, 3, 4].map((step) => (
          <div
            key={step}
            className={`h-[3px] flex-1 rounded-full transition-colors duration-200 ${
              step <= score ? 'bg-[#10243A]' : 'bg-[#E2E5DF]'
            }`}
          />
        ))}
      </div>
      <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#5C6B77]">
        {label}
      </span>
    </div>
  );
};

/* ---------- Component ---------- */

export const UsersPage: React.FC = () => {
  const { user: actor, health } = useAuth();
  const isMainAdmin = actor?.role === 'main_admin';
  const isResourceManager = actor?.role === 'resource_manager';
  const canEditUsers = isMainAdmin || isResourceManager;
  const backendReady = Boolean(health?.firebaseAdminConfigured);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [showCreatePanel, setShowCreatePanel] = useState(false);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Create account form
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>(isMainAdmin ? 'resource_manager' : 'medical_staff');
  const [departmentId, setDepartmentId] = useState<DepartmentId>('general_medicine');
  const [designation, setDesignation] = useState('');
  const [initialPassword, setInitialPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Clean centered Edit User & Password modal
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesignation, setEditDesignation] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('medical_staff');
  const [editDepartmentId, setEditDepartmentId] = useState<DepartmentId>('general_medicine');
  const [editStatus, setEditStatus] = useState<AccountStatus>('active');
  const [editPassword, setEditPassword] = useState('');
  const [editConfirmPassword, setEditConfirmPassword] = useState('');
  const [showEditPassword, setShowEditPassword] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const load = async () => {
    if (!actor) return;
    setLoading(true);
    setError(null);
    try {
      if (backendReady) {
        const res = await api.get<{ items: UserProfile[] }>('/users');
        setUsers(res.items);
      } else {
        setUsers(await fetchUsersFromFirestore(actor));
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load user accounts.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [actor?.uid, backendReady]);

  useEffect(() => {
    if (!editingUser) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !savingEdit) closeEditModal();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [editingUser, savingEdit]);

  const stats = useMemo(() => {
    const total = users.length;
    const active = users.filter((u) => u.accountStatus === 'active').length;
    const inactive = total - active;
    const deptScoped = users.filter(
      (u) => u.role === 'department_manager' || u.role === 'medical_staff'
    ).length;
    const managers = total - deptScoped;
    const rotated = users.filter((u) => Boolean(u.passwordUpdatedAt)).length;
    return { total, active, inactive, deptScoped, managers, rotated };
  }, [users]);

  const createAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    setError(null);
    setMessage(null);

    if (initialPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (initialPassword !== confirmPassword) {
      setError('Passwords do not match. Please re-enter carefully.');
      return;
    }

    setSubmitting(true);
    try {
      const needsDept = role === 'department_manager' || role === 'medical_staff';
      if (backendReady) {
        const res = await api.post<{ message: string; user: UserProfile }>('/users', {
          name,
          email,
          role,
          departmentId: needsDept ? departmentId : null,
          designation,
          initialPassword,
          requireApproval: false,
        });
        setMessage(res.message);
      } else {
        const created = await provisionUserDirectInFirebase(actor, {
          name,
          email,
          role: role as 'resource_manager' | 'department_manager' | 'medical_staff',
          departmentId: needsDept ? departmentId : null,
          designation,
          initialPassword,
        });
        setMessage(
          `Created ${ROLE_DISPLAY_NAMES[created.role]} account for ${created.email}.`
        );
      }
      setName('');
      setEmail('');
      setDesignation('');
      setInitialPassword('');
      setConfirmPassword('');
      setShowCreatePanel(false);
      await load();
    } catch (err: any) {
      if (err?.code === 'auth/email-already-in-use') {
        setError('An account with this email already exists.');
      } else if (err?.code === 'auth/weak-password') {
        setError('Please choose a stronger password.');
      } else {
        setError(err?.message || 'Account creation failed.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (u: UserProfile) => {
    setEditingUser(u);
    setEditName(u.name);
    setEditDesignation(u.designation);
    setEditRole(u.role);
    setEditDepartmentId(u.departmentId || 'general_medicine');
    setEditStatus(u.accountStatus);
    setEditPassword('');
    setEditConfirmPassword('');
    setShowEditPassword(false);
    setEditError(null);
  };

  const closeEditModal = () => {
    setEditingUser(null);
    setEditPassword('');
    setEditConfirmPassword('');
    setEditError(null);
  };

  const saveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !editingUser || !canEditUsers) return;
    setEditError(null);

    if (editName.trim().length < 2) {
      setEditError('Full name must be at least 2 characters.');
      return;
    }
    if (editDesignation.trim().length < 2) {
      setEditError('Designation must be at least 2 characters.');
      return;
    }

    const wantsPasswordChange = editPassword.length > 0 || editConfirmPassword.length > 0;
    if (wantsPasswordChange) {
      if (!backendReady) {
        setEditError('Password updates are temporarily unavailable. Please try again shortly.');
        return;
      }
      if (editPassword.length < 8) {
        setEditError('New password must be at least 8 characters long.');
        return;
      }
      if (editPassword !== editConfirmPassword) {
        setEditError('New passwords do not match.');
        return;
      }
    }

    const isSelf = editingUser.uid === actor.uid;
    const isScoped = editRole === 'department_manager' || editRole === 'medical_staff';
    const roleEditable = isMainAdmin
      ? !isSelf
      : editingUser.role !== 'resource_manager' && editingUser.role !== 'main_admin';

    setSavingEdit(true);
    try {
      if (backendReady) {
        const body: Record<string, any> = {
          name: editName.trim(),
          designation: editDesignation.trim(),
          departmentId: isScoped ? editDepartmentId : null,
        };
        if (roleEditable) body.role = editRole;
        if (!isSelf) body.accountStatus = editStatus;
        if (wantsPasswordChange) body.newPassword = editPassword;

        const res = await api.patch<{ user: UserProfile; passwordUpdated?: boolean }>(
          `/users/${editingUser.uid}`,
          body
        );
        setMessage(
          res.passwordUpdated
            ? `Updated ${res.user.email} and changed password.`
            : `Updated account details for ${res.user.email}.`
        );
      } else {
        const patch: {
          name: string;
          designation: string;
          role?: UserRole;
          departmentId: DepartmentId | null;
          accountStatus?: AccountStatus;
        } = {
          name: editName.trim(),
          designation: editDesignation.trim(),
          departmentId: isScoped ? editDepartmentId : null,
        };
        if (roleEditable) patch.role = editRole;
        if (!isSelf) patch.accountStatus = editStatus;
        await updateUserInFirestore(actor, editingUser.uid, patch);
        setMessage(`Updated account details for ${editingUser.email}.`);
      }
      closeEditModal();
      await load();
    } catch (err: any) {
      setEditError(err?.message || 'Unable to update user account.');
    } finally {
      setSavingEdit(false);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      const matchesSearch =
        !q ||
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.designation.toLowerCase().includes(q) ||
        (u.departmentId && (DEPARTMENT_NAMES[u.departmentId] || '').toLowerCase().includes(q));
      const matchesRole = !roleFilter || u.role === roleFilter;
      const matchesStatus = !statusFilter || u.accountStatus === statusFilter;
      return matchesSearch && matchesRole && matchesStatus;
    });
  }, [users, search, roleFilter, statusFilter]);

  const roleCreateOptions = [
    ...(isMainAdmin ? [{ value: 'resource_manager', label: 'Resource Manager' }] : []),
    { value: 'department_manager', label: 'Department Manager' },
    { value: 'medical_staff', label: 'Medical Staff' },
  ];

  const editRoleSelectOptions = isMainAdmin
    ? [
        { value: 'main_admin', label: 'Main Admin' },
        { value: 'resource_manager', label: 'Resource Manager' },
        { value: 'department_manager', label: 'Department Manager' },
        { value: 'medical_staff', label: 'Medical Staff' },
      ]
    : [
        { value: 'department_manager', label: 'Department Manager' },
        { value: 'medical_staff', label: 'Medical Staff' },
      ];

  const roleTabs = [
    { value: '', label: 'All' },
    ...(isMainAdmin ? [{ value: 'main_admin', label: 'Admins' }] : []),
    { value: 'resource_manager', label: 'Resource Mgrs' },
    { value: 'department_manager', label: 'Dept. Mgrs' },
    { value: 'medical_staff', label: 'Staff' },
  ];

  const formatDate = (iso?: string | null) => {
    if (!iso) return 'Initial setup';
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return 'Initial setup';
    return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const editIsSelf = editingUser?.uid === actor?.uid;
  const editRoleLocked = editingUser
    ? isMainAdmin
      ? Boolean(editIsSelf)
      : editingUser.role === 'resource_manager' || editingUser.role === 'main_admin'
    : true;
  const editNeedsDept = editRole === 'department_manager' || editRole === 'medical_staff';
  const createPasswordsMatch =
    confirmPassword.length > 0 && initialPassword === confirmPassword;
  const editPasswordsMatch =
    editConfirmPassword.length > 0 && editPassword === editConfirmPassword;
  const wantsPasswordEdit = editPassword.length > 0 || editConfirmPassword.length > 0;

  return (
    <div className="space-y-6">
      {/* Calm Monochrome Ledger Strip */}
      <LedgerStrip
        items={[
          {
            index: '01',
            label: 'Total Accounts',
            value: stats.total,
            subtext: `${stats.managers} leadership · ${stats.deptScoped} unit-scoped`,
          },
          {
            index: '02',
            label: 'Active Access',
            value: stats.active,
            subtext: stats.inactive > 0 ? `${stats.inactive} inactive` : 'All accounts active',
          },
          {
            index: '03',
            label: 'Unit-Scoped',
            value: stats.deptScoped,
            subtext: 'Locked to assigned department',
          },
          {
            index: '04',
            label: 'Credentials',
            value: 'Encrypted',
            subtext:
              stats.rotated > 0
                ? `${stats.rotated} password update(s)`
                : 'One-way protected hashes',
          },
        ]}
      />

      {/* Quiet Feedback Bar */}
      {message && (
        <div
          role="status"
          className="ms-panel-in flex items-center justify-between gap-3 border-b border-[#D9DDD6] bg-white px-4 py-2.5 text-[12.5px] font-medium text-[#10243A]"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#168C83]" />
            {message}
          </span>
          <button
            type="button"
            onClick={() => setMessage(null)}
            className="rounded p-1 text-[#788794] hover:text-[#10243A]"
            aria-label="Dismiss message"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {error && <ErrorState message={error} onRetry={load} />}

      {/* Clean Minimal Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[220px] max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#788794]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search accounts..."
              className="w-full h-9 pl-9 pr-3 text-[12.5px] bg-white"
            />
          </div>

          <div className="hidden lg:inline-flex items-center gap-1 border-l border-[#D9DDD6] pl-3">
            {roleTabs.map((t) => {
              const active = roleFilter === t.value;
              return (
                <button
                  key={t.value || 'all'}
                  type="button"
                  onClick={() => setRoleFilter(t.value)}
                  className={`px-2.5 py-1.5 text-[12px] transition-colors rounded-[4px] ${
                    active
                      ? 'font-semibold text-[#10243A] bg-[#E8EAE4]'
                      : 'font-medium text-[#5C6B77] hover:text-[#10243A]'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          <CustomSelect
            size="sm"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: '', label: 'All Statuses' },
              { value: 'active', label: 'Active' },
              { value: 'suspended', label: 'Suspended' },
              { value: 'deactivated', label: 'Inactive' },
            ]}
            className="w-36"
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={load}
            className="inline-flex h-9 items-center gap-1.5 rounded-[5px] border border-[#C5CCC6] bg-white px-3 text-[12px] font-medium text-[#10243A] hover:bg-[#F5F5F0]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreatePanel((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-[5px] bg-[#10243A] px-4 text-[12px] font-semibold text-white hover:bg-[#1E3A56]"
          >
            {showCreatePanel ? <X className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
            <span>{showCreatePanel ? 'Close' : 'New Account'}</span>
          </button>
        </div>
      </div>

      {/* Flat Clean Provisioning Panel */}
      {showCreatePanel && (
        <form
          onSubmit={createAccount}
          className="ms-panel-in rounded-[6px] border border-[#C5CCC6] bg-white p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-[#ECEEE8] pb-3.5">
            <div>
              <h3 className="text-[14px] font-bold text-[#10243A]">
                {isMainAdmin ? 'Create New Account' : 'Create Staff Account'}
              </h3>
              <p className="text-[11.5px] text-[#5C6B77] mt-0.5">
                Assign role, department scope, and initial encrypted password.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCreatePanel(false)}
              className="rounded p-1 text-[#788794] hover:text-[#10243A]"
              aria-label="Close create account form"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-semibold text-[#3F4D57] mb-1.5">
                Full Name
              </label>
              <input
                required
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-10 px-3 text-[13px]"
                placeholder="Dr. Jane Smith"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#3F4D57] mb-1.5">
                Official Email
              </label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-10 px-3 text-[13px]"
                placeholder="name@blountmemorial.org"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#3F4D57] mb-1.5">
                Designation
              </label>
              <input
                required
                type="text"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                className="w-full h-10 px-3 text-[13px]"
                placeholder={isMainAdmin ? 'Operations Lead' : 'Charge Nurse'}
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#3F4D57] mb-1.5">
                Role
              </label>
              <CustomSelect
                value={role}
                onChange={(v) => setRole(v as UserRole)}
                options={roleCreateOptions}
              />
            </div>
            {(role === 'department_manager' || role === 'medical_staff') && (
              <div>
                <label className="block text-[11px] font-semibold text-[#3F4D57] mb-1.5">
                  Department
                </label>
                <CustomSelect
                  value={departmentId}
                  onChange={(v) => setDepartmentId(v as DepartmentId)}
                  options={ALL_DEPARTMENTS.map((d) => ({ value: d.id, label: d.name }))}
                />
              </div>
            )}
            <div>
              <label className="block text-[11px] font-semibold text-[#3F4D57] mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  required
                  minLength={8}
                  type={showPassword ? 'text' : 'password'}
                  value={initialPassword}
                  onChange={(e) => setInitialPassword(e.target.value)}
                  className="w-full h-10 px-3 pr-9 text-[13px]"
                  placeholder="Min. 8 characters"
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded text-[#5C6B77] hover:text-[#10243A]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <PasswordStrengthLine password={initialPassword} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#3F4D57] mb-1.5">
                Confirm Password
              </label>
              <input
                required
                minLength={8}
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full h-10 px-3 text-[13px]"
                placeholder="Re-enter password"
              />
              {confirmPassword.length > 0 && (
                <p
                  className={`mt-1.5 inline-flex items-center gap-1 text-[11px] ${
                    createPasswordsMatch ? 'text-[#10243A]' : 'text-[#A93636]'
                  }`}
                >
                  {createPasswordsMatch ? (
                    <>
                      <Check className="h-3 w-3" />
                      Matches
                    </>
                  ) : (
                    'Passwords do not match'
                  )}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-[#ECEEE8] pt-4">
            <button
              type="button"
              onClick={() => setShowCreatePanel(false)}
              className="h-9 rounded-[5px] border border-[#C5CCC6] bg-white px-4 text-[12px] font-medium text-[#10243A] hover:bg-[#F5F5F0]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-9 items-center gap-2 rounded-[5px] bg-[#10243A] px-5 text-[12px] font-semibold text-white hover:bg-[#1E3A56] disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{submitting ? 'Creating...' : 'Create Account'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Clean Monochrome Account Table */}
      <div className="overflow-hidden rounded-[6px] border border-[#D9DDD6] bg-white">
        {loading ? (
          <div className="p-8">
            <LoadingState message="Loading accounts..." />
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="p-8">
            <EmptyState
              title="No accounts found"
              subtitle="Try adjusting your search or filter."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-[12.5px]">
              <thead>
                <tr className="border-b border-[#D9DDD6] font-mono text-[10px] uppercase tracking-[0.09em] text-[#5C6B77]">
                  <th className="py-3 pl-5 pr-4 font-medium">User</th>
                  <th className="py-3 pr-4 font-medium">Role</th>
                  <th className="py-3 pr-4 font-medium">Department</th>
                  <th className="py-3 pr-4 font-medium">Status</th>
                  {isMainAdmin && <th className="py-3 pr-4 font-medium">Password</th>}
                  <th className="py-3 pl-4 pr-5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEEE8]">
                {filteredUsers.map((u) => {
                  const isSelf = u.uid === actor?.uid;
                  const canEditThisUser =
                    isMainAdmin || (isResourceManager && u.role !== 'main_admin');
                  const st = getStatusDot(u.accountStatus);
                  return (
                    <tr
                      key={u.uid}
                      onClick={() => canEditThisUser && openEditModal(u)}
                      className={`group transition-colors ${
                        canEditThisUser ? 'cursor-pointer hover:bg-[#F7F7F4]' : ''
                      }`}
                    >
                      <td className="py-3.5 pl-5 pr-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#D9DDD6] bg-[#F2F3EE] text-[10.5px] font-bold text-[#10243A]">
                            {getInitials(u.name)}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[#10243A]">
                              {u.name}
                              {isSelf && (
                                <span className="ml-2 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-[#788794]">
                                  You
                                </span>
                              )}
                            </p>
                            <p className="truncate text-[11.5px] text-[#5C6B77]">{u.email}</p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 pr-4">
                        <span
                          className={
                            u.role === 'main_admin'
                              ? 'font-semibold text-[#10243A]'
                              : 'font-medium text-[#3F4D57]'
                          }
                        >
                          {ROLE_DISPLAY_NAMES[u.role]}
                        </span>
                      </td>

                      <td className="py-3.5 pr-4">
                        <p className="font-medium text-[#10243A]">
                          {u.departmentId
                            ? DEPARTMENT_NAMES[u.departmentId] || u.departmentId
                            : 'Hospital-Wide'}
                        </p>
                        <p className="text-[11px] text-[#687887]">{u.designation}</p>
                      </td>

                      <td className="py-3.5 pr-4">
                        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#3F4D57]">
                          <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                          {st.label}
                        </span>
                      </td>

                      {isMainAdmin && (
                        <td className="py-3.5 pr-4">
                          <p className="text-[12px] text-[#3F4D57]">Encrypted</p>
                          <p className="text-[10.5px] text-[#788794]">
                            {formatDate(u.passwordUpdatedAt)}
                          </p>
                        </td>
                      )}

                      <td
                        className="py-3.5 pl-4 pr-5 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {canEditThisUser ? (
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            className="inline-flex items-center gap-1.5 rounded-[5px] border border-[#D9DDD6] bg-white px-3 py-1.5 text-[11.5px] font-medium text-[#10243A] transition-colors hover:border-[#10243A] hover:bg-[#10243A] hover:text-white"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>Edit</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#788794]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ================================================================
          CLEAN CENTERED EDIT USER MODAL (ALL FIELDS VISIBLE, ZERO CLUTTER)
          ================================================================ */}
      {editingUser && canEditUsers && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-user-title"
        >
          <div
            className="ms-backdrop-in fixed inset-0 bg-[#0B1928]/40 backdrop-blur-[2px]"
            onClick={() => !savingEdit && closeEditModal()}
          />

          <div className="ms-panel-in relative z-10 w-full max-w-[560px] rounded-[10px] border border-[#D9DDD6] bg-white shadow-[0_24px_64px_-16px_rgba(16,36,58,0.28)] overflow-hidden">
            {/* Minimal White Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[#ECEEE8] px-6 py-5">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#D9DDD6] bg-[#F2F3EE] text-[12px] font-bold text-[#10243A]">
                  {getInitials(editName || editingUser.name)}
                </div>
                <div className="min-w-0">
                  <h3
                    id="edit-user-title"
                    className="truncate text-[16px] font-bold tracking-[-0.015em] text-[#10243A]"
                  >
                    {editName || editingUser.name}
                    {editIsSelf && (
                      <span className="ml-2 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-[#788794]">
                        You
                      </span>
                    )}
                  </h3>
                  <p className="truncate text-[12px] text-[#5C6B77]">
                    {editingUser.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeEditModal}
                disabled={savingEdit}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[5px] text-[#788794] hover:bg-[#F5F5F0] hover:text-[#10243A]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Clean Flat Form — Everything visible above the fold */}
            <form onSubmit={saveUserEdit} className="px-6 py-5 space-y-5">
              {editError && (
                <div
                  role="alert"
                  className="border-l-[3px] border-l-[#A93636] bg-[#FAF4F4] px-3.5 py-2.5 text-[12px] font-medium text-[#8C2B2B]"
                >
                  {editError}
                </div>
              )}

              {/* Identity */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F4D57] mb-1.5">
                    Full Name
                  </label>
                  <input
                    required
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full h-10 px-3 text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F4D57] mb-1.5">
                    Designation
                  </label>
                  <input
                    required
                    type="text"
                    value={editDesignation}
                    onChange={(e) => setEditDesignation(e.target.value)}
                    className="w-full h-10 px-3 text-[13px]"
                  />
                </div>
              </div>

              {/* Role & Department */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-semibold text-[#3F4D57] mb-1.5">
                    Role
                  </label>
                  {editRoleLocked ? (
                    <input
                      type="text"
                      readOnly
                      value={ROLE_DISPLAY_NAMES[editingUser.role]}
                      className="w-full h-10 px-3 text-[13px] bg-[#F5F5F0] text-[#5C6B77] cursor-not-allowed"
                    />
                  ) : (
                    <CustomSelect
                      value={editRole}
                      onChange={(v) => setEditRole(v as UserRole)}
                      options={editRoleSelectOptions}
                    />
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#3F4D57] mb-1.5">
                    Department
                  </label>
                  {editNeedsDept ? (
                    <CustomSelect
                      value={editDepartmentId}
                      onChange={(v) => setEditDepartmentId(v as DepartmentId)}
                      options={ALL_DEPARTMENTS.map((d) => ({ value: d.id, label: d.name }))}
                    />
                  ) : (
                    <input
                      type="text"
                      readOnly
                      value="Hospital-Wide"
                      className="w-full h-10 px-3 text-[13px] bg-[#F5F5F0] text-[#5C6B77] cursor-not-allowed"
                    />
                  )}
                </div>
              </div>

              {/* Account Status — clean monochrome segmented control */}
              <div>
                <label className="block text-[11px] font-semibold text-[#3F4D57] mb-1.5">
                  Account Status
                </label>
                {editIsSelf ? (
                  <p className="text-[12px] text-[#5C6B77] py-1">
                    Active — your own account cannot be suspended here.
                  </p>
                ) : (
                  <div className="inline-grid w-full grid-cols-3 rounded-[6px] border border-[#D9DDD6] bg-[#F5F5F0] p-1">
                    {(
                      [
                        { id: 'active', label: 'Active' },
                        { id: 'suspended', label: 'Suspended' },
                        { id: 'deactivated', label: 'Inactive' },
                      ] as const
                    ).map((opt) => {
                      const selected = editStatus === opt.id;
                      const dot = getStatusDot(opt.id).dot;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setEditStatus(opt.id)}
                          className={`inline-flex items-center justify-center gap-1.5 rounded-[4px] py-1.5 text-[12px] transition-all ${
                            selected
                              ? 'bg-white font-semibold text-[#10243A] shadow-sm'
                              : 'font-medium text-[#5C6B77] hover:text-[#10243A]'
                          }`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Password Section — flat hairline divider, zero box */}
              <div className="border-t border-[#ECEEE8] pt-4 space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <label className="text-[11px] font-semibold text-[#3F4D57]">
                    Change Password <span className="font-normal text-[#788794]">(optional)</span>
                  </label>
                  <span className="text-[11px] text-[#788794]">
                    Last set: {formatDate(editingUser.passwordUpdatedAt)}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <div className="relative">
                      <input
                        type={showEditPassword ? 'text' : 'password'}
                        value={editPassword}
                        onChange={(e) => setEditPassword(e.target.value)}
                        placeholder="New password (min 8 chars)"
                        className="w-full h-10 px-3 pr-9 text-[13px]"
                      />
                      <button
                        type="button"
                        aria-label={showEditPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowEditPassword((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded text-[#5C6B77] hover:text-[#10243A]"
                      >
                        {showEditPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    <PasswordStrengthLine password={editPassword} />
                  </div>

                  <div>
                    <input
                      type={showEditPassword ? 'text' : 'password'}
                      value={editConfirmPassword}
                      onChange={(e) => setEditConfirmPassword(e.target.value)}
                      placeholder="Confirm new password"
                      className="w-full h-10 px-3 text-[13px]"
                    />
                    {editConfirmPassword.length > 0 && (
                      <p
                        className={`mt-1.5 inline-flex items-center gap-1 text-[11px] ${
                          editPasswordsMatch ? 'text-[#10243A]' : 'text-[#A93636]'
                        }`}
                      >
                        {editPasswordsMatch ? (
                          <>
                            <Check className="h-3 w-3" />
                            Passwords match
                          </>
                        ) : (
                          'Passwords do not match'
                        )}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Clean Footer */}
              <div className="flex items-center justify-between gap-3 border-t border-[#ECEEE8] pt-4">
                <span className="text-[11px] text-[#788794]">
                  {wantsPasswordEdit
                    ? 'Previous sessions sign out after saving'
                    : 'Leave password blank to keep current'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={closeEditModal}
                    disabled={savingEdit}
                    className="h-9 rounded-[5px] border border-[#C5CCC6] bg-white px-4 text-[12px] font-medium text-[#10243A] hover:bg-[#F5F5F0] disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="inline-flex h-9 items-center gap-2 rounded-[5px] bg-[#10243A] px-5 text-[12px] font-semibold text-white hover:bg-[#1E3A56] disabled:opacity-60"
                  >
                    {savingEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>{savingEdit ? 'Saving...' : 'Save Changes'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
