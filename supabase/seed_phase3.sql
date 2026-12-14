-- Trisha Victory Academy — Phase 3 Sample Seed Data
-- Run in Supabase SQL Editor AFTER creating a batch (e.g. "Lakshya 15") and uploading sample PDFs
-- into the private `materials` bucket.

DO $$
DECLARE
  v_batch_id uuid;
BEGIN
  -- Pick the first active batch (or create one if none exists)
  SELECT id INTO v_batch_id FROM public.batches ORDER BY created_at DESC LIMIT 1;

  IF v_batch_id IS NULL THEN
    INSERT INTO public.batches (name, youtube_playlist_url, require_approval)
    VALUES (
      'Lakshya Sample Batch',
      'https://www.youtube.com/playlist?list=PLMC9KNkIncKtPzgY-5rmhvj7fax8fdxoj',
      false
    )
    RETURNING id INTO v_batch_id;
  ELSE
    -- Attach a sample YouTube playlist if none is set yet
    UPDATE public.batches
    SET youtube_playlist_url = COALESCE(
      NULLIF(youtube_playlist_url, ''),
      'https://www.youtube.com/playlist?list=PLMC9KNkIncKtPzgY-5rmhvj7fax8fdxoj'
    )
    WHERE id = v_batch_id;
  END IF;

  -- Sample Announcements
  INSERT INTO public.announcements (batch_id, title, body)
  VALUES
    (NULL, 'Welcome to Trisha Victory Academy', 'Stay consistent with daily WAT/SRT practice and review your class recordings before the next live session.'),
    (v_batch_id, 'PPDT & Narration Drill This Week', 'Please read the PPDT guide in Study Material and submit Assignment 1 before Sunday 8:00 PM IST.');

  -- Sample Upcoming Class Schedule
  INSERT INTO public.schedule (batch_id, title, starts_at, meet_url)
  VALUES
    (v_batch_id, 'GPE & Lecturette Live Practice', now() + interval '1 day', 'https://meet.google.com/new'),
    (v_batch_id, 'Psychological Tests — WAT & SRT Review', now() + interval '3 days', 'https://meet.google.com/new');

  -- Sample Study Materials (upload matching PDFs to private `materials` bucket, e.g. samples/oir-guide.pdf)
  INSERT INTO public.materials (title, topic, description, storage_path, file_size_bytes)
  VALUES
    ('OIR Verbal & Non-Verbal Reasoning Handbook', 'OIR', 'Core question patterns and timed practice sets for Stage 1 screening.', 'samples/oir-guide.pdf', 102400),
    ('PPDT Story Structure & Discussion Guide', 'PPDT', 'How to observe stimulus pictures, write crisp stories, and participate constructively.', 'samples/ppdt-guide.pdf', 102400),
    ('TAT, WAT, SRT & SDT Approach Notes', 'TAT/WAT/SRT/SDT', 'Natural response framing without memorised templates.', 'samples/psych-notes.pdf', 102400)
  ON CONFLICT (storage_path) DO NOTHING;

  -- Sample Assignment (upload worksheet PDF to `materials` bucket at samples/assignment-1.pdf if desired)
  INSERT INTO public.assignments (batch_id, title, description, due_at, worksheet_storage_path)
  VALUES (
    v_batch_id,
    'Assignment 1: PPDT Story & 15 SRT Responses',
    'Read the worksheet and upload handwritten or typed responses (PDF, JPG, or PNG; up to 10 files / 25 MB total).',
    now() + interval '5 days',
    'samples/oir-guide.pdf'
  );
END $$;
