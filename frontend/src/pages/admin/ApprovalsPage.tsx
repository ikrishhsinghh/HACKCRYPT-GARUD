import React, { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { api } from '../../services/api';
import {
  fetchPendingApprovalsFromFirestore,
  updateUserInFirestore,
} from '../../services/firestoreUsers';
import { useAuth } from '../../context/AuthContext';
import type { UserProfile } from '../../types';
import { EmptyState, ErrorState, LoadingState, SectionCard, StatusBadge } from '../../components/ui/Primitives';

export const ApprovalsPage: React.FC = () => {
  const { user: actor, health } = useAuth();
  const [items, setItems] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      if (health?.firebaseAdminConfigured) {
        const res = await api.get<{ items: UserProfile[] }>('/users/approvals');
        setItems(res.items);
      } else {
        const pending = await fetchPendingApprovalsFromFirestore();
        setItems(pending);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load pending approvals from Firestore.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [health?.firebaseAdminConfigured]);

  const decide = async (uid: string, decision: 'approve' | 'reject') => {
    if (!actor) return;
    try {
      if (health?.firebaseAdminConfigured) {
        await api.post(`/users/${uid}/approval`, {
          decision,
          note: `Reviewed by Main Admin via Approvals queue.`,
        });
      } else {
        await updateUserInFirestore(actor, uid, {
          accountStatus: decision === 'approve' ? 'active' : 'rejected',
        });
      }
      await load();
    } catch (err: any) {
      setError(err?.message || 'Approval decision failed.');
    }
  };

  return (
    <SectionCard
      title="Resource Manager Approval Queue"
      subtitle="Pending Resource Manager accounts awaiting review."
    >
      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : items.length === 0 ? (
        <EmptyState title="No pending approvals" subtitle="All Resource Manager accounts have been reviewed." />
      ) : (
        <div className="space-y-3">
          {items.map((u) => (
            <div key={u.uid} className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#E9EEF2] bg-[#F4F7FA]/60 p-4">
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-[#182B3A]">{u.name}</p>
                  <StatusBadge status={u.accountStatus} />
                </div>
                <p className="text-xs text-[#687887] mt-0.5">{u.email} · {u.designation}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => decide(u.uid, 'approve')}
                  className="inline-flex items-center gap-1 rounded bg-[#34856B] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#2a6d57]"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Approve</span>
                </button>
                <button
                  type="button"
                  onClick={() => decide(u.uid, 'reject')}
                  className="inline-flex items-center gap-1 rounded-[6px] border border-[#C7D3DF] bg-white px-3 py-1.5 text-xs font-semibold text-[#9A2E2E] hover:border-[#B84242]"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Reject</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
};
