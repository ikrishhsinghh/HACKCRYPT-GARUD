import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, firebaseCreateAuthUserIsolated } from '../lib/firebase';
import { normalizeDepartmentId } from '../utils/department';
import type {
  AccountStatus,
  AuditLogRecord,
  DepartmentId,
  UserProfile,
  UserRole,
} from '../types';

function normalizeRole(raw: unknown): UserRole | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (s === 'main_admin' || s === 'admin' || s === 'super_admin') return 'main_admin';
  if (s === 'resource_manager') return 'resource_manager';
  if (s === 'department_manager') return 'department_manager';
  if (s === 'medical_staff' || s === 'staff') return 'medical_staff';
  return null;
}

function normalizeStatus(raw: unknown): AccountStatus {
  if (typeof raw !== 'string') return 'active';
  const s = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (s === 'pending' || s === 'pending_approval') return 'pending_approval';
  if (s === 'suspended' || s === 'inactive') return 'suspended';
  if (s === 'deactivated' || s === 'disabled') return 'deactivated';
  if (s === 'rejected') return 'rejected';
  return 'active';
}

function formatTimestamp(value: any): string {
  if (!value) return new Date().toISOString();
  if (typeof value === 'string') return value;
  if (typeof value.toDate === 'function') return value.toDate().toISOString();
  return new Date().toISOString();
}

export function mapFirestoreUserDoc(uid: string, data: Record<string, any>): UserProfile | null {
  const role = normalizeRole(data.role);
  if (!role) return null;
  const deptRaw = data.departmentId ?? data.department ?? null;
  const normalizedDept = normalizeDepartmentId(deptRaw);
  return {
    uid,
    name: String(data.name || data.displayName || data.email || 'Hospital User'),
    email: String(data.email || ''),
    role,
    departmentId: normalizedDept,
    designation: String(data.designation || data.title || role.replace(/_/g, ' ')),
    accountStatus: normalizeStatus(data.accountStatus ?? data.status),
    createdBy: data.createdBy ? String(data.createdBy) : undefined,
    approvedBy: data.approvedBy ? String(data.approvedBy) : null,
    createdAt: formatTimestamp(data.createdAt),
    updatedAt: formatTimestamp(data.updatedAt),
    isDemoData: false,
  };
}

export async function fetchMyFirestoreProfile(uid: string): Promise<UserProfile> {
  const snap = await getDoc(doc(db, 'users', uid));
  if (!snap.exists()) {
    throw new Error(
      'Account not registered. Please contact your Resource Manager to request access.'
    );
  }
  const profile = mapFirestoreUserDoc(snap.id, snap.data());
  if (!profile) {
    throw new Error(
      'Your account profile is missing a valid MedSync role. Please contact the hospital administrator.'
    );
  }
  if (profile.accountStatus === 'pending_approval') {
    throw new Error(
      'Your account is awaiting approval. Please contact the hospital administrator.'
    );
  }
  if (
    profile.accountStatus === 'suspended' ||
    profile.accountStatus === 'deactivated' ||
    profile.accountStatus === 'rejected'
  ) {
    throw new Error(
      'Your account is currently inactive. Please contact the hospital administrator.'
    );
  }
  return profile;
}

export async function fetchUsersFromFirestore(actor: UserProfile): Promise<UserProfile[]> {
  const snap = await getDocs(collection(db, 'users'));
  const all: UserProfile[] = [];
  snap.forEach((d) => {
    const mapped = mapFirestoreUserDoc(d.id, d.data());
    if (mapped) all.push(mapped);
  });
  const visible =
    actor.role === 'main_admin'
      ? all
      : all.filter((u) => u.role !== 'main_admin');
  visible.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  return visible;
}

export interface ProvisionUserInput {
  name: string;
  email: string;
  role: 'resource_manager' | 'department_manager' | 'medical_staff';
  departmentId: DepartmentId | null;
  designation: string;
  initialPassword: string;
}

export async function provisionUserDirectInFirebase(
  actor: UserProfile,
  input: ProvisionUserInput
): Promise<UserProfile> {
  if (actor.role === 'resource_manager' && input.role === 'resource_manager') {
    throw new Error('Resource Managers may only create Department Manager and Medical Staff accounts.');
  }
  if (actor.role !== 'main_admin' && actor.role !== 'resource_manager') {
    throw new Error('You do not have permission to create user accounts.');
  }

  const emailClean = input.email.trim().toLowerCase();
  const nameClean = input.name.trim();
  const designationClean = input.designation.trim();
  const needsDept = input.role === 'department_manager' || input.role === 'medical_staff';
  const assignedDept = needsDept ? input.departmentId : null;

  if (needsDept && !assignedDept) {
    throw new Error('Please assign a hospital department for this role.');
  }

  // 1. Create Firebase Auth account with password set by Admin / Resource Manager
  const newUid = await firebaseCreateAuthUserIsolated(emailClean, input.initialPassword, nameClean);

  // 2. Store user profile in Cloud Firestore (NO password stored anywhere!)
  const userDoc = {
    uid: newUid,
    name: nameClean,
    email: emailClean,
    role: input.role,
    departmentId: assignedDept,
    designation: designationClean,
    accountStatus: 'active',
    createdBy: actor.uid,
    approvedBy: actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    isDemoData: false,
  };
  await setDoc(doc(db, 'users', newUid), userDoc);

  // 3. Mirror department-scoped users into staff collection
  if (needsDept && assignedDept) {
    await setDoc(doc(db, 'staff', newUid), {
      id: newUid,
      uid: newUid,
      name: nameClean,
      email: emailClean,
      role: input.role,
      designation: designationClean,
      departmentId: assignedDept,
      employmentStatus: 'full_time',
      availability: 'available',
      workloadScore: 45,
      accountStatus: 'active',
      qualifications: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      isDemoData: false,
    }).catch(() => {});
  }

  // 4. Write audit log entry
  await addDoc(collection(db, 'auditLogs'), {
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'user_created',
    targetType: 'user',
    targetId: newUid,
    departmentId: assignedDept,
    details: `Created ${input.role} account for ${emailClean}.`,
    timestamp: serverTimestamp(),
  }).catch(() => {});

  return {
    uid: newUid,
    name: nameClean,
    email: emailClean,
    role: input.role,
    departmentId: assignedDept,
    designation: designationClean,
    accountStatus: 'active',
    createdBy: actor.uid,
    approvedBy: actor.uid,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    isDemoData: false,
  };
}

export async function updateUserInFirestore(
  actor: UserProfile,
  uid: string,
  patch: {
    name?: string;
    role?: UserRole;
    departmentId?: DepartmentId | null;
    accountStatus?: AccountStatus;
    designation?: string;
    approvedBy?: string | null;
  }
): Promise<void> {
  if (actor.role !== 'main_admin' && actor.role !== 'resource_manager') {
    throw new Error('Only Main Admin and Resource Manager may edit user account details.');
  }
  if (actor.role === 'resource_manager') {
    const targetSnap = await getDoc(doc(db, 'users', uid));
    if (!targetSnap.exists()) {
      throw new Error('User account not found.');
    }
    const targetRole = normalizeRole(targetSnap.data()?.role);
    if (targetRole === 'main_admin') {
      throw new Error('Resource Managers cannot modify Main Admin accounts.');
    }
    if (patch.role === 'main_admin') {
      throw new Error('Resource Managers cannot assign the Main Admin role.');
    }
  }
  await updateDoc(doc(db, 'users', uid), {
    ...patch,
    updatedAt: serverTimestamp(),
  });
  await addDoc(collection(db, 'auditLogs'), {
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'user_updated',
    targetType: 'user',
    targetId: uid,
    departmentId: patch.departmentId ?? null,
    details: `Updated user account fields: ${Object.keys(patch).join(', ')}`,
    timestamp: serverTimestamp(),
  }).catch(() => {});
}

export async function fetchPendingApprovalsFromFirestore(): Promise<UserProfile[]> {
  const snap = await getDocs(collection(db, 'users'));
  const pending: UserProfile[] = [];
  snap.forEach((d) => {
    const mapped = mapFirestoreUserDoc(d.id, d.data());
    if (mapped && mapped.role === 'resource_manager' && mapped.accountStatus === 'pending_approval') {
      pending.push(mapped);
    }
  });
  return pending;
}

export async function fetchAuditLogsFromFirestore(): Promise<AuditLogRecord[]> {
  const snap = await getDocs(collection(db, 'auditLogs'));
  const logs: AuditLogRecord[] = [];
  snap.forEach((d) => {
    const data = d.data();
    logs.push({
      id: d.id,
      actorUid: String(data.actorUid || ''),
      actorEmail: String(data.actorEmail || ''),
      actorRole: String(data.actorRole || ''),
      action: String(data.action || ''),
      targetType: String(data.targetType || ''),
      targetId: String(data.targetId || ''),
      departmentId: data.departmentId ? String(data.departmentId) : null,
      details: String(data.details || ''),
      timestamp: formatTimestamp(data.timestamp),
    });
  });
  logs.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  return logs;
}
