import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getAdminClient, hashAccessCode, requireOwner } from '../_shared/supabaseAdmin.ts';

function generateBatchCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let out = 'TVA-';
  for (let i = 0; i < bytes.length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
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

    const body = (await req.json()) as {
      action?: 'set' | 'disable';
      batchId?: string;
      customCode?: string;
    };

    if (!body.batchId) {
      return jsonResponse({ error: 'batchId is required.' }, 400);
    }

    if (body.action === 'disable') {
      const { error } = await admin
        .from('access_codes')
        .update({ is_active: false })
        .eq('batch_id', body.batchId)
        .eq('is_active', true);

      if (error) {
        return jsonResponse({ error: error.message }, 500);
      }

      await admin.from('audit_log').insert({
        actor_id: owner.id,
        actor_role: 'owner',
        action: 'batch_code_disabled',
        target_type: 'batch',
        target_id: body.batchId,
        details: {},
      });

      return jsonResponse({ ok: true, isActive: false });
    }

    if (body.action === 'set') {
      const plaintextCode =
        body.customCode && body.customCode.trim().length >= 6
          ? body.customCode.trim().toUpperCase()
          : generateBatchCode();

      const codeHash = await hashAccessCode(plaintextCode);

      // Deactivate any previous code for this batch
      await admin
        .from('access_codes')
        .update({ is_active: false })
        .eq('batch_id', body.batchId)
        .eq('is_active', true);

      const { error: insertError } = await admin.from('access_codes').insert({
        batch_id: body.batchId,
        code_hash: codeHash,
        is_active: true,
      });

      if (insertError) {
        return jsonResponse({ error: insertError.message }, 500);
      }

      await admin.from('audit_log').insert({
        actor_id: owner.id,
        actor_role: 'owner',
        action: 'batch_code_set',
        target_type: 'batch',
        target_id: body.batchId,
        details: { rotated: true },
      });

      // Shown ONCE to the owner; only the hash is stored
      return jsonResponse({ ok: true, code: plaintextCode, isActive: true });
    }

    return jsonResponse({ error: 'Invalid action.' }, 400);
  } catch {
    return jsonResponse({ error: 'Bad request.' }, 400);
  }
});
