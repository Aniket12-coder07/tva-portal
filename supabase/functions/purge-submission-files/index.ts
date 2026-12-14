import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getAdminClient } from '../_shared/supabaseAdmin.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const admin = getAdminClient();

    // Read owner-configurable retention days (default 90)
    const { data: setting } = await admin
      .from('academy_settings')
      .select('value_json')
      .eq('key', 'submission_retention_days')
      .maybeSingle();

    const retentionDays = Number(setting?.value_json ?? 90) || 90;
    const cutoffIso = new Date(Date.now() - retentionDays * 86_400_000).toISOString();

    const { data: expiredSubs, error: subErr } = await admin
      .from('submissions')
      .select('id')
      .eq('status', 'reviewed')
      .is('files_purged_at', null)
      .lt('reviewed_at', cutoffIso);

    if (subErr) {
      return jsonResponse({ error: subErr.message }, 500);
    }

    if (!expiredSubs || expiredSubs.length === 0) {
      return jsonResponse({ ok: true, purgedSubmissions: 0, deletedFiles: 0 });
    }

    const subIds = expiredSubs.map((s) => s.id);
    const { data: filesToDelete } = await admin
      .from('submission_files')
      .select('id, storage_path')
      .in('submission_id', subIds);

    const paths = (filesToDelete ?? []).map((f) => f.storage_path);
    if (paths.length > 0) {
      await admin.storage.from('submissions').remove(paths);
    }

    const { data: purgedCount, error: rpcErr } = await admin.rpc(
      'purge_expired_submission_files'
    );

    if (rpcErr) {
      return jsonResponse({ error: rpcErr.message }, 500);
    }

    return jsonResponse({
      ok: true,
      retentionDays,
      purgedSubmissions: subIds.length,
      deletedFiles: purgedCount ?? paths.length,
    });
  } catch {
    return jsonResponse({ error: 'Cleanup failed.' }, 500);
  }
});
