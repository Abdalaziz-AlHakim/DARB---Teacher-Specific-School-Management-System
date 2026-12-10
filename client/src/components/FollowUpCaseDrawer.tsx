import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { X, MessageSquarePlus, CheckCircle2, AlertCircle, Clock } from 'lucide-react';
import { apiRequest, ApiError } from '../api/client';

export interface CaseNoteItem {
  id: number;
  action: string;
  note: string;
  authorName: string;
  createdAt: string;
}

export interface CaseDetailData {
  id: number;
  studentId: number;
  studentCode: string;
  studentName: string;
  sectionId: number;
  sectionLabel: string;
  subjectName: string;
  departmentName: string;
  source: string;
  ruleKey: string | null;
  ownerId: number;
  ownerName: string;
  reason: string;
  status: 'Open' | 'InProgress' | 'Closed' | 'Cancelled';
  nextAction: string | null;
  nextActionDue: string | null;
  resolutionNote: string | null;
  version: number;
  overdue: boolean;
  notes: CaseNoteItem[];
}

const STATUS_LABELS: Record<CaseDetailData['status'], string> = {
  Open: 'Open',
  InProgress: 'In Progress',
  Closed: 'Closed',
  Cancelled: 'Cancelled',
};

const STATUS_BADGE: Record<CaseDetailData['status'], string> = {
  Open: 'bg-teal-50 text-teal-800 border-teal-200',
  InProgress: 'bg-amber-50 text-amber-800 border-amber-200',
  Closed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Cancelled: 'bg-slate-100 text-slate-700 border-slate-300',
};

export function FollowUpCaseDrawer({
  caseId,
  onClose,
  onUpdated,
}: {
  caseId: number | null;
  onClose: () => void;
  onUpdated: (result: { caseId: number; status: CaseDetailData['status']; toast: string }) => void;
}) {
  const prefersReduced = useReducedMotion();
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [detail, setDetail] = useState<CaseDetailData | null>(null);

  const [newNote, setNewNote] = useState('');
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  const [nextStatus, setNextStatus] = useState<CaseDetailData['status']>('Open');
  const [resolutionNote, setResolutionNote] = useState('');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [savingStatus, setSavingStatus] = useState(false);

  async function loadDetail(id: number) {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiRequest<CaseDetailData>(`/api/cases/${id}`);
      setDetail(res.data);
      setNextStatus(res.data.status);
      setResolutionNote(res.data.resolutionNote ?? '');
      setValidationError(null);
      setStatusError(null);
    } catch (err) {
      setLoadError(err instanceof ApiError ? `${err.message} (${err.requestId})` : 'Failed to load case');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (caseId !== null) {
      setNewNote('');
      setNoteError(null);
      void loadDetail(caseId);
    } else {
      setDetail(null);
    }
  }, [caseId]);

  const requiresNote = nextStatus === 'Closed' || nextStatus === 'Cancelled';

  async function handleAddNote() {
    if (!detail) return;
    const trimmed = newNote.trim();
    if (trimmed.length < 2) {
      setNoteError('Please enter at least 2 characters for the note.');
      return;
    }
    setNoteBusy(true);
    setNoteError(null);
    try {
      await apiRequest(`/api/cases/${detail.id}/notes`, {
        method: 'POST',
        body: { note: trimmed },
      });
      setNewNote('');
      await loadDetail(detail.id);
    } catch (err) {
      setNoteError(err instanceof ApiError ? err.message : 'Could not add note');
    } finally {
      setNoteBusy(false);
    }
  }

  async function handleUpdateStatus() {
    if (!detail) return;
    const trimmedNote = resolutionNote.trim();
    if (requiresNote && trimmedNote.length < 5) {
      setValidationError('Resolution or cancellation note is required (at least 5 characters).');
      return;
    }
    setValidationError(null);
    setStatusError(null);
    setSavingStatus(true);
    try {
      await apiRequest(`/api/cases/${detail.id}`, {
        method: 'PATCH',
        body: {
          status: nextStatus,
          resolutionNote: trimmedNote.length > 0 ? trimmedNote : null,
          expectedVersion: detail.version,
        },
      });
      const toast =
        nextStatus === 'Closed'
          ? `Case #${detail.id} Closed`
          : nextStatus === 'Cancelled'
          ? `Case #${detail.id} Cancelled`
          : `Case #${detail.id} updated to ${STATUS_LABELS[nextStatus]}`;
      onUpdated({ caseId: detail.id, status: nextStatus, toast });
      onClose();
    } catch (err) {
      setStatusError(err instanceof ApiError ? `${err.message} (${err.requestId})` : 'Failed to update case');
    } finally {
      setSavingStatus(false);
    }
  }

  return (
    <AnimatePresence>
      {caseId !== null && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Manage Follow-Up Case"
        >
          <motion.div
            className="fixed inset-0 bg-slate-900/45"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReduced ? 0 : 0.16 }}
            onClick={onClose}
          />

          <motion.aside
            className="relative z-10 flex h-full w-full max-w-lg flex-col bg-white shadow-2xl border-s border-slate-200 overflow-y-auto"
            style={{ insetInlineEnd: 0 }}
            initial={prefersReduced ? { opacity: 1 } : { x: '100%', opacity: 0.85 }}
            animate={{ x: 0, opacity: 1 }}
            exit={prefersReduced ? { opacity: 0 } : { x: '100%', opacity: 0.85 }}
            transition={{ duration: prefersReduced ? 0 : 0.2, ease: 'easeOut' }}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 p-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
                  Follow-Up Case #{caseId}
                </p>
                {detail && (
                  <>
                    <h2 className="mt-1 text-lg font-bold text-slate-900">{detail.studentName}</h2>
                    <p className="text-xs text-slate-500">
                      <span className="font-mono">{detail.studentCode}</span> · {detail.subjectName} (
                      {detail.sectionLabel})
                    </p>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close case drawer"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-5 flex-1">
              {loading && <p className="text-xs text-slate-500">Loading case details...</p>}
              {loadError && (
                <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  {loadError}
                </div>
              )}

              {detail && (
                <>
                  {/* Case Summary Card */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-700">Current Status</span>
                      <div className="flex items-center gap-1.5">
                        {detail.overdue && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
                            <Clock className="h-3 w-3" /> Overdue
                          </span>
                        )}
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_BADGE[detail.status]}`}
                        >
                          {STATUS_LABELS[detail.status]}
                        </span>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-slate-600">
                      <div>
                        <span className="text-slate-400">Owner:</span>{' '}
                        <strong className="text-slate-800">{detail.ownerName}</strong>
                      </div>
                      <div>
                        <span className="text-slate-400">Due Date:</span>{' '}
                        <strong className="font-mono text-slate-800">{detail.nextActionDue ?? 'Not set'}</strong>
                      </div>
                    </div>
                    {detail.ruleKey && (
                      <p className="text-slate-600">
                        <span className="text-slate-400">Rule:</span>{' '}
                        <span className="font-mono text-amber-800">{detail.ruleKey}</span>
                      </p>
                    )}
                    <p className="text-slate-700 pt-1 border-t border-slate-200">{detail.reason}</p>
                  </div>

                  {/* Case Notes Timeline */}
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Case Notes &amp; Activity ({detail.notes.length})
                    </h3>
                    <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                      {detail.notes.length === 0 ? (
                        <p className="p-3 text-xs text-slate-500">No notes recorded yet.</p>
                      ) : (
                        detail.notes.map((n) => (
                          <div key={n.id} className="p-3 text-xs space-y-0.5">
                            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                              <span className="font-semibold text-slate-700">{n.authorName}</span>
                              <span className="font-mono">{String(n.createdAt).slice(0, 16).replace('T', ' ')}</span>
                            </div>
                            <p className="text-slate-800">{n.note}</p>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newNote}
                        onChange={(e) => {
                          setNewNote(e.target.value);
                          if (noteError) setNoteError(null);
                        }}
                        placeholder="Add a follow-up note..."
                        className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                      <button
                        type="button"
                        disabled={noteBusy}
                        onClick={() => void handleAddNote()}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                      >
                        <MessageSquarePlus className="h-3.5 w-3.5 text-teal-700" />
                        {noteBusy ? 'Adding...' : 'Add Note'}
                      </button>
                    </div>
                    {noteError && <p className="text-xs text-rose-600">{noteError}</p>}
                  </div>

                  {/* Status Transition Form */}
                  <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                    <h3 className="text-xs font-bold text-slate-900">Update Case Status</h3>

                    <div>
                      <label htmlFor="case-status-select" className="block text-xs font-medium text-slate-700 mb-1">
                        Status
                      </label>
                      <select
                        id="case-status-select"
                        value={nextStatus}
                        onChange={(e) => {
                          setNextStatus(e.target.value as CaseDetailData['status']);
                          setValidationError(null);
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
                      >
                        <option value="Open">Open</option>
                        <option value="InProgress">In Progress</option>
                        <option value="Closed">Closed</option>
                        <option value="Cancelled">Cancelled</option>
                      </select>
                    </div>

                    <div>
                      <label htmlFor="case-resolution-note" className="block text-xs font-medium text-slate-700 mb-1">
                        Resolution / Cancellation Note{' '}
                        {requiresNote ? (
                          <span className="text-rose-600 font-semibold">(required, min 5 chars)</span>
                        ) : (
                          <span className="text-slate-400">(optional)</span>
                        )}
                      </label>
                      <textarea
                        id="case-resolution-note"
                        rows={3}
                        value={resolutionNote}
                        onChange={(e) => {
                          setResolutionNote(e.target.value);
                          if (validationError && e.target.value.trim().length >= 5) {
                            setValidationError(null);
                          }
                        }}
                        placeholder={
                          requiresNote
                            ? 'Summarize the outcome or reason for closing/cancelling...'
                            : 'Optional progress note...'
                        }
                        className={`w-full rounded-lg border px-3 py-2 text-xs ${
                          validationError ? 'border-rose-500 ring-1 ring-rose-500' : 'border-slate-300'
                        }`}
                      />
                      {validationError && (
                        <p role="alert" className="mt-1 flex items-center gap-1 text-xs font-medium text-rose-600">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                          {validationError}
                        </p>
                      )}
                    </div>

                    {statusError && (
                      <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                        {statusError}
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={savingStatus}
                      onClick={() => void handleUpdateStatus()}
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {savingStatus
                        ? 'Saving...'
                        : nextStatus === 'Closed'
                        ? 'Close Case'
                        : nextStatus === 'Cancelled'
                        ? 'Cancel Case'
                        : 'Save Status Update'}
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
