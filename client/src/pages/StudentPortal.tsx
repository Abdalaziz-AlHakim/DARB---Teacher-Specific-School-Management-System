import { useState } from 'react';
import {
  Target,
  TrendUp,
  ClockCountdown,
  CalendarCheck,
  Printer,
  Medal,
  BellRinging,
  SlidersHorizontal,
  Quotes,
  Shuffle,
} from '@phosphor-icons/react';
import { apiRequest, ApiError } from '../api/client';
import { useQuery } from '../hooks/useQuery';
import { AppShell } from '../components/AppShell';
import { SkeletonShimmer, ErrorBanner, EmptyState } from '../components/States';
import { AnimatedProgressBar } from '../components/AnimatedProgressBar';
import { WeeklyTimetableGrid } from '../components/WeeklyTimetableGrid';
import { LeaderboardsView } from '../components/LeaderboardsView';
import { StudentAnalyticsPanel } from '../components/AnalyticsCharts';
import { GradeReactionBadge } from '../components/GradeReactionBadge';
import { pickRandomQuote, type StudentQuote } from '../data/studentQuotes';

interface StudentProgressData {
  studentId: number;
  studentCode: string;
  displayName: string;
  attendanceRate: number;
  totalSessions: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  excusedCount: number;
  punctualityAdvisory: boolean;
  averageScorePercent: number | null;
  publishedAssessmentCount: number;
  trendDirection: 'Improving' | 'Steady' | 'Needs Attention';
  goals: {
    targetAttendancePct: number;
    targetGradePct: number;
    attendanceDeltaPct: number;
    gradeDeltaPct: number | null;
    sessionsAwayFromAttendanceGoal: number;
    attendanceStatusLabel: string;
    gradeStatusLabel: string;
  };
  upcomingPublishedAssessments: Array<{
    assessmentId: number;
    sectionId: number;
    sectionLabel: string;
    subjectName: string;
    title: string;
    assessmentDate: string;
    maxScore: number;
    daysRemaining: number;
  }>;
  newUpdates: {
    hasNewUpdates: boolean;
    newPublishedResultsCount: number;
    newAttendanceUpdatesCount: number;
    lastSeenAt: string | null;
  };
  sections: Array<{
    sectionId: number;
    sectionLabel: string;
    subjectName: string;
    departmentName: string;
    attendanceRate: number;
    averageScorePercent: number | null;
    lateCount: number;
    trendDirection: string;
  }>;
}

interface PublishedResultItem {
  assessmentId: number;
  title: string;
  assessmentDate: string;
  subjectName: string;
  sectionLabel: string;
  value: number;
  maxScore: number;
  percentage: number;
  isNew: boolean;
}

/**
 * DD-07: Warm, encouraging editorial Student Self-Service Portal (/me) with 0 staff controls,
 * Phosphor duotone iconography, personal goal gauges, upcoming countdown, and Print Term Summary.
 */
export function StudentPortal() {
  const progress = useQuery<StudentProgressData>(
    async (signal) => (await apiRequest<StudentProgressData>('/api/me/progress', { signal })).data,
    [],
  );

  const results = useQuery<PublishedResultItem[]>(
    async (signal) => (await apiRequest<PublishedResultItem[]>('/api/me/results?pageSize=20', { signal })).data,
    [],
  );

  const [tab, setTab] = useState('overview');
  const [quote, setQuote] = useState<StudentQuote>(() => pickRandomQuote());
  const [editingGoals, setEditingGoals] = useState(false);
  const [targetAtt, setTargetAtt] = useState<number>(90);
  const [targetGrade, setTargetGrade] = useState<number>(80);
  const [goalMsg, setGoalMsg] = useState<string | null>(null);
  const [savingGoals, setSavingGoals] = useState(false);

  function openGoalEditor() {
    if (progress.status === 'success') {
      setTargetAtt(progress.data.goals.targetAttendancePct);
      setTargetGrade(progress.data.goals.targetGradePct);
    }
    setGoalMsg(null);
    setEditingGoals(true);
  }

  async function saveGoals() {
    setSavingGoals(true);
    setGoalMsg(null);
    try {
      await apiRequest('/api/me/goals', {
        method: 'PUT',
        body: { targetAttendancePct: targetAtt, targetGradePct: targetGrade },
      });
      setEditingGoals(false);
      progress.refetch();
    } catch (err) {
      setGoalMsg(err instanceof ApiError ? err.message : 'Could not update goals');
    } finally {
      setSavingGoals(false);
    }
  }

  async function acknowledgeUpdates() {
    try {
      await apiRequest('/api/me/acknowledge-updates', { method: 'POST' });
      progress.refetch();
      results.refetch();
    } catch {
      // Ignore transient error
    }
  }

  return (
    <AppShell
      title="My Attendance, Published Results & Learning Goals"
      tabs={[
        { id: 'overview', label: 'Progress & Published Grades' },
        { id: 'timetable', label: 'Weekly Timetable' },
        { id: 'leaderboards', label: 'Leaderboards' },
      ]}
      activeTab={tab}
      onSelectTab={setTab}
    >
      {tab === 'timetable' ? (
        <WeeklyTimetableGrid
          endpoint="/api/me/timetable/week"
          onSelectSlot={() => {
            setTab('overview');
          }}
        />
      ) : tab === 'leaderboards' ? (
        <LeaderboardsView />
      ) : (
      <div className="space-y-6">
        {/* Print-Only Academic Report Header with DARB Brand Emblem */}
        <div className="hidden print-only items-center justify-between border-b-2 border-slate-800 pb-3 mb-4">
          <div className="flex items-center gap-3">
            <img src="/DARB-icon.png" alt="DARB emblem" className="h-12 w-12 rounded-lg object-cover" />
            <div>
              <p className="text-lg font-bold text-black">DARB — Official Term Progress Summary</p>
              <p className="text-xs text-slate-600">Student Academic &amp; Attendance Report</p>
            </div>
          </div>
          <p className="text-xs font-mono text-slate-600">{new Date().toISOString().slice(0, 10)}</p>
        </div>
        {/* Per-Login Rotating Bilingual Inspiration Quote Banner */}
        <section className="no-print rounded-2xl border border-teal-200 bg-teal-50/60 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Quotes size={24} weight="duotone" className="text-teal-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs sm:text-sm font-semibold text-slate-900">&ldquo;{quote.en}&rdquo;</p>
              <p className="text-[11px] text-slate-500 mt-0.5">— {quote.author}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setQuote((prev) => pickRandomQuote(prev.id))}
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-300 bg-white px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-50 transition-colors shrink-0"
          >
            <Shuffle size={14} weight="bold" />
            New quote
          </button>
        </section>

        {progress.status === 'loading' && <SkeletonShimmer rows={4} />}
        {progress.status === 'error' && <ErrorBanner error={progress.error} onRetry={progress.refetch} />}
        {progress.status === 'success' && (
          <>
            {/* New Since Last Visit Banner */}
            {progress.data.newUpdates.hasNewUpdates && (
              <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 px-5 py-3.5 text-amber-950">
                <div className="flex items-center gap-3">
                  <BellRinging size={22} weight="duotone" className="text-amber-700 shrink-0" />
                  <p className="text-xs sm:text-sm font-medium tabular-nums">
                    New since your last visit:{' '}
                    <strong>{progress.data.newUpdates.newPublishedResultsCount}</strong> published grade(s) and{' '}
                    <strong>{progress.data.newUpdates.newAttendanceUpdatesCount}</strong> attendance update(s).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void acknowledgeUpdates()}
                  className="rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-950 transition-colors"
                >
                  Mark as seen
                </button>
              </div>
            )}

            {/* Editorial Summary & Personal Goals Card */}
            <section className="print-card rounded-2xl border border-stone-200 bg-white p-6 space-y-5 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-100 pb-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                    Academic Term Summary
                  </p>
                  <h1 className="mt-1 text-2xl font-bold text-slate-900 tracking-tight">
                    {progress.data.displayName}
                  </h1>
                  <p className="text-xs font-mono text-slate-500 tabular-nums">{progress.data.studentCode}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                      progress.data.trendDirection === 'Improving'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : progress.data.trendDirection === 'Needs Attention'
                        ? 'bg-rose-50 text-rose-800 border border-rose-200'
                        : 'bg-stone-100 text-slate-800 border border-stone-200'
                    }`}
                  >
                    <TrendUp size={16} weight="duotone" />
                    Trend: {progress.data.trendDirection}
                  </span>

                  {progress.data.punctualityAdvisory && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-semibold text-amber-900 tabular-nums">
                      <ClockCountdown size={16} weight="duotone" />
                      Punctuality Advisory ({progress.data.lateCount} Late)
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={openGoalEditor}
                    className="no-print inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-stone-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-stone-100"
                  >
                    <SlidersHorizontal size={16} weight="duotone" />
                    Edit Goals
                  </button>

                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="no-print inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors"
                  >
                    <Printer size={16} weight="duotone" />
                    Print Term Summary
                  </button>
                </div>
              </div>

              {/* Inline Goal Editor */}
              {editingGoals && (
                <div className="no-print rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-950">
                    <Target size={18} weight="duotone" className="text-emerald-700" />
                    Set Your Personal Term Targets
                  </div>
                  {goalMsg && <p className="text-xs text-rose-700">{goalMsg}</p>}
                  <div className="grid sm:grid-cols-2 gap-4">
                    <label className="text-xs text-slate-700 space-y-1 block">
                      <span className="font-medium">Attendance Goal (50% – 100%)</span>
                      <input
                        type="number"
                        min={50}
                        max={100}
                        value={targetAtt}
                        onChange={(e) => setTargetAtt(Number(e.target.value))}
                        className="w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm tabular-nums"
                      />
                    </label>
                    <label className="text-xs text-slate-700 space-y-1 block">
                      <span className="font-medium">Grade Average Goal (50% – 100%)</span>
                      <input
                        type="number"
                        min={50}
                        max={100}
                        value={targetGrade}
                        onChange={(e) => setTargetGrade(Number(e.target.value))}
                        className="w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm tabular-nums"
                      />
                    </label>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingGoals(false)}
                      className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={savingGoals}
                      onClick={() => void saveGoals()}
                      className="rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      {savingGoals ? 'Saving...' : 'Save Goals'}
                    </button>
                  </div>
                </div>
              )}

              {/* Goal Gauges */}
              <div className="grid md:grid-cols-2 gap-6">
                <div className="rounded-xl bg-stone-50/90 border border-stone-200/80 p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-900">
                      <CalendarCheck size={18} weight="duotone" className="text-emerald-700" />
                      Attendance Goal Progress
                    </span>
                    <span className="font-semibold text-emerald-800 tabular-nums">
                      {progress.data.goals.attendanceStatusLabel}
                    </span>
                  </div>
                  <AnimatedProgressBar
                    label="Overall Attendance"
                    valuePercent={progress.data.attendanceRate}
                    targetPercent={progress.data.goals.targetAttendancePct}
                    tone={progress.data.goals.attendanceDeltaPct >= 0 ? 'emerald' : 'amber'}
                    subtitle={`${progress.data.presentCount} Present · ${progress.data.absentCount} Absent · ${progress.data.lateCount} Late · ${progress.data.excusedCount} Excused`}
                  />
                </div>

                <div className="rounded-xl bg-stone-50/90 border border-stone-200/80 p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-teal-900">
                      <Target size={18} weight="duotone" className="text-teal-700" />
                      Grade Average Goal Progress
                    </span>
                    <span className="font-semibold text-teal-800 tabular-nums">
                      {progress.data.goals.gradeStatusLabel}
                    </span>
                  </div>
                  <AnimatedProgressBar
                    label="Published Assessment Average"
                    valuePercent={progress.data.averageScorePercent ?? 0}
                    targetPercent={progress.data.goals.targetGradePct}
                    tone={
                      progress.data.goals.gradeDeltaPct === null
                        ? 'slate'
                        : progress.data.goals.gradeDeltaPct >= 0
                        ? 'teal'
                        : 'amber'
                    }
                    subtitle={`Based on ${progress.data.publishedAssessmentCount} published assessments`}
                  />
                </div>
              </div>
            </section>

            {/* Upcoming Published Assessments Countdown */}
            {progress.data.upcomingPublishedAssessments.length > 0 && (
              <section className="print-card rounded-2xl border border-stone-200 bg-white p-5 space-y-3">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <ClockCountdown size={20} weight="duotone" className="text-teal-700" />
                  Upcoming Published Assessments
                </h2>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {progress.data.upcomingPublishedAssessments.map((u) => (
                    <div
                      key={u.assessmentId}
                      className="rounded-xl border border-stone-200 bg-stone-50/60 p-3.5 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-xs font-semibold text-teal-800">{u.subjectName}</p>
                        <p className="text-sm font-bold text-slate-900">{u.title}</p>
                        <p className="text-xs text-slate-500 tabular-nums">{u.assessmentDate}</p>
                      </div>
                      <span className="rounded-lg bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900 tabular-nums shrink-0">
                        {u.daysRemaining === 0 ? 'Today' : `${u.daysRemaining}d`}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Student Statistical Visualizations */}
            <StudentAnalyticsPanel />

            {/* Per-Subject Progress Cards */}
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {progress.data.sections.map((sec) => (
                <div
                  key={sec.sectionId}
                  className="print-card rounded-2xl border border-stone-200 bg-white p-4 space-y-3"
                >
                  <div>
                    <p className="text-xs font-semibold text-emerald-700">{sec.departmentName}</p>
                    <h2 className="text-sm font-bold text-slate-900">{sec.subjectName}</h2>
                    <p className="text-xs text-slate-500">Section {sec.sectionLabel}</p>
                  </div>
                  <AnimatedProgressBar label="Attendance" valuePercent={sec.attendanceRate} tone="emerald" />
                  <AnimatedProgressBar
                    label="Score Avg"
                    valuePercent={sec.averageScorePercent ?? 0}
                    tone="teal"
                  />
                </div>
              ))}
            </div>
          </>
        )}

        {/* Published Results Table */}
        <section className="print-card space-y-3">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Medal size={20} weight="duotone" className="text-amber-600" /> Published Grades
          </h2>
          {results.status === 'loading' && <SkeletonShimmer rows={3} />}
          {results.status === 'error' && <ErrorBanner error={results.error} onRetry={results.refetch} />}
          {results.status === 'success' && results.data.length === 0 && (
            <EmptyState title="No published grades yet" description="Scores appear here once your teacher publishes them." />
          )}
          {results.status === 'success' && results.data.length > 0 && (
            <div className="rounded-2xl border border-stone-200 bg-white overflow-x-auto">
              <table className="w-full text-xs text-start">
                <thead className="bg-stone-50 border-b border-stone-200 text-slate-600 uppercase">
                  <tr>
                    <th className="px-4 py-3 text-start">Date</th>
                    <th className="px-4 py-3 text-start">Subject</th>
                    <th className="px-4 py-3 text-start">Assessment</th>
                    <th className="px-4 py-3 text-end">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {results.data.map((r) => (
                    <tr key={r.assessmentId}>
                      <td className="px-4 py-3 font-mono text-slate-600 tabular-nums">{r.assessmentDate}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">{r.subjectName}</td>
                      <td className="px-4 py-3 text-slate-700">
                        <span className="inline-flex items-center gap-2">
                          {r.title}
                          {r.isNew && (
                            <span className="no-print rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-900">
                              New
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-end font-semibold tabular-nums text-slate-900">
                        <div className="inline-flex items-center justify-end gap-2">
                          <span>
                            {r.value} / {r.maxScore} ({r.percentage}%)
                          </span>
                          <GradeReactionBadge percentage={r.percentage} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
      )}
    </AppShell>
  );
}
