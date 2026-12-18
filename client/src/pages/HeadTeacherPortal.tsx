import { useRef, useState } from 'react';
import { Download, Eye, XCircle, AlertTriangle } from 'lucide-react';
import { CheckSquareOffset } from '@phosphor-icons/react';
import { apiRequest, downloadCsv, ApiError } from '../api/client';
import { useQuery } from '../hooks/useQuery';
import { AppShell } from '../components/AppShell';
import { SkeletonShimmer, ErrorBanner, EmptyState } from '../components/States';
import { AnimatedProgressBar } from '../components/AnimatedProgressBar';
import { FlagEvidenceDrawer, type FlagItem } from '../components/FlagEvidenceDrawer';
import { FollowUpCaseDrawer } from '../components/FollowUpCaseDrawer';
import { RosterGrid } from '../components/RosterGrid';
import { WeeklyTimetableGrid } from '../components/WeeklyTimetableGrid';
import { LeaderboardsView } from '../components/LeaderboardsView';
import { DepartmentAnalyticsPanel } from '../components/AnalyticsCharts';
import {
  EscalationBannerAndDrawer,
  type EscalationAlertItem,
} from '../components/EscalationBannerAndDrawer';

interface DeptDashboardData {
  asOfDate: string;
  kpis: {
    sectionsCount: number;
    studentsCount: number;
    attendanceRate: number;
    averageScorePercent: number | null;
    activeFlagsCount: number;
    openCasesCount: number;
    overdueCasesCount: number;
  };
  escalations?: EscalationAlertItem[];
  topFlags: FlagItem[];
  topCases: Array<{
    id: number;
    studentName: string;
    studentCode: string;
    sectionLabel: string;
    subjectName: string;
    status: string;
    reason: string;
    ownerName: string;
    nextActionDue: string | null;
    overdue: boolean;
  }>;
}

function flagKeyOf(f: FlagItem): string {
  return `${f.studentId}:${f.sectionId}:${f.ruleKey}`;
}

export function HeadTeacherPortal() {
  const [tab, setTab] = useState('overview');
  const [activeFlag, setActiveFlag] = useState<FlagItem | null>(null);
  const [activeCaseId, setActiveCaseId] = useState<number | null>(null);
  const [caseToast, setCaseToast] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<{ sectionId: number; date: string; periodNo: number } | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [bulkReason, setBulkReason] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkMsg, setBulkMsg] = useState<string | null>(null);
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [nlQuery, setNlQuery] = useState('');
  const [nlFilter, setNlFilter] = useState<{ status?: string; ruleKey?: string; overdueOnly?: boolean } | null>(null);
  const [nlBusy, setNlBusy] = useState(false);
  const [trendDigest, setTrendDigest] = useState<{
    headline: string;
    insights: string[];
    recommendedFocus: string;
    fallback: boolean;
  } | null>(null);
  const [digestBusy, setDigestBusy] = useState(false);

  const [exporting, setExporting] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);

  const dash = useQuery<DeptDashboardData>(
    async (signal) => (await apiRequest<DeptDashboardData>('/api/dashboard/department', { signal })).data,
    [],
  );

  function toggleSelect(key: string) {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function handleBulkDismiss() {
    if (dash.status !== 'success') return;
    if (bulkReason.trim().length < 5) {
      setBulkMsg('Please enter a shared dismissal reason (at least 5 characters).');
      return;
    }
    const chosen = dash.data.topFlags.filter((f) => selectedKeys.has(flagKeyOf(f)));
    if (chosen.length === 0) return;

    setBulkBusy(true);
    setBulkMsg(null);
    try {
      const res = await apiRequest<{ dismissedCount: number }>('/api/flags/bulk-dismiss', {
        method: 'POST',
        body: {
          flags: chosen.map((f) => ({
            studentId: f.studentId,
            sectionId: f.sectionId,
            ruleKey: f.ruleKey,
            observedAtDismissal: f.observed,
          })),
          reason: bulkReason.trim(),
        },
      });
      setSelectedKeys(new Set());
      setBulkReason('');
      setBulkMsg(`Atomically dismissed ${res.data.dismissedCount} flag(s) and recorded audit logs.`);
      dash.refetch();
    } catch (err) {
      setBulkMsg(err instanceof ApiError ? `${err.message} (${err.requestId})` : 'Bulk dismiss failed');
    } finally {
      setBulkBusy(false);
    }
  }

  async function handleExport(kind: 'attendance' | 'scores' | 'cases') {
    exportAbortRef.current?.abort();
    const ac = new AbortController();
    exportAbortRef.current = ac;
    setExporting(kind);
    setExportError(null);
    try {
      await downloadCsv(`/api/export/${kind}.csv`, `darb-${kind}.csv`, ac.signal);
    } catch (err) {
      if (!ac.signal.aborted) {
        setExportError(err instanceof ApiError ? `${err.message} (${err.requestId})` : 'Export failed');
      }
    } finally {
      setExporting(null);
    }
  }

  function handleCancelExport() {
    exportAbortRef.current?.abort();
    setExporting(null);
  }

  async function handleTranslateFilter() {
    if (nlQuery.trim().length < 2) return;
    setNlBusy(true);
    try {
      const res = await apiRequest<{ filter: { status?: string; ruleKey?: string; overdueOnly?: boolean } }>(
        '/api/ai/translate-filter',
        { method: 'POST', body: { query: nlQuery.trim() } },
      );
      setNlFilter(res.data.filter);
      if (res.data.filter.overdueOnly) setOverdueOnly(true);
    } catch {
      // ignore transient error
    } finally {
      setNlBusy(false);
    }
  }

  async function handleLoadTrendDigest() {
    setDigestBusy(true);
    try {
      const res = await apiRequest<{
        headline: string;
        insights: string[];
        recommendedFocus: string;
        fallback: boolean;
      }>('/api/ai/trend-digest', { method: 'POST' });
      setTrendDigest(res.data);
    } catch {
      // ignore transient error
    } finally {
      setDigestBusy(false);
    }
  }

  return (
    <AppShell
      title="Head Teacher Department Cockpit"
      tabs={[
        { id: 'overview', label: 'Department Overview & Flags' },
        { id: 'timetable', label: 'Weekly Timetable' },
        { id: 'cases', label: 'Open & Overdue Cases' },
        { id: 'leaderboards', label: 'Leaderboards' },
      ]}
      activeTab={tab}
      onSelectTab={setTab}
    >
      {dash.status === 'loading' && <SkeletonShimmer rows={5} />}
      {dash.status === 'error' && <ErrorBanner error={dash.error} onRetry={dash.refetch} />}
      {dash.status === 'success' && (
        <div className="space-y-6">
          <EscalationBannerAndDrawer
            escalations={dash.data.escalations ?? []}
            role="head_teacher"
            onActionCompleted={dash.refetch}
          />

          {/* KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Department Sections</p>
              <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{dash.data.kpis.sectionsCount}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Active Support Flags</p>
              <p className="mt-1 text-2xl font-bold text-amber-600 tabular-nums">{dash.data.kpis.activeFlagsCount}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Open Cases</p>
              <p className="mt-1 text-2xl font-bold text-teal-700 tabular-nums">{dash.data.kpis.openCasesCount}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setOverdueOnly(true);
                setTab('cases');
              }}
              className="rounded-xl border border-rose-200 bg-rose-50/60 p-4 text-start hover:bg-rose-50 transition-colors"
            >
              <p className="text-xs font-semibold text-rose-800 flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-rose-600" strokeWidth={1.75} />
                Overdue Cases
              </p>
              <p className="mt-1 text-2xl font-bold text-rose-700 tabular-nums">{dash.data.kpis.overdueCasesCount}</p>
            </button>
          </div>

          {/* Animated Department Progress Bars + Cancellable CSV Export */}
          <div className="grid md:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
              <h2 className="text-sm font-bold text-slate-900">Department Health Indicators</h2>
              <AnimatedProgressBar
                label="Department Attendance Rate"
                valuePercent={dash.data.kpis.attendanceRate}
                tone={dash.data.kpis.attendanceRate >= 85 ? 'emerald' : 'amber'}
              />
              <AnimatedProgressBar
                label="Published Assessment Average"
                valuePercent={dash.data.kpis.averageScorePercent ?? 0}
                tone={(dash.data.kpis.averageScorePercent ?? 0) >= 65 ? 'teal' : 'rose'}
                subtitle={
                  dash.data.kpis.averageScorePercent === null
                    ? 'No published assessments yet'
                    : 'Across all published department assessments'
                }
              />
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Scoped CSV Exports</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Formula-sanitized, audited, capped at 10,000 rows, and cancellable mid-flight.
                </p>
                {exportError && <p className="mt-2 text-xs text-rose-600">{exportError}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {(['attendance', 'scores', 'cases'] as const).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    disabled={exporting !== null}
                    onClick={() => void handleExport(kind)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 capitalize"
                  >
                    <Download className="h-4 w-4 text-teal-700" strokeWidth={1.75} />
                    {exporting === kind ? `Exporting ${kind}...` : `${kind}.csv`}
                  </button>
                ))}
                {exporting && (
                  <button
                    type="button"
                    onClick={handleCancelExport}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-2 text-xs font-medium text-white hover:bg-rose-700"
                  >
                    <XCircle className="h-4 w-4" strokeWidth={1.75} /> Cancel
                  </button>
                )}
              </div>
            </div>
          </div>

          {tab === 'overview' && (
            <div className="space-y-5">
              <DepartmentAnalyticsPanel />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-bold text-slate-900">Top 10 Support Flags</h2>
                <div className="flex items-center gap-2">
                  {bulkMsg && <p className="text-xs font-medium text-teal-800">{bulkMsg}</p>}
                  <button
                    type="button"
                    disabled={digestBusy}
                    onClick={() => void handleLoadTrendDigest()}
                    className="rounded-lg border border-purple-300 bg-purple-50 px-3 py-1.5 text-xs font-semibold text-purple-900 hover:bg-purple-100 disabled:opacity-50 cursor-pointer"
                  >
                    {digestBusy ? 'Summarizing...' : 'Generate Aggregate Trend Digest'}
                  </button>
                </div>
              </div>

              {trendDigest && (
                <div className="rounded-2xl border border-purple-200 bg-purple-50/60 p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-purple-950">Cohort Flagged Trend Digest (Aggregate Only · Zero PII)</p>
                    <button
                      type="button"
                      onClick={() => setTrendDigest(null)}
                      className="text-[11px] font-semibold text-purple-800 underline cursor-pointer"
                    >
                      Hide
                    </button>
                  </div>
                  <p className="font-semibold text-slate-900">{trendDigest.headline}</p>
                  <ul className="list-disc ps-5 space-y-0.5 text-slate-700">
                    {trendDigest.insights.map((ins, i) => (
                      <li key={i}>{ins}</li>
                    ))}
                  </ul>
                  <p className="text-purple-900 font-medium">Recommended Focus: {trendDigest.recommendedFocus}</p>
                </div>
              )}

              {/* Bulk Flag Dismissal Action Bar */}
              {selectedKeys.size > 0 && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-teal-200 bg-teal-50/70 p-3">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-950 tabular-nums">
                    <CheckSquareOffset size={18} weight="bold" className="text-teal-700" />
                    {selectedKeys.size} selected
                  </span>
                  <input
                    type="text"
                    value={bulkReason}
                    onChange={(e) => setBulkReason(e.target.value)}
                    placeholder="Shared dismissal reason (min 5 chars)..."
                    className="flex-1 min-w-[200px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => void handleBulkDismiss()}
                    className="rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                  >
                    {bulkBusy ? 'Dismissing...' : 'Bulk Dismiss Selected'}
                  </button>
                </div>
              )}

              {dash.data.topFlags.length === 0 ? (
                <EmptyState title="No active flags" description="No students currently exceed support rule thresholds." />
              ) : (
                <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
                  <table className="w-full text-xs text-start">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                      <tr>
                        <th className="px-3 py-3 text-start w-8">Sel</th>
                        <th className="px-4 py-3 text-start">Student</th>
                        <th className="px-4 py-3 text-start">Subject / Section</th>
                        <th className="px-4 py-3 text-start">Rule</th>
                        <th className="px-4 py-3 text-start">Observed / Threshold</th>
                        <th className="px-4 py-3 text-end">Evidence</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {dash.data.topFlags.map((f) => {
                        const key = flagKeyOf(f);
                        return (
                          <tr key={key} className="hover:bg-slate-50">
                            <td className="px-3 py-3">
                              <input
                                type="checkbox"
                                aria-label={`Select flag for ${f.studentName}`}
                                checked={selectedKeys.has(key)}
                                onChange={() => toggleSelect(key)}
                                className="h-4 w-4 rounded border-slate-300 accent-teal-700"
                              />
                            </td>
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
                                <Eye className="h-4 w-4" strokeWidth={1.75} /> Why?
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'timetable' && (
            <div className="space-y-4">
              <WeeklyTimetableGrid
                endpoint="/api/timetable/week"
                onSelectSlot={(slot) =>
                  setSelectedSlot({
                    sectionId: slot.sectionId,
                    date: slot.date,
                    periodNo: slot.periodNo,
                  })
                }
              />
              {selectedSlot && (
                <RosterGrid
                  sectionId={selectedSlot.sectionId}
                  date={selectedSlot.date}
                  periodNo={selectedSlot.periodNo}
                  onSaved={dash.refetch}
                />
              )}
            </div>
          )}

          {tab === 'leaderboards' && <LeaderboardsView />}

          {tab === 'cases' && (
            <div className="space-y-3">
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
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900">Department Follow-Up Cases</h2>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setOverdueOnly(false)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      !overdueOnly
                        ? 'bg-slate-900 text-white'
                        : 'border border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    All Open ({dash.data.topCases.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setOverdueOnly(true)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      overdueOnly
                        ? 'bg-rose-700 text-white'
                        : 'border border-rose-200 bg-rose-50 text-rose-800'
                    }`}
                  >
                    Overdue Only ({dash.data.kpis.overdueCasesCount})
                  </button>
                </div>
              </div>

              {/* Natural-Language Filter Bar + Deterministic Preview Chips */}
              <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={nlQuery}
                    onChange={(e) => setNlQuery(e.target.value)}
                    placeholder='Filter in plain English (e.g. "overdue open absence cases")...'
                    className="flex-1 min-w-[220px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={nlBusy || nlQuery.trim().length < 2}
                    onClick={() => void handleTranslateFilter()}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                  >
                    {nlBusy ? 'Translating...' : 'Apply NL Filter'}
                  </button>
                  {(nlFilter || overdueOnly) && (
                    <button
                      type="button"
                      onClick={() => {
                        setNlFilter(null);
                        setNlQuery('');
                        setOverdueOnly(false);
                      }}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      Clear Filters
                    </button>
                  )}
                </div>
                {nlFilter && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="font-semibold text-slate-500">Active deterministic filter:</span>
                    {nlFilter.status && (
                      <span className="rounded-full bg-teal-50 border border-teal-200 px-2.5 py-0.5 font-semibold text-teal-800">
                        Status: {nlFilter.status}
                      </span>
                    )}
                    {nlFilter.ruleKey && (
                      <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 font-semibold text-amber-900 font-mono">
                        Rule: {nlFilter.ruleKey}
                      </span>
                    )}
                    {nlFilter.overdueOnly && (
                      <span className="rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 font-semibold text-rose-800">
                        Overdue Only
                      </span>
                    )}
                    {!nlFilter.status && !nlFilter.ruleKey && !nlFilter.overdueOnly && (
                      <span className="text-slate-500">No specific constraint matched — showing all open cases.</span>
                    )}
                  </div>
                )}
              </div>

              {(() => {
                const visible = dash.data.topCases.filter((c) => {
                  if ((overdueOnly || nlFilter?.overdueOnly) && !c.overdue) return false;
                  if (nlFilter?.status && c.status !== nlFilter.status) return false;
                  return true;
                });
                if (visible.length === 0) {
                  return (
                    <EmptyState
                      title={overdueOnly ? 'No overdue cases' : 'No open follow-up cases'}
                      description="Open a case from any flag in the Evidence Drawer."
                    />
                  );
                }
                return (
                  <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
                    {visible.map((c) => (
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
                            #{c.id} · {c.studentName}{' '}
                            <span className="text-xs font-mono text-slate-400">({c.studentCode})</span>
                          </p>
                          <p className="text-xs text-slate-600 mt-0.5">
                            {c.subjectName} ({c.sectionLabel}) · Owner: {c.ownerName}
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
                            Manage
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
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
