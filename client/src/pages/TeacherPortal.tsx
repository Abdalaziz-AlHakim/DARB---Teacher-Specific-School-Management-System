import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CreateAssessmentSchema, type CreateAssessmentInput } from '@shared/assessment';
import { Calendar, Plus, Trash2, Send, Eye } from 'lucide-react';
import { ArrowRight, CheckCircle, Clock } from '@phosphor-icons/react';
import { apiRequest, ApiError } from '../api/client';
import { useQuery } from '../hooks/useQuery';
import { AppShell } from '../components/AppShell';
import { SkeletonShimmer, ErrorBanner, EmptyState } from '../components/States';
import { RosterGrid } from '../components/RosterGrid';
import { FlagEvidenceDrawer, type FlagItem } from '../components/FlagEvidenceDrawer';
import { FollowUpCaseDrawer } from '../components/FollowUpCaseDrawer';
import { WeeklyTimetableGrid } from '../components/WeeklyTimetableGrid';
import { LeaderboardsView } from '../components/LeaderboardsView';
import { TeacherAnalyticsPanel } from '../components/AnalyticsCharts';

interface TodaySlot {
  slotId: number;
  sectionId: number;
  sectionLabel: string;
  subjectName: string;
  periodNo: number;
  date: string;
  status: 'Recorded' | 'Pending';
}

interface TeacherDashboardData {
  asOfDate: string;
  kpis: {
    sectionsCount: number;
    studentsCount: number;
    attendanceRate: number;
    activeFlagsCount: number;
    openCasesCount: number;
  };
  todaySchedule: TodaySlot[];
  nextUnrecordedSlot: TodaySlot | null;
  topFlags: FlagItem[];
  topCases: Array<{
    id: number;
    studentName: string;
    sectionLabel: string;
    subjectName: string;
    status: string;
    reason: string;
    nextActionDue: string | null;
    overdue: boolean;
  }>;
}

interface SectionItem {
  id: number;
  label: string;
  subjectName: string;
  enrolledCount: number;
}

interface AssessmentItem {
  id: number;
  title: string;
  assessmentDate: string;
  startDate: string;
  dueDate: string;
  gradingWindowStatus: 'Upcoming' | 'Open for Grading' | 'Past Due';
  maxScore: number;
  status: 'Draft' | 'Published';
  scoreCount: number;
  averageScore: number | null;
}

export function TeacherPortal() {
  const [tab, setTab] = useState('attendance');
  const [selectedSlot, setSelectedSlot] = useState<{ sectionId: number; date: string; periodNo: number } | null>(null);
  const [selectedSectionId, setSelectedSectionId] = useState<number | null>(null);
  const [activeFlag, setActiveFlag] = useState<FlagItem | null>(null);
  const [activeCaseId, setActiveCaseId] = useState<number | null>(null);
  const [caseToast, setCaseToast] = useState<string | null>(null);
  const [formMsg, setFormMsg] = useState<string | null>(null);
  const rosterRef = useRef<HTMLDivElement | null>(null);

  function selectAndScrollToRoster(slot: { sectionId: number; date: string; periodNo: number }) {
    setSelectedSlot(slot);
    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        rosterRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 40);
    });
  }

  const dash = useQuery<TeacherDashboardData>(
    async (signal) => (await apiRequest<TeacherDashboardData>('/api/dashboard/teacher', { signal })).data,
    [],
  );

  const sections = useQuery<SectionItem[]>(
    async (signal) => (await apiRequest<SectionItem[]>('/api/sections', { signal })).data,
    [],
  );

  const effectiveSectionId = selectedSectionId ?? (sections.status === 'success' ? sections.data[0]?.id ?? null : null);

  const assessments = useQuery<AssessmentItem[]>(
    async (signal) => {
      if (!effectiveSectionId) return [];
      return (await apiRequest<AssessmentItem[]>(`/api/sections/${effectiveSectionId}/assessments`, { signal })).data;
    },
    [effectiveSectionId],
  );

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateAssessmentInput>({
    resolver: zodResolver(CreateAssessmentSchema),
    mode: 'onChange',
    defaultValues: {
      title: '',
      startDate: new Date().toISOString().slice(0, 10),
      dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      maxScore: 20,
    },
  });

  async function onCreateAssessment(values: CreateAssessmentInput) {
    if (!effectiveSectionId) return;
    setFormMsg(null);
    try {
      await apiRequest(`/api/sections/${effectiveSectionId}/assessments`, {
        method: 'POST',
        body: values,
      });
      reset();
      setFormMsg('Draft assessment created.');
      assessments.refetch();
    } catch (err) {
      setFormMsg(err instanceof ApiError ? err.message : 'Failed to create assessment');
    }
  }

  async function handleDeleteDraft(id: number) {
    setFormMsg(null);
    try {
      await apiRequest(`/api/assessments/${id}`, { method: 'DELETE' });
      assessments.refetch();
    } catch (err) {
      setFormMsg(err instanceof ApiError ? err.message : 'Could not delete draft');
    }
  }

  async function handlePublish(id: number) {
    setFormMsg(null);
    try {
      await apiRequest(`/api/assessments/${id}/publish`, { method: 'POST' });
      assessments.refetch();
    } catch (err) {
      setFormMsg(err instanceof ApiError ? err.message : 'Could not publish');
    }
  }

  return (
    <AppShell
      title="Teacher Classroom Cockpit"
      tabs={[
        { id: 'attendance', label: 'Morning Queue & Attendance' },
        { id: 'timetable', label: 'Weekly Timetable' },
        { id: 'assessments', label: 'Assessments' },
        { id: 'support', label: 'Flags & Follow-Up Cases' },
        { id: 'leaderboards', label: 'Leaderboards' },
      ]}
      activeTab={tab}
      onSelectTab={setTab}
    >
      {dash.status === 'loading' && <SkeletonShimmer rows={3} />}
      {dash.status === 'error' && <ErrorBanner error={dash.error} onRetry={dash.refetch} />}
      {dash.status === 'success' && (
        <div className="space-y-6">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">My Sections</p>
              <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{dash.data.kpis.sectionsCount}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Attendance Rate</p>
              <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">{dash.data.kpis.attendanceRate}%</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Active Flags</p>
              <p className="mt-1 text-2xl font-bold text-amber-600 tabular-nums">{dash.data.kpis.activeFlagsCount}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Open Cases</p>
              <p className="mt-1 text-2xl font-bold text-teal-700 tabular-nums">{dash.data.kpis.openCasesCount}</p>
            </div>
          </div>

          {tab === 'attendance' && (
            <div className="space-y-4">
              <TeacherAnalyticsPanel />
              <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Calendar className="h-5 w-5 text-teal-700" strokeWidth={1.75} />
                    Morning Action Queue (<span className="font-mono tabular-nums">{dash.data.asOfDate}</span>)
                  </h2>

                  {dash.data.nextUnrecordedSlot && (
                    <button
                      type="button"
                      onClick={() => {
                        const s = dash.data.nextUnrecordedSlot!;
                        selectAndScrollToRoster({ sectionId: s.sectionId, date: s.date, periodNo: s.periodNo });
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors"
                    >
                      Jump to Next Unrecorded Period (P{dash.data.nextUnrecordedSlot.periodNo})
                      <ArrowRight size={15} weight="bold" />
                    </button>
                  )}
                </div>

                {dash.data.todaySchedule.length === 0 ? (
                  <EmptyState
                    title="No classes scheduled today"
                    description="Check your weekly timetable or switch to Assessments and Support Flags."
                  />
                ) : (
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {dash.data.todaySchedule.map((slot) => {
                      const active =
                        selectedSlot?.sectionId === slot.sectionId && selectedSlot?.periodNo === slot.periodNo;
                      return (
                        <button
                          key={slot.slotId}
                          type="button"
                          onClick={() =>
                            setSelectedSlot({
                              sectionId: slot.sectionId,
                              date: slot.date,
                              periodNo: slot.periodNo,
                            })
                          }
                          className={`rounded-xl border p-3.5 text-start transition-colors ${
                            active
                              ? 'border-teal-700 bg-teal-50/70'
                              : 'border-slate-200 bg-white hover:border-teal-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-teal-800 tabular-nums">
                              Period {slot.periodNo}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                slot.status === 'Recorded'
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {slot.status === 'Recorded' ? (
                                <CheckCircle size={13} weight="bold" />
                              ) : (
                                <Clock size={13} weight="bold" />
                              )}
                              {slot.status}
                            </span>
                          </div>
                          <p className="text-sm font-bold text-slate-900 mt-1">{slot.subjectName}</p>
                          <p className="text-xs text-slate-500">Section {slot.sectionLabel}</p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {selectedSlot && (
                <div ref={rosterRef} className="scroll-mt-24">
                  <RosterGrid
                    sectionId={selectedSlot.sectionId}
                    date={selectedSlot.date}
                    periodNo={selectedSlot.periodNo}
                    onSaved={dash.refetch}
                  />
                </div>
              )}
            </div>
          )}

          {tab === 'timetable' && (
            <WeeklyTimetableGrid
              endpoint="/api/timetable/week"
              onSelectSlot={(slot) => {
                setSelectedSlot({
                  sectionId: slot.sectionId,
                  date: slot.date,
                  periodNo: slot.periodNo,
                });
                setTab('attendance');
              }}
            />
          )}

          {tab === 'assessments' && (
            <div className="grid lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-sm font-bold text-slate-900">Section Assessments</h2>
                  {sections.status === 'success' && (
                    <select
                      aria-label="Select section"
                      value={effectiveSectionId ?? ''}
                      onChange={(e) => setSelectedSectionId(Number(e.target.value))}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium"
                    >
                      {sections.data.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.subjectName} — {s.label}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {assessments.status === 'loading' && <SkeletonShimmer rows={4} />}
                {assessments.status === 'error' && (
                  <ErrorBanner error={assessments.error} onRetry={assessments.refetch} />
                )}
                {assessments.status === 'success' && assessments.data.length === 0 && (
                  <EmptyState title="No assessments yet" description="Create a draft assessment on the right." />
                )}
                {assessments.status === 'success' && assessments.data.length > 0 && (
                  <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
                    {assessments.data.map((a) => (
                      <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-semibold text-slate-900">{a.title}</p>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                a.status === 'Published'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-amber-50 text-amber-700'
                              }`}
                            >
                              {a.status}
                            </span>
                            {a.status === 'Published' && (
                              <span
                                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                  a.gradingWindowStatus === 'Upcoming'
                                    ? 'bg-slate-100 text-slate-700'
                                    : a.gradingWindowStatus === 'Past Due'
                                    ? 'bg-amber-100 text-amber-900'
                                    : 'bg-teal-50 text-teal-800'
                                }`}
                              >
                                {a.gradingWindowStatus === 'Past Due'
                                  ? 'Past Due — Grading Open'
                                  : a.gradingWindowStatus}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                            Start: {a.startDate} · Due: {a.dueDate} · Max: {a.maxScore} · Scored: {a.scoreCount}
                            {a.averageScore !== null ? ` · Avg: ${a.averageScore}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {a.status === 'Published' && effectiveSectionId && (
                            <Link
                              to={`/sections/${effectiveSectionId}/assessments/${a.id}/grades`}
                              className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                            >
                              Enter / Manage Grades
                            </Link>
                          )}
                          {a.status === 'Draft' && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handlePublish(a.id)}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                              >
                                <Send className="h-3.5 w-3.5" strokeWidth={1.75} /> Publish
                              </button>
                              {a.scoreCount === 0 && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteDraft(a.id)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
                                >
                                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} /> Delete
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <form
                onSubmit={handleSubmit(onCreateAssessment)}
                className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 h-fit"
                noValidate
              >
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Plus className="h-5 w-5 text-teal-700" strokeWidth={1.75} /> New Draft Assessment
                </h3>
                {formMsg && <p className="text-xs text-teal-800 font-medium">{formMsg}</p>}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Title</label>
                  <input
                    type="text"
                    {...register('title')}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    placeholder="e.g. Unit 3 Quiz"
                  />
                  {errors.title && <p className="mt-1 text-xs text-rose-600">{errors.title.message}</p>}
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Start Date</label>
                    <input
                      type="date"
                      {...register('startDate')}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs tabular-nums"
                    />
                    {errors.startDate && (
                      <p className="mt-1 text-xs text-rose-600">{errors.startDate.message}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Due Date</label>
                    <input
                      type="date"
                      {...register('dueDate')}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs tabular-nums"
                    />
                    {errors.dueDate && (
                      <p className="mt-1 text-xs text-rose-600">{errors.dueDate.message}</p>
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Max Score (integer 1–100)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    step="1"
                    {...register('maxScore')}
                    className={`w-full rounded-lg border px-3 py-2 text-xs tabular-nums ${
                      errors.maxScore ? 'border-rose-500 ring-1 ring-rose-500' : 'border-slate-300'
                    }`}
                  />
                  {errors.maxScore && <p role="alert" className="mt-1 text-xs text-rose-600">{errors.maxScore.message}</p>}
                </div>
                <button
                  type="submit"
                  disabled={isSubmitting || !effectiveSectionId}
                  className="w-full rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {isSubmitting ? 'Creating...' : 'Create Draft'}
                </button>
              </form>
            </div>
          )}

          {tab === 'leaderboards' && <LeaderboardsView />}

          {tab === 'support' && (
            <div className="space-y-6">
              {caseToast && (
                <div
                  role="status"
                  className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 flex items-center justify-between gap-2"
                >
                  <span>{caseToast}</span>
                  <button
                    type="button"
                    onClick={() => setCaseToast(null)}
                    className="text-emerald-700 underline text-[11px] cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {/* Open Follow-Up Tasks */}
              <div className="space-y-3">
                <h2 className="text-sm font-bold text-slate-900">
                  Open Follow-Up Tasks ({dash.data.topCases.length})
                </h2>
                {dash.data.topCases.length === 0 ? (
                  <EmptyState
                    title="No open follow-up cases"
                    description="Open a case from any flag's Inspect Evidence drawer."
                  />
                ) : (
                  <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
                    {dash.data.topCases.map((c) => (
                      <div
                        key={c.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setActiveCaseId(c.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setActiveCaseId(c.id);
                          }
                        }}
                        className="flex flex-wrap items-center justify-between gap-3 p-4 hover:bg-slate-50 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-inset focus:ring-teal-600"
                      >
                        <div>
                          <p className="text-sm font-semibold text-slate-900 tabular-nums">
                            #{c.id} · {c.studentName}
                          </p>
                          <p className="text-xs text-slate-600 mt-0.5">
                            {c.subjectName} ({c.sectionLabel})
                            {c.nextActionDue ? ` · Due: ${c.nextActionDue}` : ''}
                          </p>
                          <p className="text-xs text-slate-500 mt-1">{c.reason}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          {c.overdue && (
                            <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-800">
                              Overdue
                            </span>
                          )}
                          <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800">
                            {c.status === 'InProgress' ? 'In Progress' : c.status}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveCaseId(c.id);
                            }}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            Update Status
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <h2 className="text-sm font-bold text-slate-900">Active Support Flags in My Sections</h2>
              {dash.data.topFlags.length === 0 ? (
                <EmptyState title="No active flags" description="All students in your sections are within thresholds." />
              ) : (
                <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                  <table className="w-full text-xs text-start">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                      <tr>
                        <th className="px-4 py-3 text-start">Student</th>
                        <th className="px-4 py-3 text-start">Section</th>
                        <th className="px-4 py-3 text-start">Rule</th>
                        <th className="px-4 py-3 text-start">Observed / Threshold</th>
                        <th className="px-4 py-3 text-end">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {dash.data.topFlags.map((f) => (
                        <tr key={`${f.studentId}-${f.sectionId}-${f.ruleKey}`} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-medium text-slate-900">
                            {f.studentName} <span className="text-slate-400 font-mono">({f.studentCode})</span>
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {f.subjectName} ({f.sectionLabel})
                          </td>
                          <td className="px-4 py-3 font-mono text-amber-800">{f.ruleKey}</td>
                          <td className="px-4 py-3 tabular-nums">
                            <strong>{f.observed}</strong> / {f.threshold}
                          </td>
                          <td className="px-4 py-3 text-end">
                            <button
                              type="button"
                              onClick={() => setActiveFlag(f)}
                              className="inline-flex items-center gap-1 rounded-lg bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-100"
                            >
                              <Eye className="h-4 w-4" strokeWidth={1.75} /> Inspect Evidence
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              </div>
            </div>
          )}
        </div>
      )}

      <FlagEvidenceDrawer
        flag={activeFlag}
        onClose={() => setActiveFlag(null)}
        onChanged={dash.refetch}
      />

      <FollowUpCaseDrawer
        caseId={activeCaseId}
        onClose={() => setActiveCaseId(null)}
        onUpdated={({ toast }) => {
          setCaseToast(toast);
          dash.refetch();
        }}
      />
    </AppShell>
  );
}
