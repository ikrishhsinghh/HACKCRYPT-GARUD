import React, { useEffect, useState } from 'react';
import { RefreshCw, Siren, TrendingUp } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../../services/api';
import { computeClientForecastBundle } from '../../services/clientIntelligence';
import { useAuth } from '../../context/AuthContext';
import { ALL_DEPARTMENTS } from '../../types';
import { CustomSelect } from '../../components/ui/CustomSelect';
import { ErrorState, KpiCard, LoadingState, SectionCard, StatusBadge } from '../../components/ui/Primitives';

interface ForecastBundle {
  generatedAt: string;
  horizon: string;
  scopeDepartmentId: string;
  isDemoData: boolean;
  admissionsForecasts: any[];
  occupancyForecasts: any[];
  staffDemandForecasts: any[];
  inventoryForecasts: any[];
  equipmentDemandForecasts: any[];
  emergencyForecast: any | null;
}

export const PredictiveAnalyticsPage: React.FC<{ emergencyFocus?: boolean }> = ({ emergencyFocus = false }) => {
  const { user, health } = useAuth();
  const isHospitalWide = user?.role === 'main_admin' || user?.role === 'resource_manager';
  const [bundle, setBundle] = useState<ForecastBundle | null>(null);
  const [horizon, setHorizon] = useState<'24h' | '3d' | '7d'>('7d');
  const [deptFilter, setDeptFilter] = useState(emergencyFocus ? 'emergency' : '');
  const [selectedChartDept, setSelectedChartDept] = useState(emergencyFocus ? 'emergency' : '');
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async (h = horizon, d = deptFilter) => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      let res: ForecastBundle;
      if (health?.firebaseAdminConfigured) {
        const qs = new URLSearchParams({ horizon: h });
        if (isHospitalWide && d) qs.set('department_id', d);
        res = await api.get<ForecastBundle>(`/forecasts?${qs.toString()}`);
      } else {
        res = (await computeClientForecastBundle(user, isHospitalWide ? d : user.departmentId || '', h)) as ForecastBundle;
      }
      setBundle(res);
      if (!selectedChartDept && res.admissionsForecasts.length > 0) {
        setSelectedChartDept(res.admissionsForecasts[0].departmentId);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to compute predictive forecasts.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(horizon, deptFilter);
  }, [horizon, deptFilter, user?.uid, health?.firebaseAdminConfigured]);

  const regenerateAndStore = async () => {
    if (!user) return;
    setRunning(true);
    try {
      if (health?.firebaseAdminConfigured) {
        const res = await api.post<ForecastBundle>('/forecasts/generate', {
          departmentId: isHospitalWide && deptFilter ? deptFilter : null,
          horizon,
        });
        setBundle(res);
      } else {
        const res = (await computeClientForecastBundle(user, isHospitalWide ? deptFilter : user.departmentId || '', horizon)) as ForecastBundle;
        setBundle(res);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to refresh forecast.');
    } finally {
      setRunning(false);
    }
  };

  if (loading) return <LoadingState message="Calculating department forecasts..." />;
  if (error || !bundle) return <ErrorState message={error || 'Forecast unavailable.'} onRetry={() => load()} />;

  const activeFc =
    bundle.admissionsForecasts.find((f) => f.departmentId === selectedChartDept) ||
    bundle.admissionsForecasts[0];

  const chartData = activeFc
    ? [
        ...activeFc.historical.map((h: any) => ({
          label: h.dayLabel.slice(4),
          actual: h.admissions,
          predicted: null,
        })),
        ...activeFc.predictions.map((p: any) => ({
          label: p.dayLabel.slice(4),
          actual: null,
          predicted: p.predictedAdmissions,
        })),
      ]
    : [];

  const total24h = bundle.admissionsForecasts.reduce((s, f) => s + (f.summary?.next24hAdmissions || 0), 0).toFixed(1);
  const total3d = bundle.admissionsForecasts.reduce((s, f) => s + (f.summary?.next3dAdmissions || 0), 0).toFixed(1);
  const total7d = bundle.admissionsForecasts.reduce((s, f) => s + (f.summary?.next7dAdmissions || 0), 0).toFixed(1);
  const criticalInvCount = bundle.inventoryForecasts.filter((i) => i.urgency === 'critical').length;

  return (
    <div className="space-y-5">
      {/* Controls Masthead */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#10243A] pb-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#5C6B77]">
            {emergencyFocus ? 'Emergency Demand Outlook' : 'Forecasting Brief'} · Horizon {horizon.toUpperCase()}
          </p>
          <h2 className="font-display mt-1 text-[26px] font-bold leading-tight text-[#10243A]">
            {emergencyFocus ? 'Emergency Demand Forecasting' : 'Predictive Resource Analytics'}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {isHospitalWide && !emergencyFocus && (
            <CustomSelect
              value={deptFilter}
              onChange={(v) => {
                setDeptFilter(v);
                setSelectedChartDept(v);
              }}
              options={[
                { value: '', label: 'All Departments' },
                ...ALL_DEPARTMENTS.map((d) => ({ value: d.id, label: d.name })),
              ]}
              className="w-56"
            />
          )}
          <div className="inline-flex rounded-[2px] border border-[#C5CCC6] bg-white p-0.5">
            {(['24h', '3d', '7d'] as const).map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setHorizon(h)}
                className={`rounded-[2px] px-3 py-1.5 font-mono text-[10.5px] font-medium uppercase tracking-[0.06em] ${
                  horizon === h ? 'bg-[#10243A] text-white' : 'text-[#5C6B77] hover:text-[#10243A]'
                }`}
              >
                {h.toUpperCase()}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={regenerateAndStore}
            disabled={running}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#168C83] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#13756d] disabled:opacity-60"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Save Snapshot</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Predicted Admissions (24h)" value={total24h} accent="blue" icon={<TrendingUp className="h-4 w-4" />} />
        <KpiCard label="Predicted Admissions (3d)" value={total3d} accent="teal" />
        <KpiCard label="Predicted Admissions (7d)" value={total7d} accent="navy" />
        <KpiCard
          label="Critical Reorder Alerts"
          value={criticalInvCount}
          subtext="Items depleting within supplier lead time"
          accent={criticalInvCount > 0 ? 'critical' : 'success'}
          icon={<Siren className="h-4 w-4" />}
        />
      </div>

      {/* Historical vs Predicted Chart */}
      {activeFc && chartData.length > 0 ? (
        <SectionCard
          title={`Admissions Forecast — ${activeFc.departmentName}`}
          subtitle={`${activeFc.modelType} · MAE: ${activeFc.metrics?.mae ?? '—'} · RMSE: ${activeFc.metrics?.rmse ?? '—'} · MAPE: ${activeFc.metrics?.mape ?? '—'}% (${activeFc.metrics?.holdoutDays}d holdout)`}
          action={
            bundle.admissionsForecasts.length > 1 ? (
              <CustomSelect
                size="sm"
                align="right"
                value={activeFc.departmentId}
                onChange={setSelectedChartDept}
                options={bundle.admissionsForecasts.map((f) => ({
                  value: f.departmentId,
                  label: f.departmentName,
                }))}
                className="w-56"
              />
            ) : undefined
          }
        >
          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E9EEF2" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#687887' }} stroke="#E9EEF2" />
                <YAxis tick={{ fontSize: 11, fill: '#687887' }} stroke="#E9EEF2" />
                <Tooltip contentStyle={{ fontSize: 12, borderColor: '#E9EEF2', borderRadius: 6 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Area
                  type="monotone"
                  dataKey="actual"
                  name="Historical Admissions"
                  stroke="#10243A"
                  fill="#10243A"
                  fillOpacity={0.1}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="predicted"
                  name="Predicted Admissions"
                  stroke="#168C83"
                  fill="#168C83"
                  fillOpacity={0.16}
                  strokeDasharray="4 4"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-3 rounded bg-[#F4F7FA] px-3 py-2 text-[11px] text-[#687887]">
            <strong className="text-[#182B3A]">Model Transparency:</strong> {activeFc.limitations}
          </p>
        </SectionCard>
      ) : (
        <SectionCard
          title="Admissions Forecast"
          subtitle="Historical admissions data required to render forecast charts"
        >
          <div className="flex h-[220px] flex-col items-center justify-center text-center text-xs text-[#687887]">
            <p className="font-medium text-[#182B3A]">No historical admissions data found in Firestore yet.</p>
            <p className="mt-1 max-w-md">
              Run <code className="rounded bg-[#F4F7FA] px-1.5 py-0.5 font-mono text-[11px]">python backend/scripts/seed_demo_data.py</code> with your Firebase service account configured to populate departments, beds, and 90-day admissions history.
            </p>
          </div>
        </SectionCard>
      )}

      {/* Occupancy & Staff Demand Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <SectionCard title="Bed Occupancy Projection" subtitle="Current + Expected Admissions - Expected Discharges">
          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full min-w-[460px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#E9EEF2] text-[11px] uppercase text-[#687887]">
                  <th className="pb-2 pr-3">Department</th>
                  <th className="pb-2 pr-3 text-right">Current</th>
                  <th className="pb-2 pr-3 text-right">Peak Projected</th>
                  <th className="pb-2 text-right">Risk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EEF2]">
                {bundle.occupancyForecasts.map((o) => (
                  <tr key={o.departmentId}>
                    <td className="py-2 pr-3 font-medium text-[#182B3A]">{o.departmentName}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{o.currentOccupancyPct}%</td>
                    <td className="py-2 pr-3 text-right tabular-nums font-semibold">{o.peakProjectedOccupancyPct}%</td>
                    <td className="py-2 text-right"><StatusBadge status={o.riskLevel} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>

        <SectionCard title="Staff Demand Estimate" subtitle="Hospital-configured minStaffPerShift scaled by forecast">
          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full min-w-[460px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#E9EEF2] text-[11px] uppercase text-[#687887]">
                  <th className="pb-2 pr-3">Department</th>
                  <th className="pb-2 pr-3 text-right">Available</th>
                  <th className="pb-2 pr-3 text-right">Estimated Req.</th>
                  <th className="pb-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EEF2]">
                {bundle.staffDemandForecasts.map((s) => (
                  <tr key={s.departmentId}>
                    <td className="py-2 pr-3 font-medium text-[#182B3A]">{s.departmentName}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{s.currentActiveAndAvailable}</td>
                    <td className="py-2 pr-3 text-right tabular-nums font-semibold">{s.estimatedRequired}</td>
                    <td className="py-2 text-right"><StatusBadge status={s.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      </div>

      {/* Inventory Depletion Forecast */}
      <SectionCard title="Inventory Depletion & Reorder Forecast" subtitle="Projected days until depletion based on daily usage & supplier lead time">
        <div className="overflow-x-auto -mx-5 px-5">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#E9EEF2] text-[11px] uppercase text-[#687887]">
                <th className="pb-2 pr-3">Item</th>
                <th className="pb-2 pr-3 text-right">Stock</th>
                <th className="pb-2 pr-3 text-right">Days Left</th>
                <th className="pb-2 pr-3 text-right">Lead Time</th>
                <th className="pb-2 pr-3 text-right">Suggested Order</th>
                <th className="pb-2 text-right">Urgency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EEF2]">
              {bundle.inventoryForecasts.slice(0, 10).map((inv) => (
                <tr key={inv.itemId}>
                  <td className="py-2 pr-3 font-medium text-[#182B3A]">{inv.name}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{inv.currentStock} {inv.unit}</td>
                  <td className="py-2 pr-3 text-right tabular-nums font-semibold">{inv.daysUntilDepletion}d</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{inv.leadTimeDays}d</td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {inv.recommendedOrderQty > 0 ? `${inv.recommendedOrderQty} ${inv.unit}` : '—'}
                  </td>
                  <td className="py-2 text-right"><StatusBadge status={inv.urgency} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
};
