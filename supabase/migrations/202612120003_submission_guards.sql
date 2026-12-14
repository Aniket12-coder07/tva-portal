-- Trisha Victory Academy — Phase 2 Server-Side Submission Guards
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
