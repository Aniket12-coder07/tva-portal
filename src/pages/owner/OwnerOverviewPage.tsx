import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  Check,
  ClipboardCheck,
  FileText,
  Layers,
  Shield,
  Users,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../auth/AuthContext';

interface SecurityAlertRow {
  id: string;
  student_name: string;
  student_email: string;
  batch_name: string | null;
  alert_type: string;
  page_path: string;
  created_at: string;
}

export const OwnerOverviewPage: React.FC = () => {
  const { staff } = useAuth();
  const isOwner = staff?.role === 'owner';
  const [alerts, setAlerts] = useState<SecurityAlertRow[]>([]);

  const loadAlerts = useCallback(async () => {
    if (!supabase || !isOwner) return;
    const { data } = await supabase
      .from('security_alerts')
      .select('id, student_name, student_email, batch_name, alert_type, page_path, created_at')
      .eq('is_resolved', false)
      .order('created_at', { ascending: false })
      .limit(20);
    setAlerts((data ?? []) as SecurityAlertRow[]);
  }, [isOwner]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  const handleResolveAlert = async (id: string) => {
    if (!supabase || !isOwner) return;
    await supabase.from('security_alerts').update({ is_resolved: true }).eq('id', id);
    await loadAlerts();
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="tva-label text-tva-accent">Command Center</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          {isOwner ? 'Owner Command Overview' : 'Uploader Workspace'}
        </h1>
        <div className="mt-2 h-0.5 w-16 bg-tva-accent" aria-hidden="true" />
      </div>

      {/* Security Alerts Panel (Owner Only) */}
      {isOwner && alerts.length > 0 && (
        <section
          aria-label="Security alerts"
          className="rounded-2xl border border-red-400/50 bg-red-950/25 p-5 space-y-3"
        >
          <div className="flex items-center gap-2 text-red-300">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold">
              Security Alerts ({alerts.length})
            </h2>
          </div>

          <div className="space-y-2">
            {alerts.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-400/30 bg-tva-panel/80 px-3.5 py-2.5 text-xs"
              >
                <div>
                  <p className="font-semibold text-tva-text">
                    {a.student_name} ({a.student_email}) —{' '}
                    <span className="uppercase text-red-300">{a.alert_type}</span>
                  </p>
                  <p className="text-[11px] text-tva-muted">
                    {a.batch_name ? `${a.batch_name} · ` : ''}
                    Page: {a.page_path} · {new Date(a.created_at).toLocaleString()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleResolveAlert(a.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-tva-border px-2.5 py-1 text-[11px] font-semibold text-tva-text hover:border-tva-accent"
                >
                  <Check className="h-3 w-3 text-tva-accent" aria-hidden="true" />
                  <span>Resolve</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {isOwner ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Link
            to="/owner/students"
            className="tva-glass rounded-2xl p-5 transition-colors hover:border-tva-accent"
          >
            <Users className="h-6 w-6 text-tva-accent" aria-hidden="true" />
            <h2 className="mt-3 font-display text-lg font-bold">Students &amp; Map</h2>
            <p className="mt-1 text-xs text-tva-muted">
              Approve pending students, view approximate locations, ban, unban, or suspend.
            </p>
          </Link>

          <Link
            to="/owner/content"
            className="tva-glass rounded-2xl p-5 transition-colors hover:border-tva-accent"
          >
            <FileText className="h-6 w-6 text-tva-accent" aria-hidden="true" />
            <h2 className="mt-3 font-display text-lg font-bold">Content &amp; Schedule</h2>
            <p className="mt-1 text-xs text-tva-muted">
              Upload study PDFs, post announcements, and manage Meet class schedules.
            </p>
          </Link>

          <Link
            to="/owner/assignments"
            className="tva-glass rounded-2xl p-5 transition-colors hover:border-tva-accent"
          >
            <ClipboardCheck className="h-6 w-6 text-tva-accent" aria-hidden="true" />
            <h2 className="mt-3 font-display text-lg font-bold">Assignments</h2>
            <p className="mt-1 text-xs text-tva-muted">
              Post practice assignments, review student uploads, and set file retention.
            </p>
          </Link>

          <Link
            to="/owner/batches"
            className="tva-glass rounded-2xl p-5 transition-colors hover:border-tva-accent"
          >
            <Layers className="h-6 w-6 text-tva-accent" aria-hidden="true" />
            <h2 className="mt-3 font-display text-lg font-bold">Batches &amp; Codes</h2>
            <p className="mt-1 text-xs text-tva-muted">
              Manage batches, playlists, normal video URLs, and hashed access codes.
            </p>
          </Link>

          <Link
            to="/owner/results"
            className="tva-glass rounded-2xl p-5 transition-colors hover:border-tva-accent"
          >
            <Award className="h-6 w-6 text-tva-accent" aria-hidden="true" />
            <h2 className="mt-3 font-display text-lg font-bold">Results &amp; Feedback</h2>
            <p className="mt-1 text-xs text-tva-muted">
              Publish consented results and feedback cards to the start screen.
            </p>
          </Link>

          <Link
            to="/owner/uploaders"
            className="tva-glass rounded-2xl p-5 transition-colors hover:border-tva-accent"
          >
            <Shield className="h-6 w-6 text-tva-accent" aria-hidden="true" />
            <h2 className="mt-3 font-display text-lg font-bold">Uploaders</h2>
            <p className="mt-1 text-xs text-tva-muted">
              Create or remove uploaders and toggle submission review permission.
            </p>
          </Link>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Link
            to="/owner/content"
            className="tva-glass rounded-2xl p-5 transition-colors hover:border-tva-accent"
          >
            <FileText className="h-6 w-6 text-tva-accent" aria-hidden="true" />
            <h2 className="mt-3 font-display text-lg font-bold">Materials &amp; Announcements</h2>
            <p className="mt-1 text-xs text-tva-muted">
              Upload study material PDFs and post batch announcements.
            </p>
          </Link>

          {staff?.can_review_submissions && (
            <Link
              to="/owner/assignments"
              className="tva-glass rounded-2xl p-5 transition-colors hover:border-tva-accent"
            >
              <ClipboardCheck className="h-6 w-6 text-tva-accent" aria-hidden="true" />
              <h2 className="mt-3 font-display text-lg font-bold">Review Submissions</h2>
              <p className="mt-1 text-xs text-tva-muted">
                Review assigned student uploads and post scores &amp; feedback.
              </p>
            </Link>
          )}
        </div>
      )}
    </div>
  );
};
