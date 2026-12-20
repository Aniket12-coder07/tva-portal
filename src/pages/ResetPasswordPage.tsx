import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, KeyRound } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { ThemeSwitcher } from '../components/ThemeSwitcher';

export const ResetPasswordPage: React.FC = () => {
  const [mode, setMode] = useState<'request' | 'update'>('request');
  const [email, setEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (window.location.hash.includes('type=recovery')) {
      setMode('update');
    }
  }, []);

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);

    const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });

    if (error) setErrorMsg(error.message);
    else setStatusMsg('Password reset link sent to your email. Check your inbox and spam folder.');
    setBusy(false);
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setErrorMsg(null);
    setStatusMsg(null);
    if (newPassword.length < 8) {
      setErrorMsg('Password must be at least 8 characters.');
      return;
    }
    setBusy(true);

    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) setErrorMsg(error.message);
    else setStatusMsg('Password updated successfully! You can now sign in with your new password.');
    setBusy(false);
  };

  return (
    <div className="tva-grid-backdrop flex min-h-[100dvh] flex-col justify-between bg-tva-bg p-4 text-tva-text sm:p-8">
      <header className="mx-auto flex w-full max-w-4xl items-center justify-between">
        <Link
          to="/"
          className="tva-glass inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium hover:border-tva-accent"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Start Screen</span>
        </Link>
        <ThemeSwitcher />
      </header>

      <main className="mx-auto my-auto w-full max-w-md py-8">
        <div className="tva-glass rounded-3xl p-6 sm:p-8">
          <div className="mb-5 text-center">
            <KeyRound className="mx-auto mb-2 h-8 w-8 text-tva-accent" aria-hidden="true" />
            <p className="tva-label text-tva-accent">Account Security</p>
            <h1 className="mt-1 font-display text-2xl font-bold uppercase">
              {mode === 'request' ? 'Reset Password' : 'Set New Password'}
            </h1>
          </div>

          {errorMsg && (
            <div role="alert" className="mb-3 rounded-xl border border-red-400/40 bg-red-950/30 p-3 text-xs text-red-200">
              {errorMsg}
            </div>
          )}
          {statusMsg && (
            <div role="status" className="mb-3 rounded-xl border border-tva-accent/40 bg-tva-panel p-3 text-xs text-tva-accent">
              {statusMsg}
            </div>
          )}

          {mode === 'request' ? (
            <form onSubmit={handleRequest} className="space-y-4">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter your registered email"
                className="w-full rounded-xl border border-tva-border bg-tva-panel px-3.5 py-2.5 text-sm text-tva-text"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-tva-accent py-2.5 text-sm font-semibold text-tva-accent-contrast disabled:opacity-50"
              >
                {busy ? 'Sending…' : 'Send Reset Link'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleUpdate} className="space-y-4">
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (min 8 chars)"
                className="w-full rounded-xl border border-tva-border bg-tva-panel px-3.5 py-2.5 text-sm text-tva-text"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-tva-accent py-2.5 text-sm font-semibold text-tva-accent-contrast disabled:opacity-50"
              >
                {busy ? 'Updating…' : 'Update Password'}
              </button>
            </form>
          )}
        </div>
      </main>

      <footer className="text-center text-xs text-tva-muted">
        Trisha Victory Academy · Prepare With Purpose
      </footer>
    </div>
  );
};
