import { useState } from 'react';
import { apiRequest } from '../api/client';
import { useQuery } from '../hooks/useQuery';
import { SkeletonShimmer, ErrorBanner } from './States';

/* ============================================================================
   SHARED SVG PRIMITIVES (Light & Obsidian Dark Mode Native — Zero White Boxes)
   ============================================================================ */

function DonutChart({
  segments,
  centerLabel,
  centerValue,
  ariaLabel,
}: {
  segments: Array<{ label: string; value: number; color: string }>;
  centerLabel: string;
  centerValue: string;
  ariaLabel: string;
}) {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-wrap items-center gap-5">
      <svg
        width="112"
        height="112"
        viewBox="0 0 112 112"
        role="img"
        aria-label={ariaLabel}
        className="shrink-0"
      >
        <circle
          cx="56"
          cy="56"
          r={radius}
          fill="none"
          stroke="var(--border-subtle)"
          strokeWidth="14"
        />
        {total > 0 &&
          segments.map((seg) => {
            if (seg.value <= 0) return null;
            const len = (seg.value / total) * circumference;
            const dashOffset = -offset;
            offset += len;
            return (
              <circle
                key={seg.label}
                cx="56"
                cy="56"
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth="14"
                strokeDasharray={`${len} ${circumference - len}`}
                strokeDashoffset={dashOffset}
                transform="rotate(-90 56 56)"
              />
            );
          })}
        <text
          x="56"
          y="53"
          textAnchor="middle"
          fill="var(--text-primary)"
          className="text-sm font-bold font-mono"
        >
          {centerValue}
        </text>
        <text
          x="56"
          y="67"
          textAnchor="middle"
          fill="var(--text-secondary)"
          className="text-[9px] uppercase"
        >
          {centerLabel}
        </text>
      </svg>

      <div className="space-y-1.5 text-xs flex-1 min-w-[140px]">
        {segments.map((seg) => (
          <div key={seg.label} className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-slate-700">
              <span
                className="h-2.5 w-2.5 rounded-full shrink-0"
                style={{ backgroundColor: seg.color }}
                aria-hidden="true"
              />
              {seg.label}
            </span>
            <span className="font-mono font-bold text-slate-900 tabular-nums">{seg.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function SparklineChart({
  points,
  color = '#1E5F6B',
  unit = '%',
  ariaLabel,
}: {
  points: Array<{ label: string; value: number }>;
  color?: string;
  unit?: string;
  ariaLabel: string;
}) {
  if (points.length === 0) {
    return <p className="text-xs text-slate-500">Not enough historical points yet.</p>;
  }

  const width = 280;
  const height = 84;
  const padX = 12;
  const padY = 12;
  const maxVal = Math.max(1, ...points.map((p) => p.value));
  const minVal = Math.min(0, ...points.map((p) => p.value));
  const range = Math.max(1, maxVal - minVal);

  const coords = points.map((p, idx) => {
    const x =
      points.length === 1
        ? width / 2
        : padX + (idx / (points.length - 1)) * (width - padX * 2);
    const y = height - padY - ((p.value - minVal) / range) * (height - padY * 2);
    return { x, y, ...p };
  });

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');

  return (
    <div className="space-y-2">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-24 overflow-visible"
        role="img"
        aria-label={ariaLabel}
      >
        <line
          x1={padX}
          y1={height - padY}
          x2={width - padX}
          y2={height - padY}
          stroke="var(--border-subtle)"
          strokeWidth="1"
        />
        <polyline
          fill="none"
          stroke={color}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polyline}
        />
        {coords.map((c) => (
          <circle key={c.label} cx={c.x} cy={c.y} r="3.5" fill={color}>
            <title>{`${c.label}: ${c.value}${unit}`}</title>
          </circle>
        ))}
      </svg>
      <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 tabular-nums">
        <span>{points[0]?.label}</span>
        <span>
          Latest: <strong className="text-slate-900">{points[points.length - 1]?.value}{unit}</strong>
        </span>
      </div>
    </div>
  );
}

/* ============================================================================
   1. STUDENT PORTAL ANALYTICS
   ============================================================================ */
interface StudentAnalyticsData {
  subjectComparison: Array<{
    sectionId: number;
    subjectName: string;
    sectionLabel: string;
    studentAvg: number | null;
    classAvg: number | null;
  }>;
  attendanceBreakdown: { Present: number; Late: number; Excused: number; Absent: number };
  weeklyAttendanceTrend: Array<{ weekStart: string; attendanceRate: number; totalSessions: number }>;
}

export function StudentAnalyticsPanel() {
  const query = useQuery<StudentAnalyticsData>(
    async (signal) => (await apiRequest<StudentAnalyticsData>('/api/me/analytics', { signal })).data,
    [],
  );

  if (query.status === 'loading') return <SkeletonShimmer rows={3} />;
  if (query.status === 'error') return <ErrorBanner error={query.error} onRetry={query.refetch} />;

  const { subjectComparison, attendanceBreakdown, weeklyAttendanceTrend } = query.data;
  const totalSessions =
    attendanceBreakdown.Present +
    attendanceBreakdown.Late +
    attendanceBreakdown.Excused +
    attendanceBreakdown.Absent;

  return (
    <div className="grid lg:grid-cols-2 gap-4">
      {/* Subject vs Anonymous Class Mean */}
      <section className="print-card rounded-2xl border border-stone-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">Your Score vs. Class Average</h2>
          <div className="flex items-center gap-3 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#D97724]" /> You
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#1E5F6B]" /> Class Mean
            </span>
          </div>
        </div>
        <div className="space-y-3">
          {subjectComparison.map((s) => (
            <div key={s.sectionId} className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="font-semibold text-slate-800">{s.subjectName}</span>
                <span className="font-mono tabular-nums text-slate-600">
                  {s.studentAvg ?? 0}% vs {s.classAvg ?? 0}%
                </span>
              </div>
              <div className="space-y-1">
                <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#D97724]"
                    style={{ width: `${Math.min(100, s.studentAvg ?? 0)}%` }}
                  />
                </div>
                <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#1E5F6B]"
                    style={{ width: `${Math.min(100, s.classAvg ?? 0)}%` }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Attendance Donut + 6-Week Sparkline */}
      <section className="print-card rounded-2xl border border-stone-200 bg-white p-5 space-y-4">
        <h2 className="text-sm font-bold text-slate-900">Attendance Breakdown &amp; 6-Week Trend</h2>
        <DonutChart
          ariaLabel="Student attendance status breakdown"
          centerLabel="Sessions"
          centerValue={String(totalSessions)}
          segments={[
            { label: 'Present', value: attendanceBreakdown.Present, color: '#059669' },
            { label: 'Late', value: attendanceBreakdown.Late, color: '#d97706' },
            { label: 'Excused', value: attendanceBreakdown.Excused, color: '#0284c7' },
            { label: 'Absent', value: attendanceBreakdown.Absent, color: '#e11d48' },
          ]}
        />
        <div className="border-t border-slate-200 pt-3">
          <SparklineChart
            ariaLabel="6-week rolling attendance percentage trend"
            color="#059669"
            points={weeklyAttendanceTrend.map((w) => ({ label: w.weekStart, value: w.attendanceRate }))}
          />
        </div>
      </section>
    </div>
  );
}

/* ============================================================================
   2. TEACHER ANALYTICS (Polished Score Distribution & Multi-Week Attendance)
   ============================================================================ */
interface TeacherAnalyticsData {
  sections: Array<{ sectionId: number; sectionLabel: string; subjectName: string }>;
  selectedSectionId: number | null;
  totalGradedCount: number;
  passRatePct: number;
  targetAttendancePct: number;
  attendanceDeltaVsPriorWeek: number | null;
  scoreDistribution: Array<{ label: string; count: number; pctShare: number }>;
  weeklyAttendanceTrend: Array<{
    weekStart: string;
    weekLabel: string;
    attendanceRate: number;
    totalSessions: number;
    totalRecords: number;
  }>;
}

export function TeacherAnalyticsPanel() {
  const [sectionFilter, setSectionFilter] = useState<string>('');
  const [hoveredBucket, setHoveredBucket] = useState<number | null>(null);
  const [hoveredWeek, setHoveredWeek] = useState<number | null>(null);

  const query = useQuery<TeacherAnalyticsData>(
    async (signal) => {
      const qs = sectionFilter ? `?sectionId=${sectionFilter}` : '';
      return (
        await apiRequest<TeacherAnalyticsData>(`/api/dashboard/teacher/analytics${qs}`, { signal })
      ).data;
    },
    [sectionFilter],
  );

  if (query.status === 'loading') return <SkeletonShimmer rows={2} />;
  if (query.status === 'error') return <ErrorBanner error={query.error} onRetry={query.refetch} />;

  const {
    sections,
    totalGradedCount,
    passRatePct,
    targetAttendancePct,
    attendanceDeltaVsPriorWeek,
    scoreDistribution,
    weeklyAttendanceTrend,
  } = query.data;

  const maxBucket = Math.max(1, ...scoreDistribution.map((b) => b.count));

  // Build SVG coordinates for multi-week attendance area chart
  const chartW = 360;
  const chartH = 132;
  const padL = 32;
  const padR = 14;
  const padT = 14;
  const padB = 24;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;
  const yMin = 70;
  const yMax = 100;

  const yOf = (val: number) => {
    const clamped = Math.max(yMin, Math.min(yMax, val));
    return padT + plotH - ((clamped - yMin) / (yMax - yMin)) * plotH;
  };

  const attPoints = weeklyAttendanceTrend.map((w, idx) => {
    const x =
      weeklyAttendanceTrend.length <= 1
        ? padL + plotW / 2
        : padL + (idx / (weeklyAttendanceTrend.length - 1)) * plotW;
    return { x, y: yOf(w.attendanceRate), ...w };
  });

  const linePath = attPoints
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const areaPath =
    attPoints.length >= 2
      ? `${linePath} L ${attPoints[attPoints.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${attPoints[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : '';

  const targetY = yOf(targetAttendancePct);
  const activeWeekPoint = hoveredWeek !== null ? attPoints[hoveredWeek] : null;
  const activeBucketObj = hoveredBucket !== null ? scoreDistribution[hoveredBucket] : null;

  return (
    <div className="grid lg:grid-cols-2 gap-4">
      {/* Published Score Distribution */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Published Score Distribution</h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] tabular-nums">
              <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 font-semibold text-emerald-800">
                Pass Rate (&ge;65%): {passRatePct}%
              </span>
              <span className="text-slate-500">{totalGradedCount} graded entries</span>
            </div>
          </div>

          {sections.length > 0 && (
            <select
              aria-label="Filter score distribution by section"
              value={sectionFilter}
              onChange={(e) => setSectionFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium"
            >
              <option value="">All My Sections</option>
              {sections.map((s) => (
                <option key={s.sectionId} value={String(s.sectionId)}>
                  {s.subjectName} — {s.sectionLabel}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Interactive Tooltip Readout */}
        <div className="min-h-[22px] text-xs font-mono tabular-nums text-slate-600" aria-live="polite">
          {activeBucketObj ? (
            <span>
              Bracket <strong className="text-slate-900">{activeBucketObj.label}</strong>:{' '}
              <strong className="text-teal-700">{activeBucketObj.count} students</strong> ({activeBucketObj.pctShare}%)
            </span>
          ) : (
            <span className="text-[11px] text-slate-500">Hover or focus any bar to inspect exact share</span>
          )}
        </div>

        <div className="grid grid-cols-5 gap-2.5 items-end h-36 pt-2">
          {scoreDistribution.map((b, idx) => {
            const pct = Math.max(8, Math.round((b.count / maxBucket) * 100));
            const color = idx === 0 ? '#e11d48' : idx === 1 ? '#D97724' : '#1E5F6B';
            const isHovered = hoveredBucket === idx;
            return (
              <button
                key={b.label}
                type="button"
                onMouseEnter={() => setHoveredBucket(idx)}
                onMouseLeave={() => setHoveredBucket(null)}
                onFocus={() => setHoveredBucket(idx)}
                onBlur={() => setHoveredBucket(null)}
                aria-label={`${b.label}: ${b.count} students (${b.pctShare}%)`}
                className="flex flex-col items-center gap-1 h-full justify-end group outline-none"
              >
                <span className="text-[11px] font-mono font-bold text-slate-800 tabular-nums">
                  {b.count}
                </span>
                <div
                  className="w-full rounded-t-xl transition-opacity"
                  style={{
                    height: `${pct}%`,
                    backgroundColor: color,
                    opacity: hoveredBucket === null || isHovered ? 1 : 0.55,
                  }}
                />
                <span className="text-[10px] font-mono text-slate-500">{b.label}</span>
              </button>
            );
          })}
        </div>

        <table className="sr-only">
          <caption>Published Score Distribution Summary</caption>
          <tbody>
            {scoreDistribution.map((b) => (
              <tr key={b.label}>
                <th>{b.label}</th>
                <td>{b.count} students ({b.pctShare}%)</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Weekly Attendance Trend (Multi-Week Area Chart + 90% Target Line + Delta Badge) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Weekly Attendance Trend (My Sections)</h2>
            <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
              {weeklyAttendanceTrend.length}-week trajectory · School target: {targetAttendancePct}%
            </p>
          </div>
          {attendanceDeltaVsPriorWeek !== null && (
            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-mono font-bold tabular-nums ${
                attendanceDeltaVsPriorWeek >= 0
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}
            >
              {attendanceDeltaVsPriorWeek >= 0 ? `+${attendanceDeltaVsPriorWeek}%` : `${attendanceDeltaVsPriorWeek}%`} vs prior wk
            </span>
          )}
        </div>

        {/* Interactive Point Readout */}
        <div className="min-h-[22px] text-xs font-mono tabular-nums text-slate-600" aria-live="polite">
          {activeWeekPoint ? (
            <span>
              <strong className="text-slate-900">{activeWeekPoint.weekLabel}</strong> ({activeWeekPoint.weekStart}):{' '}
              <strong className="text-teal-700">{activeWeekPoint.attendanceRate}%</strong> ·{' '}
              {activeWeekPoint.totalSessions} sessions
            </span>
          ) : (
            <span className="text-[11px] text-slate-500">Hover or focus any week marker for exact rate &amp; sessions</span>
          )}
        </div>

        {attPoints.length === 0 ? (
          <p className="text-xs text-slate-500">No attendance history yet.</p>
        ) : (
          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="w-full h-36 overflow-visible"
            role="img"
            aria-label="Multi-week attendance percentage trend with 90 percent target reference line"
          >
            <defs>
              <linearGradient id="darbAttArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1E5F6B" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#1E5F6B" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {/* Horizontal gridlines & Y ticks */}
            {[70, 80, 90, 100].map((tick) => {
              const ty = yOf(tick);
              return (
                <g key={tick}>
                  <line
                    x1={padL}
                    y1={ty}
                    x2={chartW - padR}
                    y2={ty}
                    stroke="var(--border-subtle)"
                    strokeWidth="1"
                  />
                  <text
                    x={padL - 6}
                    y={ty + 3}
                    textAnchor="end"
                    fill="var(--text-secondary)"
                    className="text-[9px] font-mono"
                  >
                    {tick}%
                  </text>
                </g>
              );
            })}

            {/* Dashed 90% Target Line */}
            <line
              x1={padL}
              y1={targetY}
              x2={chartW - padR}
              y2={targetY}
              stroke="#D97724"
              strokeWidth="1.5"
              strokeDasharray="4 3"
            />

            {/* Area Fill & Trend Line */}
            {areaPath && <path d={areaPath} fill="url(#darbAttArea)" />}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke="#1E5F6B"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Interactive Data-Point Markers & X Labels */}
            {attPoints.map((pt, idx) => (
              <g
                key={pt.weekStart}
                tabIndex={0}
                role="button"
                aria-label={`${pt.weekLabel} (${pt.weekStart}): ${pt.attendanceRate}%, ${pt.totalSessions} sessions`}
                onMouseEnter={() => setHoveredWeek(idx)}
                onMouseLeave={() => setHoveredWeek(null)}
                onFocus={() => setHoveredWeek(idx)}
                onBlur={() => setHoveredWeek(null)}
                className="cursor-pointer outline-none"
              >
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={hoveredWeek === idx ? 5.5 : 3.8}
                  fill={pt.attendanceRate >= targetAttendancePct ? '#1E5F6B' : '#D97724'}
                  stroke="var(--bg-surface)"
                  strokeWidth="1.5"
                />
                <text
                  x={pt.x}
                  y={chartH - 6}
                  textAnchor="middle"
                  fill="var(--text-secondary)"
                  className="text-[9px] font-mono"
                >
                  {pt.weekLabel}
                </text>
              </g>
            ))}
          </svg>
        )}

        <table className="sr-only">
          <caption>Weekly Attendance Trend Summary</caption>
          <tbody>
            {weeklyAttendanceTrend.map((w) => (
              <tr key={w.weekStart}>
                <th>{w.weekLabel} ({w.weekStart})</th>
                <td>{w.attendanceRate}% across {w.totalSessions} sessions</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

/* ============================================================================
   3. HEAD TEACHER DEPARTMENT ANALYTICS
   ============================================================================ */
interface DepartmentAnalyticsData {
  subjectBenchmarks: Array<{
    subjectId: number;
    subjectName: string;
    averageScorePct: number | null;
    attendanceRate: number;
  }>;
  flagBreakdown: { absence_threshold: number; low_score: number; progress_decline: number };
  caseBreakdown: { Open: number; InProgress: number; Closed: number; Cancelled: number };
}

export function DepartmentAnalyticsPanel() {
  const query = useQuery<DepartmentAnalyticsData>(
    async (signal) =>
      (await apiRequest<DepartmentAnalyticsData>('/api/dashboard/department/analytics', { signal }))
        .data,
    [],
  );

  if (query.status === 'loading') return <SkeletonShimmer rows={2} />;
  if (query.status === 'error') return <ErrorBanner error={query.error} onRetry={query.refetch} />;

  const { subjectBenchmarks, flagBreakdown, caseBreakdown } = query.data;
  const totalFlags =
    flagBreakdown.absence_threshold + flagBreakdown.low_score + flagBreakdown.progress_decline;

  return (
    <div className="grid lg:grid-cols-2 gap-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <h2 className="text-sm font-bold text-slate-900">Subject-vs-Subject Department Benchmark</h2>
        <div className="space-y-3">
          {subjectBenchmarks.map((s) => (
            <div key={s.subjectId} className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="font-semibold text-slate-900">{s.subjectName}</span>
                <span className="font-mono text-slate-600 tabular-nums">
                  Avg {s.averageScorePct ?? 0}% · Att {s.attendanceRate}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#D97724]"
                  style={{ width: `${Math.min(100, s.averageScorePct ?? 0)}%` }}
                />
              </div>
              <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#1E5F6B]"
                  style={{ width: `${Math.min(100, s.attendanceRate)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <h2 className="text-sm font-bold text-slate-900">Support Flag &amp; Case Velocity</h2>
        <DonutChart
          ariaLabel="Department active flags by rule category"
          centerLabel="Flags"
          centerValue={String(totalFlags)}
          segments={[
            { label: 'Absence Rule', value: flagBreakdown.absence_threshold, color: '#e11d48' },
            { label: 'Low Score Rule', value: flagBreakdown.low_score, color: '#D97724' },
            { label: 'Progress Decline', value: flagBreakdown.progress_decline, color: '#1E5F6B' },
          ]}
        />
        <div className="grid grid-cols-4 gap-2 border-t border-slate-200 pt-3 text-center text-xs tabular-nums">
          {(
            [
              ['Open', caseBreakdown.Open],
              ['In Progress', caseBreakdown.InProgress],
              ['Closed', caseBreakdown.Closed],
              ['Cancelled', caseBreakdown.Cancelled],
            ] as const
          ).map(([lbl, val]) => (
            <div key={lbl} className="rounded-lg bg-slate-50 border border-slate-200 py-2">
              <p className="text-[10px] text-slate-500">{lbl}</p>
              <p className="font-mono font-bold text-slate-900">{val}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

/* ============================================================================
   4. ADMIN SCHOOL ANALYTICS (Department Matrix & 14-Day Audit Sparkline)
   ============================================================================ */
interface SchoolAnalyticsData {
  departmentMatrix: Array<{
    departmentId: number;
    departmentName: string;
    sectionCount: number;
    enrolledSeats: number;
    totalCapacity: number;
    fillRatePct: number;
    attendanceRate: number;
    averageScorePct: number | null;
  }>;
  schoolFillRatePct: number;
  auditActivity14d: Array<{ date: string; count: number }>;
}

export function SchoolAnalyticsPanel() {
  const query = useQuery<SchoolAnalyticsData>(
    async (signal) =>
      (await apiRequest<SchoolAnalyticsData>('/api/dashboard/school/analytics', { signal })).data,
    [],
  );

  if (query.status === 'loading') return <SkeletonShimmer rows={2} />;
  if (query.status === 'error') return <ErrorBanner error={query.error} onRetry={query.refetch} />;

  return (
    <div className="grid lg:grid-cols-3 gap-4">
      <section className="lg:col-span-2 rounded-2xl border border-slate-300 bg-white p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">Department Performance &amp; Capacity Matrix</h2>
          <span className="rounded-full bg-teal-50 border border-teal-200 px-2.5 py-0.5 text-xs font-mono font-bold text-teal-900 tabular-nums">
            School Fill: {query.data.schoolFillRatePct}%
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-start">
            <thead className="bg-slate-100 border-b border-slate-200 text-slate-600 uppercase">
              <tr>
                <th className="px-3 py-2 text-start">Department</th>
                <th className="px-3 py-2 text-start">Attendance</th>
                <th className="px-3 py-2 text-start">Avg Grade</th>
                <th className="px-3 py-2 text-end">Seat Fill</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {query.data.departmentMatrix.map((d) => (
                <tr key={d.departmentId}>
                  <td className="px-3 py-2.5 font-semibold text-slate-900">{d.departmentName}</td>
                  <td className="px-3 py-2.5 font-mono tabular-nums text-emerald-700">{d.attendanceRate}%</td>
                  <td className="px-3 py-2.5 font-mono tabular-nums text-slate-800">
                    {d.averageScorePct !== null ? `${d.averageScorePct}%` : '—'}
                  </td>
                  <td className="px-3 py-2.5 text-end font-mono tabular-nums">
                    {d.enrolledSeats}/{d.totalCapacity} ({d.fillRatePct}%)
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-300 bg-white p-5 space-y-3">
        <h2 className="text-sm font-bold text-slate-900">14-Day Audit Activity</h2>
        <SparklineChart
          ariaLabel="14-day audit log volume sparkline"
          color="#D97724"
          unit=" events"
          points={query.data.auditActivity14d.map((a) => ({ label: a.date.slice(5), value: a.count }))}
        />
      </section>
    </div>
  );
}
