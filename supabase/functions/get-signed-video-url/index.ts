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

    const { videoId } = (await req.json()) as { videoId?: string };
    if (!videoId) {
      return jsonResponse({ error: 'videoId is required.' }, 400);
    }

    const { data: video } = await admin
      .from('batch_videos')
      .select('batch_id, storage_path')
      .eq('id', videoId)
      .maybeSingle();

    if (!video || video.batch_id !== student.batch_id || !video.storage_path) {
      return jsonResponse({ error: 'Video not found.' }, 404);
    }

    const { data: signed, error: signErr } = await admin.storage
      .from('videos')
      .createSignedUrl(video.storage_path, 3600);

    if (signErr || !signed?.signedUrl) {
      return jsonResponse({ error: signErr?.message ?? 'Unable to sign video URL.' }, 500);
    }

    return jsonResponse({ signedUrl: signed.signedUrl });
  } catch {
    return jsonResponse({ error: 'Bad request.' }, 400);
  }
});
