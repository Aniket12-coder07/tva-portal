import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getAdminClient, requireUser } from '../_shared/supabaseAdmin.ts';

const IMMEDIATE_TIMEOUT_TYPES = new Set([
  'print_screen',
  'screen_recording_shortcut',
  'screen_capture_api',
  'print_attempt',
  'save_attempt',
  'devtools_attempt',
]);

const LABELS: Record<string, string> = {
  print_screen: 'Screenshot attempt (PrintScreen)',
  screen_recording_shortcut: 'Screenshot / screen-recording shortcut',
  screen_capture_api: 'Browser screen-capture attempt',
  print_attempt: 'Print / Save-as-PDF attempt',
  save_attempt: 'Save / download attempt',
  devtools_attempt: 'Developer tools / inspect attempt',
  copy_attempt: 'Copy attempt on protected content',
  context_menu: 'Right-click attempt on protected content',
};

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

    const { alertType, pagePath } = (await req.json()) as {
      alertType?: string;
      pagePath?: string;
    };

    if (!alertType) {
      return jsonResponse({ error: 'alertType is required.' }, 400);
    }

    // Never timeout or alert on staff accounts
    const { data: staffRow } = await admin
      .from('staff')
      .select('role')
      .eq('user_id', user.id)
      .maybeSingle();
    if (staffRow) {
      return jsonResponse({ ok: true, timedOut: false });
    }

    const { data: student } = await admin
      .from('students')
      .select('name, email, status, student_code, batches:batches!students_batch_id_fkey(name)')
      .eq('user_id', user.id)
      .maybeSingle();

    if (!student) {
      return jsonResponse({ ok: false, timedOut: false }, 200);
    }

    const batchName =
      (student.batches as unknown as { name: string } | null)?.name ?? null;
    const humanLabel = LABELS[alertType] ?? alertType;

    // Record alert in security_alerts with student name and batch name
    await admin.from('security_alerts').insert({
      student_id: user.id,
      student_name: student.name,
      student_email: student.email,
      batch_name: batchName,
      alert_type: alertType,
      page_path: pagePath ?? '/',
    });

    // Determine whether to time out (indefinitely suspend until Owner restores)
    let shouldTimeout = IMMEDIATE_TIMEOUT_TYPES.has(alertType);

    if (!shouldTimeout && (alertType === 'copy_attempt' || alertType === 'context_menu')) {
      const tenMinAgo = new Date(Date.now() - 10 * 60_000).toISOString();
      const { count } = await admin
        .from('security_alerts')
        .select('id', { count: 'exact', head: true })
        .eq('student_id', user.id)
        .in('alert_type', ['copy_attempt', 'context_menu'])
        .gte('created_at', tenMinAgo);
      if ((count ?? 0) >= 2) {
        shouldTimeout = true;
      }
    }

    const reason = `Timed out: ${humanLabel}. Waiting for the Owner to allow your account back.`;

    if (shouldTimeout && student.status === 'active') {
      await admin
        .from('students')
        .update({
          status: 'suspended',
          suspended_until: null, // Indefinite timeout until Owner restores manually
          ban_reason: reason,
        })
        .eq('user_id', user.id);

      await admin.from('audit_log').insert({
        actor_id: user.id,
        actor_role: 'student',
        action: 'student_auto_timed_out',
        target_type: 'student',
        target_id: user.id,
        details: {
          alertType,
          humanLabel,
          studentName: student.name,
          batchName,
          pagePath: pagePath ?? '/',
        },
      });

      // Immediately revoke active sessions so open tabs cannot load further streams or PDFs
      await admin.auth.admin.signOut(user.id, 'global').catch(() => {});
    }

    // Optional email notification via Resend if configured in Edge Function Secrets
    const resendKey = Deno.env.get('RESEND_API_KEY');
    const ownerEmail = Deno.env.get('OWNER_ALERT_EMAIL');
    const fromEmail =
      Deno.env.get('RESEND_FROM_EMAIL') ?? 'TVA Security <onboarding@resend.dev>';

    if (resendKey && ownerEmail) {
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [ownerEmail],
          subject: `[TVA Security${shouldTimeout ? ' — TIMED OUT' : ' Alert'}] ${humanLabel} — ${student.name} (${batchName ?? 'No batch'})`,
          text: [
            `Trisha Victory Academy — Security Alert`,
            ``,
            `Student: ${student.name}${student.student_code ? ` (${student.student_code})` : ''} <${student.email}>`,
            `Batch: ${batchName ?? 'N/A'}`,
            `Event: ${humanLabel} (${alertType})`,
            `Action Taken: ${shouldTimeout ? 'Account TIMED OUT until you click Allow Back' : 'Warning logged (1st offense)'}`,
            `Page: ${pagePath ?? '/'}`,
            `Time (UTC): ${new Date().toISOString()}`,
            ``,
            `Open Owner Portal Dashboard (/owner/dashboard) to review or allow the student back.`,
          ].join('\n'),
        }),
      }).catch(() => {});
    }

    return jsonResponse({ ok: true, timedOut: shouldTimeout, reason: shouldTimeout ? reason : undefined });
  } catch {
    return jsonResponse({ error: 'Failed to record alert.' }, 400);
  }
});
