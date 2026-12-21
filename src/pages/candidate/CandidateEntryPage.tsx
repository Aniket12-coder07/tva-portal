import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  KeyRound,
  MapPin,
  Palette,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { callEdgeFunction } from '../../lib/edgeFunctions';
import { getDeviceLabel, getOrCreateDeviceId } from '../../lib/deviceId';
import { useAuth } from '../../auth/AuthContext';
import { useCandidate } from '../../auth/CandidateContext';
import { ThemeSwitcher } from '../../components/ThemeSwitcher';
import { THEME_PALETTES, TvaTheme, useTheme } from '../../theme/ThemeContext';

const PENDING_BATCH_STORAGE_KEY = 'tva_verified_batch';

export const CandidateEntryPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, staff, configured, loading: authLoading, signOut } = useAuth();
  const {
    student,
    loadingStudent,
    needsBatchCode,
    enrollError,
    locationVerifiedThisLogin,
    needsThemePicker,
    markLocationVerified,
    completeThemePicker,
    refreshStudent,
    saveThemeToProfile,
  } = useCandidate();
  const { theme, mode } = useTheme();

  // Step 1: Batch Code
  const [codeInput, setCodeInput] = useState('');
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<'google' | 'email_login' | 'email_signup'>('google');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [fullNameInput, setFullNameInput] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [verifiedBatch, setVerifiedBatch] = useState<{ batchId: string; batchName: string } | null>(
    () => {
      try {
        const raw =
          localStorage.getItem(PENDING_BATCH_STORAGE_KEY) ??
          sessionStorage.getItem(PENDING_BATCH_STORAGE_KEY);
        return raw ? (JSON.parse(raw) as { batchId: string; batchName: string }) : null;
      } catch {
        return null;
      }
    }
  );

  // Step 3: Consent & Geolocation
  const [agreeLocation, setAgreeLocation] = useState(false);
  const [agreeAge, setAgreeAge] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);
  const [locDenied, setLocDenied] = useState(false);
  const [savingLocation, setSavingLocation] = useState(false);

  // If already active, consented, location verified this login, and theme picked -> Dashboard
  useEffect(() => {
    if (
      !authLoading &&
      !loadingStudent &&
      student &&
      student.status === 'active' &&
      !(student.suspended_until && new Date(student.suspended_until) > new Date()) &&
      student.consent_at &&
      locationVerifiedThisLogin &&
      !needsThemePicker
    ) {
      navigate('/candidate/dashboard', { replace: true });
    }
  }, [
    authLoading,
    loadingStudent,
    student,
    locationVerifiedThisLogin,
    needsThemePicker,
    navigate,
  ]);

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setCodeError(null);
    setVerifyingCode(true);

    const res = await callEdgeFunction<{ batchId?: string; batchName?: string }>(
      'verify-access-code',
      { code: codeInput.trim() }
    );

    if (!res.ok || !res.data?.batchId || !res.data?.batchName) {
      setCodeError(res.error ?? 'Invalid access code.');
      setVerifyingCode(false);
      return;
    }

    const batchInfo = { batchId: res.data.batchId, batchName: res.data.batchName };
    setVerifiedBatch(batchInfo);
    try {
      localStorage.setItem(PENDING_BATCH_STORAGE_KEY, JSON.stringify(batchInfo));
      sessionStorage.setItem(PENDING_BATCH_STORAGE_KEY, JSON.stringify(batchInfo));
    } catch {
      // ignore
    }

    setVerifyingCode(false);

    // If user is already signed in with Google and needed a code, enroll immediately
    if (user) {
      await refreshStudent(batchInfo.batchId);
    }
  };

  const handleGoogleSignIn = async () => {
    if (!supabase) return;
    setCodeError(null);
    setAuthNotice(null);
    const redirectUrl = verifiedBatch
      ? `${window.location.origin}/candidate?batch=${encodeURIComponent(verifiedBatch.batchId)}`
      : `${window.location.origin}/candidate`;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: redirectUrl,
      },
    });
    if (error) {
      setCodeError(error.message);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setCodeError(null);
    setAuthNotice(null);
    setAuthBusy(true);

    const normalizedEmail = emailInput.trim().toLowerCase();
    if (authMode === 'email_signup') {
      const redirectUrl = verifiedBatch
        ? `${window.location.origin}/candidate?batch=${encodeURIComponent(verifiedBatch.batchId)}`
        : `${window.location.origin}/candidate`;
      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password: passwordInput,
        options: {
          emailRedirectTo: redirectUrl,
          data: { full_name: fullNameInput.trim() || normalizedEmail.split('@')[0] },
        },
      });
      if (error) {
        setCodeError(error.message);
      } else if (!data.session) {
        setAuthNotice('Verification email sent! Please confirm your email, then sign in.');
        setAuthMode('email_login');
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password: passwordInput,
      });
      if (error) setCodeError(error.message);
    }
    setAuthBusy(false);
  };

  const handleRequestLocation = () => {
    const client = supabase;
    if (!client || !student) return;
    setLocError(null);
    setLocDenied(false);

    if (isFirstConsent && (!agreeLocation || !agreeAge)) {
      setLocError('Please tick both consent checkboxes before continuing.');
      return;
    }

    if (!navigator.geolocation) {
      setLocDenied(true);
      setLocError('Geolocation is not supported by your browser.');
      return;
    }

    setSavingLocation(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const latRounded = Number(pos.coords.latitude.toFixed(2));
        const lngRounded = Number(pos.coords.longitude.toFixed(2));

        const { error: locInsertErr } = await client.from('student_locations').insert({
          student_id: student.user_id,
          lat_rounded: latRounded,
          lng_rounded: lngRounded,
        });

        if (locInsertErr) {
          setLocError(locInsertErr.message);
          setSavingLocation(false);
          return;
        }

        if (!student.consent_at) {
          await client
            .from('students')
            .update({ consent_at: new Date().toISOString() })
            .eq('user_id', student.user_id);
        }

        // Register device for concurrent-device monitoring
        const devRes = await callEdgeFunction<{ revoked?: boolean; limitReached?: boolean }>(
          'manage-devices',
          {
            action: 'register',
            deviceId: getOrCreateDeviceId(),
            deviceLabel: getDeviceLabel(),
          },
          { requireAuth: true }
        );
        if (!devRes.ok && (devRes.data?.revoked || devRes.data?.limitReached)) {
          setLocError(devRes.error ?? 'Device access restricted.');
          setSavingLocation(false);
          return;
        }

        setSavingLocation(false);
        markLocationVerified();
        await refreshStudent();
      },
      (err) => {
        setSavingLocation(false);
        setLocDenied(true);
        setLocError(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission was denied. Enable location access to enter the portal.'
            : 'Unable to determine approximate location. Please try again.'
        );
      },
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 }
    );
  };

  const isSuspended = Boolean(
    student?.status === 'suspended' &&
      (!student.suspended_until || new Date(student.suspended_until) > new Date())
  );
  const isFirstConsent = Boolean(student && !student.consent_at);

  return (
    <div className="tva-grid-backdrop flex min-h-[100dvh] flex-col justify-between bg-tva-bg p-4 text-tva-text sm:p-8">
      <header className="mx-auto flex w-full max-w-4xl items-center justify-between gap-3">
        <Link
          to="/"
          className="tva-glass inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium text-tva-text hover:border-tva-accent hover:text-tva-accent"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Start Screen</span>
        </Link>
        <ThemeSwitcher />
      </header>

      <main className="mx-auto my-auto w-full max-w-lg py-6">
        {!configured && (
          <div className="tva-glass rounded-3xl p-6 text-center">
            <p className="text-sm text-tva-muted">
              Supabase environment is not configured. Add <code>VITE_SUPABASE_URL</code> and{' '}
              <code>VITE_SUPABASE_ANON_KEY</code> to <code>.env</code>.
            </p>
          </div>
        )}

        {configured && (authLoading || loadingStudent) && (
          <div className="tva-glass rounded-3xl p-8 text-center text-sm text-tva-muted">
            Verifying candidate session…
          </div>
        )}

        {/* SIGNED IN AS STAFF (OWNER / UPLOADER) */}
        {configured && !authLoading && !loadingStudent && user && staff && (
          <div className="tva-glass rounded-3xl p-6 text-center sm:p-8">
            <ShieldCheck className="mx-auto mb-3 h-10 w-10 text-tva-accent" aria-hidden="true" />
            <p className="tva-label text-tva-accent">Staff Session Active</p>
            <h1 className="mt-1 font-display text-2xl font-bold uppercase">
              Signed in as {staff.role}
            </h1>
            <p className="mt-2 text-sm text-tva-muted">
              You are currently signed in as <strong>{staff.email}</strong>. To enter as a
              Candidate, sign out first.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <Link
                to="/owner/dashboard"
                className="rounded-xl bg-tva-accent px-4 py-2 text-xs font-semibold text-tva-accent-contrast"
              >
                Go to Owner Portal
              </Link>
              <button
                type="button"
                onClick={signOut}
                className="rounded-xl border border-tva-border px-4 py-2 text-xs font-semibold hover:border-tva-accent"
              >
                Sign Out &amp; Enter as Candidate
              </button>
            </div>
          </div>
        )}

        {/* BANNED OR SUSPENDED */}
        {configured && !loadingStudent && student && (student.status === 'banned' || isSuspended) && (
          <div className="tva-glass rounded-3xl p-6 text-center sm:p-8">
            <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-red-400" aria-hidden="true" />
            <p className="tva-label text-red-400">Access Blocked</p>
            <h1 className="mt-1 font-display text-2xl font-bold uppercase">
              {student.status === 'banned'
                ? 'Account Banned'
                : student.suspended_until
                ? 'Account Suspended'
                : 'Account Timed Out'}
            </h1>
            <p className="mt-3 text-sm text-tva-muted">
              {student.status === 'banned'
                ? 'Your access to the Trisha Victory Academy portal has been revoked.'
                : student.suspended_until
                ? `Your access is temporarily suspended until ${new Date(
                    student.suspended_until
                  ).toLocaleString()}.`
                : 'Your account is temporarily timed out until the academy Owner reviews the alert and allows you back.'}
            </p>
            {student.ban_reason && (
              <p className="mt-2 rounded-xl border border-tva-border bg-tva-panel p-3 text-xs text-tva-text">
                Reason: {student.ban_reason}
              </p>
            )}
            <button
              type="button"
              onClick={signOut}
              className="mt-5 rounded-xl border border-tva-border px-4 py-2 text-xs font-semibold hover:border-tva-accent"
            >
              Sign Out
            </button>
          </div>
        )}

        {/* PENDING APPROVAL */}
        {configured && !loadingStudent && student && student.status === 'pending' && (
          <div className="tva-glass rounded-3xl p-6 text-center sm:p-8">
            <Clock className="mx-auto mb-3 h-10 w-10 text-tva-accent" aria-hidden="true" />
            <p className="tva-label text-tva-accent">Approval Required</p>
            <h1 className="mt-1 font-display text-2xl font-bold uppercase">
              Waiting for Approval
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-tva-muted">
              Your Google account ({student.email}) is linked to{' '}
              <strong>{student.batches?.name ?? 'your batch'}</strong>. The academy owner must
              approve new enrollments before you can enter.
            </p>
            <div className="mt-5 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => refreshStudent()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-tva-accent px-4 py-2 text-xs font-semibold text-tva-accent-contrast"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Check Status</span>
              </button>
              <button
                type="button"
                onClick={signOut}
                className="rounded-xl border border-tva-border px-4 py-2 text-xs font-semibold hover:border-tva-accent"
              >
                Sign Out
              </button>
            </div>
          </div>
        )}

        {/* STEP 1 & 2: CODE ENTRY + GOOGLE SIGN IN */}
        {configured &&
          !authLoading &&
          !loadingStudent &&
          !staff &&
          (!user || needsBatchCode || enrollError) &&
          !student && (
            <div className="tva-glass rounded-3xl p-6 sm:p-8">
              <div className="mb-5 text-center">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-tva-accent text-tva-accent-contrast">
                  <ShieldCheck className="h-6 w-6" aria-hidden="true" />
                </div>
                <p className="tva-label text-tva-accent">Candidate Door</p>
                <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide">
                  Batch Verification
                </h1>
                <div className="mx-auto mt-2.5 h-0.5 w-14 bg-tva-accent" aria-hidden="true" />
              </div>

              {user && !student && (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-tva-accent/40 bg-tva-panel px-3.5 py-2.5 text-xs">
                  <span className="truncate text-tva-text">
                    Signed in as <strong>{user.email}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={signOut}
                    className="shrink-0 font-semibold text-tva-accent underline"
                  >
                    Sign Out
                  </button>
                </div>
              )}

              {(codeError || enrollError) && (
                <div
                  role="alert"
                  className="mb-4 rounded-xl border border-red-400/40 bg-red-950/30 px-3.5 py-2.5 text-xs text-red-200"
                >
                  {codeError ?? enrollError}
                </div>
              )}

              {authNotice && (
                <div
                  role="status"
                  className="mb-4 rounded-xl border border-tva-accent/40 bg-tva-panel px-3.5 py-2.5 text-xs text-tva-accent"
                >
                  {authNotice}
                </div>
              )}

              {!verifiedBatch ? (
                <>
                  <form onSubmit={handleVerifyCode} className="space-y-4">
                    <div>
                      <label htmlFor="batch-code" className="tva-label mb-1.5 block text-tva-muted">
                        <KeyRound className="mr-1 inline h-3 w-3" aria-hidden="true" />
                        Batch Access Code
                      </label>
                      <input
                        id="batch-code"
                        type="text"
                        required
                        value={codeInput}
                        onChange={(e) => setCodeInput(e.target.value)}
                        placeholder="e.g. TVA-AB12CD34"
                        className="w-full rounded-xl border border-tva-border bg-tva-panel px-3.5 py-2.5 font-mono text-sm uppercase tracking-wider text-tva-text focus:border-tva-accent focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={verifyingCode}
                      className="w-full rounded-xl bg-tva-accent px-4 py-2.5 text-sm font-semibold text-tva-accent-contrast hover:opacity-90 disabled:opacity-50"
                    >
                      {verifyingCode ? 'Verifying Code…' : 'Verify Batch Code'}
                    </button>
                  </form>

                  {!user && (
                    <div className="mt-5 space-y-2.5 border-t border-tva-border/60 pt-4 text-center">
                      <p className="text-xs text-tva-muted">Already enrolled?</p>
                      <button
                        type="button"
                        onClick={handleGoogleSignIn}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-tva-border bg-tva-panel px-4 py-2.5 text-xs font-semibold text-tva-text hover:border-tva-accent"
                      >
                        <span>Returning Student? Sign in with Google</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setAuthMode(authMode === 'email_login' ? 'google' : 'email_login')}
                        className="text-xs text-tva-accent hover:underline"
                      >
                        {authMode === 'email_login' ? 'Hide email login' : 'Sign in with Email & Password'}
                      </button>
                      {authMode === 'email_login' && (
                        <form onSubmit={handleEmailAuth} className="space-y-2.5 pt-1 text-left">
                          <input
                            type="email"
                            required
                            value={emailInput}
                            onChange={(e) => setEmailInput(e.target.value)}
                            placeholder="Student email"
                            className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
                          />
                          <input
                            type="password"
                            required
                            value={passwordInput}
                            onChange={(e) => setPasswordInput(e.target.value)}
                            placeholder="Password"
                            className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
                          />
                          <div className="flex items-center justify-between">
                            <Link to="/reset-password" className="text-[11px] text-tva-accent hover:underline">
                              Forgot password?
                            </Link>
                            <button
                              type="submit"
                              disabled={authBusy}
                              className="rounded-xl bg-tva-accent px-4 py-1.5 text-xs font-semibold text-tva-accent-contrast"
                            >
                              {authBusy ? 'Signing in…' : 'Sign In'}
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-4 text-center">
                  <div className="rounded-2xl border border-tva-accent/40 bg-tva-panel p-4">
                    <CheckCircle2
                      className="mx-auto mb-1.5 h-6 w-6 text-tva-accent"
                      aria-hidden="true"
                    />
                    <p className="tva-label text-tva-accent">Code Verified</p>
                    <p className="mt-1 font-display text-lg font-bold">{verifiedBatch.batchName}</p>
                  </div>

                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    className="w-full rounded-xl bg-tva-accent px-4 py-2.5 text-sm font-semibold text-tva-accent-contrast hover:opacity-90"
                  >
                    Continue with Google Sign-In
                  </button>

                  <div className="flex items-center justify-center gap-3 text-xs text-tva-muted">
                    <button
                      type="button"
                      onClick={() => setAuthMode(authMode === 'email_signup' ? 'google' : 'email_signup')}
                      className="underline hover:text-tva-accent"
                    >
                      Register with Email
                    </button>
                    <span>·</span>
                    <button
                      type="button"
                      onClick={() => setAuthMode(authMode === 'email_login' ? 'google' : 'email_login')}
                      className="underline hover:text-tva-accent"
                    >
                      Login with Email
                    </button>
                  </div>

                  {(authMode === 'email_signup' || authMode === 'email_login') && (
                    <form onSubmit={handleEmailAuth} className="space-y-2.5 rounded-2xl border border-tva-border bg-tva-panel/60 p-4 text-left">
                      {authMode === 'email_signup' && (
                        <input
                          type="text"
                          required
                          value={fullNameInput}
                          onChange={(e) => setFullNameInput(e.target.value)}
                          placeholder="Full name"
                          className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
                        />
                      )}
                      <input
                        type="email"
                        required
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        placeholder="Email address"
                        className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
                      />
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={passwordInput}
                        onChange={(e) => setPasswordInput(e.target.value)}
                        placeholder="Password (min 8 chars)"
                        className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-xs text-tva-text"
                      />
                      <button
                        type="submit"
                        disabled={authBusy}
                        className="w-full rounded-xl bg-tva-accent py-2 text-xs font-semibold text-tva-accent-contrast"
                      >
                        {authBusy
                          ? 'Please wait…'
                          : authMode === 'email_signup'
                          ? 'Create Account & Verify Email'
                          : 'Sign In'}
                      </button>
                    </form>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setVerifiedBatch(null);
                      localStorage.removeItem(PENDING_BATCH_STORAGE_KEY);
                      sessionStorage.removeItem(PENDING_BATCH_STORAGE_KEY);
                    }}
                    className="text-xs text-tva-muted underline hover:text-tva-text"
                  >
                    Use a different batch code
                  </button>
                </div>
              )}
            </div>
          )}

        {/* STEP 3: CONSENT & GEOLOCATION */}
        {configured &&
          !loadingStudent &&
          student &&
          student.status === 'active' &&
          !isSuspended &&
          (!student.consent_at || !locationVerifiedThisLogin) && (
            <div className="tva-glass rounded-3xl p-6 sm:p-8">
              <div className="mb-4 text-center">
                <MapPin className="mx-auto mb-2 h-8 w-8 text-tva-accent" aria-hidden="true" />
                <p className="tva-label text-tva-accent">Security &amp; Privacy Check</p>
                <h1 className="mt-1 font-display text-2xl font-bold uppercase">
                  {isFirstConsent ? 'Consent & Location' : 'Login Location Check'}
                </h1>
              </div>

              <div className="space-y-2 rounded-2xl border border-tva-border bg-tva-panel p-4 text-xs leading-relaxed text-tva-muted">
                <p>
                  <strong className="text-tva-text">Why:</strong> Approximate location is checked at
                  login to verify batch students and prevent account sharing.
                </p>
                <p>
                  <strong className="text-tva-text">What is stored:</strong> Coordinates rounded to
                  2 decimal places (~1 km) with a login timestamp.
                </p>
                <p>
                  <strong className="text-tva-text">Who can see it:</strong> Only the Academy Owner.
                  Uploaders and other students cannot.
                </p>
                <p>
                  <strong className="text-tva-text">Retention:</strong> Automatically deleted after
                  30 days.
                </p>
              </div>

              {isFirstConsent && (
                <div className="mt-4 space-y-2.5">
                  <label className="flex cursor-pointer items-start gap-2.5 text-xs text-tva-text">
                    <input
                      type="checkbox"
                      checked={agreeLocation}
                      onChange={(e) => setAgreeLocation(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-tva-accent"
                    />
                    <span>I agree to share my approximate location at login.</span>
                  </label>
                  <label className="flex cursor-pointer items-start gap-2.5 text-xs text-tva-text">
                    <input
                      type="checkbox"
                      checked={agreeAge}
                      onChange={(e) => setAgreeAge(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-tva-accent"
                    />
                    <span>I am 18 or older, or my parent or guardian has consented.</span>
                  </label>
                </div>
              )}

              {locError && (
                <div
                  role="alert"
                  className="mt-4 rounded-xl border border-red-400/40 bg-red-950/30 p-3.5 text-xs text-red-200"
                >
                  <p className="font-semibold">{locError}</p>
                  {locDenied && (
                    <ol className="mt-2 list-decimal space-y-1 pl-4 text-[11px] text-red-100">
                      <li>Click the lock / site-settings icon in your browser address bar.</li>
                      <li>Set <strong>Location</strong> to <strong>Allow</strong>.</li>
                      <li>Click <strong>Retry Location Check</strong> below.</li>
                    </ol>
                  )}
                </div>
              )}

              <div className="mt-5 flex flex-col gap-2.5">
                <button
                  type="button"
                  disabled={savingLocation}
                  onClick={handleRequestLocation}
                  className="w-full rounded-xl bg-tva-accent px-4 py-2.5 text-sm font-semibold text-tva-accent-contrast hover:opacity-90 disabled:opacity-50"
                >
                  {savingLocation
                    ? 'Verifying Location…'
                    : locDenied
                    ? 'Retry Location Check'
                    : 'Share Location & Continue'}
                </button>
                <button
                  type="button"
                  onClick={signOut}
                  className="text-xs text-tva-muted underline hover:text-tva-text"
                >
                  Sign Out
                </button>
              </div>
            </div>
          )}

        {/* STEP 4: FIRST-ENTRY THEME PICKER */}
        {configured &&
          !loadingStudent &&
          student &&
          student.status === 'active' &&
          !isSuspended &&
          student.consent_at &&
          locationVerifiedThisLogin &&
          needsThemePicker && (
            <div className="tva-glass rounded-3xl p-6 sm:p-8">
              <div className="mb-5 text-center">
                <Palette className="mx-auto mb-2 h-8 w-8 text-tva-accent" aria-hidden="true" />
                <p className="tva-label text-tva-accent">First Entry</p>
                <h1 className="mt-1 font-display text-2xl font-bold uppercase">
                  Choose Your Theme
                </h1>
                <p className="mt-1 text-xs text-tva-muted">
                  You can change this anytime in Settings.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {(['mix', 'army', 'navy', 'airforce'] as TvaTheme[]).map((id) => {
                  const item = THEME_PALETTES[id][mode];
                  const selected = theme === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => saveThemeToProfile(id, mode)}
                      className={`rounded-2xl border p-3.5 text-left transition-all ${
                        selected
                          ? 'border-tva-accent bg-tva-panel ring-1 ring-tva-accent'
                          : 'border-tva-border bg-tva-panel/60 hover:border-tva-accent/60'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="h-4 w-4 rounded-full border border-current/20"
                          style={{ backgroundColor: item.accent }}
                        />
                        <span className="text-sm font-semibold">{item.shortLabel}</span>
                      </div>
                      <p className="mt-1 text-[11px] text-tva-muted">{item.label}</p>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={async () => {
                  await saveThemeToProfile(theme, mode);
                  completeThemePicker();
                  navigate('/candidate/dashboard', { replace: true });
                }}
                className="mt-5 w-full rounded-xl bg-tva-accent px-4 py-2.5 text-sm font-semibold text-tva-accent-contrast hover:opacity-90"
              >
                Enter Candidate Portal
              </button>
            </div>
          )}
      </main>

      <footer className="text-center text-xs text-tva-muted">
        Trisha Victory Academy · Prepare With Purpose
      </footer>
    </div>
  );
};
