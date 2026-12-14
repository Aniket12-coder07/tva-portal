import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getAdminClient, requireUser } from '../_shared/supabaseAdmin.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const admin = getAdminClient();
    const user = await requireUser(req, admin);
    if (!user) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    const { data: student } = await admin
      .from('students')
      .select('status, suspended_until')
      .eq('user_id', user.id)
      .maybeSingle();

    const isSuspended =
      student?.suspended_until && new Date(student.suspended_until) > new Date();

    if (!student || student.status !== 'active' || isSuspended) {
      return jsonResponse({ error: 'Forbidden: Active student access required.' }, 403);
    }

    const body = (await req.json()) as {
      testId?: string;
      answers?: Record<string, string>;
      startedAt?: string;
    };

    if (!body.testId) {
      return jsonResponse({ error: 'testId is required.' }, 400);
    }

    const { data: questions, error: qErr } = await admin
      .from('practice_questions')
      .select('*')
      .eq('test_id', body.testId)
      .order('sort_order', { ascending: true });

    if (qErr || !questions || questions.length === 0) {
      return jsonResponse({ error: 'Practice test questions not found.' }, 404);
    }

    const answers = body.answers ?? {};
    let score = 0;

    const review = questions.map((q) => {
      const selected = answers[q.id] ?? null;
      const isCorrect = selected === q.correct_option;
      if (isCorrect) score += 1;
      return {
        id: q.id,
        question_text: q.question_text,
        option_a: q.option_a,
        option_b: q.option_b,
        option_c: q.option_c,
        option_d: q.option_d,
        selected_option: selected,
        correct_option: q.correct_option,
        explanation: q.explanation,
        is_correct: isCorrect,
      };
    });

    const { data: attempt, error: insErr } = await admin
      .from('practice_attempts')
      .insert({
        test_id: body.testId,
        student_id: user.id,
        answers,
        score,
        total_questions: questions.length,
        started_at: body.startedAt ?? new Date().toISOString(),
        submitted_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (insErr) {
      return jsonResponse({ error: insErr.message }, 500);
    }

    return jsonResponse({ attempt, review });
  } catch {
    return jsonResponse({ error: 'Failed to submit practice test.' }, 400);
  }
});
