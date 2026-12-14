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

    const { fileId } = (await req.json()) as { fileId?: string };
    if (!fileId) {
      return jsonResponse({ error: 'fileId is required.' }, 400);
    }

    const { data: fileRow } = await admin
      .from('submission_files')
      .select('id, storage_path, student_id, submissions!inner(status)')
      .eq('id', fileId)
      .maybeSingle();

    const sub = fileRow?.submissions as unknown as { status: string } | undefined;
    if (!fileRow || fileRow.student_id !== user.id) {
      return jsonResponse({ error: 'File not found.' }, 404);
    }
    if (sub?.status === 'reviewed') {
      return jsonResponse({ error: 'Cannot remove files after submission is reviewed.' }, 409);
    }

    await admin.storage.from('submissions').remove([fileRow.storage_path]);
    const { error: delErr } = await admin
      .from('submission_files')
      .delete()
      .eq('id', fileRow.id);

    if (delErr) {
      return jsonResponse({ error: delErr.message }, 500);
    }

    return jsonResponse({ ok: true });
  } catch {
    return jsonResponse({ error: 'Failed to delete file.' }, 400);
  }
});
