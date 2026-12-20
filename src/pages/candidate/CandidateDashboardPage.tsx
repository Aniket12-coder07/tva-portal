import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarClock,
  ClipboardList,
  Megaphone,
  PlayCircle,
  TrendingUp,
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

interface VideoRow {
  id: string;
  title: string;
  subject: string | null;
  topic: string | null;
  duration_seconds: number;
  created_at: string;
}

interface ProgressRow {
  video_id: string;
  last_position_seconds: number;
  duration_seconds: number;
  completed: boolean;
  updated_at: string;
  batch_videos?: { title: string; topic: string | null } | null;
}

export const CandidateDashboardPage: React.FC = () => {
  const { student } = useCandidate();
  const [announcements, setAnnouncements] = useState<AnnouncementRow[]>([]);
  const [nextClass, setNextClass] = useState<ScheduleRow | null>(null);
  const [openAssignments, setOpenAssignments] = useState<TodoAssignment[]>([]);
  const [enrolledBatches, setEnrolledBatches] = useState<string[]>([]);
  const [recentVideos, setRecentVideos] = useState<VideoRow[]>([]);
  const [continueWatching, setContinueWatching] = useState<ProgressRow[]>([]);
  const [stats, setStats] = useState({
    completedVideos: 0,
    totalVideos: 0,
    submittedAssignments: 0,
    totalAssignments: 0,
    avgScorePct: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadDashboard = async () => {
      if (!supabase || !student) return;
      setLoading(true);

      const [
        annRes,
        schedRes,
        assignRes,
        subRes,
        batchRes,
        vidRes,
        progRes,
        attemptRes,
      ] = await Promise.all([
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
        supabase
          .from('student_batches')
          .select('batches(name)')
          .eq('student_id', student.user_id),
        supabase
          .from('batch_videos')
          .select('id, title, subject, topic, duration_seconds, created_at')
          .order('created_at', { ascending: false })
          .limit(6),
        supabase
          .from('video_progress')
          .select('video_id, last_position_seconds, duration_seconds, completed, updated_at, batch_videos(title, topic)')
          .eq('student_id', student.user_id)
          .order('updated_at', { ascending: false }),
        supabase
          .from('practice_attempts')
          .select('score, total_questions')
          .eq('student_id', student.user_id),
      ]);

      setAnnouncements((annRes.data ?? []) as AnnouncementRow[]);
      setNextClass(((schedRes.data ?? [])[0] as ScheduleRow | undefined) ?? null);

      const batchNames = ((batchRes.data ?? []) as unknown as Array<{ batches?: { name: string } | null }>)
        .map((r) => r.batches?.name)
        .filter((n): n is string => Boolean(n));
      setEnrolledBatches(
        batchNames.length > 0 ? batchNames : student.batches?.name ? [student.batches.name] : []
      );

      const submittedIds = new Set(
        (subRes.data ?? []).map((s: { assignment_id: string }) => s.assignment_id)
      );
      const allAssign = (assignRes.data ?? []) as TodoAssignment[];
      setOpenAssignments(allAssign.filter((a) => !submittedIds.has(a.id)));

      const videos = (vidRes.data ?? []) as VideoRow[];
      setRecentVideos(videos);

      const progress = (progRes.data ?? []) as unknown as ProgressRow[];
      setContinueWatching(progress.filter((p) => !p.completed && p.last_position_seconds > 5).slice(0, 3));

      const completedCount = progress.filter((p) => p.completed).length;
      const attempts = (attemptRes.data ?? []) as Array<{ score: number; total_questions: number }>;
      const avgPct =
        attempts.length > 0
          ? Math.round(
              attempts.reduce((sum, a) => sum + (a.score / Math.max(1, a.total_questions)) * 100, 0) /
                attempts.length
            )
          : 0;

      setStats({
        completedVideos: completedCount,
        totalVideos: videos.length,
        submittedAssignments: submittedIds.size,
        totalAssignments: allAssign.length,
        avgScorePct: avgPct,
      });

      setLoading(false);
    };

    loadDashboard();
  }, [student]);

  const watchPct =
    stats.totalVideos > 0 ? Math.min(100, Math.round((stats.completedVideos / stats.totalVideos) * 100)) : 0;

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          {enrolledBatches.map((b) => (
            <span
              key={b}
              className="tva-label rounded-full border border-tva-accent/40 px-2.5 py-0.5 text-tva-accent"
            >
              {b}
            </span>
          ))}
          {student?.student_code && (
            <span className="font-mono text-[11px] text-tva-muted">{student.student_code}</span>
          )}
        </div>
        <h1 className="mt-1.5 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          Welcome, {student?.name}
        </h1>
        <div className="mt-2 h-0.5 w-16 bg-tva-accent" aria-hidden="true" />
      </div>

      {/* Learning Progress Summary */}
      <section className="grid gap-3 sm:grid-cols-3" aria-label="Learning progress">
        <div className="tva-glass rounded-2xl p-4">
          <p className="tva-label flex items-center gap-1.5 text-tva-accent">
            <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
            Lecture Progress
          </p>
          <p className="mt-1 font-display text-2xl font-bold">{watchPct}%</p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-tva-panel">
            <div className="h-full bg-tva-accent transition-all" style={{ width: `${watchPct}%` }} />
          </div>
          <p className="mt-1 text-[11px] text-tva-muted">
            {stats.completedVideos} of {stats.totalVideos} recent lectures completed
          </p>
        </div>

        <div className="tva-glass rounded-2xl p-4">
          <p className="tva-label text-tva-accent">Assignments</p>
          <p className="mt-1 font-display text-2xl font-bold">
            {stats.submittedAssignments} / {stats.totalAssignments}
          </p>
          <p className="mt-1 text-[11px] text-tva-muted">Submitted assignments</p>
        </div>

        <div className="tva-glass rounded-2xl p-4">
          <p className="tva-label text-tva-accent">Avg. Practice Score</p>
          <p className="mt-1 font-display text-2xl font-bold">{stats.avgScorePct}%</p>
          <p className="mt-1 text-[11px] text-tva-muted">Across completed MCQ tests</p>
        </div>
      </section>

      {/* Continue Watching */}
      {continueWatching.length > 0 && (
        <section className="space-y-3" aria-label="Continue watching">
          <h2 className="tva-label text-tva-accent">Continue Watching</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {continueWatching.map((p) => {
              const pct =
                p.duration_seconds > 0
                  ? Math.min(100, Math.round((p.last_position_seconds / p.duration_seconds) * 100))
                  : 0;
              return (
                <Link
                  key={p.video_id}
                  to={`/candidate/recordings?video=${p.video_id}`}
                  className="tva-glass rounded-2xl p-4 transition-colors hover:border-tva-accent"
                >
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-tva-text">
                    <PlayCircle className="h-4 w-4 shrink-0 text-tva-accent" aria-hidden="true" />
                    <span className="truncate">{p.batch_videos?.title ?? 'Lecture'}</span>
                  </p>
                  <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-tva-panel">
                    <div className="h-full bg-tva-accent" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="mt-1 text-[11px] text-tva-muted">{pct}% watched · Click to resume</p>
                </Link>
              );
            })}
          </div>
        </section>
      )}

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

      {/* Recently Uploaded Lectures */}
      {recentVideos.length > 0 && (
        <section className="tva-glass space-y-3 rounded-2xl p-5" aria-label="Recently uploaded lectures">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold">
              <PlayCircle className="h-4 w-4 text-tva-accent" aria-hidden="true" />
              <span>Recently Uploaded Lectures</span>
            </h2>
            <Link to="/candidate/recordings" className="text-xs font-semibold text-tva-accent hover:underline">
              View All
            </Link>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {recentVideos.map((v) => (
              <Link
                key={v.id}
                to={`/candidate/recordings?video=${v.id}`}
                className="rounded-xl border border-tva-border bg-tva-panel/70 p-3 text-xs transition-colors hover:border-tva-accent"
              >
                <p className="font-semibold text-tva-text truncate">{v.title}</p>
                <p className="mt-0.5 text-[11px] text-tva-muted">
                  {[v.subject, v.topic].filter(Boolean).join(' · ') || 'Class Lecture'}
                </p>
              </Link>
            ))}
          </div>
        </section>
      )}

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
