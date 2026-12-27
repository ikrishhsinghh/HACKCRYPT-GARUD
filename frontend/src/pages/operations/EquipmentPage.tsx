import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { api } from '../../services/api';
import {
  fsCreateEquipment,
  fsListEquipment,
  fsUpdateEquipment,
} from '../../services/firestoreOps';
import { useAuth } from '../../context/AuthContext';
import { ALL_DEPARTMENTS, DEPARTMENT_NAMES, type EquipmentRecord } from '../../types';
import { CustomSelect } from '../../components/ui/CustomSelect';
import { EmptyState, ErrorState, LoadingState, SectionCard, StatusBadge } from '../../components/ui/Primitives';

export const EquipmentPage: React.FC = () => {
  const { user, health } = useAuth();
  const canEdit = user?.role !== 'medical_staff';
  const isHospitalWide = user?.role === 'main_admin' || user?.role === 'resource_manager';
  const [items, setItems] = useState<EquipmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [assetTag, setAssetTag] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Monitoring');
  const [departmentId, setDepartmentId] = useState<string>(user?.departmentId || 'icu');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      if (health?.firebaseAdminConfigured) {
        const res = await api.get<{ items: EquipmentRecord[] }>('/equipment');
        setItems(res.items);
      } else {
        setItems(await fsListEquipment(user));
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load equipment assets.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [user?.uid, health?.firebaseAdminConfigured]);

  const updateStatus = async (eq: EquipmentRecord, status: EquipmentRecord['status']) => {
    try {
      if (health?.firebaseAdminConfigured) {
        await api.patch(`/equipment/${eq.id}`, { status });
      } else {
        await fsUpdateEquipment(eq, status);
      }
      await load();
    } catch (err: any) {
      setError(err?.message || 'Unable to update equipment status.');
    }
  };

  const addEquipment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        assetTag: assetTag.toUpperCase(),
        name,
        category,
        departmentId: isHospitalWide ? departmentId : user?.departmentId || 'general_medicine',
        status: 'available',
        maintenanceNotes: notes || 'Operational and inspected.',
      };
      if (health?.firebaseAdminConfigured) {
        await api.post('/equipment', payload);
      } else {
        await fsCreateEquipment({
          ...payload,
          status: 'available',
        });
      }
      setAssetTag('');
      setName('');
      setNotes('');
      setShowAdd(false);
      await load();
    } catch (err: any) {
      setError(err?.message || 'Unable to add equipment asset.');
    }
  };

  return (
    <SectionCard
      title="Clinical Equipment Directory"
      subtitle="Asset availability, utilization rates, maintenance status, and downtime"
      action={
        isHospitalWide ? (
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#10243A] px-3.5 text-xs font-semibold text-white hover:bg-[#176B87]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{showAdd ? 'Close Form' : 'Add Equipment'}</span>
          </button>
        ) : undefined
      }
    >
      {showAdd && isHospitalWide && (
        <form onSubmit={addEquipment} className="ms-panel-in mb-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 rounded-lg border border-[#DCE4EC] bg-[#F7FAFC] p-5">
          <div>
            <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Asset Tag</label>
            <input required type="text" value={assetTag} onChange={(e) => setAssetTag(e.target.value)} placeholder="EQ-ICU-04" className="w-full h-10 px-3.5 text-[13px]" />
          </div>
          <div>
            <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Equipment Name</label>
            <input required type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ventilator V800" className="w-full h-10 px-3.5 text-[13px]" />
          </div>
          <div>
            <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Category</label>
            <input type="text" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Monitoring" className="w-full h-10 px-3.5 text-[13px]" />
          </div>
          {isHospitalWide && (
            <div>
              <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Department</label>
              <CustomSelect
                value={departmentId}
                onChange={setDepartmentId}
                options={ALL_DEPARTMENTS.map((d) => ({ value: d.id, label: d.name }))}
              />
            </div>
          )}
          <div className={isHospitalWide ? 'md:col-span-2 lg:col-span-1' : 'md:col-span-2'}>
            <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Maintenance Notes</label>
            <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional status note" className="w-full h-10 px-3.5 text-[13px]" />
          </div>
          <div className="flex items-end">
            <button type="submit" className="w-full h-10 rounded-[7px] bg-[#168C83] px-4 text-xs font-semibold text-white hover:bg-[#13756d]">Save Asset</button>
          </div>
        </form>
      )}

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : items.length === 0 ? (
        <EmptyState title="No equipment assets found" />
      ) : (
        <div className="overflow-x-auto -mx-5 px-5">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#E9EEF2] text-[11px] font-semibold uppercase tracking-wide text-[#687887]">
                <th className="pb-2.5 pr-3">Asset Tag</th>
                <th className="pb-2.5 pr-3">Equipment</th>
                <th className="pb-2.5 pr-3">Department</th>
                <th className="pb-2.5 pr-3 text-right">Utilization</th>
                <th className="pb-2.5 pr-3 text-right">Downtime (30d)</th>
                <th className="pb-2.5 pr-3">Status</th>
                <th className="pb-2.5 pr-3">Notes</th>
                {canEdit && <th className="pb-2.5 text-right">Update</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EEF2]">
              {items.map((eq) => (
                <tr key={eq.id} className="hover:bg-[#F4F7FA]/70">
                  <td className="py-2.5 pr-3 font-mono font-semibold text-[#182B3A]">{eq.assetTag}</td>
                  <td className="py-2.5 pr-3">
                    <p className="font-medium text-[#182B3A]">{eq.name}</p>
                    <p className="text-[11px] text-[#687887]">{eq.category}</p>
                  </td>
                  <td className="py-2.5 pr-3">{DEPARTMENT_NAMES[eq.departmentId] || eq.departmentId}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{eq.utilizationPct}%</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{eq.downtimeHours30d}h</td>
                  <td className="py-2.5 pr-3"><StatusBadge status={eq.status} /></td>
                  <td className="py-2.5 pr-3 text-[#687887] max-w-[200px] truncate">{eq.maintenanceNotes}</td>
                  {canEdit && (
                    <td className="py-2.5 text-right w-40">
                      <CustomSelect
                        size="sm"
                        align="right"
                        value={eq.status}
                        onChange={(v) => updateStatus(eq, v as EquipmentRecord['status'])}
                        options={[
                          { value: 'available', label: 'Available' },
                          { value: 'in_use', label: 'In Use' },
                          { value: 'maintenance', label: 'Maintenance' },
                          { value: 'offline', label: 'Offline' },
                        ]}
                      />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SectionCard>
  );
};
