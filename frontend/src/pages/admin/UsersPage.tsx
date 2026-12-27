import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Pencil,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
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
  StatusBadge,
} from '../../components/ui/Primitives';

/* ---------- Helpers ---------- */

function getInitials(name: string): string {
  const parts = (name || '?').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getRoleStyle(role: UserRole): {
  avatarBg: string;
  avatarText: string;
  badge: string;
  shortLabel: string;
} {
  switch (role) {
    case 'main_admin':
      return {
        avatarBg: 'bg-[#10243A]',
        avatarText: 'text-white',
        badge: 'border-[#10243A]/20 bg-[#10243A]/8 text-[#10243A]',
        shortLabel: 'Main Admin',
      };
    case 'resource_manager':
      return {
        avatarBg: 'bg-[#168C83]',
        avatarText: 'text-white',
        badge: 'border-[#168C83]/25 bg-[#E7F4F2] text-[#0F635D]',
        shortLabel: 'Resource Mgr',
      };
    case 'department_manager':
      return {
        avatarBg: 'bg-[#176B87]',
        avatarText: 'text-white',
        badge: 'border-[#176B87]/25 bg-[#E8F2F6] text-[#125268]',
        shortLabel: 'Dept. Mgr',
      };
    default:
      return {
        avatarBg: 'bg-[#5C6B77]',
        avatarText: 'text-white',
        badge: 'border-[#C5CCC6] bg-[#F2F3EE] text-[#3F4D57]',
        shortLabel: 'Medical Staff',
      };
  }
}

function getPasswordStrength(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: '', color: 'bg-[#E2E5DF]' };
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw) || /[^A-Za-z0-9]/.test(pw)) score++;
  if (score <= 1) return { score: 1, label: 'Weak', color: 'bg-[#B44141]' };
  if (score === 2) return { score: 2, label: 'Fair', color: 'bg-[#C98924]' };
  if (score === 3) return { score: 3, label: 'Good', color: 'bg-[#176B87]' };
  return { score: 4, label: 'Strong', color: 'bg-[#168C83]' };
}

const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  main_admin: 'Hospital-wide governance, approvals, audit logs & all accounts',
  resource_manager: 'Workforce, inventory, forecasts & non-admin accounts',
  department_manager: 'Full visibility locked to one assigned department',
  medical_staff: 'Daily beds, admissions, equipment & shifts in unit',
};

const PasswordStrengthBar: React.FC<{ password: string }> = ({ password }) => {
  if (!password) return null;
  const { score, label, color } = getPasswordStrength(password);
  return (
    <div className="mt-2 flex items-center gap-2">
      <div className="flex flex-1 gap-1">
        {[1, 2, 3, 4].map((step) => (
          <div
            key={step}
            className={`h-1 flex-1 rounded-full transition-colors duration-200 ${
              step <= score ? color : 'bg-[#E2E5DF]'
            }`}
          />
        ))}
      </div>
      <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[#5C6B77]">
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

  // Slide-over Edit User & Password Card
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

  // Lock background scroll and support Escape key while Edit Card is open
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
    const suspended = users.filter((u) => u.accountStatus !== 'active').length;
    const deptScoped = users.filter(
      (u) => u.role === 'department_manager' || u.role === 'medical_staff'
    ).length;
    const managers = users.filter(
      (u) => u.role === 'main_admin' || u.role === 'resource_manager'
    ).length;
    const updatedPasswords = users.filter((u) => Boolean(u.passwordUpdatedAt)).length;
    return { total, active, suspended, deptScoped, managers, updatedPasswords };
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
          `Created ${ROLE_DISPLAY_NAMES[created.role]} account for ${created.email}. They can now sign in with the assigned password.`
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
            ? `Updated ${res.user.email} details and changed password (previous sessions signed out).`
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

  const editRoleOptions: UserRole[] = isMainAdmin
    ? ['main_admin', 'resource_manager', 'department_manager', 'medical_staff']
    : ['department_manager', 'medical_staff'];

  const roleTabs = [
    { value: '', label: 'All' },
    ...(isMainAdmin ? [{ value: 'main_admin', label: 'Admins' }] : []),
    { value: 'resource_manager', label: 'Resource Mgrs' },
    { value: 'department_manager', label: 'Dept. Mgrs' },
    { value: 'medical_staff', label: 'Medical Staff' },
  ];

  const formatDate = (iso?: string | null) => {
    if (!iso) return 'Initial setup';
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return 'Initial setup';
    return dt.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  };

  const editIsSelf = editingUser?.uid === actor?.uid;
  const editRoleLocked = editingUser
    ? isMainAdmin
      ? Boolean(editIsSelf)
      : editingUser.role === 'resource_manager' || editingUser.role === 'main_admin'
    : true;
  const editStyle = editingUser ? getRoleStyle(editRole) : getRoleStyle('medical_staff');
  const createPasswordsMatch =
    confirmPassword.length > 0 && initialPassword === confirmPassword;
  const editPasswordsMatch =
    editConfirmPassword.length > 0 && editPassword === editConfirmPassword;

  return (
    <div className="space-y-6">
      {/* Executive KPI Ledger Strip */}
      <LedgerStrip
        items={[
          {
            index: '01',
            label: 'Total Accounts',
            value: stats.total,
            subtext: `${stats.managers} leadership · ${stats.deptScoped} unit-scoped`,
            tone: 'default',
          },
          {
            index: '02',
            label: 'Active Access',
            value: stats.active,
            subtext:
              stats.suspended > 0
                ? `${stats.suspended} suspended or inactive`
                : 'All visible accounts active',
            tone: 'success',
          },
          {
            index: '03',
            label: 'Unit-Scoped Staff',
            value: stats.deptScoped,
            subtext: 'Strictly isolated to assigned department',
            tone: 'teal',
          },
          {
            index: '04',
            label: 'Credential Security',
            value: 'Encrypted',
            subtext:
              stats.updatedPasswords > 0
                ? `${stats.updatedPasswords} rotated password(s)`
                : 'One-way protected hashes',
            tone: 'blue',
          },
        ]}
      />

      {/* Feedback Banners */}
      {message && (
        <div
          role="status"
          className="ms-panel-in flex items-center justify-between gap-3 rounded-[6px] border border-[#B8DDD3] border-l-[3px] border-l-[#168C83] bg-white px-4 py-3 text-[12.5px] font-medium text-[#115E59]"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#168C83]" />
            {message}
          </span>
          <button
            type="button"
            onClick={() => setMessage(null)}
            className="rounded p-1 text-[#5C6B77] hover:bg-[#F2F3EE]"
            aria-label="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {error && (
        <ErrorState message={error} onRetry={load} />
      )}

      {/* Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[#D9DDD6] bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#788794]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, unit, or title..."
              className="w-full h-9 pl-9 pr-3 text-[12.5px]"
            />
          </div>

          <div className="hidden lg:inline-flex items-center rounded-[4px] border border-[#D9DDD6] bg-[#F5F5F0] p-0.5">
            {roleTabs.map((t) => {
              const active = roleFilter === t.value;
              return (
                <button
                  key={t.value || 'all'}
                  type="button"
                  onClick={() => setRoleFilter(t.value)}
                  className={`rounded-[3px] px-2.5 py-1 text-[11.5px] font-semibold transition-colors ${
                    active
                      ? 'bg-[#10243A] text-white'
                      : 'text-[#5C6B77] hover:text-[#10243A]'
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
              { value: 'deactivated', label: 'Deactivated' },
            ]}
            className="w-36"
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={load}
            className="inline-flex h-9 items-center gap-1.5 rounded-[5px] border border-[#C5CCC6] bg-white px-3 text-[12px] font-semibold text-[#10243A] hover:bg-[#F5F5F0]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreatePanel((v) => !v)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-[5px] px-4 text-[12px] font-semibold transition-colors ${
              showCreatePanel
                ? 'border border-[#10243A] bg-white text-[#10243A] hover:bg-[#F5F5F0]'
                : 'bg-[#10243A] text-white hover:bg-[#176B87]'
            }`}
          >
            {showCreatePanel ? <X className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
            <span>{showCreatePanel ? 'Close Form' : 'New Account'}</span>
          </button>
        </div>
      </div>

      {/* Collapsible Provisioning Card */}
      {showCreatePanel && (
        <form
          onSubmit={createAccount}
          className="ms-panel-in overflow-hidden rounded-[8px] border border-[#10243A]/20 bg-white"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D9DDD6] bg-[#10243A] px-6 py-4 text-white">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-[5px] bg-[#168C83]">
                <UserPlus className="h-4 w-4 text-white" />
              </div>
              <div>
                <h3 className="text-[14px] font-bold tracking-[-0.01em]">
                  {isMainAdmin ? 'Provision Hospital Account' : 'Provision Staff Account'}
                </h3>
                <p className="text-[11.5px] text-white/70">
                  Assign role scope, department isolation, and an encrypted initial password.
                </p>
              </div>
            </div>
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#9EDAD6]">
              Private Onboarding
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 p-6">
            {/* Left: Identity & Role */}
            <div className="lg:col-span-7 space-y-4">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#5C6B77]">
                01 · Identity &amp; Role Scope
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-semibold text-[#10243A] mb-1.5">
                    Full Name
                  </label>
                  <input
                    required
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full h-10 px-3.5 text-[13px]"
                    placeholder="Dr. Jane Smith"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#10243A] mb-1.5">
                    Official Email
                  </label>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full h-10 px-3.5 text-[13px]"
                    placeholder="name@blountmemorial.org"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#10243A] mb-1.5">
                    Designation
                  </label>
                  <input
                    required
                    type="text"
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    className="w-full h-10 px-3.5 text-[13px]"
                    placeholder={isMainAdmin ? 'Director of Operations' : 'Charge Nurse'}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#10243A] mb-1.5">
                    Assign Role
                  </label>
                  <CustomSelect
                    value={role}
                    onChange={(v) => setRole(v as UserRole)}
                    options={roleCreateOptions}
                  />
                </div>
                {(role === 'department_manager' || role === 'medical_staff') && (
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-[#10243A] mb-1.5">
                      Assigned Department
                    </label>
                    <CustomSelect
                      value={departmentId}
                      onChange={(v) => setDepartmentId(v as DepartmentId)}
                      options={ALL_DEPARTMENTS.map((d) => ({ value: d.id, label: d.name }))}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Right: Initial Credentials */}
            <div className="lg:col-span-5 flex flex-col justify-between rounded-[6px] border border-[#D9DDD6] bg-[#F5F5F0]/75 p-5 space-y-4">
              <div className="space-y-4">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#5C6B77]">
                  02 · Initial Credentials
                </p>
                <div>
                  <label className="block text-[11px] font-semibold text-[#10243A] mb-1.5">
                    Set Login Password
                  </label>
                  <div className="relative">
                    <input
                      required
                      minLength={8}
                      type={showPassword ? 'text' : 'password'}
                      value={initialPassword}
                      onChange={(e) => setInitialPassword(e.target.value)}
                      className="w-full h-10 px-3.5 pr-10 text-[13px] bg-white"
                      placeholder="Minimum 8 characters"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded text-[#5C6B77] hover:bg-[#F2F3EE]"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <PasswordStrengthBar password={initialPassword} />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#10243A] mb-1.5">
                    Confirm Password
                  </label>
                  <input
                    required
                    minLength={8}
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full h-10 px-3.5 text-[13px] bg-white"
                    placeholder="Re-enter password"
                  />
                  {confirmPassword.length > 0 && (
                    <p
                      className={`mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium ${
                        createPasswordsMatch ? 'text-[#168C83]' : 'text-[#A93636]'
                      }`}
                    >
                      {createPasswordsMatch ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Passwords match
                        </>
                      ) : (
                        'Passwords do not match'
                      )}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#D9DDD6]">
                <button
                  type="button"
                  onClick={() => setShowCreatePanel(false)}
                  className="h-10 rounded-[5px] border border-[#C5CCC6] bg-white px-4 text-[12px] font-semibold text-[#10243A] hover:bg-[#F5F5F0]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex h-10 items-center gap-2 rounded-[5px] bg-[#168C83] px-5 text-[12px] font-semibold text-white hover:bg-[#12736B] disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{submitting ? 'Creating...' : 'Create Account'}</span>
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* User Directory Surface */}
      <div className="overflow-hidden rounded-[8px] border border-[#D9DDD6] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D9DDD6] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Users className="h-4 w-4 text-[#168C83]" />
            <h3 className="text-[13.5px] font-bold text-[#10243A]">
              Registered Accounts
            </h3>
            <span className="rounded-[3px] bg-[#F2F3EE] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#3F4D57]">
              {filteredUsers.length}
            </span>
          </div>
          {isMainAdmin && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#5C6B77]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#176B87]" />
              Passwords encrypted · Only Main Admin &amp; Resource Manager can edit
            </span>
          )}
        </div>

        {loading ? (
          <div className="p-8">
            <LoadingState message="Loading account directory..." />
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="p-8">
            <EmptyState
              title="No matching accounts"
              subtitle="Adjust your search or filters, or create a new account above."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#D9DDD6] bg-[#F9F9F6] font-mono text-[10px] uppercase tracking-[0.08em] text-[#5C6B77]">
                  <th className="py-3 pl-5 pr-4">User</th>
                  <th className="py-3 pr-4">Role</th>
                  <th className="py-3 pr-4">Department &amp; Title</th>
                  <th className="py-3 pr-4">Status</th>
                  {isMainAdmin && <th className="py-3 pr-4">Password Status</th>}
                  <th className="py-3 pl-4 pr-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEEE8]">
                {filteredUsers.map((u) => {
                  const isSelf = u.uid === actor?.uid;
                  const canEditThisUser =
                    isMainAdmin || (isResourceManager && u.role !== 'main_admin');
                  const rs = getRoleStyle(u.role);
                  return (
                    <tr
                      key={u.uid}
                      onClick={() => canEditThisUser && openEditModal(u)}
                      className={`group transition-colors ${
                        canEditThisUser ? 'cursor-pointer hover:bg-[#F5F7F6]' : 'hover:bg-[#FAFAFA]'
                      }`}
                    >
                      <td className="py-3.5 pl-5 pr-4">
                        <div className="flex items-center gap-3">
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[11.5px] font-bold tracking-[0.03em] ${rs.avatarBg} ${rs.avatarText}`}
                          >
                            {getInitials(u.name)}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-[13px] font-semibold text-[#10243A]">
                              {u.name}
                              {isSelf && (
                                <span className="ml-1.5 rounded-[3px] bg-[#E7F4F2] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.06em] text-[#0F635D]">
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
                          className={`inline-flex items-center gap-1.5 rounded-[4px] border px-2.5 py-1 text-[11px] font-semibold ${rs.badge}`}
                        >
                          {u.role === 'main_admin' ? (
                            <Shield className="h-3 w-3" />
                          ) : u.role === 'resource_manager' ? (
                            <UserCheck className="h-3 w-3" />
                          ) : null}
                          {ROLE_DISPLAY_NAMES[u.role]}
                        </span>
                      </td>

                      <td className="py-3.5 pr-4">
                        <p className="text-[12.5px] font-medium text-[#10243A]">
                          {u.departmentId
                            ? DEPARTMENT_NAMES[u.departmentId] || u.departmentId
                            : 'Hospital-Wide'}
                        </p>
                        <p className="text-[11px] text-[#5C6B77]">{u.designation}</p>
                      </td>

                      <td className="py-3.5 pr-4">
                        <StatusBadge status={u.accountStatus} />
                      </td>

                      {isMainAdmin && (
                        <td className="py-3.5 pr-4">
                          <div className="flex flex-col gap-0.5">
                            <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#10243A]">
                              <Lock className="h-3 w-3 text-[#176B87]" />
                              {u.passwordManagedBy || 'Encrypted (Protected)'}
                            </span>
                            <span className="text-[10.5px] text-[#687887]">
                              {formatDate(u.passwordUpdatedAt)}
                              {u.passwordUpdatedBy ? ` · ${u.passwordUpdatedBy}` : ''}
                            </span>
                          </div>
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
                            className="inline-flex items-center gap-1.5 rounded-[5px] border border-[#C5CCC6] bg-white px-3 py-1.5 text-[11.5px] font-semibold text-[#10243A] transition-all group-hover:border-[#168C83] hover:bg-[#168C83] hover:border-[#168C83] hover:text-white"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>Edit</span>
                          </button>
                        ) : (
                          <span className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#788794]">
                            Protected
                          </span>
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
          EDIT USER & PASSWORD SLIDE-OVER CARD
          ================================================================ */}
      {editingUser && canEditUsers && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-user-card-title"
        >
          {/* Backdrop */}
          <div
            className="ms-backdrop-in fixed inset-0 bg-[#0B1928]/48 backdrop-blur-[2px]"
            onClick={() => !savingEdit && closeEditModal()}
          />

          {/* Slide-over Editorial Panel */}
          <div className="ms-drawer-right-in relative z-10 flex h-full w-full max-w-[520px] flex-col bg-[#F5F5F0] shadow-2xl border-l border-[#10243A]/15">
            {/* Hero Identity Header */}
            <div className="relative bg-[#10243A] px-6 py-6 text-white shrink-0">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <div
                    className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 border-white/25 text-[18px] font-bold tracking-[0.03em] ${editStyle.avatarBg} ${editStyle.avatarText}`}
                  >
                    {getInitials(editName || editingUser.name)}
                  </div>
                  <div className="min-w-0">
                    <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-[#9EDAD6]">
                      Account Editor {editIsSelf ? '· Your Account' : ''}
                    </p>
                    <h3
                      id="edit-user-card-title"
                      className="font-display truncate text-[20px] font-bold leading-tight tracking-[-0.02em] text-white mt-0.5"
                    >
                      {editName || editingUser.name}
                    </h3>
                    <p className="truncate text-[12px] text-white/70 mt-0.5">
                      {editingUser.email}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeEditModal}
                  disabled={savingEdit}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[5px] bg-white/10 text-white/80 hover:bg-white/20 hover:text-white transition-colors"
                  aria-label="Close edit user card"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/15 pt-3.5">
                <span className="inline-flex items-center gap-1.5 rounded-[3px] bg-white/12 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-white">
                  {ROLE_DISPLAY_NAMES[editRole]}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-[3px] bg-white/12 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#9EDAD6]">
                  <Building2 className="h-3 w-3" />
                  {editRole === 'department_manager' || editRole === 'medical_staff'
                    ? DEPARTMENT_NAMES[editDepartmentId]
                    : 'Hospital-Wide'}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-[3px] px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] ${
                    editStatus === 'active'
                      ? 'bg-[#168C83]/30 text-[#B4F0EB]'
                      : 'bg-[#C98924]/30 text-[#FFE0A6]'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      editStatus === 'active' ? 'bg-[#6CE5DA]' : 'bg-[#F5B951]'
                    }`}
                  />
                  {editStatus}
                </span>
              </div>
            </div>

            {/* Scrollable Form Body */}
            <form
              id="edit-user-form"
              onSubmit={saveUserEdit}
              className="flex-1 overflow-y-auto px-6 py-5 space-y-5"
            >
              {editError && (
                <div
                  role="alert"
                  className="ms-panel-in rounded-[6px] border border-[#DFB0B0] border-l-[3px] border-l-[#A93636] bg-white px-4 py-3 text-[12px] font-medium text-[#8C2B2B]"
                >
                  {editError}
                </div>
              )}

              {/* Section 01: Profile Details */}
              <div className="rounded-[8px] border border-[#D9DDD6] bg-white p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-[#ECEEE8] pb-2.5">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#5C6B77]">
                    01 · Profile Details
                  </p>
                </div>
                <div className="space-y-3.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#10243A] mb-1.5">
                      Full Name
                    </label>
                    <input
                      required
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full h-10 px-3.5 text-[13px]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#10243A] mb-1.5">
                      Designation / Title
                    </label>
                    <input
                      required
                      type="text"
                      value={editDesignation}
                      onChange={(e) => setEditDesignation(e.target.value)}
                      className="w-full h-10 px-3.5 text-[13px]"
                    />
                  </div>
                </div>
              </div>

              {/* Section 02: Role & Access Scope */}
              <div className="rounded-[8px] border border-[#D9DDD6] bg-white p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-[#ECEEE8] pb-2.5">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#5C6B77]">
                    02 · Role &amp; Access Scope
                  </p>
                  {editRoleLocked && (
                    <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-[#788794]">
                      Role Locked
                    </span>
                  )}
                </div>

                {editRoleLocked ? (
                  <div className="rounded-[6px] border border-[#E2E5DF] bg-[#F7F7F3] px-3.5 py-3">
                    <p className="text-[12.5px] font-semibold text-[#10243A]">
                      {ROLE_DISPLAY_NAMES[editingUser.role]}
                    </p>
                    <p className="text-[11px] text-[#5C6B77] mt-0.5">
                      {ROLE_DESCRIPTIONS[editingUser.role]}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {editRoleOptions.map((r) => {
                      const selected = editRole === r;
                      return (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setEditRole(r)}
                          className={`rounded-[6px] border p-3 text-left transition-all ${
                            selected
                              ? 'border-[#168C83] bg-[#EFF8F7] ring-1 ring-[#168C83]/30'
                              : 'border-[#D9DDD6] bg-white hover:border-[#10243A]/40'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[12px] font-bold text-[#10243A]">
                              {ROLE_DISPLAY_NAMES[r]}
                            </span>
                            <span
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                                selected
                                  ? 'border-[#168C83] bg-[#168C83] text-white'
                                  : 'border-[#C5CCC6]'
                              }`}
                            >
                              {selected && <Check className="h-2.5 w-2.5" />}
                            </span>
                          </div>
                          <p className="mt-1 text-[10.5px] leading-snug text-[#5C6B77]">
                            {ROLE_DESCRIPTIONS[r]}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}

                {(editRole === 'department_manager' || editRole === 'medical_staff') && (
                  <div>
                    <label className="block text-[11px] font-semibold text-[#10243A] mb-1.5">
                      Assigned Department
                    </label>
                    <CustomSelect
                      value={editDepartmentId}
                      onChange={(v) => setEditDepartmentId(v as DepartmentId)}
                      options={ALL_DEPARTMENTS.map((d) => ({ value: d.id, label: d.name }))}
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-semibold text-[#10243A] mb-1.5">
                    Account Status
                  </label>
                  {editIsSelf ? (
                    <div className="flex items-center gap-2 rounded-[5px] border border-[#E2E5DF] bg-[#F7F7F3] px-3.5 py-2.5 text-[12px] text-[#5C6B77]">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#168C83]" />
                      Active — your own account cannot be suspended here.
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-1.5 rounded-[6px] border border-[#D9DDD6] bg-[#F5F5F0] p-1">
                      {(
                        [
                          { id: 'active', label: 'Active', activeCls: 'bg-[#168C83] text-white' },
                          { id: 'suspended', label: 'Suspended', activeCls: 'bg-[#C98924] text-white' },
                          { id: 'deactivated', label: 'Inactive', activeCls: 'bg-[#A93636] text-white' },
                        ] as const
                      ).map((opt) => {
                        const selected = editStatus === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setEditStatus(opt.id)}
                            className={`rounded-[4px] py-2 text-[11.5px] font-semibold transition-all ${
                              selected ? opt.activeCls : 'text-[#5C6B77] hover:text-[#10243A]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Section 03: Security & Password */}
              <div className="rounded-[8px] border border-[#176B87]/25 bg-white p-5 space-y-4">
                <div className="flex items-start justify-between gap-2 border-b border-[#ECEEE8] pb-2.5">
                  <div>
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#176B87] inline-flex items-center gap-1.5">
                      <KeyRound className="h-3 w-3" />
                      03 · Security &amp; Password
                    </p>
                    <p className="mt-1 text-[11px] text-[#5C6B77]">
                      Last updated: {formatDate(editingUser.passwordUpdatedAt)}
                      {editingUser.passwordUpdatedBy ? ` · by ${editingUser.passwordUpdatedBy}` : ''}
                    </p>
                  </div>
                  <span className="rounded-[3px] bg-[#E8F2F6] px-2 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.06em] text-[#125268]">
                    Encrypted
                  </span>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#10243A] mb-1.5">
                      New Password <span className="font-normal text-[#788794]">(optional)</span>
                    </label>
                    <div className="relative">
                      <input
                        type={showEditPassword ? 'text' : 'password'}
                        value={editPassword}
                        onChange={(e) => setEditPassword(e.target.value)}
                        placeholder="Leave blank to keep current password"
                        className="w-full h-10 px-3.5 pr-10 text-[13px]"
                      />
                      <button
                        type="button"
                        aria-label={showEditPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowEditPassword((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded text-[#5C6B77] hover:bg-[#F2F3EE]"
                      >
                        {showEditPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    <PasswordStrengthBar password={editPassword} />
                  </div>

                  {(editPassword.length > 0 || editConfirmPassword.length > 0) && (
                    <div className="ms-panel-in">
                      <label className="block text-[11px] font-semibold text-[#10243A] mb-1.5">
                        Confirm New Password
                      </label>
                      <input
                        type={showEditPassword ? 'text' : 'password'}
                        value={editConfirmPassword}
                        onChange={(e) => setEditConfirmPassword(e.target.value)}
                        placeholder="Re-enter new password"
                        className="w-full h-10 px-3.5 text-[13px]"
                      />
                      {editConfirmPassword.length > 0 && (
                        <p
                          className={`mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium ${
                            editPasswordsMatch ? 'text-[#168C83]' : 'text-[#A93636]'
                          }`}
                        >
                          {editPasswordsMatch ? (
                            <>
                              <Check className="h-3.5 w-3.5" />
                              Passwords match
                            </>
                          ) : (
                            'Passwords do not match'
                          )}
                        </p>
                      )}
                    </div>
                  )}

                  <p className="rounded-[5px] bg-[#F5F5F0] px-3 py-2 text-[11px] text-[#5C6B77] leading-relaxed">
                    Passwords are encrypted immediately and never stored in plain text. Setting a new password automatically signs out previous active sessions.
                  </p>
                </div>
              </div>
            </form>

            {/* Sticky Footer */}
            <div className="flex items-center justify-between gap-3 border-t border-[#D9DDD6] bg-white px-6 py-4 shrink-0">
              <span className="text-[11px] text-[#5C6B77]">
                Changes take effect immediately
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={closeEditModal}
                  disabled={savingEdit}
                  className="h-10 rounded-[5px] border border-[#C5CCC6] bg-white px-4 text-[12px] font-semibold text-[#10243A] hover:bg-[#F5F5F0] disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="edit-user-form"
                  disabled={savingEdit}
                  className="inline-flex h-10 items-center gap-2 rounded-[5px] bg-[#168C83] px-5 text-[12px] font-semibold text-white hover:bg-[#12736B] disabled:opacity-60"
                >
                  {savingEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{savingEdit ? 'Saving...' : 'Save Changes'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
