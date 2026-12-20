import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, KeyRound, AlertCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../auth/AuthContext';
import { ThemeSwitcher } from '../components/ThemeSwitcher';

export const OwnerLoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, staff, configured, loading, signOut } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && user && staff) {
      navigate('/owner/dashboard', { replace: true });
    }
  }, [loading, user, staff, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;

    setErrorMsg(null);
    setSubmitting(true);

    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });

    if (error) {
      setErrorMsg(error.message);
      setSubmitting(false);
      return;
    }

    if (data.user) {
      const { data: staffRow, error: staffError } = await supabase
        .from('staff')
        .select('role')
        .eq('user_id', data.user.id)
        .maybeSingle();

      if (staffError) {
        await supabase.auth.signOut();
        setErrorMsg(`Staff check failed: ${staffError.message}`);
        setSubmitting(false);
        return;
      }

      if (!staffRow) {
        await supabase.auth.signOut();
        setErrorMsg('This account does not have Owner, Mentor, or Uploader access.');
        setSubmitting(false);
        return;
      }
      navigate('/owner/dashboard', { replace: true });
    }
    setSubmitting(false);
  };

  return (
    <div className="tva-grid-backdrop flex min-h-[100dvh] flex-col justify-between bg-tva-bg p-4 text-tva-text sm:p-8">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3">
        <Link
          to="/"
          className="tva-glass inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium text-tva-text transition-colors hover:border-tva-accent hover:text-tva-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-tva-accent"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Start Screen</span>
        </Link>
        <ThemeSwitcher />
      </header>

      <main className="mx-auto my-auto w-full max-w-md py-8">
        <div className="tva-glass rounded-3xl p-6 sm:p-8">
          <div className="mb-5 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-tva-accent/50 bg-tva-panel text-tva-accent">
              <KeyRound className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="tva-label text-tva-accent">Owner · Mentor · Uploader Sign In</p>
            <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide">
              Staff Portal
            </h1>
            <div className="mx-auto mt-2.5 h-0.5 w-14 bg-tva-accent" aria-hidden="true" />
          </div>

          {!configured && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-tva-accent/50 bg-tva-panel p-3.5 text-xs text-tva-text"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-tva-accent" aria-hidden="true" />
              <div>
                <p className="font-semibold">Supabase environment not configured</p>
                <p className="mt-1 text-tva-muted">
                  Create a <code>.env</code> file from <code>.env.example</code> with{' '}
                  <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>.
                </p>
              </div>
            </div>
          )}

          {user && !staff && !loading && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-red-400/40 bg-red-950/30 p-3.5 text-xs"
            >
              <p>Signed-in user is not registered in the staff table.</p>
              <button
                type="button"
                onClick={signOut}
                className="mt-2 font-semibold text-tva-accent underline"
              >
                Sign out
              </button>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-red-400/40 bg-red-950/30 px-3.5 py-2.5 text-xs text-red-200"
            >
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="owner-email" className="tva-label mb-1.5 block text-tva-muted">
                Email ID
              </label>
              <input
                id="owner-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@academy.example"
                disabled={!configured || submitting}
                className="w-full rounded-xl border border-tva-border bg-tva-panel px-3.5 py-2.5 text-sm text-tva-text placeholder:text-tva-muted/60 focus:border-tva-accent focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="owner-password" className="tva-label mb-1.5 block text-tva-muted">
                Password
              </label>
              <input
                id="owner-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                disabled={!configured || submitting}
                className="w-full rounded-xl border border-tva-border bg-tva-panel px-3.5 py-2.5 text-sm text-tva-text placeholder:text-tva-muted/60 focus:border-tva-accent focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={!configured || submitting}
              className="w-full rounded-xl bg-tva-accent px-4 py-2.5 text-sm font-semibold text-tva-accent-contrast transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? 'Signing in…' : 'Sign In'}
            </button>

            <div className="text-center">
              <Link
                to="/reset-password"
                className="text-xs text-tva-muted transition-colors hover:text-tva-accent hover:underline"
              >
                Forgot password?
              </Link>
            </div>
          </form>
        </div>
      </main>

      <footer className="text-center text-xs text-tva-muted">
        Trisha Victory Academy · Prepare With Purpose
      </footer>
    </div>
  );
};
