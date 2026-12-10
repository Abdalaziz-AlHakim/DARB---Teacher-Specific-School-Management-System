import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Check, AlertCircle, Lock } from 'lucide-react';
import { Checks, FloppyDisk } from '@phosphor-icons/react';
import { apiRequest, ApiError } from '../api/client';
import { useQuery } from '../hooks/useQuery';
import { SkeletonShimmer, ErrorBanner, EmptyState } from './States';

type AttendanceStatus = 'Present' | 'Absent' | 'Late' | 'Excused';

interface RosterRow {
  studentId: number;
  studentCode: string;
  displayName: string;
  status: AttendanceStatus;
  recorded: boolean;
}

interface SessionRosterResponse {
  sectionId: number;
  sectionLabel: string;
  subjectName: string;
  date: string;
  periodNo: number;
  sessionId: number | null;
  version: number;
  exists: boolean;
  editable: boolean;
  daysOld: number;
  roster: RosterRow[];
}

const STATUSES: Array<{ key: AttendanceStatus; short: string; symbol: string; activeCls: string }> = [
  { key: 'Present', short: 'P', symbol: '✓', activeCls: 'bg-emerald-600 text-white border-emerald-600 shadow-xs' },
  { key: 'Absent', short: 'A', symbol: '✕', activeCls: 'bg-rose-600 text-white border-rose-600 shadow-xs' },
  { key: 'Late', short: 'L', symbol: '◷', activeCls: 'bg-amber-500 text-white border-amber-500 shadow-xs' },
  { key: 'Excused', short: 'E', symbol: '◆', activeCls: 'bg-sky-600 text-white border-sky-600 shadow-xs' },
];

export function RosterGrid({
  sectionId,
  date,
  periodNo,
  onSaved,
}: {
  sectionId: number;
  date: string;
  periodNo: number;
  onSaved?: () => void;
}) {
  const prefersReduced = useReducedMotion();
  const query = useQuery<SessionRosterResponse>(
    async (signal) => {
      const res = await apiRequest<SessionRosterResponse>(
        `/api/sections/${sectionId}/attendance/${date}/${periodNo}`,
        { signal },
      );
      return res.data;
    },
    [sectionId, date, periodNo],
  );

  const [entries, setEntries] = useState<Record<number, AttendanceStatus>>({});
  const [version, setVersion] = useState<number>(0);
  const [dirty, setDirty] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastEditedId, setLastEditedId] = useState<number | null>(null);
  const rowRefs = useRef<Array<HTMLTableRowElement | null>>([]);

  useEffect(() => {
    if (query.status === 'success') {
      const map: Record<number, AttendanceStatus> = {};
      for (const r of query.data.roster) {
        map[r.studentId] = r.status;
      }
      setEntries(map);
      setVersion(query.data.version);
      setDirty(false);
      setSaveState('idle');
      setSaveError(null);
    }
  }, [query.status, query.data]);

  function setStatus(studentId: number, status: AttendanceStatus) {
    setEntries((prev) => ({ ...prev, [studentId]: status }));
    setDirty(true);
    setSaveState('idle');
    setSaveError(null);
    setLastEditedId(studentId);
    window.setTimeout(() => {
      setLastEditedId((curr) => (curr === studentId ? null : curr));
    }, 220);
  }

  function markAllPresent() {
    if (query.status !== 'success') return;
    const next: Record<number, AttendanceStatus> = {};
    for (const r of query.data.roster) next[r.studentId] = 'Present';
    setEntries(next);
    setDirty(true);
    setSaveState('idle');
    setSaveError(null);
  }

  function handleRowKeyDown(e: KeyboardEvent<HTMLTableRowElement>, idx: number, studentId: number) {
    if (query.status !== 'success' || !query.data.editable) return;
    const key = e.key.toLowerCase();
    if (key === 'p') {
      e.preventDefault();
      setStatus(studentId, 'Present');
    } else if (key === 'a') {
      e.preventDefault();
      setStatus(studentId, 'Absent');
    } else if (key === 'l') {
      e.preventDefault();
      setStatus(studentId, 'Late');
    } else if (key === 'e') {
      e.preventDefault();
      setStatus(studentId, 'Excused');
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      rowRefs.current[Math.min(query.data.roster.length - 1, idx + 1)]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      rowRefs.current[Math.max(0, idx - 1)]?.focus();
    }
  }

  async function handleSave() {
    if (query.status !== 'success') return;
    setSaveState('saving');
    setSaveError(null);
    try {
      const payload = {
        ...(version > 0 ? { expectedVersion: version } : {}),
        entries: query.data.roster.map((r) => ({
          studentId: r.studentId,
          status: entries[r.studentId] ?? 'Present',
        })),
      };
      const res = await apiRequest<{ version: number; changedCount: number }>(
        `/api/sections/${sectionId}/attendance/${date}/${periodNo}`,
        { method: 'PUT', body: payload },
      );
      setVersion(res.data.version);
      setDirty(false);
      setSaveState('saved');
      onSaved?.();
    } catch (err) {
      // Preserve all user inputs on failure!
      setSaveState('error');
      setSaveError(
        err instanceof ApiError
          ? `Not saved: ${err.message} (Req: ${err.requestId})`
          : 'Not saved: network error',
      );
    }
  }

  if (query.status === 'loading') return <SkeletonShimmer rows={6} />;
  if (query.status === 'error') return <ErrorBanner error={query.error} onRetry={query.refetch} />;
  if (query.data.roster.length === 0) {
    return <EmptyState title="No enrolled students" description="This section has no active enrollments." />;
  }

  const counts = { Present: 0, Absent: 0, Late: 0, Excused: 0 };
  for (const r of query.data.roster) {
    const st = entries[r.studentId] ?? 'Present';
    counts[st] += 1;
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4 bg-slate-50/70">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            {query.data.subjectName} — {query.data.sectionLabel}
          </h3>
          <p className="text-xs text-slate-500">
            Date: <span className="font-mono">{date}</span> · Period {periodNo} ·{' '}
            {query.data.roster.length} students · Keyboard: <kbd className="rounded bg-slate-200 px-1">P</kbd>{' '}
            <kbd className="rounded bg-slate-200 px-1">A</kbd>{' '}
            <kbd className="rounded bg-slate-200 px-1">L</kbd>{' '}
            <kbd className="rounded bg-slate-200 px-1">E</kbd> &amp; ↑/↓
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!query.data.editable ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700">
              <Lock className="h-3.5 w-3.5" /> Locked (&gt; 7 days)
            </span>
          ) : (
            <>
              <button
                type="button"
                onClick={markAllPresent}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                <Checks size={16} weight="bold" className="text-emerald-700" />
                Mark all present
              </button>
              <button
                type="button"
                disabled={saveState === 'saving'}
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                <FloppyDisk size={16} weight="bold" />
                {saveState === 'saving' ? 'Saving...' : 'Save Attendance'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Live Save Status & Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2 text-xs">
        <div className="flex gap-3 font-medium">
          <span className="text-emerald-700">Present: {counts.Present}</span>
          <span className="text-rose-700">Absent: {counts.Absent}</span>
          <span className="text-amber-700">Late: {counts.Late}</span>
          <span className="text-sky-700">Excused: {counts.Excused}</span>
        </div>
        <div aria-live="polite">
          {saveState === 'saving' && <span className="text-indigo-700 font-medium">Saving...</span>}
          {saveState === 'saved' && !dirty && (
            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
              <Check className="h-3.5 w-3.5" /> Saved (v{version})
            </span>
          )}
          {dirty && saveState !== 'saving' && (
            <span className="text-amber-700 font-medium">Unsaved changes</span>
          )}
          {saveState === 'error' && saveError && (
            <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
              <AlertCircle className="h-3.5 w-3.5" /> {saveError}
            </span>
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm text-start" role="grid" aria-label="Student attendance roster">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-2.5 text-start font-medium">#</th>
              <th className="px-4 py-2.5 text-start font-medium">Code</th>
              <th className="px-4 py-2.5 text-start font-medium">Student</th>
              <th className="px-4 py-2.5 text-end font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {query.data.roster.map((row, idx) => {
              const current = entries[row.studentId] ?? 'Present';
              return (
                <tr
                  key={row.studentId}
                  ref={(el) => {
                    rowRefs.current[idx] = el;
                  }}
                  tabIndex={0}
                  onKeyDown={(e) => handleRowKeyDown(e, idx, row.studentId)}
                  className={`transition-colors outline-none focus:bg-teal-50/70 ${
                    lastEditedId === row.studentId ? 'bg-emerald-50/80' : 'hover:bg-slate-50'
                  }`}
                >
                  <td className="px-4 py-2.5 text-xs text-slate-400 tabular-nums">{idx + 1}</td>
                  <td className="px-4 py-2.5 text-xs font-mono text-slate-600">{row.studentCode}</td>
                  <td className="px-4 py-2.5 font-medium text-slate-900">{row.displayName}</td>
                  <td className="px-4 py-2.5">
                    <div className="flex justify-end gap-1.5" role="radiogroup" aria-label={`Status for ${row.displayName}`}>
                      {STATUSES.map((st) => {
                        const active = current === st.key;
                        return (
                          <motion.button
                            key={st.key}
                            type="button"
                            disabled={!query.data.editable}
                            aria-pressed={active}
                            whileTap={prefersReduced || !query.data.editable ? undefined : { scale: 0.94 }}
                            transition={{ duration: 0.15, ease: 'easeOut' }}
                            onClick={() => setStatus(row.studentId, st.key)}
                            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-60 ${
                              active
                                ? st.activeCls
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            <span className="inline-flex items-center gap-1">
                              <span aria-hidden="true">{st.symbol}</span>
                              <span className="hidden sm:inline">{st.key}</span>
                              <span className="sm:hidden">{st.short}</span>
                            </span>
                          </motion.button>
                        );
                      })}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
