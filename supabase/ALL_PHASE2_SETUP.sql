-- Trisha Victory Academy â€” Phase 2 Initial Schema & Storage Buckets
-- Run via Supabase SQL Editor or `supabase db push`

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Batches
CREATE TABLE IF NOT EXISTS public.batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  youtube_playlist_url text,
  require_approval boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Hashed Access Codes (one active code per batch at a time; never exposed to client)
CREATE TABLE IF NOT EXISTS public.access_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  code_hash text NOT NULL UNIQUE,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_access_codes_batch_active
  ON public.access_codes (batch_id, is_active);

-- Rate-limiting & lockout tracking for verify-access-code Edge Function
CREATE TABLE IF NOT EXISTS public.access_code_attempts (
  attempt_key text PRIMARY KEY,
  failed_count integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  last_attempt_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Staff (Owner & Uploader roles)
CREATE TABLE IF NOT EXISTS public.staff (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  role text NOT NULL CHECK (role IN ('owner', 'uploader')),
  can_review_submissions boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Students
CREATE TABLE IF NOT EXISTS public.students (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  name text NOT NULL,
  batch_id uuid NOT NULL REFERENCES public.batches(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'banned', 'suspended')),
  ban_reason text,
  suspended_until timestamptz,
  consent_at timestamptz,
  theme text NOT NULL DEFAULT 'mix' CHECK (theme IN ('mix', 'army', 'navy', 'airforce')),
  mode text NOT NULL DEFAULT 'dark' CHECK (mode IN ('dark', 'light')),
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_students_batch_status
  ON public.students (batch_id, status);

-- 5. Student Locations (rounded coordinates, 30-day retention, Owner-only read)
CREATE TABLE IF NOT EXISTS public.student_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(user_id) ON DELETE CASCADE,
  lat_rounded numeric(6, 2) NOT NULL,
  lng_rounded numeric(6, 2) NOT NULL,
  city text,
  state text,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_student_locations_student_time
  ON public.student_locations (student_id, recorded_at DESC);

-- 6. Study Materials (shared across active batches, stored in private bucket)
CREATE TABLE IF NOT EXISTS public.materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  topic text NOT NULL CHECK (topic IN ('OIR', 'PPDT', 'TAT/WAT/SRT/SDT', 'GTO', 'Interview', 'Current Affairs')),
  description text,
  storage_path text NOT NULL UNIQUE,
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes > 0),
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 7. Announcements (batch_id NULL = all batches)
CREATE TABLE IF NOT EXISTS public.announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid REFERENCES public.batches(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 8. Class Schedule
CREATE TABLE IF NOT EXISTS public.schedule (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  title text NOT NULL,
  starts_at timestamptz NOT NULL,
  meet_url text NOT NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 9. Results Wall
CREATE TABLE IF NOT EXISTS public.results_wall (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  entry text,
  board text,
  photo_path text,
  consent_confirmed boolean NOT NULL DEFAULT false,
  is_published boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 10. Feedback Cards
CREATE TABLE IF NOT EXISTS public.feedback_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  batch_label text,
  quote text NOT NULL,
  rating integer NOT NULL DEFAULT 5 CHECK (rating BETWEEN 1 AND 5),
  photo_path text,
  is_published boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 11. Assignments
CREATE TABLE IF NOT EXISTS public.assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  due_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 12. Submissions
CREATE TABLE IF NOT EXISTS public.submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(user_id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'reviewed')),
  score text,
  feedback text,
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  files_purged_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (assignment_id, student_id)
);

-- 13. Submission Files (max 10 files, max 25 MB total per submission enforced by trigger + Edge Function)
CREATE TABLE IF NOT EXISTS public.submission_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL REFERENCES public.submissions(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(user_id) ON DELETE CASCADE,
  storage_path text NOT NULL UNIQUE,
  original_name text NOT NULL,
  mime_type text NOT NULL CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png')),
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 26214400),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_submission_files_submission
  ON public.submission_files (submission_id);

-- Upload rate-limiting log
CREATE TABLE IF NOT EXISTS public.submission_upload_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(user_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_submission_upload_events_student_time
  ON public.submission_upload_events (student_id, created_at DESC);

-- 14. Academy Settings (e.g. submission_retention_days = 90)
CREATE TABLE IF NOT EXISTS public.academy_settings (
  key text PRIMARY KEY,
  value_json jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.academy_settings (key, value_json)
VALUES ('submission_retention_days', '90'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- 15. Audit Log
CREATE TABLE IF NOT EXISTS public.audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_role text NOT NULL,
  action text NOT NULL,
  target_type text,
  target_id text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_log_created_at
  ON public.audit_log (created_at DESC);

-- Updated_at helper trigger
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_batches_updated_at ON public.batches;
CREATE TRIGGER trg_batches_updated_at
  BEFORE UPDATE ON public.batches
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_access_codes_updated_at ON public.access_codes;
CREATE TRIGGER trg_access_codes_updated_at
  BEFORE UPDATE ON public.access_codes
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_students_updated_at ON public.students;
CREATE TRIGGER trg_students_updated_at
  BEFORE UPDATE ON public.students
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_submissions_updated_at ON public.submissions;
CREATE TRIGGER trg_submissions_updated_at
  BEFORE UPDATE ON public.submissions
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- 16. Private Storage Buckets
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('materials', 'materials', false, 52428800, ARRAY['application/pdf']),
  ('result-photos', 'result-photos', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('submissions', 'submissions', false, 26214400, ARRAY['application/pdf', 'image/jpeg', 'image/png'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Trisha Victory Academy â€” Phase 2 Row Level Security (RLS) Policies
-- Roles:
--   1. Anonymous: nothing private
--   2. Active Student: only their own batch's data (and shared materials), only their own submissions
--   3. Uploader: materials and announcements only (submissions only if can_review_submissions = true)
--   4. Owner: everything

-- Helper functions (SECURITY DEFINER to avoid recursive RLS lookups)
CREATE OR REPLACE FUNCTION public.is_owner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.staff
    WHERE user_id = auth.uid() AND role = 'owner'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_uploader()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.staff
    WHERE user_id = auth.uid() AND role = 'uploader'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.staff
    WHERE user_id = auth.uid() AND role IN ('owner', 'uploader')
  );
$$;

CREATE OR REPLACE FUNCTION public.can_review_submissions()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.staff
    WHERE user_id = auth.uid()
      AND (role = 'owner' OR (role = 'uploader' AND can_review_submissions = true))
  );
$$;

CREATE OR REPLACE FUNCTION public.is_active_student()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.students
    WHERE user_id = auth.uid()
      AND status = 'active'
      AND (suspended_until IS NULL OR suspended_until <= now())
  );
$$;

CREATE OR REPLACE FUNCTION public.current_student_batch_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT batch_id FROM public.students
  WHERE user_id = auth.uid()
    AND status = 'active'
    AND (suspended_until IS NULL OR suspended_until <= now())
  LIMIT 1;
$$;

-- Enable RLS on every table
ALTER TABLE public.batches ENABLE ROW LEVEL SECURITY;

-- Ensure PostgREST roles have schema/table grants (RLS enforces row-level access)
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated, service_role;
ALTER TABLE public.access_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.access_code_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schedule ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.results_wall ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedback_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submission_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submission_upload_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academy_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 1. batches
-- ============================================================
DROP POLICY IF EXISTS batches_owner_all ON public.batches;
CREATE POLICY batches_owner_all ON public.batches
  FOR ALL USING (public.is_owner()) WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS batches_student_select_own ON public.batches;
CREATE POLICY batches_student_select_own ON public.batches
  FOR SELECT USING (
    public.is_active_student() AND id = public.current_student_batch_id()
  );

-- ============================================================
-- 2. access_codes & access_code_attempts (Owner/Edge service role only)
-- ============================================================
DROP POLICY IF EXISTS access_codes_owner_all ON public.access_codes;
CREATE POLICY access_codes_owner_all ON public.access_codes
  FOR ALL USING (public.is_owner()) WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS access_code_attempts_owner_select ON public.access_code_attempts;
CREATE POLICY access_code_attempts_owner_select ON public.access_code_attempts
  FOR SELECT USING (public.is_owner());

-- ============================================================
-- 3. staff (Owner manages; Staff can read their own row)
-- ============================================================
DROP POLICY IF EXISTS staff_owner_all ON public.staff;
CREATE POLICY staff_owner_all ON public.staff
  FOR ALL USING (public.is_owner()) WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS staff_read_own ON public.staff;
CREATE POLICY staff_read_own ON public.staff
  FOR SELECT USING (user_id = auth.uid());

-- ============================================================
-- 4. students (Owner full access; Active student can read/update own theme/mode/consent)
--    Uploaders have NO access. Banned/suspended/pending students have NO access.
-- ============================================================
DROP POLICY IF EXISTS students_owner_all ON public.students;
CREATE POLICY students_owner_all ON public.students
  FOR ALL USING (public.is_owner()) WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS students_active_select_own ON public.students;
CREATE POLICY students_active_select_own ON public.students
  FOR SELECT USING (
    public.is_active_student() AND user_id = auth.uid()
  );

DROP POLICY IF EXISTS students_active_update_own ON public.students;
CREATE POLICY students_active_update_own ON public.students
  FOR UPDATE USING (
    public.is_active_student() AND user_id = auth.uid()
  )
  WITH CHECK (
    public.is_active_student() AND user_id = auth.uid()
  );

-- ============================================================
-- 5. student_locations (Owner read/delete; Active student can insert own after consent)
--    Uploaders have NO access.
-- ============================================================
DROP POLICY IF EXISTS student_locations_owner_all ON public.student_locations;
CREATE POLICY student_locations_owner_all ON public.student_locations
  FOR ALL USING (public.is_owner()) WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS student_locations_student_insert_own ON public.student_locations;
CREATE POLICY student_locations_student_insert_own ON public.student_locations
  FOR INSERT WITH CHECK (
    public.is_active_student() AND student_id = auth.uid()
  );

-- ============================================================
-- 6. materials (Owner & Uploader manage; Active student reads)
-- ============================================================
DROP POLICY IF EXISTS materials_staff_all ON public.materials;
CREATE POLICY materials_staff_all ON public.materials
  FOR ALL USING (public.is_staff()) WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS materials_student_select ON public.materials;
CREATE POLICY materials_student_select ON public.materials
  FOR SELECT USING (public.is_active_student());

-- ============================================================
-- 7. announcements (Owner & Uploader manage; Active student reads own batch or all-batch)
-- ============================================================
DROP POLICY IF EXISTS announcements_staff_all ON public.announcements;
CREATE POLICY announcements_staff_all ON public.announcements
  FOR ALL USING (public.is_staff()) WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS announcements_student_select ON public.announcements;
CREATE POLICY announcements_student_select ON public.announcements
  FOR SELECT USING (
    public.is_active_student()
    AND (batch_id IS NULL OR batch_id = public.current_student_batch_id())
  );

-- ============================================================
-- 8. schedule (Owner manages; Active student reads own batch)
-- ============================================================
DROP POLICY IF EXISTS schedule_owner_all ON public.schedule;
CREATE POLICY schedule_owner_all ON public.schedule
  FOR ALL USING (public.is_owner()) WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS schedule_student_select ON public.schedule;
CREATE POLICY schedule_student_select ON public.schedule
  FOR SELECT USING (
    public.is_active_student() AND batch_id = public.current_student_batch_id()
  );

-- ============================================================
-- 9. results_wall & feedback_cards (Owner manages; Active student reads published items)
-- ============================================================
DROP POLICY IF EXISTS results_wall_owner_all ON public.results_wall;
CREATE POLICY results_wall_owner_all ON public.results_wall
  FOR ALL USING (public.is_owner()) WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS results_wall_student_select ON public.results_wall;
CREATE POLICY results_wall_student_select ON public.results_wall
  FOR SELECT USING (public.is_active_student() AND is_published = true);

DROP POLICY IF EXISTS feedback_cards_owner_all ON public.feedback_cards;
CREATE POLICY feedback_cards_owner_all ON public.feedback_cards
  FOR ALL USING (public.is_owner()) WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS feedback_cards_student_select ON public.feedback_cards;
CREATE POLICY feedback_cards_student_select ON public.feedback_cards
  FOR SELECT USING (public.is_active_student() AND is_published = true);

-- ============================================================
-- 10. assignments (Owner manages; Uploader w/ review flag reads; Active student reads own batch)
-- ============================================================
DROP POLICY IF EXISTS assignments_owner_all ON public.assignments;
CREATE POLICY assignments_owner_all ON public.assignments
  FOR ALL USING (public.is_owner()) WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS assignments_reviewer_select ON public.assignments;
CREATE POLICY assignments_reviewer_select ON public.assignments
  FOR SELECT USING (public.can_review_submissions());

DROP POLICY IF EXISTS assignments_student_select ON public.assignments;
CREATE POLICY assignments_student_select ON public.assignments
  FOR SELECT USING (
    public.is_active_student() AND batch_id = public.current_student_batch_id()
  );

-- ============================================================
-- 11. submissions (Owner & flagged Uploader review; Active student reads/creates own)
-- ============================================================
DROP POLICY IF EXISTS submissions_owner_all ON public.submissions;
CREATE POLICY submissions_owner_all ON public.submissions
  FOR ALL USING (public.is_owner()) WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS submissions_reviewer_select_update ON public.submissions;
CREATE POLICY submissions_reviewer_select_update ON public.submissions
  FOR SELECT USING (public.can_review_submissions());

DROP POLICY IF EXISTS submissions_reviewer_update ON public.submissions;
CREATE POLICY submissions_reviewer_update ON public.submissions
  FOR UPDATE USING (public.can_review_submissions())
  WITH CHECK (public.can_review_submissions());

DROP POLICY IF EXISTS submissions_student_select_own ON public.submissions;
CREATE POLICY submissions_student_select_own ON public.submissions
  FOR SELECT USING (
    public.is_active_student() AND student_id = auth.uid()
  );

DROP POLICY IF EXISTS submissions_student_insert_own ON public.submissions;
CREATE POLICY submissions_student_insert_own ON public.submissions
  FOR INSERT WITH CHECK (
    public.is_active_student()
    AND student_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.assignments a
      WHERE a.id = assignment_id AND a.batch_id = public.current_student_batch_id()
    )
  );

-- ============================================================
-- 12. submission_files (Owner & flagged Uploader read; Active student manages own while unreviewed)
-- ============================================================
DROP POLICY IF EXISTS submission_files_owner_all ON public.submission_files;
CREATE POLICY submission_files_owner_all ON public.submission_files
  FOR ALL USING (public.is_owner()) WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS submission_files_reviewer_select ON public.submission_files;
CREATE POLICY submission_files_reviewer_select ON public.submission_files
  FOR SELECT USING (public.can_review_submissions());

DROP POLICY IF EXISTS submission_files_student_select_own ON public.submission_files;
CREATE POLICY submission_files_student_select_own ON public.submission_files
  FOR SELECT USING (
    public.is_active_student() AND student_id = auth.uid()
  );

DROP POLICY IF EXISTS submission_files_student_insert_own ON public.submission_files;
CREATE POLICY submission_files_student_insert_own ON public.submission_files
  FOR INSERT WITH CHECK (
    public.is_active_student()
    AND student_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.submissions s
      WHERE s.id = submission_id
        AND s.student_id = auth.uid()
        AND s.status <> 'reviewed'
    )
  );

DROP POLICY IF EXISTS submission_files_student_delete_own ON public.submission_files;
CREATE POLICY submission_files_student_delete_own ON public.submission_files
  FOR DELETE USING (
    public.is_active_student()
    AND student_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.submissions s
      WHERE s.id = submission_id
        AND s.student_id = auth.uid()
        AND s.status <> 'reviewed'
    )
  );

-- ============================================================
-- 13. submission_upload_events, academy_settings, audit_log
-- ============================================================
DROP POLICY IF EXISTS upload_events_owner_select ON public.submission_upload_events;
CREATE POLICY upload_events_owner_select ON public.submission_upload_events
  FOR SELECT USING (public.is_owner());

DROP POLICY IF EXISTS academy_settings_owner_all ON public.academy_settings;
CREATE POLICY academy_settings_owner_all ON public.academy_settings
  FOR ALL USING (public.is_owner()) WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS audit_log_owner_all ON public.audit_log;
CREATE POLICY audit_log_owner_all ON public.audit_log
  FOR ALL USING (public.is_owner()) WITH CHECK (public.is_owner());

-- ============================================================
-- 14. Storage bucket RLS policies (storage.objects)
-- ============================================================
DROP POLICY IF EXISTS storage_materials_staff_all ON storage.objects;
CREATE POLICY storage_materials_staff_all ON storage.objects
  FOR ALL USING (bucket_id = 'materials' AND public.is_staff())
  WITH CHECK (bucket_id = 'materials' AND public.is_staff());

DROP POLICY IF EXISTS storage_materials_student_read ON storage.objects;
CREATE POLICY storage_materials_student_read ON storage.objects
  FOR SELECT USING (bucket_id = 'materials' AND public.is_active_student());

DROP POLICY IF EXISTS storage_result_photos_owner_all ON storage.objects;
CREATE POLICY storage_result_photos_owner_all ON storage.objects
  FOR ALL USING (bucket_id = 'result-photos' AND public.is_owner())
  WITH CHECK (bucket_id = 'result-photos' AND public.is_owner());

DROP POLICY IF EXISTS storage_result_photos_student_read ON storage.objects;
CREATE POLICY storage_result_photos_student_read ON storage.objects
  FOR SELECT USING (bucket_id = 'result-photos' AND public.is_active_student());

DROP POLICY IF EXISTS storage_submissions_reviewer_read ON storage.objects;
CREATE POLICY storage_submissions_reviewer_read ON storage.objects
  FOR SELECT USING (bucket_id = 'submissions' AND public.can_review_submissions());

DROP POLICY IF EXISTS storage_submissions_owner_all ON storage.objects;
CREATE POLICY storage_submissions_owner_all ON storage.objects
  FOR ALL USING (bucket_id = 'submissions' AND public.is_owner())
  WITH CHECK (bucket_id = 'submissions' AND public.is_owner());

DROP POLICY IF EXISTS storage_submissions_student_own_read ON storage.objects;
CREATE POLICY storage_submissions_student_own_read ON storage.objects
  FOR SELECT USING (
    bucket_id = 'submissions'
    AND public.is_active_student()
    AND (storage.foldername(name))[1] = auth.uid()::text
  );


-- Trisha Victory Academy â€” Phase 2 Server-Side Submission Guards
-- Enforces:
--   - Max 10 files per submission
--   - Max 25 MB (26,214,400 bytes) total size per submission (race-safe via advisory lock)
--   - Allowed MIME types: application/pdf, image/jpeg, image/png
--   - Active student only (blocks banned, suspended, pending)
--   - Unreviewed submission only (cannot replace/add/delete files after review)

CREATE OR REPLACE FUNCTION public.enforce_submission_file_limits()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_submission_status text;
  v_student_status text;
  v_suspended_until timestamptz;
  v_existing_count integer;
  v_existing_bytes bigint;
  v_max_bytes CONSTANT bigint := 26214400; -- 25 MB
  v_max_files CONSTANT integer := 10;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT s.status INTO v_submission_status
    FROM public.submissions s
    WHERE s.id = OLD.submission_id;

    -- Allow owner or scheduled purge (when auth.uid() is NULL in service context) to delete
    IF auth.uid() IS NOT NULL AND NOT public.is_owner() THEN
      IF v_submission_status = 'reviewed' THEN
        RAISE EXCEPTION 'Cannot modify files after submission has been reviewed';
      END IF;
    END IF;
    RETURN OLD;
  END IF;

  -- Serialize concurrent writes for the same submission
  PERFORM pg_advisory_xact_lock(hashtext(NEW.submission_id::text));

  -- Validate MIME type
  IF NEW.mime_type NOT IN ('application/pdf', 'image/jpeg', 'image/png') THEN
    RAISE EXCEPTION 'Unsupported file type %. Allowed: PDF, JPG, PNG', NEW.mime_type;
  END IF;

  -- Validate student is active
  SELECT status, suspended_until
  INTO v_student_status, v_suspended_until
  FROM public.students
  WHERE user_id = NEW.student_id;

  IF v_student_status IS NULL OR v_student_status <> 'active'
     OR (v_suspended_until IS NOT NULL AND v_suspended_until > now()) THEN
    RAISE EXCEPTION 'Student is not active and cannot upload submission files';
  END IF;

  -- Validate submission exists, belongs to student, and is not reviewed
  SELECT status
  INTO v_submission_status
  FROM public.submissions
  WHERE id = NEW.submission_id AND student_id = NEW.student_id;

  IF v_submission_status IS NULL THEN
    RAISE EXCEPTION 'Submission not found for student';
  END IF;

  IF v_submission_status = 'reviewed' THEN
    RAISE EXCEPTION 'Cannot add or replace files after submission is reviewed';
  END IF;

  -- Count existing files and total bytes (excluding current row on UPDATE)
  SELECT COUNT(*), COALESCE(SUM(file_size_bytes), 0)
  INTO v_existing_count, v_existing_bytes
  FROM public.submission_files
  WHERE submission_id = NEW.submission_id
    AND (TG_OP <> 'UPDATE' OR id <> NEW.id);

  IF v_existing_count + 1 > v_max_files THEN
    RAISE EXCEPTION 'Submission exceeds maximum of % files', v_max_files;
  END IF;

  IF v_existing_bytes + NEW.file_size_bytes > v_max_bytes THEN
    RAISE EXCEPTION 'Submission exceeds maximum total size of 25 MB (% bytes)', v_max_bytes;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_submission_file_limits ON public.submission_files;
CREATE TRIGGER trg_enforce_submission_file_limits
  BEFORE INSERT OR UPDATE OR DELETE ON public.submission_files
  FOR EACH ROW EXECUTE FUNCTION public.enforce_submission_file_limits();

-- Trisha Victory Academy â€” Phase 2 Scheduled Submission File Cleanup
-- Deletes submission_files records after retention_days (default 90) post-review
-- while preserving score and feedback text on public.submissions.

CREATE OR REPLACE FUNCTION public.purge_expired_submission_files()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_retention_days integer := 90;
  v_deleted_count integer := 0;
BEGIN
  SELECT COALESCE((value_json)::integer, 90)
  INTO v_retention_days
  FROM public.academy_settings
  WHERE key = 'submission_retention_days';

  WITH expired AS (
    SELECT id
    FROM public.submissions
    WHERE status = 'reviewed'
      AND reviewed_at IS NOT NULL
      AND reviewed_at < now() - (v_retention_days || ' days')::interval
      AND files_purged_at IS NULL
  ),
  deleted_files AS (
    DELETE FROM public.submission_files sf
    USING expired e
    WHERE sf.submission_id = e.id
    RETURNING sf.id
  ),
  marked_submissions AS (
    UPDATE public.submissions s
    SET files_purged_at = now()
    FROM expired e
    WHERE s.id = e.id
    RETURNING s.id
  )
  SELECT COUNT(*) INTO v_deleted_count FROM deleted_files;

  RETURN v_deleted_count;
END;
$$;

-- Schedule daily at 02:30 UTC if pg_cron is installed (Supabase Pro/Free w/ pg_cron)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('tva-purge-submission-files')
    WHERE EXISTS (
      SELECT 1 FROM cron.job WHERE jobname = 'tva-purge-submission-files'
    );
    PERFORM cron.schedule(
      'tva-purge-submission-files',
      '30 2 * * *',
      'SELECT public.purge_expired_submission_files();'
    );
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'pg_cron not available; use the purge-submission-files Edge Function schedule instead.';
END;
$$;

-- Link Owner Account & Refresh Schema Cache
INSERT INTO public.staff (user_id, email, role, can_review_submissions)
SELECT id, email, 'owner', true
FROM auth.users
WHERE email = 'owner@academy.example'
ON CONFLICT (user_id) DO UPDATE SET role = 'owner', can_review_submissions = true;

NOTIFY pgrst, 'reload schema';

