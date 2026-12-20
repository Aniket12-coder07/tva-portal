import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getAdminClient, requireUser } from '../_shared/supabaseAdmin.ts';

interface PlaylistVideoItem {
  videoId: string;
  title: string;
  position: number;
  topic: string | null;
  subtopic: string | null;
  dateLabel: string | null;
}

function extractPlaylistId(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.searchParams.get('list');
  } catch {
    const match = url.match(/[?&]list=([a-zA-Z0-9_-]+)/);
    return match ? match[1] : null;
  }
}

function parseStructuredTitle(title: string): {
  topic: string | null;
  subtopic: string | null;
  dateLabel: string | null;
} {
  const parts = title.split(' - ').map((p) => p.trim());
  if (parts.length === 3 && parts[0] && parts[1] && parts[2]) {
    return { topic: parts[0], subtopic: parts[1], dateLabel: parts[2] };
  }
  return { topic: null, subtopic: null, dateLabel: null };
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
    const user = await requireUser(req, admin);
    if (!user) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    const { data: student } = await admin
      .from('students')
      .select('batch_id, status, suspended_until, batches:batches!students_batch_id_fkey(youtube_playlist_url)')
      .eq('user_id', user.id)
      .maybeSingle();

    const isSuspended =
      student?.suspended_until && new Date(student.suspended_until) > new Date();

    if (!student || student.status !== 'active' || isSuspended) {
      return jsonResponse({ error: 'Forbidden: Active student access required.' }, 403);
    }

    const batch = student.batches as unknown as { youtube_playlist_url: string | null } | null;
    const playlistId = extractPlaylistId(batch?.youtube_playlist_url ?? null);

    if (!playlistId) {
      return jsonResponse({ playlistId: null, hasApiTitles: false, items: [] });
    }

    // Check 1-hour cache
    const { data: cached } = await admin
      .from('youtube_playlist_cache')
      .select('items, cached_at')
      .eq('playlist_id', playlistId)
      .maybeSingle();

    if (cached) {
      const ageMs = Date.now() - new Date(cached.cached_at).getTime();
      if (ageMs < 60 * 60 * 1000) {
        const items = cached.items as PlaylistVideoItem[];
        const hasApiTitles = items.some((i) => Boolean(i.topic));
        return jsonResponse({ playlistId, hasApiTitles, items });
      }
    }

    const ytKey = Deno.env.get('YOUTUBE_API_KEY');
    if (!ytKey) {
      return jsonResponse({ playlistId, hasApiTitles: false, items: [] });
    }

    const apiUrl = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId=${encodeURIComponent(
      playlistId
    )}&key=${encodeURIComponent(ytKey)}`;

    const ytRes = await fetch(apiUrl);
    if (!ytRes.ok) {
      return jsonResponse({ playlistId, hasApiTitles: false, items: [] });
    }

    const ytJson = (await ytRes.json()) as {
      items?: Array<{
        snippet?: {
          title?: string;
          position?: number;
          resourceId?: { videoId?: string };
        };
      }>;
    };

    const items: PlaylistVideoItem[] = (ytJson.items ?? [])
      .filter((entry) => entry.snippet?.resourceId?.videoId)
      .map((entry, idx) => {
        const title = entry.snippet?.title ?? `Class Recording ${idx + 1}`;
        const parsed = parseStructuredTitle(title);
        return {
          videoId: entry.snippet!.resourceId!.videoId!,
          title,
          position: entry.snippet?.position ?? idx,
          ...parsed,
        };
      });

    await admin.from('youtube_playlist_cache').upsert({
      playlist_id: playlistId,
      items,
      cached_at: new Date().toISOString(),
    });

    const hasApiTitles = items.some((i) => Boolean(i.topic));
    return jsonResponse({ playlistId, hasApiTitles, items });
  } catch {
    return jsonResponse({ error: 'Failed to load playlist.' }, 400);
  }
});
