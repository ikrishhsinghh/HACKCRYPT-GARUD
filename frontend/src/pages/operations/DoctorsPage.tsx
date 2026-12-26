import React, { useEffect, useState } from 'react';
import { Clock, Plus, Search, Stethoscope } from 'lucide-react';
import {
  addDoctorToDirectory,
  loadRegisteredPersonnel,
  updateDoctorPermanentTiming,
  type RegisteredPerson,
} from '../../services/personnel';
import { useAuth } from '../../context/AuthContext';
import { ALL_DEPARTMENTS, DEPARTMENT_NAMES } from '../../types';
import { CustomSelect } from '../../components/ui/CustomSelect';
import { EmptyState, ErrorState, KpiCard, LoadingState, SectionCard, StatusBadge } from '../../components/ui/Primitives';

export const DoctorsPage: React.FC = () => {
  const { user } = useAuth();
  const isHospitalWide = user?.role === 'main_admin' || user?.role === 'resource_manager';
  const canEdit = isHospitalWide;

  const [doctors, setDoctors] = useState<RegisteredPerson[]>([]);
  const [deptFilter, setDeptFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newDept, setNewDept] = useState('general_medicine');
  const [newDesignation, setNewDesignation] = useState('');
  const [newTiming, setNewTiming] = useState('09:00 AM – 05:00 PM');
  const [newDays, setNewDays] = useState('Mon – Sat');

  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [editTiming, setEditTiming] = useState('');
  const [editDays, setEditDays] = useState('');
  const [editAvail, setEditAvail] = useState('available');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const everyone = await loadRegisteredPersonnel(user);
      setDoctors(everyone.filter((p) => p.isDoctor));
    } catch (err: any) {
      setError(err?.message || 'Unable to load doctors directory.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [user?.uid]);

  const startEdit = (d: RegisteredPerson) => {
    setEditingUid(d.uid);
    setEditTiming(d.permanentTiming);
    setEditDays(d.workingDays);
    setEditAvail(d.availability);
  };

  const saveEdit = async (doctor: RegisteredPerson) => {
    setSaving(true);
    setError(null);
    try {
      await updateDoctorPermanentTiming(doctor, editTiming, editDays, editAvail);
      setEditingUid(null);
      await load();
    } catch (err: any) {
      setError(err?.message || 'Unable to save doctor timing.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await addDoctorToDirectory({
        name: newName,
        email: newEmail,
        departmentId: newDept,
        designation: newDesignation,
        permanentTiming: newTiming,
        workingDays: newDays,
      });
      setNewName('');
      setNewEmail('');
      setNewDesignation('');
      setShowAdd(false);
      await load();
    } catch (err: any) {
      setError(err?.message || 'Unable to add doctor.');
    } finally {
      setSaving(false);
    }
  };

  const filtered = doctors.filter((d) => {
    const matchDept = !isHospitalWide || !deptFilter || d.departmentId === deptFilter;
    const q = search.trim().toLowerCase();
    const matchSearch =
      !q ||
      d.name.toLowerCase().includes(q) ||
      d.email.toLowerCase().includes(q) ||
      d.designation.toLowerCase().includes(q);
    return matchDept && matchSearch;
  });

  const deptCount = new Set(doctors.map((d) => d.departmentId).filter(Boolean)).size;
  const leadsCount = doctors.filter((d) => d.designation.toLowerCase().includes('department lead')).length;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard
          label={isHospitalWide ? 'Total Doctors' : 'Department Doctors'}
          value={doctors.length}
          subtext={`${leadsCount} department lead(s)`}
          accent="navy"
          icon={<Stethoscope className="h-4 w-4" />}
        />
        <KpiCard
          label="Departments Covered"
          value={isHospitalWide ? deptCount : doctors.length > 0 ? 1 : 0}
          accent="teal"
        />
        <KpiCard
          label="Schedule Model"
          value="Permanent"
          subtext="Fixed duty timings (no rotating shifts)"
          accent="blue"
          icon={<Clock className="h-4 w-4" />}
        />
      </div>

      <SectionCard
        title={isHospitalWide ? 'Hospital Doctors Directory' : `${DEPARTMENT_NAMES[user?.departmentId || ''] || 'Department'} Doctors`}
        subtitle={
          isHospitalWide
            ? 'Department leads and specialist doctors across all 6 units with permanent duty timings.'
            : 'Department lead and specialist doctors assigned to your department.'
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-60 max-w-full">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#75889b]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search doctor or specialty..."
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
            {canEdit && (
              <button
                type="button"
                onClick={() => setShowAdd((v) => !v)}
                className="inline-flex h-10 items-center gap-1.5 rounded-[7px] bg-[#10243A] px-4 text-xs font-semibold text-white hover:bg-[#176B87]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{showAdd ? 'Close Form' : 'Add Doctor'}</span>
              </button>
            )}
          </div>
        }
      >
        {showAdd && (
          <form onSubmit={handleAddDoctor} className="ms-panel-in mb-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 rounded-lg border border-[#DCE4EC] bg-[#F7FAFC] p-5">
            <div>
              <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Doctor Name</label>
              <input required type="text" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Dr. Sameer Patel" className="w-full h-10 px-3.5 text-[13px]" />
            </div>
            <div>
              <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Official Email</label>
              <input required type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="doctor@blountmemorial.org" className="w-full h-10 px-3.5 text-[13px]" />
            </div>
            <div>
              <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Department</label>
              <CustomSelect
                value={newDept}
                onChange={setNewDept}
                options={ALL_DEPARTMENTS.map((d) => ({ value: d.id, label: d.name }))}
              />
            </div>
            <div>
              <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Specialty / Designation</label>
              <input required type="text" value={newDesignation} onChange={(e) => setNewDesignation(e.target.value)} placeholder="e.g. Senior Consultant" className="w-full h-10 px-3.5 text-[13px]" />
            </div>
            <div>
              <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Permanent Timing</label>
              <input required type="text" value={newTiming} onChange={(e) => setNewTiming(e.target.value)} placeholder="09:00 AM – 05:00 PM" className="w-full h-10 px-3.5 text-[13px]" />
            </div>
            <div className="grid grid-cols-5 gap-2.5 items-end">
              <div className="col-span-3">
                <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Working Days</label>
                <input required type="text" value={newDays} onChange={(e) => setNewDays(e.target.value)} placeholder="Mon – Sat" className="w-full h-10 px-3.5 text-[13px]" />
              </div>
              <button type="submit" disabled={saving} className="col-span-2 h-10 rounded-[7px] bg-[#168C83] px-4 text-xs font-semibold text-white hover:bg-[#13756d]">Save</button>
            </div>
          </form>
        )}

        {loading ? (
          <LoadingState message="Loading doctors directory..." />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : filtered.length === 0 ? (
          <EmptyState title="No doctors match the selected filters" />
        ) : (
          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#E9EEF2] text-[11px] font-semibold uppercase tracking-wide text-[#687887]">
                  <th className="pb-2.5 pr-3">Doctor</th>
                  <th className="pb-2.5 pr-3">Specialty / Designation</th>
                  <th className="pb-2.5 pr-3">Department</th>
                  <th className="pb-2.5 pr-3">Permanent Timing</th>
                  <th className="pb-2.5 pr-3">Working Days</th>
                  <th className="pb-2.5 pr-3">Status</th>
                  {canEdit && <th className="pb-2.5 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EEF2]">
                {filtered.map((d) => {
                  const isEditing = editingUid === d.uid;
                  const isLead = d.designation.toLowerCase().includes('department lead');
                  return (
                    <tr key={d.uid} className="hover:bg-[#F4F7FA]/70">
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-2">
                          <p className="font-semibold text-[#182B3A]">{d.name}</p>
                          {isLead && (
                            <span className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#176B87]">
                              Lead
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#687887]">{d.email}</p>
                      </td>
                      <td className="py-3 pr-3">{d.designation}</td>
                      <td className="py-3 pr-3">
                        {d.departmentId ? DEPARTMENT_NAMES[d.departmentId] || d.departmentId : 'Hospital-Wide'}
                      </td>
                      <td className="py-3 pr-3">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editTiming}
                            onChange={(e) => setEditTiming(e.target.value)}
                            className="h-9 w-52 px-3 text-xs"
                          />
                        ) : (
                          <span className="text-[12px] font-medium text-[#132333] whitespace-nowrap">
                            {d.permanentTiming}
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editDays}
                            onChange={(e) => setEditDays(e.target.value)}
                            className="h-9 w-36 px-3 text-xs"
                          />
                        ) : (
                          <span className="text-[#182B3A] whitespace-nowrap">{d.workingDays}</span>
                        )}
                      </td>
                      <td className="py-3 pr-3 w-36">
                        {isEditing ? (
                          <CustomSelect
                            size="sm"
                            value={editAvail}
                            onChange={setEditAvail}
                            options={[
                              { value: 'on_duty', label: 'On Duty' },
                              { value: 'available', label: 'Available' },
                              { value: 'off_duty', label: 'Off Duty' },
                              { value: 'on_leave', label: 'On Leave' },
                            ]}
                          />
                        ) : (
                          <StatusBadge status={d.availability} />
                        )}
                      </td>
                      {canEdit && (
                        <td className="py-3 text-right whitespace-nowrap">
                          {isEditing ? (
                            <div className="inline-flex gap-1.5">
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => saveEdit(d)}
                                className="rounded bg-[#168C83] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#13756d]"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingUid(null)}
                                className="rounded border border-[#CFD9E3] bg-white px-2.5 py-1 text-[11px] text-[#687887]"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => startEdit(d)}
                              className="rounded-[6px] border border-[#C7D3DF] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#10243A] hover:border-[#176B87] hover:text-[#176B87]"
                            >
                              Edit Timing
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
};
