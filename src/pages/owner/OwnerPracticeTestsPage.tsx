import React, { useCallback, useEffect, useState } from 'react';
import { Image as ImageIcon, ListChecks, Pencil, Plus, Trash2, Upload, X } from 'lucide-react';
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
  id?: string;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: 'A' | 'B' | 'C' | 'D';
  explanation: string;
  image_path?: string | null;
  imageFile?: File | null;
}

interface PracticeTestRow {
  id: string;
  title: string;
  topic: string;
  batch_id: string | null;
  is_timed: boolean;
  duration_minutes: number;
  is_published: boolean;
}

interface BatchOption {
  id: string;
  name: string;
}

function emptyQuestion(): QuestionDraft {
  return {
    question_text: '',
    option_a: '',
    option_b: '',
    option_c: '',
    option_d: '',
    correct_option: 'A',
    explanation: '',
    image_path: null,
    imageFile: null,
  };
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
  const isOwner = staff?.role === 'owner';
  const [tests, setTests] = useState<PracticeTestRow[]>([]);
  const [batches, setBatches] = useState<BatchOption[]>([]);
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState<string>('OIR');
  const [batchId, setBatchId] = useState<string>('ALL');
  const [isTimed, setIsTimed] = useState(true);
  const [durationMinutes, setDurationMinutes] = useState(15);
  const [questions, setQuestions] = useState<QuestionDraft[]>([emptyQuestion()]);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Edit existing test questions state
  const [editingTest, setEditingTest] = useState<PracticeTestRow | null>(null);
  const [editQuestions, setEditQuestions] = useState<QuestionDraft[]>([]);
  const [savingEdit, setSavingEdit] = useState(false);

  const loadTests = useCallback(async () => {
    if (!supabase) return;
    const [testRes, batchRes] = await Promise.all([
      supabase
        .from('practice_tests')
        .select('id, title, topic, batch_id, is_timed, duration_minutes, is_published')
        .order('created_at', { ascending: false }),
      supabase.from('batches').select('id, name').order('name'),
    ]);
    setTests((testRes.data ?? []) as PracticeTestRow[]);
    setBatches((batchRes.data ?? []) as BatchOption[]);
  }, []);

  useEffect(() => {
    loadTests();
  }, [loadTests]);

  const batchNameById = new Map(batches.map((b) => [b.id, b.name]));

  const uploadQuestionImage = async (file: File): Promise<string> => {
    if (!supabase) throw new Error('Supabase not configured');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      throw new Error('Question images must be JPG, PNG, or WebP.');
    }
    if (file.size > 10 * 1024 * 1024) {
      throw new Error('Question image must be 10 MB or smaller.');
    }
    const ext = file.name.split('.').pop()?.toLowerCase() ?? 'jpg';
    const path = `mcq/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage
      .from('question-images')
      .upload(path, file, { contentType: file.type });
    if (error) throw new Error(error.message);
    return path;
  };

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
    try {
      const targetBatch = isOwner && batchId !== 'ALL' ? batchId : null;
      const { data: testRow, error: tErr } = await supabase
        .from('practice_tests')
        .insert({
          title: title.trim(),
          topic,
          batch_id: targetBatch,
          is_timed: isTimed,
          duration_minutes: isTimed ? durationMinutes : 0,
          is_published: true,
          created_by: user.id,
        })
        .select()
        .single();

      if (tErr || !testRow) {
        throw new Error(tErr?.message ?? 'Failed to create test.');
      }

      const qRows = [];
      for (let idx = 0; idx < validQs.length; idx++) {
        const q = validQs[idx];
        const imagePath = q.imageFile ? await uploadQuestionImage(q.imageFile) : q.image_path ?? null;
        qRows.push({
          test_id: testRow.id,
          question_text: q.question_text.trim(),
          image_path: imagePath,
          option_a: q.option_a.trim(),
          option_b: q.option_b.trim(),
          option_c: q.option_c.trim(),
          option_d: q.option_d.trim(),
          correct_option: q.correct_option,
          explanation: q.explanation.trim(),
          sort_order: idx,
        });
      }

      const { error: qErr } = await supabase.from('practice_questions').insert(qRows);
      if (qErr) throw new Error(qErr.message);

      if (staff?.role === 'owner') {
        await supabase.from('audit_log').insert({
          actor_id: user.id,
          actor_role: 'owner',
          action: 'practice_test_created',
          target_type: 'practice_test',
          target_id: testRow.id,
          details: { title: testRow.title, questionCount: qRows.length, batch_id: targetBatch, is_timed: isTimed },
        });
      }

      setTitle('');
      setBatchId('ALL');
      setIsTimed(true);
      setQuestions([emptyQuestion()]);
      await loadTests();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create test.');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenEdit = async (test: PracticeTestRow) => {
    if (!supabase) return;
    setErrorMsg(null);
    const { data, error } = await supabase
      .from('practice_questions')
      .select('id, question_text, image_path, option_a, option_b, option_c, option_d, correct_option, explanation')
      .eq('test_id', test.id)
      .order('sort_order', { ascending: true });
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setEditingTest(test);
    setEditQuestions(
      ((data ?? []) as QuestionDraft[]).map((q) => ({ ...q, imageFile: null }))
    );
  };

  const handleSaveEditQuestions = async () => {
    if (!supabase || !editingTest) return;
    setSavingEdit(true);
    setErrorMsg(null);
    try {
      const validQs = editQuestions.filter(
        (q) => q.question_text.trim() && q.option_a.trim() && q.option_b.trim() && q.option_c.trim() && q.option_d.trim()
      );
      if (validQs.length === 0) {
        throw new Error('Keep at least one complete question.');
      }
      await supabase.from('practice_questions').delete().eq('test_id', editingTest.id);
      const qRows = [];
      for (let idx = 0; idx < validQs.length; idx++) {
        const q = validQs[idx];
        const imagePath = q.imageFile ? await uploadQuestionImage(q.imageFile) : q.image_path ?? null;
        qRows.push({
          test_id: editingTest.id,
          question_text: q.question_text.trim(),
          image_path: imagePath,
          option_a: q.option_a.trim(),
          option_b: q.option_b.trim(),
          option_c: q.option_c.trim(),
          option_d: q.option_d.trim(),
          correct_option: q.correct_option,
          explanation: q.explanation.trim(),
          sort_order: idx,
        });
      }
      const { error } = await supabase.from('practice_questions').insert(qRows);
      if (error) throw new Error(error.message);
      setEditingTest(null);
      setEditQuestions([]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save questions.');
    } finally {
      setSavingEdit(false);
    }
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

        <div className="grid gap-3 sm:grid-cols-4">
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
          {isOwner ? (
            <select
              value={batchId}
              onChange={(e) => setBatchId(e.target.value)}
              className="rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
            >
              <option value="ALL">All Batches</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          ) : (
            <div className="flex items-center rounded-xl border border-tva-border/60 bg-tva-panel/50 px-3 py-2 text-[11px] text-tva-muted">
              All Batches
            </div>
          )}
          <div className="flex items-center gap-2">
            <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={isTimed}
                onChange={(e) => setIsTimed(e.target.checked)}
                className="h-3.5 w-3.5 accent-tva-accent"
              />
              <span>Timed</span>
            </label>
            {isTimed && (
              <input
                type="number"
                min={1}
                max={180}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                placeholder="Mins"
                className="w-full rounded-xl border border-tva-border bg-tva-panel px-2.5 py-2 text-tva-text"
              />
            )}
          </div>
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
              <div className="grid gap-2 sm:grid-cols-[140px_1fr_auto]">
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
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-tva-border px-2.5 py-1.5 text-[11px] hover:border-tva-accent">
                  <ImageIcon className="h-3.5 w-3.5 text-tva-accent" aria-hidden="true" />
                  <span>{q.imageFile ? q.imageFile.name.slice(0, 12) : 'Image (opt)'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      const file = e.target.files?.[0] ?? null;
                      setQuestions((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, imageFile: file } : item))
                      );
                    }}
                    className="hidden"
                  />
                </label>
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
              <p className="text-[11px] text-tva-muted">
                {t.is_timed ? `${t.duration_minutes} mins (Timed)` : 'Untimed Practice'} ·{' '}
                {t.batch_id ? batchNameById.get(t.batch_id) ?? 'Batch' : 'All Batches'}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => handleOpenEdit(t)}
                className="inline-flex items-center gap-1 rounded-lg border border-tva-border px-2.5 py-1 hover:border-tva-accent"
              >
                <Pencil className="h-3 w-3 text-tva-accent" aria-hidden="true" />
                <span>Edit Questions</span>
              </button>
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

      {/* Edit Questions Modal */}
      {editingTest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="tva-glass flex max-h-[90dvh] w-full max-w-3xl flex-col space-y-4 overflow-y-auto rounded-2xl p-6 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold">
                Edit Questions · {editingTest.title}
              </h2>
              <button
                type="button"
                onClick={() => setEditingTest(null)}
                className="rounded-lg p-1 text-tva-muted hover:text-tva-text"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              {editQuestions.map((q, idx) => (
                <div key={idx} className="space-y-2 rounded-xl border border-tva-border bg-tva-panel/60 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="tva-label text-tva-accent">Question {idx + 1}</span>
                    {editQuestions.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setEditQuestions((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-red-300 hover:underline"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={q.question_text}
                    onChange={(e) =>
                      setEditQuestions((prev) =>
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
                        value={q[field]}
                        onChange={(e) =>
                          setEditQuestions((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, [field]: e.target.value } : item))
                          )
                        }
                        placeholder={`Option ${String.fromCharCode(65 + oIdx)}`}
                        className="rounded-lg border border-tva-border bg-tva-panel px-3 py-1.5 text-tva-text"
                      />
                    ))}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-[120px_1fr_auto]">
                    <select
                      value={q.correct_option}
                      onChange={(e) =>
                        setEditQuestions((prev) =>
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
                        setEditQuestions((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, explanation: e.target.value } : item))
                        )
                      }
                      placeholder="Explanation"
                      className="rounded-lg border border-tva-border bg-tva-panel px-3 py-1.5 text-tva-text"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-tva-border px-2.5 py-1.5 text-[11px] hover:border-tva-accent">
                      <ImageIcon className="h-3.5 w-3.5 text-tva-accent" aria-hidden="true" />
                      <span>
                        {q.imageFile ? q.imageFile.name.slice(0, 10) : q.image_path ? 'Replace img' : 'Image'}
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => {
                          const file = e.target.files?.[0] ?? null;
                          setEditQuestions((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, imageFile: file } : item))
                          );
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditQuestions((prev) => [...prev, emptyQuestion()])}
                className="inline-flex items-center gap-1 rounded-xl border border-tva-border px-3 py-2 font-semibold hover:border-tva-accent"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Question</span>
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingTest(null)}
                  className="rounded-xl border border-tva-border px-4 py-2"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={handleSaveEditQuestions}
                  className="rounded-xl bg-tva-accent px-4 py-2 font-semibold text-tva-accent-contrast disabled:opacity-50"
                >
                  {savingEdit ? 'Saving…' : 'Save Questions'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
