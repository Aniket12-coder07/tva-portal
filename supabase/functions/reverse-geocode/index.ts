import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getAdminClient, requireOwner } from '../_shared/supabaseAdmin.ts';

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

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

    const { items } = (await req.json()) as {
      items?: Array<{ id: string; lat: number; lng: number }>;
    };

    const batch = (items ?? []).slice(0, 5);
    const resolved: Array<{ id: string; city: string | null; state: string | null }> = [];

    for (let i = 0; i < batch.length; i++) {
      const item = batch[i];
      const latRounded = Number(item.lat.toFixed(2));
      const lngRounded = Number(item.lng.toFixed(2));

      // Check cache first
      const { data: cached } = await admin
        .from('geocode_cache')
        .select('city, state')
        .eq('lat_rounded', latRounded)
        .eq('lng_rounded', lngRounded)
        .maybeSingle();

      let city = cached?.city ?? null;
      let state = cached?.state ?? null;

      if (!cached) {
        if (i > 0) await sleep(1050); // Respect Nominatim 1 req/sec limit
        const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latRounded}&lon=${lngRounded}&zoom=10`;
        const geoRes = await fetch(url, {
          headers: { 'User-Agent': 'TrishaVictoryAcademy/1.0 (private-portal)' },
        });

        if (geoRes.ok) {
          const geoJson = (await geoRes.json()) as {
            address?: {
              city?: string;
              town?: string;
              village?: string;
              county?: string;
              state_district?: string;
              state?: string;
            };
          };
          const addr = geoJson.address ?? {};
          city = addr.city ?? addr.town ?? addr.village ?? addr.state_district ?? addr.county ?? null;
          state = addr.state ?? null;

          await admin.from('geocode_cache').upsert({
            lat_rounded: latRounded,
            lng_rounded: lngRounded,
            city,
            state,
            cached_at: new Date().toISOString(),
          });
        }
      }

      if (city || state) {
        await admin
          .from('student_locations')
          .update({ city, state })
          .eq('id', item.id);
      }

      resolved.push({ id: item.id, city, state });
    }

    return jsonResponse({ ok: true, resolved });
  } catch {
    return jsonResponse({ error: 'Reverse geocoding failed.' }, 400);
  }
});
