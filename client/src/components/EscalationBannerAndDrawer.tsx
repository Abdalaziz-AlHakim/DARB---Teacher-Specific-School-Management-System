import { useState } from 'react';
import { ShieldAlert, X, AlertOctagon, CheckCircle2 } from 'lucide-react';
import { apiRequest, ApiError } from '../api/client';

export interface EscalationAlertItem {
  tier: 'CLASS_DISMISSAL_REVIEW' | 'SCHOOL_EXPULSION_REVIEW';
  studentId: number;
  studentCode: string;
  studentName: string;
  sectionId: number | null;
  sectionLabel: string | null;
  subjectName: string | null;
  departmentName: string;
  totalActiveFlags: number;
  triggerReason: string;
  flags: Array<{
    ruleKey: string;
    sectionId: number;
    sectionLabel: string;
    subjectName: string;
    summary: string;
  }>;
}

export function EscalationBannerAndDrawer({
  escalations,
  role,
  onActionCompleted,
}: {
  escalations: EscalationAlertItem[];
  role: 'head_teacher' | 'admin';
  onActionCompleted: () => void;
}) {
  const [selected, setSelected] = useState<EscalationAlertItem | null>(null);
  const [action, setAction] = useState<'REMOVE_FROM_SECTION' | 'EXPEL_FROM_SCHOOL'>('REMOVE_FROM_SECTION');
  const [sectionId, setSectionId] = useState<number>(0);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!escalations || escalations.length === 0) return null;

  function openDrawer(alert: EscalationAlertItem) {
    setSelected(alert);
    setAction(
      role === 'admin' && alert.tier === 'SCHOOL_EXPULSION_REVIEW'
        ? 'EXPEL_FROM_SCHOOL'
        : 'REMOVE_FROM_SECTION',
    );
    setSectionId(alert.sectionId ?? alert.flags[0]?.sectionId ?? 0);
    setReason('');
    setError(null);
    setSuccess(null);
  }

  async function handleSubmitDecision() {
    if (!selected) return;
    if (reason.trim().length < 15) {
      setError('Formal disciplinary justification must be at least 15 characters.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/api/admin/students/${selected.studentId}/disciplinary-action`, {
        method: 'POST',
        body: {
          action,
          ...(action === 'REMOVE_FROM_SECTION' ? { sectionId } : {}),
          reason: reason.trim(),
        },
      });
      setSuccess(
        action === 'EXPEL_FROM_SCHOOL'
          ? 'Student expelled, active enrollments ended, sessions revoked, and audit log recorded.'
          : 'Student removed from class section and audit log recorded.',
      );
      onActionCompleted();
    } catch (err) {
      setError(err instanceof ApiError ? `${err.message} (${err.requestId})` : 'Decision failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section
        role="region"
        aria-label="Urgent Student Escalations"
        className="rounded-2xl border-2 border-rose-300 bg-rose-50/90 p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-rose-900">
            <AlertOctagon className="h-5 w-5 text-rose-600 shrink-0" strokeWidth={2} />
            <h2 className="text-sm font-bold">
              Urgent Student Escalations ({escalations.length}) — Human Review Required
            </h2>
          </div>
          <span className="text-[11px] font-medium text-rose-800">
            Automated rules never auto-expel; formal staff decision required.
          </span>
        </div>

        <div className="grid md:grid-cols-2 gap-2.5">
          {escalations.slice(0, 6).map((alert, idx) => (
            <div
              key={`${alert.tier}-${alert.studentId}-${alert.sectionId ?? 'all'}-${idx}`}
              className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-white p-3"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      alert.tier === 'SCHOOL_EXPULSION_REVIEW'
                        ? 'bg-rose-700 text-white'
                        : 'bg-amber-100 text-amber-900 border border-amber-300'
                    }`}
                  >
                    {alert.tier === 'SCHOOL_EXPULSION_REVIEW'
                      ? 'Tier 2 · School Expulsion Review'
                      : 'Tier 1 · Class Dismissal Review'}
                  </span>
                  <span className="text-xs font-bold text-slate-900 truncate">{alert.studentName}</span>
                </div>
                <p className="text-[11px] text-slate-600 mt-1 truncate">
                  {alert.subjectName ? `${alert.subjectName} (${alert.sectionLabel}) · ` : ''}
                  {alert.triggerReason}
                </p>
              </div>
              <button
                type="button"
                onClick={() => openDrawer(alert)}
                className="shrink-0 rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
              >
                Inspect &amp; Decide
              </button>
            </div>
          ))}
        </div>
      </section>

      {selected && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Disciplinary Review Decision"
        >
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setSelected(null)} />
          <aside
            className="relative z-10 flex h-full w-full max-w-lg flex-col bg-white border-s border-slate-200 shadow-2xl overflow-y-auto"
            style={{ insetInlineEnd: 0 }}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 p-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-rose-700">
                  {selected.tier === 'SCHOOL_EXPULSION_REVIEW'
                    ? 'Tier 2 · School Expulsion Review'
                    : 'Tier 1 · Class Dismissal Review'}
                </p>
                <h3 className="mt-1 text-lg font-bold text-slate-900">{selected.studentName}</h3>
                <p className="text-xs font-mono text-slate-500">
                  {selected.studentCode} · {selected.departmentName}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close review drawer"
                onClick={() => setSelected(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-5 flex-1">
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 flex gap-2">
                <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  Trigger: <strong>{selected.triggerReason}</strong>. Any disciplinary action is
                  permanently recorded in <code className="font-mono">AUDIT_LOGS</code>.
                </span>
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Accumulated Active Flags ({selected.flags.length})
                </h4>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {selected.flags.map((f, i) => (
                    <div key={i} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                      <p className="font-semibold text-slate-900">
                        {f.subjectName} ({f.sectionLabel}) · <span className="font-mono text-amber-800">{f.ruleKey}</span>
                      </p>
                      <p className="text-slate-600 mt-0.5">{f.summary}</p>
                    </div>
                  ))}
                </div>
              </div>

              {error && (
                <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  {error}
                </div>
              )}
              {success && (
                <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  {success}
                </div>
              )}

              <div className="space-y-3 border-t border-slate-200 pt-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Formal Decision
                  </label>
                  <select
                    value={action}
                    onChange={(e) => setAction(e.target.value as typeof action)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  >
                    <option value="REMOVE_FROM_SECTION">Remove from Class Section</option>
                    {role === 'admin' && (
                      <option value="EXPEL_FROM_SCHOOL">Expel from School (Disable Account &amp; Revoke Sessions)</option>
                    )}
                  </select>
                </div>

                {action === 'REMOVE_FROM_SECTION' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Target Class Section
                    </label>
                    <select
                      value={sectionId}
                      onChange={(e) => setSectionId(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    >
                      {Array.from(
                        new Map(selected.flags.map((f) => [f.sectionId, f])).values(),
                      ).map((f) => (
                        <option key={f.sectionId} value={f.sectionId}>
                          {f.subjectName} — {f.sectionLabel}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Formal Justification (min 15 characters)
                  </label>
                  <textarea
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Document review committee findings and guardian communication..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSubmitDecision()}
                  className="w-full rounded-xl bg-rose-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                >
                  {busy ? 'Submitting Decision...' : 'Confirm & Record Audited Decision'}
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
