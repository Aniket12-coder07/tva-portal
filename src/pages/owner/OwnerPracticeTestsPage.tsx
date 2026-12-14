import React, { useCallback, useEffect, useState } from 'react';
import { ListChecks, Plus, Trash2, Upload } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../auth/AuthContext';

const TOPICS = [
  'OIR',
  'PPDT',
  'TAT/WAT/SRT/SDT',
  'GTO',
  'Interview',
  'Current Affairs',
] as const;

interface QuestionDraft {
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: 'A' | 'B' | 'C' | 'D';
  explanation: string;
}

interface PracticeTestRow {
  id: string;
  title: string;
  topic: string;
  duration_minutes: number;
  is_published: boolean;
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export const OwnerPracticeTestsPage: React.FC = () => {
  const { user, staff } = useAuth();
  const [tests, setTests] = useState<PracticeTestRow[]>([]);
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState<string>('OIR');
  const [durationMinutes, setDurationMinutes] = useState(15);
  const [questions, setQuestions] = useState<QuestionDraft[]>([
    {
      question_text: '',
      option_a: '',
      option_b: '',
      option_c: '',
      option_d: '',
      correct_option: 'A',
      explanation: '',
    },
  ]);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadTests = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase
      .from('practice_tests')
      .select('id, title, topic, duration_minutes, is_published')
      .order('created_at', { ascending: false });
    setTests((data ?? []) as PracticeTestRow[]);
  }, []);

  useEffect(() => {
    loadTests();
  }, [loadTests]);

  const handleCsvImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);

    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) {
      setErrorMsg('CSV must contain a header row and at least one question row.');
      return;
    }

    const imported: QuestionDraft[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]);
      if (cols.length < 6) continue;
      const correct = cols[5].toUpperCase();
      if (!['A', 'B', 'C', 'D'].includes(correct)) continue;
      imported.push({
        question_text: cols[0],
        option_a: cols[1],
        option_b: cols[2],
        option_c: cols[3],
        option_d: cols[4],
        correct_option: correct as 'A' | 'B' | 'C' | 'D',
        explanation: cols[6] ?? '',
      });
    }

    if (imported.length === 0) {
      setErrorMsg('No valid rows found in CSV. Format: question,option_a,option_b,option_c,option_d,correct_option,explanation');
      return;
    }
    setQuestions(imported);
  };

  const handleCreateTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !user) return;
    setErrorMsg(null);

    const validQs = questions.filter(
      (q) => q.question_text.trim() && q.option_a.trim() && q.option_b.trim() && q.option_c.trim() && q.option_d.trim()
    );
    if (validQs.length === 0) {
      setErrorMsg('Add at least one complete question with all 4 options.');
      return;
    }

    setSaving(true);
    const { data: testRow, error: tErr } = await supabase
      .from('practice_tests')
      .insert({
        title: title.trim(),
        topic,
        duration_minutes: durationMinutes,
        is_published: true,
        created_by: user.id,
      })
      .select()
      .single();

    if (tErr || !testRow) {
      setErrorMsg(tErr?.message ?? 'Failed to create test.');
      setSaving(false);
      return;
    }

    const qRows = validQs.map((q, idx) => ({
      test_id: testRow.id,
      question_text: q.question_text.trim(),
      option_a: q.option_a.trim(),
      option_b: q.option_b.trim(),
      option_c: q.option_c.trim(),
      option_d: q.option_d.trim(),
      correct_option: q.correct_option,
      explanation: q.explanation.trim(),
      sort_order: idx,
    }));

    const { error: qErr } = await supabase.from('practice_questions').insert(qRows);
    if (qErr) {
      setErrorMsg(qErr.message);
      setSaving(false);
      return;
    }

    if (staff?.role === 'owner') {
      await supabase.from('audit_log').insert({
        actor_id: user.id,
        actor_role: 'owner',
        action: 'practice_test_created',
        target_type: 'practice_test',
        target_id: testRow.id,
        details: { title: testRow.title, questionCount: qRows.length },
      });
    }

    setTitle('');
    setQuestions([
      {
        question_text: '',
        option_a: '',
        option_b: '',
        option_c: '',
        option_d: '',
        correct_option: 'A',
        explanation: '',
      },
    ]);
    setSaving(false);
    await loadTests();
  };

  const handleTogglePublish = async (row: PracticeTestRow) => {
    if (!supabase) return;
    await supabase
      .from('practice_tests')
      .update({ is_published: !row.is_published })
      .eq('id', row.id);
    await loadTests();
  };

  const handleDelete = async (row: PracticeTestRow) => {
    if (!supabase) return;
    if (!window.confirm(`Delete practice test "${row.title}"?`)) return;
    await supabase.from('practice_tests').delete().eq('id', row.id);
    await loadTests();
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="tva-label text-tva-accent">Staff Test Builder</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          Practice Tests
        </h1>
        <div className="mt-2 h-0.5 w-16 bg-tva-accent" aria-hidden="true" />
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl border border-red-400/40 bg-red-950/30 p-3 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleCreateTest} className="tva-glass space-y-4 rounded-2xl p-5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold">
            <ListChecks className="h-4 w-4 text-tva-accent" aria-hidden="true" />
            <span>Create Multiple-Choice Test</span>
          </h2>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-tva-border px-3 py-1.5 font-semibold hover:border-tva-accent">
            <Upload className="h-3.5 w-3.5 text-tva-accent" aria-hidden="true" />
            <span>Import CSV</span>
            <input type="file" accept=".csv,text/csv" onChange={handleCsvImport} className="hidden" />
          </label>
        </div>

        <p className="text-[11px] text-tva-muted">
          CSV columns: <code>question,option_a,option_b,option_c,option_d,correct_option,explanation</code>
        </p>

        <div className="grid gap-3 sm:grid-cols-3">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Test title (e.g. OIR Set 1)"
            className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
          />
          <select
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
          >
            {TOPICS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={1}
            max={180}
            value={durationMinutes}
            onChange={(e) => setDurationMinutes(Number(e.target.value))}
            placeholder="Duration (mins)"
            className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
          />
        </div>

        <div className="space-y-3">
          {questions.map((q, idx) => (
            <div key={idx} className="space-y-2 rounded-xl border border-tva-border bg-tva-panel/60 p-3.5">
              <div className="flex items-center justify-between">
                <span className="tva-label text-tva-accent">Question {idx + 1}</span>
                {questions.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setQuestions((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-red-300 hover:underline"
                  >
                    Remove
                  </button>
                )}
              </div>
              <input
                type="text"
                required
                value={q.question_text}
                onChange={(e) =>
                  setQuestions((prev) =>
                    prev.map((item, i) => (i === idx ? { ...item, question_text: e.target.value } : item))
                  )
                }
                placeholder="Question text"
                className="w-full rounded-lg border border-tva-border bg-tva-panel px-3 py-1.5 text-tva-text"
              />
              <div className="grid gap-2 sm:grid-cols-2">
                {(['option_a', 'option_b', 'option_c', 'option_d'] as const).map((field, oIdx) => (
                  <input
                    key={field}
                    type="text"
                    required
                    value={q[field]}
                    onChange={(e) =>
                      setQuestions((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, [field]: e.target.value } : item))
                      )
                    }
                    placeholder={`Option ${String.fromCharCode(65 + oIdx)}`}
                    className="rounded-lg border border-tva-border bg-tva-panel px-3 py-1.5 text-tva-text"
                  />
                ))}
              </div>
              <div className="grid gap-2 sm:grid-cols-[140px_1fr]">
                <select
                  value={q.correct_option}
                  onChange={(e) =>
                    setQuestions((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, correct_option: e.target.value as 'A' | 'B' | 'C' | 'D' } : item
                      )
                    )
                  }
                  className="rounded-lg border border-tva-border bg-tva-panel px-2.5 py-1.5 text-tva-text"
                >
                  <option value="A">Correct: A</option>
                  <option value="B">Correct: B</option>
                  <option value="C">Correct: C</option>
                  <option value="D">Correct: D</option>
                </select>
                <input
                  type="text"
                  value={q.explanation}
                  onChange={(e) =>
                    setQuestions((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, explanation: e.target.value } : item))
                    )
                  }
                  placeholder="Explanation (shown after submission)"
                  className="rounded-lg border border-tva-border bg-tva-panel px-3 py-1.5 text-tva-text"
                />
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() =>
              setQuestions((prev) => [
                ...prev,
                {
                  question_text: '',
                  option_a: '',
                  option_b: '',
                  option_c: '',
                  option_d: '',
                  correct_option: 'A',
                  explanation: '',
                },
              ])
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-tva-border px-3 py-2 font-semibold hover:border-tva-accent"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Question</span>
          </button>

          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-tva-accent px-5 py-2 font-semibold text-tva-accent-contrast"
          >
            {saving ? 'Publishing…' : 'Publish Practice Test'}
          </button>
        </div>
      </form>

      <div className="space-y-2.5">
        {tests.map((t) => (
          <div
            key={t.id}
            className="tva-glass flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 text-xs"
          >
            <div>
              <p className="font-semibold text-tva-text">
                [{t.topic}] {t.title}
              </p>
              <p className="text-[11px] text-tva-muted">{t.duration_minutes} mins</p>
            </div>
            <div className="flex items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={t.is_published}
                  onChange={() => handleTogglePublish(t)}
                  className="h-3.5 w-3.5 accent-tva-accent"
                />
                <span>Published</span>
              </label>
              <button
                type="button"
                onClick={() => handleDelete(t)}
                className="rounded-lg border border-red-400/40 p-1.5 text-red-300 hover:bg-red-950/40"
                aria-label="Delete test"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
