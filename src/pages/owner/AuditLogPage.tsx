import React, { useEffect, useState } from 'react';
import { ScrollText } from 'lucide-react';
import { supabase } from '../../lib/supabase';

interface AuditRow {
  id: string;
  actor_role: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export const AuditLogPage: React.FC = () => {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');

  useEffect(() => {
    const load = async () => {
      if (!supabase) return;
      setLoading(true);
      const { data } = await supabase
        .from('audit_log')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(150);
      setRows((data ?? []) as AuditRow[]);
      setLoading(false);
    };
    load();
  }, []);

  const filtered = rows.filter((r) => {
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    return (
      r.action.toLowerCase().includes(q) ||
      (r.target_type ?? '').toLowerCase().includes(q) ||
      JSON.stringify(r.details).toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="tva-label text-tva-accent">Owner Only · Security Trail</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          Audit Log
        </h1>
        <div className="mt-2 h-0.5 w-16 bg-tva-accent" aria-hidden="true" />
      </div>

      <input
        type="search"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="Filter by action or target…"
        className="w-full rounded-xl border border-tva-border bg-tva-panel px-3.5 py-2 text-xs text-tva-text focus:border-tva-accent focus:outline-none"
      />

      {loading ? (
        <p className="text-sm text-tva-muted">Loading audit log…</p>
      ) : filtered.length === 0 ? (
        <div className="tva-glass rounded-2xl p-6 text-center text-sm text-tva-muted">
          No audit log entries found.
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((row) => (
            <div
              key={row.id}
              className="tva-glass flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-3 text-xs"
            >
              <div className="flex items-center gap-2.5">
                <ScrollText className="h-4 w-4 shrink-0 text-tva-accent" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-tva-text">
                    {row.action}{' '}
                    <span className="font-normal text-tva-muted">
                      ({row.actor_role}
                      {row.target_type ? ` → ${row.target_type}` : ''})
                    </span>
                  </p>
                  <p className="text-[11px] text-tva-muted">
                    {JSON.stringify(row.details)}
                  </p>
                </div>
              </div>
              <span className="text-[11px] text-tva-muted">
                {new Date(row.created_at).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
