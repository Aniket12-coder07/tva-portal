import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getAdminClient } from '../_shared/supabaseAdmin.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const admin = getAdminClient();

    const [resWall, fbCards] = await Promise.all([
      admin
        .from('public_results_wall')
        .select('id, name, entry, board, photo_path, sort_order')
        .order('sort_order', { ascending: true }),
      admin
        .from('public_feedback_cards')
        .select('id, name, batch_label, quote, rating, sort_order')
        .order('sort_order', { ascending: true }),
    ]);

    const results = await Promise.all(
      (resWall.data ?? []).map(async (item) => {
        let photoUrl: string | null = null;
        if (item.photo_path) {
          const { data } = await admin.storage
            .from('result-photos')
            .createSignedUrl(item.photo_path, 3600);
          photoUrl = data?.signedUrl ?? null;
        }
        return {
          id: item.id,
          name: item.name,
          entry: item.entry,
          board: item.board,
          photoUrl,
        };
      })
    );

    return jsonResponse({
      results,
      feedback: fbCards.data ?? [],
    });
  } catch {
    return jsonResponse({ results: [], feedback: [] });
  }
});
