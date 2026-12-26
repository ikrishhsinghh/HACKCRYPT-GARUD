import React, { useEffect, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { api } from '../../services/api';
import {
  fsAssignBedToAdmission,
  fsCreateAdmission,
  fsListAdmissions,
  fsListBeds,
  fsUpdateAdmission,
  subscribeToDepartmentCollection,
} from '../../services/firestoreOps';
import { useAuth } from '../../context/AuthContext';
import { ALL_DEPARTMENTS, DEPARTMENT_NAMES, type AdmissionRecord, type BedRecord } from '../../types';
import { CustomSelect } from '../../components/ui/CustomSelect';
import { EmptyState, ErrorState, LoadingState, SectionCard, StatusBadge } from '../../components/ui/Primitives';

export const AdmissionsPage: React.FC = () => {
  const { user, health } = useAuth();
  const isHospitalWide = user?.role === 'main_admin' || user?.role === 'resource_manager';
  const [items, setItems] = useState<AdmissionRecord[]>([]);
  const [beds, setBeds] = useState<BedRecord[]>([]);
  const [deptFilter, setDeptFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('admitted');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const [newDept, setNewDept] = useState<string>(user?.departmentId || 'general_medicine');
  const [newBed, setNewBed] = useState('');
  const [newAcuity, setNewAcuity] = useState<'low' | 'moderate' | 'high' | 'critical'>('moderate');
  const [newSource, setNewSource] = useState<'emergency' | 'elective' | 'transfer' | 'walk_in'>('walk_in');
  const [newNotes, setNewNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = async (silent = false) => {
    if (!user) return;
    if (!silent) setLoading(true);
    setError(null);
    try {
      if (health?.firebaseAdminConfigured) {
        const qs = new URLSearchParams();
        if (isHospitalWide && deptFilter) qs.set('department_id', deptFilter);
        if (statusFilter) qs.set('status', statusFilter);
        qs.set('page_size', '100');
        const [admRes, bedRes] = await Promise.all([
          api.get<{ items: AdmissionRecord[] }>(`/admissions?${qs.toString()}`),
          api.get<{ items: BedRecord[] }>('/beds?status=available'),
        ]);
        setItems(admRes.items);
        setBeds(bedRes.items);
      } else {
        const [admList, bedList] = await Promise.all([
          fsListAdmissions(user, deptFilter, statusFilter),
          fsListBeds(user, '', 'available'),
        ]);
        setItems(admList);
        setBeds(bedList);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load admissions.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    if (!user || health?.firebaseAdminConfigured) return;
    const unsubAdm = subscribeToDepartmentCollection('admissions', user, () => {
      load(true);
    });
    const unsubBeds = subscribeToDepartmentCollection('beds', user, () => {
      load(true);
    });
    return () => {
      unsubAdm();
      unsubBeds();
    };
  }, [deptFilter, statusFilter, user?.uid, health?.firebaseAdminConfigured]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSubmitting(true);
    try {
      const payload = {
        departmentId: isHospitalWide ? newDept : user.departmentId || 'general_medicine',
        bedId: newBed || null,
        acuity: newAcuity,
        source: newSource,
        notes: newNotes,
      };
      if (health?.firebaseAdminConfigured) {
        await api.post('/admissions', payload);
      } else {
        await fsCreateAdmission(user, payload);
      }
      setShowCreate(false);
      setNewNotes('');
      setNewBed('');
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to record admission.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDischarge = async (adm: AdmissionRecord) => {
    try {
      if (health?.firebaseAdminConfigured) {
        await api.patch(`/admissions/${adm.id}`, { status: 'discharged' });
      } else {
        await fsUpdateAdmission(adm.id, { status: 'discharged' }, adm.bedId);
      }
      await load();
    } catch (err: any) {
      setError(err?.message || 'Unable to discharge case.');
    }
  };

  const filtered = items.filter(
    (a) =>
      !search ||
      a.caseCode.toLowerCase().includes(search.toLowerCase()) ||
      a.patientDisplayRef.toLowerCase().includes(search.toLowerCase()) ||
      a.assignedStaffName.toLowerCase().includes(search.toLowerCase())
  );

  const availableBedsForForm = beds.filter(
    (b) => b.departmentId === (isHospitalWide ? newDept : user?.departmentId)
  );

  return (
    <SectionCard
      title="Admissions Registry"
      subtitle="De-identified active and completed admissions linked to bed allocation"
      action={
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex h-10 items-center gap-1.5 rounded-[7px] bg-[#10243A] px-4 text-xs font-semibold text-white hover:bg-[#176B87]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{showCreate ? 'Close Form' : 'New Admission'}</span>
        </button>
      }
    >
      {showCreate && (
        <form onSubmit={handleCreate} className="ms-panel-in mb-6 rounded-lg border border-[#DCE4EC] bg-[#F7FAFC] p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {isHospitalWide && (
              <div>
                <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Department</label>
                <CustomSelect
                  value={newDept}
                  onChange={(v) => {
                    setNewDept(v);
                    setNewBed('');
                  }}
                  options={ALL_DEPARTMENTS.map((d) => ({ value: d.id, label: d.name }))}
                />
              </div>
            )}
            <div>
              <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Assign Bed (optional)</label>
              <CustomSelect
                value={newBed}
                onChange={setNewBed}
                options={[
                  { value: '', label: 'Unassigned' },
                  ...availableBedsForForm.map((b) => ({
                    value: b.id,
                    label: `${b.bedNumber}`,
                    sublabel: b.ward,
                  })),
                ]}
              />
            </div>
            <div>
              <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Acuity</label>
              <CustomSelect
                value={newAcuity}
                onChange={(v) => setNewAcuity(v as any)}
                options={[
                  { value: 'low', label: 'Low' },
                  { value: 'moderate', label: 'Moderate' },
                  { value: 'high', label: 'High' },
                  { value: 'critical', label: 'Critical' },
                ]}
              />
            </div>
            <div>
              <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Source</label>
              <CustomSelect
                value={newSource}
                onChange={(v) => setNewSource(v as any)}
                options={[
                  { value: 'walk_in', label: 'Walk-in' },
                  { value: 'emergency', label: 'Emergency' },
                  { value: 'elective', label: 'Elective' },
                  { value: 'transfer', label: 'Transfer' },
                ]}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
            <div className="md:col-span-3">
              <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Operational Notes</label>
              <input
                type="text"
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                placeholder="Optional admission notes (do not enter real patient names)"
                className="w-full h-10 px-3.5 text-[13px]"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="h-10 w-full rounded-[7px] bg-[#168C83] px-4 text-xs font-semibold text-white hover:bg-[#13756d]"
            >
              {submitting ? 'Saving...' : 'Create Case'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#75889b]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search case code or assigned staff..."
            className="w-full h-10 pl-9 pr-3.5 text-[13px]"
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
        <CustomSelect
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: 'admitted', label: 'Active (Admitted)' },
            { value: 'discharged', label: 'Discharged' },
            { value: '', label: 'All Statuses' },
          ]}
          className="w-48"
        />
      </div>

      {loading ? (
        <LoadingState message="Loading admissions..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => load()} />
      ) : filtered.length === 0 ? (
        <EmptyState title="No admission records found" />
      ) : (
        <div className="overflow-x-auto -mx-5 px-5">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#E6EDF3] uppercase">
                <th className="pb-2.5 pr-4">Case Ref</th>
                <th className="pb-2.5 pr-4">Department</th>
                <th className="pb-2.5 pr-4">Bed</th>
                <th className="pb-2.5 pr-4">Acuity</th>
                <th className="pb-2.5 pr-4">Source</th>
                <th className="pb-2.5 pr-4">Assigned Staff</th>
                <th className="pb-2.5 pr-4">Status</th>
                <th className="pb-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {filtered.map((a) => {
                const deptOpenBeds = beds.filter((b) => b.departmentId === a.departmentId);
                return (
                  <tr key={a.id} className="hover:bg-[#F7FAFC]">
                    <td className="py-3 pr-4">
                      <p className="font-mono font-semibold text-[#10243A]">{a.caseCode}</p>
                      <p className="text-[11px] text-[#6B7C8D]">{a.patientDisplayRef}</p>
                    </td>
                    <td className="py-3 pr-4">{DEPARTMENT_NAMES[a.departmentId] || a.departmentId}</td>
                    <td className="py-3 pr-4 w-40">
                      {a.bedNumber ? (
                        <span className="font-mono text-[12px] font-semibold text-[#10243A]">
                          {a.bedNumber}
                        </span>
                      ) : a.status === 'admitted' && deptOpenBeds.length > 0 ? (
                        <CustomSelect
                          size="sm"
                          value=""
                          placeholder="Assign bed"
                          onChange={async (bedId) => {
                            const bedObj = deptOpenBeds.find((b) => b.id === bedId);
                            if (!bedObj) return;
                            await fsAssignBedToAdmission(a.id, bedObj, a.bedId);
                            await load();
                          }}
                          options={deptOpenBeds.map((b) => ({
                            value: b.id,
                            label: b.bedNumber,
                            sublabel: b.ward,
                          }))}
                        />
                      ) : (
                        <span className="text-[#7B8C9D]">Unassigned</span>
                      )}
                    </td>
                    <td className="py-3 pr-4"><StatusBadge status={a.acuity} /></td>
                    <td className="py-3 pr-4 capitalize">{a.source.replace('_', ' ')}</td>
                    <td className="py-3 pr-4">{a.assignedStaffName}</td>
                    <td className="py-3 pr-4"><StatusBadge status={a.status} /></td>
                    <td className="py-3 text-right">
                      {a.status === 'admitted' ? (
                        <button
                          type="button"
                          onClick={() => handleDischarge(a)}
                          className="rounded-[6px] border border-[#C7D3DF] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#10243A] hover:border-[#176B87] hover:text-[#176B87]"
                        >
                          Discharge
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#7B8C9D]">Completed</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </SectionCard>
  );
};
