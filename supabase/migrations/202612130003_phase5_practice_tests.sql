-- Trisha Victory Academy — Phase 5 Practice Tests Migration

CREATE TABLE IF NOT EXISTS public.practice_tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  topic text NOT NULL CHECK (topic IN ('OIR', 'PPDT', 'TAT/WAT/SRT/SDT', 'GTO', 'Interview', 'Current Affairs')),
  duration_minutes integer NOT NULL DEFAULT 15 CHECK (duration_minutes > 0 AND duration_minutes <= 180),
  is_published boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.practice_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id uuid NOT NULL REFERENCES public.practice_tests(id) ON DELETE CASCADE,
  question_text text NOT NULL,
  option_a text NOT NULL,
  option_b text NOT NULL,
  option_c text NOT NULL,
  option_d text NOT NULL,
  correct_option text NOT NULL CHECK (correct_option IN ('A', 'B', 'C', 'D')),
  explanation text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_practice_questions_test
  ON public.practice_questions (test_id, sort_order);

CREATE TABLE IF NOT EXISTS public.practice_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id uuid NOT NULL REFERENCES public.practice_tests(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(user_id) ON DELETE CASCADE,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  score integer NOT NULL DEFAULT 0,
  total_questions integer NOT NULL DEFAULT 0,
  started_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_practice_attempts_student
  ON public.practice_attempts (student_id, submitted_at DESC);

-- Safe view for students during an active attempt (excludes correct_option & explanation)
CREATE OR REPLACE VIEW public.student_practice_questions AS
SELECT id, test_id, question_text, option_a, option_b, option_c, option_d, sort_order
FROM public.practice_questions
ORDER BY sort_order ASC;

ALTER TABLE public.practice_tests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.practice_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.practice_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS practice_tests_staff_all ON public.practice_tests;
CREATE POLICY practice_tests_staff_all ON public.practice_tests
  FOR ALL USING (public.is_staff()) WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS practice_tests_student_select ON public.practice_tests;
CREATE POLICY practice_tests_student_select ON public.practice_tests
  FOR SELECT USING (public.is_active_student() AND is_published = true);

DROP POLICY IF EXISTS practice_questions_staff_all ON public.practice_questions;
CREATE POLICY practice_questions_staff_all ON public.practice_questions
  FOR ALL USING (public.is_staff()) WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS practice_attempts_owner_all ON public.practice_attempts;
CREATE POLICY practice_attempts_owner_all ON public.practice_attempts
  FOR ALL USING (public.is_owner()) WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS practice_attempts_student_select ON public.practice_attempts;
CREATE POLICY practice_attempts_student_select ON public.practice_attempts
  FOR SELECT USING (public.is_active_student() AND student_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.practice_tests TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.practice_questions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.practice_attempts TO authenticated;
GRANT SELECT ON public.student_practice_questions TO authenticated, service_role;
GRANT ALL PRIVILEGES ON public.practice_tests, public.practice_questions, public.practice_attempts TO service_role;

NOTIFY pgrst, 'reload schema';
