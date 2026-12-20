import React, { useEffect, useState } from 'react';
import { KeyRound, Shield } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../auth/AuthContext';

export const OwnerSettingsPage: React.FC = () => {
  const { user, refreshStaff } = useAuth();

  const [newEmail, setNewEmail] = useState(user?.email ?? '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authStatus, setAuthStatus] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [maxDevices, setMaxDevices] = useState(2);
  const [alertEmail, setAlertEmail] = useState('');
  const [settingsStatus, setSettingsStatus] = useState<string | null>(null);

  useEffect(() => {
    setNewEmail(user?.email ?? '');
    if (!supabase) return;
    supabase
      .from('academy_settings')
      .select('key, value_json')
      .in('key', ['max_devices_per_student', 'owner_alert_email'])
      .then(({ data }) => {
        (data ?? []).forEach((row: { key: string; value_json: unknown }) => {
          if (row.key === 'max_devices_per_student') setMaxDevices(Number(row.value_json) || 2);
          if (row.key === 'owner_alert_email') setAlertEmail(String(row.value_json ?? ''));
        });
      });
  }, [user]);

  const handleUpdateCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !user) return;
    setAuthError(null);
    setAuthStatus(null);

    if (newPassword && newPassword.length < 8) {
      setAuthError('Password must be at least 8 characters.');
      return;
    }
    if (newPassword && newPassword !== confirmPassword) {
      setAuthError('Passwords do not match.');
      return;
    }

    const updates: { email?: string; password?: string } = {};
    const trimmedEmail = newEmail.trim().toLowerCase();
    if (trimmedEmail && trimmedEmail !== user.email?.toLowerCase()) {
      updates.email = trimmedEmail;
    }
    if (newPassword) {
      updates.password = newPassword;
    }

    if (Object.keys(updates).length === 0) {
      setAuthError('No changes entered.');
      return;
    }

    const { error } = await supabase.auth.updateUser(updates);
    if (error) {
      setAuthError(error.message);
      return;
    }

    if (updates.email) {
      await supabase.from('staff').update({ email: updates.email }).eq('user_id', user.id);
      await refreshStaff();
    }

    await supabase.from('audit_log').insert({
      actor_id: user.id,
      actor_role: 'owner',
      action: 'owner_credentials_updated',
      target_type: 'staff',
      target_id: user.id,
      details: { emailChanged: Boolean(updates.email), passwordChanged: Boolean(updates.password) },
    });

    setNewPassword('');
    setConfirmPassword('');
    setAuthStatus(
      updates.email
        ? 'Updated! If email confirmation is enabled in Supabase, confirm both old and new email links.'
        : 'Password updated successfully.'
    );
  };

  const handleSaveSecuritySettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setSettingsStatus(null);
    await Promise.all([
      supabase.from('academy_settings').upsert({
        key: 'max_devices_per_student',
        value_json: maxDevices,
      }),
      supabase.from('academy_settings').upsert({
        key: 'owner_alert_email',
        value_json: alertEmail.trim(),
      }),
    ]);
    setSettingsStatus('Security settings saved.');
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="tva-label text-tva-accent">Owner Only</p>
        <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">
          Owner Settings &amp; Credentials
        </h1>
        <div className="mt-2 h-0.5 w-16 bg-tva-accent" aria-hidden="true" />
      </div>

      {/* Change Owner Email & Password */}
      <form onSubmit={handleUpdateCredentials} className="tva-glass space-y-4 rounded-2xl p-5 text-xs">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold">
          <KeyRound className="h-4 w-4 text-tva-accent" aria-hidden="true" />
          <span>Change Owner Email &amp; Password</span>
        </h2>

        {authError && (
          <div role="alert" className="rounded-xl border border-red-400/40 bg-red-950/30 p-3 text-red-200">
            {authError}
          </div>
        )}
        {authStatus && (
          <div role="status" className="rounded-xl border border-tva-accent/40 bg-tva-panel p-3 text-tva-accent">
            {authStatus}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="tva-label mb-1 block text-tva-muted">Owner Login Email</label>
            <input
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
            />
          </div>
          <div>
            <label className="tva-label mb-1 block text-tva-muted">New Password (Optional)</label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Leave blank to keep current"
              className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
            />
          </div>
          <div>
            <label className="tva-label mb-1 block text-tva-muted">Confirm New Password</label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repeat new password"
              className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
            />
          </div>
        </div>

        <button
          type="submit"
          className="rounded-xl bg-tva-accent px-5 py-2 font-semibold text-tva-accent-contrast"
        >
          Update Owner Credentials
        </button>
      </form>

      {/* Device & Email Security Settings */}
      <form onSubmit={handleSaveSecuritySettings} className="tva-glass space-y-4 rounded-2xl p-5 text-xs">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold">
          <Shield className="h-4 w-4 text-tva-accent" aria-hidden="true" />
          <span>Device Limits &amp; Alert Email</span>
        </h2>

        {settingsStatus && (
          <p className="text-tva-accent">{settingsStatus}</p>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="tva-label mb-1 block text-tva-muted">
              Max Concurrent Devices Per Student
            </label>
            <input
              type="number"
              min={1}
              max={10}
              value={maxDevices}
              onChange={(e) => setMaxDevices(Number(e.target.value))}
              className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
            />
          </div>
          <div>
            <label className="tva-label mb-1 block text-tva-muted">
              Owner Alert Email (also set OWNER_ALERT_EMAIL secret)
            </label>
            <input
              type="email"
              value={alertEmail}
              onChange={(e) => setAlertEmail(e.target.value)}
              placeholder="academytrishavictory@gmail.com"
              className="w-full rounded-xl border border-tva-border bg-tva-panel px-3 py-2 text-tva-text"
            />
          </div>
        </div>

        <button
          type="submit"
          className="rounded-xl bg-tva-accent px-5 py-2 font-semibold text-tva-accent-contrast"
        >
          Save Security Settings
        </button>
      </form>
    </div>
  );
};
