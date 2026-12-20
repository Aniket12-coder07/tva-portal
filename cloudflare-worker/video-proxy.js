/**
 * Trisha Victory Academy — Secure Signed Video CDN Proxy (Cloudflare Worker)
 * Replaces Bunny CDN (no Bunny account needed!).
 *
 * Works with private IDrive e2 / Cloudflare R2 / Backblaze B2 S3-compatible buckets:
 *  - Verifies short-lived HMAC-SHA256 token (supports HLS directory token_path!)
 *  - Signs upstream requests with AWS SigV4 so the storage bucket stays 100% private
 *  - Supports HTTP Range requests (instant video seeking in MP4/HLS players)
 *  - Edge-caches immutable HLS .ts segments & thumbnails (saves IDrive e2 egress!)
 *  - Adds strict CORS, nosniff, and no-referrer headers
 *
 * Required Worker Secrets (set via `npx wrangler secret put <NAME>`):
 *  - CDN_SIGNING_SECRET  (long random string; must match Supabase secret CDN_SIGNING_SECRET)
 *  - ORIGIN_S3_ENDPOINT  (e.g. s3.ap-southeast-1.idrivee2.com)
 *  - ORIGIN_REGION       (e.g. ap-southeast-1)
 *  - ORIGIN_BUCKET       (e.g. tva-private-videos)
 *  - ORIGIN_ACCESS_KEY   (S3 Access Key ID, Read-only recommended for proxy)
 *  - ORIGIN_SECRET_KEY   (S3 Secret Access Key)
 *
 * Optional Worker Vars (in wrangler.toml):
 *  - ALLOWED_ORIGIN      (e.g. https://your-portal.vercel.app or *)
 */

const enc = new TextEncoder();

function toHex(buf) {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function sha256Hex(input) {
  return toHex(await crypto.subtle.digest('SHA-256', enc.encode(input)));
}

async function hmacSha256(keyBytes, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes instanceof Uint8Array ? keyBytes : new Uint8Array(keyBytes),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return crypto.subtle.sign('HMAC', key, enc.encode(message));
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function encodeS3Path(key) {
  return key
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

async function signS3GetHeaders(env, objectPath, rangeHeader) {
  const host = env.ORIGIN_S3_ENDPOINT.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const region = env.ORIGIN_REGION || 'us-east-1';
  const bucket = env.ORIGIN_BUCKET;
  const now = new Date();
  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const amzDate = iso;
  const dateStamp = iso.slice(0, 8);
  const cleanKey = objectPath.replace(/^\/+/, '');
  const canonicalUri = `/${encodeURIComponent(bucket)}/${encodeS3Path(cleanKey)}`;
  const payloadHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

  const canonicalHeaders =
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    'GET',
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const scope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    await sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = await hmacSha256(enc.encode(`AWS4${env.ORIGIN_SECRET_KEY}`), dateStamp);
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, 's3');
  const kSigning = await hmacSha256(kService, 'aws4_request');
  const signature = toHex(await hmacSha256(kSigning, stringToSign));

  const headers = new Headers();
  headers.set('Host', host);
  headers.set('x-amz-date', amzDate);
  headers.set('x-amz-content-sha256', payloadHash);
  headers.set(
    'Authorization',
    `AWS4-HMAC-SHA256 Credential=${env.ORIGIN_ACCESS_KEY}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`
  );
  if (rangeHeader) {
    headers.set('Range', rangeHeader);
  }

  return { originUrl: `https://${host}${canonicalUri}`, headers };
}

function corsHeaders(env) {
  return {
    'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Range, Content-Type',
    'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  };
}

/**
 * Supports two URL formats:
 *  1) Directory token (HLS playlists + segments):
 *     /tva_sig=<hex>&tva_path=<encoded_prefix>&tva_exp=<unix>/<objectKey>
 *  2) File token (single MP4/image/file):
 *     /<objectKey>?token=<hex>&expires=<unix>
 */
function extractTokenInfo(url) {
  const pathMatch = url.pathname.match(/^\/tva_sig=([a-f0-9]+)&tva_path=([^/&]+)&tva_exp=(\d+)(\/.*)$/i);
  if (pathMatch) {
    const token = pathMatch[1].toLowerCase();
    const tokenPath = decodeURIComponent(pathMatch[2]);
    const expires = Number(pathMatch[3]);
    const objectPath = pathMatch[4];
    return { mode: 'dir', token, tokenPath, expires, objectPath };
  }

  const token = (url.searchParams.get('token') || '').toLowerCase();
  const expires = Number(url.searchParams.get('expires') || '0');
  return { mode: 'file', token, tokenPath: url.pathname, expires, objectPath: url.pathname };
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(env) });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: corsHeaders(env) });
    }

    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return new Response(JSON.stringify({ ok: true, service: 'tva-video-proxy' }), {
        headers: { 'Content-Type': 'application/json', ...corsHeaders(env) },
      });
    }

    if (!env.CDN_SIGNING_SECRET || !env.ORIGIN_S3_ENDPOINT || !env.ORIGIN_BUCKET) {
      return new Response('Proxy not configured', { status: 503, headers: corsHeaders(env) });
    }

    const { mode, token, tokenPath, expires, objectPath } = extractTokenInfo(url);
    if (!token || !expires || Date.now() / 1000 > expires) {
      return new Response('Link expired or unauthorized', { status: 403, headers: corsHeaders(env) });
    }

    const normalizedPrefix = tokenPath.startsWith('/') ? tokenPath : `/${tokenPath}`;
    if (mode === 'dir' && !objectPath.startsWith(normalizedPrefix)) {
      return new Response('Token scope mismatch', { status: 403, headers: corsHeaders(env) });
    }

    const payload = mode === 'dir'
      ? `dir:${normalizedPrefix}:${expires}`
      : `${objectPath}:${expires}`;
    const expectedHex = toHex(await hmacSha256(enc.encode(env.CDN_SIGNING_SECRET), payload));

    if (!timingSafeEqual(token, expectedHex)) {
      return new Response('Invalid signature', { status: 403, headers: corsHeaders(env) });
    }

    const rangeHeader = request.headers.get('Range');
    const isImmutableSegment = objectPath.endsWith('.ts') || objectPath.endsWith('.m4s');
    const isPlaylist = objectPath.endsWith('.m3u8');

    // Cache non-range immutable HLS segments & playlists at Cloudflare edge to save IDrive e2 egress
    const cacheKey = new Request(`https://cache.local${objectPath}`, { method: 'GET' });
    const cache = caches.default;
    if (!rangeHeader && (isImmutableSegment || isPlaylist || objectPath.endsWith('.jpg'))) {
      const cached = await cache.match(cacheKey);
      if (cached) {
        const resHeaders = new Headers(cached.headers);
        Object.entries(corsHeaders(env)).forEach(([k, v]) => resHeaders.set(k, v));
        resHeaders.set('X-TVA-Cache', 'HIT');
        return new Response(cached.body, { status: cached.status, headers: resHeaders });
      }
    }

    const { originUrl, headers: signedHeaders } = await signS3GetHeaders(env, objectPath, rangeHeader);
    const originRes = await fetch(originUrl, {
      method: request.method,
      headers: signedHeaders,
    });

    const outHeaders = new Headers(originRes.headers);
    Object.entries(corsHeaders(env)).forEach(([k, v]) => outHeaders.set(k, v));
    outHeaders.set('X-TVA-Cache', 'MISS');
    outHeaders.set(
      'Cache-Control',
      isImmutableSegment ? 'public, max-age=604800, immutable' : 'private, max-age=300'
    );

    const response = new Response(originRes.body, {
      status: originRes.status,
      headers: outHeaders,
    });

    if (
      request.method === 'GET' &&
      originRes.status === 200 &&
      !rangeHeader &&
      (isImmutableSegment || isPlaylist || objectPath.endsWith('.jpg'))
    ) {
      await cache.put(cacheKey, response.clone()).catch(() => {});
    }

    return response;
  },
};
