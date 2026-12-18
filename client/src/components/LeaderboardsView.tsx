import { useState } from 'react';
import { Crown, Medal, Trophy, Info, ChartLineUp } from '@phosphor-icons/react';
import { apiRequest } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { useQuery } from '../hooks/useQuery';
import { SkeletonShimmer, ErrorBanner, EmptyState } from './States';

interface LeaderboardRow {
  rank: number;
  studentId: number | null;
  displayName: string;
  studentCode: string | null;
  isCurrentUser?: boolean;
  compositeScore: number;
  academicAvg: number;
  attendancePct: number;
  publishedAssessmentCount: number;
  badgeTier: 'Gold' | 'Silver' | 'Bronze' | null;
  trendDelta: number | null;
}

interface MyStanding {
  eligible: boolean;
  rank: number | null;
  totalEligibleStudents: number;
  compositeScore: number | null;
  academicAvg: number | null;
  attendancePct: number | null;
  percentile: number | null;
  pointsToNextRank: number | null;
  gapToTop15?: number | null;
}

interface GlobalLeaderboardData {
  scope: 'global';
  totalEligibleStudents: number;
  formula: string;
  entries: LeaderboardRow[];
  myStanding?: MyStanding;
}

interface SectionLeaderboardData {
  scope: 'section';
  section: {
    sectionId: number;
    sectionLabel: string;
    subjectName: string;
    departmentName: string;
  };
  totalEligibleStudents: number;
  formula: string;
  entries: LeaderboardRow[];
  myStanding?: MyStanding;
}

interface PickerSection {
  sectionId: number;
  sectionLabel: string;
  subjectName: string;
}

function tierBadgeClass(tier: LeaderboardRow['badgeTier']): string {
  if (tier === 'Gold') return 'bg-amber-100 text-amber-900 border-amber-300';
  if (tier === 'Silver') return 'bg-slate-200 text-slate-800 border-slate-300';
  if (tier === 'Bronze') return 'bg-orange-100 text-orange-900 border-orange-300';
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

export function LeaderboardsView() {
  const { user } = useAuth();
  const [scopeTab, setScopeTab] = useState<'global' | 'section'>('global');
  const [selectedSectionId, setSelectedSectionId] = useState<number | null>(null);
  const [showFormula, setShowFormula] = useState(false);

  const globalQuery = useQuery<GlobalLeaderboardData>(
    async (signal) => (await apiRequest<GlobalLeaderboardData>('/api/leaderboards/global', { signal })).data,
    [],
  );

  // Strictly role-scoped section picker
  const sectionsQuery = useQuery<PickerSection[]>(
    async (signal) => {
      if (user?.role === 'student') {
        return (await apiRequest<PickerSection[]>('/api/me/enrolled-sections', { signal })).data;
      }
      const res = await apiRequest<Array<{ id: number; label: string; subjectName: string }>>(
        '/api/sections',
        { signal },
      );
      return res.data.map((s) => ({
        sectionId: s.id,
        sectionLabel: s.label,
        subjectName: s.subjectName,
      }));
    },
    [user?.role],
  );

  const effectiveSectionId =
    selectedSectionId ??
    (sectionsQuery.status === 'success' ? sectionsQuery.data[0]?.sectionId ?? null : null);

  const sectionQuery = useQuery<SectionLeaderboardData | null>(
    async (signal) => {
      if (scopeTab !== 'section' || !effectiveSectionId) return null;
      return (
        await apiRequest<SectionLeaderboardData>(
          `/api/leaderboards/sections/${effectiveSectionId}`,
          { signal },
        )
      ).data;
    },
    [scopeTab, effectiveSectionId],
  );

  const activeData = scopeTab === 'global' ? globalQuery : sectionQuery;
  const entries =
    activeData.status === 'success' && activeData.data ? activeData.data.entries : [];
  const myStanding =
    activeData.status === 'success' && activeData.data ? activeData.data.myStanding : undefined;

  return (
    <div className="space-y-6">
      {/* Scope Switcher & Formula Transparency Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 gap-1">
          <button
            type="button"
            onClick={() => setScopeTab('global')}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              scopeTab === 'global'
                ? 'bg-teal-700 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            All-School Top Performers
          </button>
          <button
            type="button"
            onClick={() => setScopeTab('section')}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              scopeTab === 'section'
                ? 'bg-teal-700 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            My Class Rankings
          </button>
        </div>

        <div className="flex items-center gap-2">
          {scopeTab === 'section' && sectionsQuery.status === 'success' && (
            <select
              aria-label="Select class section"
              value={effectiveSectionId ?? ''}
              onChange={(e) => setSelectedSectionId(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
            >
              {sectionsQuery.data.map((s) => (
                <option key={s.sectionId} value={s.sectionId}>
                  {s.subjectName} — {s.sectionLabel}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setShowFormula((v) => !v)}
            aria-expanded={showFormula}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <Info size={16} weight="duotone" className="text-teal-700" />
            How is Rank Score calculated?
          </button>
        </div>
      </div>

      {/* Formula Transparency Popover */}
      {showFormula && (
        <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4 text-xs text-slate-800 space-y-1">
          <p className="font-bold text-teal-950">Fair Weighted Composite Ranking Formula</p>
          <p>
            <strong className="font-mono">Rank Score = (0.85 × Weighted Assessment Average) + (0.15 × Attendance Consistency)</strong>
          </p>
          <p className="text-slate-600">
            • Eligibility requires at least <strong>2 published assessments</strong> in scope. Assessments are weighted by their max score (e.g. a 50-pt Midterm weighs more than a 20-pt Quiz). Attendance scores Present/Excused = 100%, Late = 75%, Absent = 0%.
          </p>
        </div>
      )}

      {activeData.status === 'loading' && <SkeletonShimmer rows={5} />}
      {activeData.status === 'error' && (
        <ErrorBanner error={activeData.error} onRetry={activeData.refetch} />
      )}

      {activeData.status === 'success' && activeData.data && (
        <>
          {/* Student's Sticky Standing Card */}
          {myStanding && (
            <section className="rounded-2xl border border-amber-300 bg-amber-50/80 p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Trophy size={28} weight="duotone" className="text-[#D97724] shrink-0" />
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-amber-900">
                    Your Current Standing
                  </p>
                  {myStanding.eligible ? (
                    <p className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
                      Rank <span className="font-mono text-lg text-[#D97724]">#{String(myStanding.rank).padStart(2, '0')}</span> of{' '}
                      {myStanding.totalEligibleStudents} eligible students · Composite{' '}
                      <span className="font-mono">{myStanding.compositeScore?.toFixed(2)}%</span>
                    </p>
                  ) : (
                    <p className="text-xs text-slate-700 mt-0.5">
                      Complete at least 2 published assessments in this scope to unlock your ranking.
                    </p>
                  )}
                </div>
              </div>

              {myStanding.eligible && (
                <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                  <span className="rounded-full bg-white border border-amber-200 px-3 py-1 font-bold text-amber-900">
                    Top {Math.max(1, Math.round(100 - (myStanding.percentile ?? 0)))}% (P{myStanding.percentile})
                  </span>
                  {myStanding.pointsToNextRank !== null && myStanding.pointsToNextRank > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-teal-700 px-3 py-1 font-semibold text-white">
                      <ChartLineUp size={14} weight="bold" />
                      +{myStanding.pointsToNextRank.toFixed(2)} pts to next rank
                    </span>
                  )}
                  {myStanding.rank !== null &&
                    myStanding.rank > 15 &&
                    myStanding.gapToTop15 !== undefined &&
                    myStanding.gapToTop15 !== null && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-900 px-3 py-1 font-semibold text-white">
                        +{myStanding.gapToTop15.toFixed(2)} pts to reach #15 (Top 15)
                      </span>
                    )}
                </div>
              )}
            </section>
          )}

          {/* Top-3 Podium Banner */}
          {entries.length >= 3 && (
            <div className="grid md:grid-cols-3 gap-4">
              {entries.slice(0, 3).map((top, idx) => {
                const isFirst = idx === 0;
                return (
                  <div
                    key={`podium-${top.rank}`}
                    className={`rounded-2xl border p-5 flex flex-col justify-between gap-3 ${
                      isFirst
                        ? 'border-[#D97724] bg-amber-50/40'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        {isFirst ? (
                          <Crown size={28} weight="duotone" className="text-[#D97724]" />
                        ) : (
                          <Medal size={26} weight="duotone" className="text-[#1E5F6B]" />
                        )}
                        <div>
                          <span className="font-mono text-xs font-bold text-[#D97724] tabular-nums">
                            #{String(top.rank).padStart(2, '0')} {top.badgeTier}
                          </span>
                          <h3 className="text-sm font-bold text-slate-900">
                            {top.displayName}
                            {top.isCurrentUser && (
                              <span className="rounded bg-teal-700 px-1.5 py-0.5 text-[10px] font-bold text-white ms-1.5">
                                YOU
                              </span>
                            )}
                          </h3>
                          {top.studentCode && (
                            <p className="text-[11px] font-mono text-slate-500">{top.studentCode}</p>
                          )}
                        </div>
                      </div>
                      <span className="font-mono text-lg font-extrabold text-slate-900 tabular-nums">
                        {top.compositeScore.toFixed(1)}%
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px] tabular-nums border-t border-slate-200/70 pt-2.5">
                      <div>
                        <span className="text-slate-500">Academic (85%):</span>{' '}
                        <strong className="text-slate-900">{top.academicAvg.toFixed(1)}%</strong>
                      </div>
                      <div className="text-end">
                        <span className="text-slate-500">Attendance (15%):</span>{' '}
                        <strong className="text-emerald-700">{top.attendancePct.toFixed(1)}%</strong>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Ranked Table */}
          {entries.length === 0 ? (
            <EmptyState
              title="No eligible students yet"
              description="Rankings appear once students have at least 2 published assessments."
            />
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
              <table className="w-full text-xs text-start">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-3 text-start w-16">Rank</th>
                    <th className="px-4 py-3 text-start">Student</th>
                    <th className="px-4 py-3 text-start">Academic Avg</th>
                    <th className="px-4 py-3 text-start">Attendance</th>
                    <th className="px-4 py-3 text-end">Composite Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {entries.map((row) => {
                    const isMe = Boolean(row.isCurrentUser || (row.studentId !== null && user?.id === row.studentId));
                    return (
                      <tr
                        key={`row-${row.rank}`}
                        className={isMe ? 'bg-teal-50/70 font-semibold' : 'hover:bg-slate-50'}
                      >
                        <td className="px-4 py-3 font-mono font-bold tabular-nums">
                          <span className={`inline-block rounded-full border px-2 py-0.5 ${tierBadgeClass(row.badgeTier)}`}>
                            #{String(row.rank).padStart(2, '0')}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-semibold text-slate-900">{row.displayName}</span>{' '}
                          {isMe && (
                            <span className="rounded bg-teal-700 px-1.5 py-0.5 text-[10px] font-bold text-white ms-1">
                              YOU
                            </span>
                          )}
                          {row.studentCode && (
                            <span className="block font-mono text-[11px] text-slate-500">{row.studentCode}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-slate-800">
                          {row.academicAvg.toFixed(1)}%
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-emerald-700">
                          {row.attendancePct.toFixed(1)}%
                        </td>
                        <td className="px-4 py-3 text-end">
                          <div className="inline-flex items-center gap-2.5 justify-end">
                            <div className="hidden sm:block w-24 h-2 rounded-full bg-slate-200 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#1E5F6B]"
                                style={{ width: `${Math.min(100, row.compositeScore)}%` }}
                              />
                            </div>
                            <span className="font-mono font-bold text-slate-900 tabular-nums w-14 text-end">
                              {row.compositeScore.toFixed(2)}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
