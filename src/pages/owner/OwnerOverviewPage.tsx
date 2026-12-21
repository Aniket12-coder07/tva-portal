import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  Check,
  ClipboardCheck,
  FileText,
  Film,
  HardDrive,
  Layers,
  Shield,
  Users,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { callEdgeFunction } from '../../lib/edgeFunctions';
import { useAuth } from '../../auth/AuthContext';

interface SecurityAlertRow {
  id: string;
  student_id: string | null;
  student_name: string;
  student_email: string;
  batch_name: string | null;
  alert_type: string;
  page_path: string;
  created_at: string;
}

interface KpiStats {
  totalStudents: number;
  active7d: number;
  pendingApprovals: number;
  totalVideos: number;
  processingVideos: number;
  failedVideos: number;
  totalStorageBytes: number;
  totalPlays: number;
}

function fmtBytes(bytes: number): string {
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const OwnerOverviewPage: React.FC = () => {
  const { staff } = useAuth();
  const isOwner = staff?.role === 'owner';
  const [alerts, setAlerts] = useState<SecurityAlertRow[]>([]);
  const [kpis, setKpis] = useState<KpiStats>({
    totalStudents: 0,
    active7d: 0,
    pendingApprovals: 0,
    totalVideos: 0,
    processingVideos: 0,
    failedVideos: 0,
    totalStorageBytes: 0,
    totalPlays: 0,
  });

  const loadData = useCallback(async () => {
    if (!supabase || !isOwner) return;
    const sevenDaysAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();

    const [alertRes, studRes, vidRes, matRes, progRes] = await Promise.all([
      supabase
        .from('security_alerts')
        .select('id, student_id, student_name, student_email, batch_name, alert_type, page_path, created_at')
        .eq('is_resolved', false)
        .order('created_at', { ascending: false })
        .limit(20),
      supabase.from('students').select('status, last_login_at'),
      supabase.from('batch_videos').select('upload_status, file_size_bytes'),
      supabase.from('materials').select('file_size_bytes'),
      supabase.from('video_progress').select('video_id', { count: 'exact', head: true }),
    ]);

    setAlerts((alertRes.data ?? []) as SecurityAlertRow[]);

    const studs = (studRes.data ?? []) as Array<{ status: string; last_login_at: string | null }>;
    const vids = (vidRes.data ?? []) as Array<{ upload_status: string; file_size_bytes: number }>;
    const mats = (matRes.data ?? []) as Array<{ file_size_bytes: number }>;

    const storageBytes =
      vids.reduce((s, v) => s + Number(v.file_size_bytes || 0), 0) +
      mats.reduce((s, m) => s + Number(m.file_size_bytes || 0), 0);

    setKpis({
      totalStudents: studs.length,
      active7d: studs.filter((s) => s.last_login_at && s.last_login_at >= sevenDaysAgo).length,
      pendingApprovals: studs.filter((s) => s.status === 'pending').length,
      totalVideos: vids.length,
      processingVideos: vids.filter((v) => v.upload_status === 'processing' || v.upload_status === 'uploading').length,
      failedVideos: vids.filter((v) => v.upload_status === 'failed').length,
      totalStorageBytes: storageBytes,
      totalPlays: progRes.count ?? 0,
    });
  }, [isOwner]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleResolveAlert = async (id: string) => {
    if (!supabase || !isOwner) return;
    await supabase.from('security_alerts').update({ is_resolved: true }).eq('id', id);
    await loadData();
  };

  const handleAllowStudentBack = async (alert: SecurityAlertRow) => {
    if (!supabase || !isOwner || !alert.student_id) return;
    await callEdgeFunction(
      'manage-student-status',
      { action: 'unban', studentId: alert.student_id },
      { requireAuth: true }
    );
    await supabase
      .from('security_alerts')
      .update({ is_resolved: true })
      .eq('student_id', alert.student_id);
    await loadData();
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="tva-label text-tva-accent">Command Center</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          {isOwner ? 'Owner Command Overview' : `${staff?.role === 'mentor' ? 'Mentor' : 'Uploader'} Workspace`}
        </h1>
        <div className="mt-2 h-0.5 w-16 bg-tva-accent" aria-hidden="true" />
      </div>

      {/* Live KPI Cards (Owner Only) */}
      {isOwner && (
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Academy statistics">
          <div className="tva-glass rounded-2xl p-4">
            <p className="tva-label text-tva-accent">Students</p>
            <p className="mt-1 font-display text-2xl font-bold">{kpis.totalStudents}</p>
            <p className="text-[11px] text-tva-muted">
              {kpis.active7d} active (7d) · {kpis.pendingApprovals} pending
            </p>
          </div>
          <div className="tva-glass rounded-2xl p-4">
            <p className="tva-label flex items-center gap-1 text-tva-accent">
              <Film className="h-3.5 w-3.5" /> Videos
            </p>
            <p className="mt-1 font-display text-2xl font-bold">{kpis.totalVideos}</p>
            <p className="text-[11px] text-tva-muted">
              {kpis.processingVideos} processing · {kpis.failedVideos} failed
            </p>
          </div>
          <div className="tva-glass rounded-2xl p-4">
            <p className="tva-label flex items-center gap-1 text-tva-accent">
              <HardDrive className="h-3.5 w-3.5" /> Storage Used
            </p>
            <p className="mt-1 font-display text-2xl font-bold">{fmtBytes(kpis.totalStorageBytes)}</p>
            <p className="text-[11px] text-tva-muted">Videos + study materials</p>
          </div>
          <div className="tva-glass rounded-2xl p-4">
            <p className="tva-label text-tva-accent">Playback Sessions</p>
            <p className="mt-1 font-display text-2xl font-bold">{kpis.totalPlays}</p>
            <p className="text-[11px] text-tva-muted">Tracked lecture progress entries</p>
          </div>
        </section>
      )}

      {/* Failed Uploads Alert */}
      {isOwner && kpis.failedVideos > 0 && (
        <div className="flex items-center justify-between rounded-2xl border border-amber-400/50 bg-amber-950/25 px-4 py-3 text-xs text-amber-200">
          <span>{kpis.failedVideos} video upload/processing job(s) failed.</span>
          <Link to="/owner/videos" className="font-semibold underline">
            Inspect in Video Manager →
          </Link>
        </div>
      )}

      {/* Security Alerts Panel (Owner Only) */}
      {isOwner && alerts.length > 0 && (
        <section
          aria-label="Security alerts"
          className="space-y-3 rounded-2xl border border-red-400/50 bg-red-950/25 p-5"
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
                <div className="flex flex-wrap items-center gap-2">
                  {a.student_id && (
                    <button
                      type="button"
                      onClick={() => handleAllowStudentBack(a)}
                      className="inline-flex items-center gap-1 rounded-lg bg-tva-accent px-2.5 py-1 text-[11px] font-semibold text-tva-accent-contrast hover:opacity-90"
                    >
                      <Shield className="h-3 w-3" aria-hidden="true" />
                      <span>Allow Back</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleResolveAlert(a.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-tva-border px-2.5 py-1 text-[11px] font-semibold text-tva-text hover:border-tva-accent"
                  >
                    <Check className="h-3 w-3 text-tva-accent" aria-hidden="true" />
                    <span>Resolve</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {isOwner ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Link
            to="/owner/videos"
            className="tva-glass rounded-2xl p-5 transition-colors hover:border-tva-accent"
          >
            <Film className="h-6 w-6 text-tva-accent" aria-hidden="true" />
            <h2 className="mt-3 font-display text-lg font-bold">Video Manager (IDrive e2)</h2>
            <p className="mt-1 text-xs text-tva-muted">
              Upload 5–7 GB+ resumable lectures, track HLS processing, edit metadata.
            </p>
          </Link>

          <Link
            to="/owner/students"
            className="tva-glass rounded-2xl p-5 transition-colors hover:border-tva-accent"
          >
            <Users className="h-6 w-6 text-tva-accent" aria-hidden="true" />
            <h2 className="mt-3 font-display text-lg font-bold">Students &amp; Map</h2>
            <p className="mt-1 text-xs text-tva-muted">
              Approve pending students, reassign batches, revoke devices, ban/suspend.
            </p>
          </Link>

          <Link
            to="/owner/content"
            className="tva-glass rounded-2xl p-5 transition-colors hover:border-tva-accent"
          >
            <FileText className="h-6 w-6 text-tva-accent" aria-hidden="true" />
            <h2 className="mt-3 font-display text-lg font-bold">Content &amp; Schedule</h2>
            <p className="mt-1 text-xs text-tva-muted">
              Upload PDF/Word/PPT/images, set download rights, announcements, Meet schedule.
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
              Rename batches, manage hashed access codes, and approval settings.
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
            <h2 className="mt-3 font-display text-lg font-bold">Mentors &amp; Uploaders</h2>
            <p className="mt-1 text-xs text-tva-muted">
              Manage mentor and uploader accounts and batch assignments.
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
              Upload study materials and post announcements.
            </p>
          </Link>

          {(staff?.role === 'mentor' || staff?.can_review_submissions) && (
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
