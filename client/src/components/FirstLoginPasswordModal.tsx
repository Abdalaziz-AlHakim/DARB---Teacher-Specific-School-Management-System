import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { apiRequest, ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { PRESET_MCQ_QUESTIONS, PRESET_TF_QUESTIONS } from './AccountSecurityModal';

/**
 * Mandatory first-login password + 2-security-questions setup when user.mustChangePassword === true.
 */
export function FirstLoginPasswordScreen({ onCompleted }: { onCompleted: () => void }) {
  const { user, logout } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [mcqQuestion, setMcqQuestion] = useState(PRESET_MCQ_QUESTIONS[0].question);
  const [mcqOptions, setMcqOptions] = useState<string[]>([...PRESET_MCQ_QUESTIONS[0].options]);
  const [mcqAnswer, setMcqAnswer] = useState(PRESET_MCQ_QUESTIONS[0].options[0]);
  const [tfQuestion, setTfQuestion] = useState(PRESET_TF_QUESTIONS[0]);
  const [tfAnswer, setTfAnswer] = useState<'true' | 'false'>('true');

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
    const cleanedOpts = mcqOptions.map((o) => o.trim());
    if (cleanedOpts.some((o) => o.length === 0)) {
      setError('Please fill in all 4 MCQ options for Security Question 1.');
      return;
    }
    if (mcqQuestion.trim().length < 5 || tfQuestion.trim().length < 5) {
      setError('Please enter valid prompts for both security questions.');
      return;
    }

    setSaving(true);
    try {
      await apiRequest('/api/auth/complete-first-login-password', {
        method: 'POST',
        body: {
          currentPassword,
          newPassword,
          securityQuestions: {
            mcqQuestion: mcqQuestion.trim(),
            mcqOptions: cleanedOpts,
            mcqAnswer: mcqAnswer.trim(),
            tfQuestion: tfQuestion.trim(),
            tfAnswer,
          },
        },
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
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm space-y-5">
        <div className="flex items-start gap-3">
          <img
            src="/DARB-icon.png"
            alt="DARB emblem"
            className="h-11 w-11 rounded-xl border border-slate-200 object-cover shrink-0"
          />
          <div>
            <h1 className="text-lg font-bold text-slate-900">Set Your Private Password &amp; Security Questions</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Welcome, <strong>{user?.displayName}</strong>. Choose your private password and set 2 security
              questions to protect remote password resets before entering DARB.
            </p>
          </div>
        </div>

        {error && (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Temporary Password</label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">New Password (min 8)</label>
              <input
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Confirm Password</label>
              <input
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 text-xs">
            <p className="font-bold text-slate-900">Security Question 1 (Multiple Choice)</p>
            <input
              type="text"
              required
              value={mcqQuestion}
              onChange={(e) => setMcqQuestion(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
            <div className="grid grid-cols-2 gap-2">
              {mcqOptions.map((opt, idx) => (
                <input
                  key={idx}
                  type="text"
                  required
                  value={opt}
                  onChange={(e) => {
                    const next = [...mcqOptions];
                    const prev = next[idx];
                    next[idx] = e.target.value;
                    setMcqOptions(next);
                    if (mcqAnswer === prev) setMcqAnswer(e.target.value);
                  }}
                  placeholder={`Option ${idx + 1}`}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                />
              ))}
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Correct Answer</label>
              <select
                value={mcqAnswer}
                onChange={(e) => setMcqAnswer(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5"
              >
                {mcqOptions.map((opt, idx) => (
                  <option key={idx} value={opt}>
                    {opt || `Option ${idx + 1}`}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5 text-xs">
            <p className="font-bold text-slate-900">Security Question 2 (True / False)</p>
            <input
              type="text"
              required
              value={tfQuestion}
              onChange={(e) => setTfQuestion(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
            <div className="flex gap-4">
              {(['true', 'false'] as const).map((val) => (
                <label key={val} className="inline-flex items-center gap-1.5 font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="radio"
                    name="first-login-tf"
                    checked={tfAnswer === val}
                    onChange={() => setTfAnswer(val)}
                    className="accent-teal-700"
                  />
                  {val === 'true' ? 'True' : 'False'}
                </label>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
          >
            <ShieldCheck className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Password & Security Questions'}
          </button>
        </form>

        <button
          type="button"
          onClick={() => void logout()}
          className="w-full text-center text-xs text-slate-500 hover:underline cursor-pointer"
        >
          Sign out instead
        </button>
      </div>
    </main>
  );
}
