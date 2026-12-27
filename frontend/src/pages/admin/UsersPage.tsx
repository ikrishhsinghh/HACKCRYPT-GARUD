import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  Search,
  UserPlus,
  X,
} from 'lucide-react';
import { api } from '../../services/api';
import {
  fetchUsersFromFirestore,
  provisionUserDirectInFirebase,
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
  if (status === 'pending_approval') return { dot: 'bg-[#B7791F]', label: 'Pending' };
  if (status === 'suspended') return { dot: 'bg-[#B7791F]', label: 'Suspended' };
  if (status === 'deactivated') return { dot: 'bg-[#687887]', label: 'Inactive' };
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
            className={`h-[3px] flex-1 transition-colors duration-200 ${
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
  const navigate = useNavigate();
  const { user: actor, health } = useAuth();
  const isMainAdmin = actor?.role === 'main_admin';
  const isResourceManager = actor?.role === 'resource_manager';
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
        setMessage(`Created ${ROLE_DISPLAY_NAMES[created.role]} account for ${created.email}.`);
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

  const createPasswordsMatch =
    confirmPassword.length > 0 && initialPassword === confirmPassword;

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

      {/* Feedback Banner */}
      {message && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 border border-[#D9DDD6] border-l-[3px] border-l-[#168C83] bg-white px-4 py-3 text-[12.5px] font-medium text-[#10243A]"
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

      {/* Minimal Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[220px] max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#788794]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search accounts..."
              className="w-full h-9 pl-9 pr-3 text-[12.5px] bg-white rounded-[4px] border border-[#C5CCC6]"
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
            className="inline-flex h-9 items-center gap-1.5 rounded-[4px] border border-[#C5CCC6] bg-white px-3 text-[12px] font-medium text-[#10243A] hover:bg-[#F5F5F0]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreatePanel((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-[4px] bg-[#10243A] px-4 text-[12px] font-semibold text-white hover:bg-[#1E3A56]"
          >
            {showCreatePanel ? <X className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
            <span>{showCreatePanel ? 'Close' : 'New Account'}</span>
          </button>
        </div>
      </div>

      {/* Inline Provisioning Form */}
      {showCreatePanel && (
        <form
          onSubmit={createAccount}
          className="border border-[#C5CCC6] bg-white p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-[#E6E8E2] pb-3.5">
            <div>
              <h3 className="text-[14px] font-semibold text-[#10243A]">
                {isMainAdmin ? 'Create New Account' : 'Create Staff Account'}
              </h3>
              <p className="text-[12px] text-[#5C6B77] mt-0.5">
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

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            <div>
              <label className="block text-[12px] font-medium text-[#10243A] mb-1.5">
                Full Name
              </label>
              <input
                required
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-10 rounded-[4px] border border-[#C5CCC6] px-3.5 text-[13.5px]"
                placeholder="Dr. Jane Smith"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#10243A] mb-1.5">
                Official Email
              </label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-10 rounded-[4px] border border-[#C5CCC6] px-3.5 text-[13.5px]"
                placeholder="name@blountmemorial.org"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#10243A] mb-1.5">
                Designation
              </label>
              <input
                required
                type="text"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                className="w-full h-10 rounded-[4px] border border-[#C5CCC6] px-3.5 text-[13.5px]"
                placeholder={isMainAdmin ? 'Operations Lead' : 'Charge Nurse'}
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#10243A] mb-1.5">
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
                <label className="block text-[12px] font-medium text-[#10243A] mb-1.5">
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
              <label className="block text-[12px] font-medium text-[#10243A] mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  required
                  minLength={8}
                  type={showPassword ? 'text' : 'password'}
                  value={initialPassword}
                  onChange={(e) => setInitialPassword(e.target.value)}
                  className="w-full h-10 rounded-[4px] border border-[#C5CCC6] px-3.5 pr-10 text-[13.5px]"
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
              <label className="block text-[12px] font-medium text-[#10243A] mb-1.5">
                Confirm Password
              </label>
              <input
                required
                minLength={8}
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full h-10 rounded-[4px] border border-[#C5CCC6] px-3.5 text-[13.5px]"
                placeholder="Re-enter password"
              />
              {confirmPassword.length > 0 && (
                <p
                  className={`mt-1.5 inline-flex items-center gap-1 text-[11.5px] ${
                    createPasswordsMatch ? 'text-[#168C83]' : 'text-[#A93636]'
                  }`}
                >
                  {createPasswordsMatch ? (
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

          <div className="flex items-center justify-end gap-2.5 border-t border-[#E6E8E2] pt-4">
            <button
              type="button"
              onClick={() => setShowCreatePanel(false)}
              className="h-9 rounded-[4px] border border-[#C5CCC6] bg-white px-4 text-[12px] font-medium text-[#10243A] hover:bg-[#F5F5F0]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-9 items-center gap-2 rounded-[4px] bg-[#10243A] px-5 text-[12px] font-semibold text-white hover:bg-[#1E3A56] disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{submitting ? 'Creating...' : 'Create Account'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Clean Enterprise Account Directory */}
      <div className="overflow-hidden border border-[#D9DDD6] bg-white">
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
                      onClick={() => canEditThisUser && navigate(`/users/${u.uid}/edit`)}
                      className={`group transition-colors ${
                        canEditThisUser ? 'cursor-pointer hover:bg-[#F7F7F4]' : ''
                      }`}
                    >
                      <td className="py-3.5 pl-5 pr-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] border border-[#D9DDD6] bg-[#F2F3EE] text-[10.5px] font-bold text-[#10243A]">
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
                            onClick={() => navigate(`/users/${u.uid}/edit`)}
                            className="inline-flex items-center rounded-[4px] border border-[#C5CCC6] bg-white px-3.5 py-1.5 text-[12px] font-medium text-[#10243A] transition-colors hover:border-[#10243A] hover:bg-[#10243A] hover:text-white"
                          >
                            Edit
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
    </div>
  );
};
