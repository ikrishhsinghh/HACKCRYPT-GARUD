import React, { useEffect, useState } from 'react';
import { Check, Copy, Eye, EyeOff, KeyRound, Pencil, RefreshCw, Search, ShieldCheck, UserPlus, X } from 'lucide-react';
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
import { EmptyState, ErrorState, LoadingState, SectionCard, StatusBadge } from '../../components/ui/Primitives';

export const UsersPage: React.FC = () => {
  const { user: actor, health } = useAuth();
  const isMainAdmin = actor?.role === 'main_admin';
  const isResourceManager = actor?.role === 'resource_manager';
  const backendReady = Boolean(health?.firebaseAdminConfigured);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');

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

  // Main Admin password reset link oversight modal/banner
  const [generatingResetFor, setGeneratingResetFor] = useState<string | null>(null);
  const [resetLinkModal, setResetLinkModal] = useState<{
    email: string;
    resetLink: string;
    note: string;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Resource Manager edit user & password modal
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
    if (!actor || !editingUser || !isResourceManager) return;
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
        setEditError('Password updates require the live Firebase Admin backend to be connected.');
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

    setSavingEdit(true);
    try {
      if (backendReady) {
        const body: Record<string, any> = {
          name: editName.trim(),
          designation: editDesignation.trim(),
          departmentId: isScoped ? editDepartmentId : null,
        };
        if (editingUser.role !== 'resource_manager') {
          body.role = editRole;
        }
        if (!isSelf) {
          body.accountStatus = editStatus;
        }
        if (wantsPasswordChange) {
          body.newPassword = editPassword;
        }
        const res = await api.patch<{ user: UserProfile; passwordUpdated?: boolean }>(
          `/users/${editingUser.uid}`,
          body
        );
        setMessage(
          res.passwordUpdated
            ? `Updated ${res.user.email} details and changed password in Firebase Auth (existing sessions revoked).`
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
        if (editingUser.role !== 'resource_manager') patch.role = editRole;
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

  const generateResetLink = async (u: UserProfile) => {
    if (!isMainAdmin) return;
    setError(null);
    setMessage(null);
    if (!backendReady) {
      setError('Password reset links require the live Firebase Admin backend to be connected.');
      return;
    }
    setGeneratingResetFor(u.uid);
    setCopiedLink(false);
    try {
      const res = await api.post<{ email: string; resetLink: string; note: string }>(
        `/users/${u.uid}/password-reset-link`
      );
      setResetLinkModal({
        email: res.email,
        resetLink: res.resetLink,
        note: res.note,
      });
    } catch (err: any) {
      setError(err?.message || 'Unable to generate password reset link.');
    } finally {
      setGeneratingResetFor(null);
    }
  };

  const copyResetLink = async () => {
    if (!resetLinkModal) return;
    try {
      await navigator.clipboard.writeText(resetLinkModal.resetLink);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Fallback: user can copy manually from the input box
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
      : [{ value: 'resource_manager', label: 'Resource Manager' }]),
    { value: 'department_manager', label: 'Department Manager' },
    { value: 'medical_staff', label: 'Medical Staff' },
  ];

  const formatDate = (iso?: string | null) => {
    if (!iso) return 'Initial setup';
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return 'Initial setup';
    return dt.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  };

  return (
    <SectionCard
      title="User Management"
      subtitle={
        isMainAdmin
          ? 'Create accounts and oversee password security status & reset links. Only Resource Managers edit existing user details and passwords.'
          : 'Create accounts and edit user details & passwords for all non-admin accounts.'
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
      {isMainAdmin && (
        <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-[#D4E2EE] bg-[#F3F8FC] px-4 py-3 text-xs text-[#1B3A54]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#176B87]" />
          <p>
            <strong>Password security policy:</strong> Firebase Authentication stores one-way encrypted password hashes only, so existing plaintext passwords can never be viewed or stored. As <strong>Main Admin</strong>, you can view password security status and generate secure reset links below. Editing existing user details and updating passwords is restricted exclusively to the <strong>Resource Manager</strong> (excluding Main Admin accounts).
          </p>
        </div>
      )}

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

      {resetLinkModal && (
        <div className="mb-5 rounded-lg border border-[#176B87]/40 bg-[#F2F9FA] p-4 space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#10243A]">
                Password Reset Link Generated — {resetLinkModal.email}
              </p>
              <p className="mt-0.5 text-[11px] text-[#5C6E80]">{resetLinkModal.note}</p>
            </div>
            <button
              type="button"
              onClick={() => setResetLinkModal(null)}
              className="rounded p-1 text-[#5C6E80] hover:bg-white hover:text-[#10243A]"
              aria-label="Close reset link panel"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              readOnly
              value={resetLinkModal.resetLink}
              className="flex-1 min-w-[260px] h-9 rounded border border-[#C7D3DF] bg-white px-3 font-mono text-[11px] text-[#10243A]"
            />
            <button
              type="button"
              onClick={copyResetLink}
              className="inline-flex h-9 items-center gap-1.5 rounded bg-[#10243A] px-3.5 text-xs font-semibold text-white hover:bg-[#176B87]"
            >
              {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
            </button>
          </div>
        </div>
      )}

      {showForm && (
        <form onSubmit={createAccount} className="ms-panel-in mb-6 rounded-lg border border-[#DCE4EC] bg-[#F7FAFC] p-5 space-y-4">
          <div>
            <h3 className="text-[13px] font-semibold text-[#10243A]">
              {isMainAdmin ? 'Create New Account' : 'Create New Staff Account'}
            </h3>
            <p className="text-[11.5px] text-[#5C6E80] mt-0.5">
              Assign the user&apos;s role, department, and initial login password (sent directly to Firebase Auth; never stored in Firestore).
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
          <table className="w-full min-w-[980px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#E6EDF3] uppercase">
                <th className="pb-2.5 pr-4">Name &amp; Email</th>
                <th className="pb-2.5 pr-4">Role</th>
                <th className="pb-2.5 pr-4">Department</th>
                <th className="pb-2.5 pr-4">Designation</th>
                <th className="pb-2.5 pr-4">Status</th>
                {isMainAdmin && <th className="pb-2.5 pr-4">Password Oversight</th>}
                <th className="pb-2.5 text-right">{isMainAdmin ? 'Access Control' : 'Edit & Password'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {filteredUsers.map((u) => {
                const isSelf = u.uid === actor?.uid;
                const canRmEdit = isResourceManager && u.role !== 'main_admin';
                return (
                  <tr key={u.uid} className="hover:bg-[#F7FAFC]">
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-[#132333]">
                        {u.name}{' '}
                        {isSelf && <span className="ml-1 text-[10px] font-normal text-[#176B87]">(You)</span>}
                      </p>
                      <p className="text-[11px] text-[#6B7C8D]">{u.email}</p>
                    </td>
                    <td className="py-3 pr-4">
                      <span className="font-medium text-[#132333]">{ROLE_DISPLAY_NAMES[u.role]}</span>
                    </td>
                    <td className="py-3 pr-4">
                      <span>{u.departmentId ? DEPARTMENT_NAMES[u.departmentId] || u.departmentId : 'Hospital-Wide'}</span>
                    </td>
                    <td className="py-3 pr-4 text-[#5C6E80]">{u.designation}</td>
                    <td className="py-3 pr-4"><StatusBadge status={u.accountStatus} /></td>
                    {isMainAdmin && (
                      <td className="py-3 pr-4">
                        <div className="flex flex-col gap-0.5">
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1B3A54]">
                            <KeyRound className="h-3 w-3 text-[#176B87]" />
                            {u.passwordManagedBy || 'Firebase Auth (encrypted)'}
                          </span>
                          <span className="text-[10.5px] text-[#6B7C8D]">
                            Last set: {formatDate(u.passwordUpdatedAt)}
                            {u.passwordUpdatedBy ? ` · by ${u.passwordUpdatedBy}` : ''}
                          </span>
                        </div>
                      </td>
                    )}
                    <td className="py-3 text-right whitespace-nowrap">
                      {isMainAdmin ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={generatingResetFor === u.uid}
                            onClick={() => generateResetLink(u)}
                            className="inline-flex items-center gap-1 rounded-[6px] border border-[#C7D3DF] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#10243A] hover:border-[#176B87] disabled:opacity-50"
                          >
                            <KeyRound className="h-3 w-3" />
                            <span>{generatingResetFor === u.uid ? 'Generating...' : 'Reset Link'}</span>
                          </button>
                          <span className="text-[10.5px] text-[#7B8C9D]">RM edits</span>
                        </div>
                      ) : canRmEdit ? (
                        <button
                          type="button"
                          onClick={() => openEditModal(u)}
                          className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#C7D3DF] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#10243A] hover:border-[#168C83] hover:text-[#168C83]"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>Edit / Password</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#7B8C9D]">Protected</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Resource Manager Edit User & Password Modal */}
      {editingUser && isResourceManager && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#10243A]/45 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#DCE4EC] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-[#E6EDF3] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#10243A]">Edit User &amp; Password</h3>
                <p className="text-xs text-[#5C6E80]">{editingUser.email}</p>
              </div>
              <button
                type="button"
                onClick={closeEditModal}
                className="rounded p-1 text-[#5C6E80] hover:bg-[#F5F8FA] hover:text-[#10243A]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {editError && (
              <div className="mt-4 rounded-md border border-[#E5B8B8] bg-[#FDF3F3] px-3 py-2 text-xs font-medium text-[#9B2C2C]">
                {editError}
              </div>
            )}

            <form onSubmit={saveUserEdit} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1">Full Name</label>
                  <input
                    required
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full h-10 px-3 text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1">Designation</label>
                  <input
                    required
                    type="text"
                    value={editDesignation}
                    onChange={(e) => setEditDesignation(e.target.value)}
                    className="w-full h-10 px-3 text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1">Role</label>
                  {editingUser.role === 'resource_manager' ? (
                    <input
                      type="text"
                      readOnly
                      value={ROLE_DISPLAY_NAMES[editingUser.role]}
                      className="w-full h-10 px-3 text-[13px] bg-[#F5F8FA] text-[#5C6E80]"
                    />
                  ) : (
                    <CustomSelect
                      value={editRole}
                      onChange={(v) => setEditRole(v as UserRole)}
                      options={[
                        { value: 'department_manager', label: 'Department Manager' },
                        { value: 'medical_staff', label: 'Medical Staff' },
                      ]}
                    />
                  )}
                </div>
                {(editRole === 'department_manager' || editRole === 'medical_staff') && (
                  <div>
                    <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1">Department</label>
                    <CustomSelect
                      value={editDepartmentId}
                      onChange={(v) => setEditDepartmentId(v as DepartmentId)}
                      options={ALL_DEPARTMENTS.map((d) => ({ value: d.id, label: d.name }))}
                    />
                  </div>
                )}
                <div className="sm:col-span-2">
                  <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1">Account Status</label>
                  {editingUser.uid === actor?.uid ? (
                    <input
                      type="text"
                      readOnly
                      value="Active (cannot suspend your own account)"
                      className="w-full h-10 px-3 text-[13px] bg-[#F5F8FA] text-[#5C6E80]"
                    />
                  ) : (
                    <CustomSelect
                      value={editStatus}
                      onChange={(v) => setEditStatus(v as AccountStatus)}
                      options={[
                        { value: 'active', label: 'Active' },
                        { value: 'suspended', label: 'Suspended' },
                        { value: 'deactivated', label: 'Deactivated' },
                      ]}
                    />
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-[#DCE4EC] bg-[#F7FAFC] p-3.5 space-y-3">
                <div>
                  <p className="text-[12px] font-semibold text-[#10243A]">Change Password (Optional)</p>
                  <p className="text-[11px] text-[#5C6E80]">
                    Leave blank to keep the current password. Updates directly in Firebase Auth and signs out old sessions.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                      className="absolute right-2 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded text-[#687887] hover:bg-[#EDF2F6]"
                    >
                      {showEditPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <input
                    type={showEditPassword ? 'text' : 'password'}
                    value={editConfirmPassword}
                    onChange={(e) => setEditConfirmPassword(e.target.value)}
                    placeholder="Confirm new password"
                    className="w-full h-10 px-3 text-[13px]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={closeEditModal}
                  className="h-10 rounded-[7px] border border-[#C7D3DF] bg-white px-4 text-xs font-semibold text-[#182B3A] hover:bg-[#F5F8FA]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="h-10 rounded-[7px] bg-[#168C83] px-5 text-xs font-semibold text-white hover:bg-[#13756d] disabled:opacity-60"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </SectionCard>
  );
};
