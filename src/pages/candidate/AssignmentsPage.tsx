import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Clock, FileCheck } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useCandidate } from '../../auth/CandidateContext';

interface AssignmentItem {
  id: string;
  title: string;
  description: string | null;
  due_at: string | null;
  submission?: {
    id: string;
    status: 'submitted' | 'reviewed';
    score: string | null;
  };
}

export const AssignmentsPage: React.FC = () => {
  const { student } = useCandidate();
  const [items, setItems] = useState<AssignmentItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      if (!supabase || !student) return;
      setLoading(true);
      const [assignRes, subRes] = await Promise.all([
        supabase
          .from('assignments')
          .select('id, title, description, due_at')
          .order('created_at', { ascending: false }),
        supabase
          .from('submissions')
          .select('id, assignment_id, status, score')
          .eq('student_id', student.user_id),
      ]);

      const subMap = new Map<string, { id: string; status: 'submitted' | 'reviewed'; score: string | null }>();
      (subRes.data ?? []).forEach((s: { id: string; assignment_id: string; status: 'submitted' | 'reviewed'; score: string | null }) => {
        subMap.set(s.assignment_id, s);
      });

      const merged = ((assignRes.data ?? []) as AssignmentItem[]).map((a) => ({
        ...a,
        submission: subMap.get(a.id),
      }));

      setItems(merged);
      setLoading(false);
    };

    load();
  }, [student]);

  return (
    <div className="space-y-6">
      <div>
        <p className="tva-label text-tva-accent">Batch Practice</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          Assignments
        </h1>
        <div className="mt-2 h-0.5 w-16 bg-tva-accent" aria-hidden="true" />
      </div>

      {loading ? (
        <p className="text-sm text-tva-muted">Loading assignments…</p>
      ) : items.length === 0 ? (
        <div className="tva-glass rounded-2xl p-6 text-center text-sm text-tva-muted">
          No assignments posted for your batch yet.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const sub = item.submission;
            return (
              <Link
                key={item.id}
                to={`/candidate/assignments/${item.id}`}
                className="tva-glass flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5 transition-colors hover:border-tva-accent"
              >
                <div className="space-y-1">
                  <h2 className="font-display text-lg font-bold text-tva-text">{item.title}</h2>
                  {item.description && (
                    <p className="line-clamp-2 text-xs text-tva-muted">{item.description}</p>
                  )}
                  <p className="text-[11px] text-tva-muted">
                    {item.due_at
                      ? `Due: ${new Date(item.due_at).toLocaleString()}`
                      : 'No due date'}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  {sub?.status === 'reviewed' ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-tva-accent px-3 py-1 text-xs font-semibold text-tva-accent-contrast">
                      <FileCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Reviewed{sub.score ? ` · ${sub.score}` : ''}
                    </span>
                  ) : sub?.status === 'submitted' ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-tva-accent px-3 py-1 text-xs font-semibold text-tva-accent">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Submitted
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-tva-border px-3 py-1 text-xs font-medium text-tva-muted">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      Pending
                    </span>
                  )}
                  <ArrowRight className="h-4 w-4 text-tva-accent" aria-hidden="true" />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
};
