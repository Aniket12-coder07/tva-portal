-- Trisha Victory Academy — Phase 2 Scheduled Submission File Cleanup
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
