import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { apiRequest, ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';

/**
 * Mandatory first-login password update screen when user.mustChangePassword === true.
 */
export function FirstLoginPasswordScreen({ onCompleted }: { onCompleted: () => void }) {
  const { user, logout } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 8) {
      setError('New private password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSaving(true);
    try {
      await apiRequest('/api/auth/complete-first-login-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      onCompleted();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update password.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm space-y-5">
        <div className="flex items-start gap-3">
          <img
            src="/DARB-icon.png"
            alt="DARB emblem"
            className="h-11 w-11 rounded-xl border border-slate-200 object-cover shrink-0"
          />
          <div>
            <h1 className="text-lg font-bold text-slate-900">Set Your Private Password</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Welcome, <strong>{user?.displayName}</strong>. You signed in with a temporary password and
              must choose a private password before continuing.
            </p>
          </div>
        </div>

        {error && (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Temporary Password
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              New Private Password (min 8 chars)
            </label>
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Confirm New Private Password
            </label>
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            <ShieldCheck className="h-4 w-4" />
            {saving ? 'Updating...' : 'Save Private Password & Continue'}
          </button>
        </form>

        <button
          type="button"
          onClick={() => void logout()}
          className="w-full text-center text-xs text-slate-500 hover:underline"
        >
          Sign out instead
        </button>
      </div>
    </main>
  );
}
