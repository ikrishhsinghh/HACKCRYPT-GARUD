import { collection, doc, getDocs, query, serverTimestamp, setDoc, addDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { normalizeDepartmentId } from '../utils/department';
import type { ShiftRecord, UserProfile } from '../types';

export interface RegisteredPerson {
  uid: string;
  name: string;
  email: string;
  role: string;
  departmentId: string | null;
  designation: string;
  availability: string;
  accountStatus: string;
  isDoctor: boolean;
  permanentTiming: string;
  workingDays: string;
}

const DOCTOR_PATTERN =
  /\b(dr\.?|doctor|physician|surgeon|intensivist|pediatrician|obstetrician|gynecologist|anesthesiologist|hospitalist|cardiologist|neurologist|orthopedic|md|mbbs)\b/i;

export function isDoctorProfile(person: { name?: string; designation?: string; role?: string; isDoctor?: boolean }): boolean {
  if (person.isDoctor === true) return true;
  const hay = `${person.name || ''} ${person.designation || ''} ${person.role || ''}`;
  return DOCTOR_PATTERN.test(hay);
}

// Hospital department lead doctors + specialists across all 6 departments (permanent duty timings)
export const HOSPITAL_DOCTORS_DIRECTORY: RegisteredPerson[] = [
  // General Medicine (Lead + 2 specialists)
  { uid: 'doc-gm-lead', name: 'Dr. Robert Vance', email: 'robert.vance@blountmemorial.org', role: 'department_manager', departmentId: 'general_medicine', designation: 'Department Lead — Internal Medicine', availability: 'on_duty', accountStatus: 'active', isDoctor: true, permanentTiming: '09:00 AM – 05:00 PM', workingDays: 'Mon – Sat' },
  { uid: 'doc-gm-02', name: 'Dr. Kavya Menon', email: 'kavya.menon@blountmemorial.org', role: 'medical_staff', departmentId: 'general_medicine', designation: 'Senior Hospitalist', availability: 'available', accountStatus: 'active', isDoctor: true, permanentTiming: '08:00 AM – 04:00 PM', workingDays: 'Mon – Fri' },
  { uid: 'doc-gm-03', name: 'Dr. Nina Kowalski', email: 'nina.kowalski@blountmemorial.org', role: 'medical_staff', departmentId: 'general_medicine', designation: 'Consultant Physician', availability: 'on_duty', accountStatus: 'active', isDoctor: true, permanentTiming: '10:00 AM – 06:00 PM', workingDays: 'Tue – Sun' },

  // Emergency (Lead + 2 specialists)
  { uid: 'doc-er-lead', name: 'Dr. Elena Brooks', email: 'elena.brooks@blountmemorial.org', role: 'department_manager', departmentId: 'emergency', designation: 'Department Lead — Emergency Medicine', availability: 'on_duty', accountStatus: 'active', isDoctor: true, permanentTiming: '08:00 AM – 04:00 PM', workingDays: 'Mon – Sat' },
  { uid: 'doc-er-02', name: 'Dr. Marcus Reid', email: 'marcus.reid@blountmemorial.org', role: 'medical_staff', departmentId: 'emergency', designation: 'Senior Trauma Physician', availability: 'on_duty', accountStatus: 'active', isDoctor: true, permanentTiming: '02:00 PM – 10:00 PM', workingDays: 'Mon – Sat' },
  { uid: 'doc-er-03', name: 'Dr. Omar Farooq', email: 'omar.farooq@blountmemorial.org', role: 'medical_staff', departmentId: 'emergency', designation: 'Emergency Attending Physician', availability: 'available', accountStatus: 'active', isDoctor: true, permanentTiming: '10:00 AM – 06:00 PM', workingDays: 'Wed – Sun' },

  // ICU (Lead + 2 specialists)
  { uid: 'doc-icu-lead', name: 'Dr. Arjun Mehta', email: 'arjun.mehta@blountmemorial.org', role: 'department_manager', departmentId: 'icu', designation: 'Department Lead — Critical Care', availability: 'on_duty', accountStatus: 'active', isDoctor: true, permanentTiming: '08:30 AM – 04:30 PM', workingDays: 'Mon – Sat' },
  { uid: 'doc-icu-02', name: 'Dr. Peter Walsh', email: 'peter.walsh@blountmemorial.org', role: 'medical_staff', departmentId: 'icu', designation: 'Senior Intensivist', availability: 'on_duty', accountStatus: 'active', isDoctor: true, permanentTiming: '09:00 AM – 05:00 PM', workingDays: 'Mon – Fri' },
  { uid: 'doc-icu-03', name: 'Dr. David Park', email: 'david.park@blountmemorial.org', role: 'medical_staff', departmentId: 'icu', designation: 'Pulmonary Critical Care Specialist', availability: 'available', accountStatus: 'active', isDoctor: true, permanentTiming: '11:00 AM – 07:00 PM', workingDays: 'Tue – Sat' },

  // Surgery & OT (Lead + 2 specialists)
  { uid: 'doc-ot-lead', name: 'Dr. Hannah Lin', email: 'hannah.lin@blountmemorial.org', role: 'department_manager', departmentId: 'surgery_ot', designation: 'Department Lead — General Surgery', availability: 'on_duty', accountStatus: 'active', isDoctor: true, permanentTiming: '07:30 AM – 03:30 PM', workingDays: 'Mon – Fri' },
  { uid: 'doc-ot-02', name: 'Dr. Amir Hassan', email: 'amir.hassan@blountmemorial.org', role: 'medical_staff', departmentId: 'surgery_ot', designation: 'Chief Anesthesiologist', availability: 'on_duty', accountStatus: 'active', isDoctor: true, permanentTiming: '08:00 AM – 04:00 PM', workingDays: 'Mon – Sat' },
  { uid: 'doc-ot-03', name: 'Dr. Victoria Cruz', email: 'victoria.cruz@blountmemorial.org', role: 'medical_staff', departmentId: 'surgery_ot', designation: 'Orthopedic Surgeon', availability: 'available', accountStatus: 'active', isDoctor: true, permanentTiming: '09:00 AM – 05:00 PM', workingDays: 'Tue – Sat' },

  // Pediatrics (Lead + 2 specialists)
  { uid: 'doc-ped-lead', name: 'Dr. Claire Bennett', email: 'claire.bennett@blountmemorial.org', role: 'department_manager', departmentId: 'pediatrics', designation: 'Department Lead — Pediatrics', availability: 'on_duty', accountStatus: 'active', isDoctor: true, permanentTiming: '09:00 AM – 05:00 PM', workingDays: 'Mon – Sat' },
  { uid: 'doc-ped-02', name: 'Dr. Rohan Kulkarni', email: 'rohan.kulkarni@blountmemorial.org', role: 'medical_staff', departmentId: 'pediatrics', designation: 'Senior Pediatrician', availability: 'available', accountStatus: 'active', isDoctor: true, permanentTiming: '10:00 AM – 06:00 PM', workingDays: 'Mon – Fri' },
  { uid: 'doc-ped-03', name: 'Dr. Sophia Morales', email: 'sophia.morales@blountmemorial.org', role: 'medical_staff', departmentId: 'pediatrics', designation: 'Neonatology Specialist', availability: 'on_duty', accountStatus: 'active', isDoctor: true, permanentTiming: '08:00 AM – 04:00 PM', workingDays: 'Tue – Sun' },

  // Obstetrics & Gynecology (Lead + 2 specialists)
  { uid: 'doc-obg-lead', name: 'Dr. Priya Nair', email: 'priya.nair@blountmemorial.org', role: 'department_manager', departmentId: 'obstetrics_gynecology', designation: 'Department Lead — OB/GYN', availability: 'on_duty', accountStatus: 'active', isDoctor: true, permanentTiming: '09:00 AM – 05:00 PM', workingDays: 'Mon – Sat' },
  { uid: 'doc-obg-02', name: 'Dr. Natalie Green', email: 'natalie.green@blountmemorial.org', role: 'medical_staff', departmentId: 'obstetrics_gynecology', designation: 'Senior Obstetrician', availability: 'available', accountStatus: 'active', isDoctor: true, permanentTiming: '08:30 AM – 04:30 PM', workingDays: 'Mon – Fri' },
  { uid: 'doc-obg-03', name: 'Dr. Ananya Deshmukh', email: 'ananya.deshmukh@blountmemorial.org', role: 'medical_staff', departmentId: 'obstetrics_gynecology', designation: 'Consultant Gynecologist', availability: 'on_duty', accountStatus: 'active', isDoctor: true, permanentTiming: '10:00 AM – 06:00 PM', workingDays: 'Tue – Sat' },
];

/**
 * Loads registered hospital personnel (for rotating shifts: ONLY real registered users)
 * plus the complete department lead & specialist doctors directory (permanent timings).
 */
let _doctorsSyncPromise: Promise<void> | null = null;

/**
 * Automatically persists all 18 department lead & specialist doctors into Cloud Firestore
 * collection 'staff' (and mirrors to 'doctors' when permitted) for Main Admin / Resource Manager.
 * Runs once per session and only writes missing doctor IDs so existing edits are preserved.
 */
async function syncMissingDoctorsToFirestore(existingStaffIds: Set<string>): Promise<void> {
  const missing = HOSPITAL_DOCTORS_DIRECTORY.filter((d) => !existingStaffIds.has(d.uid));
  if (missing.length === 0) return;

  const staffBatch = writeBatch(db);
  for (const d of missing) {
    staffBatch.set(
      doc(db, 'staff', d.uid),
      {
        id: d.uid,
        uid: d.uid,
        name: d.name,
        email: d.email,
        role: d.role,
        departmentId: d.departmentId,
        designation: d.designation,
        availability: d.availability,
        accountStatus: 'active',
        isDoctor: true,
        permanentTiming: d.permanentTiming,
        workingDays: d.workingDays,
        employmentStatus: 'full_time',
        workloadScore: 55,
        qualifications: ['MD'],
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  }
  await staffBatch.commit().catch(() => {});

  // Mirror into 'doctors' collection as well (when rules allow it)
  const docBatch = writeBatch(db);
  for (const d of missing) {
    docBatch.set(
      doc(db, 'doctors', d.uid),
      {
        id: d.uid,
        uid: d.uid,
        name: d.name,
        email: d.email,
        departmentId: d.departmentId,
        designation: d.designation,
        availability: d.availability,
        isDoctor: true,
        isDepartmentLead: d.designation.toLowerCase().includes('department lead'),
        permanentTiming: d.permanentTiming,
        workingDays: d.workingDays,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  }
  await docBatch.commit().catch(() => {});
}

export async function loadRegisteredPersonnel(user: UserProfile): Promise<RegisteredPerson[]> {
  const isHospitalWide = user.role === 'main_admin' || user.role === 'resource_manager';
  const scopedDept = isHospitalWide ? null : normalizeDepartmentId(user.departmentId);

  const [userSnap, staffSnap] = await Promise.all([
    isHospitalWide
      ? getDocs(collection(db, 'users')).catch(() => ({ docs: [] as any[] }))
      : Promise.resolve({ docs: [] as any[] }),
    scopedDept
      ? getDocs(query(collection(db, 'staff'), where('departmentId', '==', scopedDept))).catch(() => ({ docs: [] as any[] }))
      : getDocs(collection(db, 'staff')).catch(() => ({ docs: [] as any[] })),
  ]);

  // Auto-persist missing doctors to Cloud Firestore on first authorized load
  if (isHospitalWide) {
    const existingStaffIds = new Set<string>(staffSnap.docs.map((s: any) => s.id));
    if (!_doctorsSyncPromise) {
      _doctorsSyncPromise = syncMissingDoctorsToFirestore(existingStaffIds).catch(() => {
        _doctorsSyncPromise = null;
      });
    }
    await _doctorsSyncPromise;
  }

  const byUid = new Map<string, RegisteredPerson>();

  // 1. Seed department lead & specialist doctors first (permanent duty timings)
  for (const docItem of HOSPITAL_DOCTORS_DIRECTORY) {
    byUid.set(docItem.uid, { ...docItem });
  }

  // 2. Overlay real registered users
  for (const d of userSnap.docs) {
    const data = d.data();
    const uid = d.id;
    const status = String(data.accountStatus ?? data.status ?? 'active').toLowerCase();
    if (status !== 'active') continue;
    const role = String(data.role || '');
    const name = String(data.name || data.displayName || data.email || 'Hospital Member');
    const designation = String(data.designation || data.title || role.replace(/_/g, ' '));
    const docFlag = isDoctorProfile({ name, designation, role, isDoctor: data.isDoctor });
    byUid.set(uid, {
      uid,
      name,
      email: String(data.email || ''),
      role,
      departmentId: data.departmentId || null,
      designation,
      availability: String(data.availability || 'available'),
      accountStatus: status,
      isDoctor: docFlag,
      permanentTiming: String(data.permanentTiming || '09:00 AM – 05:00 PM'),
      workingDays: String(data.workingDays || 'Mon – Sat'),
    });
  }

  // 3. Overlay saved staff records (including updated permanent timings & newly added doctors)
  for (const s of staffSnap.docs) {
    const data = s.data();
    const uid = String(data.uid || s.id);
    const existing = byUid.get(uid);
    const name = String(data.name || existing?.name || 'Staff Member');
    const designation = String(data.designation || existing?.designation || '');
    const docFlag = isDoctorProfile({
      name,
      designation,
      role: data.role || existing?.role,
      isDoctor: data.isDoctor ?? existing?.isDoctor,
    });
    byUid.set(uid, {
      uid,
      name,
      email: String(data.email || existing?.email || ''),
      role: String(data.role || existing?.role || 'medical_staff'),
      departmentId: data.departmentId || existing?.departmentId || null,
      designation,
      availability: String(data.availability || existing?.availability || 'available'),
      accountStatus: String(data.accountStatus || existing?.accountStatus || 'active'),
      isDoctor: docFlag,
      permanentTiming: String(data.permanentTiming || existing?.permanentTiming || '09:00 AM – 05:00 PM'),
      workingDays: String(data.workingDays || existing?.workingDays || 'Mon – Sat'),
    });
  }

  let list = Array.from(byUid.values());
  if (!isHospitalWide) {
    const normUserDept = normalizeDepartmentId(user.departmentId);
    list = list.filter((p) => normalizeDepartmentId(p.departmentId) === normUserDept);
  }
  list.sort((a, b) => {
    const aLead = a.designation.toLowerCase().includes('department lead') ? 0 : 1;
    const bLead = b.designation.toLowerCase().includes('department lead') ? 0 : 1;
    if (aLead !== bLead) return aLead - bLead;
    return a.name.localeCompare(b.name);
  });
  return list;
}

export async function addDoctorToDirectory(payload: {
  name: string;
  email: string;
  departmentId: string;
  designation: string;
  permanentTiming: string;
  workingDays: string;
}): Promise<void> {
  const cleanName = payload.name.trim().startsWith('Dr.') ? payload.name.trim() : `Dr. ${payload.name.trim()}`;
  const id = `doc-${payload.departmentId}-${Math.random().toString(36).slice(2, 7)}`;
  const record = {
    id,
    uid: id,
    name: cleanName,
    email: payload.email.trim().toLowerCase(),
    role: 'medical_staff',
    departmentId: payload.departmentId,
    designation: payload.designation.trim(),
    availability: 'available',
    accountStatus: 'active',
    isDoctor: true,
    isDepartmentLead: payload.designation.toLowerCase().includes('department lead'),
    permanentTiming: payload.permanentTiming.trim() || '09:00 AM – 05:00 PM',
    workingDays: payload.workingDays.trim() || 'Mon – Sat',
    employmentStatus: 'full_time',
    workloadScore: 55,
    qualifications: ['MD'],
    updatedAt: serverTimestamp(),
  };
  await setDoc(doc(db, 'staff', id), record);
  await setDoc(doc(db, 'doctors', id), record).catch(() => {});
}

export async function updateDoctorPermanentTiming(
  doctor: RegisteredPerson,
  permanentTiming: string,
  workingDays: string,
  availability: string
): Promise<void> {
  const record = {
    id: doctor.uid,
    uid: doctor.uid,
    name: doctor.name,
    email: doctor.email,
    role: doctor.role,
    departmentId: doctor.departmentId,
    designation: doctor.designation,
    permanentTiming: permanentTiming.trim(),
    workingDays: workingDays.trim(),
    availability,
    accountStatus: 'active',
    isDoctor: true,
    isDepartmentLead: doctor.designation.toLowerCase().includes('department lead'),
    updatedAt: serverTimestamp(),
  };
  await setDoc(doc(db, 'staff', doctor.uid), record, { merge: true });
  await setDoc(doc(db, 'doctors', doctor.uid), record, { merge: true }).catch(() => {});
  await setDoc(
    doc(db, 'users', doctor.uid),
    { permanentTiming: permanentTiming.trim(), workingDays: workingDays.trim(), updatedAt: serverTimestamp() },
    { merge: true }
  ).catch(() => {});
}

export async function createStaffShiftInFirestore(payload: {
  staffUid: string;
  staffName: string;
  departmentId: string;
  date: string;
  shiftType: ShiftRecord['shiftType'];
  startTime: string;
  endTime: string;
  notes: string;
  existingSameDay: boolean;
}): Promise<void> {
  const normalizedDept = normalizeDepartmentId(payload.departmentId) || 'general_medicine';
  await addDoc(collection(db, 'shifts'), {
    staffId: payload.staffUid,
    staffUid: payload.staffUid,
    staffName: payload.staffName,
    departmentId: normalizedDept,
    date: payload.date,
    shiftType: payload.shiftType,
    startTime: payload.startTime,
    endTime: payload.endTime,
    status: payload.existingSameDay ? 'conflict' : 'scheduled',
    notes: payload.existingSameDay ? 'Duplicate shift scheduled on same date.' : payload.notes,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function updateStaffShiftInFirestore(
  shiftId: string,
  payload: {
    departmentId: string;
    date: string;
    shiftType: ShiftRecord['shiftType'];
    startTime: string;
    endTime: string;
    status: ShiftRecord['status'];
    notes: string;
  }
): Promise<void> {
  const normalizedDept = normalizeDepartmentId(payload.departmentId) || 'general_medicine';
  await updateDoc(doc(db, 'shifts', shiftId), {
    departmentId: normalizedDept,
    date: payload.date,
    shiftType: payload.shiftType,
    startTime: payload.startTime,
    endTime: payload.endTime,
    status: payload.status,
    notes: payload.notes.trim(),
    updatedAt: serverTimestamp(),
  });
}
