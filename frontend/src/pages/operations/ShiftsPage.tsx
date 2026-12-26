import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Moon, Pencil, Plus, Sun, Sunset, X } from 'lucide-react';
import { fsListShifts, subscribeToShifts } from '../../services/firestoreOps';
import {
  createStaffShiftInFirestore,
  loadRegisteredPersonnel,
  updateStaffShiftInFirestore,
  type RegisteredPerson,
} from '../../services/personnel';
import { useAuth } from '../../context/AuthContext';
import { ALL_DEPARTMENTS, DEPARTMENT_NAMES, type ShiftRecord } from '../../types';
import { CustomSelect } from '../../components/ui/CustomSelect';
import { CustomDatePicker } from '../../components/ui/CustomDatePicker';
import { EmptyState, ErrorState, LoadingState, SectionCard, StatusBadge } from '../../components/ui/Primitives';

const SHIFT_PRESETS: Record<ShiftRecord['shiftType'], { start: string; end: string }> = {
  morning: { start: '07:00', end: '15:00' },
  evening: { start: '15:00', end: '23:00' },
  night: { start: '23:00', end: '07:00' },
};

const SHIFT_WINDOWS: {
  id: ShiftRecord['shiftType'];
  label: string;
  time: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'morning', label: 'Morning', time: '07:00 – 15:00', icon: Sun },
  { id: 'evening', label: 'Evening', time: '15:00 – 23:00', icon: Sunset },
  { id: 'night', label: 'Night', time: '23:00 – 07:00', icon: Moon },
];

const SHIFT_STATUS_OPTIONS: {
  value: ShiftRecord['status'];
  label: string;
  activeCls: string;
}[] = [
  { value: 'scheduled', label: 'Scheduled', activeCls: 'bg-[#176B87] border-[#176B87] text-white' },
  { value: 'active', label: 'Active', activeCls: 'bg-[#168C83] border-[#168C83] text-white' },
  { value: 'completed', label: 'Completed', activeCls: 'bg-[#256B52] border-[#256B52] text-white' },
  { value: 'conflict', label: 'Conflict', activeCls: 'bg-[#A93636] border-[#A93636] text-white' },
  { value: 'cancelled', label: 'Cancelled', activeCls: 'bg-[#5C6B77] border-[#5C6B77] text-white' },
];

export const ShiftsPage: React.FC = () => {
  const { user } = useAuth();
  const isHospitalWide = user?.role === 'main_admin' || user?.role === 'resource_manager';
  const canSchedule = user?.role !== 'medical_staff';
  const canEditShifts = isHospitalWide;

  const [shifts, setShifts] = useState<ShiftRecord[]>([]);
  const [personnel, setPersonnel] = useState<RegisteredPerson[]>([]);
  const [deptFilter, setDeptFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showAdd, setShowAdd] = useState(false);
  const [selectedUid, setSelectedUid] = useState('');
  const [shiftDate, setShiftDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [shiftType, setShiftType] = useState<ShiftRecord['shiftType']>('morning');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Edit Shift state (Main Admin & Resource Manager only)
  const [editingShift, setEditingShift] = useState<ShiftRecord | null>(null);
  const [editDept, setEditDept] = useState<string>('general_medicine');
  const [editDate, setEditDate] = useState('');
  const [editShiftType, setEditShiftType] = useState<ShiftRecord['shiftType']>('morning');
  const [editStatus, setEditStatus] = useState<ShiftRecord['status']>('scheduled');
  const [editNotes, setEditNotes] = useState('');
  const [updatingShift, setUpdatingShift] = useState(false);

  const openEdit = (s: ShiftRecord) => {
    setEditingShift(s);
    setEditDept(s.departmentId || 'general_medicine');
    setEditDate(s.date || new Date().toISOString().slice(0, 10));
    setEditShiftType(s.shiftType || 'morning');
    setEditStatus(s.status || 'scheduled');
    setEditNotes(s.notes || '');
    setError(null);
  };

  const saveEditShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingShift) return;
    setUpdatingShift(true);
    setError(null);
    try {
      const preset = SHIFT_PRESETS[editShiftType];
      await updateStaffShiftInFirestore(editingShift.id, {
        departmentId: editDept,
        date: editDate,
        shiftType: editShiftType,
        startTime: preset.start,
        endTime: preset.end,
        status: editStatus,
        notes: editNotes,
      });
      setEditingShift(null);
      await load(true);
    } catch (err: any) {
      setError(err?.message || 'Unable to update shift.');
    } finally {
      setUpdatingShift(false);
    }
  };

  const load = async (silent = false) => {
    if (!user) return;
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [shiftList, allRegistered] = await Promise.all([
        fsListShifts(user, deptFilter),
        loadRegisteredPersonnel(user),
      ]);
      // Show all authorized Firestore shifts (never drop valid shifts on cross-profile reads)
      setShifts(shiftList);
      setPersonnel(allRegistered);
    } catch (err: any) {
      setError(err?.message || 'Unable to load shift schedules.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    if (!user) return;
    const unsub = subscribeToShifts(user, () => load(true));
    return () => unsub();
  }, [deptFilter, user?.uid]);

  useEffect(() => {
    if (!editingShift) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditingShift(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editingShift]);

  const deptMatches = (p: RegisteredPerson) =>
    !isHospitalWide || !deptFilter || p.departmentId === deptFilter;

  const staffOnly = personnel.filter(
    (p) => !p.isDoctor && p.role !== 'main_admin' && deptMatches(p)
  );
  const doctorsOnly = personnel.filter((p) => p.isDoctor && deptMatches(p));

  const assignShift = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = staffOnly.find((s) => s.uid === selectedUid);
    if (!target) {
      setError('Select a registered staff member (doctors follow permanent timings without rotating shifts).');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const preset = SHIFT_PRESETS[shiftType];
      const existingSameDay = shifts.some(
        (s) => s.staffUid === target.uid && s.date === shiftDate
      );
      await createStaffShiftInFirestore({
        staffUid: target.uid,
        staffName: target.name,
        departmentId: target.departmentId || user?.departmentId || 'general_medicine',
        date: shiftDate,
        shiftType,
        startTime: preset.start,
        endTime: preset.end,
        notes,
        existingSameDay,
      });
      setNotes('');
      setShowAdd(false);
      await load();
    } catch (err: any) {
      setError(err?.message || 'Unable to assign shift.');
    } finally {
      setSaving(false);
    }
  };

  const conflicts = shifts.filter((s) => s.status === 'conflict').length;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-lg border border-[#E9EEF2] bg-white px-4 py-3">
          <p className="text-[11px] font-medium text-[#687887]">Registered Staff</p>
          <p className="text-xl font-semibold tabular-nums text-[#182B3A] mt-0.5">{staffOnly.length}</p>
        </div>
        <div className="rounded-lg border border-[#E9EEF2] bg-white px-4 py-3">
          <p className="text-[11px] font-medium text-[#687887]">Doctors (Permanent Timing)</p>
          <p className="text-xl font-semibold tabular-nums text-[#176B87] mt-0.5">{doctorsOnly.length}</p>
        </div>
        <div className="rounded-lg border border-[#E9EEF2] bg-white px-4 py-3">
          <p className="text-[11px] font-medium text-[#687887]">Scheduled Shifts</p>
          <p className="text-xl font-semibold tabular-nums text-[#168C83] mt-0.5">{shifts.length}</p>
        </div>
        <div className="rounded-lg border border-[#E9EEF2] bg-white px-4 py-3">
          <p className="text-[11px] font-medium text-[#687887]">Flagged Conflicts</p>
          <p className={`text-xl font-semibold tabular-nums mt-0.5 ${conflicts > 0 ? 'text-[#C64C4C]' : 'text-[#34856B]'}`}>
            {conflicts}
          </p>
        </div>
      </div>

      {/* Staff Rotating Shifts */}
      <SectionCard
        title={user?.role === 'medical_staff' ? 'My Shift Schedule' : 'Registered Staff Shift Schedule'}
        subtitle="Only registered non-doctor personnel are eligible for rotating shift assignments"
        action={
          <div className="flex flex-wrap items-center gap-2">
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
            {canSchedule && staffOnly.length > 0 && (
              <button
                type="button"
                onClick={() => setShowAdd((v) => !v)}
                className="inline-flex h-10 items-center gap-1.5 rounded-[7px] bg-[#10243A] px-4 text-xs font-semibold text-white hover:bg-[#176B87]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Assign Shift</span>
              </button>
            )}
          </div>
        }
      >
        {showAdd && (
          <form onSubmit={assignShift} className="ms-panel-in mb-6 space-y-4 rounded-lg border border-[#DCE4EC] bg-[#F7FAFC] p-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Registered Staff Member</label>
                <CustomSelect
                  value={selectedUid}
                  onChange={setSelectedUid}
                  placeholder="Select staff member..."
                  options={staffOnly.map((s) => ({
                    value: s.uid,
                    label: s.name,
                    sublabel: s.departmentId ? DEPARTMENT_NAMES[s.departmentId] || s.departmentId : 'Hospital-Wide',
                  }))}
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Date</label>
                <CustomDatePicker value={shiftDate} onChange={setShiftDate} ariaLabel="Shift date" />
              </div>
              <div>
                <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Shift Window</label>
                <CustomSelect
                  value={shiftType}
                  onChange={(v) => setShiftType(v as ShiftRecord['shiftType'])}
                  options={[
                    { value: 'morning', label: 'Morning (07:00 – 15:00)' },
                    { value: 'evening', label: 'Evening (15:00 – 23:00)' },
                    { value: 'night', label: 'Night (23:00 – 07:00)' },
                  ]}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
              <div className="md:col-span-3">
                <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Handover Notes</label>
                <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional shift handover note" className="w-full h-10 px-3.5 text-[13px]" />
              </div>
              <button type="submit" disabled={saving} className="w-full h-10 rounded-[7px] bg-[#168C83] px-4 text-xs font-semibold text-white hover:bg-[#13756d]">
                {saving ? 'Saving...' : 'Save Shift'}
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : shifts.length === 0 ? (
          staffOnly.length > 0 ? (
            <div className="overflow-x-auto -mx-5 px-5">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E9EEF2] text-[11px] font-semibold uppercase tracking-wide text-[#687887]">
                    <th className="pb-2.5 pr-3">Registered Staff</th>
                    <th className="pb-2.5 pr-3">Designation</th>
                    <th className="pb-2.5 pr-3">Department</th>
                    <th className="pb-2.5 pr-3">Shift Status</th>
                    {canSchedule && <th className="pb-2.5 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9EEF2]">
                  {staffOnly.map((s) => (
                    <tr key={s.uid} className="hover:bg-[#F4F7FA]/70">
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold text-[#182B3A]">{s.name}</p>
                        <p className="text-[11px] text-[#687887]">{s.email}</p>
                      </td>
                      <td className="py-2.5 pr-3">{s.designation}</td>
                      <td className="py-2.5 pr-3">{s.departmentId ? DEPARTMENT_NAMES[s.departmentId] || s.departmentId : 'Hospital-Wide'}</td>
                      <td className="py-2.5 pr-3"><StatusBadge status="available" /></td>
                      {canSchedule && (
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedUid(s.uid);
                              setShowAdd(true);
                            }}
                            className="rounded-[6px] border border-[#C7D3DF] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#10243A] hover:border-[#176B87] hover:text-[#176B87]"
                          >
                            Assign Shift
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              title="No shifts scheduled yet"
              subtitle="Add staff accounts in User Management to assign rotating shifts here."
            />
          )
        ) : (
          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#E9EEF2] text-[11px] font-semibold uppercase tracking-wide text-[#687887]">
                  <th className="pb-2.5 pr-3">Date</th>
                  <th className="pb-2.5 pr-3">Staff Member</th>
                  <th className="pb-2.5 pr-3">Department</th>
                  <th className="pb-2.5 pr-3">Shift Window</th>
                  <th className="pb-2.5 pr-3">Status</th>
                  <th className="pb-2.5 pr-3">Notes</th>
                  {canEditShifts && <th className="pb-2.5 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EEF2]">
                {shifts.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F4F7FA]/70">
                    <td className="py-2.5 pr-3 tabular-nums font-medium">{s.date}</td>
                    <td className="py-2.5 pr-3 font-medium text-[#182B3A]">{s.staffName}</td>
                    <td className="py-2.5 pr-3">{DEPARTMENT_NAMES[s.departmentId] || s.departmentId}</td>
                    <td className="py-2.5 pr-3 capitalize tabular-nums">
                      {s.shiftType} ({s.startTime}–{s.endTime})
                    </td>
                    <td className="py-2.5 pr-3"><StatusBadge status={s.status} /></td>
                    <td className="py-2.5 pr-3 text-[#687887]">{s.notes || '—'}</td>
                    {canEditShifts && (
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          className="inline-flex items-center gap-1.5 rounded-[5px] border border-[#C5CCC6] bg-white px-2.5 py-1 text-[11.5px] font-semibold text-[#10243A] hover:border-[#176B87] hover:text-[#176B87]"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>Edit</span>
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {/* Doctors Listed Separately With Permanent Timing (NO Shifts) */}
      <SectionCard
        title="Registered Doctors — Permanent Duty Timings"
        subtitle="Doctors maintain fixed schedules and are excluded from rotating shift assignments"
      >
        {doctorsOnly.length === 0 ? (
          <EmptyState
            title="No registered doctors found"
            subtitle="Registered doctor accounts appear here automatically with their permanent duty timings."
          />
        ) : (
          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#E9EEF2] text-[11px] font-semibold uppercase tracking-wide text-[#687887]">
                  <th className="pb-2.5 pr-3">Doctor</th>
                  <th className="pb-2.5 pr-3">Designation</th>
                  <th className="pb-2.5 pr-3">Department</th>
                  <th className="pb-2.5 pr-3">Permanent Timing</th>
                  <th className="pb-2.5 pr-3">Working Days</th>
                  <th className="pb-2.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EEF2]">
                {doctorsOnly.map((d) => (
                  <tr key={d.uid} className="hover:bg-[#F4F7FA]/70">
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-[#182B3A]">{d.name}</p>
                      <p className="text-[11px] text-[#687887]">{d.email}</p>
                    </td>
                    <td className="py-2.5 pr-3">{d.designation}</td>
                    <td className="py-2.5 pr-3">{d.departmentId ? DEPARTMENT_NAMES[d.departmentId] || d.departmentId : 'Hospital-Wide'}</td>
                    <td className="py-2.5 pr-3">
                      <span className="text-[12px] font-medium text-[#132333] whitespace-nowrap">
                        {d.permanentTiming}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3">{d.workingDays}</td>
                    <td className="py-2.5 text-right"><StatusBadge status={d.availability} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {/* Edit Shift Modal — Portaled to body so it centers cleanly over the full viewport */}
      {canEditShifts &&
        editingShift &&
        createPortal(
          <div
            className="fixed inset-0 z-[9990] flex items-center justify-center p-4 sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-label="Edit Shift Assignment"
          >
            <div
              className="ms-backdrop-in fixed inset-0 bg-[#0B1928]/65 backdrop-blur-[2px]"
              onClick={() => setEditingShift(null)}
            />
            <form
              onSubmit={saveEditShift}
              className="ms-panel-in relative z-10 w-full max-w-[560px] max-h-[90vh] flex flex-col rounded-[14px] border border-[#10243A]/20 bg-white shadow-[0_28px_68px_rgba(9,21,35,0.32)] overflow-hidden"
            >
              {/* Rich Navy Header with Staff Initials */}
              <div className="flex items-center justify-between gap-4 bg-[#10243A] px-6 py-5 text-white shrink-0">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/12 border border-white/20 text-[14px] font-bold text-[#9EE0DC]">
                    {editingShift.staffName
                      .split(' ')
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((p) => p[0])
                      .join('')
                      .toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#8CD0CC]">
                      Edit Shift Assignment
                    </p>
                    <h3 className="truncate text-[19px] font-bold leading-tight text-white">
                      {editingShift.staffName}
                    </h3>
                    <p className="text-[12px] text-white/65 truncate">
                      {DEPARTMENT_NAMES[editingShift.departmentId] || editingShift.departmentId} · Currently {editingShift.date}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close edit shift dialog"
                  onClick={() => setEditingShift(null)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] text-white/70 hover:bg-white/12 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Scrollable Form Body */}
              <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
                {/* Placement & Date */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block mb-1.5">Department</label>
                    <CustomSelect
                      value={editDept}
                      onChange={setEditDept}
                      options={ALL_DEPARTMENTS.map((d) => ({ value: d.id, label: d.name }))}
                    />
                  </div>
                  <div>
                    <label className="block mb-1.5">Shift Date</label>
                    <CustomDatePicker
                      value={editDate}
                      onChange={setEditDate}
                      ariaLabel="Edit shift date"
                      align="right"
                    />
                  </div>
                </div>

                {/* Visual 3-Card Shift Window Selector */}
                <div>
                  <label className="block mb-2">Shift Window</label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {SHIFT_WINDOWS.map((win) => {
                      const Icon = win.icon;
                      const active = editShiftType === win.id;
                      return (
                        <button
                          key={win.id}
                          type="button"
                          onClick={() => setEditShiftType(win.id)}
                          className={`flex flex-col items-start gap-1 rounded-[10px] border p-3.5 text-left transition-all ${
                            active
                              ? 'border-[#10243A] bg-[#10243A] text-white shadow-[0_6px_16px_rgba(16,36,58,0.16)]'
                              : 'border-[#D9DDD6] bg-[#FAFAF7] text-[#14222F] hover:border-[#8A9AA6] hover:bg-white'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between">
                            <span className="text-[13.5px] font-bold">{win.label}</span>
                            <Icon
                              className={`h-4 w-4 ${active ? 'text-[#8CD0CC]' : 'text-[#5C6B77]'}`}
                            />
                          </div>
                          <span
                            className={`text-[11.5px] font-medium tabular-nums ${
                              active ? 'text-white/80' : 'text-[#5C6B77]'
                            }`}
                          >
                            {win.time}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Segmented Status Chips */}
                <div>
                  <label className="block mb-2">Shift Status</label>
                  <div className="flex flex-wrap gap-2">
                    {SHIFT_STATUS_OPTIONS.map((opt) => {
                      const active = editStatus === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setEditStatus(opt.value)}
                          className={`rounded-[6px] border px-3 py-1.5 text-[12px] font-semibold transition-colors ${
                            active
                              ? opt.activeCls
                              : 'border-[#D9DDD6] bg-white text-[#4A5A67] hover:border-[#8A9AA6] hover:text-[#10243A]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Handover Notes */}
                <div>
                  <label className="block mb-1.5">Handover Notes</label>
                  <textarea
                    rows={3}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Add shift handover instructions, coverage remarks, or special notes..."
                    className="w-full px-3.5 py-2.5 text-[13px] resize-none leading-relaxed"
                  />
                </div>
              </div>

              {/* Footer with Live Preview */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E3E6E0] bg-[#FAFAF7] px-6 py-4 shrink-0">
                <p className="text-[12px] font-medium text-[#5C6B77] tabular-nums">
                  <span className="font-bold text-[#10243A] capitalize">{editShiftType}</span>
                  {' · '}
                  {SHIFT_PRESETS[editShiftType].start}–{SHIFT_PRESETS[editShiftType].end}
                  {' · '}
                  <span className="capitalize">{editStatus}</span>
                </p>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setEditingShift(null)}
                    className="rounded-[6px] border border-[#C5CCC6] bg-white px-4 py-2 text-[12.5px] font-semibold text-[#10243A] hover:border-[#10243A]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={updatingShift}
                    className="rounded-[6px] bg-[#168C83] px-5 py-2 text-[12.5px] font-semibold text-white hover:bg-[#12726a] disabled:opacity-60"
                  >
                    {updatingShift ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
};
