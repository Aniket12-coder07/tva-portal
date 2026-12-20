-- Trisha Victory Academy — Full Platform Upgrade Migration
-- Adds:
--   - Mentor role & mentor_batches assignment
--   - Multi-batch student enrollment (student_batches) + student_code + profile fields
--   - Backblaze B2 / Bunny CDN HLS video metadata, status, scheduling, thumbnails
--   - video_progress (continue watching, resume playback, learning progress)
--   - user_devices (concurrent-device monitoring & session revoke)
--   - Batch-specific materials (PDF, Word, PPT, Images) + allow_download + publish_at
--   - Batch-specific practice tests (timed/untimed) + image-based MCQs
--   - current_affairs (daily current affairs & defence news)
--   - notifications & notification_reads (notification bell & history)

-- 1. Expand staff roles to include 'mentor'
ALTER TABLE public.staff DROP CONSTRAINT IF EXISTS staff_role_check;
ALTER TABLE public.staff
  ADD CONSTRAINT staff_role_check CHECK (role IN ('owner', 'uploader', 'mentor'));

CREATE OR REPLACE FUNCTION public.is_mentor()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.staff WHERE user_id = auth.uid() AND role = 'mentor'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.staff WHERE user_id = auth.uid() AND role IN ('owner', 'uploader', 'mentor')
  );
$$;

CREATE OR REPLACE FUNCTION public.can_review_submissions()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.staff
    WHERE user_id = auth.uid()
      AND (role IN ('owner', 'mentor') OR (role = 'uploader' AND can_review_submissions = true))
  );
$$;

-- 2. Student code, profile fields & multi-batch enrollment
CREATE SEQUENCE IF NOT EXISTS public.student_code_seq START 1001;

ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS student_code text UNIQUE,
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS bio text;

UPDATE public.students
SET student_code = 'TVA-' || nextval('public.student_code_seq')::text
WHERE student_code IS NULL;

ALTER TABLE public.students
  ALTER COLUMN student_code SET DEFAULT ('TVA-' || nextval('public.student_code_seq')::text);

CREATE TABLE IF NOT EXISTS public.student_batches (
  student_id uuid NOT NULL REFERENCES public.students(user_id) ON DELETE CASCADE,
  batch_id uuid NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  enrolled_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (student_id, batch_id)
);

INSERT INTO public.student_batches (student_id, batch_id)
SELECT user_id, batch_id FROM public.students
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.mentor_batches (
  mentor_id uuid NOT NULL REFERENCES public.staff(user_id) ON DELETE CASCADE,
  batch_id uuid NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (mentor_id, batch_id)
);

CREATE OR REPLACE FUNCTION public.student_has_batch(p_batch_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT public.is_active_student() AND (
    p_batch_id = public.current_student_batch_id()
    OR EXISTS (
      SELECT 1 FROM public.student_batches sb
      WHERE sb.student_id = auth.uid() AND sb.batch_id = p_batch_id
    )
  );
$$;

-- 3. Expand batch_videos for Backblaze B2 + Bunny CDN HLS + FFmpeg processing
ALTER TABLE public.batch_videos
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS subject text,
  ADD COLUMN IF NOT EXISTS b2_object_key text,
  ADD COLUMN IF NOT EXISTS hls_manifest_key text,
  ADD COLUMN IF NOT EXISTS thumbnail_key text,
  ADD COLUMN IF NOT EXISTS storage_provider text NOT NULL DEFAULT 'supabase',
  ADD COLUMN IF NOT EXISTS file_size_bytes bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS duration_seconds integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS upload_status text NOT NULL DEFAULT 'ready',
  ADD COLUMN IF NOT EXISTS processing_error text,
  ADD COLUMN IF NOT EXISTS available_qualities text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS is_published boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS publish_at timestamptz,
  ADD COLUMN IF NOT EXISTS uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.batch_videos DROP CONSTRAINT IF EXISTS batch_videos_storage_provider_check;
ALTER TABLE public.batch_videos
  ADD CONSTRAINT batch_videos_storage_provider_check
  CHECK (storage_provider IN ('supabase', 'backblaze_bunny', 'external'));

ALTER TABLE public.batch_videos DROP CONSTRAINT IF EXISTS batch_videos_upload_status_check;
ALTER TABLE public.batch_videos
  ADD CONSTRAINT batch_videos_upload_status_check
  CHECK (upload_status IN ('uploading', 'processing', 'ready', 'failed'));

DROP TRIGGER IF EXISTS trg_batch_videos_updated_at ON public.batch_videos;
CREATE TRIGGER trg_batch_videos_updated_at
  BEFORE UPDATE ON public.batch_videos
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- 4. Video Progress (continue watching, resume playback, completion stats)
CREATE TABLE IF NOT EXISTS public.video_progress (
  student_id uuid NOT NULL REFERENCES public.students(user_id) ON DELETE CASCADE,
  video_id uuid NOT NULL REFERENCES public.batch_videos(id) ON DELETE CASCADE,
  last_position_seconds integer NOT NULL DEFAULT 0 CHECK (last_position_seconds >= 0),
  duration_seconds integer NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0),
  completed boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (student_id, video_id)
);

CREATE INDEX IF NOT EXISTS idx_video_progress_student_time
  ON public.video_progress (student_id, updated_at DESC);

-- 5. Concurrent Device Monitoring & Per-Device Session Revoke
CREATE TABLE IF NOT EXISTS public.user_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_id text NOT NULL,
  device_label text NOT NULL,
  user_agent text,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  is_revoked boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, device_id)
);

CREATE INDEX IF NOT EXISTS idx_user_devices_user
  ON public.user_devices (user_id, is_revoked, last_seen_at DESC);

-- 6. Study Materials: multi-format, batch-specific, download toggle, scheduling
ALTER TABLE public.materials
  ADD COLUMN IF NOT EXISTS batch_id uuid REFERENCES public.batches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS subject text,
  ADD COLUMN IF NOT EXISTS mime_type text NOT NULL DEFAULT 'application/pdf',
  ADD COLUMN IF NOT EXISTS allow_download boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_published boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS publish_at timestamptz;

UPDATE storage.buckets
SET
  file_size_limit = 52428800,
  allowed_mime_types = ARRAY[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'image/jpeg',
    'image/png',
    'image/webp'
  ]
WHERE id = 'materials';

-- Private bucket for MCQ question images
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('question-images', 'question-images', false, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 7. Practice Tests: batch-specific, timed/untimed, image-based MCQs
ALTER TABLE public.practice_tests
  ADD COLUMN IF NOT EXISTS batch_id uuid REFERENCES public.batches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_timed boolean NOT NULL DEFAULT true;

ALTER TABLE public.practice_questions
  ADD COLUMN IF NOT EXISTS image_path text;

DROP VIEW IF EXISTS public.student_practice_questions;
CREATE VIEW public.student_practice_questions AS
SELECT id, test_id, question_text, image_path, option_a, option_b, option_c, option_d, sort_order
FROM public.practice_questions
ORDER BY sort_order ASC;

-- 8. Current Affairs & Defence News
CREATE TABLE IF NOT EXISTS public.current_affairs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  category text NOT NULL DEFAULT 'Daily Current Affairs'
    CHECK (category IN ('Daily Current Affairs', 'Defence News', 'Exam Update')),
  summary text,
  body text NOT NULL,
  source_url text,
  published_date date NOT NULL DEFAULT current_date,
  batch_id uuid REFERENCES public.batches(id) ON DELETE SET NULL,
  is_published boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_current_affairs_date
  ON public.current_affairs (published_date DESC, created_at DESC);

-- 9. Notifications & Read Receipts
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  body text NOT NULL,
  category text NOT NULL DEFAULT 'announcement'
    CHECK (category IN ('announcement', 'video', 'material', 'test', 'assignment', 'current_affairs', 'approval', 'security')),
  batch_id uuid REFERENCES public.batches(id) ON DELETE CASCADE,
  target_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  link_path text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_time
  ON public.notifications (created_at DESC);

CREATE TABLE IF NOT EXISTS public.notification_reads (
  notification_id uuid NOT NULL REFERENCES public.notifications(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (notification_id, user_id)
);

-- 10. Academy Settings defaults
INSERT INTO public.academy_settings (key, value_json)
VALUES
  ('max_devices_per_student', '2'::jsonb),
  ('default_allow_download', 'false'::jsonb),
  ('owner_alert_email', '""'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- 11. Enable RLS on all new tables
ALTER TABLE public.student_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mentor_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.current_affairs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_reads ENABLE ROW LEVEL SECURITY;

-- Policies: student_batches
DROP POLICY IF EXISTS student_batches_owner_all ON public.student_batches;
CREATE POLICY student_batches_owner_all ON public.student_batches
  FOR ALL USING (public.is_owner()) WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS student_batches_student_select ON public.student_batches;
CREATE POLICY student_batches_student_select ON public.student_batches
  FOR SELECT USING (public.is_active_student() AND student_id = auth.uid());

-- Policies: mentor_batches
DROP POLICY IF EXISTS mentor_batches_owner_all ON public.mentor_batches;
CREATE POLICY mentor_batches_owner_all ON public.mentor_batches
  FOR ALL USING (public.is_owner()) WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS mentor_batches_mentor_select ON public.mentor_batches;
CREATE POLICY mentor_batches_mentor_select ON public.mentor_batches
  FOR SELECT USING (mentor_id = auth.uid());

-- Policies: batches (allow students enrolled in multi-batch & assigned mentors)
DROP POLICY IF EXISTS batches_student_select_own ON public.batches;
CREATE POLICY batches_student_select_own ON public.batches
  FOR SELECT USING (public.student_has_batch(id));

DROP POLICY IF EXISTS batches_mentor_select ON public.batches;
CREATE POLICY batches_mentor_select ON public.batches
  FOR SELECT USING (
    public.is_mentor() AND EXISTS (
      SELECT 1 FROM public.mentor_batches mb WHERE mb.mentor_id = auth.uid() AND mb.batch_id = id
    )
  );

-- Policies: batch_videos (owner & mentor manage; students see ready & published in their batch)
DROP POLICY IF EXISTS batch_videos_owner_all ON public.batch_videos;
CREATE POLICY batch_videos_owner_all ON public.batch_videos
  FOR ALL USING (public.is_owner()) WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS batch_videos_mentor_select ON public.batch_videos;
CREATE POLICY batch_videos_mentor_select ON public.batch_videos
  FOR SELECT USING (
    public.is_mentor() AND EXISTS (
      SELECT 1 FROM public.mentor_batches mb WHERE mb.mentor_id = auth.uid() AND mb.batch_id = batch_videos.batch_id
    )
  );

DROP POLICY IF EXISTS batch_videos_student_select ON public.batch_videos;
CREATE POLICY batch_videos_student_select ON public.batch_videos
  FOR SELECT USING (
    public.student_has_batch(batch_id)
    AND is_published = true
    AND upload_status = 'ready'
    AND (publish_at IS NULL OR publish_at <= now())
  );

-- Policies: materials (batch-aware + publish scheduling)
DROP POLICY IF EXISTS materials_student_select ON public.materials;
CREATE POLICY materials_student_select ON public.materials
  FOR SELECT USING (
    public.is_active_student()
    AND is_published = true
    AND (publish_at IS NULL OR publish_at <= now())
    AND (batch_id IS NULL OR public.student_has_batch(batch_id))
  );

-- Policies: practice_tests (batch-aware)
DROP POLICY IF EXISTS practice_tests_student_select ON public.practice_tests;
CREATE POLICY practice_tests_student_select ON public.practice_tests
  FOR SELECT USING (
    public.is_active_student()
    AND is_published = true
    AND (batch_id IS NULL OR public.student_has_batch(batch_id))
  );

-- Policies: announcements & assignments (multi-batch aware)
DROP POLICY IF EXISTS announcements_student_select ON public.announcements;
CREATE POLICY announcements_student_select ON public.announcements
  FOR SELECT USING (
    public.is_active_student()
    AND (batch_id IS NULL OR public.student_has_batch(batch_id))
  );

DROP POLICY IF EXISTS schedule_student_select ON public.schedule;
CREATE POLICY schedule_student_select ON public.schedule
  FOR SELECT USING (public.student_has_batch(batch_id));

DROP POLICY IF EXISTS assignments_student_select ON public.assignments;
CREATE POLICY assignments_student_select ON public.assignments
  FOR SELECT USING (
    public.is_active_student()
    AND (batch_id IS NULL OR public.student_has_batch(batch_id))
  );

-- Policies: video_progress
DROP POLICY IF EXISTS video_progress_owner_all ON public.video_progress;
CREATE POLICY video_progress_owner_all ON public.video_progress
  FOR ALL USING (public.is_owner()) WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS video_progress_student_own ON public.video_progress;
CREATE POLICY video_progress_student_own ON public.video_progress
  FOR ALL USING (public.is_active_student() AND student_id = auth.uid())
  WITH CHECK (public.is_active_student() AND student_id = auth.uid());

-- Policies: user_devices
DROP POLICY IF EXISTS user_devices_owner_all ON public.user_devices;
CREATE POLICY user_devices_owner_all ON public.user_devices
  FOR ALL USING (public.is_owner()) WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS user_devices_self_select ON public.user_devices;
CREATE POLICY user_devices_self_select ON public.user_devices
  FOR SELECT USING (user_id = auth.uid());

-- Policies: current_affairs
DROP POLICY IF EXISTS current_affairs_staff_all ON public.current_affairs;
CREATE POLICY current_affairs_staff_all ON public.current_affairs
  FOR ALL USING (public.is_staff()) WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS current_affairs_student_select ON public.current_affairs;
CREATE POLICY current_affairs_student_select ON public.current_affairs
  FOR SELECT USING (
    public.is_active_student()
    AND is_published = true
    AND (batch_id IS NULL OR public.student_has_batch(batch_id))
  );

-- Policies: notifications & notification_reads
DROP POLICY IF EXISTS notifications_staff_all ON public.notifications;
CREATE POLICY notifications_staff_all ON public.notifications
  FOR ALL USING (public.is_staff()) WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS notifications_student_select ON public.notifications;
CREATE POLICY notifications_student_select ON public.notifications
  FOR SELECT USING (
    public.is_active_student()
    AND (
      target_user_id = auth.uid()
      OR (target_user_id IS NULL AND (batch_id IS NULL OR public.student_has_batch(batch_id)))
    )
  );

DROP POLICY IF EXISTS notification_reads_self_all ON public.notification_reads;
CREATE POLICY notification_reads_self_all ON public.notification_reads
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Storage policies: question-images
DROP POLICY IF EXISTS storage_question_images_staff_all ON storage.objects;
CREATE POLICY storage_question_images_staff_all ON storage.objects
  FOR ALL USING (bucket_id = 'question-images' AND public.is_staff())
  WITH CHECK (bucket_id = 'question-images' AND public.is_staff());

DROP POLICY IF EXISTS storage_question_images_student_read ON storage.objects;
CREATE POLICY storage_question_images_student_read ON storage.objects
  FOR SELECT USING (bucket_id = 'question-images' AND public.is_active_student());

-- Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.student_batches,
  public.mentor_batches,
  public.video_progress,
  public.user_devices,
  public.current_affairs,
  public.notifications,
  public.notification_reads
TO authenticated;

GRANT ALL PRIVILEGES ON
  public.student_batches,
  public.mentor_batches,
  public.video_progress,
  public.user_devices,
  public.current_affairs,
  public.notifications,
  public.notification_reads
TO service_role;

GRANT SELECT ON public.student_practice_questions TO authenticated, service_role;
GRANT USAGE, SELECT ON SEQUENCE public.student_code_seq TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_mentor(), public.student_has_batch(uuid) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
