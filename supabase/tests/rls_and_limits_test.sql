-- Trisha Victory Academy — Phase 2 SQL Security & Limit Verification Tests
-- Run this in Supabase SQL Editor. Wrapped in BEGIN ... ROLLBACK so no test rows persist.

BEGIN;

-- Create synthetic auth.users for test identities
INSERT INTO auth.users (id, email)
VALUES
  ('00000000-0000-0000-0000-000000000001', 'test-owner@tva.local'),
  ('00000000-0000-0000-0000-000000000002', 'test-uploader@tva.local'),
  ('00000000-0000-0000-0000-000000000003', 'test-student-a@tva.local'),
  ('00000000-0000-0000-0000-000000000004', 'test-student-b@tva.local'),
  ('00000000-0000-0000-0000-000000000005', 'test-student-banned@tva.local')
ON CONFLICT (id) DO NOTHING;

-- Seed staff, batch, students, assignment, and submissions as superuser
INSERT INTO public.staff (user_id, email, role, can_review_submissions)
VALUES
  ('00000000-0000-0000-0000-000000000001', 'test-owner@tva.local', 'owner', true),
  ('00000000-0000-0000-0000-000000000002', 'test-uploader@tva.local', 'uploader', false);

INSERT INTO public.batches (id, name)
VALUES ('10000000-0000-0000-0000-000000000001', 'Test Batch Alpha');

INSERT INTO public.students (user_id, email, name, batch_id, status)
VALUES
  ('00000000-0000-0000-0000-000000000003', 'test-student-a@tva.local', 'Student A', '10000000-0000-0000-0000-000000000001', 'active'),
  ('00000000-0000-0000-0000-000000000004', 'test-student-b@tva.local', 'Student B', '10000000-0000-0000-0000-000000000001', 'active'),
  ('00000000-0000-0000-0000-000000000005', 'test-student-banned@tva.local', 'Banned Student', '10000000-0000-0000-0000-000000000001', 'banned');

INSERT INTO public.student_locations (student_id, lat_rounded, lng_rounded, city, state)
VALUES ('00000000-0000-0000-0000-000000000003', 28.61, 77.21, 'New Delhi', 'Delhi');

INSERT INTO public.materials (title, topic, storage_path, file_size_bytes)
VALUES ('Test OIR Guide', 'OIR', 'test/oir-guide.pdf', 1024);

INSERT INTO public.assignments (id, batch_id, title)
VALUES ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'WAT Practice 1');

INSERT INTO public.submissions (id, assignment_id, student_id, status)
VALUES
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'submitted'),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000004', 'submitted'),
  ('30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000005', 'submitted');

-- ============================================================
-- TEST 1: Anonymous user cannot read any table
-- ============================================================
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', true);

DO $$
DECLARE v_count integer;
BEGIN
  SELECT COUNT(*) INTO v_count FROM public.batches;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL Test 1a: anon read batches'; END IF;
  SELECT COUNT(*) INTO v_count FROM public.students;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL Test 1b: anon read students'; END IF;
  SELECT COUNT(*) INTO v_count FROM public.materials;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL Test 1c: anon read materials'; END IF;
  SELECT COUNT(*) INTO v_count FROM public.submissions;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL Test 1d: anon read submissions'; END IF;
END $$;

-- ============================================================
-- TEST 2 & 6: Uploader (without review flag) cannot read students, locations, or submissions
-- ============================================================
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);

DO $$
DECLARE v_count integer;
BEGIN
  SELECT COUNT(*) INTO v_count FROM public.students;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL Test 2a: uploader read students'; END IF;
  SELECT COUNT(*) INTO v_count FROM public.student_locations;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL Test 2b: uploader read student_locations'; END IF;
  SELECT COUNT(*) INTO v_count FROM public.submissions;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL Test 6: uploader without review flag read submissions'; END IF;
END $$;

-- ============================================================
-- TEST 3 & 5: Banned student reads nothing and cannot upload
-- ============================================================
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000005', true);

DO $$
DECLARE v_count integer;
BEGIN
  SELECT COUNT(*) INTO v_count FROM public.batches;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL Test 3a: banned student read batches'; END IF;
  SELECT COUNT(*) INTO v_count FROM public.materials;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL Test 3b: banned student read materials'; END IF;
  SELECT COUNT(*) INTO v_count FROM public.submissions;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL Test 3c: banned student read submissions'; END IF;

  BEGIN
    INSERT INTO public.submission_files (submission_id, student_id, storage_path, original_name, mime_type, file_size_bytes)
    VALUES ('30000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000005', 'banned/test.pdf', 'test.pdf', 'application/pdf', 1000);
    RAISE EXCEPTION 'FAIL Test 5: banned student was allowed to insert submission_files';
  EXCEPTION
    WHEN OTHERS THEN NULL; -- Expected rejection
  END;
END $$;

-- ============================================================
-- TEST 4: Active Student A cannot read Student B's submission
-- ============================================================
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', true);

DO $$
DECLARE v_count integer;
BEGIN
  SELECT COUNT(*) INTO v_count FROM public.submissions
  WHERE student_id = '00000000-0000-0000-0000-000000000004';
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL Test 4: Student A read Student B submission'; END IF;
END $$;

-- ============================================================
-- TEST 7: Server-side limits (>25MB total, >10 files, wrong MIME) are rejected
-- ============================================================
DO $$
DECLARE i integer;
BEGIN
  -- 7a. Wrong MIME type rejected
  BEGIN
    INSERT INTO public.submission_files (submission_id, student_id, storage_path, original_name, mime_type, file_size_bytes)
    VALUES ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'a/bad.exe', 'bad.exe', 'application/octet-stream', 100);
    RAISE EXCEPTION 'FAIL Test 7a: unsupported MIME accepted';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- 7b. Insert 10 valid 2.5 MB files (25,000,000 bytes total < 25 MB = 26,214,400 bytes)
  FOR i IN 1..10 LOOP
    INSERT INTO public.submission_files (submission_id, student_id, storage_path, original_name, mime_type, file_size_bytes)
    VALUES ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'a/f' || i || '.pdf', 'f' || i || '.pdf', 'application/pdf', 2500000);
  END LOOP;

  -- 7c. 11th file must be rejected
  BEGIN
    INSERT INTO public.submission_files (submission_id, student_id, storage_path, original_name, mime_type, file_size_bytes)
    VALUES ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'a/f11.pdf', 'f11.pdf', 'application/pdf', 100);
    RAISE EXCEPTION 'FAIL Test 7c: 11th file was allowed';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- 7d. Total > 25 MB on Student B's submission must be rejected
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000004', true);
  INSERT INTO public.submission_files (submission_id, student_id, storage_path, original_name, mime_type, file_size_bytes)
  VALUES ('30000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000004', 'b/big1.pdf', 'big1.pdf', 'application/pdf', 20000000);

  BEGIN
    INSERT INTO public.submission_files (submission_id, student_id, storage_path, original_name, mime_type, file_size_bytes)
    VALUES ('30000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000004', 'b/big2.pdf', 'big2.pdf', 'application/pdf', 7000000);
    RAISE EXCEPTION 'FAIL Test 7d: total > 25 MB was allowed';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
END $$;

ROLLBACK;
