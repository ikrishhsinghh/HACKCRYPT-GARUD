import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { normalizeDepartmentId } from '../utils/department';
import {
  ALL_DEPARTMENTS,
  type AdmissionRecord,
  type AlertRecord,
  type BedRecord,
  type DashboardPayload,
  type DepartmentId,
  type DepartmentSnapshot,
  type EquipmentRecord,
  type InventoryRecord,
  type ResourcePlanRecord,
  type ShiftRecord,
  type StaffRecord,
  type UserProfile,
} from '../types';

function toIso(val: any): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val.toDate === 'function') return val.toDate().toISOString();
  return new Date().toISOString();
}

const DEFAULT_DEPARTMENTS = [
  { departmentId: 'general_medicine', name: 'General Medicine', code: 'GM', floor: '2nd Floor, East Wing', headName: 'Dr. Robert Vance', totalBeds: 12, targetOccupancyPct: 82, minStaffPerShift: 10, baseDailyAdmissions: 11 },
  { departmentId: 'emergency', name: 'Emergency', code: 'ER', floor: 'Ground Floor, West Entrance', headName: 'Dr. Elena Brooks', totalBeds: 12, targetOccupancyPct: 80, minStaffPerShift: 12, baseDailyAdmissions: 24 },
  { departmentId: 'icu', name: 'ICU', code: 'ICU', floor: '3rd Floor, Critical Care Tower', headName: 'Dr. Arjun Mehta', totalBeds: 12, targetOccupancyPct: 78, minStaffPerShift: 9, baseDailyAdmissions: 5 },
  { departmentId: 'surgery_ot', name: 'Surgery & OT', code: 'OT', floor: '4th Floor, Surgical Suite', headName: 'Dr. Hannah Lin', totalBeds: 12, targetOccupancyPct: 76, minStaffPerShift: 10, baseDailyAdmissions: 9 },
  { departmentId: 'pediatrics', name: 'Pediatrics', code: 'PED', floor: '2nd Floor, North Wing', headName: 'Dr. Claire Bennett', totalBeds: 12, targetOccupancyPct: 75, minStaffPerShift: 8, baseDailyAdmissions: 7 },
  { departmentId: 'obstetrics_gynecology', name: 'Obstetrics & Gynecology', code: 'OBG', floor: '3rd Floor, Women\'s Pavilion', headName: 'Dr. Priya Nair', totalBeds: 12, targetOccupancyPct: 78, minStaffPerShift: 8, baseDailyAdmissions: 8 },
];

const BED_TYPE_MAP: Record<string, string> = {
  general_medicine: 'general',
  emergency: 'emergency',
  icu: 'icu',
  surgery_ot: 'ot_recovery',
  pediatrics: 'pediatric',
  obstetrics_gynecology: 'maternity',
};

function buildDefaultBeds(): BedRecord[] {
  const out: BedRecord[] = [];
  const now = new Date().toISOString();
  for (const d of DEFAULT_DEPARTMENTS) {
    for (let i = 1; i <= 12; i++) {
      out.push({
        id: `${d.departmentId}-bed-${String(i).padStart(3, '0')}`,
        bedNumber: `${d.code}-${String(i).padStart(3, '0')}`,
        departmentId: d.departmentId as DepartmentId,
        ward: `${d.code} Ward ${i <= 6 ? 'A' : 'B'}`,
        bedType: BED_TYPE_MAP[d.departmentId] || 'general',
        status: i === 12 ? 'maintenance' : i === 11 ? 'reserved' : 'available',
        currentAdmissionId: null,
        updatedAt: now,
      });
    }
  }
  return out;
}

const DEFAULT_INVENTORY: InventoryRecord[] = [
  { id: 'inv-001', sku: 'INV-1001', name: 'N95 Respirator Masks (Box/50)', category: 'PPE', departmentId: 'hospital_wide', unit: 'boxes', currentStock: 42, minThreshold: 60, safetyStock: 25, avgDailyConsumption: 14, leadTimeDays: 4, supplierName: 'MedLine Supply Co.', supplierContact: 'orders@medline.example', lastRestockedAt: new Date().toISOString(), status: 'critical' },
  { id: 'inv-002', sku: 'INV-1002', name: 'Sterile Surgical Gloves (Pair)', category: 'PPE', departmentId: 'surgery_ot', unit: 'pairs', currentStock: 640, minThreshold: 500, safetyStock: 200, avgDailyConsumption: 95, leadTimeDays: 3, supplierName: 'Cardinal Health', supplierContact: 'orders@cardinal.example', lastRestockedAt: new Date().toISOString(), status: 'healthy' },
  { id: 'inv-003', sku: 'INV-1003', name: 'IV Normal Saline 1000mL', category: 'Fluids', departmentId: 'general_medicine', unit: 'bags', currentStock: 190, minThreshold: 220, safetyStock: 80, avgDailyConsumption: 48, leadTimeDays: 2, supplierName: 'Baxter Healthcare', supplierContact: 'orders@baxter.example', lastRestockedAt: new Date().toISOString(), status: 'low' },
  { id: 'inv-004', sku: 'INV-1004', name: 'Ventilator Breathing Circuits', category: 'Critical Care', departmentId: 'icu', unit: 'units', currentStock: 18, minThreshold: 30, safetyStock: 12, avgDailyConsumption: 6.5, leadTimeDays: 5, supplierName: 'Draeger Medical', supplierContact: 'orders@draeger.example', lastRestockedAt: new Date().toISOString(), status: 'critical' },
  { id: 'inv-005', sku: 'INV-1005', name: 'Blood Collection Tubes (EDTA)', category: 'Diagnostics', departmentId: 'emergency', unit: 'packs', currentStock: 95, minThreshold: 80, safetyStock: 35, avgDailyConsumption: 22, leadTimeDays: 3, supplierName: 'BD Diagnostics', supplierContact: 'orders@bd.example', lastRestockedAt: new Date().toISOString(), status: 'healthy' },
  { id: 'inv-006', sku: 'INV-1006', name: 'Broad-Spectrum Antibiotic Vial', category: 'Pharmacy', departmentId: 'icu', unit: 'vials', currentStock: 54, minThreshold: 70, safetyStock: 28, avgDailyConsumption: 13, leadTimeDays: 3, supplierName: 'McKesson Pharma', supplierContact: 'orders@mckesson.example', lastRestockedAt: new Date().toISOString(), status: 'low' },
  { id: 'inv-007', sku: 'INV-1007', name: 'Pediatric Oxygen Cannula', category: 'Respiratory', departmentId: 'pediatrics', unit: 'units', currentStock: 110, minThreshold: 65, safetyStock: 25, avgDailyConsumption: 12, leadTimeDays: 4, supplierName: 'Teleflex Medical', supplierContact: 'orders@teleflex.example', lastRestockedAt: new Date().toISOString(), status: 'healthy' },
  { id: 'inv-008', sku: 'INV-1008', name: 'Sterile Delivery Kits', category: 'Obstetrics', departmentId: 'obstetrics_gynecology', unit: 'kits', currentStock: 26, minThreshold: 30, safetyStock: 12, avgDailyConsumption: 6, leadTimeDays: 4, supplierName: 'MedLine Supply Co.', supplierContact: 'orders@medline.example', lastRestockedAt: new Date().toISOString(), status: 'low' },
  { id: 'inv-009', sku: 'INV-1009', name: 'Suture Packs (Absorbable 3-0)', category: 'Surgical', departmentId: 'surgery_ot', unit: 'packs', currentStock: 85, minThreshold: 75, safetyStock: 30, avgDailyConsumption: 15, leadTimeDays: 3, supplierName: 'Ethicon Supply', supplierContact: 'orders@ethicon.example', lastRestockedAt: new Date().toISOString(), status: 'healthy' },
  { id: 'inv-010', sku: 'INV-1010', name: 'Trauma Compression Bandages', category: 'Emergency', departmentId: 'emergency', unit: 'units', currentStock: 38, minThreshold: 60, safetyStock: 25, avgDailyConsumption: 18, leadTimeDays: 2, supplierName: 'Stryker Emergency', supplierContact: 'orders@stryker.example', lastRestockedAt: new Date().toISOString(), status: 'critical' },
];

const DEFAULT_EQUIPMENT: EquipmentRecord[] = [
  { id: 'eq-001', assetTag: 'EQ-ICU-01', name: 'Mechanical Ventilator V800', category: 'Life Support', departmentId: 'icu', status: 'in_use', utilizationPct: 90, lastMaintenanceAt: new Date().toISOString(), nextMaintenanceDue: new Date().toISOString(), downtimeHours30d: 6, maintenanceNotes: 'Operational and inspected.' },
  { id: 'eq-002', assetTag: 'EQ-ICU-02', name: 'Mechanical Ventilator V800', category: 'Life Support', departmentId: 'icu', status: 'available', utilizationPct: 62, lastMaintenanceAt: new Date().toISOString(), nextMaintenanceDue: new Date().toISOString(), downtimeHours30d: 2, maintenanceNotes: 'Ready for standby.' },
  { id: 'eq-003', assetTag: 'EQ-ICU-03', name: 'Multiparameter Patient Monitor', category: 'Monitoring', departmentId: 'icu', status: 'maintenance', utilizationPct: 45, lastMaintenanceAt: new Date().toISOString(), nextMaintenanceDue: new Date().toISOString(), downtimeHours30d: 18, maintenanceNotes: 'Scheduled calibration active.' },
  { id: 'eq-004', assetTag: 'EQ-ER-01', name: 'Portable Ultrasound System', category: 'Imaging', departmentId: 'emergency', status: 'in_use', utilizationPct: 84, lastMaintenanceAt: new Date().toISOString(), nextMaintenanceDue: new Date().toISOString(), downtimeHours30d: 4, maintenanceNotes: 'Operational.' },
  { id: 'eq-005', assetTag: 'EQ-ER-02', name: 'Automated Defibrillator X4', category: 'Emergency', departmentId: 'emergency', status: 'available', utilizationPct: 48, lastMaintenanceAt: new Date().toISOString(), nextMaintenanceDue: new Date().toISOString(), downtimeHours30d: 0, maintenanceNotes: 'Battery checked.' },
  { id: 'eq-006', assetTag: 'EQ-ER-03', name: 'Rapid Fluid Infuser', category: 'Critical Care', departmentId: 'emergency', status: 'offline', utilizationPct: 18, lastMaintenanceAt: new Date().toISOString(), nextMaintenanceDue: new Date().toISOString(), downtimeHours30d: 36, maintenanceNotes: 'Awaiting power module.' },
  { id: 'eq-007', assetTag: 'EQ-GM-01', name: 'Smart IV Infusion Pump Bank', category: 'Infusion', departmentId: 'general_medicine', status: 'in_use', utilizationPct: 76, lastMaintenanceAt: new Date().toISOString(), nextMaintenanceDue: new Date().toISOString(), downtimeHours30d: 3, maintenanceNotes: 'Operational.' },
  { id: 'eq-008', assetTag: 'EQ-GM-02', name: 'Mobile ECG Cart', category: 'Diagnostics', departmentId: 'general_medicine', status: 'available', utilizationPct: 54, lastMaintenanceAt: new Date().toISOString(), nextMaintenanceDue: new Date().toISOString(), downtimeHours30d: 1, maintenanceNotes: 'Operational.' },
  { id: 'eq-009', assetTag: 'EQ-OT-01', name: 'Anesthesia Workstation A7', category: 'Surgical', departmentId: 'surgery_ot', status: 'in_use', utilizationPct: 82, lastMaintenanceAt: new Date().toISOString(), nextMaintenanceDue: new Date().toISOString(), downtimeHours30d: 5, maintenanceNotes: 'Operational.' },
  { id: 'eq-010', assetTag: 'EQ-PED-01', name: 'Infant Radiant Warmer', category: 'Pediatric Care', departmentId: 'pediatrics', status: 'available', utilizationPct: 68, lastMaintenanceAt: new Date().toISOString(), nextMaintenanceDue: new Date().toISOString(), downtimeHours30d: 2, maintenanceNotes: 'Operational.' },
  { id: 'eq-011', assetTag: 'EQ-OBG-01', name: 'Fetal Heart Rate Monitor', category: 'Maternity', departmentId: 'obstetrics_gynecology', status: 'in_use', utilizationPct: 79, lastMaintenanceAt: new Date().toISOString(), nextMaintenanceDue: new Date().toISOString(), downtimeHours30d: 2, maintenanceNotes: 'Operational.' },
];

export function buildDefaultHistoryRows(): { departmentId: string; date: string; admissionsCount: number; dischargesCount: number }[] {
  const rows: { departmentId: string; date: string; admissionsCount: number; dischargesCount: number }[] = [];
  const today = new Date();
  for (let offset = 14; offset >= 1; offset--) {
    const dt = new Date(today);
    dt.setDate(today.getDate() - offset);
    const dateStr = dt.toISOString().slice(0, 10);
    const dow = dt.getDay();
    for (const d of DEFAULT_DEPARTMENTS) {
      const wave = 1 + 0.14 * Math.sin((offset + dow) * 0.85);
      const adm = Math.max(1, Math.round(d.baseDailyAdmissions * wave * (d.departmentId === 'emergency' && (dow === 0 || dow === 6) ? 1.18 : 1)));
      const dis = Math.max(0, Math.round(adm * 0.92));
      rows.push({ departmentId: d.departmentId, date: dateStr, admissionsCount: adm, dischargesCount: dis });
    }
  }
  return rows;
}

function isHospitalWide(user: UserProfile) {
  return user.role === 'main_admin' || user.role === 'resource_manager';
}

async function safeGetDocs(collectionName: string, deptId?: string | null) {
  try {
    if (deptId) {
      return await getDocs(
        query(collection(db, collectionName), where('departmentId', '==', deptId))
      );
    }
    return await getDocs(collection(db, collectionName));
  } catch (err) {
    console.warn(`[MedSync] Read blocked on ${collectionName} (dept=${deptId || 'all'}):`, err);
    return { docs: [] as any[] };
  }
}

async function safeGetInventoryDocs(user: UserProfile) {
  try {
    if (isHospitalWide(user)) {
      return await getDocs(collection(db, 'inventory'));
    }
    if (user.departmentId) {
      return await getDocs(
        query(
          collection(db, 'inventory'),
          where('departmentId', 'in', [user.departmentId, 'hospital_wide'])
        )
      );
    }
    return { docs: [] as any[] };
  } catch (err) {
    console.warn('[MedSync] Inventory read blocked:', err);
    return { docs: [] as any[] };
  }
}

/**
 * Subscribe to real-time updates for a collection scoped properly to the user's department.
 * Fires `onChange` whenever any authorized profile adds/updates/discharges a record.
 */
export function subscribeToDepartmentCollection(
  collectionName: string,
  user: UserProfile,
  onChange: () => void
): () => void {
  const deptId = isHospitalWide(user) ? null : normalizeDepartmentId(user.departmentId);
  const q = deptId
    ? query(collection(db, collectionName), where('departmentId', '==', deptId))
    : collection(db, collectionName);
  return onSnapshot(
    q,
    () => onChange(),
    () => {
      // Quietly ignore permission-denied on unconfigured listeners
    }
  );
}

function calcInventoryStatus(stock: number, minThreshold: number): InventoryRecord['status'] {
  if (stock <= minThreshold * 0.7) return 'critical';
  if (stock <= minThreshold) return 'low';
  return 'healthy';
}

function mergeById<T extends { id: string }>(defaults: T[], stored: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of defaults) map.set(item.id, item);
  for (const item of stored) map.set(item.id, item);
  return Array.from(map.values());
}

export async function fsListBeds(user: UserProfile, deptFilter = '', statusFilter = ''): Promise<BedRecord[]> {
  const scopedDept = isHospitalWide(user)
    ? normalizeDepartmentId(deptFilter)
    : normalizeDepartmentId(user.departmentId);
  const [bedSnap, admSnap] = await Promise.all([
    safeGetDocs('beds', scopedDept),
    safeGetDocs('admissions', scopedDept),
  ]);
  const stored: BedRecord[] = bedSnap.docs.map((d: any) => {
    const data = d.data();
    return {
      id: d.id,
      bedNumber: data.bedNumber || d.id,
      departmentId: normalizeDepartmentId(data.departmentId) || data.departmentId,
      ward: data.ward || 'General',
      bedType: data.bedType || 'general',
      status: data.status || 'available',
      currentAdmissionId: data.currentAdmissionId || null,
      updatedAt: toIso(data.updatedAt),
    };
  });

  // Overlay live Firestore records & active admissions on top of hospital bed capacity
  let list = mergeById(buildDefaultBeds(), stored);

  const activeByBed = new Map<string, string>();
  for (const a of admSnap.docs) {
    const ad = a.data();
    if (ad.status === 'admitted' && ad.bedId) {
      activeByBed.set(ad.bedId, a.id);
    }
  }
  list = list.map((b) =>
    activeByBed.has(b.id)
      ? { ...b, status: 'occupied' as const, currentAdmissionId: activeByBed.get(b.id) || null }
      : b
  );

  if (scopedDept) list = list.filter((b) => b.departmentId === scopedDept);
  if (statusFilter) list = list.filter((b) => b.status === statusFilter);
  list.sort((a, b) => a.bedNumber.localeCompare(b.bedNumber));
  return list;
}

export async function fsCreateBed(payload: { bedNumber: string; departmentId: string; ward: string }): Promise<void> {
  const cleanNum = payload.bedNumber.trim().toUpperCase();
  const docId = `${payload.departmentId}-${cleanNum.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  await setDoc(
    doc(db, 'beds', docId),
    {
      id: docId,
      bedNumber: cleanNum,
      departmentId: payload.departmentId,
      ward: payload.ward.trim() || 'Main Ward',
      bedType: BED_TYPE_MAP[payload.departmentId] || 'general',
      status: 'available',
      currentAdmissionId: null,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function fsUpdateBedStatus(bed: BedRecord, status: BedRecord['status']): Promise<void> {
  await setDoc(
    doc(db, 'beds', bed.id),
    {
      id: bed.id,
      bedNumber: bed.bedNumber,
      departmentId: bed.departmentId,
      ward: bed.ward,
      bedType: bed.bedType,
      status,
      currentAdmissionId: status === 'occupied' ? bed.currentAdmissionId : null,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function fsListInventory(user: UserProfile): Promise<InventoryRecord[]> {
  const snap = await safeGetInventoryDocs(user);
  const stored = snap.docs.map((d: any) => ({ id: d.id, ...d.data() } as InventoryRecord));
  let list = mergeById(DEFAULT_INVENTORY, stored);
  if (!isHospitalWide(user)) {
    const dept = normalizeDepartmentId(user.departmentId);
    list = list.filter((i) => i.departmentId === dept || i.departmentId === 'hospital_wide');
  }
  return list;
}

export async function fsCreateInventoryItem(payload: {
  sku: string;
  name: string;
  category: string;
  departmentId: string;
  unit: string;
  currentStock: number;
  minThreshold: number;
  avgDailyConsumption: number;
  leadTimeDays: number;
  supplierName: string;
}): Promise<void> {
  await addDoc(collection(db, 'inventory'), {
    ...payload,
    safetyStock: Math.max(5, Math.round(payload.minThreshold * 0.3)),
    supplierContact: '',
    status: calcInventoryStatus(payload.currentStock, payload.minThreshold),
    lastRestockedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function fsUpdateInventoryStock(item: InventoryRecord, newStock: number): Promise<void> {
  await setDoc(
    doc(db, 'inventory', item.id),
    {
      ...item,
      currentStock: newStock,
      status: calcInventoryStatus(newStock, item.minThreshold),
      lastRestockedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function fsListEquipment(user: UserProfile): Promise<EquipmentRecord[]> {
  const scopedDept = isHospitalWide(user) ? null : normalizeDepartmentId(user.departmentId);
  const snap = await safeGetDocs('equipment', scopedDept);
  const stored = snap.docs.map((d: any) => ({ id: d.id, ...d.data() } as EquipmentRecord));
  let list = mergeById(DEFAULT_EQUIPMENT, stored);
  if (scopedDept) list = list.filter((e) => e.departmentId === scopedDept);
  return list;
}

export async function fsCreateEquipment(payload: {
  assetTag: string;
  name: string;
  category: string;
  departmentId: string;
  status: EquipmentRecord['status'];
  maintenanceNotes: string;
}): Promise<void> {
  await addDoc(collection(db, 'equipment'), {
    ...payload,
    utilizationPct: 50,
    downtimeHours30d: 0,
    lastMaintenanceAt: new Date().toISOString(),
    nextMaintenanceDue: new Date(Date.now() + 45 * 86400000).toISOString(),
    updatedAt: serverTimestamp(),
  });
}

export async function fsUpdateEquipment(eq: EquipmentRecord, status: EquipmentRecord['status']): Promise<void> {
  await setDoc(
    doc(db, 'equipment', eq.id),
    { ...eq, status, updatedAt: serverTimestamp() },
    { merge: true }
  );
}

export async function fsListDepartments(user: UserProfile): Promise<DepartmentSnapshot[]> {
  const [deptSnap, beds, admissions, staff, equipment, inventory, alerts] = await Promise.all([
    safeGetDocs('departments'),
    fsListBeds(user),
    fsListAdmissions(user),
    fsListStaff(user),
    fsListEquipment(user),
    fsListInventory(user),
    fsListAlerts(user),
  ]);

  const storedById = new Map<string, any>();
  for (const d of deptSnap.docs) storedById.set(d.id, d.data());
  let depts = DEFAULT_DEPARTMENTS.map((def) => ({ ...def, ...(storedById.get(def.departmentId) || {}) }));
  if (!isHospitalWide(user) && user.departmentId) {
    depts = depts.filter((d) => d.departmentId === user.departmentId);
  }

  return depts.map((d) => {
    const did = d.departmentId;
    const dBeds = beds.filter((b) => b.departmentId === did);
    const totalBeds = dBeds.length || Number(d.totalBeds || 12);
    const occupied = dBeds.filter((b) => b.status === 'occupied').length;
    const available = dBeds.filter((b) => b.status === 'available').length;
    const maintenance = dBeds.filter((b) => b.status === 'maintenance').length;
    const reserved = dBeds.filter((b) => b.status === 'reserved').length;
    const usable = Math.max(1, totalBeds - maintenance);
    const dAdm = admissions.filter((a) => a.departmentId === did);
    const dStaff = staff.filter((s) => s.departmentId === did);
    const dEq = equipment.filter((e) => e.departmentId === did);
    const dInv = inventory.filter((i) => i.departmentId === did || i.departmentId === 'hospital_wide');
    const dAlerts = alerts.filter((a) => a.departmentId === did && a.status === 'open');
    return {
      departmentId: did as DepartmentId,
      name: d.name,
      code: d.code,
      floor: d.floor,
      headName: d.headName,
      totalBeds,
      usableBeds: usable,
      occupiedBeds: occupied,
      availableBeds: available,
      maintenanceBeds: maintenance,
      reservedBeds: reserved,
      occupancyPct: Math.round((occupied / usable) * 1000) / 10,
      targetOccupancyPct: Number(d.targetOccupancyPct || 80),
      minStaffPerShift: Number(d.minStaffPerShift || 8),
      totalAdmissions: dAdm.length,
      activeAdmissions: dAdm.filter((a) => a.status === 'admitted').length,
      discharges: dAdm.filter((a) => a.status === 'discharged').length,
      totalStaff: dStaff.length,
      staffOnDuty: dStaff.filter((s) => s.availability === 'on_duty').length,
      staffAvailable: dStaff.filter((s) => s.availability === 'available').length,
      equipmentTotal: dEq.length,
      equipmentAvailable: dEq.filter((e) => e.status === 'available').length,
      equipmentInUse: dEq.filter((e) => e.status === 'in_use').length,
      equipmentUnavailable: dEq.filter((e) => e.status === 'maintenance' || e.status === 'offline').length,
      inventoryAlertsCount: dInv.filter((i) => i.status === 'critical' || i.status === 'low').length,
      openAlertsCount: dAlerts.length,
    };
  });
}

export async function fsBuildDashboardPayload(user: UserProfile): Promise<DashboardPayload> {
  const [departments, admissions, beds, staff, inventory, equipment, alerts, histSnap, plans] = await Promise.all([
    fsListDepartments(user),
    fsListAdmissions(user),
    fsListBeds(user),
    fsListStaff(user),
    fsListInventory(user),
    fsListEquipment(user),
    fsListAlerts(user),
    safeGetDocs('admissionsHistory'),
    fsListResourcePlans(user),
  ]);

  const totalBeds = beds.length;
  const occupiedBeds = beds.filter((b) => b.status === 'occupied').length;
  const availableBeds = beds.filter((b) => b.status === 'available').length;
  const maintenanceBeds = beds.filter((b) => b.status === 'maintenance').length;
  const usableBeds = Math.max(1, totalBeds - maintenanceBeds);
  const occupancyPct = totalBeds > 0 ? Math.round((occupiedBeds / usableBeds) * 1000) / 10 : 0;

  const scopeDept = isHospitalWide(user) ? null : user.departmentId;
  const rawHist =
    histSnap.docs.length > 0 ? histSnap.docs.map((d: any) => d.data()) : buildDefaultHistoryRows();

  const byDate: Record<string, { date: string; admissions: number; discharges: number }> = {};
  for (const row of rawHist) {
    if (scopeDept && row.departmentId !== scopeDept) continue;
    const dt = String(row.date || '');
    if (!dt) continue;
    if (!byDate[dt]) byDate[dt] = { date: dt, admissions: 0, discharges: 0 };
    byDate[dt].admissions += Number(row.admissionsCount || 0);
    byDate[dt].discharges += Number(row.dischargesCount || 0);
  }
  const admissionsTrend = Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date)).slice(-14);
  const recent7 = admissionsTrend.slice(-7);
  const predictedAdmissions24h =
    recent7.length > 0
      ? Math.round((recent7.reduce((s, r) => s + r.admissions, 0) / recent7.length) * 10) / 10
      : 0;

  const openAlerts = alerts.filter((a) => a.status === 'open');
  return {
    isDemoData: false,
    dataMode: 'live',
    scopeDepartmentId: scopeDept || 'hospital_wide',
    kpis: {
      totalAdmissions: admissions.length,
      activeAdmissions: admissions.filter((a) => a.status === 'admitted').length,
      discharges: admissions.filter((a) => a.status === 'discharged').length,
      totalBeds,
      occupiedBeds,
      availableBeds,
      maintenanceBeds,
      occupancyPct,
      staffTotal: staff.length,
      staffAvailable: staff.filter((s) => s.availability === 'available').length,
      staffOnDuty: staff.filter((s) => s.availability === 'on_duty').length,
      criticalInventory: inventory.filter((i) => i.status === 'critical').length,
      lowInventory: inventory.filter((i) => i.status === 'low').length,
      equipmentTotal: equipment.length,
      equipmentAvailable: equipment.filter((e) => e.status === 'available').length,
      equipmentUnavailable: equipment.filter((e) => e.status === 'maintenance' || e.status === 'offline').length,
      predictedAdmissions24h,
      openAlerts: openAlerts.length,
      criticalAlerts: openAlerts.filter((a) => a.severity === 'critical').length,
      pendingResourceManagerApprovals: 0,
      pendingOptimizationPlans: plans.filter((p) => p.approvalStatus === 'pending_review').length,
    },
    departments,
    admissionsTrend,
    recentAlerts: openAlerts.slice(0, 6),
  };
}

export async function fsListAdmissions(user: UserProfile, deptFilter = '', statusFilter = ''): Promise<AdmissionRecord[]> {
  const scopedDept = isHospitalWide(user)
    ? normalizeDepartmentId(deptFilter)
    : normalizeDepartmentId(user.departmentId);
  const [snap, bedSnap] = await Promise.all([
    safeGetDocs('admissions', scopedDept),
    safeGetDocs('beds', scopedDept),
  ]);
  const bedLookup = new Map<string, string>();
  for (const b of buildDefaultBeds()) bedLookup.set(b.id, b.bedNumber);
  for (const b of bedSnap.docs) {
    const bd = b.data();
    bedLookup.set(b.id, bd.bedNumber || b.id);
  }

  let list = snap.docs.map((d: any) => {
    const data = d.data();
    const resolvedBedId = data.bedId || null;
    const resolvedBedNumber = data.bedNumber || (resolvedBedId ? bedLookup.get(resolvedBedId) || resolvedBedId : null);
    return {
      id: d.id,
      caseCode: data.caseCode || d.id,
      patientDisplayRef: data.patientDisplayRef || `Case ${d.id.slice(0, 6)}`,
      departmentId: normalizeDepartmentId(data.departmentId) || data.departmentId,
      bedId: resolvedBedId,
      bedNumber: resolvedBedNumber,
      assignedStaffName: data.assignedStaffName || '',
      admittedAt: toIso(data.admittedAt),
      expectedDischargeAt: toIso(data.expectedDischargeAt),
      dischargedAt: data.dischargedAt ? toIso(data.dischargedAt) : null,
      acuity: data.acuity || 'moderate',
      status: data.status || 'admitted',
      source: data.source || 'walk_in',
      notes: data.notes || '',
    } as AdmissionRecord;
  });
  if (scopedDept) list = list.filter((a) => a.departmentId === scopedDept);
  if (statusFilter) list = list.filter((a) => a.status === statusFilter);
  list.sort((a, b) => b.admittedAt.localeCompare(a.admittedAt));
  return list;
}

export async function fsCreateAdmission(
  user: UserProfile,
  payload: {
    departmentId: string;
    bedId: string | null;
    acuity: AdmissionRecord['acuity'];
    source: AdmissionRecord['source'];
    notes: string;
  }
): Promise<void> {
  const effectiveDept = isHospitalWide(user)
    ? normalizeDepartmentId(payload.departmentId) || 'general_medicine'
    : normalizeDepartmentId(user.departmentId) || 'general_medicine';
  const allBeds = buildDefaultBeds();
  let chosenBed: BedRecord | undefined = allBeds.find((b) => b.id === payload.bedId);
  let bedNumber: string | null = chosenBed?.bedNumber || null;

  if (payload.bedId && !bedNumber) {
    const bedSnap = await getDoc(doc(db, 'beds', payload.bedId)).catch(() => null);
    if (bedSnap && bedSnap.exists()) {
      bedNumber = String(bedSnap.data().bedNumber || payload.bedId);
    }
  }

  const ref = await addDoc(collection(db, 'admissions'), {
    caseCode: `BMFH-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    patientDisplayRef: 'De-identified Case',
    departmentId: effectiveDept,
    bedId: payload.bedId,
    bedNumber,
    assignedStaffUid: user.uid,
    assignedStaffName: user.name,
    admittedAt: serverTimestamp(),
    expectedDischargeAt: new Date(Date.now() + 3 * 86400000).toISOString(),
    dischargedAt: null,
    acuity: payload.acuity,
    status: 'admitted',
    source: payload.source,
    notes: payload.notes,
  });

  if (payload.bedId) {
    await setDoc(
      doc(db, 'beds', payload.bedId),
      {
        id: payload.bedId,
        bedNumber: bedNumber || payload.bedId,
        departmentId: chosenBed?.departmentId || effectiveDept,
        ward: chosenBed?.ward || 'Main Ward',
        bedType: chosenBed?.bedType || BED_TYPE_MAP[effectiveDept] || 'general',
        status: 'occupied',
        currentAdmissionId: ref.id,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  }
}

export async function fsAssignBedToAdmission(
  admissionId: string,
  bed: BedRecord,
  previousBedId?: string | null
): Promise<void> {
  if (previousBedId && previousBedId !== bed.id) {
    await setDoc(
      doc(db, 'beds', previousBedId),
      { status: 'available', currentAdmissionId: null, updatedAt: serverTimestamp() },
      { merge: true }
    ).catch(() => { });
  }
  await updateDoc(doc(db, 'admissions', admissionId), {
    bedId: bed.id,
    bedNumber: bed.bedNumber,
    updatedAt: serverTimestamp(),
  });
  await fsUpdateBedStatus({ ...bed, currentAdmissionId: admissionId }, 'occupied');
}

export async function fsUpdateAdmission(id: string, patch: { status?: AdmissionRecord['status'] }, bedId?: string | null): Promise<void> {
  await updateDoc(doc(db, 'admissions', id), {
    ...patch,
    ...(patch.status === 'discharged' ? { dischargedAt: serverTimestamp(), bedId: null, bedNumber: null } : {}),
    updatedAt: serverTimestamp(),
  });
  if (patch.status === 'discharged' && bedId) {
    await setDoc(
      doc(db, 'beds', bedId),
      { status: 'available', currentAdmissionId: null, updatedAt: serverTimestamp() },
      { merge: true }
    ).catch(() => { });
  }
}

export async function fsListStaff(user: UserProfile, deptFilter = ''): Promise<StaffRecord[]> {
  const scopedDept = isHospitalWide(user)
    ? normalizeDepartmentId(deptFilter)
    : normalizeDepartmentId(user.departmentId);
  const snap = await safeGetDocs('staff', scopedDept);
  let list = snap.docs.map((d: any) => {
    const data = d.data();
    return {
      id: d.id,
      uid: data.uid || d.id,
      name: data.name || '',
      email: data.email || '',
      role: data.role || 'medical_staff',
      designation: data.designation || '',
      departmentId: normalizeDepartmentId(data.departmentId) || data.departmentId || 'general_medicine',
      employmentStatus: data.employmentStatus || 'full_time',
      availability: data.availability || 'available',
      workloadScore: Number(data.workloadScore || 45),
      accountStatus: data.accountStatus || 'active',
      qualifications: Array.isArray(data.qualifications) ? data.qualifications : [],
    } as StaffRecord;
  });
  if (scopedDept) list = list.filter((s) => s.departmentId === scopedDept);
  if (user.role === 'medical_staff') list = list.filter((s) => s.uid === user.uid);
  list.sort((a, b) => a.name.localeCompare(b.name));
  return list;
}

export async function fsUpdateStaff(id: string, patch: Partial<StaffRecord>): Promise<void> {
  await updateDoc(doc(db, 'staff', id), { ...patch, updatedAt: serverTimestamp() });
}

export async function fsListShifts(user: UserProfile, deptFilter = ''): Promise<ShiftRecord[]> {
  try {
    const col = collection(db, 'shifts');
    let q;
    if (user.role === 'medical_staff') {
      // Matches Firestore rule: allow read if resource.data.staffUid == request.auth.uid
      q = query(col, where('staffUid', '==', user.uid));
    } else if (isHospitalWide(user)) {
      const targetDept = normalizeDepartmentId(deptFilter);
      q = targetDept ? query(col, where('departmentId', '==', targetDept)) : col;
    } else {
      const scopedDept = normalizeDepartmentId(user.departmentId);
      q = scopedDept ? query(col, where('departmentId', '==', scopedDept)) : col;
    }

    const snap = await getDocs(q);
    let list = snap.docs.map((d: any) => {
      const data = d.data();
      return {
        id: d.id,
        staffId: data.staffId || data.staffUid || '',
        staffUid: data.staffUid || data.staffId || '',
        staffName: data.staffName || '',
        departmentId: normalizeDepartmentId(data.departmentId) || data.departmentId || 'general_medicine',
        date: data.date || '',
        shiftType: data.shiftType || 'morning',
        startTime: data.startTime || '07:00',
        endTime: data.endTime || '15:00',
        status: data.status || 'scheduled',
        notes: data.notes || '',
      } as ShiftRecord;
    });

    if (isHospitalWide(user)) {
      const targetDept = normalizeDepartmentId(deptFilter);
      if (targetDept) list = list.filter((s) => s.departmentId === targetDept);
    } else if (user.role === 'department_manager') {
      const scopedDept = normalizeDepartmentId(user.departmentId);
      if (scopedDept) list = list.filter((s) => s.departmentId === scopedDept);
    } else {
      list = list.filter((s) => s.staffUid === user.uid || s.staffId === user.uid);
    }

    list.sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.startTime || '').localeCompare(b.startTime || ''));
    return list;
  } catch (err) {
    console.warn('[MedSync] Shifts read blocked:', err);
    return [];
  }
}

export function subscribeToShifts(user: UserProfile, onChange: () => void): () => void {
  const col = collection(db, 'shifts');
  let q;
  if (user.role === 'medical_staff') {
    q = query(col, where('staffUid', '==', user.uid));
  } else if (isHospitalWide(user)) {
    q = col;
  } else {
    const scopedDept = normalizeDepartmentId(user.departmentId);
    q = scopedDept ? query(col, where('departmentId', '==', scopedDept)) : col;
  }
  return onSnapshot(
    q,
    () => onChange(),
    (err) => {
      console.warn('[MedSync] Shifts listener blocked:', err?.code, err?.message);
    }
  );
}

export async function fsListAlerts(user: UserProfile): Promise<AlertRecord[]> {
  const scopedDept = isHospitalWide(user) ? null : normalizeDepartmentId(user.departmentId);
  const snap = await safeGetDocs('alerts', scopedDept);
  let list = snap.docs.map((d: any) => {
    const data = d.data();
    return {
      id: d.id,
      title: data.title || '',
      message: data.message || '',
      severity: data.severity || 'info',
      category: data.category || 'operational',
      departmentId: normalizeDepartmentId(data.departmentId) || data.departmentId || 'hospital_wide',
      status: data.status || 'open',
      createdAt: toIso(data.createdAt),
      acknowledgedBy: data.acknowledgedBy || null,
    } as AlertRecord;
  });
  if (scopedDept) list = list.filter((a) => a.departmentId === scopedDept);
  list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return list;
}

export async function fsCreateAlert(
  user: UserProfile,
  payload: { title: string; message: string; severity: AlertRecord['severity']; departmentId: string }
): Promise<void> {
  await addDoc(collection(db, 'alerts'), {
    ...payload,
    category: 'resource_requirement',
    audience: 'all_authorized',
    status: 'open',
    createdBy: user.uid,
    createdAt: serverTimestamp(),
    acknowledgedBy: null,
  });
}

export async function fsUpdateAlertStatus(id: string, status: AlertRecord['status'], actorName: string): Promise<void> {
  await updateDoc(doc(db, 'alerts', id), {
    status,
    acknowledgedBy: actorName,
    updatedAt: serverTimestamp(),
  });
}

export async function fsListResourcePlans(user: UserProfile): Promise<ResourcePlanRecord[]> {
  const scopedDept = isHospitalWide(user) ? null : normalizeDepartmentId(user.departmentId);
  const snap = await safeGetDocs('resourcePlans', scopedDept);
  let list = snap.docs.map((d: any) => ({ id: d.id, ...d.data() } as ResourcePlanRecord));
  if (scopedDept) list = list.filter((p) => normalizeDepartmentId(p.departmentId) === scopedDept);
  return list;
}

export async function fsGetReportsSummary(user: UserProfile) {
  const [depts, admissions, beds, staff, shifts, inv, eq, plans] = await Promise.all([
    fsListDepartments(user),
    fsListAdmissions(user),
    fsListBeds(user),
    fsListStaff(user),
    fsListShifts(user),
    fsListInventory(user),
    fsListEquipment(user),
    fsListResourcePlans(user),
  ]);
  return {
    generatedAt: new Date().toISOString(),
    departmentPerformance: depts,
    summary: {
      totalAdmissions: admissions.length,
      activeAdmissions: admissions.filter((a) => a.status === 'admitted').length,
      discharges: admissions.filter((a) => a.status === 'discharged').length,
      totalBeds: beds.length,
      occupiedBeds: beds.filter((b) => b.status === 'occupied').length,
      availableBeds: beds.filter((b) => b.status === 'available').length,
      staffTotal: staff.length,
      staffOnDuty: staff.filter((s) => s.availability === 'on_duty').length,
      shiftConflicts: shifts.filter((s) => s.status === 'conflict').length,
      criticalInventory: inv.filter((i) => i.status === 'critical').length,
      equipmentUnavailable: eq.filter((e) => e.status === 'maintenance' || e.status === 'offline').length,
      optimizationPlansPending: plans.filter((p) => p.approvalStatus === 'pending_review').length,
    },
  };
}

export async function fsGetSettings(): Promise<any> {
  try {
    const snap = await getDoc(doc(db, 'systemSettings', 'hospital_config'));
    if (snap.exists()) return snap.data();
  } catch {
    // default config
  }
  return {
    hospitalName: 'Blount Memorial Foundation Hospital',
    bedWarningThresholdPct: 80,
    bedCriticalThresholdPct: 90,
    inventoryWarningMultiplier: 1.0,
    forecastDefaultHorizon: '7d',
  };
}

export async function fsUpdateSettings(patch: Record<string, any>): Promise<any> {
  await setDoc(doc(db, 'systemSettings', 'hospital_config'), { ...patch, updatedAt: serverTimestamp() }, { merge: true });
  return fsGetSettings();
}

export { ALL_DEPARTMENTS };
