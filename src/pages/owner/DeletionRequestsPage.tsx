import React, { useCallback, useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { callEdgeFunction } from '../../lib/edgeFunctions';

interface DeletionRequestRow {
  id: string;
  student_id: string;
  email: string;
  name: string;
  reason: string | null;
  status: string;
  created_at: string;
}

export const DeletionRequestsPage: React.FC = () => {
  const [requests, setRequests] = useState<DeletionRequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    const { data } = await supabase
      .from('deletion_requests')
      .select('*')
      .order('created_at', { ascending: false });
    setRequests((data ?? []) as DeletionRequestRow[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleDeleteStudentData = async (reqRow: DeletionRequestRow) => {
    if (
      !window.confirm(
        `Permanently delete all data and account for ${reqRow.name} (${reqRow.email})?`
      )
    ) {
      return;
    }
    setErrorMsg(null);
    setBusyId(reqRow.id);

    const res = await callEdgeFunction(
      'delete-student-data',
      { studentId: reqRow.student_id, requestId: reqRow.id },
      { requireAuth: true }
    );

    if (!res.ok) {
      setErrorMsg(res.error ?? 'Failed to delete student data.');
    } else {
      await load();
    }
    setBusyId(null);
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="tva-label text-tva-accent">Owner Only · Privacy Compliance</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          Data Deletion Requests
        </h1>
        <div className="mt-2 h-0.5 w-16 bg-tva-accent" aria-hidden="true" />
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-400/40 bg-red-950/30 px-4 py-3 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-tva-muted">Loading requests…</p>
      ) : requests.length === 0 ? (
        <div className="tva-glass rounded-2xl p-6 text-center text-sm text-tva-muted">
          No pending data deletion requests.
        </div>
      ) : (
        <div className="space-y-3">
          {requests.map((r) => (
            <div
              key={r.id}
              className="tva-glass flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 text-xs"
            >
              <div>
                <p className="font-semibold text-tva-text">
                  {r.name} ({r.email})
                </p>
                {r.reason && <p className="mt-0.5 text-tva-muted">Note: {r.reason}</p>}
                <p className="mt-0.5 text-[11px] text-tva-muted">
                  Requested {new Date(r.created_at).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                disabled={busyId === r.id}
                onClick={() => handleDeleteStudentData(r)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-400/40 px-3.5 py-2 font-semibold text-red-300 hover:bg-red-950/40 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{busyId === r.id ? 'Deleting…' : 'Delete Student Data'}</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
