import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { api } from '../../services/api';
import { fsGetReportsSummary } from '../../services/firestoreOps';
import { useAuth } from '../../context/AuthContext';
import { ErrorState, KpiCard, LoadingState, SectionCard, StatusBadge } from '../../components/ui/Primitives';

export const ReportsPage: React.FC = () => {
  const { user, health } = useAuth();
  const [report, setReport] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      if (health?.firebaseAdminConfigured) {
        const res = await api.get('/reports');
        setReport(res);
      } else {
        setReport(await fsGetReportsSummary(user));
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load reports.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [user?.uid, health?.firebaseAdminConfigured]);

  const csvCell = (val: unknown): string => {
    const str = String(val ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const exportCsv = () => {
    if (!report) return;
    const rows = [
      ['Department', 'Total Beds', 'Occupied', 'Available', 'Occupancy %', 'Active Admissions', 'Staff On Duty', 'Open Alerts'],
      ...report.departmentPerformance.map((d: any) => [
        d.name,
        d.totalBeds,
        d.occupiedBeds,
        d.availableBeds,
        d.occupancyPct,
        d.activeAdmissions,
        d.staffOnDuty,
        d.openAlertsCount,
      ]),
    ];
    const csv = rows.map((r) => r.map(csvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `medsync-operational-report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <LoadingState message="Compiling operational report..." />;
  if (error || !report) return <ErrorState message={error || 'Report unavailable.'} onRetry={load} />;

  const s = report.summary;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E9EEF2] bg-white px-5 py-4">
        <div>
          <h2 className="text-base font-semibold text-[#182B3A]">Operational Reports &amp; Exports</h2>
          <p className="text-xs text-[#687887] mt-0.5">
            De-identified department utilization, staffing, inventory, and equipment performance summary.
          </p>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#10243A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#176B87]"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Export CSV</span>
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Total Beds Occupied" value={`${s.occupiedBeds}/${s.totalBeds}`} accent="blue" />
        <KpiCard label="Active / Discharged" value={`${s.activeAdmissions} / ${s.discharges}`} accent="teal" />
        <KpiCard label="Critical Inventory" value={s.criticalInventory} accent={s.criticalInventory > 0 ? 'critical' : 'success'} />
        <KpiCard label="Shift Conflicts" value={s.shiftConflicts} accent={s.shiftConflicts > 0 ? 'warning' : 'success'} />
      </div>

      <SectionCard title="Department Performance Breakdown">
        <div className="overflow-x-auto -mx-5 px-5">
          <table className="w-full min-w-[700px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#E9EEF2] text-[11px] uppercase text-[#687887]">
                <th className="pb-2 pr-3">Department</th>
                <th className="pb-2 pr-3 text-right">Beds (Occ/Total)</th>
                <th className="pb-2 pr-3 text-right">Occupancy</th>
                <th className="pb-2 pr-3 text-right">Active Adm.</th>
                <th className="pb-2 pr-3 text-right">Staff On Duty</th>
                <th className="pb-2 pr-3 text-right">Equipment Down</th>
                <th className="pb-2 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EEF2]">
              {report.departmentPerformance.map((d: any) => (
                <tr key={d.departmentId}>
                  <td className="py-2.5 pr-3 font-semibold text-[#182B3A]">{d.name}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{d.occupiedBeds}/{d.totalBeds}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums font-semibold">{d.occupancyPct}%</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{d.activeAdmissions}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{d.staffOnDuty}/{d.totalStaff}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{d.equipmentUnavailable}</td>
                  <td className="py-2.5 text-right">
                    <StatusBadge status={d.occupancyPct >= 90 ? 'critical' : d.occupancyPct >= 80 ? 'warning' : 'normal'} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
};
