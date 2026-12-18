import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, AlertCircle, Lock, Save, Calendar, Award } from 'lucide-react';
import { apiRequest, ApiError } from '../api/client';
import { AppShell } from '../components/AppShell';
import { SkeletonShimmer, ErrorBanner } from '../components/States';

interface AssessmentScoresPayload {
  assessment: {
    id: number;
    sectionId: number;
    sectionLabel: string;
    subjectName: string;
    title: string;
    assessmentDate: string;
    startDate: string;
    dueDate: string;
    gradingWindowStatus: 'Upcoming' | 'Open for Grading' | 'Past Due';
    maxScore: number;
    publishedAt: string | null;
    status: 'Draft' | 'Published';
    version: number;
  };
  scores: Array<{
    studentId: number;
    studentCode: string;
    displayName: string;
    value: number | null;
    updatedAt: string | null;
  }>;
}

export function AssessmentGradingPage() {
  const { sectionId, assessmentId } = useParams<{ sectionId: string; assessmentId: string }>();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [data, setData] = useState<AssessmentScoresPayload | null>(null);

  // Map studentId -> string input value
  const [draftValues, setDraftValues] = useState<Record<number, string>>({});
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [auditReason, setAuditReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  async function fetchScores() {
    if (!sectionId || !assessmentId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiRequest<AssessmentScoresPayload>(
        `/api/sections/${sectionId}/assessments/${assessmentId}/scores`,
      );
      setData(res.data);
      const initial: Record<number, string> = {};
      for (const s of res.data.scores) {
        initial[s.studentId] = s.value !== null ? String(s.value) : '';
      }
      setDraftValues(initial);
      setRowErrors({});
    } catch (err) {
      setLoadError(
        err instanceof ApiError
          ? err
          : new ApiError(500, 'LOAD_ERROR', 'Failed to load assessment scores', 'unknown'),
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchScores();
  }, [sectionId, assessmentId]);

  const maxScore = data?.assessment.maxScore ?? 100;
  const isUpcoming = data?.assessment.gradingWindowStatus === 'Upcoming';
  const isPastDue = data?.assessment.gradingWindowStatus === 'Past Due';
  const hasExistingScores = useMemo(
    () => (data ? data.scores.some((s) => s.value !== null) : false),
    [data],
  );
  const requiresAuditReason = Boolean(data?.assessment.publishedAt && hasExistingScores);

  const liveStats = useMemo(() => {
    if (!data) return { entered: 0, total: 0, avg: null as number | null, pct: null as number | null };
    let sum = 0;
    let entered = 0;
    for (const s of data.scores) {
      const raw = (draftValues[s.studentId] ?? '').trim();
      if (raw !== '') {
        const num = Number(raw);
        if (Number.isFinite(num) && num >= 0 && num <= maxScore) {
          sum += num;
          entered++;
        }
      }
    }
    const avg = entered > 0 ? Number((sum / entered).toFixed(2)) : null;
    const pct = avg !== null && maxScore > 0 ? Number(((avg / maxScore) * 100).toFixed(1)) : null;
    return { entered, total: data.scores.length, avg, pct };
  }, [data, draftValues, maxScore]);

  function handleValueChange(studentId: number, raw: string) {
    setDraftValues((prev) => ({ ...prev, [studentId]: raw }));
    setSaveSuccess(null);
    const trimmed = raw.trim();
    if (trimmed === '') {
      setRowErrors((prev) => {
        const next = { ...prev };
        delete next[studentId];
        return next;
      });
      return;
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0 || num > maxScore) {
      setRowErrors((prev) => ({
        ...prev,
        [studentId]: `Score must be between 0 and ${maxScore}`,
      }));
    } else {
      setRowErrors((prev) => {
        const next = { ...prev };
        delete next[studentId];
        return next;
      });
    }
  }

  async function handleSaveScores() {
    if (!data || !sectionId || !assessmentId) return;
    setSaveError(null);
    setSaveSuccess(null);

    if (isUpcoming) {
      setSaveError(`Grading opens on ${data.assessment.startDate}.`);
      return;
    }

    if (Object.keys(rowErrors).length > 0) {
      setSaveError('Please fix invalid score entries before saving.');
      return;
    }

    const entries: Array<{ studentId: number; value: number }> = [];
    for (const s of data.scores) {
      const raw = (draftValues[s.studentId] ?? '').trim();
      if (raw !== '') {
        const num = Number(raw);
        if (!Number.isFinite(num) || num < 0 || num > maxScore) {
          setSaveError(`Invalid score for ${s.displayName}.`);
          return;
        }
        entries.push({ studentId: s.studentId, value: num });
      }
    }

    if (entries.length === 0) {
      setSaveError('Enter at least one student score before saving.');
      return;
    }

    if (requiresAuditReason && auditReason.trim().length < 5) {
      setSaveError('Post-release score edits require an audit reason (at least 5 characters).');
      return;
    }

    setSaving(true);
    try {
      await apiRequest(`/api/sections/${sectionId}/assessments/${assessmentId}/scores`, {
        method: 'PUT',
        body: {
          expectedVersion: data.assessment.version,
          ...(auditReason.trim().length >= 5 ? { reason: auditReason.trim() } : {}),
          scores: entries,
        },
      });
      setSaveSuccess(`Saved ${entries.length} score(s) atomically and recorded audit log.`);
      setAuditReason('');
      await fetchScores();
    } catch (err) {
      setSaveError(err instanceof ApiError ? `${err.message} (${err.requestId})` : 'Failed to save scores');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell
      title="Assessment Grade Entry"
      tabs={[]}
      activeTab=""
      onSelectTab={() => undefined}
    >
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <Link
            to="/teacher"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:underline"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Teacher Portal
          </Link>
        </div>

        {loading && <SkeletonShimmer rows={6} />}
        {loadError && <ErrorBanner error={loadError} onRetry={() => void fetchScores()} />}

        {data && (
          <>
            {/* Assessment Metadata Header */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
                    {data.assessment.subjectName} · Section {data.assessment.sectionLabel}
                  </p>
                  <h1 className="mt-1 text-xl font-bold text-slate-900">{data.assessment.title}</h1>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      data.assessment.status === 'Published'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {data.assessment.status}
                  </span>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold border ${
                      isUpcoming
                        ? 'bg-slate-100 text-slate-700 border-slate-300'
                        : isPastDue
                        ? 'bg-amber-50 text-amber-900 border-amber-300'
                        : 'bg-teal-50 text-teal-800 border-teal-200'
                    }`}
                  >
                    {isUpcoming
                      ? 'Upcoming'
                      : isPastDue
                      ? 'Past Due — Grading Still Open'
                      : 'Open for Grading'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 text-xs">
                <div className="rounded-xl bg-slate-50 p-3 border border-slate-200">
                  <p className="text-slate-500 flex items-center gap-1">
                    <Award className="h-3.5 w-3.5 text-teal-700" /> Max Score
                  </p>
                  <p className="mt-1 text-base font-bold text-slate-900 tabular-nums">{data.assessment.maxScore}</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3 border border-slate-200">
                  <p className="text-slate-500 flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-teal-700" /> Start Date
                  </p>
                  <p className="mt-1 text-sm font-bold font-mono text-slate-900">{data.assessment.startDate}</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3 border border-slate-200">
                  <p className="text-slate-500 flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-amber-700" /> Due Date
                  </p>
                  <p className="mt-1 text-sm font-bold font-mono text-slate-900">{data.assessment.dueDate}</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3 border border-slate-200">
                  <p className="text-slate-500">Live Class Average</p>
                  <p className="mt-1 text-base font-bold text-teal-700 tabular-nums">
                    {liveStats.avg !== null ? `${liveStats.avg} / ${maxScore} (${liveStats.pct}%)` : '—'}
                  </p>
                </div>
              </div>

              {isUpcoming && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-950 flex items-center gap-2"
                >
                  <Lock className="h-4 w-4 text-amber-700 shrink-0" />
                  Grading is locked until the assessment start date. Grading opens on{' '}
                  <strong className="font-mono">{data.assessment.startDate}</strong>.
                </div>
              )}
            </section>

            {/* Roster Score Entry Table */}
            <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4 bg-slate-50/70">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-bold text-slate-900 tabular-nums">
                      Student Roster Scores ({liveStats.entered} / {liveStats.total} graded)
                    </h2>
                    {liveStats.total - liveStats.entered > 0 ? (
                      <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 tabular-nums">
                        {liveStats.total - liveStats.entered} ungraded remaining
                      </span>
                    ) : (
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                        All students graded
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    Enter scores between 0 and {maxScore}. Ungraded rows are highlighted below before saving.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving || isUpcoming || Object.keys(rowErrors).length > 0}
                  onClick={() => void handleSaveScores()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                >
                  <Save className="h-4 w-4" />
                  {saving ? 'Saving Scores...' : 'Save Scores'}
                </button>
              </div>

              {requiresAuditReason && !isUpcoming && (
                <div className="border-b border-slate-200 bg-amber-50 p-4">
                  <label htmlFor="post-release-reason" className="block text-xs font-semibold text-amber-950 mb-1">
                    Post-Release Edit Audit Reason (required, min 5 characters)
                  </label>
                  <input
                    id="post-release-reason"
                    type="text"
                    value={auditReason}
                    onChange={(e) => setAuditReason(e.target.value)}
                    placeholder="e.g. Re-graded Question 3 after rubric clarification"
                    className="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              )}

              {saveError && (
                <div
                  role="alert"
                  className="m-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 flex items-center gap-2"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  {saveError}
                </div>
              )}

              {saveSuccess && (
                <div
                  role="status"
                  className="m-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 flex items-center gap-2"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  {saveSuccess}
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-start">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                    <tr>
                      <th className="px-4 py-3 text-start w-12">#</th>
                      <th className="px-4 py-3 text-start">Student Code</th>
                      <th className="px-4 py-3 text-start">Student Name</th>
                      <th className="px-4 py-3 text-start">Score (0 – {maxScore})</th>
                      <th className="px-4 py-3 text-start">Status</th>
                      <th className="px-4 py-3 text-end">Percentage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.scores.map((s, idx) => {
                      const raw = draftValues[s.studentId] ?? '';
                      const num = raw.trim() !== '' ? Number(raw) : null;
                      const isGraded = num !== null && Number.isFinite(num) && num >= 0 && num <= maxScore;
                      const pct = isGraded ? `${((num / maxScore) * 100).toFixed(1)}%` : '—';
                      const err = rowErrors[s.studentId];
                      return (
                        <tr
                          key={s.studentId}
                          className={
                            !isGraded
                              ? 'bg-amber-50/40 hover:bg-amber-50/70'
                              : 'hover:bg-slate-50'
                          }
                        >
                          <td className="px-4 py-2.5 font-mono text-slate-400 tabular-nums">{idx + 1}</td>
                          <td className="px-4 py-2.5 font-mono text-slate-600">{s.studentCode}</td>
                          <td className="px-4 py-2.5 font-medium text-slate-900">{s.displayName}</td>
                          <td className="px-4 py-2.5">
                            <input
                              type="number"
                              min={0}
                              max={maxScore}
                              step="0.5"
                              disabled={isUpcoming || saving}
                              aria-label={`Score for ${s.displayName}`}
                              value={raw}
                              onChange={(e) => handleValueChange(s.studentId, e.target.value)}
                              className={`w-28 rounded-lg border px-2.5 py-1.5 text-xs tabular-nums ${
                                err ? 'border-rose-500 ring-1 ring-rose-500' : 'border-slate-300'
                              }`}
                            />
                            {err && <p className="mt-0.5 text-[11px] text-rose-600">{err}</p>}
                          </td>
                          <td className="px-4 py-2.5">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                isGraded
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : 'bg-amber-100 text-amber-900 border border-amber-300'
                              }`}
                            >
                              {isGraded ? 'Graded' : 'Ungraded'}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-end font-mono font-semibold text-slate-700 tabular-nums">
                            {pct}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
