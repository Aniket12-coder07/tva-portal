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

    const { data: staffRow } = await admin
      .from('staff')
      .select('role, can_review_submissions')
      .eq('user_id', user.id)
      .maybeSingle();

    const allowed =
      staffRow?.role === 'owner' ||
      (staffRow?.role === 'uploader' && staffRow?.can_review_submissions === true);

    if (!allowed) {
      return jsonResponse({ error: 'Forbidden: Reviewer access required.' }, 403);
    }

    const { storagePath } = (await req.json()) as { storagePath?: string };
    if (!storagePath) {
      return jsonResponse({ error: 'storagePath is required.' }, 400);
    }

    const { data: signed, error } = await admin.storage
      .from('submissions')
      .createSignedUrl(storagePath, 300);

    if (error || !signed?.signedUrl) {
      return jsonResponse({ error: error?.message ?? 'Unable to create signed URL.' }, 500);
    }

    return jsonResponse({ signedUrl: signed.signedUrl });
  } catch {
    return jsonResponse({ error: 'Bad request.' }, 400);
  }
});
