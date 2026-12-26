import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, RefreshCw, Search, UserPlus } from 'lucide-react';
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
  type DepartmentId,
  type UserProfile,
  type UserRole,
} from '../../types';
import { CustomSelect } from '../../components/ui/CustomSelect';
import { EmptyState, ErrorState, LoadingState, SectionCard, StatusBadge } from '../../components/ui/Primitives';

export const UsersPage: React.FC = () => {
  const { user: actor, health } = useAuth();
  const isMainAdmin = actor?.role === 'main_admin';
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');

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
      if (health?.firebaseAdminConfigured) {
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
  }, [actor?.uid, health?.firebaseAdminConfigured]);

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
      if (health?.firebaseAdminConfigured) {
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
          `Created ${ROLE_DISPLAY_NAMES[created.role]} account for ${created.email}. They can now sign in with the password you set.`
        );
      }
      setName('');
      setEmail('');
      setDesignation('');
      setInitialPassword('');
      setConfirmPassword('');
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

  const updateAccount = async (
    uid: string,
    patch: { role?: UserRole; departmentId?: DepartmentId | null; accountStatus?: UserProfile['accountStatus'] }
  ) => {
    if (!actor) return;
    setError(null);
    try {
      if (health?.firebaseAdminConfigured) {
        await api.patch(`/users/${uid}`, patch);
      } else {
        await updateUserInFirestore(actor, uid, patch);
      }
      await load();
    } catch (err: any) {
      setError(err?.message || 'Unable to update account.');
    }
  };

  const filteredUsers = users.filter((u) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.designation.toLowerCase().includes(q);
    const matchesRole = !roleFilter || u.role === roleFilter;
    return matchesSearch && matchesRole;
  });

  const roleCreateOptions = [
    ...(isMainAdmin ? [{ value: 'resource_manager', label: 'Resource Manager' }] : []),
    { value: 'department_manager', label: 'Department Manager' },
    { value: 'medical_staff', label: 'Medical Staff' },
  ];

  const roleFilterOptions = [
    { value: '', label: 'All Roles' },
    ...(isMainAdmin
      ? [
          { value: 'main_admin', label: 'Main Admin' },
          { value: 'resource_manager', label: 'Resource Manager' },
        ]
      : []),
    { value: 'department_manager', label: 'Department Manager' },
    { value: 'medical_staff', label: 'Medical Staff' },
  ];

  return (
    <SectionCard
      title="User Management"
      subtitle={
        isMainAdmin
          ? 'Create Resource Manager, Department Manager, and Medical Staff accounts.'
          : 'Create Department Manager and Medical Staff accounts and assign departments.'
      }
      action={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={load}
            className="inline-flex h-10 items-center gap-1.5 rounded-[7px] border border-[#C7D3DF] bg-white px-3.5 text-xs font-semibold text-[#182B3A] hover:bg-[#F5F8FA]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex h-10 items-center gap-1.5 rounded-[7px] bg-[#10243A] px-4 text-xs font-semibold text-white hover:bg-[#176B87]"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>{showForm ? 'Hide Form' : 'Create Account'}</span>
          </button>
        </div>
      }
    >
      {message && (
        <div className="mb-4 rounded-lg border border-[#DCE4EC] bg-[#F4F8F6] px-4 py-3 text-xs font-medium text-[#1F654E]">
          {message}
        </div>
      )}
      {error && (
        <div className="mb-4">
          <ErrorState message={error} onRetry={load} />
        </div>
      )}

      {showForm && (
        <form onSubmit={createAccount} className="ms-panel-in mb-6 rounded-lg border border-[#DCE4EC] bg-[#F7FAFC] p-5 space-y-4">
          <div>
            <h3 className="text-[13px] font-semibold text-[#10243A]">
              {isMainAdmin ? 'Create New Account' : 'Create New Staff Account'}
            </h3>
            <p className="text-[11.5px] text-[#5C6E80] mt-0.5">
              Assign the user&apos;s role, department, and login password below.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Full Name</label>
              <input required type="text" value={name} onChange={(e) => setName(e.target.value)} className="w-full h-10 px-3.5 text-[13px]" placeholder="Dr. Jane Smith" />
            </div>
            <div>
              <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Official Email</label>
              <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full h-10 px-3.5 text-[13px]" placeholder="user@blountmemorial.org" />
            </div>
            <div>
              <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Designation</label>
              <input required type="text" value={designation} onChange={(e) => setDesignation(e.target.value)} className="w-full h-10 px-3.5 text-[13px]" placeholder={isMainAdmin ? 'Resource Manager' : 'Charge Nurse'} />
            </div>
            <div>
              <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Assign Role</label>
              <CustomSelect
                value={role}
                onChange={(v) => setRole(v as UserRole)}
                options={roleCreateOptions}
              />
            </div>
            {(role === 'department_manager' || role === 'medical_staff') && (
              <div>
                <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Assigned Department</label>
                <CustomSelect
                  value={departmentId}
                  onChange={(v) => setDepartmentId(v as DepartmentId)}
                  options={ALL_DEPARTMENTS.map((d) => ({ value: d.id, label: d.name }))}
                />
              </div>
            )}
            <div>
              <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Set Login Password</label>
              <div className="relative">
                <input
                  required
                  minLength={8}
                  type={showPassword ? 'text' : 'password'}
                  value={initialPassword}
                  onChange={(e) => setInitialPassword(e.target.value)}
                  className="w-full h-10 px-3.5 pr-10 text-[13px]"
                  placeholder="Minimum 8 characters"
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded text-[#687887] hover:bg-[#EDF2F6]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Confirm Password</label>
              <input
                required
                minLength={8}
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full h-10 px-3.5 text-[13px]"
                placeholder="Re-enter password"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={submitting}
                className="w-full h-10 rounded-[7px] bg-[#168C83] px-4 text-xs font-semibold text-white hover:bg-[#13756d]"
              >
                {submitting ? 'Creating Account...' : 'Create Account'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Search & Filter */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-72 max-w-full">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#75889b]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, designation..."
              className="w-full h-10 pl-9 pr-3.5 text-[13px]"
            />
          </div>
          <CustomSelect
            value={roleFilter}
            onChange={setRoleFilter}
            options={roleFilterOptions}
            className="w-48"
          />
        </div>
        <p className="text-[11.5px] font-medium text-[#5C6E80]">{filteredUsers.length} registered account(s)</p>
      </div>

      {loading ? (
        <LoadingState message="Loading user directory..." />
      ) : filteredUsers.length === 0 ? (
        <EmptyState title="No users found" subtitle="Accounts you create here will appear immediately." />
      ) : (
        <div className="overflow-x-auto -mx-5 px-5">
          <table className="w-full min-w-[920px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#E6EDF3] uppercase">
                <th className="pb-2.5 pr-4">Name &amp; Email</th>
                <th className="pb-2.5 pr-4 w-52">Role</th>
                <th className="pb-2.5 pr-4 w-56">Department</th>
                <th className="pb-2.5 pr-4">Designation</th>
                <th className="pb-2.5 pr-4">Status</th>
                <th className="pb-2.5 text-right">Account Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {filteredUsers.map((u) => {
                const isSelf = u.uid === actor?.uid;
                const canManageThisUser =
                  !isSelf && (isMainAdmin || u.role === 'department_manager' || u.role === 'medical_staff');
                return (
                  <tr key={u.uid} className="hover:bg-[#F7FAFC]">
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-[#132333]">{u.name}</p>
                      <p className="text-[11px] text-[#6B7C8D]">{u.email}</p>
                    </td>
                    <td className="py-3 pr-4">
                      {canManageThisUser ? (
                        <CustomSelect
                          size="sm"
                          value={u.role}
                          onChange={(nextRole) =>
                            updateAccount(u.uid, {
                              role: nextRole as UserRole,
                              departmentId:
                                nextRole === 'department_manager' || nextRole === 'medical_staff'
                                  ? u.departmentId || 'general_medicine'
                                  : null,
                            })
                          }
                          options={roleCreateOptions}
                        />
                      ) : (
                        <span className="font-medium text-[#132333]">{ROLE_DISPLAY_NAMES[u.role]}</span>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      {canManageThisUser && (u.role === 'department_manager' || u.role === 'medical_staff') ? (
                        <CustomSelect
                          size="sm"
                          value={u.departmentId || 'general_medicine'}
                          onChange={(v) => updateAccount(u.uid, { departmentId: v as DepartmentId })}
                          options={ALL_DEPARTMENTS.map((d) => ({ value: d.id, label: d.name }))}
                        />
                      ) : (
                        <span>{u.departmentId ? DEPARTMENT_NAMES[u.departmentId] || u.departmentId : 'Hospital-Wide'}</span>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-[#5C6E80]">{u.designation}</td>
                    <td className="py-3 pr-4"><StatusBadge status={u.accountStatus} /></td>
                    <td className="py-3 text-right whitespace-nowrap">
                      {isSelf ? (
                        <span className="text-[11px] text-[#7B8C9D]">Current user</span>
                      ) : !canManageThisUser ? (
                        <span className="text-[11px] text-[#7B8C9D]">Restricted</span>
                      ) : u.accountStatus === 'active' ? (
                        <button
                          type="button"
                          onClick={() => updateAccount(u.uid, { accountStatus: 'suspended' })}
                          className="rounded-[6px] border border-[#C7D3DF] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#8F5F10] hover:border-[#C98924]"
                        >
                          Suspend
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => updateAccount(u.uid, { accountStatus: 'active' })}
                          className="rounded-[6px] border border-[#C7D3DF] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#1F654E] hover:border-[#2C7A60]"
                        >
                          Activate
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </SectionCard>
  );
};
