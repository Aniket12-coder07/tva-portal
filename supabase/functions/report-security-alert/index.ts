import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getAdminClient, requireUser } from '../_shared/supabaseAdmin.ts';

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

    const { data: student } = await admin
      .from('students')
      .select('name, email, batches:batches!students_batch_id_fkey(name)')
      .eq('user_id', user.id)
      .maybeSingle();

    if (!student) {
      return jsonResponse({ ok: false }, 200);
    }

    const batchName =
      (student.batches as unknown as { name: string } | null)?.name ?? null;

    await admin.from('security_alerts').insert({
      student_id: user.id,
      student_name: student.name,
      student_email: student.email,
      batch_name: batchName,
      alert_type: alertType,
      page_path: pagePath ?? '/',
    });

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
          subject: `[TVA Security Alert] ${alertType} detected — ${student.name}`,
          text: [
            `Trisha Victory Academy — Security Alert`,
            ``,
            `Student: ${student.name} (${student.email})`,
            `Batch: ${batchName ?? 'N/A'}`,
            `Event: ${alertType}`,
            `Page: ${pagePath ?? '/'}`,
            `Time (UTC): ${new Date().toISOString()}`,
            ``,
            `Review this alert in the Owner Portal Dashboard (/owner/dashboard).`,
          ].join('\n'),
        }),
      }).catch(() => {});
    }

    return jsonResponse({ ok: true });
  } catch {
    return jsonResponse({ error: 'Failed to record alert.' }, 400);
  }
});
