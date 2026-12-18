import { useState } from 'react';
import { ShieldAlert, Copy, Check, X, LogOut } from 'lucide-react';
import { apiRequest, ApiError } from '../api/client';

interface HandoverReceipt {
  username: string;
  displayName: string;
  temporaryPassword: string;
}

export function AdminHandoverModal({
  open,
  onClose,
  onSignOutAfterHandover,
}: {
  open: boolean;
  onClose: () => void;
  onSignOutAfterHandover: () => void;
}) {
  const [successorUsername, setSuccessorUsername] = useState('');
  const [successorDisplayName, setSuccessorDisplayName] = useState('');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [confirmRetire, setConfirmRetire] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<HandoverReceipt | null>(null);
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!confirmRetire) {
      setError('You must confirm that your current Admin account will be permanently retired.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest<{ successor: HandoverReceipt }>('/api/admin/handover', {
        method: 'POST',
        body: {
          currentPassword,
          successorUsername: successorUsername.trim(),
          successorDisplayName: successorDisplayName.trim(),
          temporaryPassword,
          confirmRetire: true,
        },
      });
      setReceipt(res.data.successor);
    } catch (err) {
      setError(err instanceof ApiError ? `${err.message} (${err.requestId})` : 'Admin handover failed');
    } finally {
      setBusy(false);
    }
  }

  function handleCopy() {
    if (!receipt) return;
    const text = `DARB School Admin Handover Credentials\nUsername: ${receipt.username}\nDisplay Name: ${receipt.displayName}\nTemporary Password: ${receipt.temporaryPassword}\n(You will be required to set a private password and 2 security questions on first login.)`;
    void navigator.clipboard?.writeText(text);
    setCopied(true);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Transfer Admin Role and Retire"
    >
      <div className="w-full max-w-lg rounded-2xl border border-rose-300 bg-white p-6 shadow-2xl space-y-4">
        {receipt ? (
          <>
            <div className="space-y-1">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                Handover Complete — One-Time Receipt
              </p>
              <h2 className="text-lg font-bold text-slate-900">Successor Admin Account Created</h2>
              <p className="text-xs text-slate-600">
                Your previous administrator account is now permanently retired and all sessions have been revoked. Copy
                the successor credentials below before signing out.
              </p>
            </div>

            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-1.5 text-xs font-mono">
              <p>
                <span className="text-slate-500">Username:</span>{' '}
                <strong className="text-slate-900">{receipt.username}</strong>
              </p>
              <p>
                <span className="text-slate-500">Display Name:</span>{' '}
                <strong className="text-slate-900">{receipt.displayName}</strong>
              </p>
              <p>
                <span className="text-slate-500">Temporary Password:</span>{' '}
                <strong className="text-slate-900">{receipt.temporaryPassword}</strong>
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
              >
                {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Copied Credentials' : 'Copy Credentials'}
              </button>
              <button
                type="button"
                onClick={onSignOutAfterHandover}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                I Have Copied Credentials — Sign Out
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <ShieldAlert className="h-5 w-5 text-rose-600" />
                  Transfer Admin Role &amp; Retire
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  DARB enforces a strict single-admin invariant. This atomic transaction creates the successor Admin and
                  permanently retires your current account.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close handover modal"
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {error && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {error}
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Successor Username</label>
                <input
                  type="text"
                  required
                  value={successorUsername}
                  onChange={(e) => setSuccessorUsername(e.target.value)}
                  placeholder="e.g. admin_2027"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Successor Display Name</label>
                <input
                  type="text"
                  required
                  value={successorDisplayName}
                  onChange={(e) => setSuccessorDisplayName(e.target.value)}
                  placeholder="e.g. Eng. Khaled Mansour"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Successor Temporary Password (min 8)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={temporaryPassword}
                  onChange={(e) => setTemporaryPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Your Current Admin Password</label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
            </div>

            <label className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50/80 p-3 text-xs text-rose-950 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmRetire}
                onChange={(e) => setConfirmRetire(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-rose-700"
              />
              <span>
                I understand that my current Admin account will be <strong>permanently disabled (retired)</strong> and
                cannot be re-enabled, and my active session will be revoked immediately.
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || !confirmRetire}
                className="rounded-lg bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Transferring...' : 'Transfer Admin Role & Retire'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
