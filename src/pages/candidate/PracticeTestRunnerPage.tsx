import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Clock, XCircle } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { callEdgeFunction } from '../../lib/edgeFunctions';
import { ProtectedContentGuard } from '../../components/protected/ProtectedContentGuard';

interface TestMeta {
  id: string;
  title: string;
  topic: string;
  duration_minutes: number;
  is_timed: boolean;
}

interface QuestionRow {
  id: string;
  question_text: string;
  image_path: string | null;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  sort_order: number;
}

interface ReviewItem {
  id: string;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  selected_option: string | null;
  correct_option: string;
  explanation: string;
  is_correct: boolean;
}

export const PracticeTestRunnerPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [test, setTest] = useState<TestMeta | null>(null);
  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [answers, setAnswers] = useState<Record<string, 'A' | 'B' | 'C' | 'D'>>({});
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [startedAt] = useState<string>(() => new Date().toISOString());

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<{
    score: number;
    total: number;
    review: ReviewItem[];
  } | null>(null);

  useEffect(() => {
    const load = async () => {
      if (!supabase || !id) return;
      setLoading(true);
      const [tRes, qRes] = await Promise.all([
        supabase
          .from('practice_tests')
          .select('id, title, topic, duration_minutes, is_timed')
          .eq('id', id)
          .maybeSingle(),
        supabase
          .from('student_practice_questions')
          .select('*')
          .eq('test_id', id)
          .order('sort_order', { ascending: true }),
      ]);

      const meta = (tRes.data as TestMeta | null) ?? null;
      const qList = (qRes.data ?? []) as QuestionRow[];
      setTest(meta);
      setQuestions(qList);
      if (meta && meta.is_timed) {
        setSecondsLeft(meta.duration_minutes * 60);
      }

      // Fetch signed URLs for image-based MCQ questions
      const urls: Record<string, string> = {};
      await Promise.all(
        qList
          .filter((q) => q.image_path)
          .map(async (q) => {
            const res = await callEdgeFunction<{ signedUrl?: string }>(
              'get-signed-material-url',
              { kind: 'question_image', id: q.id },
              { requireAuth: true }
            );
            if (res.ok && res.data?.signedUrl) {
              urls[q.id] = res.data.signedUrl;
            }
          })
      );
      setImageUrls(urls);
      setLoading(false);
    };
    load();
  }, [id]);

  const handleSubmit = useCallback(async () => {
    if (!test || submitting || result) return;
    setSubmitting(true);
    setErrorMsg(null);

    const res = await callEdgeFunction<{
      attempt?: { score: number; total_questions: number };
      review?: ReviewItem[];
    }>(
      'submit-practice-test',
      { testId: test.id, answers, startedAt },
      { requireAuth: true }
    );

    if (!res.ok || !res.data?.attempt || !res.data?.review) {
      setErrorMsg(res.error ?? 'Failed to grade practice test.');
      setSubmitting(false);
      return;
    }

    setResult({
      score: res.data.attempt.score,
      total: res.data.attempt.total_questions,
      review: res.data.review,
    });
    setSubmitting(false);
  }, [test, submitting, result, answers, startedAt]);

  useEffect(() => {
    if (secondsLeft === null || result || !test?.is_timed) return;
    if (secondsLeft <= 0) {
      handleSubmit();
      return;
    }
    const timer = setTimeout(() => setSecondsLeft((s) => (s !== null ? s - 1 : null)), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft, result, test?.is_timed, handleSubmit]);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (loading) {
    return <p className="text-sm text-tva-muted">Loading practice test…</p>;
  }

  if (!test) {
    return (
      <div className="tva-glass rounded-2xl p-6 text-sm text-tva-muted">
        Practice test not found.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/candidate/practice"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-tva-accent hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Practice Tests</span>
        </Link>

        {!result && test.is_timed && secondsLeft !== null && (
          <div
            role="timer"
            aria-live="polite"
            className="tva-glass inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 font-mono text-xs font-bold text-tva-accent"
          >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{formatTimer(secondsLeft)}</span>
          </div>
        )}
      </div>

      <div>
        <p className="tva-label text-tva-accent">
          {test.topic} · {test.is_timed ? 'Timed' : 'Untimed'}
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase">{test.title}</h1>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl border border-red-400/40 bg-red-950/30 p-3 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {result ? (
        <ProtectedContentGuard>
          <div className="space-y-4 p-4">
            <div className="tva-glass rounded-2xl border-tva-accent p-5 text-center">
              <p className="tva-label text-tva-accent">Test Completed</p>
              <p className="mt-1 font-display text-3xl font-bold text-tva-text">
                {result.score} / {result.total}
              </p>
              <p className="mt-1 text-xs text-tva-muted">
                {Math.round((result.score / Math.max(1, result.total)) * 100)}% Accuracy
              </p>
            </div>

            {result.review.map((q, idx) => (
              <article key={q.id} className="tva-glass space-y-2.5 rounded-2xl p-5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold text-tva-text">
                    Q{idx + 1}. {q.question_text}
                  </p>
                  {q.is_correct ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-label="Correct" />
                  ) : (
                    <XCircle className="h-4 w-4 shrink-0 text-red-400" aria-label="Incorrect" />
                  )}
                </div>

                {imageUrls[q.id] && (
                  <img
                    src={imageUrls[q.id]}
                    alt={`Question ${idx + 1}`}
                    className="max-h-64 rounded-xl object-contain"
                  />
                )}

                <div className="grid gap-1.5 sm:grid-cols-2">
                  {(['A', 'B', 'C', 'D'] as const).map((opt) => {
                    const text =
                      opt === 'A'
                        ? q.option_a
                        : opt === 'B'
                        ? q.option_b
                        : opt === 'C'
                        ? q.option_c
                        : q.option_d;
                    const isCorrectOpt = q.correct_option === opt;
                    const isSelectedWrong = q.selected_option === opt && !isCorrectOpt;
                    return (
                      <div
                        key={opt}
                        className={`rounded-xl border px-3 py-2 ${
                          isCorrectOpt
                            ? 'border-emerald-400/60 bg-emerald-950/30 text-emerald-200'
                            : isSelectedWrong
                            ? 'border-red-400/60 bg-red-950/30 text-red-200'
                            : 'border-tva-border bg-tva-panel/50 text-tva-muted'
                        }`}
                      >
                        <strong>{opt}.</strong> {text}
                      </div>
                    );
                  })}
                </div>

                {q.explanation && (
                  <p className="rounded-xl border border-tva-border bg-tva-panel p-3 text-tva-muted">
                    <strong className="text-tva-accent">Explanation:</strong> {q.explanation}
                  </p>
                )}
              </article>
            ))}
          </div>
        </ProtectedContentGuard>
      ) : (
        <ProtectedContentGuard>
          <div className="space-y-4 p-4">
            {questions.map((q, idx) => (
              <fieldset key={q.id} className="tva-glass space-y-3 rounded-2xl p-5 text-xs">
                <legend className="px-1 font-semibold text-tva-text">
                  Q{idx + 1}. {q.question_text}
                </legend>
                {imageUrls[q.id] && (
                  <img
                    src={imageUrls[q.id]}
                    alt={`Question ${idx + 1}`}
                    className="max-h-64 rounded-xl object-contain"
                  />
                )}
                <div className="grid gap-2 sm:grid-cols-2">
                  {(['A', 'B', 'C', 'D'] as const).map((opt) => {
                    const text =
                      opt === 'A'
                        ? q.option_a
                        : opt === 'B'
                        ? q.option_b
                        : opt === 'C'
                        ? q.option_c
                        : q.option_d;
                    const chosen = answers[q.id] === opt;
                    return (
                      <label
                        key={opt}
                        className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 transition-colors ${
                          chosen
                            ? 'border-tva-accent bg-tva-panel font-semibold text-tva-text'
                            : 'border-tva-border bg-tva-panel/50 text-tva-muted hover:border-tva-accent/60'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`q-${q.id}`}
                          value={opt}
                          checked={chosen}
                          onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                          className="accent-tva-accent"
                        />
                        <span>
                          <strong>{opt}.</strong> {text}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ))}

            <button
              type="button"
              disabled={submitting || questions.length === 0}
              onClick={handleSubmit}
              className="w-full rounded-xl bg-tva-accent px-5 py-3 text-sm font-semibold text-tva-accent-contrast hover:opacity-90 disabled:opacity-50"
            >
              {submitting ? 'Submitting & Grading…' : 'Submit Practice Test'}
            </button>
          </div>
        </ProtectedContentGuard>
      )}
    </div>
  );
};
