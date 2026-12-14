import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarClock,
  ClipboardList,
  Megaphone,
  Video,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useCandidate } from '../../auth/CandidateContext';

interface AnnouncementRow {
  id: string;
  title: string;
  body: string;
  created_at: string;
}

interface ScheduleRow {
  id: string;
  title: string;
  starts_at: string;
  meet_url: string;
}

interface TodoAssignment {
  id: string;
  title: string;
  due_at: string | null;
}

export const CandidateDashboardPage: React.FC = () => {
  const { student } = useCandidate();
  const [announcements, setAnnouncements] = useState<AnnouncementRow[]>([]);
  const [nextClass, setNextClass] = useState<ScheduleRow | null>(null);
  const [openAssignments, setOpenAssignments] = useState<TodoAssignment[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadDashboard = async () => {
      if (!supabase || !student) return;
      setLoading(true);

      const [annRes, schedRes, assignRes, subRes] = await Promise.all([
        supabase
          .from('announcements')
          .select('id, title, body, created_at')
          .order('created_at', { ascending: false })
          .limit(5),
        supabase
          .from('schedule')
          .select('id, title, starts_at, meet_url')
          .gte('starts_at', new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString())
          .order('starts_at', { ascending: true })
          .limit(1),
        supabase
          .from('assignments')
          .select('id, title, due_at')
          .order('due_at', { ascending: true }),
        supabase
          .from('submissions')
          .select('assignment_id, status')
          .eq('student_id', student.user_id),
      ]);

      setAnnouncements((annRes.data ?? []) as AnnouncementRow[]);
      setNextClass(((schedRes.data ?? [])[0] as ScheduleRow | undefined) ?? null);

      const submittedIds = new Set(
        (subRes.data ?? []).map((s: { assignment_id: string }) => s.assignment_id)
      );
      const pending = ((assignRes.data ?? []) as TodoAssignment[]).filter(
        (a) => !submittedIds.has(a.id)
      );
      setOpenAssignments(pending);
      setLoading(false);
    };

    loadDashboard();
  }, [student]);

  return (
    <div className="space-y-6">
      <div>
        <p className="tva-label text-tva-accent">
          {student?.batches?.name ?? 'Batch Portal'}
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          Welcome, {student?.name}
        </h1>
        <div className="mt-2 h-0.5 w-16 bg-tva-accent" aria-hidden="true" />
      </div>

      {/* Next Class Card */}
      <section className="tva-glass rounded-2xl p-5" aria-label="Next scheduled class">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="tva-label flex items-center gap-1.5 text-tva-accent">
              <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
              Next Live Class
            </p>
            {loading ? (
              <p className="text-sm text-tva-muted">Loading schedule…</p>
            ) : nextClass ? (
              <>
                <h2 className="font-display text-xl font-bold">{nextClass.title}</h2>
                <p className="text-xs text-tva-muted">
                  {new Date(nextClass.starts_at).toLocaleString()}
                </p>
              </>
            ) : (
              <p className="text-sm text-tva-muted">No upcoming classes scheduled yet.</p>
            )}
          </div>

          {nextClass && (
            <a
              href={nextClass.meet_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl bg-tva-accent px-4 py-2.5 text-xs font-semibold text-tva-accent-contrast hover:opacity-90"
            >
              <Video className="h-4 w-4" aria-hidden="true" />
              <span>Join on Google Meet</span>
            </a>
          )}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Announcements */}
        <section className="tva-glass rounded-2xl p-5" aria-label="Announcements">
          <div className="mb-3 flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-tva-accent" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold">Announcements</h2>
          </div>
          {loading ? (
            <p className="text-xs text-tva-muted">Loading…</p>
          ) : announcements.length === 0 ? (
            <p className="text-xs text-tva-muted">No announcements yet.</p>
          ) : (
            <div className="space-y-3">
              {announcements.map((a) => (
                <article
                  key={a.id}
                  className="rounded-xl border border-tva-border bg-tva-panel/70 p-3.5"
                >
                  <p className="text-sm font-semibold text-tva-text">{a.title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-tva-muted">{a.body}</p>
                  <p className="mt-1.5 text-[10px] text-tva-muted">
                    {new Date(a.created_at).toLocaleDateString()}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* To Do: Open Assignments */}
        <section className="tva-glass rounded-2xl p-5" aria-label="To do assignments">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-tva-accent" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold">To Do (Assignments)</h2>
            </div>
            <Link
              to="/candidate/assignments"
              className="text-xs font-semibold text-tva-accent hover:underline"
            >
              View All
            </Link>
          </div>
          {loading ? (
            <p className="text-xs text-tva-muted">Loading…</p>
          ) : openAssignments.length === 0 ? (
            <p className="text-xs text-tva-muted">All assignments are submitted.</p>
          ) : (
            <div className="space-y-2.5">
              {openAssignments.map((a) => (
                <Link
                  key={a.id}
                  to={`/candidate/assignments/${a.id}`}
                  className="flex items-center justify-between rounded-xl border border-tva-border bg-tva-panel/70 p-3.5 transition-colors hover:border-tva-accent"
                >
                  <div>
                    <p className="text-sm font-semibold text-tva-text">{a.title}</p>
                    <p className="text-[11px] text-tva-muted">
                      {a.due_at ? `Due ${new Date(a.due_at).toLocaleDateString()}` : 'Open'}
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 text-tva-accent" aria-hidden="true" />
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
