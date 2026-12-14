-- Trisha Victory Academy — Normal / Direct Video URLs per Batch

CREATE TABLE IF NOT EXISTS public.batch_videos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  title text NOT NULL,
  topic text,
  date_label text,
  video_url text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_batch_videos_batch
  ON public.batch_videos (batch_id, sort_order, created_at);

ALTER TABLE public.batch_videos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS batch_videos_owner_all ON public.batch_videos;
CREATE POLICY batch_videos_owner_all ON public.batch_videos
  FOR ALL USING (public.is_owner()) WITH CHECK (public.is_owner());

DROP POLICY IF EXISTS batch_videos_student_select ON public.batch_videos;
CREATE POLICY batch_videos_student_select ON public.batch_videos
  FOR SELECT USING (
    public.is_active_student() AND batch_id = public.current_student_batch_id()
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.batch_videos TO authenticated;
GRANT ALL PRIVILEGES ON public.batch_videos TO service_role;

NOTIFY pgrst, 'reload schema';
