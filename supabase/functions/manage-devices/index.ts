import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getAdminClient, requireOwner, requireUser } from '../_shared/supabaseAdmin.ts';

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

    const body = (await req.json()) as {
      action?: 'register' | 'revoke';
      deviceId?: string;
      deviceLabel?: string;
      targetDeviceRowId?: string;
      revokeAllForUserId?: string;
    };

    if (body.action === 'register') {
      if (!body.deviceId) {
        return jsonResponse({ error: 'deviceId is required.' }, 400);
      }

      const { data: existing } = await admin
        .from('user_devices')
        .select('id, is_revoked')
        .eq('user_id', user.id)
        .eq('device_id', body.deviceId)
        .maybeSingle();

      if (existing?.is_revoked) {
        return jsonResponse(
          { error: 'This device session has been revoked by the administrator.', revoked: true },
          403
        );
      }

      const label = (body.deviceLabel ?? 'Browser Device').slice(0, 100);
      const userAgent = (req.headers.get('user-agent') ?? '').slice(0, 240);

      if (existing) {
        await admin
          .from('user_devices')
          .update({ last_seen_at: new Date().toISOString(), device_label: label, user_agent: userAgent })
          .eq('id', existing.id);
        return jsonResponse({ ok: true, allowed: true });
      }

      // Check concurrent device limit
      const { data: setting } = await admin
        .from('academy_settings')
        .select('value_json')
        .eq('key', 'max_devices_per_student')
        .maybeSingle();
      const maxDevices = Number(setting?.value_json ?? 2) || 2;

      const { count } = await admin
        .from('user_devices')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('is_revoked', false);

      await admin.from('user_devices').insert({
        user_id: user.id,
        device_id: body.deviceId,
        device_label: label,
        user_agent: userAgent,
      });

      if ((count ?? 0) >= maxDevices) {
        const { data: student } = await admin
          .from('students')
          .select('name, email, batches:batches!students_batch_id_fkey(name)')
          .eq('user_id', user.id)
          .maybeSingle();

        if (student) {
          await admin.from('security_alerts').insert({
            student_id: user.id,
            student_name: student.name,
            student_email: student.email,
            batch_name: (student.batches as unknown as { name: string } | null)?.name ?? null,
            alert_type: 'concurrent_device_limit',
            page_path: '/candidate',
          });
        }

        return jsonResponse(
          {
            error: `Account device limit reached (${maxDevices} active devices). Contact the administrator if you switched devices.`,
            limitReached: true,
          },
          429
        );
      }

      return jsonResponse({ ok: true, allowed: true });
    }

    if (body.action === 'revoke') {
      const owner = await requireOwner(req, admin);
      if (!owner) {
        return jsonResponse({ error: 'Forbidden: Owner role required.' }, 403);
      }

      if (body.revokeAllForUserId) {
        await admin
          .from('user_devices')
          .update({ is_revoked: true })
          .eq('user_id', body.revokeAllForUserId);
        await admin.auth.admin.signOut(body.revokeAllForUserId, 'global');
        await admin.from('audit_log').insert({
          actor_id: owner.id,
          actor_role: 'owner',
          action: 'all_sessions_revoked',
          target_type: 'student',
          target_id: body.revokeAllForUserId,
          details: {},
        });
        return jsonResponse({ ok: true });
      }

      if (!body.targetDeviceRowId) {
        return jsonResponse({ error: 'targetDeviceRowId is required.' }, 400);
      }

      const { data: dev } = await admin
        .from('user_devices')
        .update({ is_revoked: true })
        .eq('id', body.targetDeviceRowId)
        .select('user_id, device_label')
        .single();

      if (dev?.user_id) {
        await admin.auth.admin.signOut(dev.user_id, 'global');
      }

      await admin.from('audit_log').insert({
        actor_id: owner.id,
        actor_role: 'owner',
        action: 'device_session_revoked',
        target_type: 'user_device',
        target_id: body.targetDeviceRowId,
        details: { label: dev?.device_label ?? null },
      });

      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: 'Invalid action.' }, 400);
  } catch {
    return jsonResponse({ error: 'Device check failed.' }, 400);
  }
});
