import React, { useEffect, useState } from 'react';
import { api } from '../../services/api';
import { fetchAuditLogsFromFirestore } from '../../services/firestoreUsers';
import { useAuth } from '../../context/AuthContext';
import type { AuditLogRecord } from '../../types';
import { EmptyState, ErrorState, LoadingState, SectionCard } from '../../components/ui/Primitives';

export const AuditLogsPage: React.FC = () => {
  const { health } = useAuth();
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      if (health?.firebaseAdminConfigured) {
        const res = await api.get<{ items: AuditLogRecord[] }>('/audit-logs');
        setLogs(res.items);
      } else {
        const list = await fetchAuditLogsFromFirestore();
        setLogs(list);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load audit logs from Firestore.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [health?.firebaseAdminConfigured]);

  return (
    <SectionCard
      title="Administrative Audit Logs"
      subtitle="Read-only record of account changes, approvals, and sensitive operational updates."
    >
      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : logs.length === 0 ? (
        <EmptyState title="No audit events recorded yet" />
      ) : (
        <div className="overflow-x-auto -mx-5 px-5">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#E9EEF2] text-[11px] uppercase text-[#687887]">
                <th className="pb-2.5 pr-3">Timestamp</th>
                <th className="pb-2.5 pr-3">Actor</th>
                <th className="pb-2.5 pr-3">Action</th>
                <th className="pb-2.5 pr-3">Target</th>
                <th className="pb-2.5">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EEF2]">
              {logs.map((l) => (
                <tr key={l.id} className="hover:bg-[#F4F7FA]/70">
                  <td className="py-2.5 pr-3 whitespace-nowrap tabular-nums text-[#687887]">
                    {new Date(l.timestamp).toLocaleString()}
                  </td>
                  <td className="py-2.5 pr-3">
                    <p className="font-medium text-[#182B3A]">{l.actorEmail}</p>
                    <p className="text-[10px] text-[#687887]">{l.actorRole}</p>
                  </td>
                  <td className="py-2.5 pr-3">
                    <span className="font-mono text-[11.5px] font-medium text-[#1E3245]">
                      {l.action}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-[#687887]">{l.targetId}</td>
                  <td className="py-2.5 text-[#182B3A]">{l.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SectionCard>
  );
};
