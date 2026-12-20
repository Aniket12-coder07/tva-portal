import React, { useEffect, useState } from 'react';
import { Monitor, Moon, Sun, Trash2, User } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useCandidate } from '../../auth/CandidateContext';
import { THEME_PALETTES, TvaTheme, useTheme } from '../../theme/ThemeContext';

interface DeviceRow {
  id: string;
  device_label: string;
  last_seen_at: string;
  is_revoked: boolean;
}

export const CandidateSettingsPage: React.FC = () => {
  const { student, saveThemeToProfile, refreshStudent } = useCandidate();
  const { theme, mode } = useTheme();

  const [nameDraft, setNameDraft] = useState(student?.name ?? '');
  const [phoneDraft, setPhoneDraft] = useState(student?.phone ?? '');
  const [bioDraft, setBioDraft] = useState(student?.bio ?? '');
  const [profileSaved, setProfileSaved] = useState(false);

  const [devices, setDevices] = useState<DeviceRow[]>([]);
  const [deletionReason, setDeletionReason] = useState('');
  const [requestSent, setRequestSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setNameDraft(student?.name ?? '');
    setPhoneDraft(student?.phone ?? '');
    setBioDraft(student?.bio ?? '');
  }, [student]);

  useEffect(() => {
    if (!supabase || !student) return;
    supabase
      .from('user_devices')
      .select('id, device_label, last_seen_at, is_revoked')
      .eq('user_id', student.user_id)
      .order('last_seen_at', { ascending: false })
      .then(({ data }) => setDevices((data ?? []) as DeviceRow[]));
  }, [student]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !student) return;
    setErrorMsg(null);
    setProfileSaved(false);
    const { error } = await supabase
      .from('students')
      .update({
        name: nameDraft.trim() || student.name,
        phone: phoneDraft.trim() || null,
        bio: bioDraft.trim() || null,
      })
      .eq('user_id', student.user_id);

    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setProfileSaved(true);
    await refreshStudent();
  };

  const handleRequestDeletion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !student) return;
    setErrorMsg(null);
    setSending(true);

    const { error } = await supabase.from('deletion_requests').insert({
      student_id: student.user_id,
      email: student.email,
      name: student.name,
      reason: deletionReason.trim() || null,
    });

    if (error) {
      setErrorMsg(error.message);
      setSending(false);
      return;
    }

    setRequestSent(true);
    setDeletionReason('');
    setSending(false);
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="tva-label text-tva-accent">Profile, Devices &amp; Privacy</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          Settings
        </h1>
        <div className="mt-2 h-0.5 w-16 bg-tva-accent" aria-hidden="true" />
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-400/40 bg-red-950/30 p-3 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {/* Profile Management */}
      <form onSubmit={handleSaveProfile} className="tva-glass space-y-4 rounded-2xl p-5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold">
            <User className="h-4 w-4 text-tva-accent" aria-hidden="true" />
            <span>Student Profile</span>
          </h2>
          {student?.student_code && (
            <span className="rounded-full border border-tva-accent/40 px-2.5 py-0.5 font-mono text-[11px] text-tva-accent">
              ID: {student.student_code}
            </span>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="tva-label mb-1 block text-tva-muted">Full Name</label>
            <input
              type="text"
              required
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
            />
          </div>
          <div>
            <label className="tva-label mb-1 block text-tva-muted">Phone (Optional)</label>
            <input
              type="tel"
              value={phoneDraft}
              onChange={(e) => setPhoneDraft(e.target.value)}
              placeholder="+91..."
              className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
            />
          </div>
        </div>

        <div>
          <label className="tva-label mb-1 block text-tva-muted">Target Entry / Bio</label>
          <input
            type="text"
            value={bioDraft}
            onChange={(e) => setBioDraft(e.target.value)}
            placeholder="e.g. NDA / CDS / AFCAT aspirant"
            className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
          />
        </div>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            className="rounded-xl bg-tva-accent px-4 py-2 font-semibold text-tva-accent-contrast"
          >
            Save Profile
          </button>
          {profileSaved && <span className="text-tva-accent">Saved!</span>}
        </div>
      </form>

      {/* Active Devices */}
      <section className="tva-glass space-y-3 rounded-2xl p-5 text-xs">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold">
          <Monitor className="h-4 w-4 text-tva-accent" aria-hidden="true" />
          <span>Logged-in Devices</span>
        </h2>
        {devices.length === 0 ? (
          <p className="text-tva-muted">No device records yet.</p>
        ) : (
          <div className="space-y-2">
            {devices.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between rounded-xl border border-tva-border bg-tva-panel/60 px-3.5 py-2.5"
              >
                <div>
                  <p className="font-semibold text-tva-text">{d.device_label}</p>
                  <p className="text-[11px] text-tva-muted">
                    Last seen {new Date(d.last_seen_at).toLocaleString()}
                  </p>
                </div>
                <span className={d.is_revoked ? 'text-red-300' : 'text-emerald-300'}>
                  {d.is_revoked ? 'Revoked' : 'Active'}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Theme & Mode */}
      <section className="tva-glass space-y-4 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold">Theme &amp; Appearance</h2>
            <p className="text-xs text-tva-muted">
              Saved to your browser and your student profile.
            </p>
          </div>
          <button
            type="button"
            onClick={() => saveThemeToProfile(theme, mode === 'dark' ? 'light' : 'dark')}
            className="inline-flex items-center gap-2 rounded-xl border border-tva-border bg-tva-panel px-3.5 py-2 text-xs font-semibold text-tva-text hover:border-tva-accent"
          >
            {mode === 'dark' ? (
              <>
                <Sun className="h-4 w-4 text-tva-accent" aria-hidden="true" />
                <span>Switch to Light Mode</span>
              </>
            ) : (
              <>
                <Moon className="h-4 w-4 text-tva-accent" aria-hidden="true" />
                <span>Switch to Dark Mode</span>
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(['mix', 'army', 'navy', 'airforce'] as TvaTheme[]).map((id) => {
            const item = THEME_PALETTES[id][mode];
            const selected = theme === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => saveThemeToProfile(id, mode)}
                className={`rounded-2xl border p-3 text-left transition-all ${
                  selected
                    ? 'border-tva-accent bg-tva-panel ring-1 ring-tva-accent'
                    : 'border-tva-border bg-tva-panel/60 hover:border-tva-accent/60'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className="h-3.5 w-3.5 rounded-full"
                    style={{ backgroundColor: item.accent }}
                  />
                  <span className="text-xs font-semibold">{item.shortLabel}</span>
                </div>
                <p className="mt-1 text-[11px] text-tva-muted">{item.label}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Privacy Notice */}
      <section className="tva-glass space-y-2 rounded-2xl p-5 text-xs leading-relaxed text-tva-muted">
        <h2 className="font-display text-lg font-bold text-tva-text">Privacy Notice</h2>
        <p>
          Trisha Victory Academy stores your name, email, batch enrollment, theme preference,
          device records (for anti-sharing security), and approximate login coordinates (rounded to
          2 decimal places, ~1 km, automatically deleted after 30 days).
        </p>
      </section>

      {/* Request Deletion */}
      <section className="tva-glass space-y-3 rounded-2xl p-5">
        <h2 className="font-display text-lg font-bold text-tva-text">
          Request Deletion of My Data
        </h2>
        <p className="text-xs text-tva-muted">
          Submit a request to notify the Academy Owner to delete your account and stored data.
        </p>

        {requestSent ? (
          <p className="rounded-xl border border-tva-accent/40 bg-tva-panel p-3 text-xs text-tva-accent">
            Your data deletion request has been recorded and the Owner has been notified.
          </p>
        ) : (
          <form onSubmit={handleRequestDeletion} className="space-y-3">
            <input
              type="text"
              value={deletionReason}
              onChange={(e) => setDeletionReason(e.target.value)}
              placeholder="Optional note for the owner…"
              className="w-full rounded-xl border border-tva-border bg-tva-panel px-3.5 py-2 text-xs text-tva-text"
            />
            <button
              type="submit"
              disabled={sending}
              className="inline-flex items-center gap-2 rounded-xl border border-red-400/40 px-4 py-2 text-xs font-semibold text-red-300 hover:bg-red-950/40 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{sending ? 'Sending Request…' : 'Request Deletion of My Data'}</span>
            </button>
          </form>
        )}
      </section>
    </div>
  );
};
