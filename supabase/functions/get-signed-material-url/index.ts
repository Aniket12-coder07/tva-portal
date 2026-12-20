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

    const { data: student } = await admin
      .from('students')
      .select('batch_id, status, suspended_until')
      .eq('user_id', user.id)
      .maybeSingle();

    const isSuspended =
      student?.suspended_until && new Date(student.suspended_until) > new Date();

    if (!student || student.status !== 'active' || isSuspended) {
      return jsonResponse({ error: 'Forbidden: Active student access required.' }, 403);
    }

    const { kind, id } = (await req.json()) as {
      kind?: 'material' | 'worksheet' | 'feedback' | 'question_image';
      id?: string;
    };

    if (!kind || !id) {
      return jsonResponse({ error: 'kind and id are required.' }, 400);
    }

    let bucket = 'materials';
    let storagePath: string | null = null;
    let allowDownload = false;
    let mimeType = 'application/pdf';

    if (kind === 'material') {
      const { data: mat } = await admin
        .from('materials')
        .select('storage_path, batch_id, allow_download, mime_type, is_published, publish_at')
        .eq('id', id)
        .maybeSingle();

      if (!mat || !mat.is_published || (mat.publish_at && new Date(mat.publish_at) > new Date())) {
        return jsonResponse({ error: 'Material not found.' }, 404);
      }

      if (mat.batch_id && mat.batch_id !== student.batch_id) {
        const { data: sb } = await admin
          .from('student_batches')
          .select('batch_id')
          .eq('student_id', user.id)
          .eq('batch_id', mat.batch_id)
          .maybeSingle();
        if (!sb) {
          return jsonResponse({ error: 'Forbidden' }, 403);
        }
      }

      storagePath = mat.storage_path;
      allowDownload = Boolean(mat.allow_download);
      mimeType = mat.mime_type ?? 'application/pdf';
    } else if (kind === 'worksheet') {
      const { data: assignment } = await admin
        .from('assignments')
        .select('worksheet_storage_path, batch_id')
        .eq('id', id)
        .maybeSingle();
      if (!assignment) {
        return jsonResponse({ error: 'Not found' }, 404);
      }
      if (assignment.batch_id && assignment.batch_id !== student.batch_id) {
        const { data: sb } = await admin
          .from('student_batches')
          .select('batch_id')
          .eq('student_id', user.id)
          .eq('batch_id', assignment.batch_id)
          .maybeSingle();
        if (!sb) return jsonResponse({ error: 'Forbidden' }, 403);
      }
      storagePath = assignment.worksheet_storage_path;
    } else if (kind === 'feedback') {
      const { data: sub } = await admin
        .from('submissions')
        .select('feedback_file_path, student_id')
        .eq('id', id)
        .maybeSingle();
      if (!sub || sub.student_id !== user.id) {
        return jsonResponse({ error: 'Forbidden' }, 403);
      }
      bucket = 'submissions';
      storagePath = sub.feedback_file_path;
    } else if (kind === 'question_image') {
      const { data: q } = await admin
        .from('practice_questions')
        .select('image_path')
        .eq('id', id)
        .maybeSingle();
      bucket = 'question-images';
      storagePath = q?.image_path ?? null;
      mimeType = 'image/jpeg';
    }

    if (!storagePath) {
      return jsonResponse({ error: 'File not found.' }, 404);
    }

    const ttl = allowDownload ? 300 : 60;
    const { data: signed, error: signErr } = await admin.storage
      .from(bucket)
      .createSignedUrl(storagePath, ttl);

    if (signErr || !signed?.signedUrl) {
      return jsonResponse({ error: signErr?.message ?? 'Unable to generate signed URL.' }, 500);
    }

    return jsonResponse({ signedUrl: signed.signedUrl, allowDownload, mimeType });
  } catch {
    return jsonResponse({ error: 'Bad request.' }, 400);
  }
});
