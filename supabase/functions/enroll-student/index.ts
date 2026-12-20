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

    const body = (await req.json().catch(() => ({}))) as { batchId?: string };

    // Check if student record already exists (disambiguate FK because student_batches also links students <-> batches)
    const { data: existing, error: existingErr } = await admin
      .from('students')
      .select('*, batches:batches!students_batch_id_fkey(id, name, require_approval)')
      .eq('user_id', user.id)
      .maybeSingle();

    if (existingErr) {
      return jsonResponse({ error: `Failed to load student profile: ${existingErr.message}` }, 500);
    }

    if (existing) {
      await admin
        .from('students')
        .update({ last_login_at: new Date().toISOString() })
        .eq('user_id', user.id);

      // Ensure student_batches mirror exists
      await admin
        .from('student_batches')
        .upsert({ student_id: user.id, batch_id: existing.batch_id });

      return jsonResponse({ student: existing });
    }

    if (!body.batchId) {
      return jsonResponse(
        { error: 'Batch access code verification is required for first-time sign in.', needsCode: true },
        400
      );
    }

    const { data: batch, error: batchErr } = await admin
      .from('batches')
      .select('id, name, require_approval, is_active')
      .eq('id', body.batchId)
      .maybeSingle();

    if (batchErr || !batch || !batch.is_active) {
      return jsonResponse({ error: 'Selected batch is invalid or inactive.' }, 400);
    }

    const displayName =
      (user.user_metadata?.full_name as string | undefined) ??
      (user.user_metadata?.name as string | undefined) ??
      user.email?.split('@')[0] ??
      'Candidate';

    const initialStatus = batch.require_approval ? 'pending' : 'active';

    const { data: created, error: insertErr } = await admin
      .from('students')
      .insert({
        user_id: user.id,
        email: (user.email ?? '').toLowerCase(),
        name: displayName,
        batch_id: batch.id,
        status: initialStatus,
        last_login_at: new Date().toISOString(),
      })
      .select('*, batches:batches!students_batch_id_fkey(id, name, require_approval)')
      .single();

    if (insertErr) {
      return jsonResponse({ error: insertErr.message }, 500);
    }

    await admin
      .from('student_batches')
      .upsert({ student_id: user.id, batch_id: batch.id });

    return jsonResponse({ student: created });
  } catch {
    return jsonResponse({ error: 'Enrollment failed.' }, 400);
  }
});
