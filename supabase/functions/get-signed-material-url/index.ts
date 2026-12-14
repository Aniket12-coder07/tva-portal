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
      .select('batch_id, status, suspended_until')
      .eq('user_id', user.id)
      .maybeSingle();

    const isSuspended =
      student?.suspended_until && new Date(student.suspended_until) > new Date();

    if (!student || student.status !== 'active' || isSuspended) {
      return jsonResponse({ error: 'Forbidden: Active student access required.' }, 403);
    }

    const { kind, id } = (await req.json()) as {
      kind?: 'material' | 'worksheet' | 'feedback';
      id?: string;
    };

    if (!kind || !id) {
      return jsonResponse({ error: 'kind and id are required.' }, 400);
    }

    let bucket = 'materials';
    let storagePath: string | null = null;

    if (kind === 'material') {
      const { data: mat } = await admin
        .from('materials')
        .select('storage_path')
        .eq('id', id)
        .maybeSingle();
      storagePath = mat?.storage_path ?? null;
    } else if (kind === 'worksheet') {
      const { data: assignment } = await admin
        .from('assignments')
        .select('worksheet_storage_path, batch_id')
        .eq('id', id)
        .maybeSingle();
      if (!assignment || assignment.batch_id !== student.batch_id) {
        return jsonResponse({ error: 'Forbidden' }, 403);
      }
      storagePath = assignment.worksheet_storage_path;
    } else if (kind === 'feedback') {
      const { data: sub } = await admin
        .from('submissions')
        .select('feedback_file_path, student_id')
        .eq('id', id)
        .maybeSingle();
      if (!sub || sub.student_id !== user.id) {
        return jsonResponse({ error: 'Forbidden' }, 403);
      }
      bucket = 'submissions';
      storagePath = sub.feedback_file_path;
    }

    if (!storagePath) {
      return jsonResponse({ error: 'File not found.' }, 404);
    }

    // Short-lived 60-second signed URL
    const { data: signed, error: signErr } = await admin.storage
      .from(bucket)
      .createSignedUrl(storagePath, 60);

    if (signErr || !signed?.signedUrl) {
      return jsonResponse({ error: signErr?.message ?? 'Unable to generate signed URL.' }, 500);
    }

    return jsonResponse({ signedUrl: signed.signedUrl });
  } catch {
    return jsonResponse({ error: 'Bad request.' }, 400);
  }
});
