import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { LoginSchema, type LoginInput } from '@shared/auth';
import { Lock, LogIn, Moon, Sun, Accessibility, HelpCircle, X, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { apiRequest, ApiError } from '../api/client';
import { useThemeAccessibility } from '../context/ThemeAccessibilityContext';
import { AccessibilityDrawer } from '../components/AccessibilityDrawer';

const DEMO_ACCOUNTS = [
  { label: 'Admin', username: 'admin' },
  { label: 'Head Teacher (Math)', username: 'head_math' },
  { label: 'Teacher 01', username: 'teacher_01' },
  { label: 'Student 001', username: 'student_001' },
];

export function LoginPage() {
  const { login } = useAuth();
  const { theme, toggleTheme } = useThemeAccessibility();
  const [serverError, setServerError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [a11yOpen, setA11yOpen] = useState(false);

  // Remote password reset request modal state
  const [resetOpen, setResetOpen] = useState(false);
  const [resetUsername, setResetUsername] = useState('');
  const [resetNote, setResetNote] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetFeedback, setResetFeedback] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(LoginSchema),
    mode: 'onChange',
    defaultValues: { username: '', password: '' },
  });

  const onSubmit = async (values: LoginInput) => {
    setServerError(null);
    try {
      await login(values.username, values.password);
    } catch (err) {
      setServerError(
        err instanceof ApiError
          ? `${err.message} (Ref: ${err.requestId})`
          : 'Unable to reach server. Please retry.',
      );
    }
  };

  async function handleResetRequestSubmit() {
    if (resetUsername.trim().length < 2 || resetNote.trim().length < 3) {
      setResetFeedback('Please enter both your username and a verification note (e.g. student code or phone).');
      return;
    }
    setResetBusy(true);
    setResetFeedback(null);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/password-reset-requests', {
        method: 'POST',
        body: { username: resetUsername.trim(), verificationNote: resetNote.trim() },
        skipAuthRetry: true,
      });
      setResetFeedback(res.data.message);
      setResetUsername('');
      setResetNote('');
    } catch (err) {
      setResetFeedback(err instanceof ApiError ? err.message : 'Unable to submit request right now.');
    } finally {
      setResetBusy(false);
    }
  }

  return (
    <main className="min-h-screen grid lg:grid-cols-2 bg-slate-50">
      {/* Left Brand Showcase Panel (Obsidian Navy #0B1220 + Deep Teal #1E5F6B + Terracotta Gold #D97724) */}
      <section
        aria-label="DARB Brand Overview"
        className="hidden lg:flex flex-col justify-between p-12 text-white relative overflow-hidden"
        style={{
          backgroundColor: '#0B1220',
          backgroundImage:
            'radial-gradient(circle at 85% 15%, rgba(30, 95, 107, 0.45), transparent 55%), radial-gradient(circle at 15% 85%, rgba(217, 119, 36, 0.18), transparent 50%)',
        }}
      >
        <div />

        <div className="max-w-xl space-y-8">
          <img
            src="/DARB-icon.png"
            alt="DARB emblem"
            className="h-32 w-32 rounded-2xl border border-amber-500/30 shadow-xl object-cover"
          />
          <h2 className="text-5xl font-bold leading-tight tracking-tight text-white">
            Transparent daily attendance, clear student progress, and accountable support.
          </h2>
          <p className="text-lg text-slate-300 leading-relaxed">
            Built for Egyptian &amp; regional school governance (Sunday–Thursday timetable, 30-student
            sections, explainable support rules, and PII-stripped AI drafting).
          </p>
          <div className="grid grid-cols-3 gap-3.5 pt-2">
            <div className="rounded-xl border border-white/10 bg-white/5 p-4">
              <p className="text-base font-bold text-amber-400">Sun – Thu</p>
              <p className="text-sm text-slate-300 mt-1">8-Period Grid</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-4">
              <p className="text-base font-bold text-teal-300">WCAG 2.2 AA</p>
              <p className="text-sm text-slate-300 mt-1">5 A11y Profiles</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-4">
              <p className="text-base font-bold text-emerald-300">Zero PII</p>
              <p className="text-sm text-slate-300 mt-1">Groq AI Assist</p>
            </div>
          </div>
        </div>

        <p className="text-base text-slate-400">
          Centralized Admin credential custody · Append-only transactional audit trail
        </p>
      </section>

      {/* Right Sign-In Column */}
      <section className="flex flex-col justify-between p-6 sm:p-10">
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            {theme === 'dark' ? 'Light' : 'Dark'}
          </button>
          <button
            type="button"
            onClick={() => setA11yOpen(true)}
            aria-label="Accessibility settings"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <Accessibility className="h-4 w-4 text-teal-700" />
            Accessibility
          </button>
        </div>

        <div className="mx-auto w-full max-w-lg rounded-2xl border border-slate-200 border-t-4 border-t-[#D97724] bg-white p-9 shadow-sm my-auto">
          <div className="text-center mb-6">
            <img
              src="/DARB-icon.png"
              alt="DARB emblem"
              className="mx-auto h-16 w-16 rounded-2xl border-2 border-[#D97724]/60 object-cover mb-4 shadow-sm"
            />
            <h1 className="text-4xl font-bold tracking-tight text-slate-900">Sign in to DARB</h1>
            <p className="mt-2.5 text-base font-medium text-teal-800">
              DARB — Every lesson logged, every learner seen, every step forward.
            </p>
            <div className="mx-auto mt-4 h-0.5 w-24 rounded-full bg-[#D97724]" aria-hidden="true" />
          </div>

          {serverError && (
            <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              {serverError}
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <div>
              <label htmlFor="username" className="block text-base font-semibold text-slate-700 mb-1.5">
                Username
              </label>
              <input
                id="username"
                type="text"
                autoComplete="username"
                {...register('username')}
                className="w-full rounded-xl border border-slate-300 px-4 py-3 text-lg"
                placeholder="e.g. teacher_01"
              />
              {errors.username && (
                <p role="alert" className="mt-1 text-sm text-rose-600">
                  {errors.username.message}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="password" className="block text-base font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  {...register('password')}
                  className="w-full rounded-xl border border-slate-300 ps-4 pe-12 py-3 text-lg"
                  placeholder="Enter your password"
                />
                <button
                  type="button"
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute inset-y-0 flex items-center px-3.5 text-slate-500 hover:text-slate-800"
                  style={{ insetInlineEnd: 0 }}
                >
                  {showPassword ? (
                    <EyeOff className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-5 w-5" aria-hidden="true" />
                  )}
                </button>
              </div>
              {errors.password && (
                <p role="alert" className="mt-1 text-sm text-rose-600">
                  {errors.password.message}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3.5 text-lg font-semibold text-white hover:bg-teal-800 disabled:opacity-50 transition-colors"
            >
              <LogIn className="h-5 w-5" />
              {isSubmitting ? 'Signing in...' : 'Sign in'}
            </button>
          </form>

          <div className="mt-5 text-center">
            <button
              type="button"
              onClick={() => {
                setResetOpen(true);
                setResetFeedback(null);
              }}
              className="inline-flex items-center gap-1.5 text-base font-medium text-teal-700 hover:underline"
            >
              <HelpCircle className="h-4 w-4" />
              Forgot Password? Request Admin Reset
            </button>
          </div>

          <div className="mt-6 border-t-2 border-[#D97724]/40 pt-5">
            <p className="text-sm font-medium text-slate-500 flex items-center gap-1.5 mb-3">
              <Lock className="h-4 w-4 text-[#D97724]" /> Demo Seed Accounts (Password: <code className="font-mono">Darb@2026!</code>)
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.username}
                  type="button"
                  onClick={() => {
                    setValue('username', acc.username, { shouldValidate: true });
                    setValue('password', 'Darb@2026!', { shouldValidate: true });
                  }}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-start text-base text-slate-700 hover:border-[#D97724] transition-colors"
                >
                  <span className="font-semibold block">{acc.label}</span>
                  <span className="text-sm font-mono text-slate-500">{acc.username}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div />
      </section>

      {/* Remote Password Reset Request Modal */}
      {resetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-req-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 id="reset-req-title" className="text-base font-bold text-slate-900">
                  Request Admin Password Reset
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  The School Administrator will verify your details and provide a one-time temporary password.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={() => setResetOpen(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {resetFeedback && (
              <div role="status" className="rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs text-teal-900">
                {resetFeedback}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Username</label>
                <input
                  type="text"
                  value={resetUsername}
                  onChange={(e) => setResetUsername(e.target.value)}
                  placeholder="e.g. student_001"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Verification Note (Student Code / Class / Phone)
                </label>
                <textarea
                  rows={2}
                  value={resetNote}
                  onChange={(e) => setResetNote(e.target.value)}
                  placeholder="e.g. STU-2026-001, Grade 10-A, call parent on 010..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetOpen(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700"
              >
                Close
              </button>
              <button
                type="button"
                disabled={resetBusy}
                onClick={() => void handleResetRequestSubmit()}
                className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {resetBusy ? 'Sending...' : 'Send Request to Admin'}
              </button>
            </div>
          </div>
        </div>
      )}

      <AccessibilityDrawer open={a11yOpen} onClose={() => setA11yOpen(false)} />
    </main>
  );
}
