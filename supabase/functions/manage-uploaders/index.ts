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
      action?: 'create' | 'remove' | 'toggle_review' | 'assign_batches';
      role?: 'uploader' | 'mentor';
      email?: string;
      password?: string;
      userId?: string;
      canReviewSubmissions?: boolean;
      batchIds?: string[];
    };

    if (body.action === 'create') {
      const email = body.email?.trim().toLowerCase();
      const password = body.password ?? '';
      const role = body.role === 'mentor' ? 'mentor' : 'uploader';
      if (!email || password.length < 8) {
        return jsonResponse(
          { error: 'Valid email and password (min 8 characters) are required.' },
          400
        );
      }

      const { data: created, error: authErr } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });

      if (authErr || !created.user) {
        return jsonResponse({ error: authErr?.message ?? 'Failed to create user.' }, 400);
      }

      const canReview = role === 'mentor' ? true : Boolean(body.canReviewSubmissions);
      const { error: staffErr } = await admin.from('staff').insert({
        user_id: created.user.id,
        email,
        role,
        can_review_submissions: canReview,
      });

      if (staffErr) {
        await admin.auth.admin.deleteUser(created.user.id);
        return jsonResponse({ error: staffErr.message }, 500);
      }

      if (role === 'mentor' && Array.isArray(body.batchIds) && body.batchIds.length > 0) {
        await admin.from('mentor_batches').insert(
          body.batchIds.map((batchId) => ({ mentor_id: created.user!.id, batch_id: batchId }))
        );
      }

      await admin.from('audit_log').insert({
        actor_id: owner.id,
        actor_role: 'owner',
        action: role === 'mentor' ? 'mentor_created' : 'uploader_created',
        target_type: 'staff',
        target_id: created.user.id,
        details: { email, role, can_review_submissions: canReview, batchIds: body.batchIds ?? [] },
      });

      return jsonResponse({
        ok: true,
        staffMember: {
          user_id: created.user.id,
          email,
          role,
          can_review_submissions: canReview,
        },
      });
    }

    if (body.action === 'assign_batches') {
      if (!body.userId || !Array.isArray(body.batchIds)) {
        return jsonResponse({ error: 'userId and batchIds array are required.' }, 400);
      }

      await admin.from('mentor_batches').delete().eq('mentor_id', body.userId);
      if (body.batchIds.length > 0) {
        await admin.from('mentor_batches').insert(
          body.batchIds.map((batchId) => ({ mentor_id: body.userId!, batch_id: batchId }))
        );
      }

      await admin.from('audit_log').insert({
        actor_id: owner.id,
        actor_role: 'owner',
        action: 'mentor_batches_updated',
        target_type: 'staff',
        target_id: body.userId,
        details: { batchIds: body.batchIds },
      });

      return jsonResponse({ ok: true });
    }

    if (body.action === 'remove') {
      if (!body.userId) {
        return jsonResponse({ error: 'userId is required.' }, 400);
      }
      if (body.userId === owner.id) {
        return jsonResponse({ error: 'Owner cannot remove self.' }, 400);
      }

      const { data: target } = await admin
        .from('staff')
        .select('role, email')
        .eq('user_id', body.userId)
        .maybeSingle();

      if (!target || target.role === 'owner') {
        return jsonResponse({ error: 'Staff account not found.' }, 404);
      }

      const { error: delErr } = await admin.auth.admin.deleteUser(body.userId);
      if (delErr) {
        return jsonResponse({ error: delErr.message }, 500);
      }

      await admin.from('audit_log').insert({
        actor_id: owner.id,
        actor_role: 'owner',
        action: `${target.role}_removed`,
        target_type: 'staff',
        target_id: body.userId,
        details: { email: target.email },
      });

      return jsonResponse({ ok: true });
    }

    if (body.action === 'toggle_review') {
      if (!body.userId || typeof body.canReviewSubmissions !== 'boolean') {
        return jsonResponse({ error: 'userId and canReviewSubmissions are required.' }, 400);
      }

      const { error } = await admin
        .from('staff')
        .update({ can_review_submissions: body.canReviewSubmissions })
        .eq('user_id', body.userId)
        .neq('role', 'owner');

      if (error) {
        return jsonResponse({ error: error.message }, 500);
      }

      await admin.from('audit_log').insert({
        actor_id: owner.id,
        actor_role: 'owner',
        action: 'staff_review_flag_updated',
        target_type: 'staff',
        target_id: body.userId,
        details: { can_review_submissions: body.canReviewSubmissions },
      });

      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: 'Invalid action.' }, 400);
  } catch {
    return jsonResponse({ error: 'Bad request.' }, 400);
  }
});
