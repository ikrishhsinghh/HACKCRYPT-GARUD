import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  buildDefaultHistoryRows,
  fsListAdmissions,
  fsListAlerts,
  fsListBeds,
  fsListDepartments,
  fsListEquipment,
  fsListInventory,
  fsListResourcePlans,
  fsListShifts,
  fsListStaff,
} from './firestoreOps';
import { loadRegisteredPersonnel } from './personnel';
import { api } from './api';
import type { ResourcePlanRecord, UserProfile } from '../types';

function addDaysIso(days: number): { date: string; dayLabel: string } {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return {
    date: d.toISOString().slice(0, 10),
    dayLabel: d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }),
  };
}

function safeCatchEmpty<T>(p: Promise<T[]>): Promise<T[]> {
  return p.catch(() => []);
}

export async function computeClientForecastBundle(
  user: UserProfile,
  deptFilter = '',
  horizon: '24h' | '3d' | '7d' = '7d'
) {
  const horizonDays = horizon === '24h' ? 1 : horizon === '3d' ? 3 : 7;
  const [deptsAll, , staff, inventory, equipment, admissions, histSnap] = await Promise.all([
    safeCatchEmpty(fsListDepartments(user)),
    safeCatchEmpty(fsListBeds(user, deptFilter)),
    safeCatchEmpty(fsListStaff(user, deptFilter)),
    safeCatchEmpty(fsListInventory(user)),
    safeCatchEmpty(fsListEquipment(user)),
    safeCatchEmpty(fsListAdmissions(user, deptFilter)),
    getDocs(collection(db, 'admissionsHistory')).catch(() => ({ docs: [] as any[] })),
  ]);

  const depts = deptsAll.filter((d) => !deptFilter || d.departmentId === deptFilter);
  const histRows =
    histSnap.docs.length > 0 ? histSnap.docs.map((d: any) => d.data()) : buildDefaultHistoryRows();

  const admissionsForecasts = depts.map((d) => {
    const did = d.departmentId;
    const deptHist = histRows
      .filter((r: any) => r.departmentId === did)
      .sort((a: any, b: any) => String(a.date || '').localeCompare(String(b.date || '')));

    const historical = deptHist.slice(-14).map((r: any) => {
      const dt = new Date(`${r.date}T00:00:00`);
      return {
        date: r.date,
        dayLabel: isNaN(dt.getTime())
          ? r.date
          : dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }),
        admissions: Number(r.admissionsCount || 0),
        discharges: Number(r.dischargesCount || 0),
      };
    });

    // Compute baseline from historical average if available, otherwise current active admissions
    const recentVals = historical.map((h) => h.admissions).filter((v) => v >= 0);
    const activeCount = admissions.filter((a) => a.departmentId === did && a.status === 'admitted').length;
    const baseDaily =
      recentVals.length > 0
        ? Math.max(0.5, recentVals.slice(-7).reduce((a, b) => a + b, 0) / Math.min(7, recentVals.length))
        : Math.max(0, Math.round((activeCount / 3) * 10) / 10);

    // Simple MAE check on last 3 historical days when available
    let mae: number | null = null;
    let rmse: number | null = null;
    let mape: number | null = null;
    let holdoutDays = 0;
    if (recentVals.length >= 7) {
      const trainAvg = recentVals.slice(0, -3).reduce((a, b) => a + b, 0) / (recentVals.length - 3);
      const test = recentVals.slice(-3);
      holdoutDays = test.length;
      mae = Math.round((test.reduce((s, v) => s + Math.abs(v - trainAvg), 0) / test.length) * 100) / 100;
      rmse = Math.round(Math.sqrt(test.reduce((s, v) => s + (v - trainAvg) ** 2, 0) / test.length) * 100) / 100;
      const nonZero = test.filter((v) => v > 0);
      if (nonZero.length > 0) {
        mape =
          Math.round((nonZero.reduce((s, v) => s + Math.abs((v - trainAvg) / v), 0) / nonZero.length) * 1000) / 10;
      }
    }

    const predictions = Array.from({ length: 7 }, (_, i) => {
      const { date, dayLabel } = addDaysIso(i + 1);
      const predAdm = Math.round(baseDaily * 10) / 10;
      const predDis = Math.round(baseDaily * 0.92 * 10) / 10;
      return {
        date,
        dayLabel,
        predictedAdmissions: predAdm,
        predictedDischarges: predDis,
      };
    });

    return {
      departmentId: did,
      departmentName: d.name,
      modelType: recentVals.length >= 7 ? '7-Day Moving Average (Statistical)' : 'Live Occupancy Baseline',
      isMlModel: false,
      metrics: { mae, rmse, mape, holdoutDays },
      historical,
      predictions,
      horizonPredictions: predictions.slice(0, horizonDays),
      summary: {
        next24hAdmissions: predictions[0].predictedAdmissions,
        next3dAdmissions: Math.round(predictions.slice(0, 3).reduce((s, p) => s + p.predictedAdmissions, 0) * 10) / 10,
        next7dAdmissions: Math.round(predictions.reduce((s, p) => s + p.predictedAdmissions, 0) * 10) / 10,
      },
      limitations:
        recentVals.length >= 7
          ? `Projection based on ${deptHist.length} days of hospital admissions trends using a 7-day rolling average.`
          : 'Projection reflects current hospital admission patterns.',
    };
  });

  const occupancyForecasts = depts.map((d) => {
    const fc = admissionsForecasts.find((f) => f.departmentId === d.departmentId)!;
    const usableBeds = Math.max(1, d.usableBeds || d.totalBeds || 1);
    let running = d.occupiedBeds;
    let peak = d.occupancyPct;
    for (const p of fc.horizonPredictions) {
      running = Math.max(0, Math.min(usableBeds, running + p.predictedAdmissions - p.predictedDischarges));
      peak = Math.max(peak, Math.round((running / usableBeds) * 1000) / 10);
    }
    return {
      departmentId: d.departmentId,
      departmentName: d.name,
      currentOccupancyPct: d.occupancyPct,
      peakProjectedOccupancyPct: peak,
      riskLevel: peak >= 90 ? 'critical' : peak >= 80 ? 'warning' : 'normal',
    };
  });

  const staffDemandForecasts = depts.map((d) => {
    const active = staff.filter(
      (s) => s.departmentId === d.departmentId && (s.availability === 'on_duty' || s.availability === 'available')
    ).length;
    const req = Number(d.minStaffPerShift || 8);
    const gap = Math.max(0, req - active);
    return {
      departmentId: d.departmentId,
      departmentName: d.name,
      currentActiveAndAvailable: active,
      estimatedRequired: req,
      projectedGap: gap,
      status: gap > 0 ? 'shortage' : 'adequate',
    };
  });

  const inventoryForecasts = inventory
    .map((item) => {
      const daily = Math.max(0.1, Number(item.avgDailyConsumption || 1));
      const daysLeft = Math.round((Number(item.currentStock || 0) / daily) * 10) / 10;
      const lead = Number(item.leadTimeDays || 3);
      const reorderPt = daily * lead + Number(item.safetyStock || 0);
      const suggested = Math.max(0, Math.ceil(daily * (lead + 7) + Number(item.safetyStock || 0) - Number(item.currentStock || 0)));
      return {
        itemId: item.id,
        name: item.name,
        unit: item.unit || 'units',
        currentStock: item.currentStock,
        leadTimeDays: lead,
        daysUntilDepletion: daysLeft,
        recommendedOrderQty: suggested,
        urgency: daysLeft <= lead ? 'critical' : item.currentStock <= reorderPt ? 'warning' : 'healthy',
      };
    })
    .sort((a, b) => a.daysUntilDepletion - b.daysUntilDepletion);

  const equipmentDemandForecasts = depts.map((d) => {
    const deptEq = equipment.filter((e) => e.departmentId === d.departmentId);
    const down = deptEq.filter((e) => e.status === 'maintenance' || e.status === 'offline').length;
    return {
      departmentId: d.departmentId,
      departmentName: d.name,
      totalEquipment: deptEq.length,
      maintenanceOrOffline: down,
      riskLevel: down > 0 ? 'warning' : 'normal',
    };
  });

  return {
    generatedAt: new Date().toISOString(),
    horizon,
    scopeDepartmentId: deptFilter || 'hospital_wide',
    isDemoData: false,
    admissionsForecasts,
    occupancyForecasts,
    staffDemandForecasts,
    inventoryForecasts,
    equipmentDemandForecasts,
    emergencyForecast: admissionsForecasts.find((f) => f.departmentId === 'emergency') || null,
  };
}

export async function runClientOptimization(user: UserProfile, horizon: '24h' | '3d' | '7d' = '7d') {
  const bundle = await computeClientForecastBundle(user, '', horizon);
  const recs: ResourcePlanRecord[] = [];
  const nowIso = new Date().toISOString();

  for (const o of bundle.occupancyForecasts) {
    if (o.peakProjectedOccupancyPct >= 85) {
      recs.push({
        id: `plan-${o.departmentId}-occ-${Date.now()}`,
        departmentId: o.departmentId,
        departmentName: o.departmentName,
        category: 'bed_capacity',
        severity: o.peakProjectedOccupancyPct >= 90 ? 'critical' : 'warning',
        identifiedIssue: `Projected occupancy reaches ${o.peakProjectedOccupancyPct}% in ${o.departmentName}.`,
        supportingEvidence: `Current occupancy is ${o.currentOccupancyPct}%.`,
        proposedAction: `Review discharge-ready cases in ${o.departmentName} and reserve buffer capacity.`,
        expectedBenefit: 'Helps keep department utilization under the 85% safety target.',
        uncertainty: 'Subject to live arrival volume and discharge timings.',
        solverMethod: 'rule_based',
        approvalStatus: 'pending_review',
        reviewedBy: null,
        reviewedAt: null,
        reviewNote: '',
        createdAt: nowIso,
      });
    }
  }

  for (const s of bundle.staffDemandForecasts) {
    if (s.projectedGap > 0) {
      recs.push({
        id: `plan-${s.departmentId}-staff-${Date.now()}`,
        departmentId: s.departmentId,
        departmentName: s.departmentName,
        category: 'staff_allocation',
        severity: s.projectedGap >= 4 ? 'critical' : 'warning',
        identifiedIssue: `${s.departmentName} has a staffing gap of ${s.projectedGap} relative to shift minimum (${s.estimatedRequired}).`,
        supportingEvidence: `Currently active/available staff assigned: ${s.currentActiveAndAvailable}.`,
        proposedAction: `Assign or onboard ${s.projectedGap} additional qualified staff member(s) for ${s.departmentName}.`,
        expectedBenefit: 'Ensures safe shift coverage and balanced workload.',
        uncertainty: 'Depends on active shift assignments and credential verification.',
        solverMethod: 'rule_based',
        approvalStatus: 'pending_review',
        reviewedBy: null,
        reviewedAt: null,
        reviewNote: '',
        createdAt: nowIso,
      });
    }
  }

  for (const inv of bundle.inventoryForecasts.filter((i) => i.urgency === 'critical' || i.urgency === 'warning')) {
    recs.push({
      id: `plan-inv-${inv.itemId}-${Date.now()}`,
      departmentId: 'hospital_wide',
      departmentName: 'Supply Chain',
      category: 'inventory_reorder',
      severity: inv.urgency === 'critical' ? 'critical' : 'warning',
      identifiedIssue: `${inv.name} projected to deplete in ${inv.daysUntilDepletion} day(s).`,
      supportingEvidence: `Current stock: ${inv.currentStock} ${inv.unit} · Lead time: ${inv.leadTimeDays} days.`,
      proposedAction: `Initiate replenishment order for ${inv.recommendedOrderQty} ${inv.unit}.`,
      expectedBenefit: 'Prevents supply stockouts during lead time.',
      uncertainty: 'Based on recorded average daily consumption.',
      solverMethod: 'rule_based',
      approvalStatus: 'pending_review',
      reviewedBy: null,
      reviewedAt: null,
      reviewNote: '',
      createdAt: nowIso,
    });
  }

  for (const r of recs) {
    await setDoc(doc(db, 'resourcePlans', r.id), { ...r, updatedAt: serverTimestamp() }).catch(() => {});
  }
  return recs;
}

export async function reviewClientPlan(
  planId: string,
  decision: 'approved' | 'rejected' | 'implemented',
  reviewerName: string
) {
  await updateDoc(doc(db, 'resourcePlans', planId), {
    approvalStatus: decision,
    reviewedBy: reviewerName,
    reviewedAt: new Date().toISOString(),
    updatedAt: serverTimestamp(),
  });
}

export async function simulateClientScenario(
  user: UserProfile,
  params: {
    departmentId: string | null;
    admissionSurgePct: number;
    extraBeds: number;
    extraStaff: number;
    dischargeBoostPct: number;
  }
) {
  const [deptsAll, staff] = await Promise.all([
    safeCatchEmpty(fsListDepartments(user)),
    safeCatchEmpty(fsListStaff(user)),
  ]);
  const depts = deptsAll.filter((d) => !params.departmentId || d.departmentId === params.departmentId);

  return {
    departments: depts.map((d) => {
      const usable = Math.max(1, d.usableBeds || d.totalBeds || 1);
      const baseAdm = Math.max(1, Math.round(usable * 0.22));
      const simAdm = baseAdm * (1 + params.admissionSurgePct / 100);
      const simDis = baseAdm * 0.92 * (1 + params.dischargeBoostPct / 100);
      const simUsable = Math.max(1, usable + params.extraBeds);
      const base72 = Math.max(0, Math.min(usable, d.occupiedBeds + (baseAdm - baseAdm * 0.92) * 3));
      const sim72 = Math.max(0, Math.min(simUsable, d.occupiedBeds + (simAdm - simDis) * 3));
      const basePct = Math.round((base72 / usable) * 1000) / 10;
      const simPct = Math.round((sim72 / simUsable) * 1000) / 10;
      const deptStaff =
        staff.filter(
          (s) => s.departmentId === d.departmentId && (s.availability === 'on_duty' || s.availability === 'available')
        ).length + params.extraStaff;
      const reqStaff = Math.round(Number(d.minStaffPerShift || 8) * (1 + Math.max(0, params.admissionSurgePct) / 140));
      return {
        departmentId: d.departmentId,
        departmentName: d.name,
        baselineOccupancyPct72h: basePct,
        simulatedOccupancyPct72h: simPct,
        deltaOccupancyPct: Math.round((simPct - basePct) * 10) / 10,
        staffGap: Math.max(0, reqStaff - deptStaff),
        riskStatus: simPct >= 90 ? 'critical' : simPct >= 80 ? 'warning' : 'normal',
      };
    }),
  };
}

export async function answerClientOperationalQuery(
  user: UserProfile,
  question: string,
  history: { role: 'user' | 'assistant'; text: string }[] = []
) {
  const [depts, beds, admissions, inv, eq, alerts, shifts, plans, personnel, forecastBundle] =
    await Promise.all([
      safeCatchEmpty(fsListDepartments(user)),
      safeCatchEmpty(fsListBeds(user)),
      safeCatchEmpty(fsListAdmissions(user)),
      safeCatchEmpty(fsListInventory(user)),
      safeCatchEmpty(fsListEquipment(user)),
      safeCatchEmpty(fsListAlerts(user)),
      safeCatchEmpty(fsListShifts(user)),
      safeCatchEmpty(fsListResourcePlans(user)),
      safeCatchEmpty(loadRegisteredPersonnel(user)),
      computeClientForecastBundle(user, user.role === 'main_admin' || user.role === 'resource_manager' ? '' : user.departmentId || '', '7d').catch(() => null),
    ]);

  const totalBeds = beds.length;
  const occupiedBeds = beds.filter((b) => b.status === 'occupied').length;
  const availableBeds = beds.filter((b) => b.status === 'available').length;
  const reservedBeds = beds.filter((b) => b.status === 'reserved').length;
  const maintenanceBeds = beds.filter((b) => b.status === 'maintenance').length;
  const usableBeds = Math.max(1, totalBeds - maintenanceBeds);
  const occupancyPct = totalBeds > 0 ? Math.round((occupiedBeds / usableBeds) * 1000) / 10 : 0;

  const activeAdmissionsList = admissions.filter((a) => a.status === 'admitted');
  const dischargedAdmissionsCount = admissions.filter((a) => a.status === 'discharged').length;
  const acuityCounts = {
    critical: activeAdmissionsList.filter((a) => a.acuity === 'critical').length,
    high: activeAdmissionsList.filter((a) => a.acuity === 'high').length,
    moderate: activeAdmissionsList.filter((a) => a.acuity === 'moderate').length,
    low: activeAdmissionsList.filter((a) => a.acuity === 'low').length,
  };

  const doctors = personnel.filter((p) => p.isDoctor);
  const nonDoctorStaff = personnel.filter((p) => !p.isDoctor);

  const openAlertsList = alerts.filter((a) => a.status === 'open');
  const criticalAlertsCount = openAlertsList.filter((a) => a.severity === 'critical').length;

  const eqAvailable = eq.filter((e) => e.status === 'available').length;
  const eqInUse = eq.filter((e) => e.status === 'in_use').length;
  const eqUnavailable = eq.filter((e) => e.status === 'maintenance' || e.status === 'offline').length;

  const statusRank: Record<string, number> = { critical: 0, low: 1, healthy: 2 };
  const sortedInv = [...inv].sort((a, b) => {
    const r = (statusRank[a.status] ?? 9) - (statusRank[b.status] ?? 9);
    if (r !== 0) return r;
    const da = a.currentStock / Math.max(0.1, a.avgDailyConsumption || 1);
    const dbv = b.currentStock / Math.max(0.1, b.avgDailyConsumption || 1);
    return da - dbv;
  });

  const fcAdmissions = forecastBundle?.admissionsForecasts || [];
  const forecastSummary = forecastBundle
    ? {
        next24hTotalAdmissions: Math.round(fcAdmissions.reduce((s, f) => s + (f.summary?.next24hAdmissions || 0), 0) * 10) / 10,
        next3dTotalAdmissions: Math.round(fcAdmissions.reduce((s, f) => s + (f.summary?.next3dAdmissions || 0), 0) * 10) / 10,
        next7dTotalAdmissions: Math.round(fcAdmissions.reduce((s, f) => s + (f.summary?.next7dAdmissions || 0), 0) * 10) / 10,
        departmentProjections: forecastBundle.occupancyForecasts.map((o) => {
          const af = fcAdmissions.find((f) => f.departmentId === o.departmentId);
          return {
            departmentName: o.departmentName,
            currentOccupancyPct: o.currentOccupancyPct,
            peakProjectedOccupancyPct: o.peakProjectedOccupancyPct,
            riskLevel: o.riskLevel,
            predictedNext24hAdmissions: af?.summary?.next24hAdmissions ?? 0,
            predictedNext3dAdmissions: af?.summary?.next3dAdmissions ?? 0,
            predictedNext7dAdmissions: af?.summary?.next7dAdmissions ?? 0,
          };
        }),
      }
    : null;

  const invForecastMap = new Map<string, any>();
  for (const fi of forecastBundle?.inventoryForecasts || []) {
    invForecastMap.set(fi.itemId, fi);
  }

  // Strictly de-identified, pre-aggregated operational snapshot matching live Dashboard & Beds 1:1
  const deidentifiedContext = {
    hospital: 'Blount Memorial Foundation Hospital',
    snapshotGeneratedAt: new Date().toISOString(),
    authorizedScope: user.departmentId || 'all_departments',
    requesterRole: user.role,
    hospitalSummary: {
      departmentsInScope: depts.length,
      totalBeds,
      usableBeds,
      occupiedBeds,
      availableBeds,
      reservedBeds,
      maintenanceBeds,
      occupancyPct,
      occupancyFormulaNote: 'occupancyPct = occupiedBeds / (totalBeds - maintenanceBeds) * 100',
      totalAdmissionsRecorded: admissions.length,
      activeAdmissions: activeAdmissionsList.length,
      dischargedAdmissions: dischargedAdmissionsCount,
      activeAdmissionsByAcuity: acuityCounts,
      doctorsTotal: doctors.length,
      doctorsOnDuty: doctors.filter((p) => p.availability === 'on_duty').length,
      doctorsAvailable: doctors.filter((p) => p.availability === 'available').length,
      nonDoctorStaffTotal: nonDoctorStaff.length,
      nonDoctorStaffOnDuty: nonDoctorStaff.filter((p) => p.availability === 'on_duty').length,
      nonDoctorStaffAvailable: nonDoctorStaff.filter((p) => p.availability === 'available').length,
      scheduledShiftsCount: shifts.length,
      inventoryItemsTotal: inv.length,
      criticalInventoryCount: inv.filter((i) => i.status === 'critical').length,
      lowInventoryCount: inv.filter((i) => i.status === 'low').length,
      healthyInventoryCount: inv.filter((i) => i.status === 'healthy').length,
      equipmentTotal: eq.length,
      equipmentAvailable: eqAvailable,
      equipmentInUse: eqInUse,
      equipmentUnavailable: eqUnavailable,
      openAlertsCount: openAlertsList.length,
      criticalAlertsCount,
      pendingOptimizationPlansCount: plans.filter((p) => p.approvalStatus === 'pending_review').length,
    },
    departments: depts.map((d) => {
      const dDocs = doctors.filter((p) => p.departmentId === d.departmentId);
      const dNonDocs = nonDoctorStaff.filter((p) => p.departmentId === d.departmentId);
      const dShifts = shifts.filter((s) => s.departmentId === d.departmentId);
      return {
        departmentId: d.departmentId,
        name: d.name,
        code: d.code,
        totalBeds: d.totalBeds,
        usableBeds: d.usableBeds,
        occupiedBeds: d.occupiedBeds,
        availableBeds: d.availableBeds,
        reservedBeds: d.reservedBeds,
        maintenanceBeds: d.maintenanceBeds,
        occupancyPct: d.occupancyPct,
        activeAdmissions: d.activeAdmissions,
        discharges: d.discharges,
        doctorsCount: dDocs.length,
        doctorsOnDuty: dDocs.filter((p) => p.availability === 'on_duty').length,
        nonDoctorStaffCount: dNonDocs.length,
        scheduledShiftsCount: dShifts.length,
        equipmentTotal: d.equipmentTotal,
        equipmentAvailable: d.equipmentAvailable,
        equipmentInUse: d.equipmentInUse,
        equipmentUnavailable: d.equipmentUnavailable,
        openAlertsCount: d.openAlertsCount,
      };
    }),
    activeAdmissionsSnapshot: activeAdmissionsList.slice(0, 20).map((a) => ({
      caseCode: a.caseCode,
      departmentId: a.departmentId,
      bedNumber: a.bedNumber || 'Unassigned',
      acuity: a.acuity,
      source: a.source,
    })),
    inventoryItems: sortedInv.slice(0, 20).map((i) => {
      const fi = invForecastMap.get(i.id);
      return {
        name: i.name,
        departmentId: i.departmentId,
        status: i.status,
        currentStock: i.currentStock,
        minThreshold: i.minThreshold,
        unit: i.unit,
        avgDailyConsumption: i.avgDailyConsumption,
        leadTimeDays: i.leadTimeDays,
        daysUntilDepletion: fi?.daysUntilDepletion ?? Math.round((i.currentStock / Math.max(0.1, i.avgDailyConsumption || 1)) * 10) / 10,
        recommendedOrderQty: fi?.recommendedOrderQty ?? 0,
      };
    }),
    equipmentStatus: eq.slice(0, 25).map((e) => ({
      assetTag: e.assetTag,
      name: e.name,
      departmentId: e.departmentId,
      status: e.status,
      utilizationPct: e.utilizationPct,
      downtimeHours30d: e.downtimeHours30d,
    })),
    openAlerts: openAlertsList.slice(0, 15).map((a) => ({
      title: a.title,
      severity: a.severity,
      category: a.category,
      departmentId: a.departmentId,
      message: a.message,
    })),
    pendingResourcePlans: plans
      .filter((p) => p.approvalStatus === 'pending_review')
      .slice(0, 10)
      .map((p) => ({
        departmentName: p.departmentName,
        category: p.category,
        severity: p.severity,
        identifiedIssue: p.identifiedIssue,
        proposedAction: p.proposedAction,
      })),
    forecastHighlights: forecastSummary,
  };

  // Call live backend Gemini API (gemini-3.5-flash-lite) with verified Firebase ID token
  const safeHistory = history
    .filter((h) => h && h.text && h.text.trim())
    .slice(-8)
    .map((h) => ({
      role: h.role === 'assistant' ? 'assistant' : 'user',
      text: h.text.trim().slice(0, 1400),
    }));
  const safeQuestion = question.trim().slice(0, 2500);

  try {
    const res = await api.post<{ answer: string; modelUsed: string; liveGemini: boolean }>(
      '/ai/grounded-query',
      {
        question: safeQuestion,
        context: deidentifiedContext,
        history: safeHistory,
      }
    );
    if (res?.answer) {
      return res;
    }
  } catch (err) {
    console.warn('[GARUD AI] Backend Gemini unavailable, using grounded local summary:', err);
  }

  const topDept = [...depts].sort((a, b) => b.occupancyPct - a.occupancyPct)[0];
  const lowInv = sortedInv.filter((i) => i.status === 'critical' || i.status === 'low');
  const eqDown = eq.filter((e) => e.status === 'maintenance' || e.status === 'offline');

  const lines = [
    `Operational Snapshot for: ${question}`,
    '',
    `Bed Capacity: ${occupiedBeds} occupied, ${availableBeds} available, ${reservedBeds} reserved, ${maintenanceBeds} maintenance out of ${totalBeds} total (${usableBeds} usable, ${occupancyPct}% occupancy).`,
    `Admissions: ${activeAdmissionsList.length} active (${acuityCounts.critical} critical, ${acuityCounts.high} high, ${acuityCounts.moderate} moderate, ${acuityCounts.low} low) and ${dischargedAdmissionsCount} discharged.`,
    `Workforce: ${doctors.length} doctors (${doctors.filter((p) => p.availability === 'on_duty').length} on duty) and ${nonDoctorStaff.length} registered staff (${shifts.length} shifts scheduled).`,
    topDept
      ? `Highest Occupancy Unit: ${topDept.name} (${topDept.occupancyPct}% with ${topDept.occupiedBeds} of ${topDept.usableBeds} usable beds occupied).`
      : 'Department Capacity: No departments in scope.',
    lowInv.length > 0
      ? `Inventory Watch (${lowInv.length}): ${lowInv.slice(0, 5).map((i) => `${i.name} (${i.currentStock}/${i.minThreshold} ${i.unit}, ${i.status})`).join('; ')}.`
      : 'Inventory Watch: No low or critical supply shortages currently flagged.',
    eqDown.length > 0
      ? `Equipment Unavailable (${eqDown.length}): ${eqDown.slice(0, 5).map((e) => `${e.assetTag} ${e.name} (${e.status})`).join(', ')}.`
      : 'Equipment Readiness: All monitored equipment operational.',
    forecastSummary
      ? `Predicted Admissions: Next 24h ${forecastSummary.next24hTotalAdmissions}, Next 3d ${forecastSummary.next3dTotalAdmissions}, Next 7d ${forecastSummary.next7dTotalAdmissions}.`
      : '',
    `Open Alerts: ${openAlertsList.length} active (${criticalAlertsCount} critical).`,
    '',
    'Reminder: Operational changes require review and approval by authorized hospital personnel.',
  ].filter((l) => l !== undefined);

  return {
    answer: lines.join('\n'),
    modelUsed: 'GARUD Operational Assistant (Local Fallback)',
    liveGemini: false,
  };
}

function chatStorageKey(userId: string) {
  return `medsync_garud_chats_${userId}`;
}

function reportStorageKey(userId: string) {
  return `medsync_garud_reports_${userId}`;
}

function readLocalList<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalList<T>(key: string, items: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export interface AiChatMessage {
  id: string;
  userId: string;
  departmentId: string | null;
  role: 'user' | 'assistant';
  text: string;
  meta?: string;
  clientCreatedAt: number;
  syncedToCloud?: boolean;
}

export interface AiBriefingRecord {
  id: string;
  reportType: string;
  departmentId: string;
  content: string;
  modelUsed: string;
  createdBy: string;
  createdByUid: string;
  clientCreatedAt: number;
  createdAt: string;
  syncedToCloud?: boolean;
}

export function getLocalUserAiChats(userId: string): AiChatMessage[] {
  return readLocalList<AiChatMessage>(chatStorageKey(userId))
    .filter((m) => m.userId === userId)
    .sort((a, b) => (a.clientCreatedAt || 0) - (b.clientCreatedAt || 0));
}

export function getLocalUserAiReports(userId: string): AiBriefingRecord[] {
  return readLocalList<AiBriefingRecord>(reportStorageKey(userId))
    .filter((r) => r.createdByUid === userId)
    .sort((a, b) => (b.clientCreatedAt || 0) - (a.clientCreatedAt || 0));
}

function mergeById<T extends { id: string }>(primary: T[], secondary: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of secondary) map.set(item.id, item);
  for (const item of primary) map.set(item.id, item);
  return Array.from(map.values());
}

export async function saveClientAiReport(
  user: UserProfile,
  reportType: string,
  content: string,
  modelUsed: string
): Promise<AiBriefingRecord> {
  const clientCreatedAt = Date.now();
  const basePayload = {
    reportType,
    departmentId: user.departmentId || 'hospital_wide',
    content,
    modelUsed,
    createdBy: user.name,
    createdByUid: user.uid,
    clientCreatedAt,
  };

  let record: AiBriefingRecord = {
    id: `rep-${clientCreatedAt}-${Math.random().toString(36).slice(2, 7)}`,
    ...basePayload,
    createdAt: new Date(clientCreatedAt).toISOString(),
    syncedToCloud: false,
  };

  try {
    const ref = await addDoc(collection(db, 'aiReports'), {
      ...basePayload,
      createdAt: serverTimestamp(),
    });
    record = { ...record, id: ref.id, syncedToCloud: true };
  } catch {
    // Cloud sync unavailable (e.g. rules not yet published); persisted privately per user locally
  }

  const next = [record, ...getLocalUserAiReports(user.uid).filter((r) => r.id !== record.id)];
  writeLocalList(reportStorageKey(user.uid), next);
  return record;
}

export async function deleteClientAiReport(userId: string, reportId: string): Promise<void> {
  const next = getLocalUserAiReports(userId).filter((r) => r.id !== reportId);
  writeLocalList(reportStorageKey(userId), next);
  try {
    await deleteDoc(doc(db, 'aiReports', reportId));
  } catch {
    // ignore if doc was local-only or cloud delete unavailable
  }
}

export async function listClientAiReports(user: UserProfile): Promise<AiBriefingRecord[]> {
  const local = getLocalUserAiReports(user.uid);
  try {
    // Strict per-user filter: only reports generated by this exact user UID
    const q = query(collection(db, 'aiReports'), where('createdByUid', '==', user.uid));
    const snap = await getDocs(q);
    const cloud: AiBriefingRecord[] = snap.docs.map((d) => {
      const data = d.data() as any;
      const ts =
        typeof data.clientCreatedAt === 'number'
          ? data.clientCreatedAt
          : data.createdAt?.toMillis?.() || Date.parse(data.createdAt || '') || 0;
      return {
        id: d.id,
        reportType: String(data.reportType || 'summary'),
        departmentId: String(data.departmentId || 'hospital_wide'),
        content: String(data.content || ''),
        modelUsed: String(data.modelUsed || ''),
        createdBy: String(data.createdBy || user.name),
        createdByUid: String(data.createdByUid || user.uid),
        clientCreatedAt: ts,
        createdAt:
          typeof data.createdAt === 'string'
            ? data.createdAt
            : ts
              ? new Date(ts).toISOString()
              : '',
        syncedToCloud: true,
      };
    });
    const merged = mergeById(
      cloud,
      local.filter((r) => !r.syncedToCloud)
    ).sort((a, b) => (b.clientCreatedAt || 0) - (a.clientCreatedAt || 0));
    writeLocalList(reportStorageKey(user.uid), merged);
    return merged;
  } catch {
    return local;
  }
}

const _syncingChatIds = new Set<string>();

export function subscribeToUserAiChats(
  userId: string,
  onData: (messages: AiChatMessage[]) => void
): () => void {
  // Immediately hydrate user's own previous chats so history is always visible right away
  onData(getLocalUserAiChats(userId));

  const q = query(collection(db, 'aiChats'), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      const cloud: AiChatMessage[] = snap.docs.map((d) => {
        const data = d.data() as any;
        return {
          id: d.id,
          userId: String(data.userId || userId),
          departmentId: data.departmentId ?? null,
          role: (data.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
          text: String(data.text || ''),
          meta: data.meta ? String(data.meta) : undefined,
          clientCreatedAt:
            typeof data.clientCreatedAt === 'number'
              ? data.clientCreatedAt
              : data.createdAt?.toMillis?.() || 0,
          syncedToCloud: true,
        };
      });

      const localUnsynced = getLocalUserAiChats(userId).filter((m) => !m.syncedToCloud);

      // Push any previously local-only messages up to Firebase now that rules allow aiChats
      for (const m of localUnsynced) {
        if (_syncingChatIds.has(m.id)) continue;
        // Skip if cloud already holds the same message (same role + timestamp + text)
        const existsInCloud = cloud.some(
          (c) => c.role === m.role && c.text === m.text && Math.abs(c.clientCreatedAt - m.clientCreatedAt) < 5000
        );
        if (existsInCloud) {
          const cleaned = getLocalUserAiChats(userId).filter((x) => x.id !== m.id);
          writeLocalList(chatStorageKey(userId), cleaned);
          continue;
        }
        _syncingChatIds.add(m.id);
        addDoc(collection(db, 'aiChats'), {
          userId: m.userId,
          departmentId: m.departmentId ?? null,
          role: m.role,
          text: m.text,
          meta: m.meta || '',
          clientCreatedAt: m.clientCreatedAt || Date.now(),
          createdAt: serverTimestamp(),
        })
          .then(() => {
            const cleaned = getLocalUserAiChats(userId).filter((x) => x.id !== m.id);
            writeLocalList(chatStorageKey(userId), cleaned);
          })
          .catch((err) => {
            console.warn('[GARUD AI] Auto-sync to aiChats failed:', err?.code, err?.message);
          })
          .finally(() => {
            _syncingChatIds.delete(m.id);
          });
      }

      const merged = mergeById(cloud, localUnsynced).sort(
        (a, b) => (a.clientCreatedAt || 0) - (b.clientCreatedAt || 0)
      );
      writeLocalList(chatStorageKey(userId), merged);
      onData(merged);
    },
    (err) => {
      console.warn('[GARUD AI] aiChats listener blocked:', err?.code, err?.message);
      onData(getLocalUserAiChats(userId));
    }
  );
}

export async function saveAiChatMessage(
  user: UserProfile,
  msg: { role: 'user' | 'assistant'; text: string; meta?: string }
): Promise<AiChatMessage> {
  const clientCreatedAt = Date.now();
  const basePayload = {
    userId: user.uid,
    departmentId: user.departmentId || null,
    role: msg.role,
    text: msg.text,
    meta: msg.meta || '',
    clientCreatedAt,
  };

  let saved: AiChatMessage = {
    id: `msg-${clientCreatedAt}-${Math.random().toString(36).slice(2, 7)}`,
    ...basePayload,
    syncedToCloud: false,
  };

  try {
    const ref = await addDoc(collection(db, 'aiChats'), {
      ...basePayload,
      createdAt: serverTimestamp(),
    });
    saved = { ...saved, id: ref.id, syncedToCloud: true };
  } catch (err: any) {
    console.warn('[GARUD AI] saveAiChatMessage failed:', err?.code, err?.message);
  }

  const next = [...getLocalUserAiChats(user.uid).filter((m) => m.id !== saved.id), saved].sort(
    (a, b) => (a.clientCreatedAt || 0) - (b.clientCreatedAt || 0)
  );
  writeLocalList(chatStorageKey(user.uid), next);
  return saved;
}

export async function deleteAiChatMessage(userId: string, chatId: string): Promise<void> {
  const next = getLocalUserAiChats(userId).filter((m) => m.id !== chatId);
  writeLocalList(chatStorageKey(userId), next);
  try {
    await deleteDoc(doc(db, 'aiChats', chatId));
  } catch {
    // ignore if local-only or cloud delete unavailable
  }
}

export async function clearUserAiChatHistory(userId: string): Promise<number> {
  const localCount = getLocalUserAiChats(userId).length;
  writeLocalList(chatStorageKey(userId), []);
  try {
    const q = query(collection(db, 'aiChats'), where('userId', '==', userId));
    const snap = await getDocs(q);
    if (snap.empty) return localCount;

    const docs = snap.docs;
    let deleted = 0;
    for (let i = 0; i < docs.length; i += 450) {
      const batch = writeBatch(db);
      const chunk = docs.slice(i, i + 450);
      for (const d of chunk) {
        batch.delete(d.ref);
        deleted += 1;
      }
      await batch.commit();
    }
    return Math.max(localCount, deleted);
  } catch {
    return localCount;
  }
}
