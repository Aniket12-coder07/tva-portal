-- Trisha Victory Academy — Phase 4 Owner Controls, Assignments & Safe Public Views

-- 1. Assignments: support all-batch (batch_id NULL), topic, close/reopen, allow_late
ALTER TABLE public.assignments
  ALTER COLUMN batch_id DROP NOT NULL;

ALTER TABLE public.assignments
  ADD COLUMN IF NOT EXISTS topic text,
  ADD COLUMN IF NOT EXISTS is_closed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS allow_late boolean NOT NULL DEFAULT true;

DROP POLICY IF EXISTS assignments_student_select ON public.assignments;
CREATE POLICY assignments_student_select ON public.assignments
  FOR SELECT USING (
    public.is_active_student()
    AND (batch_id IS NULL OR batch_id = public.current_student_batch_id())
  );

DROP POLICY IF EXISTS submissions_student_insert_own ON public.submissions;
CREATE POLICY submissions_student_insert_own ON public.submissions
  FOR INSERT WITH CHECK (
    public.is_active_student()
    AND student_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.assignments a
      WHERE a.id = assignment_id
        AND a.is_closed = false
        AND (a.batch_id IS NULL OR a.batch_id = public.current_student_batch_id())
        AND (a.allow_late = true OR a.due_at IS NULL OR a.due_at >= now())
    )
  );

-- 2. Enforce consent_confirmed = true before publishing results_wall
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_results_wall_consent_before_publish'
  ) THEN
    ALTER TABLE public.results_wall
      ADD CONSTRAINT chk_results_wall_consent_before_publish
      CHECK (NOT is_published OR consent_confirmed = true);
  END IF;
END $$;

-- 3. Reverse-geocoding cache (respects OpenStreetMap Nominatim free limits)
CREATE TABLE IF NOT EXISTS public.geocode_cache (
  lat_rounded numeric(6, 2) NOT NULL,
  lng_rounded numeric(6, 2) NOT NULL,
  city text,
  state text,
  cached_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (lat_rounded, lng_rounded)
);

ALTER TABLE public.geocode_cache ENABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON public.geocode_cache TO service_role;

-- 4. Safe Public Views for Start Screen (only published, consented entries)
CREATE OR REPLACE VIEW public.public_results_wall AS
SELECT id, name, entry, board, photo_path, sort_order
FROM public.results_wall
WHERE is_published = true AND consent_confirmed = true
ORDER BY sort_order ASC, created_at DESC;

CREATE OR REPLACE VIEW public.public_feedback_cards AS
SELECT id, name, batch_label, quote, rating, sort_order
FROM public.feedback_cards
WHERE is_published = true
ORDER BY sort_order ASC, created_at DESC;

GRANT SELECT ON public.public_results_wall TO anon, authenticated, service_role;
GRANT SELECT ON public.public_feedback_cards TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
