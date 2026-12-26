import React, { useEffect, useMemo, useState } from 'react';
import { Check, RefreshCw, Sliders, X } from 'lucide-react';
import { api } from '../../services/api';
import { fsListResourcePlans } from '../../services/firestoreOps';
import {
  reviewClientPlan,
  runClientOptimization,
  simulateClientScenario,
} from '../../services/clientIntelligence';
import { useAuth } from '../../context/AuthContext';
import { ALL_DEPARTMENTS, type ResourcePlanRecord } from '../../types';
import { CustomSelect } from '../../components/ui/CustomSelect';
import {
  EmptyState,
  ErrorState,
  LedgerStrip,
  LoadingState,
  SectionCard,
  StatusBadge,
} from '../../components/ui/Primitives';

const PRESETS = [
  { label: 'Normal Day', surge: 0, beds: 0, staff: 0, discharge: 0 },
  { label: '+25% Surge', surge: 25, beds: 0, staff: 0, discharge: 0 },
  { label: 'Add 10 Beds', surge: 20, beds: 10, staff: 4, discharge: 5 },
  { label: 'Faster Discharges', surge: 15, beds: 0, staff: 2, discharge: 20 },
];

const CATEGORY_LABEL: Record<string, string> = {
  bed_capacity: 'Bed Capacity',
  staff_allocation: 'Staffing',
  inventory_reorder: 'Supplies',
  equipment_readiness: 'Equipment',
};

export const OptimizationPage: React.FC = () => {
  const { user, health } = useAuth();
  const isHospitalWide = user?.role === 'main_admin' || user?.role === 'resource_manager';
  const canApprove = isHospitalWide;

  const [plans, setPlans] = useState<ResourcePlanRecord[]>([]);
  const [planFilter, setPlanFilter] = useState<'all' | 'pending_review' | 'approved' | 'critical'>('all');
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // What-If Scenario Planner (Section 1 — Top)
  const [simDept, setSimDept] = useState('');
  const [surgePct, setSurgePct] = useState(20);
  const [extraBeds, setExtraBeds] = useState(0);
  const [extraStaff, setExtraStaff] = useState(0);
  const [dischargeBoost, setDischargeBoost] = useState(5);
  const [simulating, setSimulating] = useState(false);
  const [simResult, setSimResult] = useState<any | null>(null);

  const runOptimization = async (silent = false) => {
    if (!user) return;
    if (!silent) setRunning(true);
    setError(null);
    try {
      if (health?.firebaseAdminConfigured) {
        const res = await api.post<{ items: ResourcePlanRecord[] }>('/optimization/run', {
          horizon: '7d',
        });
        setPlans(res.items);
      } else {
        const recs = await runClientOptimization(user, '7d');
        setPlans(recs);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to generate recommendations.');
    } finally {
      setRunning(false);
    }
  };

  const runSimulation = async (
    overrides?: { dept?: string; surge?: number; beds?: number; staff?: number; discharge?: number }
  ) => {
    if (!user) return;
    const dept = overrides?.dept ?? simDept;
    const surge = overrides?.surge ?? surgePct;
    const beds = overrides?.beds ?? extraBeds;
    const staff = overrides?.staff ?? extraStaff;
    const discharge = overrides?.discharge ?? dischargeBoost;
    setSimulating(true);
    setError(null);
    try {
      const payload = {
        departmentId: isHospitalWide && dept ? dept : null,
        admissionSurgePct: surge,
        extraBeds: beds,
        extraStaff: staff,
        dischargeBoostPct: discharge,
      };
      if (health?.firebaseAdminConfigured) {
        setSimResult(await api.post('/scenarios/simulate', payload));
      } else {
        setSimResult(await simulateClientScenario(user, payload));
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to run what-if prediction.');
    } finally {
      setSimulating(false);
    }
  };

  const loadAll = async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      let fetched: ResourcePlanRecord[] = [];
      if (health?.firebaseAdminConfigured) {
        const res = await api.get<{ items: ResourcePlanRecord[] }>('/optimization/plans');
        fetched = res.items;
      } else {
        fetched = await fsListResourcePlans(user).catch(() => []);
      }

      // Automatically evaluate live gaps so this page is immediately useful instead of blank
      if (fetched.length === 0) {
        if (health?.firebaseAdminConfigured) {
          const res = await api.post<{ items: ResourcePlanRecord[] }>('/optimization/run', { horizon: '7d' });
          fetched = res.items;
        } else {
          fetched = await runClientOptimization(user, '7d');
        }
      }
      setPlans(fetched);
      await runSimulation();
    } catch (err: any) {
      setError(err?.message || 'Unable to load optimization data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [user?.uid, health?.firebaseAdminConfigured]);

  const reviewPlan = async (id: string, decision: 'approved' | 'rejected' | 'implemented') => {
    if (!user) return;
    try {
      if (health?.firebaseAdminConfigured) {
        await api.patch(`/optimization/plans/${id}/review`, {
          decision,
          reviewNote: `Marked ${decision} via Resource Optimization.`,
        });
      } else {
        await reviewClientPlan(id, decision, user.name);
      }
      setPlans((prev) =>
        prev.map((p) => (p.id === id ? { ...p, approvalStatus: decision, reviewedBy: user.name } : p))
      );
    } catch (err: any) {
      setError(err?.message || 'Unable to update plan status.');
    }
  };

  const filteredPlans = useMemo(() => {
    if (planFilter === 'all') return plans;
    if (planFilter === 'critical') return plans.filter((p) => p.severity === 'critical');
    return plans.filter((p) => p.approvalStatus === planFilter);
  }, [plans, planFilter]);

  const summary = useMemo(
    () => ({
      total: plans.length,
      pending: plans.filter((p) => p.approvalStatus === 'pending_review').length,
      critical: plans.filter((p) => p.severity === 'critical').length,
      approved: plans.filter((p) => p.approvalStatus === 'approved' || p.approvalStatus === 'implemented').length,
    }),
    [plans]
  );

  return (
    <div className="space-y-6">
      {/* Masthead */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#10243A] pb-4">
        <div>
          <p className="text-[11.5px] font-semibold text-[#176B87]">
            Capacity Planning &amp; Action Plans
          </p>
          <h2 className="mt-0.5 text-[26px] font-bold leading-tight text-[#10243A]">
            Resource Optimization
          </h2>
          <p className="mt-1 text-[13px] text-[#5C6B77]">
            Test future scenarios in Section 1, then review recommended actions in Section 2.
          </p>
        </div>

        <button
          type="button"
          onClick={() => runOptimization(false)}
          disabled={running}
          className="inline-flex h-10 items-center gap-2 rounded-[5px] bg-[#10243A] px-4 text-[13px] font-semibold text-white hover:bg-[#176B87] disabled:opacity-60"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>{running ? 'Refreshing...' : 'Refresh Recommendations'}</span>
        </button>
      </div>

      {error && <ErrorState message={error} onRetry={loadAll} />}

      {/* Summary Strip */}
      <LedgerStrip
        items={[
          { index: '01', label: 'Total Action Plans', value: summary.total, subtext: 'Generated from live hospital data' },
          { index: '02', label: 'Pending Review', value: summary.pending, subtext: 'Waiting for manager decision', tone: summary.pending > 0 ? 'warning' : 'default' },
          { index: '03', label: 'Critical Priority', value: summary.critical, subtext: 'High-urgency shortages or capacity', tone: summary.critical > 0 ? 'critical' : 'success' },
          { index: '04', label: 'Approved Plans', value: summary.approved, subtext: 'Cleared for execution', tone: 'success' },
        ]}
      />

      {/* SECTION 1 (UPPER): What-If Predict Scenario */}
      <SectionCard
        index="Section 1"
        title="What-If Capacity Predictor (Next 72 Hours)"
        subtitle="Pick a preset or enter custom numbers to see how occupancy and staffing respond"
        action={
          <div className="flex flex-wrap items-center gap-1.5">
            {PRESETS.map((pr) => (
              <button
                key={pr.label}
                type="button"
                onClick={() => {
                  setSurgePct(pr.surge);
                  setExtraBeds(pr.beds);
                  setExtraStaff(pr.staff);
                  setDischargeBoost(pr.discharge);
                  runSimulation({
                    surge: pr.surge,
                    beds: pr.beds,
                    staff: pr.staff,
                    discharge: pr.discharge,
                  });
                }}
                className="rounded-[5px] border border-[#D9DDD6] bg-white px-2.5 py-1 text-[11.5px] font-semibold text-[#24384C] hover:border-[#10243A] hover:text-[#10243A]"
              >
                {pr.label}
              </button>
            ))}
          </div>
        }
      >
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Controls */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runSimulation();
            }}
            className="xl:col-span-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5 rounded-[8px] border border-[#E3E6E0] bg-[#FAFAF7] p-4"
          >
            {isHospitalWide && (
              <div className="sm:col-span-2">
                <label className="block mb-1.5">Department</label>
                <CustomSelect
                  value={simDept}
                  onChange={setSimDept}
                  options={[
                    { value: '', label: 'All Departments' },
                    ...ALL_DEPARTMENTS.map((d) => ({ value: d.id, label: d.name })),
                  ]}
                />
              </div>
            )}
            <div>
              <label className="block mb-1.5">Admission Surge (%)</label>
              <input
                type="number"
                value={surgePct}
                onChange={(e) => setSurgePct(Number(e.target.value))}
                className="w-full h-10 px-3 text-[13.5px]"
              />
            </div>
            <div>
              <label className="block mb-1.5">Discharge Boost (%)</label>
              <input
                type="number"
                value={dischargeBoost}
                onChange={(e) => setDischargeBoost(Number(e.target.value))}
                className="w-full h-10 px-3 text-[13.5px]"
              />
            </div>
            <div>
              <label className="block mb-1.5">Extra Beds</label>
              <input
                type="number"
                value={extraBeds}
                onChange={(e) => setExtraBeds(Number(e.target.value))}
                className="w-full h-10 px-3 text-[13.5px]"
              />
            </div>
            <div>
              <label className="block mb-1.5">Extra Staff</label>
              <input
                type="number"
                value={extraStaff}
                onChange={(e) => setExtraStaff(Number(e.target.value))}
                className="w-full h-10 px-3 text-[13.5px]"
              />
            </div>
            <div className="sm:col-span-2 pt-1">
              <button
                type="submit"
                disabled={simulating}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-[5px] bg-[#168C83] px-4 text-[13px] font-semibold text-white hover:bg-[#12726a] disabled:opacity-60"
              >
                <Sliders className="h-3.5 w-3.5" />
                <span>{simulating ? 'Calculating...' : 'Predict Outcome'}</span>
              </button>
            </div>
          </form>

          {/* Predicted Results Table */}
          <div className="xl:col-span-8">
            {!simResult ? (
              <LoadingState message="Calculating 72-hour scenario..." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left">
                  <thead>
                    <tr>
                      <th className="pb-2.5 pr-4">Department</th>
                      <th className="pb-2.5 pr-3 text-right">Normal 72h</th>
                      <th className="pb-2.5 pr-4 text-right">Predicted 72h</th>
                      <th className="pb-2.5 pr-3 text-right">Change</th>
                      <th className="pb-2.5 pr-3 text-right">Staff Needed</th>
                      <th className="pb-2.5 text-right">Risk</th>
                    </tr>
                  </thead>
                  <tbody>
                    {simResult.departments.map((d: any) => (
                      <tr key={d.departmentId}>
                        <td className="py-3 pr-4 font-semibold text-[#10243A]">{d.departmentName}</td>
                        <td className="py-3 pr-3 text-right tabular-nums text-[#5C6B77]">
                          {d.baselineOccupancyPct72h}%
                        </td>
                        <td className="py-3 pr-4 text-right">
                          <div className="inline-flex items-center justify-end gap-2.5">
                            <div className="hidden sm:block h-[5px] w-20 bg-[#E6EAE4] rounded-full overflow-hidden">
                              <div
                                style={{ width: `${Math.min(100, d.simulatedOccupancyPct72h)}%` }}
                                className={`ms-bar-grow h-full ${
                                  d.simulatedOccupancyPct72h >= 90
                                    ? 'bg-[#A93636]'
                                    : d.simulatedOccupancyPct72h >= 80
                                      ? 'bg-[#A96E18]'
                                      : 'bg-[#168C83]'
                                }`}
                              />
                            </div>
                            <span className="w-12 font-bold tabular-nums text-[#10243A]">
                              {d.simulatedOccupancyPct72h}%
                            </span>
                          </div>
                        </td>
                        <td
                          className={`py-3 pr-3 text-right font-semibold tabular-nums ${
                            d.deltaOccupancyPct > 0
                              ? 'text-[#A93636]'
                              : d.deltaOccupancyPct < 0
                                ? 'text-[#256B52]'
                                : 'text-[#5C6B77]'
                          }`}
                        >
                          {d.deltaOccupancyPct > 0 ? `+${d.deltaOccupancyPct}%` : `${d.deltaOccupancyPct}%`}
                        </td>
                        <td className="py-3 pr-3 text-right font-semibold tabular-nums">
                          {d.staffGap > 0 ? `${d.staffGap} more` : 'Covered'}
                        </td>
                        <td className="py-3 text-right">
                          <StatusBadge status={d.riskStatus} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </SectionCard>

      {/* SECTION 2 (LOWER): Action Plans & Recommendations */}
      <SectionCard
        index="Section 2"
        title="Recommended Action Plans"
        subtitle="Clear actions based on current beds, staff availability, and low supplies"
        action={
          <div className="inline-flex rounded-[5px] border border-[#C5CCC6] bg-white p-0.5">
            {[
              { id: 'all', label: 'All' },
              { id: 'pending_review', label: 'Pending' },
              { id: 'critical', label: 'Critical' },
              { id: 'approved', label: 'Approved' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setPlanFilter(f.id as any)}
                className={`rounded-[3px] px-3 py-1 text-[12px] font-semibold ${
                  planFilter === f.id
                    ? 'bg-[#10243A] text-white'
                    : 'text-[#5C6B77] hover:text-[#10243A]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        }
      >
        {loading ? (
          <LoadingState message="Evaluating live beds, staff, and supplies..." />
        ) : filteredPlans.length === 0 ? (
          <EmptyState
            title="No action plans in this view"
            subtitle="Everything looks healthy or switch the filter above to view all recommendations."
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredPlans.map((p, idx) => (
              <article
                key={p.id}
                style={{ ['--ms-delay' as any]: `${idx * 40}ms` }}
                className={`ms-stagger border border-[#D9DDD6] border-l-[3px] rounded-[8px] bg-white p-4 space-y-3 hover:border-[#9DA9B2] transition-colors ${
                  p.severity === 'critical'
                    ? 'border-l-[#A93636]'
                    : p.severity === 'warning'
                      ? 'border-l-[#A96E18]'
                      : 'border-l-[#176B87]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5 text-[11.5px]">
                      <span className="font-bold text-[#10243A]">
                        {CATEGORY_LABEL[p.category] || p.departmentName}
                      </span>
                      <span className="text-[#B8C0C6]">·</span>
                      <span className="font-semibold text-[#5C6B77]">{p.departmentName}</span>
                      <StatusBadge status={p.severity} />
                      <StatusBadge status={p.approvalStatus} />
                    </div>
                    <h3 className="mt-1.5 text-[14.5px] font-bold text-[#10243A] leading-snug">
                      {p.identifiedIssue}
                    </h3>
                  </div>

                  {canApprove && p.approvalStatus === 'pending_review' && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => reviewPlan(p.id, 'approved')}
                        className="inline-flex items-center gap-1 rounded-[4px] bg-[#256B52] px-2.5 py-1.5 text-[11.5px] font-semibold text-white hover:bg-[#1e5742]"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Approve</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => reviewPlan(p.id, 'rejected')}
                        className="inline-flex items-center gap-1 rounded-[4px] border border-[#C5CCC6] bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-[#A93636] hover:border-[#A93636]"
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>Reject</span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-[#ECEEE9] pt-3 text-[12.5px]">
                  <div>
                    <p className="text-[11px] font-bold text-[#176B87] uppercase tracking-wide">
                      Recommended Action
                    </p>
                    <p className="mt-0.5 text-[#14222F] font-medium leading-relaxed">
                      {p.proposedAction}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-bold text-[#5C6B77] uppercase tracking-wide">
                      Why It Helps
                    </p>
                    <p className="mt-0.5 text-[#4A5A67] leading-relaxed">{p.expectedBenefit}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#63727E] border-t border-[#F0F1EC] pt-2">
                  <span>{p.supportingEvidence}</span>
                  {p.reviewedBy && (
                    <span className="font-semibold text-[#10243A]">Reviewed by {p.reviewedBy}</span>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
};
