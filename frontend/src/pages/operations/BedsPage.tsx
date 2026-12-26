import React, { useEffect, useState } from 'react';
import { LayoutGrid, List, Plus, Search } from 'lucide-react';
import { api } from '../../services/api';
import {
  fsCreateBed,
  fsListBeds,
  fsUpdateBedStatus,
  subscribeToDepartmentCollection,
} from '../../services/firestoreOps';
import { useAuth } from '../../context/AuthContext';
import { ALL_DEPARTMENTS, DEPARTMENT_NAMES, type BedRecord } from '../../types';
import { CustomSelect } from '../../components/ui/CustomSelect';
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '../../components/ui/Primitives';

const BED_STATUS_OPTIONS = [
  { value: 'available', label: 'Available' },
  { value: 'occupied', label: 'Occupied' },
  { value: 'reserved', label: 'Reserved' },
  { value: 'maintenance', label: 'Maintenance' },
];

export const BedsPage: React.FC = () => {
  const { user, health } = useAuth();
  const isHospitalWide = user?.role === 'main_admin' || user?.role === 'resource_manager';
  const canEdit = user?.role !== 'medical_staff';
  const [beds, setBeds] = useState<BedRecord[]>([]);
  const [deptFilter, setDeptFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'grouped' | 'table'>('grouped');
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [bedNumber, setBedNumber] = useState('');
  const [bedDept, setBedDept] = useState<string>(user?.departmentId || 'general_medicine');
  const [ward, setWard] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = async (silent = false) => {
    if (!user) return;
    if (!silent) setLoading(true);
    setError(null);
    try {
      if (health?.firebaseAdminConfigured) {
        const qs = new URLSearchParams();
        if (isHospitalWide && deptFilter) qs.set('department_id', deptFilter);
        if (statusFilter) qs.set('status', statusFilter);
        const res = await api.get<{ items: BedRecord[] }>(`/beds?${qs.toString()}`);
        setBeds(res.items);
      } else {
        setBeds(await fsListBeds(user, deptFilter, statusFilter));
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load beds.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    if (!user || health?.firebaseAdminConfigured) return;
    const unsubBeds = subscribeToDepartmentCollection('beds', user, () => load(true));
    const unsubAdm = subscribeToDepartmentCollection('admissions', user, () => load(true));
    return () => {
      unsubBeds();
      unsubAdm();
    };
  }, [deptFilter, statusFilter, user?.uid, health?.firebaseAdminConfigured]);

  const updateStatus = async (bed: BedRecord, newStatus: BedRecord['status']) => {
    if (bed.status === newStatus) return;
    const prevStatus = bed.status;
    const prevAdmId = bed.currentAdmissionId;
    setError(null);

    // 1. Update UI immediately in place (zero page reload or scroll jump)
    setBeds((prev) =>
      prev.map((b) =>
        b.id === bed.id
          ? {
              ...b,
              status: newStatus,
              currentAdmissionId: newStatus === 'occupied' ? b.currentAdmissionId : null,
            }
          : b
      )
    );

    // 2. Persist directly to Cloud Firestore (onSnapshot syncs all open sessions silently)
    try {
      if (health?.firebaseAdminConfigured) {
        await api.patch(`/beds/${bed.id}`, { status: newStatus });
        await load(true);
      } else {
        await fsUpdateBedStatus(bed, newStatus);
        // Silent background reconcile without triggering the loading skeleton
        await load(true);
      }
    } catch (err: any) {
      // Roll back the single bed on failure
      setBeds((prev) =>
        prev.map((b) =>
          b.id === bed.id
            ? { ...b, status: prevStatus, currentAdmissionId: prevAdmId }
            : b
        )
      );
      setError(err?.message || 'Unable to update bed status in Firebase.');
    }
  };

  const addBed = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await fsCreateBed({
        bedNumber,
        departmentId: isHospitalWide ? bedDept : user?.departmentId || 'general_medicine',
        ward,
      });
      setBedNumber('');
      setWard('');
      setShowAdd(false);
      await load(true);
    } catch (err: any) {
      setError(err?.message || 'Failed to add bed.');
    }
  };

  const filteredBeds = beds.filter((b) => {
    const q = search.trim().toLowerCase();
    return (
      !q ||
      b.bedNumber.toLowerCase().includes(q) ||
      b.ward.toLowerCase().includes(q) ||
      (DEPARTMENT_NAMES[b.departmentId] || b.departmentId).toLowerCase().includes(q)
    );
  });

  const counts = {
    total: beds.length,
    available: beds.filter((b) => b.status === 'available').length,
    occupied: beds.filter((b) => b.status === 'occupied').length,
    reserved: beds.filter((b) => b.status === 'reserved').length,
    maintenance: beds.filter((b) => b.status === 'maintenance').length,
  };
  const occupancyPct =
    counts.total > counts.maintenance
      ? Math.round((counts.occupied / Math.max(1, counts.total - counts.maintenance)) * 1000) / 10
      : 0;

  const deptOrder = ALL_DEPARTMENTS.map((d) => d.id);
  const groupedDepts = Array.from(new Set(filteredBeds.map((b) => b.departmentId))).sort(
    (a, b) => deptOrder.indexOf(a) - deptOrder.indexOf(b)
  );

  const deptFilterOptions = [
    { value: '', label: 'All Departments' },
    ...ALL_DEPARTMENTS.map((d) => ({ value: d.id, label: d.name })),
  ];
  const statusFilterOptions = [{ value: '', label: 'All Statuses' }, ...BED_STATUS_OPTIONS];

  return (
    <div className="space-y-6">
      {/* Open Page Masthead */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#10243A] pb-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#5C6B77]">
            Ward Allocation · {occupancyPct}% Occupied
          </p>
          <h2 className="font-display mt-1 text-[26px] font-bold leading-tight text-[#10243A]">
            Bed Inventory &amp; Floor Plan
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex border border-[#C5CCC6] rounded-[2px] bg-white p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('grouped')}
              className={`inline-flex items-center gap-1.5 rounded-[2px] px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.06em] ${
                viewMode === 'grouped'
                  ? 'bg-[#10243A] text-white'
                  : 'text-[#5C6B77] hover:text-[#10243A]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Board</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 rounded-[2px] px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.06em] ${
                viewMode === 'table'
                  ? 'bg-[#10243A] text-white'
                  : 'text-[#5C6B77] hover:text-[#10243A]'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              <span>Ledger</span>
            </button>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={() => setShowAdd((v) => !v)}
              className="inline-flex h-9 items-center gap-1.5 rounded-[2px] bg-[#10243A] px-4 font-mono text-[10.5px] font-medium uppercase tracking-[0.07em] text-white hover:bg-[#176B87]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{showAdd ? 'Close Form' : 'Add Bed'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Unified 5-Column Hairline Capacity Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 border border-[#D9DDD6] rounded-[12px] bg-white overflow-hidden">
        {[
          { label: 'Total Beds', value: counts.total, note: `${occupancyPct}% utilization`, tone: 'text-[#10243A]' },
          { label: 'Available', value: counts.available, note: 'Ready for intake', tone: 'text-[#256B52]' },
          { label: 'Occupied', value: counts.occupied, note: 'Assigned cases', tone: 'text-[#176B87]' },
          { label: 'Reserved', value: counts.reserved, note: 'Held for incoming', tone: 'text-[#A96E18]' },
          { label: 'Maintenance', value: counts.maintenance, note: 'Out of rotation', tone: 'text-[#5C6B77]' },
        ].map((c, idx) => (
          <div
            key={c.label}
            style={{ ['--ms-delay' as any]: `${idx * 40}ms` }}
            className={`ms-stagger px-4 py-4 ${idx > 0 ? 'border-l border-[#E3E6E0]' : ''} ${
              idx >= 2 ? 'border-t lg:border-t-0 border-[#E3E6E0]' : ''
            }`}
          >
            <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#63727E]">{c.label}</p>
            <p className={`mt-2 font-display text-[30px] font-bold leading-none tabular-nums ${c.tone}`}>
              {c.value}
            </p>
            <p className="mt-1.5 text-[11.5px] text-[#707F8C]">{c.note}</p>
          </div>
        ))}
      </div>

      {/* Inline Add Bed Drawer */}
      {showAdd && (
        <form
          onSubmit={addBed}
          className="ms-panel-in grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 border border-[#D9DDD6] border-l-[3px] border-l-[#10243A] rounded-[10px] bg-white p-5"
        >
          <div>
            <label className="block mb-1.5">Bed Number</label>
            <input
              required
              type="text"
              value={bedNumber}
              onChange={(e) => setBedNumber(e.target.value)}
              placeholder="e.g. GM-013"
              className="w-full h-10 px-3.5 text-[13px]"
            />
          </div>
          {isHospitalWide && (
            <div>
              <label className="block mb-1.5">Department</label>
              <CustomSelect
                value={bedDept}
                onChange={setBedDept}
                options={ALL_DEPARTMENTS.map((d) => ({ value: d.id, label: d.name }))}
              />
            </div>
          )}
          <div>
            <label className="block mb-1.5">Ward</label>
            <input
              type="text"
              value={ward}
              onChange={(e) => setWard(e.target.value)}
              placeholder="e.g. GM Ward A"
              className="w-full h-10 px-3.5 text-[13px]"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              className="w-full h-10 rounded-[2px] bg-[#168C83] px-4 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-white hover:bg-[#12726a]"
            >
              Save Bed
            </button>
          </div>
        </form>
      )}

      {/* Flat Filter Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#788794]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search bed code, ward, or unit..."
            className="w-full h-10 pl-9 pr-3.5 text-[13px]"
          />
        </div>
        {isHospitalWide && (
          <CustomSelect
            value={deptFilter}
            onChange={setDeptFilter}
            options={deptFilterOptions}
            className="w-56"
            ariaLabel="Filter by department"
          />
        )}
        <CustomSelect
          value={statusFilter}
          onChange={setStatusFilter}
          options={statusFilterOptions}
          className="w-44"
          ariaLabel="Filter by status"
        />
      </div>

      {/* Main Floor Plan or Ledger Table */}
      {loading ? (
        <LoadingState message="Loading ward floor plan..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => load()} />
      ) : filteredBeds.length === 0 ? (
        <EmptyState title="No beds match your filters" subtitle="Adjust search or department filters to view beds." />
      ) : viewMode === 'grouped' ? (
        <div key="grouped" className="ms-panel-in space-y-8">
          {groupedDepts.map((deptId, dIdx) => {
            const deptBeds = filteredBeds.filter((b) => b.departmentId === deptId);
            const dAvail = deptBeds.filter((b) => b.status === 'available').length;
            const dOcc = deptBeds.filter((b) => b.status === 'occupied').length;
            const dRes = deptBeds.filter((b) => b.status === 'reserved').length;
            const dMaint = deptBeds.filter((b) => b.status === 'maintenance').length;
            return (
              <section
                key={deptId}
                style={{ ['--ms-delay' as any]: `${dIdx * 45}ms` }}
                className="ms-stagger space-y-3"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#D9DDD6] pb-2">
                  <h3 className="font-display text-[17px] font-bold text-[#10243A]">
                    {DEPARTMENT_NAMES[deptId] || deptId}
                  </h3>
                  <div className="flex flex-wrap items-center gap-4 font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#63727E] tabular-nums">
                    <span><strong className="text-[#256B52]">{dAvail}</strong> avail</span>
                    <span><strong className="text-[#176B87]">{dOcc}</strong> occ</span>
                    <span><strong className="text-[#A96E18]">{dRes}</strong> res</span>
                    <span><strong className="text-[#5C6B77]">{dMaint}</strong> maint</span>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2.5">
                  {deptBeds.map((b) => {
                    const leftRule =
                      b.status === 'available'
                        ? 'border-l-[#256B52]'
                        : b.status === 'occupied'
                          ? 'border-l-[#176B87]'
                          : b.status === 'reserved'
                            ? 'border-l-[#A96E18]'
                            : 'border-l-[#98A3AC]';
                    return (
                      <div
                        key={b.id}
                        className={`ms-card-interactive border border-[#D9DDD6] border-l-[3px] ${leftRule} rounded-[6px] bg-white p-3 space-y-2.5`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[12.5px] font-semibold text-[#10243A]">
                            {b.bedNumber}
                          </span>
                          <StatusBadge status={b.status} />
                        </div>
                        <p className="text-[11px] text-[#63727E]">{b.ward}</p>
                        {canEdit && (
                          <CustomSelect
                            size="sm"
                            value={b.status}
                            onChange={(val) => updateStatus(b, val as BedRecord['status'])}
                            options={BED_STATUS_OPTIONS}
                            ariaLabel={`Status for bed ${b.bedNumber}`}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div key="table" className="ms-panel-in border border-[#D9DDD6] rounded-[12px] bg-white px-5 py-4 overflow-x-auto">
          <table className="w-full min-w-[680px] text-left">
            <thead>
              <tr>
                <th className="pb-2.5 pr-4">Bed Code</th>
                <th className="pb-2.5 pr-4">Department</th>
                <th className="pb-2.5 pr-4">Ward</th>
                <th className="pb-2.5 pr-4">Type</th>
                <th className="pb-2.5 pr-4">Status</th>
                {canEdit && <th className="pb-2.5 text-right">Update</th>}
              </tr>
            </thead>
            <tbody>
              {filteredBeds.map((b) => (
                <tr key={b.id}>
                  <td className="py-2.5 pr-4 font-mono font-semibold text-[#10243A]">{b.bedNumber}</td>
                  <td className="py-2.5 pr-4">{DEPARTMENT_NAMES[b.departmentId] || b.departmentId}</td>
                  <td className="py-2.5 pr-4 text-[#5C6B77]">{b.ward}</td>
                  <td className="py-2.5 pr-4 capitalize text-[#5C6B77]">{b.bedType.replace(/_/g, ' ')}</td>
                  <td className="py-2.5 pr-4"><StatusBadge status={b.status} /></td>
                  {canEdit && (
                    <td className="py-2.5 text-right w-44">
                      <CustomSelect
                        size="sm"
                        align="right"
                        value={b.status}
                        onChange={(val) => updateStatus(b, val as BedRecord['status'])}
                        options={BED_STATUS_OPTIONS}
                      />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
