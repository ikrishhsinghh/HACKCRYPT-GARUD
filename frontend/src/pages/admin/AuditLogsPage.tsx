import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import { api } from '../../services/api';
import { fetchAuditLogsFromFirestore } from '../../services/firestoreUsers';
import { useAuth } from '../../context/AuthContext';
import type { AuditLogRecord } from '../../types';
import { CustomSelect } from '../../components/ui/CustomSelect';
import { EmptyState, ErrorState, LedgerStrip, LoadingState } from '../../components/ui/Primitives';

export const AuditLogsPage: React.FC = () => {
  const { health } = useAuth();
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('');

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      if (health?.firebaseAdminConfigured) {
        const res = await api.get<{ items: AuditLogRecord[] }>('/audit-logs');
        setLogs(res.items);
      } else {
        setLogs(await fetchAuditLogsFromFirestore());
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load audit logs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [health?.firebaseAdminConfigured]);

  const actionOptions = useMemo(() => {
    const uniq = Array.from(new Set(logs.map((l) => l.action).filter(Boolean))).sort();
    return [{ value: '', label: 'All Actions' }, ...uniq.map((a) => ({ value: a, label: a }))];
  }, [logs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      const matchSearch =
        !q ||
        l.actorEmail.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q) ||
        l.targetId.toLowerCase().includes(q);
      const matchAction = !actionFilter || l.action === actionFilter;
      return matchSearch && matchAction;
    });
  }, [logs, search, actionFilter]);

  const uniqueActors = useMemo(() => new Set(logs.map((l) => l.actorEmail)).size, [logs]);
  const userEvents = useMemo(
    () => logs.filter((l) => l.action.includes('user')).length,
    [logs]
  );

  return (
    <div className="space-y-6">
      <LedgerStrip
        items={[
          { index: '01', label: 'Total Events', value: logs.length, subtext: 'Recorded audit entries' },
          { index: '02', label: 'Account Events', value: userEvents, subtext: 'Creations & profile updates' },
          { index: '03', label: 'Unique Actors', value: uniqueActors, subtext: 'Distinct authorized users' },
          { index: '04', label: 'Integrity', value: 'Read-Only', subtext: 'Immutable event history' },
        ]}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[220px] max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#788794]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search actor, action, or details..."
              className="w-full h-9 pl-9 pr-3 text-[12.5px] bg-white"
            />
          </div>
          <CustomSelect
            size="sm"
            value={actionFilter}
            onChange={setActionFilter}
            options={actionOptions}
            className="w-52"
          />
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex h-9 items-center gap-1.5 rounded-[5px] border border-[#C5CCC6] bg-white px-3 text-[12px] font-medium text-[#10243A] hover:bg-[#F5F5F0]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      <div className="overflow-hidden rounded-[6px] border border-[#D9DDD6] bg-white">
        {loading ? (
          <div className="p-8"><LoadingState message="Loading audit history..." /></div>
        ) : error ? (
          <div className="p-6"><ErrorState message={error} onRetry={load} /></div>
        ) : filtered.length === 0 ? (
          <div className="p-8"><EmptyState title="No matching audit events" /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-[12.5px]">
              <thead>
                <tr className="border-b border-[#D9DDD6] font-mono text-[10px] uppercase tracking-[0.09em] text-[#5C6B77]">
                  <th className="py-3 pl-5 pr-4 font-medium">Timestamp</th>
                  <th className="py-3 pr-4 font-medium">Actor</th>
                  <th className="py-3 pr-4 font-medium">Action</th>
                  <th className="py-3 pr-4 font-medium">Target</th>
                  <th className="py-3 pr-5 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEEE8]">
                {filtered.map((l) => (
                  <tr key={l.id} className="hover:bg-[#F7F7F4] transition-colors">
                    <td className="py-3 pl-5 pr-4 whitespace-nowrap font-mono text-[11px] tabular-nums text-[#5C6B77]">
                      {new Date(l.timestamp).toLocaleString()}
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-[#10243A]">{l.actorEmail}</p>
                      <p className="text-[11px] text-[#687887]">{l.actorRole.replace(/_/g, ' ')}</p>
                    </td>
                    <td className="py-3 pr-4 font-mono text-[11.5px] font-medium text-[#10243A]">
                      {l.action}
                    </td>
                    <td className="py-3 pr-4 font-mono text-[11px] text-[#5C6B77]">{l.targetId}</td>
                    <td className="py-3 pr-5 text-[#3F4D57] max-w-md">{l.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
