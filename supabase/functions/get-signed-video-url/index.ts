import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getAdminClient, requireUser } from '../_shared/supabaseAdmin.ts';
import {
  createB2PresignedUrl,
  getB2Config,
  inferVideoMimeType,
  signBunnyCdnUrl,
  signCdnProxyUrl,
} from '../_shared/b2AndBunny.ts';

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

    // Allow staff (owner/mentor/uploader) to preview any video, or active enrolled students
    const { data: staffRow } = await admin
      .from('staff')
      .select('role')
      .eq('user_id', user.id)
      .maybeSingle();

    const isStaff = Boolean(staffRow && ['owner', 'mentor', 'uploader'].includes(staffRow.role));

    const { data: student } = isStaff
      ? { data: null }
      : await admin
          .from('students')
          .select('batch_id, status, suspended_until')
          .eq('user_id', user.id)
          .maybeSingle();

    if (!isStaff) {
      const isSuspended =
        student?.suspended_until && new Date(student.suspended_until) > new Date();

      if (!student || student.status !== 'active' || isSuspended) {
        return jsonResponse({ error: 'Forbidden: Active student access required.' }, 403);
      }
    }

    const { videoId } = (await req.json()) as { videoId?: string };
    if (!videoId) {
      return jsonResponse({ error: 'videoId is required.' }, 400);
    }

    const { data: video } = await admin
      .from('batch_videos')
      .select(
        'batch_id, storage_path, video_url, b2_object_key, hls_manifest_key, storage_provider, is_published, upload_status, publish_at'
      )
      .eq('id', videoId)
      .maybeSingle();

    if (!video) {
      return jsonResponse({ error: 'Video not found.' }, 404);
    }

    if (!isStaff) {
      // Verify batch ownership (primary batch OR multi-batch enrollment)
      let hasAccess = video.batch_id === student!.batch_id;
      if (!hasAccess) {
        const { data: sb } = await admin
          .from('student_batches')
          .select('batch_id')
          .eq('student_id', user.id)
          .eq('batch_id', video.batch_id)
          .maybeSingle();
        hasAccess = Boolean(sb);
      }

      if (!hasAccess) {
        return jsonResponse({ error: 'Forbidden: Video belongs to another batch.' }, 403);
      }

      if (
        !video.is_published ||
        video.upload_status !== 'ready' ||
        (video.publish_at && new Date(video.publish_at) > new Date())
      ) {
        return jsonResponse({ error: 'Video is not available yet.' }, 403);
      }
    } else if (video.upload_status !== 'ready') {
      return jsonResponse({ error: `Video status is "${video.upload_status}", not ready yet.` }, 400);
    }

    // 1. Private S3-compatible storage (IDrive e2 / R2 / B2)
    //    Priority: Cloudflare Worker Signed Proxy -> Optional Bunny CDN -> Direct S3 presigned URL
    if (video.storage_provider === 'backblaze_bunny') {
      if (video.hls_manifest_key) {
        const dirPrefix = video.hls_manifest_key.split('/').slice(0, -1).join('/') + '/';
        const workerHls = await signCdnProxyUrl(video.hls_manifest_key, 3600, dirPrefix);
        if (workerHls) {
          return jsonResponse({ signedUrl: workerHls, isHls: true, provider: 'cloudflare_proxy' });
        }
        const bunnyHls = await signBunnyCdnUrl(video.hls_manifest_key, 3600, dirPrefix);
        if (bunnyHls) {
          return jsonResponse({ signedUrl: bunnyHls, isHls: true, provider: 'bunny_cdn' });
        }
      }

      if (video.b2_object_key) {
        const workerMp4 = await signCdnProxyUrl(video.b2_object_key, 3600);
        if (workerMp4) {
          return jsonResponse({ signedUrl: workerMp4, isHls: false, provider: 'cloudflare_proxy' });
        }
        const bunnyMp4 = await signBunnyCdnUrl(video.b2_object_key, 3600);
        if (bunnyMp4) {
          return jsonResponse({ signedUrl: bunnyMp4, isHls: false, provider: 'bunny_cdn' });
        }
        const cfg = getB2Config();
        if (cfg) {
          const videoMime = inferVideoMimeType(video.b2_object_key);
          const s3Signed = await createB2PresignedUrl(
            cfg,
            'GET',
            video.b2_object_key,
            {
              'response-content-type': videoMime,
              'response-content-disposition': 'inline',
            },
            3600
          );
          return jsonResponse({ signedUrl: s3Signed, isHls: false, provider: 's3_direct' });
        }
      }
      return jsonResponse({ error: 'Video storage keys are not configured.' }, 503);
    }

    // 2. Supabase private storage video
    if (video.storage_path) {
      const { data: signed, error: signErr } = await admin.storage
        .from('videos')
        .createSignedUrl(video.storage_path, 3600);

      if (signErr || !signed?.signedUrl) {
        return jsonResponse({ error: signErr?.message ?? 'Unable to sign video URL.' }, 500);
      }

      return jsonResponse({ signedUrl: signed.signedUrl, isHls: false });
    }

    // 3. External fallback URL
    if (video.video_url) {
      return jsonResponse({ signedUrl: video.video_url, isHls: /\.m3u8(\?|$)/i.test(video.video_url) });
    }

    return jsonResponse({ error: 'Video source missing.' }, 404);
  } catch {
    return jsonResponse({ error: 'Bad request.' }, 400);
  }
});
