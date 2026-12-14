-- Trisha Victory Academy — Phase 3 Candidate Support Migration
-- Adds:
--   - worksheet_storage_path on assignments
--   - feedback_file_path on submissions
--   - deletion_requests table + RLS
--   - youtube_playlist_cache table
--   - 30-day student_locations purge function + pg_cron schedule

ALTER TABLE public.assignments
  ADD COLUMN IF NOT EXISTS worksheet_storage_path text;

ALTER TABLE public.submissions
  ADD COLUMN IF NOT EXISTS feedback_file_path text;

-- Student Data Deletion Requests
CREATE TABLE IF NOT EXISTS public.deletion_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(user_id) ON DELETE CASCADE,
  email text NOT NULL,
  name text NOT NULL,
  reason text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.deletion_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS deletion_requests_owner_all ON public.deletion_requests;
CREATE POLICY deletion_requests_owner_all ON public.deletion_requests
  FOR ALL USING (public.is_owner()) WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS deletion_requests_student_own ON public.deletion_requests;
CREATE POLICY deletion_requests_student_own ON public.deletion_requests
  FOR SELECT USING (student_id = auth.uid());

DROP POLICY IF EXISTS deletion_requests_student_insert ON public.deletion_requests;
CREATE POLICY deletion_requests_student_insert ON public.deletion_requests
  FOR INSERT WITH CHECK (student_id = auth.uid());

-- Server-side YouTube playlist cache
CREATE TABLE IF NOT EXISTS public.youtube_playlist_cache (
  playlist_id text PRIMARY KEY,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  cached_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.youtube_playlist_cache ENABLE ROW LEVEL SECURITY;

-- Grants for new tables
GRANT SELECT, INSERT, UPDATE, DELETE ON public.deletion_requests TO authenticated;
GRANT ALL PRIVILEGES ON public.deletion_requests TO service_role;
GRANT ALL PRIVILEGES ON public.youtube_playlist_cache TO service_role;

-- 30-day student location cleanup
CREATE OR REPLACE FUNCTION public.purge_expired_student_locations()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted integer := 0;
BEGIN
  WITH deleted AS (
    DELETE FROM public.student_locations
    WHERE recorded_at < now() - interval '30 days'
    RETURNING id
  )
  SELECT COUNT(*) INTO v_deleted FROM deleted;

  RETURN v_deleted;
END;
$$;

GRANT EXECUTE ON FUNCTION public.purge_expired_student_locations() TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('tva-purge-student-locations')
    WHERE EXISTS (
      SELECT 1 FROM cron.job WHERE jobname = 'tva-purge-student-locations'
    );
    PERFORM cron.schedule(
      'tva-purge-student-locations',
      '15 2 * * *',
      'SELECT public.purge_expired_student_locations();'
    );
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'pg_cron not available; use purge-student-locations Edge Function schedule instead.';
END;
$$;
