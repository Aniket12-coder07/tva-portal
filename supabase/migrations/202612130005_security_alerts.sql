-- Trisha Victory Academy — Security Alerts (Dashboard + Email Notifications)

CREATE TABLE IF NOT EXISTS public.security_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(user_id) ON DELETE CASCADE,
  student_name text NOT NULL,
  student_email text NOT NULL,
  batch_name text,
  alert_type text NOT NULL,
  page_path text NOT NULL,
  is_resolved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_security_alerts_resolved_time
  ON public.security_alerts (is_resolved, created_at DESC);

ALTER TABLE public.security_alerts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS security_alerts_owner_all ON public.security_alerts;
CREATE POLICY security_alerts_owner_all ON public.security_alerts
  FOR ALL USING (public.is_owner()) WITH CHECK (public.is_owner());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.security_alerts TO authenticated;
GRANT ALL PRIVILEGES ON public.security_alerts TO service_role;

NOTIFY pgrst, 'reload schema';
