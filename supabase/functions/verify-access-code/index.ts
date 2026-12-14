import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getAdminClient, hashAccessCode } from '../_shared/supabaseAdmin.ts';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const { code } = (await req.json()) as { code?: string };
    const trimmed = typeof code === 'string' ? code.trim() : '';
    if (!trimmed || trimmed.length < 4 || trimmed.length > 64) {
      return jsonResponse({ error: 'Invalid access code format.' }, 400);
    }

    const admin = getAdminClient();

    // Identify caller by forwarded IP or fallback key for rate limiting
    const forwarded = req.headers.get('x-forwarded-for') ?? 'unknown';
    const ip = forwarded.split(',')[0].trim() || 'unknown';
    const attemptKey = `ip:${ip}`;

    const now = new Date();
    const { data: attemptRow } = await admin
      .from('access_code_attempts')
      .select('failed_count, locked_until')
      .eq('attempt_key', attemptKey)
      .maybeSingle();

    if (attemptRow?.locked_until) {
      const lockedUntil = new Date(attemptRow.locked_until);
      if (lockedUntil > now) {
        const retryAfterSeconds = Math.ceil((lockedUntil.getTime() - now.getTime()) / 1000);
        return jsonResponse(
          {
            error: 'Too many failed attempts. Please wait before trying again.',
            lockedUntil: lockedUntil.toISOString(),
            retryAfterSeconds,
          },
          429
        );
      }
    }

    const codeHash = await hashAccessCode(trimmed);

    const { data: matched, error: queryError } = await admin
      .from('access_codes')
      .select('id, batch_id, batches!inner(id, name, is_active)')
      .eq('code_hash', codeHash)
      .eq('is_active', true)
      .maybeSingle();

    if (queryError) {
      return jsonResponse({ error: 'Unable to verify code right now.' }, 500);
    }

    const batch = matched?.batches as unknown as { id: string; name: string; is_active: boolean } | undefined;

    if (!matched || !batch || !batch.is_active) {
      const nextCount = (attemptRow?.failed_count ?? 0) + 1;
      const shouldLock = nextCount >= MAX_FAILED_ATTEMPTS;
      const lockedUntil = shouldLock
        ? new Date(now.getTime() + LOCKOUT_MINUTES * 60 * 1000).toISOString()
        : null;

      await admin.from('access_code_attempts').upsert({
        attempt_key: attemptKey,
        failed_count: shouldLock ? 0 : nextCount,
        locked_until: lockedUntil,
        last_attempt_at: now.toISOString(),
      });

      return jsonResponse(
        {
          error: shouldLock
            ? `Too many wrong attempts. Locked for ${LOCKOUT_MINUTES} minutes.`
            : 'Invalid or inactive batch access code.',
        },
        shouldLock ? 429 : 401
      );
    }

    // Clear failed attempts on success
    await admin.from('access_code_attempts').delete().eq('attempt_key', attemptKey);

    // Return ONLY batch id and name
    return jsonResponse({
      batchId: batch.id,
      batchName: batch.name,
    });
  } catch {
    return jsonResponse({ error: 'Bad request.' }, 400);
  }
});
