import type { DepartmentId } from '../types';

export function normalizeDepartmentId(raw: unknown): DepartmentId | null {
  if (raw == null) return null;
  const s = String(raw).trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  if (!s || s === 'null' || s === 'none' || s === 'hospital_wide' || s === 'all') return null;

  if (s === 'general_medicine' || s === 'gm' || s === 'medicine' || s === 'internal_medicine') {
    return 'general_medicine';
  }
  if (s === 'emergency' || s === 'er' || s === 'ed' || s === 'emergency_department') {
    return 'emergency';
  }
  if (s === 'icu' || s === 'intensive_care' || s === 'critical_care') {
    return 'icu';
  }
  if (s === 'surgery_ot' || s === 'surgery' || s === 'ot' || s === 'surgery_and_ot' || s === 'operation_theatre') {
    return 'surgery_ot';
  }
  if (s === 'pediatrics' || s === 'peds' || s === 'ped' || s === 'paediatrics') {
    return 'pediatrics';
  }
  if (
    s === 'obstetrics_gynecology' ||
    s === 'obstetrics_and_gynecology' ||
    s === 'obg' ||
    s === 'ob_gyn' ||
    s === 'obgyn' ||
    s === 'maternity'
  ) {
    return 'obstetrics_gynecology';
  }

  return null;
}
