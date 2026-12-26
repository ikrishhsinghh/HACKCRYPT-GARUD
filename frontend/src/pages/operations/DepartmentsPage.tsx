import React, { useEffect, useState } from 'react';
import { api } from '../../services/api';
import { fsListDepartments } from '../../services/firestoreOps';
import { useAuth } from '../../context/AuthContext';
import type { DepartmentSnapshot } from '../../types';
import { ErrorState, LoadingState, StatusBadge } from '../../components/ui/Primitives';

export const DepartmentsPage: React.FC = () => {
  const { user, health } = useAuth();
  const [departments, setDepartments] = useState<DepartmentSnapshot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      if (health?.firebaseAdminConfigured) {
        const res = await api.get<{ items: DepartmentSnapshot[] }>('/departments');
        setDepartments(res.items);
      } else {
        const items = await fsListDepartments(user);
        setDepartments(items);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load departments.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [user?.uid, health?.firebaseAdminConfigured]);

  if (loading) return <LoadingState message="Loading department registry..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  const isHospitalWide = user?.role === 'main_admin' || user?.role === 'resource_manager';

  return (
    <div className="space-y-7">
      <div className="border-b border-[#10243A] pb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#5C6B77]">
            {isHospitalWide ? 'Institutional Directory · 06 Units' : 'Assigned Hospital Unit'}
          </p>
          <h2 className="font-display mt-1 text-[26px] font-bold leading-tight text-[#10243A]">
            {isHospitalWide ? 'Hospital Departments' : 'My Assigned Department'}
          </h2>
        </div>
        <p className="text-[12.5px] text-[#5C6B77] max-w-md sm:text-right">
          Live capacity, staffing readiness, equipment posture, and open alerts across authorized units.
        </p>
      </div>

      {/* Architectural Blueprint Unit Grid */}
      <div
        className={`grid grid-cols-1 ${
          departments.length > 1 ? 'md:grid-cols-2 xl:grid-cols-3' : ''
        } gap-5`}
      >
        {departments.map((d, idx) => (
          <article
            key={d.departmentId}
            style={{ ['--ms-delay' as any]: `${idx * 55}ms` }}
            className="ms-stagger ms-card-interactive relative overflow-hidden border border-[#D9DDD6] rounded-[12px] bg-white p-5 flex flex-col justify-between"
          >
            {/* Subtle typographic unit watermark */}
            <span
              aria-hidden="true"
              className="pointer-events-none select-none absolute -right-1 -top-2 font-display text-[64px] font-bold leading-none tracking-[-0.04em] text-[#10243A]/[0.05]"
            >
              {d.code}
            </span>

            <div>
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#176B87]">
                    {d.code} · {d.floor}
                  </p>
                  <h3 className="font-display mt-1 text-[19px] font-bold leading-tight text-[#10243A]">
                    {d.name}
                  </h3>
                </div>
                <StatusBadge
                  status={d.occupancyPct >= 90 ? 'critical' : d.occupancyPct >= 80 ? 'warning' : 'normal'}
                />
              </div>

              {/* Razor Occupancy Meter */}
              <div className="relative z-10 mt-5">
                <div className="flex items-baseline justify-between mb-1.5">
                  <span className="font-mono text-[10px] uppercase tracking-[0.07em] text-[#63727E]">
                    Bed Occupancy
                  </span>
                  <span className="font-mono text-[12px] font-semibold tabular-nums text-[#10243A]">
                    {d.occupancyPct}% · {d.occupiedBeds}/{d.usableBeds}
                  </span>
                </div>
                <div className="h-[4px] w-full bg-[#E8EAE4] overflow-hidden">
                  <div
                    className={`ms-bar-grow h-full ${
                      d.occupancyPct >= 90
                        ? 'bg-[#A93636]'
                        : d.occupancyPct >= 80
                          ? 'bg-[#A96E18]'
                          : 'bg-[#10243A]'
                    }`}
                    style={{
                      width: `${Math.min(100, d.occupancyPct)}%`,
                      ['--ms-delay' as any]: `${130 + idx * 55}ms`,
                    }}
                  />
                </div>
              </div>

              {/* Flush Hairline 2x2 Metrics */}
              <div className="mt-5 grid grid-cols-2 border-t border-b border-[#E3E6E0]">
                <div className="py-3 pr-3 border-r border-b border-[#E3E6E0]">
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.07em] text-[#707F8C]">
                    Available Beds
                  </p>
                  <p className="mt-1 font-display text-[23px] font-bold tabular-nums text-[#10243A]">
                    {d.availableBeds}
                  </p>
                </div>
                <div className="py-3 pl-4 border-b border-[#E3E6E0]">
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.07em] text-[#707F8C]">
                    Active Adm.
                  </p>
                  <p className="mt-1 font-display text-[23px] font-bold tabular-nums text-[#10243A]">
                    {d.activeAdmissions}
                  </p>
                </div>
                <div className="py-3 pr-3 border-r border-[#E3E6E0]">
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.07em] text-[#707F8C]">
                    Staff On Duty
                  </p>
                  <p className="mt-1 font-display text-[23px] font-bold tabular-nums text-[#10243A]">
                    {d.staffOnDuty}/{d.totalStaff}
                  </p>
                </div>
                <div className="py-3 pl-4">
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.07em] text-[#707F8C]">
                    Equipment Ready
                  </p>
                  <p className="mt-1 font-display text-[23px] font-bold tabular-nums text-[#10243A]">
                    {d.equipmentAvailable}/{d.equipmentTotal}
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between text-[12px] text-[#5C6B77]">
              <span className="truncate pr-2">
                Lead <strong className="font-semibold text-[#10243A]">{d.headName}</strong>
              </span>
              <span className="font-mono text-[10.5px] uppercase tracking-[0.05em] whitespace-nowrap">
                {d.openAlertsCount} Alert{d.openAlertsCount === 1 ? '' : 's'}
              </span>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
};
