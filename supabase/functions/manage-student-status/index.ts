import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getAdminClient, requireOwner } from '../_shared/supabaseAdmin.ts';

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
      action?: 'approve' | 'ban' | 'unban' | 'suspend';
      studentId?: string;
      reason?: string;
      suspendedUntil?: string;
    };

    if (!body.action || !body.studentId) {
      return jsonResponse({ error: 'action and studentId are required.' }, 400);
    }

    const reason = body.reason?.trim() || null;

    if (body.action === 'approve' || body.action === 'unban') {
      const { error } = await admin
        .from('students')
        .update({
          status: 'active',
          ban_reason: null,
          suspended_until: null,
        })
        .eq('user_id', body.studentId);

      if (error) return jsonResponse({ error: error.message }, 500);

      await admin.from('audit_log').insert({
        actor_id: owner.id,
        actor_role: 'owner',
        action: body.action === 'approve' ? 'student_approved' : 'student_unbanned',
        target_type: 'student',
        target_id: body.studentId,
        details: { reason },
      });

      return jsonResponse({ ok: true, status: 'active' });
    }

    if (body.action === 'ban') {
      const { error } = await admin
        .from('students')
        .update({
          status: 'banned',
          ban_reason: reason ?? 'Policy violation',
          suspended_until: null,
        })
        .eq('user_id', body.studentId);

      if (error) return jsonResponse({ error: error.message }, 500);

      // Immediately revoke all active sessions for the banned student
      await admin.auth.admin.signOut(body.studentId, 'global');

      await admin.from('audit_log').insert({
        actor_id: owner.id,
        actor_role: 'owner',
        action: 'student_banned',
        target_type: 'student',
        target_id: body.studentId,
        details: { reason },
      });

      return jsonResponse({ ok: true, status: 'banned' });
    }

    if (body.action === 'suspend') {
      if (!body.suspendedUntil) {
        return jsonResponse({ error: 'suspendedUntil date is required.' }, 400);
      }

      const { error } = await admin
        .from('students')
        .update({
          status: 'suspended',
          ban_reason: reason ?? 'Temporarily suspended',
          suspended_until: body.suspendedUntil,
        })
        .eq('user_id', body.studentId);

      if (error) return jsonResponse({ error: error.message }, 500);

      // Immediately revoke active sessions
      await admin.auth.admin.signOut(body.studentId, 'global');

      await admin.from('audit_log').insert({
        actor_id: owner.id,
        actor_role: 'owner',
        action: 'student_suspended',
        target_type: 'student',
        target_id: body.studentId,
        details: { reason, suspendedUntil: body.suspendedUntil },
      });

      return jsonResponse({ ok: true, status: 'suspended' });
    }

    return jsonResponse({ error: 'Invalid action.' }, 400);
  } catch {
    return jsonResponse({ error: 'Failed to update student status.' }, 400);
  }
});
