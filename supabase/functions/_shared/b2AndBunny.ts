// Pure Web-Crypto helpers for Backblaze B2 (S3-compatible SigV4) and Bunny CDN Token Auth

export interface B2Config {
  endpoint: string; // e.g. s3.us-west-004.backblazeb2.com
  region: string; // e.g. us-west-004
  bucket: string;
  keyId: string;
  appKey: string;
}

export function getB2Config(): B2Config | null {
  const endpoint = Deno.env.get('B2_S3_ENDPOINT')?.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const region = Deno.env.get('B2_REGION');
  const bucket = Deno.env.get('B2_BUCKET_NAME');
  const keyId = Deno.env.get('B2_KEY_ID');
  const appKey = Deno.env.get('B2_APP_KEY');
  if (!endpoint || !region || !bucket || !keyId || !appKey) {
    return null;
  }
  return { endpoint, region, bucket, keyId, appKey };
}

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hmacSha256(key: ArrayBuffer | Uint8Array, msg: string): Promise<ArrayBuffer> {
  const keyBytes = key instanceof Uint8Array ? key : new Uint8Array(key);
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(msg));
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function amzDates(date = new Date()): { amzDate: string; dateStamp: string } {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return { amzDate: iso, dateStamp: iso.slice(0, 8) };
}

function encodeS3Path(key: string): string {
  return key
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

async function getSigningKey(appKey: string, dateStamp: string, region: string): Promise<ArrayBuffer> {
  const kDate = await hmacSha256(new TextEncoder().encode(`AWS4${appKey}`), dateStamp);
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, 's3');
  return hmacSha256(kService, 'aws4_request');
}

export function inferVideoMimeType(objectKeyOrName: string): string {
  const ext = objectKeyOrName.split('?')[0].split('.').pop()?.toLowerCase() ?? 'mp4';
  switch (ext) {
    case 'webm':
      return 'video/webm';
    case 'mov':
      return 'video/quicktime';
    case 'mkv':
      return 'video/x-matroska';
    case 'm3u8':
      return 'application/vnd.apple.mpegurl';
    case 'm4v':
    case 'mp4':
    default:
      return 'video/mp4';
  }
}

export async function signedB2Request(
  cfg: B2Config,
  method: string,
  objectKey: string,
  queryParams: Record<string, string> = {},
  body = '',
  contentTypeHeader?: string
): Promise<Response> {
  const { amzDate, dateStamp } = amzDates();
  const host = cfg.endpoint;
  const canonicalUri = `/${encodeURIComponent(cfg.bucket)}/${encodeS3Path(objectKey)}`;
  const sortedQuery = Object.keys(queryParams)
    .sort()
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(queryParams[k])}`)
    .join('&');

  const payloadHash = await sha256Hex(body);
  const canonicalHeaders =
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    method,
    canonicalUri,
    sortedQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const scope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    await sha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = await getSigningKey(cfg.appKey, dateStamp, cfg.region);
  const signature = toHex(await hmacSha256(signingKey, stringToSign));

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${cfg.keyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const url = `https://${host}${canonicalUri}${sortedQuery ? `?${sortedQuery}` : ''}`;
  const finalContentType = contentTypeHeader ?? (body ? 'application/xml' : undefined);

  return fetch(url, {
    method,
    headers: {
      Authorization: authorization,
      'x-amz-date': amzDate,
      'x-amz-content-sha256': payloadHash,
      ...(finalContentType ? { 'Content-Type': finalContentType } : {}),
    },
    body: body || undefined,
  });
}

export async function createB2PresignedUrl(
  cfg: B2Config,
  method: 'GET' | 'PUT',
  objectKey: string,
  extraQuery: Record<string, string> = {},
  expiresSeconds = 3600
): Promise<string> {
  const { amzDate, dateStamp } = amzDates();
  const host = cfg.endpoint;
  const canonicalUri = `/${encodeURIComponent(cfg.bucket)}/${encodeS3Path(objectKey)}`;
  const scope = `${dateStamp}/${cfg.region}/s3/aws4_request`;

  const params: Record<string, string> = {
    ...extraQuery,
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${cfg.keyId}/${scope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expiresSeconds),
    'X-Amz-SignedHeaders': 'host',
  };

  const canonicalQuery = Object.keys(params)
    .sort()
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(params[k])}`)
    .join('&');

  const canonicalRequest = [
    method,
    canonicalUri,
    canonicalQuery,
    `host:${host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    await sha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = await getSigningKey(cfg.appKey, dateStamp, cfg.region);
  const signature = toHex(await hmacSha256(signingKey, stringToSign));

  return `https://${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

/**
 * Bunny CDN Token Authentication (Directory/Path token compatible with HLS playlists & segments).
 */
export async function signBunnyCdnUrl(
  objectPath: string,
  expiresSeconds = 3600,
  directoryPrefix?: string
): Promise<string | null> {
  const cdnBase = Deno.env.get('BUNNY_CDN_URL')?.replace(/\/+$/, '');
  const signingKey = Deno.env.get('BUNNY_TOKEN_KEY');
  if (!cdnBase) return null;

  const normalizedPath = objectPath.startsWith('/') ? objectPath : `/${objectPath}`;
  if (!signingKey) {
    // Unsigned fallback (only use when testing non-tokenized pull zones)
    return `${cdnBase}${normalizedPath}`;
  }

  const expires = Math.floor(Date.now() / 1000) + expiresSeconds;
  const tokenPath = directoryPrefix
    ? (directoryPrefix.startsWith('/') ? directoryPrefix : `/${directoryPrefix}`)
    : normalizedPath;

  const hashable = directoryPrefix
    ? `${signingKey}${tokenPath}${expires}token_path=${tokenPath}`
    : `${signingKey}${normalizedPath}${expires}`;

  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(hashable));
  const b64 = btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  if (directoryPrefix) {
    return `${cdnBase}/bcdn_token=${b64}&token_path=${encodeURIComponent(tokenPath)}&expires=${expires}${normalizedPath}`;
  }
  return `${cdnBase}${normalizedPath}?token=${b64}&expires=${expires}`;
}

/**
 * Cloudflare Worker Signed Video Proxy (Free-tier Bunny CDN replacement).
 * Matches cloudflare-worker/video-proxy.js HMAC-SHA256 verification.
 * Reads CDN_PROXY_URL and CDN_SIGNING_SECRET from environment.
 */
export async function signCdnProxyUrl(
  objectPath: string,
  expiresSeconds = 3600,
  directoryPrefix?: string
): Promise<string | null> {
  const proxyBase = Deno.env.get('CDN_PROXY_URL')?.replace(/\/+$/, '');
  const secret = Deno.env.get('CDN_SIGNING_SECRET');
  if (!proxyBase || !secret) return null;

  const normalizedPath = objectPath.startsWith('/') ? objectPath : `/${objectPath}`;
  const expires = Math.floor(Date.now() / 1000) + expiresSeconds;

  if (directoryPrefix) {
    const tokenPath = directoryPrefix.startsWith('/') ? directoryPrefix : `/${directoryPrefix}`;
    const payload = `dir:${tokenPath}:${expires}`;
    const sigHex = toHex(await hmacSha256(new TextEncoder().encode(secret), payload));
    return `${proxyBase}/tva_sig=${sigHex}&tva_path=${encodeURIComponent(tokenPath)}&tva_exp=${expires}${normalizedPath}`;
  }

  const payload = `${normalizedPath}:${expires}`;
  const sigHex = toHex(await hmacSha256(new TextEncoder().encode(secret), payload));
  return `${proxyBase}${normalizedPath}?token=${sigHex}&expires=${expires}`;
}
