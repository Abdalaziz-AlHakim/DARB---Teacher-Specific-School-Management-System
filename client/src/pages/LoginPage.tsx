import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { LoginSchema, type LoginInput } from '@shared/auth';
import { Lock, LogIn, Moon, Sun, Accessibility, HelpCircle, X, Eye, EyeOff, Copy, Check, ShieldCheck } from 'lucide-react';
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

  // 2-Step Remote Password Reset Modal state
  const [resetOpen, setResetOpen] = useState(false);
  const [resetStep, setResetStep] = useState<'lookup' | 'verify' | 'done'>('lookup');
  const [resetUsername, setResetUsername] = useState('');
  const [resetStudentCode, setResetStudentCode] = useState('');
  const [resetQuestions, setResetQuestions] = useState<{
    username: string;
    mcqQuestion: string;
    mcqOptions: string[];
    tfQuestion: string;
  } | null>(null);
  const [resetMcqAnswer, setResetMcqAnswer] = useState('');
  const [resetTfAnswer, setResetTfAnswer] = useState<'true' | 'false'>('true');
  const [resetRequestCode, setResetRequestCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetFeedback, setResetFeedback] = useState<string | null>(null);

  function closeResetModal() {
    setResetOpen(false);
    setResetStep('lookup');
    setResetUsername('');
    setResetStudentCode('');
    setResetQuestions(null);
    setResetMcqAnswer('');
    setResetTfAnswer('true');
    setResetRequestCode(null);
    setCopiedCode(false);
    setResetError(null);
    setResetFeedback(null);
  }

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

  async function handleResetLookup() {
    if (resetUsername.trim().length < 2) {
      setResetError('Please enter your username.');
      return;
    }
    setResetBusy(true);
    setResetError(null);
    setResetFeedback(null);
    try {
      const res = await apiRequest<{
        configured: boolean;
        message?: string;
        username?: string;
        mcqQuestion?: string;
        mcqOptions?: string[];
        tfQuestion?: string;
      }>('/api/auth/password-reset/lookup', {
        method: 'POST',
        body: {
          username: resetUsername.trim(),
          ...(resetStudentCode.trim() ? { studentCode: resetStudentCode.trim() } : {}),
        },
        skipAuthRetry: true,
      });
      if (!res.data.configured) {
        setResetError(
          res.data.message ??
            'Security questions are not configured for this account. Please contact the School Admin in person.',
        );
        return;
      }
      setResetQuestions({
        username: res.data.username!,
        mcqQuestion: res.data.mcqQuestion!,
        mcqOptions: res.data.mcqOptions ?? [],
        tfQuestion: res.data.tfQuestion!,
      });
      setResetMcqAnswer(res.data.mcqOptions?.[0] ?? '');
      setResetTfAnswer('true');
      setResetStep('verify');
    } catch (err) {
      setResetError(err instanceof ApiError ? err.message : 'Unable to verify account right now.');
    } finally {
      setResetBusy(false);
    }
  }

  async function handleResetVerify() {
    if (!resetQuestions || !resetMcqAnswer) {
      setResetError('Please answer both security questions.');
      return;
    }
    setResetBusy(true);
    setResetError(null);
    try {
      const res = await apiRequest<{ requestCode: string; message: string }>(
        '/api/auth/password-reset/verify',
        {
          method: 'POST',
          body: {
            username: resetQuestions.username,
            ...(resetStudentCode.trim() ? { studentCode: resetStudentCode.trim() } : {}),
            mcqAnswer: resetMcqAnswer,
            tfAnswer: resetTfAnswer,
          },
          skipAuthRetry: true,
        },
      );
      setResetRequestCode(res.data.requestCode);
      setResetFeedback(res.data.message);
      setResetStep('done');
    } catch (err) {
      setResetError(err instanceof ApiError ? err.message : 'Verification failed.');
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

      {/* 2-Step Remote Password Reset Request Modal */}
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
                <h2 id="reset-req-title" className="text-base font-bold text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck className="h-5 w-5 text-teal-700" />
                  Verified Password Reset Request
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {resetStep === 'lookup'
                    ? 'Step 1 of 2: Enter your username to load your 2 security questions.'
                    : resetStep === 'verify'
                    ? 'Step 2 of 2: Answer both security questions to generate your Admin verification code.'
                    : 'Identity verified! Share your unique reference code with the School Admin.'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={closeResetModal}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {resetError && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                {resetError}
              </div>
            )}

            {resetStep === 'lookup' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Username</label>
                  <input
                    type="text"
                    value={resetUsername}
                    onChange={(e) => setResetUsername(e.target.value)}
                    placeholder="e.g. student_001 or teacher_01"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Student Code <span className="text-slate-400 font-normal">(optional, for students)</span>
                  </label>
                  <input
                    type="text"
                    value={resetStudentCode}
                    onChange={(e) => setResetStudentCode(e.target.value)}
                    placeholder="e.g. STU-2026-001"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={closeResetModal}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={resetBusy}
                    onClick={() => void handleResetLookup()}
                    className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                  >
                    {resetBusy ? 'Looking up...' : 'Continue to Questions'}
                  </button>
                </div>
              </div>
            )}

            {resetStep === 'verify' && resetQuestions && (
              <div className="space-y-4 text-xs">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                  <p className="font-bold text-slate-900">1. {resetQuestions.mcqQuestion}</p>
                  <div className="grid grid-cols-2 gap-2">
                    {resetQuestions.mcqOptions.map((opt) => (
                      <label
                        key={opt}
                        className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 cursor-pointer ${
                          resetMcqAnswer === opt
                            ? 'border-teal-700 bg-teal-50 text-teal-900 font-semibold'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        <input
                          type="radio"
                          name="reset-mcq"
                          checked={resetMcqAnswer === opt}
                          onChange={() => setResetMcqAnswer(opt)}
                          className="accent-teal-700"
                        />
                        {opt}
                      </label>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                  <p className="font-bold text-slate-900">2. True or False: {resetQuestions.tfQuestion}</p>
                  <div className="flex gap-3">
                    {(['true', 'false'] as const).map((val) => (
                      <label
                        key={val}
                        className={`flex-1 flex items-center justify-center gap-2 rounded-lg border px-3 py-2 cursor-pointer font-semibold ${
                          resetTfAnswer === val
                            ? 'border-teal-700 bg-teal-50 text-teal-900'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        <input
                          type="radio"
                          name="reset-tf"
                          checked={resetTfAnswer === val}
                          onChange={() => setResetTfAnswer(val)}
                          className="accent-teal-700"
                        />
                        {val === 'true' ? 'True' : 'False'}
                      </label>
                    ))}
                  </div>
                </div>

                <div className="flex justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setResetStep('lookup');
                      setResetError(null);
                    }}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 cursor-pointer"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={resetBusy}
                    onClick={() => void handleResetVerify()}
                    className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                  >
                    {resetBusy ? 'Verifying...' : 'Verify & Submit Request'}
                  </button>
                </div>
              </div>
            )}

            {resetStep === 'done' && resetRequestCode && (
              <div className="space-y-4">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center space-y-2">
                  <p className="text-xs font-semibold text-emerald-900">Your Unique Reset Reference Code</p>
                  <p className="text-2xl font-mono font-extrabold tracking-wider text-slate-900">
                    {resetRequestCode}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(resetRequestCode);
                      setCopiedCode(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                  >
                    {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedCode ? 'Copied Code' : 'Copy Reference Code'}
                  </button>
                </div>
                {resetFeedback && <p className="text-xs text-slate-600 text-center">{resetFeedback}</p>}
                <button
                  type="button"
                  onClick={closeResetModal}
                  className="w-full rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  Done
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <AccessibilityDrawer open={a11yOpen} onClose={() => setA11yOpen(false)} />
    </main>
  );
}
