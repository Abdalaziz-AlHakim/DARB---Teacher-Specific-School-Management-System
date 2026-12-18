import { useEffect, useState } from 'react';
import { ShieldCheck, X, CheckCircle2 } from 'lucide-react';
import { apiRequest, ApiError } from '../api/client';

export const PRESET_MCQ_QUESTIONS = [
  {
    question: 'Which city is your primary DARB school campus located in?',
    options: ['Cairo', 'Alexandria', 'Giza', 'Luxor'],
  },
  {
    question: 'Which school subject do you enjoy studying most?',
    options: ['Mathematics', 'Physics & Sciences', 'Literature', 'Computer Science'],
  },
  {
    question: 'What is your preferred study time of day?',
    options: ['Early Morning', 'Afternoon', 'Evening', 'Late Night'],
  },
];

export const PRESET_TF_QUESTIONS = [
  'The regular DARB school week runs from Sunday through Thursday.',
  'I prefer studying with handwritten notes over digital flashcards.',
  'I have attended a school science or math competition before.',
];

interface SecurityQuestionsStatus {
  configured: boolean;
  mcqQuestion?: string;
  mcqOptions?: string[];
  tfQuestion?: string;
  updatedAt?: string;
}

export function AccountSecurityModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<SecurityQuestionsStatus | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');

  const [mcqQuestion, setMcqQuestion] = useState(PRESET_MCQ_QUESTIONS[0].question);
  const [mcqOptions, setMcqOptions] = useState<string[]>([...PRESET_MCQ_QUESTIONS[0].options]);
  const [mcqAnswer, setMcqAnswer] = useState(PRESET_MCQ_QUESTIONS[0].options[0]);
  const [tfQuestion, setTfQuestion] = useState(PRESET_TF_QUESTIONS[0]);
  const [tfAnswer, setTfAnswer] = useState<'true' | 'false'>('true');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError(null);
    setSuccess(null);
    setCurrentPassword('');
    void apiRequest<SecurityQuestionsStatus>('/api/auth/security-questions')
      .then((res) => {
        setStatus(res.data);
        if (res.data.configured && res.data.mcqQuestion && res.data.mcqOptions?.length === 4 && res.data.tfQuestion) {
          setMcqQuestion(res.data.mcqQuestion);
          setMcqOptions(res.data.mcqOptions);
          setMcqAnswer(res.data.mcqOptions[0]);
          setTfQuestion(res.data.tfQuestion);
        }
      })
      .catch(() => {
        setStatus({ configured: false });
      })
      .finally(() => setLoading(false));
  }, [open]);

  if (!open) return null;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const cleanedOpts = mcqOptions.map((o) => o.trim());
    if (cleanedOpts.some((o) => o.length === 0)) {
      setError('All 4 MCQ options must be non-empty.');
      return;
    }
    if (!cleanedOpts.map((o) => o.toLowerCase()).includes(mcqAnswer.trim().toLowerCase())) {
      setError('Please select one of the 4 MCQ options as the correct answer.');
      return;
    }

    setSaving(true);
    try {
      await apiRequest('/api/auth/security-questions', {
        method: 'PUT',
        body: {
          currentPassword,
          mcqQuestion: mcqQuestion.trim(),
          mcqOptions: cleanedOpts,
          mcqAnswer: mcqAnswer.trim(),
          tfQuestion: tfQuestion.trim(),
          tfAnswer,
        },
      });
      setSuccess('Security questions updated and hashed securely.');
      setCurrentPassword('');
      setStatus({
        configured: true,
        mcqQuestion: mcqQuestion.trim(),
        mcqOptions: cleanedOpts,
        tfQuestion: tfQuestion.trim(),
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update security questions.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Account Security Questions"
    >
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-teal-700" />
              Account Security Questions
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Used to verify your identity during remote password reset requests. Answers are stored hashed with bcrypt.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close security modal"
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {loading ? (
          <p className="text-xs text-slate-500">Loading security settings...</p>
        ) : (
          <form onSubmit={handleSave} className="space-y-4 text-xs">
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex items-center justify-between">
              <span className="font-medium text-slate-700">Verification Status</span>
              <span
                className={`rounded-full px-2.5 py-0.5 font-semibold ${
                  status?.configured
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                }`}
              >
                {status?.configured ? 'Configured (2/2 Questions)' : 'Not Configured'}
              </span>
            </div>

            {error && (
              <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800">
                {error}
              </div>
            )}
            {success && (
              <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-800 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                {success}
              </div>
            )}

            {/* Question 1: MCQ */}
            <div className="rounded-xl border border-slate-200 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900">Question 1 (Multiple Choice)</span>
                <select
                  aria-label="Choose preset MCQ"
                  onChange={(e) => {
                    const preset = PRESET_MCQ_QUESTIONS[Number(e.target.value)];
                    if (preset) {
                      setMcqQuestion(preset.question);
                      setMcqOptions([...preset.options]);
                      setMcqAnswer(preset.options[0]);
                    }
                  }}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px]"
                >
                  <option value="">Load preset...</option>
                  {PRESET_MCQ_QUESTIONS.map((_, idx) => (
                    <option key={idx} value={idx}>
                      Preset {idx + 1}
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                required
                value={mcqQuestion}
                onChange={(e) => setMcqQuestion(e.target.value)}
                placeholder="Write or edit your MCQ security question..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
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
                      const prevOpt = next[idx];
                      next[idx] = e.target.value;
                      setMcqOptions(next);
                      if (mcqAnswer === prevOpt) setMcqAnswer(e.target.value);
                    }}
                    placeholder={`Option ${idx + 1}`}
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5"
                  />
                ))}
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Correct Option</label>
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

            {/* Question 2: True / False */}
            <div className="rounded-xl border border-slate-200 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900">Question 2 (True / False)</span>
                <select
                  aria-label="Choose preset True/False"
                  onChange={(e) => {
                    const preset = PRESET_TF_QUESTIONS[Number(e.target.value)];
                    if (preset) setTfQuestion(preset);
                  }}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px]"
                >
                  <option value="">Load preset...</option>
                  {PRESET_TF_QUESTIONS.map((_, idx) => (
                    <option key={idx} value={idx}>
                      Preset {idx + 1}
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                required
                value={tfQuestion}
                onChange={(e) => setTfQuestion(e.target.value)}
                placeholder="Write a personal True/False statement..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
              <div className="flex gap-3">
                {(['true', 'false'] as const).map((val) => (
                  <label key={val} className="inline-flex items-center gap-1.5 font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="radio"
                      name="sec-tf-answer"
                      checked={tfAnswer === val}
                      onChange={() => setTfAnswer(val)}
                      className="accent-teal-700"
                    />
                    {val === 'true' ? 'True' : 'False'}
                  </label>
                ))}
              </div>
            </div>

            {/* Step-up current password */}
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Confirm Your Current Password
              </label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter your current password to save changes"
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Security Questions'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
