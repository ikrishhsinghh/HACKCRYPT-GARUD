export type UserRole =
  | 'main_admin'
  | 'resource_manager'
  | 'department_manager'
  | 'medical_staff';

export type AccountStatus =
  | 'active'
  | 'pending_approval'
  | 'suspended'
  | 'deactivated'
  | 'rejected';

export type DepartmentId =
  | 'general_medicine'
  | 'emergency'
  | 'icu'
  | 'surgery_ot'
  | 'pediatrics'
  | 'obstetrics_gynecology';

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  departmentId: DepartmentId | null;
  designation: string;
  accountStatus: AccountStatus;
  createdBy?: string;
  approvedBy?: string | null;
  createdAt?: string;
  updatedAt?: string;
  passwordUpdatedAt?: string | null;
  passwordUpdatedBy?: string | null;
  passwordManagedBy?: string;
  isDemoData?: boolean;
}

export interface HealthStatus {
  status: string;
  service: string;
  hospital: string;
  firebaseProjectId: string;
  firebaseAdminConfigured: boolean;
  firebaseInitNote: string | null;
  demoSandboxActive: boolean;
  dataMode: 'live_firestore' | 'local_demo_sandbox' | 'unconfigured';
  geminiConfigured: boolean;
}

export interface DepartmentSnapshot {
  departmentId: DepartmentId;
  name: string;
  code: string;
  floor: string;
  headName: string;
  totalBeds: number;
  usableBeds: number;
  occupiedBeds: number;
  availableBeds: number;
  maintenanceBeds: number;
  reservedBeds: number;
  occupancyPct: number;
  targetOccupancyPct: number;
  minStaffPerShift: number;
  totalAdmissions: number;
  activeAdmissions: number;
  discharges: number;
  totalStaff: number;
  staffOnDuty: number;
  staffAvailable: number;
  equipmentTotal: number;
  equipmentAvailable: number;
  equipmentInUse: number;
  equipmentUnavailable: number;
  inventoryAlertsCount: number;
  openAlertsCount: number;
}

export interface DashboardPayload {
  isDemoData: boolean;
  dataMode: string;
  scopeDepartmentId: string;
  kpis: {
    totalAdmissions: number;
    activeAdmissions: number;
    discharges: number;
    totalBeds: number;
    occupiedBeds: number;
    availableBeds: number;
    maintenanceBeds: number;
    occupancyPct: number;
    staffTotal: number;
    staffAvailable: number;
    staffOnDuty: number;
    criticalInventory: number;
    lowInventory: number;
    equipmentTotal: number;
    equipmentAvailable: number;
    equipmentUnavailable: number;
    predictedAdmissions24h: number;
    openAlerts: number;
    criticalAlerts: number;
    pendingResourceManagerApprovals: number;
    pendingOptimizationPlans: number;
  };
  departments: DepartmentSnapshot[];
  admissionsTrend: { date: string; admissions: number; discharges: number }[];
  recentAlerts: AlertRecord[];
}

export interface AdmissionRecord {
  id: string;
  caseCode: string;
  patientDisplayRef: string;
  departmentId: DepartmentId;
  bedId: string | null;
  bedNumber: string | null;
  assignedStaffName: string;
  admittedAt: string;
  expectedDischargeAt: string;
  dischargedAt: string | null;
  acuity: 'low' | 'moderate' | 'high' | 'critical';
  status: 'admitted' | 'discharged' | 'transferred';
  source: 'emergency' | 'elective' | 'transfer' | 'walk_in';
  notes: string;
  isDemoData?: boolean;
}

export interface BedRecord {
  id: string;
  bedNumber: string;
  departmentId: DepartmentId;
  ward: string;
  bedType: string;
  status: 'available' | 'occupied' | 'maintenance' | 'reserved';
  currentAdmissionId: string | null;
  updatedAt: string;
}

export interface StaffRecord {
  id: string;
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  designation: string;
  departmentId: DepartmentId;
  employmentStatus: 'full_time' | 'part_time' | 'contract';
  availability: 'available' | 'on_duty' | 'off_duty' | 'on_leave';
  workloadScore: number;
  accountStatus: string;
  qualifications: string[];
}

export interface ShiftRecord {
  id: string;
  staffId: string;
  staffUid: string;
  staffName: string;
  departmentId: DepartmentId;
  date: string;
  shiftType: 'morning' | 'evening' | 'night';
  startTime: string;
  endTime: string;
  status: 'scheduled' | 'active' | 'completed' | 'conflict' | 'cancelled';
  notes: string;
}

export interface InventoryRecord {
  id: string;
  sku: string;
  name: string;
  category: string;
  departmentId: string;
  unit: string;
  currentStock: number;
  minThreshold: number;
  safetyStock: number;
  avgDailyConsumption: number;
  leadTimeDays: number;
  supplierName: string;
  supplierContact: string;
  lastRestockedAt: string;
  status: 'healthy' | 'low' | 'critical';
}

export interface EquipmentRecord {
  id: string;
  assetTag: string;
  name: string;
  category: string;
  departmentId: DepartmentId;
  status: 'available' | 'in_use' | 'maintenance' | 'offline';
  utilizationPct: number;
  lastMaintenanceAt: string;
  nextMaintenanceDue: string;
  downtimeHours30d: number;
  maintenanceNotes: string;
}

export interface AlertRecord {
  id: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  category: string;
  departmentId: string;
  status: 'open' | 'acknowledged' | 'resolved';
  createdAt: string;
  acknowledgedBy: string | null;
}

export interface ResourcePlanRecord {
  id: string;
  departmentId: string;
  departmentName: string;
  category: string;
  severity: 'info' | 'warning' | 'critical';
  identifiedIssue: string;
  supportingEvidence: string;
  proposedAction: string;
  expectedBenefit: string;
  uncertainty: string;
  solverMethod: string;
  approvalStatus: 'pending_review' | 'approved' | 'rejected' | 'implemented';
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  departmentId: string | null;
  details: string;
  timestamp: string;
}

export const ROLE_DISPLAY_NAMES: Record<UserRole, string> = {
  main_admin: 'Main Admin',
  resource_manager: 'Resource Manager',
  department_manager: 'Department Manager',
  medical_staff: 'Medical Staff',
};

export const DEPARTMENT_NAMES: Record<string, string> = {
  general_medicine: 'General Medicine',
  emergency: 'Emergency',
  icu: 'ICU',
  surgery_ot: 'Surgery & OT',
  pediatrics: 'Pediatrics',
  obstetrics_gynecology: 'Obstetrics & Gynecology',
  hospital_wide: 'Hospital-Wide',
};

export const ALL_DEPARTMENTS: { id: DepartmentId; name: string; code: string }[] = [
  { id: 'general_medicine', name: 'General Medicine', code: 'GM' },
  { id: 'emergency', name: 'Emergency', code: 'ER' },
  { id: 'icu', name: 'ICU', code: 'ICU' },
  { id: 'surgery_ot', name: 'Surgery & OT', code: 'OT' },
  { id: 'pediatrics', name: 'Pediatrics', code: 'PED' },
  { id: 'obstetrics_gynecology', name: 'Obstetrics & Gynecology', code: 'OBG' },
];
