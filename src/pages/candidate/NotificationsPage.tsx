import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useCandidate } from '../../auth/CandidateContext';

interface NotificationRow {
  id: string;
  title: string;
  body: string;
  category: string;
  link_path: string | null;
  created_at: string;
}

export const NotificationsPage: React.FC = () => {
  const { student } = useCandidate();
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!supabase || !student) return;
    setLoading(true);
    const [nRes, rRes] = await Promise.all([
      supabase
        .from('notifications')
        .select('id, title, body, category, link_path, created_at')
        .order('created_at', { ascending: false })
        .limit(60),
      supabase
        .from('notification_reads')
        .select('notification_id')
        .eq('user_id', student.user_id),
    ]);
    setItems((nRes.data ?? []) as NotificationRow[]);
    setReadIds(
      new Set((rRes.data ?? []).map((r: { notification_id: string }) => r.notification_id))
    );
    setLoading(false);
  }, [student]);

  useEffect(() => {
    load();
  }, [load]);

  const markRead = async (id: string) => {
    if (!supabase || !student || readIds.has(id)) return;
    await supabase
      .from('notification_reads')
      .upsert({ notification_id: id, user_id: student.user_id });
    setReadIds((prev) => new Set(prev).add(id));
  };

  const markAllRead = async () => {
    if (!supabase || !student) return;
    const unread = items.filter((n) => !readIds.has(n.id));
    if (unread.length === 0) return;
    await supabase
      .from('notification_reads')
      .upsert(unread.map((n) => ({ notification_id: n.id, user_id: student.user_id })));
    setReadIds(new Set(items.map((n) => n.id)));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="tva-label text-tva-accent">Updates &amp; History</p>
          <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
            Notifications
          </h1>
          <div className="mt-2 h-0.5 w-16 bg-tva-accent" aria-hidden="true" />
        </div>

        <button
          type="button"
          onClick={markAllRead}
          className="tva-glass inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold hover:border-tva-accent"
        >
          <CheckCheck className="h-3.5 w-3.5 text-tva-accent" aria-hidden="true" />
          <span>Mark All Read</span>
        </button>
      </div>

      {loading ? (
        <p className="text-sm text-tva-muted">Loading notifications…</p>
      ) : items.length === 0 ? (
        <div className="tva-glass rounded-2xl p-6 text-center text-sm text-tva-muted">
          No notifications yet.
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((n) => {
            const isRead = readIds.has(n.id);
            return (
              <div
                key={n.id}
                onClick={() => markRead(n.id)}
                className={`tva-glass cursor-pointer rounded-2xl p-4 text-xs transition-colors ${
                  isRead ? 'opacity-75' : 'border-tva-accent'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <Bell
                      className={`mt-0.5 h-4 w-4 shrink-0 ${isRead ? 'text-tva-muted' : 'text-tva-accent'}`}
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-semibold text-tva-text">{n.title}</p>
                      <p className="mt-0.5 text-tva-muted">{n.body}</p>
                      {n.link_path && (
                        <Link
                          to={n.link_path}
                          className="mt-1 inline-block font-semibold text-tva-accent hover:underline"
                        >
                          Open →
                        </Link>
                      )}
                    </div>
                  </div>
                  <span className="shrink-0 text-[10px] text-tva-muted">
                    {new Date(n.created_at).toLocaleDateString()}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
