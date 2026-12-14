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

