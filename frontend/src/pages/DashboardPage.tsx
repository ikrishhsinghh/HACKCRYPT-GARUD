import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../services/api';
import { fsBuildDashboardPayload, subscribeToDepartmentCollection, subscribeToShifts } from '../services/firestoreOps';
import { useAuth } from '../context/AuthContext';
import { DEPARTMENT_NAMES, type DashboardPayload } from '../types';
import {
  EmptyState,
  ErrorState,
  LedgerStrip,
  LoadingState,
  RevealBlock,
  SectionCard,
  StatusBadge,
} from '../components/ui/Primitives';

export const DashboardPage: React.FC = () => {
  const { user, health } = useAuth();
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async (silent = false) => {
    if (!user) return;
    if (!silent) setLoading(true);
    setError(null);
    try {
      if (health?.firebaseAdminConfigured) {
        const res = await api.get<DashboardPayload>('/dashboard');
        setData(res);
      } else {
        const res = await fsBuildDashboardPayload(user);
        setData(res);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    if (!user || health?.firebaseAdminConfigured) return;
    const unsubAdm = subscribeToDepartmentCollection('admissions', user, () => load(true));
    const unsubBeds = subscribeToDepartmentCollection('beds', user, () => load(true));
    const unsubAlerts = subscribeToDepartmentCollection('alerts', user, () => load(true));
    const unsubShifts = subscribeToShifts(user, () => load(true));
    return () => {
      unsubAdm();
      unsubBeds();
      unsubAlerts();
      unsubShifts();
    };
  }, [user?.uid, health?.firebaseAdminConfigured]);

  if (loading) return <LoadingState message="Loading hospital operations briefing..." />;
  if (error || !data) return <ErrorState message={error || 'No dashboard data available.'} onRetry={() => load()} />;

  const { kpis, departments, admissionsTrend, recentAlerts } = data;
  const isHospitalWide = user?.role === 'main_admin' || user?.role === 'resource_manager';
  const isMedicalStaff = user?.role === 'medical_staff';
  const deptTitle = user?.departmentId
    ? DEPARTMENT_NAMES[user.departmentId]
    : 'Blount Memorial Foundation Hospital';

  const todayFormatted = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date());

  return (
    <div className="space-y-7">
      {/* Open Editorial Briefing Masthead — sits directly on archival paper */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#10243A] pb-5">
        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#5C6B77]">
            {todayFormatted} · {isHospitalWide ? 'Hospital-Wide Briefing' : 'Department Briefing'}
          </p>
          <h2 className="font-display mt-1.5 text-[26px] sm:text-[30px] font-bold leading-[1.1] tracking-[-0.03em] text-[#10243A]">
            {isHospitalWide ? 'Operational Command Ledger' : `${deptTitle}`}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!isMedicalStaff && (
            <Link
              to="/analytics"
              className="group inline-flex h-9 items-center gap-2 rounded-[2px] bg-[#10243A] px-4 font-mono text-[10.5px] font-medium uppercase tracking-[0.07em] text-white hover:bg-[#176B87]"
            >
              <span>Forecasts</span>
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </Link>
          )}
        </div>
      </div>

      {/* Unified Hairline Ledger Strip (replaces 4 generic floating boxes) */}
      <LedgerStrip
        items={[
          {
            index: '01',
            label: 'Bed Occupancy',
            value: `${kpis.occupancyPct}%`,
            subtext: `${kpis.occupiedBeds} occupied of ${kpis.totalBeds} · ${kpis.availableBeds} open`,
            tone: kpis.occupancyPct >= 90 ? 'critical' : kpis.occupancyPct >= 80 ? 'warning' : 'teal',
          },
          {
            index: '02',
            label: 'Active Admissions',
            value: kpis.activeAdmissions,
            subtext: `${kpis.totalAdmissions} recorded · ${kpis.discharges} discharged`,
            tone: 'blue',
          },
          {
            index: '03',
            label: isMedicalStaff ? 'Equipment Ready' : 'Staff On Duty',
            value: isMedicalStaff
              ? `${kpis.equipmentAvailable}/${kpis.equipmentTotal}`
              : `${kpis.staffOnDuty} / ${kpis.staffAvailable}`,
            subtext: isMedicalStaff
              ? `${kpis.equipmentUnavailable} offline or maintenance`
              : `${kpis.staffTotal} assigned personnel`,
            tone: 'success',
          },
          {
            index: '04',
            label: isMedicalStaff ? 'Open Dept Alerts' : '24h Forecasted Adm.',
            value: isMedicalStaff ? kpis.openAlerts : kpis.predictedAdmissions24h,
            subtext: isMedicalStaff
              ? `${kpis.criticalAlerts} critical alert(s)`
              : `${kpis.openAlerts} active alert(s) tracked`,
            tone: isMedicalStaff && kpis.criticalAlerts > 0 ? 'critical' : 'default',
          },
        ]}
      />

      {/* Quiet Monospace Secondary Readout Rule (replaces 4 tiny cards) */}
      {!isMedicalStaff && (
        <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-y border-[#D9DDD6] py-3 px-1">
          <div className="flex items-baseline gap-2.5">
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#63727E]">
              Critical Inventory
            </span>
            <span className="font-mono text-[15px] font-semibold tabular-nums text-[#A93636]">
              {kpis.criticalInventory}
            </span>
          </div>
          <div className="hidden sm:block h-4 w-px bg-[#D9DDD6]" />
          <div className="flex items-baseline gap-2.5">
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#63727E]">
              Low Stock Items
            </span>
            <span className="font-mono text-[15px] font-semibold tabular-nums text-[#A96E18]">
              {kpis.lowInventory}
            </span>
          </div>
          <div className="hidden sm:block h-4 w-px bg-[#D9DDD6]" />
          <div className="flex items-baseline gap-2.5">
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#63727E]">
              Equipment Available
            </span>
            <span className="font-mono text-[15px] font-semibold tabular-nums text-[#256B52]">
              {kpis.equipmentAvailable} / {kpis.equipmentTotal}
            </span>
          </div>
          <div className="hidden sm:block h-4 w-px bg-[#D9DDD6]" />
          <div className="flex items-baseline gap-2.5">
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#63727E]">
              Pending Action Plans
            </span>
            <span className="font-mono text-[15px] font-semibold tabular-nums text-[#176B87]">
              {kpis.pendingOptimizationPlans}
            </span>
          </div>
        </div>
      )}

      {/* Primary Asymmetric Split: Flow Chart (8) + Operational Dispatch (4) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <SectionCard
          index="05"
          serifTitle
          title="14-Day Patient Flow"
          subtitle="Daily admissions compared against completed discharges"
          className="xl:col-span-8"
        >
          <div className="h-[290px] w-full">
            {admissionsTrend.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center px-4 text-center text-xs text-[#5C6B77]">
                <p className="font-medium text-[#10243A]">No historical admissions records found in Firestore.</p>
                <p className="mt-1 max-w-md">
                  Populate the <code className="rounded bg-[#F4F7FA] px-1.5 py-0.5 font-mono text-[11px]">admissionsHistory</code> collection (via <code className="rounded bg-[#F4F7FA] px-1.5 py-0.5 font-mono text-[11px]">backend/scripts/seed_demo_data.py</code>) to display the 14-day flow chart.
                </p>
              </div>
            ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={admissionsTrend} margin={{ top: 10, right: 16, left: -14, bottom: 0 }}>
                <CartesianGrid strokeDasharray="2 4" stroke="#E2E5DF" vertical={false} />
                <XAxis
                  dataKey="date"
                  tickFormatter={(v) => String(v).slice(5)}
                  tick={{ fontSize: 11, fill: '#4A5A67', fontFamily: 'IBM Plex Sans', fontWeight: 500 }}
                  stroke="#D9DDD6"
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#4A5A67', fontFamily: 'IBM Plex Sans', fontWeight: 500 }}
                  stroke="#D9DDD6"
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    fontSize: 11.5,
                    fontFamily: 'IBM Plex Sans',
                    borderColor: '#10243A',
                    borderRadius: 2,
                    boxShadow: 'none',
                    backgroundColor: '#FFFFFF',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11.5, fontFamily: 'IBM Plex Sans', fontWeight: 600 }} />
                <Line
                  type="monotone"
                  dataKey="admissions"
                  name="Admissions"
                  stroke="#10243A"
                  strokeWidth={2}
                  dot={false}
                  animationDuration={680}
                  animationEasing="ease-out"
                />
                <Line
                  type="monotone"
                  dataKey="discharges"
                  name="Discharges"
                  stroke="#168C83"
                  strokeWidth={1.75}
                  strokeDasharray="4 3"
                  dot={false}
                  animationDuration={780}
                  animationEasing="ease-out"
                />
              </LineChart>
            </ResponsiveContainer>
            )}
          </div>
        </SectionCard>

        <SectionCard
          index="06"
          serifTitle
          title="Operational Dispatch"
          subtitle="Active alerts for your workspace"
          className="xl:col-span-4 flex flex-col"
          action={
            <Link
              to="/alerts"
              className="ms-link-underline font-mono text-[10px] uppercase tracking-[0.07em] text-[#176B87]"
            >
              All Alerts
            </Link>
          }
        >
          {recentAlerts.length === 0 ? (
            <EmptyState title="Clear dispatch" subtitle="All monitored indicators are within target thresholds." />
          ) : (
            <div className="divide-y divide-[#E7EAE4]">
              {recentAlerts.map((alert, idx) => (
                <article
                  key={alert.id}
                  style={{ ['--ms-delay' as any]: `${idx * 45}ms` }}
                  className={`ms-stagger py-3.5 first:pt-0 last:pb-0 pl-3 border-l-[2px] ${alert.severity === 'critical'
                    ? 'border-l-[#A93636]'
                    : alert.severity === 'warning'
                      ? 'border-l-[#A96E18]'
                      : 'border-l-[#176B87]'
                    }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[12.5px] font-semibold text-[#10243A] leading-snug">
                      {alert.title}
                    </p>
                    <StatusBadge status={alert.severity} />
                  </div>
                  <p className="mt-1 text-[12px] text-[#5C6B77] leading-relaxed">{alert.message}</p>
                  <p className="mt-1.5 font-mono text-[9.5px] uppercase tracking-[0.07em] text-[#176B87]">
                    {DEPARTMENT_NAMES[alert.departmentId] || alert.departmentId}
                  </p>
                </article>
              ))}
            </div>
          )}
        </SectionCard>
      </div>

      {/* Scroll-Revealed Second Tier: Department Matrix (8) + Bed Distribution (4) */}
      <RevealBlock>
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <SectionCard
            index="07"
            serifTitle
            title={isHospitalWide ? 'Department Readiness Matrix' : 'Unit Readiness Summary'}
            subtitle="Capacity, staffing, and alert posture across authorized units"
            className="xl:col-span-8"
            action={
              <Link
                to="/departments"
                className="ms-link-underline group font-mono text-[10px] uppercase tracking-[0.07em] text-[#176B87]"
              >
                <span>View Units</span>
                <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
              </Link>
            }
          >
            <div className="overflow-x-auto -mx-5 px-5">
              <table className="w-full min-w-[640px] text-left">
                <thead>
                  <tr>
                    <th className="pb-2.5 pr-4">Unit</th>
                    <th className="pb-2.5 pr-3 text-right">Beds</th>
                    <th className="pb-2.5 pr-4 text-right">Utilization</th>
                    <th className="pb-2.5 pr-3 text-right">Active Adm.</th>
                    <th className="pb-2.5 pr-3 text-right">Staff On Duty</th>
                    <th className="pb-2.5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {departments.map((d) => (
                    <tr key={d.departmentId}>
                      <td className="py-3 pr-4">
                        <div className="flex items-baseline gap-2.5">
                          <span className="font-mono text-[10.5px] font-medium text-[#707F8C] w-7">
                            {d.code}
                          </span>
                          <div>
                            <p className="font-semibold text-[#10243A] leading-tight">{d.name}</p>
                            <p className="font-mono text-[10px] text-[#707F8C] mt-0.5">{d.floor}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-3 text-right font-mono text-[12px] tabular-nums">
                        {d.occupiedBeds}/{d.totalBeds}
                      </td>
                      <td className="py-3 pr-4 text-right">
                        <div className="inline-flex items-center justify-end gap-2.5">
                          <div className="hidden sm:block h-[3px] w-16 bg-[#E5E8E2] overflow-hidden">
                            <div
                              style={{
                                width: `${Math.min(100, d.occupancyPct)}%`,
                                ['--ms-delay' as any]: '140ms',
                              }}
                              className={`ms-bar-grow h-full ${d.occupancyPct >= 90
                                ? 'bg-[#A93636]'
                                : d.occupancyPct >= 80
                                  ? 'bg-[#A96E18]'
                                  : 'bg-[#10243A]'
                                }`}
                            />
                          </div>
                          <span
                            className={`w-11 font-mono text-[12px] font-semibold tabular-nums ${d.occupancyPct >= 90
                              ? 'text-[#A93636]'
                              : d.occupancyPct >= 80
                                ? 'text-[#A96E18]'
                                : 'text-[#10243A]'
                              }`}
                          >
                            {d.occupancyPct}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3 pr-3 text-right font-mono text-[12px] tabular-nums">
                        {d.activeAdmissions}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono text-[12px] tabular-nums">
                        {d.staffOnDuty}/{d.totalStaff}
                      </td>
                      <td className="py-3 text-right">
                        {d.openAlertsCount > 0 ? (
                          <StatusBadge status={d.occupancyPct >= 90 ? 'critical' : 'warning'} />
                        ) : (
                          <StatusBadge status="normal" />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>

          <SectionCard
            index="08"
            serifTitle
            title={isHospitalWide ? 'Bed Distribution' : 'Unit Beds'}
            subtitle="Occupied, available & maintenance"
            className="xl:col-span-4"
          >
            <div className="h-[270px] w-full">
              {departments.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center px-4 text-center text-xs text-[#5C6B77]">
                  <p className="font-medium text-[#10243A]">No departments found in Firestore yet.</p>
                </div>
              ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={departments} margin={{ top: 8, right: 6, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="2 4" stroke="#E2E5DF" vertical={false} />
                  <XAxis
                    dataKey="code"
                    tick={{ fontSize: 11, fill: '#4A5A67', fontFamily: 'IBM Plex Sans', fontWeight: 500 }}
                    stroke="#D9DDD6"
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#4A5A67', fontFamily: 'IBM Plex Sans', fontWeight: 500 }}
                    stroke="#D9DDD6"
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      fontSize: 11.5,
                      fontFamily: 'IBM Plex Sans',
                      borderColor: '#10243A',
                      borderRadius: 2,
                      boxShadow: 'none',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11, fontFamily: 'IBM Plex Sans', fontWeight: 600 }} />
                  <Bar dataKey="occupiedBeds" name="Occupied" stackId="a" fill="#10243A" animationDuration={620} />
                  <Bar dataKey="availableBeds" name="Available" stackId="a" fill="#168C83" animationDuration={700} />
                  <Bar dataKey="maintenanceBeds" name="Maint." stackId="a" fill="#C98924" animationDuration={760} />
                </BarChart>
              </ResponsiveContainer>
              )}
            </div>
          </SectionCard>
        </div>
      </RevealBlock>

      {/* Medical Staff Quick Workflow Bar */}
      {isMedicalStaff && (
        <RevealBlock>
          <div className="grid grid-cols-1 sm:grid-cols-3 border border-[#D9DDD6] rounded-[12px] bg-white overflow-hidden">
            {[
              {
                to: '/admissions',
                idx: 'A',
                title: 'Assigned Admissions',
                sub: 'Update admission or discharge status',
              },
              {
                to: '/beds',
                idx: 'B',
                title: 'Bed Availability',
                sub: 'Check open beds in your unit',
              },
              {
                to: '/alerts',
                idx: 'C',
                title: 'Report Resource Need',
                sub: 'Escalate supply or equipment requests',
              },
            ].map((q, i) => (
              <Link
                key={q.to}
                to={q.to}
                className={`group flex items-center justify-between gap-4 px-5 py-4 hover:bg-[#FAFAF7] ${i > 0 ? 'border-t sm:border-t-0 sm:border-l border-[#E1E4DE]' : ''
                  }`}
              >
                <div>
                  <span className="font-mono text-[10px] uppercase tracking-[0.09em] text-[#176B87]">
                    Action {q.idx}
                  </span>
                  <p className="mt-1 text-[13.5px] font-semibold text-[#10243A]">{q.title}</p>
                  <p className="text-[12px] text-[#63727E]">{q.sub}</p>
                </div>
                <ArrowRight className="h-4 w-4 text-[#707F8C] transition-transform group-hover:translate-x-1 group-hover:text-[#10243A]" />
              </Link>
            ))}
          </div>
        </RevealBlock>
      )}
    </div>
  );
};
