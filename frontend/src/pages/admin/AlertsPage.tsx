import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { api } from '../../services/api';
import { fsCreateAlert, fsListAlerts, fsUpdateAlertStatus } from '../../services/firestoreOps';
import { useAuth } from '../../context/AuthContext';
import { DEPARTMENT_NAMES, type AlertRecord } from '../../types';
import { CustomSelect } from '../../components/ui/CustomSelect';
import { EmptyState, ErrorState, LoadingState, SectionCard, StatusBadge } from '../../components/ui/Primitives';

export const AlertsPage: React.FC = () => {
  const { user, health } = useAuth();
  const [alerts, setAlerts] = useState<AlertRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [severity, setSeverity] = useState<'info' | 'warning' | 'critical'>('warning');

  const load = async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      if (health?.firebaseAdminConfigured) {
        const res = await api.get<{ items: AlertRecord[] }>('/alerts');
        setAlerts(res.items);
      } else {
        setAlerts(await fsListAlerts(user));
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load alerts.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [user?.uid, health?.firebaseAdminConfigured]);

  const submitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    try {
      if (health?.firebaseAdminConfigured) {
        await api.post('/alerts', {
          title,
          message,
          severity,
          category: 'resource_requirement',
          departmentId: user.departmentId || 'hospital_wide',
        });
      } else {
        await fsCreateAlert(user, {
          title,
          message,
          severity,
          departmentId: user.departmentId || 'hospital_wide',
        });
      }
      setTitle('');
      setMessage('');
      setShowForm(false);
      await load();
    } catch (err: any) {
      setError(err?.message || 'Unable to submit alert.');
    }
  };

  const updateStatus = async (id: string, status: AlertRecord['status']) => {
    if (!user) return;
    try {
      if (health?.firebaseAdminConfigured) {
        await api.patch(`/alerts/${id}`, { status });
      } else {
        await fsUpdateAlertStatus(id, status, user.name);
      }
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to update alert status.');
    }
  };

  return (
    <SectionCard
      title="Operational Alerts & Resource Requests"
      subtitle="Department-aware notices and escalations"
      action={
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex h-10 items-center gap-1.5 rounded-[7px] bg-[#10243A] px-4 text-xs font-semibold text-white hover:bg-[#176B87]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{showForm ? 'Close Form' : 'Report Requirement'}</span>
        </button>
      }
    >
      {showForm && (
        <form onSubmit={submitRequest} className="ms-panel-in mb-6 space-y-4 rounded-lg border border-[#DCE4EC] bg-[#F7FAFC] p-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Title</label>
              <input
                required
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Request additional IV pumps"
                className="w-full h-10 px-3.5 text-[13px]"
              />
            </div>
            <div>
              <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Priority</label>
              <CustomSelect
                value={severity}
                onChange={(v) => setSeverity(v as any)}
                options={[
                  { value: 'info', label: 'Informational' },
                  { value: 'warning', label: 'Warning' },
                  { value: 'critical', label: 'Critical' },
                ]}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
            <div className="md:col-span-3">
              <label className="block text-[11.5px] font-semibold text-[#182B3A] mb-1.5">Details</label>
              <textarea
                required
                rows={2}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Describe the operational requirement (do not enter patient names)"
                className="w-full px-3.5 py-2.5 text-[13px]"
              />
            </div>
            <button
              type="submit"
              className="h-10 w-full rounded-[7px] bg-[#168C83] px-4 text-xs font-semibold text-white hover:bg-[#13756d]"
            >
              Submit Notice
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <LoadingState message="Loading alerts..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : alerts.length === 0 ? (
        <EmptyState title="No active alerts" subtitle="All monitored indicators are within target range." />
      ) : (
        <div className="space-y-3">
          {alerts.map((a) => (
            <div
              key={a.id}
              className="flex flex-wrap items-start justify-between gap-4 rounded-lg border border-[#DCE4EC] bg-white p-4 hover:border-[#C2CFDC]"
            >
              <div className="space-y-1.5 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={a.severity} />
                  <StatusBadge status={a.status} />
                  <span className="text-[11px] font-medium text-[#5C6E80]">
                    {DEPARTMENT_NAMES[a.departmentId] || a.departmentId}
                  </span>
                </div>
                <p className="text-[14px] font-semibold text-[#132333]">{a.title}</p>
                <p className="text-xs text-[#5C6E80] leading-relaxed">{a.message}</p>
              </div>
              {a.status !== 'resolved' && (
                <div className="flex items-center gap-2 shrink-0">
                  {a.status === 'open' && (
                    <button
                      type="button"
                      onClick={() => updateStatus(a.id, 'acknowledged')}
                      className="rounded-[6px] border border-[#C7D3DF] bg-white px-3 py-1.5 text-[11.5px] font-semibold text-[#182B3A] hover:border-[#176B87] hover:text-[#176B87]"
                    >
                      Acknowledge
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => updateStatus(a.id, 'resolved')}
                    className="rounded-[6px] border border-[#C7D3DF] bg-white px-3 py-1.5 text-[11.5px] font-semibold text-[#1F654E] hover:border-[#2C7A60]"
                  >
                    Resolve
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
};
