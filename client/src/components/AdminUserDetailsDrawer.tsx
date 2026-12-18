import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { X, ShieldCheck, BookOpen, FileClock, User } from 'lucide-react';
import { apiRequest, ApiError } from '../api/client';

interface UserDetailsPayload {
  id: number;
  username: string;
  displayName: string;
  role: string;
  status: 'active' | 'disabled' | 'retired';
  permanentlyDisabled: boolean;
  mustChangePassword: boolean;
  departmentId: number | null;
  departmentName: string | null;
  studentCode: string | null;
  securityQuestionsConfigured: boolean;
  securityQuestionsUpdatedAt: string | null;
  createdAt: string;
  updatedAt: string;
  sections: Array<{ sectionId: number; sectionLabel: string; subjectName: string }>;
  recentAudit: Array<{
    id: number;
    action: string;
    entityType: string;
    reason: string | null;
    occurredAt: string;
    actorUsername: string | null;
  }>;
}

export function AdminUserDetailsDrawer({
  userId,
  onClose,
}: {
  userId: number | null;
  onClose: () => void;
}) {
  const prefersReduced = useReducedMotion();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<UserDetailsPayload | null>(null);

  useEffect(() => {
    if (userId === null) {
      setDetail(null);
      return;
    }
    setLoading(true);
    setError(null);
    void apiRequest<UserDetailsPayload>(`/api/admin/users/${userId}`)
      .then((res) => setDetail(res.data))
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Could not load user details'))
      .finally(() => setLoading(false));
  }, [userId]);

  return (
    <AnimatePresence>
      {userId !== null && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="User Details"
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
                <p className="text-xs font-semibold uppercase tracking-wider text-teal-700 flex items-center gap-1.5">
                  <User className="h-3.5 w-3.5" /> Account Details #{userId}
                </p>
                {detail && (
                  <>
                    <h2 className="mt-1 text-lg font-bold text-slate-900">{detail.displayName}</h2>
                    <p className="text-xs font-mono text-slate-500">
                      {detail.username} · {detail.role}
                    </p>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close user details"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-5 flex-1 text-xs">
              {loading && <p className="text-slate-500">Loading user profile...</p>}
              {error && (
                <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800">
                  {error}
                </div>
              )}

              {detail && (
                <>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 grid grid-cols-2 gap-3">
                    <div>
                      <p className="text-slate-400">Account Status</p>
                      <span
                        className={`mt-1 inline-block rounded-full px-2.5 py-0.5 font-semibold capitalize ${
                          detail.status === 'active'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : detail.status === 'retired'
                            ? 'bg-slate-200 text-slate-800 border border-slate-300'
                            : 'bg-rose-50 text-rose-800 border border-rose-200'
                        }`}
                      >
                        {detail.status}
                        {detail.permanentlyDisabled ? ' (Permanent)' : ''}
                      </span>
                    </div>
                    <div>
                      <p className="text-slate-400">Security Questions</p>
                      <span
                        className={`mt-1 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold ${
                          detail.securityQuestionsConfigured
                            ? 'bg-teal-50 text-teal-800 border border-teal-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        {detail.securityQuestionsConfigured ? 'Configured (2/2)' : 'Not Set'}
                      </span>
                    </div>
                    <div>
                      <p className="text-slate-400">Department / Code</p>
                      <p className="mt-0.5 font-semibold text-slate-800 font-mono">
                        {detail.departmentName ?? detail.studentCode ?? 'School-wide'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">First-Login Password</p>
                      <p className="mt-0.5 font-semibold text-slate-800">
                        {detail.mustChangePassword ? 'Must change on next login' : 'Private password set'}
                      </p>
                    </div>
                    <div className="col-span-2 pt-2 border-t border-slate-200 flex justify-between text-[11px] text-slate-500 font-mono">
                      <span>Created: {String(detail.createdAt).slice(0, 19).replace('T', ' ')}</span>
                      <span>Updated: {String(detail.updatedAt).slice(0, 19).replace('T', ' ')}</span>
                    </div>
                  </div>

                  {detail.sections.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                        <BookOpen className="h-3.5 w-3.5 text-teal-700" />
                        {detail.role === 'student' ? 'Enrolled Sections' : 'Assigned Sections'} (
                        {detail.sections.length})
                      </h3>
                      <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
                        {detail.sections.map((s) => (
                          <div key={s.sectionId} className="px-3.5 py-2.5 flex justify-between">
                            <span className="font-semibold text-slate-800">{s.subjectName}</span>
                            <span className="font-mono text-slate-500">{s.sectionLabel}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    <h3 className="font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                      <FileClock className="h-3.5 w-3.5 text-slate-600" />
                      Recent Audit Activity ({detail.recentAudit.length})
                    </h3>
                    {detail.recentAudit.length === 0 ? (
                      <p className="text-slate-500">No recent audit entries.</p>
                    ) : (
                      <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 max-h-56 overflow-y-auto">
                        {detail.recentAudit.map((a) => (
                          <div key={a.id} className="px-3.5 py-2.5 space-y-0.5">
                            <div className="flex justify-between gap-2">
                              <span className="font-mono font-semibold text-slate-800">{a.action}</span>
                              <span className="font-mono text-[11px] text-slate-400">
                                {String(a.occurredAt).slice(0, 16).replace('T', ' ')}
                              </span>
                            </div>
                            {a.reason && <p className="text-slate-600">{a.reason}</p>}
                          </div>
                        ))}
                      </div>
                    )}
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
