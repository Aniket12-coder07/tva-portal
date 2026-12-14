import React, { useState } from 'react';
import { Moon, Sun, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useCandidate } from '../../auth/CandidateContext';
import { THEME_PALETTES, TvaTheme, useTheme } from '../../theme/ThemeContext';

export const CandidateSettingsPage: React.FC = () => {
  const { student, saveThemeToProfile } = useCandidate();
  const { theme, mode } = useTheme();
  const [deletionReason, setDeletionReason] = useState('');
  const [requestSent, setRequestSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
        <p className="tva-label text-tva-accent">Preferences &amp; Privacy</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          Settings
        </h1>
        <div className="mt-2 h-0.5 w-16 bg-tva-accent" aria-hidden="true" />
      </div>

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
          Trisha Victory Academy stores your Google name, email, batch enrollment, theme
          preference, and approximate login coordinates (rounded to 2 decimal places, ~1 km).
        </p>
        <p>
          Approximate login locations are visible only to the Academy Owner and are automatically
          deleted after 30 days. Assignment submission files are automatically deleted after the
          post-review retention period (default 90 days), while score and feedback text are kept.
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

        {errorMsg && (
          <div className="rounded-xl border border-red-400/40 bg-red-950/30 p-3 text-xs text-red-200">
            {errorMsg}
          </div>
        )}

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
              className="w-full rounded-xl border border-tva-border bg-tva-panel px-3.5 py-2 text-xs text-tva-text focus:border-tva-accent focus:outline-none"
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
