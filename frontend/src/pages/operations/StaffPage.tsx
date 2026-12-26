import React, { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { api } from '../../services/api';
import { fsListStaff, fsUpdateStaff } from '../../services/firestoreOps';
import { useAuth } from '../../context/AuthContext';
import { ALL_DEPARTMENTS, DEPARTMENT_NAMES, type StaffRecord } from '../../types';
import { CustomSelect } from '../../components/ui/CustomSelect';
import { EmptyState, ErrorState, LoadingState, SectionCard, StatusBadge } from '../../components/ui/Primitives';

const AVAILABILITY_OPTIONS = [
  { value: 'on_duty', label: 'On Duty' },
  { value: 'available', label: 'Available' },
  { value: 'off_duty', label: 'Off Duty' },
  { value: 'on_leave', label: 'On Leave' },
];

export const StaffPage: React.FC = () => {
  const { user, health } = useAuth();
  const isHospitalWide = user?.role === 'main_admin' || user?.role === 'resource_manager';
  const [staff, setStaff] = useState<StaffRecord[]>([]);
  const [deptFilter, setDeptFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      if (health?.firebaseAdminConfigured) {
        const qs = isHospitalWide && deptFilter ? `?department_id=${deptFilter}` : '';
        const res = await api.get<{ items: StaffRecord[] }>(`/staff${qs}`);
        setStaff(res.items);
      } else {
        setStaff(await fsListStaff(user, deptFilter));
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load staff directory.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [deptFilter, user?.uid, health?.firebaseAdminConfigured]);

  const updateAvailability = async (id: string, availability: string) => {
    try {
      if (health?.firebaseAdminConfigured) {
        await api.patch(`/staff/${id}`, { availability });
      } else {
        await fsUpdateStaff(id, { availability: availability as StaffRecord['availability'] });
      }
      await load();
    } catch (err: any) {
      setError(err?.message || 'Unable to update staff availability.');
    }
  };

  const filtered = staff.filter(
    (s) =>
      !search ||
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.designation.toLowerCase().includes(search.toLowerCase()) ||
      s.email.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <SectionCard
      title={isHospitalWide ? 'Hospital Staff Directory' : 'Department Staff Roster'}
      subtitle="Workforce availability, qualifications, and operational workload"
      action={
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-60 max-w-full">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#75889b]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search staff..."
              className="w-full h-10 pl-9 pr-3 text-xs"
            />
          </div>
          {isHospitalWide && (
            <CustomSelect
              value={deptFilter}
              onChange={setDeptFilter}
              options={[
                { value: '', label: 'All Departments' },
                ...ALL_DEPARTMENTS.map((d) => ({ value: d.id, label: d.name })),
              ]}
              className="w-56"
            />
          )}
        </div>
      }
    >
      {loading ? (
        <LoadingState message="Loading staff roster..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No staff profiles found"
          subtitle="Department Managers and Medical Staff added in User Management appear here."
        />
      ) : (
        <div className="overflow-x-auto -mx-5 px-5">
          <table className="w-full min-w-[840px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#E6EDF3] uppercase">
                <th className="pb-2.5 pr-4">Name &amp; Email</th>
                <th className="pb-2.5 pr-4">Designation</th>
                <th className="pb-2.5 pr-4">Department</th>
                <th className="pb-2.5 pr-4">Qualifications</th>
                <th className="pb-2.5 pr-4 text-right">Workload</th>
                <th className="pb-2.5 pr-4">Status</th>
                <th className="pb-2.5 text-right w-40">Availability</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {filtered.map((s) => (
                <tr key={s.id} className="hover:bg-[#F7FAFC]">
                  <td className="py-3 pr-4">
                    <p className="font-semibold text-[#132333]">{s.name}</p>
                    <p className="text-[11px] text-[#6B7C8D]">{s.email}</p>
                  </td>
                  <td className="py-3 pr-4">{s.designation}</td>
                  <td className="py-3 pr-4">{DEPARTMENT_NAMES[s.departmentId] || s.departmentId}</td>
                  <td className="py-3 pr-4 text-[#5C6E80]">
                    {s.qualifications.length > 0 ? s.qualifications.join(', ') : '—'}
                  </td>
                  <td className="py-3 pr-4 text-right tabular-nums">
                    <span className={s.workloadScore >= 80 ? 'font-semibold text-[#B84242]' : 'text-[#132333]'}>
                      {s.workloadScore}%
                    </span>
                  </td>
                  <td className="py-3 pr-4"><StatusBadge status={s.availability} /></td>
                  <td className="py-3 text-right w-40">
                    <CustomSelect
                      size="sm"
                      align="right"
                      value={s.availability}
                      onChange={(val) => updateAvailability(s.id, val)}
                      options={AVAILABILITY_OPTIONS}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SectionCard>
  );
};
