import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getAdminClient, requireOwner } from '../_shared/supabaseAdmin.ts';
import {
  createB2PresignedUrl,
  getB2Config,
  inferVideoMimeType,
  signedB2Request,
} from '../_shared/b2AndBunny.ts';

const PART_SIZE_BYTES = 32 * 1024 * 1024; // 32 MB parts (supports up to ~320 GB w/ 10,000 parts, much higher throughput)

async function notifyFailedUpload(title: string, errorText: string) {
  const resendKey = Deno.env.get('RESEND_API_KEY');
  const ownerEmail = Deno.env.get('OWNER_ALERT_EMAIL');
  const fromEmail = Deno.env.get('RESEND_FROM_EMAIL') ?? 'TVA Alerts <onboarding@resend.dev>';
  if (!resendKey || !ownerEmail) return;
  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: fromEmail,
      to: [ownerEmail],
      subject: `[TVA Upload Failed] ${title}`,
      text: `Video upload failed for "${title}".\nError: ${errorText}\nTime (UTC): ${new Date().toISOString()}`,
    }),
  }).catch(() => {});
}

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

    const cfg = getB2Config();
    if (!cfg) {
      return jsonResponse(
        {
          error:
            'Backblaze B2 is not configured yet. Add B2_S3_ENDPOINT, B2_REGION, B2_BUCKET_NAME, B2_KEY_ID, and B2_APP_KEY in Supabase Edge Function Secrets.',
          notConfigured: true,
        },
        503
      );
    }

    const body = (await req.json()) as {
      action?: 'init' | 'sign_part' | 'sign_parts' | 'complete' | 'abort' | 'mark_failed';
      batchId?: string;
      videoId?: string;
      title?: string;
      description?: string;
      subject?: string;
      topic?: string;
      dateLabel?: string;
      fileName?: string;
      contentType?: string;
      fileSizeBytes?: number;
      publishAt?: string | null;
      isPublished?: boolean;
      uploadId?: string;
      objectKey?: string;
      partNumber?: number;
      partNumbers?: number[];
      parts?: Array<{ partNumber: number; etag: string }>;
      errorMessage?: string;
    };

    if (body.action === 'init') {
      if (!body.batchId || !body.title || !body.fileName) {
        return jsonResponse({ error: 'batchId, title, and fileName are required.' }, 400);
      }

      const ext = body.fileName.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4';
      const videoUuid = crypto.randomUUID();
      const objectKey = `raw/${body.batchId}/${videoUuid}.${ext}`;

      const initMime = body.contentType && body.contentType.startsWith('video/')
        ? body.contentType
        : inferVideoMimeType(body.fileName);
      const initRes = await signedB2Request(cfg, 'POST', objectKey, { uploads: '' }, '', initMime);
      if (!initRes.ok) {
        const text = await initRes.text();
        return jsonResponse({ error: `B2 init failed: ${text}` }, 502);
      }

      const xml = await initRes.text();
      const uploadIdMatch = xml.match(/<UploadId>([^<]+)<\/UploadId>/);
      if (!uploadIdMatch) {
        return jsonResponse({ error: 'B2 did not return an UploadId.' }, 502);
      }
      const uploadId = uploadIdMatch[1];

      const { data: row, error: dbErr } = await admin
        .from('batch_videos')
        .insert({
          batch_id: body.batchId,
          title: body.title.trim(),
          description: body.description?.trim() || null,
          subject: body.subject?.trim() || null,
          topic: body.topic?.trim() || null,
          date_label: body.dateLabel?.trim() || null,
          b2_object_key: objectKey,
          storage_provider: 'backblaze_bunny',
          file_size_bytes: body.fileSizeBytes ?? 0,
          upload_status: 'uploading',
          is_published: body.isPublished ?? true,
          publish_at: body.publishAt || null,
          uploaded_by: owner.id,
        })
        .select('id')
        .single();

      if (dbErr || !row) {
        await signedB2Request(cfg, 'DELETE', objectKey, { uploadId }).catch(() => {});
        return jsonResponse({ error: dbErr?.message ?? 'DB insert failed.' }, 500);
      }

      await admin.from('audit_log').insert({
        actor_id: owner.id,
        actor_role: 'owner',
        action: 'b2_video_upload_started',
        target_type: 'batch_video',
        target_id: row.id,
        details: { title: body.title, fileSizeBytes: body.fileSizeBytes ?? 0 },
      });

      return jsonResponse({
        ok: true,
        videoId: row.id,
        uploadId,
        objectKey,
        partSizeBytes: PART_SIZE_BYTES,
      });
    }

    if (body.action === 'sign_parts') {
      if (!body.objectKey || !body.uploadId || !Array.isArray(body.partNumbers) || body.partNumbers.length === 0) {
        return jsonResponse({ error: 'objectKey, uploadId, and partNumbers[] are required.' }, 400);
      }
      const capped = body.partNumbers.slice(0, 100);
      const urls: Record<string, string> = {};
      await Promise.all(
        capped.map(async (num) => {
          urls[String(num)] = await createB2PresignedUrl(
            cfg,
            'PUT',
            body.objectKey!,
            { partNumber: String(num), uploadId: body.uploadId! },
            7200
          );
        })
      );
      return jsonResponse({ ok: true, urls });
    }

    if (body.action === 'sign_part') {
      if (!body.objectKey || !body.uploadId || !body.partNumber) {
        return jsonResponse({ error: 'objectKey, uploadId, and partNumber are required.' }, 400);
      }
      const url = await createB2PresignedUrl(
        cfg,
        'PUT',
        body.objectKey,
        { partNumber: String(body.partNumber), uploadId: body.uploadId },
        3600
      );
      return jsonResponse({ ok: true, url });
    }

    if (body.action === 'complete') {
      if (!body.videoId || !body.objectKey || !body.uploadId || !body.parts?.length) {
        return jsonResponse({ error: 'videoId, objectKey, uploadId, and parts are required.' }, 400);
      }

      const sortedParts = [...body.parts].sort((a, b) => a.partNumber - b.partNumber);
      const xmlBody =
        `<CompleteMultipartUpload>` +
        sortedParts
          .map(
            (p) =>
              `<Part><PartNumber>${p.partNumber}</PartNumber><ETag>${p.etag.replace(/"/g, '')}</ETag></Part>`
          )
          .join('') +
        `</CompleteMultipartUpload>`;

      const completeRes = await signedB2Request(
        cfg,
        'POST',
        body.objectKey,
        { uploadId: body.uploadId },
        xmlBody
      );

      if (!completeRes.ok) {
        const errText = await completeRes.text();
        await admin
          .from('batch_videos')
          .update({ upload_status: 'failed', processing_error: errText.slice(0, 500) })
          .eq('id', body.videoId);
        await notifyFailedUpload(body.title ?? body.videoId, errText);
        return jsonResponse({ error: `B2 complete failed: ${errText}` }, 502);
      }

      // If FFmpeg transcode server webhook is configured, mark processing and trigger it
      const transcodeUrl = Deno.env.get('TRANSCODE_WEBHOOK_URL');
      const transcodeSecret = Deno.env.get('TRANSCODE_WEBHOOK_SECRET') ?? '';
      let nextStatus: 'processing' | 'ready' = 'ready';

      if (transcodeUrl) {
        nextStatus = 'processing';
        fetch(transcodeUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-tva-secret': transcodeSecret,
          },
          body: JSON.stringify({
            videoId: body.videoId,
            objectKey: body.objectKey,
          }),
        }).catch(() => {});
      }

      await admin
        .from('batch_videos')
        .update({ upload_status: nextStatus, processing_error: null })
        .eq('id', body.videoId);

      // Notify enrolled batch students when immediately ready
      if (nextStatus === 'ready' && body.batchId) {
        await admin.from('notifications').insert({
          title: `New Lecture: ${body.title ?? 'Class Recording'}`,
          body: body.description?.slice(0, 140) || 'A new lecture is now available in Recordings.',
          category: 'video',
          batch_id: body.batchId,
          link_path: '/candidate/recordings',
          created_by: owner.id,
        });
      }

      await admin.from('audit_log').insert({
        actor_id: owner.id,
        actor_role: 'owner',
        action: 'b2_video_upload_completed',
        target_type: 'batch_video',
        target_id: body.videoId,
        details: { status: nextStatus },
      });

      return jsonResponse({ ok: true, status: nextStatus });
    }

    if (body.action === 'abort' || body.action === 'mark_failed') {
      if (body.objectKey && body.uploadId) {
        await signedB2Request(cfg, 'DELETE', body.objectKey, { uploadId: body.uploadId }).catch(
          () => {}
        );
      }
      if (body.videoId) {
        await admin
          .from('batch_videos')
          .update({
            upload_status: 'failed',
            processing_error: body.errorMessage ?? 'Upload aborted or interrupted.',
          })
          .eq('id', body.videoId);
        await notifyFailedUpload(
          body.title ?? body.videoId,
          body.errorMessage ?? 'Upload aborted or interrupted.'
        );
      }
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: 'Invalid action.' }, 400);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Multipart operation failed.' },
      500
    );
  }
});
