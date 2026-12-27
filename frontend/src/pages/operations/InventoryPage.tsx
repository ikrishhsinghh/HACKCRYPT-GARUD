import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { api } from '../../services/api';
import {
  fsCreateInventoryItem,
  fsListInventory,
  fsUpdateInventoryStock,
} from '../../services/firestoreOps';
import { useAuth } from '../../context/AuthContext';
import { ALL_DEPARTMENTS, DEPARTMENT_NAMES, type InventoryRecord } from '../../types';
import { CustomSelect } from '../../components/ui/CustomSelect';
import { EmptyState, ErrorState, LoadingState, SectionCard, StatusBadge } from '../../components/ui/Primitives';

export const InventoryPage: React.FC = () => {
  const { user, health } = useAuth();
  const canEdit = user?.role === 'main_admin' || user?.role === 'resource_manager';
  const [items, setItems] = useState<InventoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('PPE');
  const [departmentId, setDepartmentId] = useState('hospital_wide');
  const [unit, setUnit] = useState('units');
  const [currentStock, setCurrentStock] = useState(50);
  const [minThreshold, setMinThreshold] = useState(30);
  const [avgDailyConsumption, setAvgDailyConsumption] = useState(10);
  const [leadTimeDays, setLeadTimeDays] = useState(3);
  const [supplierName, setSupplierName] = useState('');

  const load = async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      if (health?.firebaseAdminConfigured) {
        const res = await api.get<{ items: InventoryRecord[] }>('/inventory');
        setItems(res.items);
      } else {
        setItems(await fsListInventory(user));
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load inventory.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [user?.uid, health?.firebaseAdminConfigured]);

  const restock = async (item: InventoryRecord) => {
    const newStock = item.currentStock + Math.max(20, Math.round(item.avgDailyConsumption * 7));
    try {
      if (health?.firebaseAdminConfigured) {
        await api.patch(`/inventory/${item.id}`, { currentStock: newStock });
      } else {
        await fsUpdateInventoryStock(item, newStock);
      }
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to update stock.');
    }
  };

  const addItem = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        sku: sku || `INV-${Math.floor(1000 + Math.random() * 9000)}`,
        name,
        category,
        departmentId,
        unit,
        currentStock: Number(currentStock),
        minThreshold: Number(minThreshold),
        avgDailyConsumption: Number(avgDailyConsumption),
        leadTimeDays: Number(leadTimeDays),
        supplierName: supplierName || 'Primary Hospital Supplier',
      };
      if (health?.firebaseAdminConfigured) {
        await api.post('/inventory', payload);
      } else {
        await fsCreateInventoryItem(payload);
      }
      setSku('');
      setName('');
      setSupplierName('');
      setShowAdd(false);
      await load();
    } catch (err: any) {
      setError(err?.message || 'Unable to save supply item.');
    }
  };

  return (
    <SectionCard
      title="Medical Inventory & Supply Tracking"
      subtitle="Current stock, minimum thresholds, lead times, and reorder status"
      action={
        canEdit ? (
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#10243A] px-3.5 text-xs font-semibold text-white hover:bg-[#176B87]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{showAdd ? 'Close Form' : 'Add Supply Item'}</span>
          </button>
        ) : undefined
      }
    >
      {showAdd && (
        <form onSubmit={addItem} className="ms-panel-in mb-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 rounded-lg border border-[#DCE4EC] bg-[#F7FAFC] p-5">
          <div className="md:col-span-2">
            <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Item Name</label>
            <input required type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. N95 Respirator Masks" className="w-full h-10 px-3.5 text-[13px]" />
          </div>
          <div>
            <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">SKU</label>
            <input type="text" value={sku} onChange={(e) => setSku(e.target.value)} placeholder="INV-1020" className="w-full h-10 px-3.5 text-[13px]" />
          </div>
          <div>
            <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Department</label>
            <CustomSelect
              value={departmentId}
              onChange={setDepartmentId}
              options={[
                { value: 'hospital_wide', label: 'Hospital-Wide' },
                ...ALL_DEPARTMENTS.map((d) => ({ value: d.id, label: d.name })),
              ]}
            />
          </div>
          <div>
            <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Category</label>
            <input type="text" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="PPE / Fluids" className="w-full h-10 px-3.5 text-[13px]" />
          </div>
          <div>
            <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Supplier</label>
            <input type="text" value={supplierName} onChange={(e) => setSupplierName(e.target.value)} placeholder="Supplier name" className="w-full h-10 px-3.5 text-[13px]" />
          </div>
          <div>
            <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Current Stock</label>
            <input type="number" min={0} value={currentStock} onChange={(e) => setCurrentStock(Number(e.target.value))} className="w-full h-10 px-3.5 text-[13px]" />
          </div>
          <div>
            <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Minimum Threshold</label>
            <input type="number" min={0} value={minThreshold} onChange={(e) => setMinThreshold(Number(e.target.value))} className="w-full h-10 px-3.5 text-[13px]" />
          </div>
          <div>
            <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Unit</label>
            <input type="text" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="boxes / bags" className="w-full h-10 px-3.5 text-[13px]" />
          </div>
          <div>
            <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Daily Usage</label>
            <input type="number" min={1} value={avgDailyConsumption} onChange={(e) => setAvgDailyConsumption(Number(e.target.value))} className="w-full h-10 px-3.5 text-[13px]" />
          </div>
          <div>
            <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Lead Time (Days)</label>
            <input type="number" min={1} value={leadTimeDays} onChange={(e) => setLeadTimeDays(Number(e.target.value))} className="w-full h-10 px-3.5 text-[13px]" />
          </div>
          <div className="flex items-end">
            <button type="submit" className="w-full h-10 rounded-[7px] bg-[#168C83] px-4 text-xs font-semibold text-white hover:bg-[#13756d]">Save Item</button>
          </div>
        </form>
      )}

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : items.length === 0 ? (
        <EmptyState title="No inventory items found" />
      ) : (
        <div className="overflow-x-auto -mx-5 px-5">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#E9EEF2] text-[11px] font-semibold uppercase tracking-wide text-[#687887]">
                <th className="pb-2.5 pr-3">Item / SKU</th>
                <th className="pb-2.5 pr-3">Department</th>
                <th className="pb-2.5 pr-3 text-right">Stock</th>
                <th className="pb-2.5 pr-3 text-right">Min Threshold</th>
                <th className="pb-2.5 pr-3 text-right">Daily Use</th>
                <th className="pb-2.5 pr-3 text-right">Lead Time</th>
                <th className="pb-2.5 pr-3">Supplier</th>
                <th className="pb-2.5 pr-3">Status</th>
                {canEdit && <th className="pb-2.5 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EEF2]">
              {items.map((item) => (
                <tr key={item.id} className="hover:bg-[#F4F7FA]/70">
                  <td className="py-2.5 pr-3">
                    <p className="font-semibold text-[#182B3A]">{item.name}</p>
                    <p className="text-[11px] text-[#687887]">{item.sku} · {item.category}</p>
                  </td>
                  <td className="py-2.5 pr-3">{DEPARTMENT_NAMES[item.departmentId] || item.departmentId}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums font-semibold">
                    {item.currentStock} {item.unit}
                  </td>
                  <td className="py-2.5 pr-3 text-right tabular-nums text-[#687887]">{item.minThreshold}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{item.avgDailyConsumption}/d</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{item.leadTimeDays}d</td>
                  <td className="py-2.5 pr-3">{item.supplierName}</td>
                  <td className="py-2.5 pr-3"><StatusBadge status={item.status} /></td>
                  {canEdit && (
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => restock(item)}
                        className="rounded-md border border-[#168C83] px-2.5 py-1 text-[11px] font-semibold text-[#168C83] hover:bg-[#168C83] hover:text-white"
                      >
                        Restock +7d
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
  );
};
