import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createClient } from '@supabase/supabase-js';
import { S3Client, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { pipeline } from 'node:stream/promises';
import { spawn } from 'node:child_process';

const app = express();
app.use(helmet());
app.use(express.json({ limit: '1mb' }));

const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? 'http://localhost:5174')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
      return cb(new Error('Origin not allowed by CORS'));
    },
  })
);

app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
  })
);

const PORT = Number(process.env.PORT ?? 4000);
const SUPABASE_URL = process.env.SUPABASE_URL ?? '';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
const B2_BUCKET = process.env.B2_BUCKET_NAME ?? '';
const CDN_PROXY_URL = (process.env.CDN_PROXY_URL ?? '').replace(/\/+$/, '');
const CDN_SIGNING_SECRET = process.env.CDN_SIGNING_SECRET ?? '';
const BUNNY_CDN_URL = (process.env.BUNNY_CDN_URL ?? '').replace(/\/+$/, '');
const BUNNY_TOKEN_KEY = process.env.BUNNY_TOKEN_KEY ?? '';
const WEBHOOK_SECRET = process.env.TRANSCODE_WEBHOOK_SECRET ?? '';
const ENABLE_1080P = process.env.ENABLE_1080P === 'true';

const supabase =
  SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

const s3 =
  process.env.B2_S3_ENDPOINT && process.env.B2_KEY_ID && process.env.B2_APP_KEY
    ? new S3Client({
        endpoint: process.env.B2_S3_ENDPOINT,
        region: process.env.B2_REGION ?? 'us-west-004',
        credentials: {
          accessKeyId: process.env.B2_KEY_ID,
          secretAccessKey: process.env.B2_APP_KEY,
        },
        forcePathStyle: true,
      })
    : null;

function signCdnProxyPath(objectPath: string, expiresSeconds = 3600, dirPrefix?: string): string {
  const normalized = objectPath.startsWith('/') ? objectPath : `/${objectPath}`;
  const expires = Math.floor(Date.now() / 1000) + expiresSeconds;
  if (dirPrefix) {
    const tokenPath = dirPrefix.startsWith('/') ? dirPrefix : `/${dirPrefix}`;
    const sig = crypto
      .createHmac('sha256', CDN_SIGNING_SECRET)
      .update(`dir:${tokenPath}:${expires}`)
      .digest('hex');
    return `${CDN_PROXY_URL}/tva_sig=${sig}&tva_path=${encodeURIComponent(tokenPath)}&tva_exp=${expires}${normalized}`;
  }
  const sig = crypto
    .createHmac('sha256', CDN_SIGNING_SECRET)
    .update(`${normalized}:${expires}`)
    .digest('hex');
  return `${CDN_PROXY_URL}${normalized}?token=${sig}&expires=${expires}`;
}

function signBunnyPath(objectPath: string, expiresSeconds = 3600, dirPrefix?: string): string {
  const normalized = objectPath.startsWith('/') ? objectPath : `/${objectPath}`;
  if (!BUNNY_TOKEN_KEY) return `${BUNNY_CDN_URL}${normalized}`;
  const expires = Math.floor(Date.now() / 1000) + expiresSeconds;
  const tokenPath = dirPrefix
    ? dirPrefix.startsWith('/')
      ? dirPrefix
      : `/${dirPrefix}`
    : normalized;
  const hashable = dirPrefix
    ? `${BUNNY_TOKEN_KEY}${tokenPath}${expires}token_path=${tokenPath}`
    : `${BUNNY_TOKEN_KEY}${normalized}${expires}`;
  const token = crypto
    .createHash('sha256')
    .update(hashable)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  if (dirPrefix) {
    return `${BUNNY_CDN_URL}/bcdn_token=${token}&token_path=${encodeURIComponent(tokenPath)}&expires=${expires}${normalized}`;
  }
  return `${BUNNY_CDN_URL}${normalized}?token=${token}&expires=${expires}`;
}

async function sendFailureAlert(videoId: string, message: string) {
  const resendKey = process.env.RESEND_API_KEY;
  const ownerEmail = process.env.OWNER_ALERT_EMAIL;
  if (!resendKey || !ownerEmail) return;
  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.RESEND_FROM_EMAIL ?? 'TVA Alerts <onboarding@resend.dev>',
      to: [ownerEmail],
      subject: `[TVA Video Processing Failed] ${videoId}`,
      text: `FFmpeg HLS processing failed for video ${videoId}.\nError: ${message}`,
    }),
  }).catch(() => {});
}

function runCommand(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', (chunk) => (stdout += chunk.toString()));
    proc.stderr.on('data', (chunk) => (stderr += chunk.toString()));
    proc.on('close', (code) => {
      if (code === 0) return resolve(stdout);
      return reject(new Error(`${cmd} exited ${code}: ${stderr.slice(-800)}`));
    });
    proc.on('error', reject);
  });
}

async function getVideoDuration(filePath: string): Promise<number> {
  try {
    const out = await runCommand('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      filePath,
    ]);
    return Math.round(Number(out.trim()) || 0);
  } catch {
    return 0;
  }
}

async function uploadDirectoryToB2(localDir: string, remotePrefix: string) {
  const entries = await fsp.readdir(localDir, { withFileTypes: true });
  for (const entry of entries) {
    const fullLocal = path.join(localDir, entry.name);
    const fullRemote = `${remotePrefix}/${entry.name}`;
    if (entry.isDirectory()) {
      await uploadDirectoryToB2(fullLocal, fullRemote);
    } else {
      const contentType = entry.name.endsWith('.m3u8')
        ? 'application/vnd.apple.mpegurl'
        : entry.name.endsWith('.ts')
        ? 'video/mp2t'
        : entry.name.endsWith('.jpg')
        ? 'image/jpeg'
        : 'application/octet-stream';

      await s3!.send(
        new PutObjectCommand({
          Bucket: B2_BUCKET,
          Key: fullRemote,
          Body: fs.createReadStream(fullLocal),
          ContentType: contentType,
          CacheControl: entry.name.endsWith('.ts')
            ? 'private, max-age=31536000, immutable'
            : 'private, max-age=60',
        })
      );
    }
  }
}

async function processVideoJob(videoId: string, objectKey: string) {
  if (!supabase || !s3 || !B2_BUCKET) {
    throw new Error('Server missing Supabase or Backblaze B2 credentials.');
  }

  const workDir = await fsp.mkdtemp(path.join(os.tmpdir(), `tva-hls-${videoId}-`));
  const inputFile = path.join(workDir, 'input.mp4');
  const outDir = path.join(workDir, 'hls');
  const thumbFile = path.join(outDir, 'thumbnail.jpg');

  try {
    await fsp.mkdir(outDir, { recursive: true });

    // 1. Download raw video from Backblaze B2
    const getRes = await s3.send(new GetObjectCommand({ Bucket: B2_BUCKET, Key: objectKey }));
    if (!getRes.Body) throw new Error('Empty response body from Backblaze B2.');
    await pipeline(getRes.Body as NodeJS.ReadableStream, fs.createWriteStream(inputFile));

    // 2. Duration & automatic thumbnail generation
    const durationSeconds = await getVideoDuration(inputFile);
    await runCommand('ffmpeg', [
      '-y',
      '-ss',
      String(Math.min(5, Math.max(0, Math.floor(durationSeconds / 4)))),
      '-i',
      inputFile,
      '-frames:v',
      '1',
      '-vf',
      'scale=640:-1',
      '-q:v',
      '4',
      thumbFile,
    ]).catch(() => {});

    // 3. Multi-bitrate AES-128 ENCRYPTED HLS conversion (480p, 720p, optional 1080p)
    //    Stops IDM / download managers from saving plain playable video files!
    const hlsKeyHex = crypto.randomBytes(16).toString('hex');
    const hlsKeyBytes = Buffer.from(hlsKeyHex, 'hex');
    const keyFilePath = path.join(workDir, 'enc.key');
    const keyInfoPath = path.join(workDir, 'enc.keyinfo');
    await fsp.writeFile(keyFilePath, hlsKeyBytes);
    const serverBaseUrl = (process.env.PUBLIC_SERVER_URL ?? '').replace(/\/+$/, '');
    const keyUri = serverBaseUrl
      ? `${serverBaseUrl}/api/videos/${videoId}/key`
      : `https://invalid.local/key`;
    await fsp.writeFile(keyInfoPath, `${keyUri}\n${keyFilePath}\n${crypto.randomBytes(16).toString('hex')}\n`);

    const qualities: Array<{ name: string; scale: string; bitrate: string; audio: string }> = [
      { name: '480p', scale: '854:480', bitrate: '900k', audio: '96k' },
      { name: '720p', scale: '1280:720', bitrate: '2200k', audio: '128k' },
    ];
    if (ENABLE_1080P) {
      qualities.push({ name: '1080p', scale: '1920:1080', bitrate: '4500k', audio: '128k' });
    }

    const masterLines = ['#EXTM3U', '#EXT-X-VERSION:3'];
    for (const q of qualities) {
      const qDir = path.join(outDir, q.name);
      await fsp.mkdir(qDir, { recursive: true });

      const ffmpegArgs = [
        '-y',
        '-i',
        inputFile,
        '-vf',
        `scale=${q.scale}:force_original_aspect_ratio=decrease,pad=ceil(iw/2)*2:ceil(ih/2)*2`,
        '-c:v',
        'h264',
        '-preset',
        'veryfast',
        '-b:v',
        q.bitrate,
        '-maxrate',
        q.bitrate,
        '-bufsize',
        `${parseInt(q.bitrate, 10) * 2}k`,
        '-c:a',
        'aac',
        '-b:a',
        q.audio,
        '-hls_time',
        '6',
        '-hls_playlist_type',
        'vod',
      ];
      if (serverBaseUrl) {
        ffmpegArgs.push('-hls_key_info_file', keyInfoPath);
      }
      ffmpegArgs.push(
        '-hls_segment_filename',
        path.join(qDir, 'seg_%04d.ts'),
        path.join(qDir, 'index.m3u8')
      );

      await runCommand('ffmpeg', ffmpegArgs);

      const bw = parseInt(q.bitrate, 10) * 1000;
      const res = q.scale.replace(':', 'x');
      masterLines.push(`#EXT-X-STREAM-INF:BANDWIDTH=${bw},RESOLUTION=${res}`);
      masterLines.push(`${q.name}/index.m3u8`);
    }

    // Store AES-128 key privately in Supabase settings/storage? Wait: store encrypted key in private bucket path!
    if (serverBaseUrl) {
      await s3.send(
        new PutObjectCommand({
          Bucket: B2_BUCKET,
          Key: `keys/${videoId}.key`,
          Body: hlsKeyBytes,
          ContentType: 'application/octet-stream',
          CacheControl: 'private, no-store',
        })
      );
    }

    await fsp.writeFile(path.join(outDir, 'master.m3u8'), masterLines.join('\n') + '\n');

    // 4. Upload HLS directory + thumbnail to Backblaze B2
    const remotePrefix = `hls/${videoId}`;
    await uploadDirectoryToB2(outDir, remotePrefix);

    const hlsManifestKey = `${remotePrefix}/master.m3u8`;
    const thumbnailKey = fs.existsSync(thumbFile) ? `${remotePrefix}/thumbnail.jpg` : null;

    // 5. Mark video ready in Supabase + notify enrolled batch
    const { data: videoRow } = await supabase
      .from('batch_videos')
      .update({
        upload_status: 'ready',
        processing_error: null,
        hls_manifest_key: hlsManifestKey,
        thumbnail_key: thumbnailKey,
        duration_seconds: durationSeconds,
        available_qualities: qualities.map((q) => q.name),
      })
      .eq('id', videoId)
      .select('batch_id, title')
      .single();

    if (videoRow?.batch_id) {
      await supabase.from('notifications').insert({
        title: `New Lecture Ready: ${videoRow.title}`,
        body: `Processed in ${qualities.map((q) => q.name).join(' / ')} adaptive quality.`,
        category: 'video',
        batch_id: videoRow.batch_id,
        link_path: '/candidate/recordings',
      });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown transcode failure';
    console.error(`[transcode-error] video=${videoId}:`, msg);
    await supabase
      .from('batch_videos')
      .update({ upload_status: 'failed', processing_error: msg.slice(0, 500) })
      .eq('id', videoId);
    await sendFailureAlert(videoId, msg);
  } finally {
    await fsp.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

// Health check for uptime monitoring (UptimeRobot / BetterStack)
app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'tva-video-server',
    timestamp: new Date().toISOString(),
    configured: {
      supabase: Boolean(supabase),
      storage: Boolean(s3 && B2_BUCKET),
      cdnProxy: Boolean(CDN_PROXY_URL && CDN_SIGNING_SECRET),
      bunny: Boolean(BUNNY_CDN_URL),
    },
  });
});

// Authenticated AES-128 HLS decryption key endpoint (prevents downloading encrypted .ts segments)
app.get('/api/videos/:videoId/key', async (req, res) => {
  if (!supabase || !s3 || !B2_BUCKET) return res.status(503).send('Not configured');
  const authHeader = req.header('authorization');
  if (!authHeader?.startsWith('Bearer ')) return res.status(401).send('Unauthorized');

  const token = authHeader.slice(7).trim();
  const { data: userData, error: authErr } = await supabase.auth.getUser(token);
  if (authErr || !userData.user) return res.status(401).send('Invalid session');

  const videoId = req.params.videoId;
  const { data: staffRow } = await supabase
    .from('staff')
    .select('role')
    .eq('user_id', userData.user.id)
    .maybeSingle();

  if (!staffRow) {
    const { data: student } = await supabase
      .from('students')
      .select('batch_id, status, suspended_until')
      .eq('user_id', userData.user.id)
      .maybeSingle();
    const isSuspended =
      student?.suspended_until && new Date(student.suspended_until) > new Date();
    if (!student || student.status !== 'active' || isSuspended) {
      return res.status(403).send('Forbidden');
    }
    const { data: video } = await supabase
      .from('batch_videos')
      .select('batch_id, is_published, upload_status')
      .eq('id', videoId)
      .maybeSingle();
    if (!video || !video.is_published || video.upload_status !== 'ready') {
      return res.status(404).send('Unavailable');
    }
    if (video.batch_id !== student.batch_id) {
      const { data: sb } = await supabase
        .from('student_batches')
        .select('batch_id')
        .eq('student_id', userData.user.id)
        .eq('batch_id', video.batch_id)
        .maybeSingle();
      if (!sb) return res.status(403).send('Forbidden');
    }
  }

  try {
    const keyObj = await s3.send(new GetObjectCommand({ Bucket: B2_BUCKET, Key: `keys/${videoId}.key` }));
    if (!keyObj.Body) return res.status(404).send('Key missing');
    const chunks: Buffer[] = [];
    for await (const chunk of keyObj.Body as AsyncIterable<Buffer>) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(Buffer.concat(chunks));
  } catch {
    return res.status(404).send('Key not found');
  }
});

// Trigger background FFmpeg HLS processing after Backblaze B2 multipart upload completes
app.post('/api/webhooks/transcode', (req, res) => {
  const secret = req.header('x-tva-secret');
  if (!WEBHOOK_SECRET || secret !== WEBHOOK_SECRET) {
    return res.status(401).json({ error: 'Unauthorized webhook' });
  }
  const { videoId, objectKey } = req.body as { videoId?: string; objectKey?: string };
  if (!videoId || !objectKey) {
    return res.status(400).json({ error: 'videoId and objectKey are required' });
  }

  // Acknowledge immediately and process in background
  setImmediate(() => {
    processVideoJob(videoId, objectKey).catch((err) => {
      console.error('Unhandled job error:', err);
    });
  });

  return res.status(202).json({ ok: true, queued: true, videoId });
});

// Authenticated Bunny CDN / B2 playback URL endpoint (mirrors Edge Function for Express deployments)
app.post('/api/videos/sign', async (req, res) => {
  if (!supabase) return res.status(503).json({ error: 'Supabase not configured' });
  const authHeader = req.header('authorization');
  if (!authHeader?.startsWith('Bearer ')) return res.status(401).json({ error: 'Unauthorized' });

  const token = authHeader.slice(7).trim();
  const { data: userData, error: authErr } = await supabase.auth.getUser(token);
  if (authErr || !userData.user) return res.status(401).json({ error: 'Invalid session' });

  const { videoId } = req.body as { videoId?: string };
  if (!videoId) return res.status(400).json({ error: 'videoId required' });

  const { data: student } = await supabase
    .from('students')
    .select('batch_id, status, suspended_until')
    .eq('user_id', userData.user.id)
    .maybeSingle();

  const isSuspended =
    student?.suspended_until && new Date(student.suspended_until) > new Date();
  if (!student || student.status !== 'active' || isSuspended) {
    return res.status(403).json({ error: 'Active student status required' });
  }

  const { data: video } = await supabase
    .from('batch_videos')
    .select('batch_id, hls_manifest_key, b2_object_key, upload_status, is_published')
    .eq('id', videoId)
    .maybeSingle();

  if (!video || !video.is_published || video.upload_status !== 'ready') {
    return res.status(404).json({ error: 'Video unavailable' });
  }

  if (video.batch_id !== student.batch_id) {
    const { data: sb } = await supabase
      .from('student_batches')
      .select('batch_id')
      .eq('student_id', userData.user.id)
      .eq('batch_id', video.batch_id)
      .maybeSingle();
    if (!sb) return res.status(403).json({ error: 'Forbidden' });
  }

  if (video.hls_manifest_key && CDN_PROXY_URL && CDN_SIGNING_SECRET) {
    const dir = video.hls_manifest_key.split('/').slice(0, -1).join('/') + '/';
    return res.json({ signedUrl: signCdnProxyPath(video.hls_manifest_key, 3600, dir), isHls: true, provider: 'cloudflare_proxy' });
  }
  if (video.hls_manifest_key && BUNNY_CDN_URL) {
    const dir = video.hls_manifest_key.split('/').slice(0, -1).join('/') + '/';
    return res.json({ signedUrl: signBunnyPath(video.hls_manifest_key, 3600, dir), isHls: true, provider: 'bunny_cdn' });
  }
  if (video.b2_object_key && CDN_PROXY_URL && CDN_SIGNING_SECRET) {
    return res.json({ signedUrl: signCdnProxyPath(video.b2_object_key, 3600), isHls: false, provider: 'cloudflare_proxy' });
  }
  if (video.b2_object_key && BUNNY_CDN_URL) {
    return res.json({ signedUrl: signBunnyPath(video.b2_object_key, 3600), isHls: false, provider: 'bunny_cdn' });
  }
  if (video.b2_object_key && s3 && B2_BUCKET) {
    const url = await getSignedUrl(
      s3,
      new GetObjectCommand({ Bucket: B2_BUCKET, Key: video.b2_object_key }),
      { expiresIn: 3600 }
    );
    return res.json({ signedUrl: url, isHls: false, provider: 's3_direct' });
  }

  return res.status(503).json({ error: 'Storage delivery not configured' });
});

app.listen(PORT, () => {
  console.log(`TVA video server listening on port ${PORT}`);
});
