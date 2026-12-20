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

    const { to, subject, text } = (await req.json()) as {
      to?: string;
      subject?: string;
      text?: string;
    };

    if (!to || !subject || !text) {
      return jsonResponse({ error: 'to, subject, and text are required.' }, 400);
    }

    const resendKey = Deno.env.get('RESEND_API_KEY');
    const fromEmail =
      Deno.env.get('RESEND_FROM_EMAIL') ?? 'Trisha Victory Academy <onboarding@resend.dev>';

    if (!resendKey) {
      return jsonResponse({ ok: false, skipped: true, reason: 'RESEND_API_KEY not configured.' });
    }

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: fromEmail, to: [to], subject, text }),
    });

    if (!res.ok) {
      const errText = await res.text();
      return jsonResponse({ error: errText }, 502);
    }

    return jsonResponse({ ok: true });
  } catch {
    return jsonResponse({ error: 'Failed to send email.' }, 500);
  }
});
