/**
 * Optional Cloudflare Worker proxy for Backblaze B2 private buckets.
 * Verifies short-lived HMAC-SHA256 expiring tokens before serving HLS playlists/segments
 * with strict caching and no-referrer/no-sniff headers.
 */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const token = url.searchParams.get('token');
    const expires = Number(url.searchParams.get('expires') || '0');
    if (!token || !expires || Date.now() / 1000 > expires) {
      return new Response('Link expired or unauthorized', { status: 403 });
    }

    const expectedKey = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(env.SIGNING_SECRET),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );

    const payload = `${url.pathname}:${expires}`;
    const sigBuf = await crypto.subtle.sign('HMAC', expectedKey, new TextEncoder().encode(payload));
    const expectedHex = Array.from(new Uint8Array(sigBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    if (token !== expectedHex) {
      return new Response('Invalid signature', { status: 403 });
    }

    const originUrl = `${env.ORIGIN_BASE_URL}${url.pathname}`;
    const originRes = await fetch(originUrl, { cf: { cacheTtl: url.pathname.endsWith('.ts') ? 86400 : 60 } });
    const headers = new Headers(originRes.headers);
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Access-Control-Allow-Origin', env.ALLOWED_ORIGIN || '*');
    return new Response(originRes.body, { status: originRes.status, headers });
  },
};
