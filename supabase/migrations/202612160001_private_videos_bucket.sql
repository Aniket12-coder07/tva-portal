-- Trisha Victory Academy — Private Video Storage Bucket & Direct Video Uploads

ALTER TABLE public.batch_videos
  ALTER COLUMN video_url DROP NOT NULL;

ALTER TABLE public.batch_videos
  ADD COLUMN IF NOT EXISTS storage_path text;

-- Private bucket for uploaded class recordings (50 MB per-file free-tier limit)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'videos',
  'videos',
  false,
  52428800,
  ARRAY['video/mp4', 'video/webm', 'video/quicktime']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS storage_videos_owner_all ON storage.objects;
CREATE POLICY storage_videos_owner_all ON storage.objects
  FOR ALL USING (bucket_id = 'videos' AND public.is_owner())
  WITH CHECK (bucket_id = 'videos' AND public.is_owner());

NOTIFY pgrst, 'reload schema';
