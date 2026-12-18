import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { FileText, X, AlertCircle, CheckCircle2, Undo2, FolderPlus } from 'lucide-react';
import { apiRequest, ApiError } from '../api/client';

export interface FlagItem {
  studentId: number;
  studentCode: string;
  studentName: string;
  sectionId: number;
  sectionLabel: string;
  subjectName: string;
  departmentName?: string;
  ruleKey: 'absence_threshold' | 'low_score' | 'progress_decline';
  windowStart: string | null;
  windowEnd: string | null;
  threshold: number;
  observed: number;
  summary: string;
  evidence: Array<Record<string, unknown>>;
  disclaimer: string;
  activeCaseId: number | null;
  activeCaseStatus: string | null;
}

const RULE_TITLES: Record<FlagItem['ruleKey'], string> = {
  absence_threshold: 'Unexcused Absence Threshold',
  low_score: 'Low Published Score Average',
  progress_decline: 'Rolling Progress Decline',
};

export function FlagEvidenceDrawer({
  flag,
  onClose,
  onChanged,
  canAct = true,
}: {
  flag: FlagItem | null;
  onClose: () => void;
  onChanged: () => void;
  canAct?: boolean;
}) {
  const prefersReduced = useReducedMotion();
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSteps, setAiSteps] = useState<string[] | null>(null);
  const [aiTalkingPoints, setAiTalkingPoints] = useState<string[]>([]);
  const [aiFallback, setAiFallback] = useState(false);

  const [dismissReason, setDismissReason] = useState('');
  const [suppressUntil, setSuppressUntil] = useState('');
  const [dismissedId, setDismissedId] = useState<number | null>(null);
  const [caseReason, setCaseReason] = useState('');
  const [caseNextAction, setCaseNextAction] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleDraftAI() {
    if (!flag) return;
    setAiLoading(true);
    setActionError(null);
    try {
      const res = await apiRequest<{
        fallback: boolean;
        suggestedSteps: string[];
        parentTalkingPoints?: string[];
      }>('/api/ai/draft-action-plan', {
        method: 'POST',
        body: {
          studentId: flag.studentId,
          sectionId: flag.sectionId,
          ruleKey: flag.ruleKey,
        },
      });
      setAiSteps(res.data.suggestedSteps);
      setAiTalkingPoints(res.data.parentTalkingPoints ?? []);
      setAiFallback(res.data.fallback);
      if (!caseNextAction && res.data.suggestedSteps[0]) {
        setCaseNextAction(res.data.suggestedSteps[0]);
      }
    } catch (err) {
      setActionError(err instanceof ApiError ? `${err.message} (${err.requestId})` : 'AI draft failed');
    } finally {
      setAiLoading(false);
    }
  }

  async function handleDismiss() {
    if (!flag || dismissReason.trim().length < 5) {
      setActionError('Please enter a dismissal reason (at least 5 characters).');
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      const res = await apiRequest<{ id: number }>('/api/flag-dismissals', {
        method: 'POST',
        body: {
          studentId: flag.studentId,
          sectionId: flag.sectionId,
          ruleKey: flag.ruleKey,
          observedAtDismissal: flag.observed,
          suppressUntil: suppressUntil || null,
          reason: dismissReason.trim(),
        },
      });
      setDismissedId(res.data.id);
      setActionSuccess('Flag dismissed. You can undo this immediately below.');
      onChanged();
    } catch (err) {
      setActionError(err instanceof ApiError ? `${err.message} (${err.requestId})` : 'Dismiss failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleUndoDismiss() {
    if (!dismissedId) return;
    setBusy(true);
    setActionError(null);
    try {
      await apiRequest(`/api/flag-dismissals/${dismissedId}`, { method: 'DELETE' });
      setDismissedId(null);
      setActionSuccess('Dismissal undone — flag restored.');
      onChanged();
    } catch (err) {
      setActionError(err instanceof ApiError ? `${err.message} (${err.requestId})` : 'Undo failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateCase() {
    if (!flag) return;
    const reasonText = caseReason.trim() || flag.summary;
    setBusy(true);
    setActionError(null);
    try {
      await apiRequest('/api/cases', {
        method: 'POST',
        body: {
          studentId: flag.studentId,
          sectionId: flag.sectionId,
          source: 'flag',
          ruleKey: flag.ruleKey,
          reason: reasonText,
          nextAction: caseNextAction.trim() || null,
        },
      });
      setActionSuccess('Follow-up case created.');
      onChanged();
    } catch (err) {
      setActionError(err instanceof ApiError ? `${err.message} (${err.requestId})` : 'Could not create case');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AnimatePresence>
      {flag && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Why this flag appeared">
          <motion.div
            className="fixed inset-0 bg-slate-900/40"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReduced ? 0 : 0.18 }}
            onClick={onClose}
          />

          <motion.aside
            className="relative z-10 flex h-full w-full max-w-lg flex-col bg-white shadow-2xl border-s border-slate-200 overflow-y-auto"
            style={{ insetInlineEnd: 0 }}
            initial={prefersReduced ? { opacity: 1 } : { x: '100%', opacity: 0.8 }}
            animate={{ x: 0, opacity: 1 }}
            exit={prefersReduced ? { opacity: 0 } : { x: '100%', opacity: 0.8 }}
            transition={{ duration: prefersReduced ? 0 : 0.22, ease: 'easeOut' }}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 p-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
                  Why This Flag Appeared
                </p>
                <h2 className="mt-1 text-lg font-bold text-slate-900">{flag.studentName}</h2>
                <p className="text-xs text-slate-500">
                  {flag.studentCode} · {flag.subjectName} ({flag.sectionLabel})
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close evidence drawer"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-5 flex-1">
              {/* Non-Diagnosis Policy Disclaimer */}
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex gap-2">
                <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{flag.disclaimer}</span>
              </div>

              {/* Rule Summary Metrics */}
              <div className="grid grid-cols-3 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-center">
                <div>
                  <p className="text-[11px] font-medium text-slate-500">Rule</p>
                  <p className="text-xs font-semibold text-slate-900 mt-0.5">{RULE_TITLES[flag.ruleKey]}</p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-slate-500">Observed</p>
                  <p className="text-base font-bold text-rose-700 tabular-nums">{flag.observed}</p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-slate-500">Threshold</p>
                  <p className="text-base font-bold text-slate-900 tabular-nums">{flag.threshold}</p>
                </div>
              </div>

              <div className="text-xs text-slate-600">
                <p className="font-medium text-slate-800">{flag.summary}</p>
                {flag.windowStart && flag.windowEnd && (
                  <p className="mt-1">
                    Evaluation Window: <span className="font-mono">{flag.windowStart}</span> to{' '}
                    <span className="font-mono">{flag.windowEnd}</span>
                  </p>
                )}
              </div>

              {/* Underlying Evidence Table */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                  Underlying Evidence ({flag.evidence.length} records)
                </h3>
                <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200">
                  <table className="w-full text-xs text-start">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2 text-start font-medium">Date</th>
                        <th className="px-3 py-2 text-start font-medium">Detail</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {flag.evidence.map((ev, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-2 font-mono text-slate-700">
                            {String(ev.date ?? ev.assessmentDate ?? '—')}
                          </td>
                          <td className="px-3 py-2 text-slate-800">
                            {ev.periodNo !== undefined
                              ? `Period ${ev.periodNo} · ${ev.status}`
                              : `${ev.title}: ${ev.value}/${ev.maxScore} (${ev.percentage}%)`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Status Alerts */}
              {actionError && (
                <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  {actionError}
                </div>
              )}
              {actionSuccess && (
                <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    {actionSuccess}
                  </span>
                  {dismissedId && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleUndoDismiss()}
                      className="inline-flex items-center gap-1 font-semibold underline text-emerald-900"
                    >
                      <Undo2 className="h-3.5 w-3.5" /> Undo
                    </button>
                  )}
                </div>
              )}

              {canAct && (
                <>
                  {/* AI Assist Action Plan (PII-Stripped, zero decorative sparkles) */}
                  <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-teal-950 flex items-center gap-1.5">
                        <FileText className="h-4 w-4 text-teal-700" strokeWidth={1.75} />
                        PII-Stripped Action Plan Draft
                      </span>
                      <button
                        type="button"
                        disabled={aiLoading}
                        onClick={() => void handleDraftAI()}
                        className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 transition-colors"
                      >
                        {aiLoading ? 'Drafting...' : 'Draft Action Plan'}
                      </button>
                    </div>
                    {aiSteps && (
                      <div className="space-y-1.5 text-xs text-slate-800">
                        {aiFallback && (
                          <p className="text-[11px] text-amber-800">
                            External LLM unavailable — showing deterministic school playbook suggestions.
                          </p>
                        )}
                        <ul className="list-disc ps-5 space-y-1">
                          {aiSteps.map((step, idx) => (
                            <li key={idx}>{step}</li>
                          ))}
                        </ul>
                        {aiTalkingPoints.length > 0 && (
                          <div className="pt-2.5 mt-2 border-t border-teal-200/80 space-y-1.5">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-teal-900">
                              Parent / Guardian Talking Points (Editable · PII-Stripped)
                            </p>
                            {aiTalkingPoints.map((pt, idx) => (
                              <textarea
                                key={idx}
                                rows={2}
                                aria-label={`Parent talking point ${idx + 1}`}
                                value={pt}
                                onChange={(e) => {
                                  const next = [...aiTalkingPoints];
                                  next[idx] = e.target.value;
                                  setAiTalkingPoints(next);
                                }}
                                className="w-full rounded-lg border border-teal-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Create Follow-Up Case */}
                  <div className="rounded-xl border border-slate-200 p-4 space-y-2.5">
                    <h3 className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                      <FolderPlus className="h-4 w-4 text-indigo-600" />
                      Create Follow-Up Case
                    </h3>
                    {flag.activeCaseId ? (
                      <p className="text-xs text-slate-600">
                        Active case #{flag.activeCaseId} ({flag.activeCaseStatus}) already exists for this flag.
                      </p>
                    ) : (
                      <>
                        <input
                          type="text"
                          value={caseReason}
                          onChange={(e) => setCaseReason(e.target.value)}
                          placeholder={flag.summary}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        />
                        <input
                          type="text"
                          value={caseNextAction}
                          onChange={(e) => setCaseNextAction(e.target.value)}
                          placeholder="Next action step (optional)"
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleCreateCase()}
                          className="w-full rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                        >
                          Open Follow-Up Case
                        </button>
                      </>
                    )}
                  </div>

                  {/* Dismiss Flag */}
                  <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                    <h3 className="text-xs font-semibold text-slate-800">Dismiss Flag</h3>
                    <input
                      type="text"
                      value={dismissReason}
                      onChange={(e) => setDismissReason(e.target.value)}
                      placeholder="Reason for dismissing (min 5 chars)..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                    <div>
                      <label htmlFor="flag-snooze-until" className="block text-[11px] font-medium text-slate-500 mb-1">
                        Snooze until (optional)
                      </label>
                      <input
                        id="flag-snooze-until"
                        type="date"
                        value={suppressUntil}
                        onChange={(e) => setSuppressUntil(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs tabular-nums"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDismiss()}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                    >
                      Dismiss Flag
                    </button>
                  </div>
                </>
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
