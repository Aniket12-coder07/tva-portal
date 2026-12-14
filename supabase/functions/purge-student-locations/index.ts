import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getAdminClient } from '../_shared/supabaseAdmin.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const admin = getAdminClient();
    const { data, error } = await admin.rpc('purge_expired_student_locations');
    if (error) {
      return jsonResponse({ error: error.message }, 500);
    }
    return jsonResponse({ ok: true, deletedLocations: data ?? 0 });
  } catch {
    return jsonResponse({ error: 'Location cleanup failed.' }, 500);
  }
});
