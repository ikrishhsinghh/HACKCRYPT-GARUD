import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2 } from 'lucide-react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { api } from '../../services/api';
import {
  fetchUsersFromFirestore,
  mapFirestoreUserDoc,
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
import { ErrorState, LoadingState } from '../../components/ui/Primitives';

/* ---------- Helpers ---------- */

function getInitials(name: string): string {
  const parts = (name || '?').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return 'Initial setup';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Initial setup';
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function statusDotClass(status: AccountStatus): string {
  if (status === 'active') return 'bg-[#168C83]';
  if (status === 'suspended' || status === 'pending_approval') return 'bg-[#B7791F]';
  if (status === 'rejected') return 'bg-[#A93636]';
  return 'bg-[#687887]';
}

function statusLabel(status: AccountStatus): string {
  if (status === 'active') return 'Active';
  if (status === 'suspended') return 'Suspended';
  if (status === 'deactivated') return 'Inactive';
  if (status === 'pending_approval') return 'Pending Approval';
  return 'Rejected';
}

const ACCESS_MATRIX: Record<UserRole, { area: string; access: string }[]> = {
  main_admin: [
    { area: 'Operational Scope', access: 'All six hospital departments' },
    { area: 'Administration', access: 'Full user management, approvals, audit logs & settings' },
    { area: 'Forecasting & Intelligence', access: 'Hospital-wide analytics, emergency forecast & optimization' },
    { area: 'GARUD AI Assistant', access: 'Hospital-wide operational queries & reports' },
  ],
  resource_manager: [
    { area: 'Operational Scope', access: 'All six hospital departments' },
    { area: 'Administration', access: 'Manage non-admin accounts, roles, status & passwords' },
    { area: 'Forecasting & Intelligence', access: 'Hospital-wide analytics, emergency forecast & optimization' },
    { area: 'GARUD AI Assistant', access: 'Hospital-wide operational queries & reports' },
  ],
  department_manager: [
    { area: 'Operational Scope', access: 'Restricted strictly to assigned department' },
    { area: 'Operations & Resources', access: 'Beds, admissions, unit staff, shifts, inventory & equipment' },
    { area: 'Forecasting & Intelligence', access: 'Department-scoped forecasts & recommendations' },
    { area: 'Administration', access: 'No administrative access' },
  ],
  medical_staff: [
    { area: 'Operational Scope', access: 'Restricted strictly to assigned department' },
    { area: 'Operations & Resources', access: 'Assigned admissions, beds, doctors, shifts & equipment' },
    { area: 'Forecasting & Intelligence', access: 'Not permitted' },
    { area: 'Administration', access: 'No administrative access' },
  ],
};

const STATUS_OPTIONS: {
  value: AccountStatus;
  label: string;
  description: string;
  accent: string;
}[] = [
  {
    value: 'active',
    label: 'Active',
    description: 'User can sign in and access all modules permitted for their assigned role and department.',
    accent: 'bg-[#168C83]',
  },
  {
    value: 'suspended',
    label: 'Suspended',
    description: 'Sign-in is temporarily blocked and active sessions are revoked. Account records remain preserved.',
    accent: 'bg-[#B7791F]',
  },
  {
    value: 'deactivated',
    label: 'Inactive',
    description: 'Account is deactivated and excluded from operational sign-in until reactivated by an administrator.',
    accent: 'bg-[#687887]',
  },
];

function passwordStrengthLabel(pw: string): { score: number; label: string } {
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

/* ---------- Component ---------- */

export const EditUserPage: React.FC = () => {
  const { uid } = useParams<{ uid: string }>();
  const navigate = useNavigate();
  const { user: actor, health, refreshProfile } = useAuth();

  const isMainAdmin = actor?.role === 'main_admin';
  const backendReady = Boolean(health?.firebaseAdminConfigured);

  const [targetUser, setTargetUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Form state
  const [fullName, setFullName] = useState('');
  const [designation, setDesignation] = useState('');
  const [role, setRole] = useState<UserRole>('medical_staff');
  const [departmentId, setDepartmentId] = useState<DepartmentId>('general_medicine');
  const [accountStatus, setAccountStatus] = useState<AccountStatus>('active');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Feedback & navigation guard
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [pendingLeaveTo, setPendingLeaveTo] = useState<string | null>(null);

  const hydrateForm = (u: UserProfile) => {
    setTargetUser(u);
    setFullName(u.name);
    setDesignation(u.designation);
    setRole(u.role);
    setDepartmentId(u.departmentId || 'general_medicine');
    setAccountStatus(
      u.accountStatus === 'pending_approval' || u.accountStatus === 'rejected'
        ? 'deactivated'
        : u.accountStatus
    );
  };

  useEffect(() => {
    if (!actor || !uid) return;
    let active = true;

    const loadUser = async () => {
      setLoading(true);
      setLoadError(null);
      try {
        let list: UserProfile[];
        if (backendReady) {
          const res = await api.get<{ items: UserProfile[] }>('/users');
          list = res.items;
        } else {
          list = await fetchUsersFromFirestore(actor);
        }
        const match = list.find((u) => u.uid === uid);
        if (!match) {
          if (active) {
            setLoadError('User account not found or you do not have permission to edit it.');
          }
          return;
        }
        if (!isMainAdmin && match.role === 'main_admin') {
          if (active) {
            setLoadError('You do not have permission to modify Main Admin accounts.');
          }
          return;
        }
        if (active) {
          hydrateForm(match);
        }
      } catch (err: any) {
        if (active) {
          setLoadError(err?.message || 'Unable to load user account details.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadUser();
    return () => {
      active = false;
    };
  }, [actor?.uid, uid, backendReady, isMainAdmin]);

  // Real-time sync when operating in direct mode (preserves form edits when dirty)
  useEffect(() => {
    if (!uid || backendReady || !actor) return;
    const unsub = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (!snap.exists()) return;
        const mapped = mapFirestoreUserDoc(snap.id, snap.data());
        if (!mapped) return;
        if (!isMainAdmin && mapped.role === 'main_admin') return;
        setTargetUser((prev) => prev || mapped);
      },
      () => {
        // Ignore transient listener errors; initial load already handles error display
      }
    );
    return () => unsub();
  }, [uid, backendReady, actor?.uid, isMainAdmin]);

  const isSelf = Boolean(targetUser && actor && targetUser.uid === actor.uid);
  const roleLocked = targetUser
    ? isMainAdmin
      ? isSelf
      : targetUser.role === 'resource_manager' || targetUser.role === 'main_admin'
    : true;
  const needsDepartment = role === 'department_manager' || role === 'medical_staff';
  const passwordSectionTouched = newPassword.length > 0 || confirmPassword.length > 0;

  const isDirty = useMemo(() => {
    if (!targetUser) return false;
    const initialStatus =
      targetUser.accountStatus === 'pending_approval' || targetUser.accountStatus === 'rejected'
        ? 'deactivated'
        : targetUser.accountStatus;
    const deptChanged = needsDepartment
      ? departmentId !== (targetUser.departmentId || 'general_medicine')
      : targetUser.departmentId !== null;

    return (
      fullName.trim() !== targetUser.name ||
      designation.trim() !== targetUser.designation ||
      (!roleLocked && role !== targetUser.role) ||
      deptChanged ||
      (!isSelf && accountStatus !== initialStatus) ||
      passwordSectionTouched
    );
  }, [
    targetUser,
    fullName,
    designation,
    role,
    departmentId,
    accountStatus,
    needsDepartment,
    roleLocked,
    isSelf,
    passwordSectionTouched,
  ]);

  // Warn on tab close / browser refresh when unsaved edits exist
  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  const requestNavigate = (to: string) => {
    if (saving) return;
    if (isDirty) {
      setPendingLeaveTo(to);
      return;
    }
    navigate(to);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !targetUser || saving) return;
    setFormError(null);
    setSuccessMsg(null);

    if (fullName.trim().length < 2) {
      setFormError('Full Name must be at least 2 characters.');
      return;
    }
    if (designation.trim().length < 2) {
      setFormError('Designation must be at least 2 characters.');
      return;
    }
    if (needsDepartment && !departmentId) {
      setFormError('Please select a hospital department for this role.');
      return;
    }
    if (passwordSectionTouched) {
      if (!backendReady) {
        setFormError('Password updates are currently unavailable. Please try again shortly.');
        return;
      }
      if (newPassword.length < 8) {
        setFormError('New password must be at least 8 characters long.');
        return;
      }
      if (newPassword !== confirmPassword) {
        setFormError('New password and confirmation do not match.');
        return;
      }
    }

    setSaving(true);
    try {
      let updatedProfile: UserProfile;
      let passwordUpdated = false;

      if (backendReady) {
        const payload: Record<string, any> = {
          name: fullName.trim(),
          designation: designation.trim(),
          departmentId: needsDepartment ? departmentId : null,
        };
        if (!roleLocked) payload.role = role;
        if (!isSelf) payload.accountStatus = accountStatus;
        if (passwordSectionTouched) payload.newPassword = newPassword;

        const res = await api.patch<{ user: UserProfile; passwordUpdated?: boolean }>(
          `/users/${targetUser.uid}`,
          payload
        );
        updatedProfile = res.user;
        passwordUpdated = Boolean(res.passwordUpdated);
      } else {
        const patch: {
          name: string;
          designation: string;
          role?: UserRole;
          departmentId: DepartmentId | null;
          accountStatus?: AccountStatus;
        } = {
          name: fullName.trim(),
          designation: designation.trim(),
          departmentId: needsDepartment ? departmentId : null,
        };
        if (!roleLocked) patch.role = role;
        if (!isSelf) patch.accountStatus = accountStatus;

        await updateUserInFirestore(actor, targetUser.uid, patch);
        updatedProfile = {
          ...targetUser,
          ...patch,
          updatedAt: new Date().toISOString(),
        };
      }

      hydrateForm(updatedProfile);
      setNewPassword('');
      setConfirmPassword('');
      setShowPassword(false);
      setPendingLeaveTo(null);

      // Reflect role, name, or department changes immediately across header/sidebar if editing self
      if (isSelf) {
        await refreshProfile();
      }

      setSuccessMsg(
        passwordUpdated
          ? 'Changes saved. Password updated and previous active sessions have been signed out.'
          : 'Account changes have been saved successfully.'
      );
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save changes. Please verify your inputs and try again.');
    } finally {
      setSaving(false);
    }
  };

  const roleSelectOptions = isMainAdmin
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

  const pwStrength = passwordStrengthLabel(newPassword);
  const pwMatches = confirmPassword.length > 0 && newPassword === confirmPassword;

  if (loading) {
    return (
      <div className="max-w-[1160px]">
        <LoadingState message="Loading user account record..." />
      </div>
    );
  }

  if (loadError || !targetUser) {
    return (
      <div className="max-w-[1160px] space-y-5">
        <nav aria-label="Breadcrumb" className="text-[12px] text-[#5C6B77]">
          <Link to="/users" className="hover:text-[#10243A] hover:underline">
            Administration
          </Link>
          <span className="mx-2 text-[#9AA5AE]">/</span>
          <Link to="/users" className="hover:text-[#10243A] hover:underline">
            User Management
          </Link>
          <span className="mx-2 text-[#9AA5AE]">/</span>
          <span className="text-[#10243A] font-medium">Edit User</span>
        </nav>
        <ErrorState
          message={loadError || 'Unable to open this user account.'}
          onRetry={() => navigate('/users')}
        />
      </div>
    );
  }

  return (
    <div className="max-w-[1160px] space-y-6 pb-8">
      {/* Breadcrumb Navigation */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center text-[12px] text-[#5C6B77]">
        <button
          type="button"
          onClick={() => requestNavigate('/users')}
          className="hover:text-[#10243A] hover:underline transition-colors"
        >
          Administration
        </button>
        <span className="mx-2 text-[#A0AAB2]" aria-hidden="true">/</span>
        <button
          type="button"
          onClick={() => requestNavigate('/users')}
          className="hover:text-[#10243A] hover:underline transition-colors"
        >
          User Management
        </button>
        <span className="mx-2 text-[#A0AAB2]" aria-hidden="true">/</span>
        <span className="font-medium text-[#10243A]">Edit User</span>
      </nav>

      {/* Page Header */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#10243A] pb-5">
        <div>
          <h1 className="font-display text-[26px] font-bold leading-tight tracking-[-0.025em] text-[#10243A]">
            Edit User
          </h1>
          <p className="mt-1 text-[13px] text-[#5C6B77]">
            Update profile details, assigned role and department, account status, and login credentials.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => requestNavigate('/users')}
            disabled={saving}
            className="h-10 rounded-[4px] border border-[#C5CCC6] bg-white px-5 text-[12.5px] font-medium text-[#10243A] transition-colors hover:bg-[#F5F5F0] disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="dedicated-edit-user-form"
            disabled={saving || !isDirty}
            className="inline-flex h-10 items-center gap-2 rounded-[4px] bg-[#10243A] px-5 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#1E3A56] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{saving ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </div>
      </header>

      {/* Unsaved-Changes In-Page Confirmation Bar */}
      {pendingLeaveTo && (
        <div
          role="alertdialog"
          aria-label="Unsaved changes confirmation"
          className="flex flex-wrap items-center justify-between gap-4 border border-[#C98924]/50 border-l-[3px] border-l-[#B7791F] bg-[#FFFDF8] px-5 py-3.5 text-[12.5px]"
        >
          <p className="font-medium text-[#10243A]">
            You have unsaved changes. Leaving this page will discard them.
          </p>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setPendingLeaveTo(null)}
              className="h-8 rounded-[4px] border border-[#C5CCC6] bg-white px-3.5 text-[12px] font-medium text-[#10243A] hover:bg-[#F5F5F0]"
            >
              Keep Editing
            </button>
            <button
              type="button"
              onClick={() => {
                const dest = pendingLeaveTo;
                setPendingLeaveTo(null);
                navigate(dest);
              }}
              className="h-8 rounded-[4px] bg-[#8C2B2B] px-3.5 text-[12px] font-semibold text-white hover:bg-[#732222]"
            >
              Discard Changes
            </button>
          </div>
        </div>
      )}

      {/* Status Feedback */}
      {successMsg && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 border-l-[3px] border-l-[#168C83] bg-white px-5 py-3.5 text-[12.5px] font-medium text-[#10243A] border-y border-r border-[#D9DDD6]"
        >
          <span className="inline-flex items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#168C83]" />
            {successMsg}
          </span>
          <button
            type="button"
            onClick={() => navigate('/users')}
            className="text-[12px] font-semibold text-[#10243A] underline underline-offset-2 hover:text-[#168C83] whitespace-nowrap"
          >
            Back to User Management
          </button>
        </div>
      )}

      {formError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 border-l-[3px] border-l-[#A93636] bg-white px-5 py-3.5 text-[12.5px] font-medium text-[#8C2B2B] border-y border-r border-[#D9DDD6]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#A93636]" />
          <span>{formError}</span>
        </div>
      )}

      {/* Compact Identity Strip */}
      <section className="flex flex-wrap items-center justify-between gap-6 border border-[#D9DDD6] bg-white px-6 py-5">
        <div className="flex items-center gap-4 min-w-0">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[4px] border border-[#D9DDD6] bg-[#F2F3EE] text-[14px] font-bold tracking-[0.04em] text-[#10243A]">
            {getInitials(targetUser.name)}
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-[16px] font-semibold text-[#10243A]">
              {targetUser.name}
              {isSelf && (
                <span className="ml-2 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[#5C6B77]">
                  (Your Account)
                </span>
              )}
            </h2>
            <p className="truncate text-[13px] text-[#5C6B77]">{targetUser.email}</p>
          </div>
        </div>

        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-8 gap-y-3 text-left sm:border-l sm:border-[#E6E8E2] sm:pl-8">
          <div>
            <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#687887]">
              Role
            </dt>
            <dd className="mt-0.5 text-[12.5px] font-medium text-[#10243A]">
              {ROLE_DISPLAY_NAMES[targetUser.role]}
            </dd>
          </div>
          <div>
            <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#687887]">
              Department
            </dt>
            <dd className="mt-0.5 text-[12.5px] font-medium text-[#10243A]">
              {targetUser.departmentId
                ? DEPARTMENT_NAMES[targetUser.departmentId] || targetUser.departmentId
                : 'Hospital-Wide'}
            </dd>
          </div>
          <div>
            <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#687887]">
              Status
            </dt>
            <dd className="mt-0.5 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#10243A]">
              <span className={`h-1.5 w-1.5 rounded-full ${statusDotClass(targetUser.accountStatus)}`} />
              {statusLabel(targetUser.accountStatus)}
            </dd>
          </div>
          <div>
            <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#687887]">
              Last Updated
            </dt>
            <dd className="mt-0.5 text-[12px] text-[#3F4D57] whitespace-nowrap">
              {formatDateTime(targetUser.updatedAt)}
            </dd>
          </div>
        </dl>
      </section>

      {/* Main Enterprise Form Ledger */}
      <form
        id="dedicated-edit-user-form"
        onSubmit={handleSave}
        noValidate
        className="border border-[#D9DDD6] bg-white divide-y divide-[#D9DDD6]"
      >
        {/* SECTION 01: Personal Information */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 px-6 py-7 sm:px-8">
          <div className="lg:col-span-4 space-y-1.5">
            <p className="font-mono text-[10.5px] font-medium uppercase tracking-[0.1em] text-[#5C6B77]">
              Section 01
            </p>
            <h3 className="text-[15px] font-semibold text-[#10243A]">
              Personal Information
            </h3>
            <p className="text-[12.5px] leading-relaxed text-[#5C6B77]">
              Core identity details displayed across operational directories, schedules, and audit records.
            </p>
          </div>

          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label
                htmlFor="edit-full-name"
                className="block text-[12px] font-medium text-[#10243A] mb-1.5"
              >
                Full Name
              </label>
              <input
                id="edit-full-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full h-10 rounded-[4px] border border-[#C5CCC6] bg-white px-3.5 text-[13.5px] text-[#10243A] focus:border-[#10243A] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="edit-designation"
                className="block text-[12px] font-medium text-[#10243A] mb-1.5"
              >
                Designation
              </label>
              <input
                id="edit-designation"
                type="text"
                required
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                className="w-full h-10 rounded-[4px] border border-[#C5CCC6] bg-white px-3.5 text-[13.5px] text-[#10243A] focus:border-[#10243A] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="edit-email"
                className="block text-[12px] font-medium text-[#10243A] mb-1.5"
              >
                Email Address
              </label>
              <input
                id="edit-email"
                type="email"
                readOnly
                value={targetUser.email}
                className="w-full h-10 rounded-[4px] border border-[#D9DDD6] bg-[#F5F5F0] px-3.5 text-[13.5px] text-[#5C6B77] cursor-not-allowed"
              />
              <p className="mt-1.5 text-[11.5px] text-[#687887]">
                Primary sign-in identifier. Cannot be modified from this screen.
              </p>
            </div>
          </div>
        </section>

        {/* SECTION 02: Professional Information */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 px-6 py-7 sm:px-8">
          <div className="lg:col-span-4 space-y-1.5">
            <p className="font-mono text-[10.5px] font-medium uppercase tracking-[0.1em] text-[#5C6B77]">
              Section 02
            </p>
            <h3 className="text-[15px] font-semibold text-[#10243A]">
              Professional Information
            </h3>
            <p className="text-[12.5px] leading-relaxed text-[#5C6B77]">
              Controls role authorization, department-level data isolation, and permitted hospital modules.
            </p>
          </div>

          <div className="lg:col-span-8 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label className="block text-[12px] font-medium text-[#10243A] mb-1.5">
                  Assigned Role
                </label>
                {roleLocked ? (
                  <>
                    <input
                      type="text"
                      readOnly
                      value={ROLE_DISPLAY_NAMES[targetUser.role]}
                      className="w-full h-10 rounded-[4px] border border-[#D9DDD6] bg-[#F5F5F0] px-3.5 text-[13.5px] text-[#5C6B77] cursor-not-allowed"
                    />
                    <p className="mt-1.5 text-[11.5px] text-[#687887]">
                      {isSelf
                        ? 'Your own active role cannot be changed here.'
                        : 'Role modification is restricted for this account tier.'}
                    </p>
                  </>
                ) : (
                  <CustomSelect
                    value={role}
                    onChange={(v) => setRole(v as UserRole)}
                    options={roleSelectOptions}
                  />
                )}
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#10243A] mb-1.5">
                  Department
                </label>
                {needsDepartment ? (
                  <CustomSelect
                    value={departmentId}
                    onChange={(v) => setDepartmentId(v as DepartmentId)}
                    options={ALL_DEPARTMENTS.map((d) => ({ value: d.id, label: d.name }))}
                  />
                ) : (
                  <>
                    <input
                      type="text"
                      readOnly
                      value="Hospital-Wide (All Departments)"
                      className="w-full h-10 rounded-[4px] border border-[#D9DDD6] bg-[#F5F5F0] px-3.5 text-[13.5px] text-[#5C6B77] cursor-not-allowed"
                    />
                    <p className="mt-1.5 text-[11.5px] text-[#687887]">
                      Applies automatically to leadership roles.
                    </p>
                  </>
                )}
              </div>
            </div>

            {/* Access Permissions Summary Table */}
            <div>
              <p className="mb-2 text-[12px] font-medium text-[#10243A]">
                Access Permissions ({ROLE_DISPLAY_NAMES[role]})
              </p>
              <div className="border border-[#E2E5DF]">
                <dl className="divide-y divide-[#E2E5DF]">
                  {ACCESS_MATRIX[role].map((row) => (
                    <div
                      key={row.area}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 px-4 py-2.5 text-[12.5px]"
                    >
                      <dt className="sm:col-span-4 font-medium text-[#3F4D57]">{row.area}</dt>
                      <dd className="sm:col-span-8 text-[#5C6B77]">{row.access}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 03: Account Management */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 px-6 py-7 sm:px-8">
          <div className="lg:col-span-4 space-y-1.5">
            <p className="font-mono text-[10.5px] font-medium uppercase tracking-[0.1em] text-[#5C6B77]">
              Section 03
            </p>
            <h3 className="text-[15px] font-semibold text-[#10243A]">
              Account Management
            </h3>
            <p className="text-[12.5px] leading-relaxed text-[#5C6B77]">
              Determine whether this account can currently sign in to the hospital workspace.
            </p>
          </div>

          <div className="lg:col-span-8">
            {isSelf ? (
              <div className="border border-[#D9DDD6] bg-[#F5F5F0] px-4 py-3.5 text-[13px] text-[#3F4D57]">
                <span className="inline-flex items-center gap-2 font-medium text-[#10243A]">
                  <span className="h-2 w-2 rounded-full bg-[#168C83]" />
                  Active
                </span>
                <p className="mt-1 text-[12px] text-[#5C6B77]">
                  You cannot suspend or deactivate the account you are currently signed in with.
                </p>
              </div>
            ) : (
              <fieldset className="border border-[#D9DDD6] divide-y divide-[#E2E5DF]">
                <legend className="sr-only">Account status</legend>
                {STATUS_OPTIONS.map((opt) => {
                  const selected = accountStatus === opt.value;
                  return (
                    <label
                      key={opt.value}
                      className={`flex cursor-pointer items-start gap-3.5 px-4 py-3.5 transition-colors ${
                        selected ? 'bg-[#F8F9F7]' : 'bg-white hover:bg-[#FAFBF9]'
                      }`}
                    >
                      <input
                        type="radio"
                        name="accountStatus"
                        value={opt.value}
                        checked={selected}
                        onChange={() => setAccountStatus(opt.value)}
                        className="mt-1 h-4 w-4 accent-[#10243A]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className={`h-2 w-2 rounded-full ${opt.accent}`} />
                          <span className="text-[13.5px] font-semibold text-[#10243A]">
                            {opt.label}
                          </span>
                          {selected && (
                            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#5C6B77]">
                              Selected
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[12px] text-[#5C6B77] leading-relaxed">
                          {opt.description}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </fieldset>
            )}
          </div>
        </section>

        {/* SECTION 04: Security Management */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 px-6 py-7 sm:px-8">
          <div className="lg:col-span-4 space-y-1.5">
            <p className="font-mono text-[10.5px] font-medium uppercase tracking-[0.1em] text-[#5C6B77]">
              Section 04
            </p>
            <h3 className="text-[15px] font-semibold text-[#10243A]">
              Security Management
            </h3>
            <p className="text-[12.5px] leading-relaxed text-[#5C6B77]">
              Optionally assign a new password. Leave both fields blank to keep the existing password unchanged.
            </p>
          </div>

          <div className="lg:col-span-8 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label
                  htmlFor="edit-new-password"
                  className="block text-[12px] font-medium text-[#10243A] mb-1.5"
                >
                  New Password <span className="font-normal text-[#687887]">(Optional)</span>
                </label>
                <div className="relative">
                  <input
                    id="edit-new-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full h-10 rounded-[4px] border border-[#C5CCC6] bg-white px-3.5 pr-10 text-[13.5px] text-[#10243A] focus:border-[#10243A] focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-[3px] text-[#5C6B77] hover:bg-[#F2F3EE] hover:text-[#10243A]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {newPassword.length > 0 && (
                  <div className="mt-2 flex items-center gap-2">
                    <div className="flex flex-1 gap-1">
                      {[1, 2, 3, 4].map((step) => (
                        <span
                          key={step}
                          className={`h-[3px] flex-1 ${
                            step <= pwStrength.score ? 'bg-[#10243A]' : 'bg-[#E2E5DF]'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#5C6B77]">
                      {pwStrength.label}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="edit-confirm-password"
                  className="block text-[12px] font-medium text-[#10243A] mb-1.5"
                >
                  Confirm Password
                </label>
                <input
                  id="edit-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full h-10 rounded-[4px] border border-[#C5CCC6] bg-white px-3.5 text-[13.5px] text-[#10243A] focus:border-[#10243A] focus:outline-none"
                />
                {confirmPassword.length > 0 && (
                  <p
                    className={`mt-1.5 text-[11.5px] font-medium ${
                      pwMatches ? 'text-[#168C83]' : 'text-[#A93636]'
                    }`}
                  >
                    {pwMatches ? 'Passwords match' : 'Passwords do not match'}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#ECEEE8] pt-3 text-[11.5px] text-[#687887]">
              <span>
                Passwords are stored encrypted and never displayed in plain text. Setting a new password signs out previous active sessions.
              </span>
              <span className="whitespace-nowrap">
                Last set: {formatDateTime(targetUser.passwordUpdatedAt)}
                {targetUser.passwordUpdatedBy ? ` · ${targetUser.passwordUpdatedBy}` : ''}
              </span>
            </div>
          </div>
        </section>

        {/* Bottom Action Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-4 bg-[#FAFBF9] px-6 py-4 sm:px-8">
          <p className="text-[12px] text-[#5C6B77]">
            {isDirty
              ? 'Unsaved changes ready to commit.'
              : 'No pending changes.'}
          </p>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => requestNavigate('/users')}
              disabled={saving}
              className="h-10 rounded-[4px] border border-[#C5CCC6] bg-white px-5 text-[12.5px] font-medium text-[#10243A] transition-colors hover:bg-[#F5F5F0] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !isDirty}
              className="inline-flex h-10 items-center gap-2 rounded-[4px] bg-[#10243A] px-6 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#1E3A56] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{saving ? 'Saving Changes...' : 'Save Changes'}</span>
            </button>
          </div>
        </footer>
      </form>
    </div>
  );
};
