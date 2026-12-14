import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getAdminClient, requireUser } from '../_shared/supabaseAdmin.ts';

const MAX_FILES = 10;
const MAX_TOTAL_BYTES = 26_214_400; // 25 MB
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_UPLOADS_PER_WINDOW = 20;

function detectSignatureMime(bytes: Uint8Array): 'application/pdf' | 'image/jpeg' | 'image/png' | null {
  // PDF: %PDF- (25 50 44 46 2D)
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return 'application/pdf';
  }
  // JPEG: FF D8 FF
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  return null;
}

const MIME_TO_EXT: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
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

    // Check active student status
    const { data: student } = await admin
      .from('students')
      .select('user_id, batch_id, status, suspended_until')
      .eq('user_id', user.id)
      .maybeSingle();

    const isSuspended =
      student?.suspended_until && new Date(student.suspended_until) > new Date();

    if (!student || student.status !== 'active' || isSuspended) {
      return jsonResponse({ error: 'Forbidden: Active student status required.' }, 403);
    }

    // Rate limit check
    const sinceIso = new Date(Date.now() - RATE_LIMIT_WINDOW_MS).toISOString();
    const { count: recentUploads } = await admin
      .from('submission_upload_events')
      .select('id', { count: 'exact', head: true })
      .eq('student_id', user.id)
      .gte('created_at', sinceIso);

    if ((recentUploads ?? 0) >= MAX_UPLOADS_PER_WINDOW) {
      return jsonResponse({ error: 'Upload rate limit exceeded. Please try again later.' }, 429);
    }

    const formData = await req.formData();
    const submissionId = formData.get('submissionId');
    const file = formData.get('file');

    if (typeof submissionId !== 'string' || !(file instanceof File)) {
      return jsonResponse({ error: 'submissionId and file are required.' }, 400);
    }

    // Verify submission belongs to student and is not reviewed
    const { data: submission } = await admin
      .from('submissions')
      .select('id, status')
      .eq('id', submissionId)
      .eq('student_id', user.id)
      .maybeSingle();

    if (!submission) {
      return jsonResponse({ error: 'Submission not found.' }, 404);
    }
    if (submission.status === 'reviewed') {
      return jsonResponse({ error: 'Submission is already reviewed and locked.' }, 409);
    }

    // Read file bytes and check magic signature
    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const detectedMime = detectSignatureMime(bytes);
    if (!detectedMime) {
      return jsonResponse(
        { error: 'Invalid file signature. Only PDF, JPG, and PNG files are allowed.' },
        400
      );
    }

    // Check current file count and total size
    const { data: existingFiles } = await admin
      .from('submission_files')
      .select('file_size_bytes')
      .eq('submission_id', submissionId);

    const existingCount = existingFiles?.length ?? 0;
    const existingBytes =
      existingFiles?.reduce((sum, f) => sum + Number(f.file_size_bytes), 0) ?? 0;

    if (existingCount + 1 > MAX_FILES) {
      return jsonResponse({ error: `Maximum ${MAX_FILES} files allowed per submission.` }, 400);
    }
    if (existingBytes + bytes.byteLength > MAX_TOTAL_BYTES) {
      return jsonResponse({ error: 'Total submission size exceeds 25 MB limit.' }, 400);
    }

    // Safe random filename
    const ext = MIME_TO_EXT[detectedMime];
    const storagePath = `${user.id}/${submissionId}/${crypto.randomUUID()}.${ext}`;

    const { error: uploadErr } = await admin.storage
      .from('submissions')
      .upload(storagePath, bytes, { contentType: detectedMime, upsert: false });

    if (uploadErr) {
      return jsonResponse({ error: uploadErr.message }, 500);
    }

    const { data: fileRow, error: insertErr } = await admin
      .from('submission_files')
      .insert({
        submission_id: submissionId,
        student_id: user.id,
        storage_path: storagePath,
        original_name: file.name.slice(0, 180),
        mime_type: detectedMime,
        file_size_bytes: bytes.byteLength,
      })
      .select()
      .single();

    if (insertErr) {
      await admin.storage.from('submissions').remove([storagePath]);
      return jsonResponse({ error: insertErr.message }, 400);
    }

    await admin.from('submission_upload_events').insert({ student_id: user.id });

    return jsonResponse({ ok: true, file: fileRow });
  } catch {
    return jsonResponse({ error: 'Upload failed.' }, 400);
  }
});
