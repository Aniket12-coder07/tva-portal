import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getAdminClient, requireOwner } from '../_shared/supabaseAdmin.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const admin = getAdminClient();
    const owner = await requireOwner(req, admin);
    if (!owner) {
      return jsonResponse({ error: 'Forbidden: Owner role required.' }, 403);
    }

    const { studentId } = (await req.json()) as { studentId?: string };
    if (!studentId) {
      return jsonResponse({ error: 'studentId is required.' }, 400);
    }

    const { data: student } = await admin
      .from('students')
      .select('email, name')
      .eq('user_id', studentId)
      .maybeSingle();

    // Remove student's uploaded submission files from storage
    const { data: files } = await admin
      .from('submission_files')
      .select('storage_path')
      .eq('student_id', studentId);

    const paths = (files ?? []).map((f) => f.storage_path);
    if (paths.length > 0) {
      await admin.storage.from('submissions').remove(paths);
    }

    // Delete auth user (cascades students, locations, submissions, deletion_requests)
    const { error: delErr } = await admin.auth.admin.deleteUser(studentId);
    if (delErr) {
      return jsonResponse({ error: delErr.message }, 500);
    }

    await admin.from('audit_log').insert({
      actor_id: owner.id,
      actor_role: 'owner',
      action: 'student_data_deleted',
      target_type: 'student',
      target_id: studentId,
      details: { email: student?.email ?? null, name: student?.name ?? null },
    });

    return jsonResponse({ ok: true });
  } catch {
    return jsonResponse({ error: 'Failed to delete student data.' }, 400);
  }
});
