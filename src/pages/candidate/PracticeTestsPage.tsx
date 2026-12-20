import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BarChart3, Clock, History, ListChecks } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useCandidate } from '../../auth/CandidateContext';

const TOPICS = [
  'ALL',
  'OIR',
  'PPDT',
  'TAT/WAT/SRT/SDT',
  'GTO',
  'Interview',
  'Current Affairs',
] as const;

interface PracticeTestRow {
  id: string;
  title: string;
  topic: string;
  duration_minutes: number;
  is_timed: boolean;
}

interface AttemptRow {
  id: string;
  test_id: string;
  score: number;
  total_questions: number;
  submitted_at: string;
  practice_tests?: { title: string; topic: string } | null;
}

export const PracticeTestsPage: React.FC = () => {
  const { student } = useCandidate();
  const [tests, setTests] = useState<PracticeTestRow[]>([]);
  const [attempts, setAttempts] = useState<AttemptRow[]>([]);
  const [topicFilter, setTopicFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      if (!supabase || !student) return;
      setLoading(true);
      const [tRes, aRes] = await Promise.all([
        supabase
          .from('practice_tests')
          .select('id, title, topic, duration_minutes, is_timed')
          .eq('is_published', true)
          .order('created_at', { ascending: false }),
        supabase
          .from('practice_attempts')
          .select('id, test_id, score, total_questions, submitted_at, practice_tests(title, topic)')
          .eq('student_id', student.user_id)
          .order('submitted_at', { ascending: false })
          .limit(30),
      ]);
      setTests((tRes.data ?? []) as PracticeTestRow[]);
      setAttempts((aRes.data ?? []) as unknown as AttemptRow[]);
      setLoading(false);
    };
    load();
  }, [student]);

  const topicBreakdown = useMemo(() => {
    const agg: Record<string, { score: number; total: number; attempts: number }> = {};
    attempts.forEach((a) => {
      const topic = a.practice_tests?.topic ?? 'General';
      if (!agg[topic]) agg[topic] = { score: 0, total: 0, attempts: 0 };
      agg[topic].score += a.score;
      agg[topic].total += a.total_questions;
      agg[topic].attempts += 1;
    });
    return Object.entries(agg).map(([topic, d]) => ({
      topic,
      pct: Math.round((d.score / Math.max(1, d.total)) * 100),
      attempts: d.attempts,
    }));
  }, [attempts]);

  const filteredTests = tests.filter(
    (t) => topicFilter === 'ALL' || t.topic === topicFilter
  );

  return (
    <div className="space-y-8">
      <div>
        <p className="tva-label text-tva-accent">Self Assessment</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          Practice Tests
        </h1>
        <div className="mt-2 h-0.5 w-16 bg-tva-accent" aria-hidden="true" />
      </div>

      {/* Topic-wise Performance Breakdown */}
      {topicBreakdown.length > 0 && (
        <section className="tva-glass space-y-3 rounded-2xl p-5" aria-label="Performance tracking">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold">
            <BarChart3 className="h-4 w-4 text-tva-accent" aria-hidden="true" />
            <span>Performance by Topic</span>
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {topicBreakdown.map((item) => (
              <div key={item.topic} className="rounded-xl border border-tva-border bg-tva-panel/60 p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-tva-text">{item.topic}</span>
                  <span className="font-bold text-tva-accent">{item.pct}%</span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-tva-bg">
                  <div className="h-full bg-tva-accent" style={{ width: `${item.pct}%` }} />
                </div>
                <p className="mt-1 text-[10px] text-tva-muted">{item.attempts} attempt(s)</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Topic Filter */}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter practice tests by topic">
        {TOPICS.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTopicFilter(t)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              topicFilter === t
                ? 'bg-tva-accent text-tva-accent-contrast'
                : 'border border-tva-border bg-tva-panel text-tva-text hover:border-tva-accent'
            }`}
          >
            {t === 'ALL' ? 'All Topics' : t}
          </button>
        ))}
      </div>

      {/* Available Tests */}
      <section className="space-y-3" aria-label="Available practice tests">
        <h2 className="tva-label flex items-center gap-1.5 text-tva-accent">
          <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
          Available Tests
        </h2>
        {loading ? (
          <p className="text-sm text-tva-muted">Loading tests…</p>
        ) : filteredTests.length === 0 ? (
          <div className="tva-glass rounded-2xl p-6 text-center text-sm text-tva-muted">
            No practice tests published for this topic yet.
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {filteredTests.map((t) => (
              <Link
                key={t.id}
                to={`/candidate/practice/${t.id}`}
                className="tva-glass flex items-center justify-between rounded-2xl p-4 transition-colors hover:border-tva-accent"
              >
                <div>
                  <span className="tva-label rounded-full border border-tva-accent/40 px-2 py-0.5 text-tva-accent">
                    {t.topic}
                  </span>
                  <h3 className="mt-2 font-display text-base font-bold text-tva-text">
                    {t.title}
                  </h3>
                  <p className="mt-1 flex items-center gap-1 text-xs text-tva-muted">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    {t.is_timed ? `${t.duration_minutes} minutes (Timed)` : 'Untimed Practice'}
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 text-tva-accent" aria-hidden="true" />
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Past Attempts */}
      <section className="tva-glass space-y-3 rounded-2xl p-5" aria-label="Past scores">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold">
          <History className="h-4 w-4 text-tva-accent" aria-hidden="true" />
          <span>Past Scores</span>
        </h2>
        {attempts.length === 0 ? (
          <p className="text-xs text-tva-muted">You haven't completed any practice tests yet.</p>
        ) : (
          <div className="space-y-2">
            {attempts.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-tva-border bg-tva-panel/60 px-3.5 py-2.5 text-xs"
              >
                <div>
                  <p className="font-semibold text-tva-text">
                    {a.practice_tests?.title ?? 'Practice Test'}
                  </p>
                  <p className="text-[11px] text-tva-muted">
                    {new Date(a.submitted_at).toLocaleString()}
                  </p>
                </div>
                <span className="rounded-full bg-tva-accent px-3 py-1 font-semibold text-tva-accent-contrast">
                  {a.score} / {a.total_questions}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
