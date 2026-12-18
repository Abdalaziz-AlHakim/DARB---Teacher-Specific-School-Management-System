import { useState } from 'react';
import { ChevronLeft, ChevronRight, CalendarDays, MapPin } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useQuery } from '../hooks/useQuery';
import { SkeletonShimmer, ErrorBanner, EmptyState } from './States';

export interface WeeklySlot {
  slotId: number;
  weekday: number;
  date: string;
  periodNo: number;
  sectionId: number;
  sectionLabel: string;
  roomLabel: string;
  subjectName: string;
  subjectCode: string;
  departmentName: string;
  teacherName: string;
  enrolledCount: number;
  attendanceStatus?: 'Finished' | 'Unlogged' | 'Unrecorded' | 'Pending' | 'Upcoming';
  attendanceSubLabel?: string;
}

interface WeeklyTimetableResponse {
  weekStart: string;
  weekEnd: string;
  today: string;
  days: Array<{
    weekday: number;
    dayName: string;
    date: string;
    isToday: boolean;
  }>;
  periods: number[];
  slots: WeeklySlot[];
}

function shiftWeekISO(isoDate: string, deltaWeeks: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaWeeks * 7);
  return d.toISOString().slice(0, 10);
}

const STATUS_STYLE: Record<string, { cls: string; prefix: string }> = {
  Finished: { cls: 'bg-emerald-50 text-emerald-800 border-emerald-200', prefix: '✓ ' },
  Unlogged: { cls: 'bg-rose-50 text-rose-800 border-rose-200', prefix: '! ' },
  Unrecorded: { cls: 'bg-slate-700 text-white border-slate-600', prefix: '— ' },
  Pending: { cls: 'bg-amber-50 text-amber-800 border-amber-200', prefix: '' },
  Upcoming: { cls: 'bg-slate-100 text-slate-700 border-slate-200', prefix: '' },
};

export function WeeklyTimetableGrid({
  endpoint,
  onSelectSlot,
}: {
  endpoint: '/api/me/timetable/week' | '/api/timetable/week';
  onSelectSlot?: (slot: WeeklySlot) => void;
}) {
  const [weekStart, setWeekStart] = useState<string | undefined>(undefined);

  const query = useQuery<WeeklyTimetableResponse>(
    async (signal) => {
      const qs = weekStart ? `?weekStart=${weekStart}` : '';
      return (await apiRequest<WeeklyTimetableResponse>(`${endpoint}${qs}`, { signal })).data;
    },
    [endpoint, weekStart],
  );

  if (query.status === 'loading') return <SkeletonShimmer rows={6} />;
  if (query.status === 'error') return <ErrorBanner error={query.error} onRetry={query.refetch} />;

  const { days, periods, slots } = query.data;

  // Map `${weekday}:${periodNo}` -> WeeklySlot[]
  const cellMap = new Map<string, WeeklySlot[]>();
  for (const s of slots) {
    const k = `${s.weekday}:${s.periodNo}`;
    const list = cellMap.get(k) ?? [];
    list.push(s);
    cellMap.set(k, list);
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4 bg-slate-50/70">
        <div>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-teal-700" strokeWidth={1.75} />
            Weekly Timetable (Sunday – Thursday)
          </h2>
          <p className="text-xs text-slate-500 tabular-nums mt-0.5">
            {query.data.weekStart} to {query.data.weekEnd}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setWeekStart(shiftWeekISO(query.data.weekStart, -1))}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <ChevronLeft className="h-4 w-4" /> Previous Week
          </button>
          <button
            type="button"
            onClick={() => setWeekStart(undefined)}
            className="rounded-lg border border-teal-700 bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
          >
            This Week
          </button>
          <button
            type="button"
            onClick={() => setWeekStart(shiftWeekISO(query.data.weekStart, 1))}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            Next Week <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {slots.length === 0 ? (
        <div className="p-6">
          <EmptyState
            title="No scheduled periods"
            description="No timetable slots are assigned for your scope in this school week."
          />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse min-w-[780px]">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="w-20 px-3 py-3 text-start font-semibold text-slate-600 border-e border-slate-200">
                  Period
                </th>
                {days.map((d) => (
                  <th
                    key={d.weekday}
                    className={`px-3 py-3 text-start font-semibold border-e border-slate-200 last:border-e-0 ${
                      d.isToday ? 'bg-teal-50/70 text-teal-900' : 'text-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span>{d.dayName}</span>
                      {d.isToday && (
                        <span className="rounded-full bg-teal-700 px-2 py-0.5 text-[10px] font-bold text-white">
                          Today
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 tabular-nums mt-0.5">
                      {d.date}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {periods.map((p) => (
                <tr key={p}>
                  <td className="px-3 py-3 font-bold text-slate-700 tabular-nums border-e border-slate-200 bg-slate-50/40">
                    P{p}
                  </td>
                  {days.map((d) => {
                    const items = cellMap.get(`${d.weekday}:${p}`) ?? [];
                    return (
                      <td
                        key={`${d.weekday}-${p}`}
                        className={`p-2 align-top border-e border-slate-200 last:border-e-0 ${
                          d.isToday ? 'bg-teal-50/20' : ''
                        }`}
                      >
                        {items.length === 0 ? (
                          <span className="text-slate-300 select-none">—</span>
                        ) : (
                          <div className="space-y-1.5">
                            {items.map((slot) => (
                              <button
                                key={slot.slotId}
                                type="button"
                                disabled={!onSelectSlot}
                                onClick={() => onSelectSlot?.(slot)}
                                className={`w-full rounded-xl border border-slate-200 bg-white p-2.5 text-start transition-colors ${
                                  onSelectSlot ? 'hover:border-teal-600 cursor-pointer' : 'cursor-default'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="font-bold text-slate-900 truncate">
                                    {slot.subjectName}
                                  </span>
                                  {slot.attendanceStatus && (
                                    <span
                                      title={slot.attendanceSubLabel ?? slot.attendanceStatus}
                                      className={`rounded-full border px-1.5 py-0.5 text-[10px] font-semibold shrink-0 ${
                                        STATUS_STYLE[slot.attendanceStatus]?.cls ?? ''
                                      }`}
                                    >
                                      {STATUS_STYLE[slot.attendanceStatus]?.prefix ?? ''}
                                      {slot.attendanceStatus}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-600 mt-0.5">
                                  {slot.sectionLabel} · {slot.teacherName}
                                </p>
                                <p className="text-[11px] text-slate-500 mt-0.5 inline-flex items-center gap-1 tabular-nums">
                                  <MapPin className="h-3 w-3 text-teal-700" />
                                  {slot.roomLabel} · {slot.enrolledCount} students
                                </p>
                              </button>
                            ))}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
