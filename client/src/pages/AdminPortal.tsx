import { useEffect, useState } from 'react';
import {
  KeyRound,
  ShieldAlert,
  Users,
  FileClock,
  Activity,
  UserPlus,
  Inbox,
  Copy,
  Check,
  X,
  Search,
  Eye,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
} from 'lucide-react';
import { apiRequest, ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { useQuery } from '../hooks/useQuery';
import { AppShell } from '../components/AppShell';
import { SkeletonShimmer, ErrorBanner, EmptyState } from '../components/States';
import { WeeklyTimetableGrid } from '../components/WeeklyTimetableGrid';
import { LeaderboardsView } from '../components/LeaderboardsView';
import { SchoolAnalyticsPanel } from '../components/AnalyticsCharts';
import { AdminUserDetailsDrawer } from '../components/AdminUserDetailsDrawer';
import { AdminHandoverModal } from '../components/AdminHandoverModal';
import {
  EscalationBannerAndDrawer,
  type EscalationAlertItem,
} from '../components/EscalationBannerAndDrawer';

interface AdminDashboardData {
  kpis: {
    sectionsCount: number;
    studentsCount: number;
    attendanceRate: number;
    activeFlagsCount: number;
    openCasesCount: number;
    overdueCasesCount: number;
  };
  escalations?: EscalationAlertItem[];
  rosterHealth?: {
    fullCapacitySections: Array<{
      sectionId: number;
      sectionLabel: string;
      subjectName: string;
      departmentName: string;
      enrolledCount: number;
      capacity: number;
    }>;
    unscheduledSections: Array<{
      sectionId: number;
      sectionLabel: string;
      subjectName: string;
      departmentName: string;
    }>;
    unassignedTeachers: Array<{
      teacherId: number;
      teacherName: string;
      departmentName: string;
    }>;
  };
}

interface AdminUserRow {
  id: number;
  username: string;
  displayName: string;
  role: string;
  status: 'active' | 'disabled' | 'retired';
  permanentlyDisabled?: boolean;
  departmentName: string | null;
  studentCode: string | null;
}

interface DepartmentRow {
  id: number;
  name: string;
}

interface SectionRow {
  id: number;
  label: string;
  subjectName: string;
  enrolledCount: number;
  capacity: number;
}

interface ResetRequestRow {
  id: number;
  requestCode: string | null;
  userId: number | null;
  requestedUsername: string;
  userDisplayName: string | null;
  userRole: string | null;
  studentCode: string | null;
  departmentName: string | null;
  contactNote: string;
  status: 'Pending' | 'Completed' | 'Rejected';
  verificationStatus: 'verified' | 'unverified';
  verifiedAt: string | null;
  expiresAt?: string;
  isExpired?: boolean;
  createdAt: string;
}

interface AuditLogRow {
  id: number;
  actorUsername: string | null;
  action: string;
  entityType: string;
  entityId: number | null;
  reason: string | null;
  occurredAt: string;
  requestId: string;
}

interface HandoffCard {
  username: string;
  displayName: string;
  temporaryPassword: string;
  handoffMessage: string;
}

export function AdminPortal() {
  const { user: currentAdmin, logout } = useAuth();
  const [tab, setTab] = useState('overview');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [userPage, setUserPage] = useState(1);
  const USER_PAGE_SIZE = 25;

  const [detailsUserId, setDetailsUserId] = useState<number | null>(null);
  const [handoverOpen, setHandoverOpen] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setUserPage(1);
    }, 250);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  // Direct password reset modal
  const [resetTarget, setResetTarget] = useState<AdminUserRow | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [resetReason, setResetReason] = useState('');
  const [modalMsg, setModalMsg] = useState<string | null>(null);

  // Create User modal (single-admin enforced: non-admin roles only)
  const [createOpen, setCreateOpen] = useState(false);
  const [createRole, setCreateRole] = useState<'student' | 'teacher' | 'head_teacher'>('student');
  const [createUsername, setCreateUsername] = useState('');
  const [createDisplayName, setCreateDisplayName] = useState('');
  const [createTempPass, setCreateTempPass] = useState('');
  const [createDeptId, setCreateDeptId] = useState<number>(1);
  const [createAssignHead, setCreateAssignHead] = useState(false);
  const [createStudentCode, setCreateStudentCode] = useState('');
  const [createSectionIds, setCreateSectionIds] = useState<number[]>([]);
  const [createMsg, setCreateMsg] = useState<string | null>(null);
  const [createBusy, setCreateBusy] = useState(false);

  // Remote reset request completion + Handoff Card modal
  const [ticketTarget, setTicketTarget] = useState<ResetRequestRow | null>(null);
  const [ticketTempPass, setTicketTempPass] = useState('');
  const [ticketError, setTicketError] = useState<string | null>(null);
  const [handoffCard, setHandoffCard] = useState<HandoffCard | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedReqCode, setCopiedReqCode] = useState<string | null>(null);
  const [resetSearch, setResetSearch] = useState('');
  const [resetStatusFilter, setResetStatusFilter] = useState('');

  const dash = useQuery<AdminDashboardData>(
    async (signal) => (await apiRequest<AdminDashboardData>('/api/dashboard/school', { signal })).data,
    [],
  );

  const users = useQuery<{
    items: AdminUserRow[];
    meta: { page: number; pageSize: number; totalCount: number; totalPages: number };
  }>(
    async (signal) => {
      const params = new URLSearchParams();
      params.set('page', String(userPage));
      params.set('pageSize', String(USER_PAGE_SIZE));
      if (roleFilter) params.set('role', roleFilter);
      if (statusFilter) params.set('status', statusFilter);
      if (debouncedSearch) params.set('q', debouncedSearch);
      const res = await apiRequest<AdminUserRow[]>(`/api/admin/users?${params.toString()}`, { signal });
      return {
        items: res.data,
        meta: {
          page: Number(res.meta?.page ?? userPage),
          pageSize: Number(res.meta?.pageSize ?? USER_PAGE_SIZE),
          totalCount: Number(res.meta?.totalCount ?? res.meta?.total ?? res.data.length),
          totalPages: Number(res.meta?.totalPages ?? 1),
        },
      };
    },
    [userPage, roleFilter, statusFilter, debouncedSearch],
  );

  const departments = useQuery<DepartmentRow[]>(
    async (signal) => (await apiRequest<DepartmentRow[]>('/api/departments', { signal })).data,
    [],
  );

  const sections = useQuery<SectionRow[]>(
    async (signal) => (await apiRequest<SectionRow[]>('/api/sections', { signal })).data,
    [],
  );

  const resetRequests = useQuery<{ items: ResetRequestRow[]; pendingCount: number }>(
    async (signal) => {
      const params = new URLSearchParams();
      if (resetStatusFilter) params.set('status', resetStatusFilter);
      if (resetSearch.trim()) params.set('q', resetSearch.trim());
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await apiRequest<ResetRequestRow[]>(`/api/admin/password-reset-requests${qs}`, { signal });
      return {
        items: res.data,
        pendingCount: Number(res.meta?.pendingCount ?? 0),
      };
    },
    [tab, resetStatusFilter, resetSearch],
  );

  const auditLogs = useQuery<AuditLogRow[]>(
    async (signal) => (await apiRequest<AuditLogRow[]>('/api/admin/audit-logs?pageSize=50', { signal })).data,
    [tab],
  );

  const pendingCount = resetRequests.status === 'success' ? resetRequests.data.pendingCount : 0;

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setCreateMsg(null);
    setCreateBusy(true);
    try {
      const body: Record<string, unknown> = {
        username: createUsername.trim(),
        displayName: createDisplayName.trim(),
        temporaryPassword: createTempPass,
        role: createRole,
      };
      if (createRole === 'teacher' || createRole === 'head_teacher') {
        body.departmentId = createDeptId;
      }
      if (createRole === 'head_teacher') {
        body.assignAsDepartmentHead = createAssignHead;
      }
      if (createRole === 'student') {
        body.studentCode = createStudentCode.trim();
        if (createSectionIds.length > 0) body.sectionIds = createSectionIds;
      }

      await apiRequest('/api/admin/users', { method: 'POST', body });
      setCreateOpen(false);
      setCreateUsername('');
      setCreateDisplayName('');
      setCreateTempPass('');
      setCreateStudentCode('');
      setCreateSectionIds([]);
      setCreateAssignHead(false);
      users.refetch();
      dash.refetch();
      auditLogs.refetch();
    } catch (err) {
      setCreateMsg(err instanceof ApiError ? `${err.message} (${err.requestId})` : 'Could not create user');
    } finally {
      setCreateBusy(false);
    }
  }

  async function handleResetPassword() {
    if (!resetTarget || newPassword.length < 8) {
      setModalMsg('Password must be at least 8 characters.');
      return;
    }
    setModalMsg(null);
    try {
      const res = await apiRequest<{ revokedSessions: number }>(
        `/api/admin/users/${resetTarget.id}/reset-password`,
        {
          method: 'POST',
          body: { newPassword, mustChangePassword: true, reason: resetReason.trim() || 'Admin password reset' },
        },
      );
      setModalMsg(`Password reset. ${res.data.revokedSessions} active session(s) revoked immediately.`);
      setNewPassword('');
      setResetReason('');
      auditLogs.refetch();
    } catch (err) {
      setModalMsg(err instanceof ApiError ? `${err.message} (${err.requestId})` : 'Reset failed');
    }
  }

  async function handleCompleteTicket(action: 'Completed' | 'Rejected') {
    if (!ticketTarget) return;
    if (action === 'Completed' && ticketTempPass.length < 8) {
      setTicketError('Temporary password must be at least 8 characters.');
      return;
    }
    setTicketError(null);
    try {
      const res = await apiRequest<{ handoffCard?: HandoffCard }>(
        `/api/admin/password-reset-requests/${ticketTarget.id}/complete`,
        {
          method: 'POST',
          body:
            action === 'Completed'
              ? { action: 'Completed', temporaryPassword: ticketTempPass }
              : { action: 'Rejected', reason: 'Could not verify identity' },
        },
      );
      if (res.data.handoffCard) {
        setHandoffCard(res.data.handoffCard);
      } else {
        setTicketTarget(null);
      }
      setTicketTempPass('');
      resetRequests.refetch();
      auditLogs.refetch();
    } catch (err) {
      setTicketError(err instanceof ApiError ? err.message : 'Failed to process request');
    }
  }

  async function handleToggleStatus(u: AdminUserRow) {
    const nextStatus = u.status === 'active' ? 'disabled' : 'active';
    try {
      await apiRequest(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: { status: nextStatus, reason: `Admin set status to ${nextStatus}` },
      });
      users.refetch();
      auditLogs.refetch();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Status update failed');
    }
  }

  function toggleSectionSelection(id: number) {
    setCreateSectionIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  async function copyHandoff() {
    if (!handoffCard) return;
    try {
      await navigator.clipboard.writeText(handoffCard.handoffMessage);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  }

  return (
    <AppShell
      title="School Administration & High-Precision Governance Console"
      tabs={[
        { id: 'overview', label: 'Overview' },
        { id: 'users', label: 'User Custody & Passwords' },
        { id: 'resets', label: `Reset Requests${pendingCount > 0 ? ` (${pendingCount})` : ''}` },
        { id: 'timetable', label: 'School Weekly Timetable' },
        { id: 'leaderboards', label: 'Leaderboards' },
        { id: 'audit', label: 'Audit Log Viewer' },
      ]}
      activeTab={tab}
      onSelectTab={setTab}
    >
      <div className="space-y-6">
        {tab === 'overview' && (
          <div className="space-y-6">
            {dash.status === 'loading' && <SkeletonShimmer rows={4} />}
            {dash.status === 'error' && <ErrorBanner error={dash.error} onRetry={dash.refetch} />}
            {dash.status === 'success' && (
              <>
                <EscalationBannerAndDrawer
                  escalations={dash.data.escalations ?? []}
                  role="admin"
                  onActionCompleted={dash.refetch}
                />

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="rounded-xl border border-slate-300 bg-white p-4">
                    <p className="text-xs font-medium text-slate-500">Total Sections</p>
                    <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{dash.data.kpis.sectionsCount}</p>
                  </div>
                  <div className="rounded-xl border border-slate-300 bg-white p-4">
                    <p className="text-xs font-medium text-slate-500">School Attendance</p>
                    <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">{dash.data.kpis.attendanceRate}%</p>
                  </div>
                  <div className="rounded-xl border border-slate-300 bg-white p-4">
                    <p className="text-xs font-medium text-slate-500">Active Support Flags</p>
                    <p className="mt-1 text-2xl font-bold text-amber-600 tabular-nums">{dash.data.kpis.activeFlagsCount}</p>
                  </div>
                  <div className="rounded-xl border border-slate-300 bg-white p-4">
                    <p className="text-xs font-medium text-slate-500">Open / Overdue Cases</p>
                    <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
                      {dash.data.kpis.openCasesCount} / {dash.data.kpis.overdueCasesCount}
                    </p>
                  </div>
                </div>

                {dash.data.rosterHealth && (
                  <section className="rounded-2xl border border-slate-300 bg-white p-5 space-y-3">
                    <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <Activity className="h-5 w-5 text-slate-800" strokeWidth={1.75} />
                      Capacity &amp; Timetable Health
                    </h2>
                    <div className="grid md:grid-cols-3 gap-4 text-xs">
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                        <p className="font-semibold text-slate-700">Sections at Full Capacity</p>
                        <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
                          {dash.data.rosterHealth.fullCapacitySections.length}
                        </p>
                        <p className="mt-1 text-slate-500">
                          {dash.data.rosterHealth.fullCapacitySections.length === 0
                            ? 'All sections have open seats'
                            : dash.data.rosterHealth.fullCapacitySections
                                .slice(0, 3)
                                .map((s) => `${s.subjectName} (${s.sectionLabel}) ${s.enrolledCount}/${s.capacity}`)
                                .join(', ')}
                        </p>
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                        <p className="font-semibold text-slate-700">Unscheduled Sections (0 Slots)</p>
                        <p className="mt-1 text-xl font-bold text-amber-700 tabular-nums">
                          {dash.data.rosterHealth.unscheduledSections.length}
                        </p>
                        <p className="mt-1 text-slate-500">
                          {dash.data.rosterHealth.unscheduledSections.length === 0
                            ? 'Every section has scheduled periods'
                            : dash.data.rosterHealth.unscheduledSections
                                .slice(0, 3)
                                .map((s) => `${s.subjectName} (${s.sectionLabel})`)
                                .join(', ')}
                        </p>
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                        <p className="font-semibold text-slate-700">Teachers Without Assigned Sections</p>
                        <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
                          {dash.data.rosterHealth.unassignedTeachers.length}
                        </p>
                        <p className="mt-1 text-slate-500">
                          {dash.data.rosterHealth.unassignedTeachers.length === 0
                            ? 'All active teachers are assigned'
                            : dash.data.rosterHealth.unassignedTeachers
                                .slice(0, 3)
                                .map((t) => `${t.teacherName} (${t.departmentName})`)
                                .join(', ')}
                        </p>
                      </div>
                    </div>
                  </section>
                )}

                <SchoolAnalyticsPanel />
              </>
            )}
          </div>
        )}

        {tab === 'users' && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Users className="h-5 w-5 text-slate-800" strokeWidth={1.75} /> Accounts &amp; Credential Custody
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    aria-label="Search users"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search name, username, code..."
                    className="rounded-lg border border-slate-300 bg-white ps-8 pe-3 py-1.5 text-xs w-52"
                  />
                </div>
                <select
                  aria-label="Filter by role"
                  value={roleFilter}
                  onChange={(e) => {
                    setRoleFilter(e.target.value);
                    setUserPage(1);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium"
                >
                  <option value="">All Roles</option>
                  <option value="admin">Admin</option>
                  <option value="head_teacher">Head Teacher</option>
                  <option value="teacher">Teacher</option>
                  <option value="student">Student</option>
                </select>
                <select
                  aria-label="Filter by status"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setUserPage(1);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium"
                >
                  <option value="">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="disabled">Disabled</option>
                  <option value="retired">Retired</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    setCreateOpen(true);
                    setCreateMsg(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
                >
                  <UserPlus className="h-4 w-4" /> Create User
                </button>
                <button
                  type="button"
                  onClick={() => setHandoverOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100 cursor-pointer"
                >
                  <ShieldAlert className="h-4 w-4" /> Transfer Admin Role &amp; Retire
                </button>
              </div>
            </div>

            {users.status === 'loading' && <SkeletonShimmer rows={5} />}
            {users.status === 'error' && <ErrorBanner error={users.error} onRetry={users.refetch} />}
            {users.status === 'success' && users.data.items.length === 0 && (
              <EmptyState title="No users found" description="Try adjusting your search or filter criteria." />
            )}
            {users.status === 'success' && users.data.items.length > 0 && (
              <div className="space-y-3">
                <div className="rounded-2xl border border-slate-300 bg-white overflow-x-auto">
                  <table className="w-full text-xs text-start">
                    <thead className="bg-slate-100 border-b border-slate-200 text-slate-600 uppercase">
                      <tr>
                        <th className="px-3 py-3 text-start w-12">#</th>
                        <th className="px-4 py-3 text-start">User</th>
                        <th className="px-4 py-3 text-start">Role</th>
                        <th className="px-4 py-3 text-start">Scope / Code</th>
                        <th className="px-4 py-3 text-start">Status</th>
                        <th className="px-4 py-3 text-end">Admin Controls</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {users.data.items.map((u, idx) => {
                        const rowNumber = (users.data.meta.page - 1) * users.data.meta.pageSize + idx + 1;
                        const isSelf = currentAdmin?.id === u.id;
                        const isRetired = u.status === 'retired' || Boolean(u.permanentlyDisabled);
                        return (
                          <tr key={u.id} className="hover:bg-slate-50">
                            <td className="px-3 py-3 font-mono text-slate-400 tabular-nums">{rowNumber}</td>
                            <td className="px-4 py-3">
                              <p className="font-semibold text-slate-900">
                                {u.displayName}{' '}
                                {isSelf && (
                                  <span className="ms-1 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-800">
                                    YOU
                                  </span>
                                )}
                              </p>
                              <p className="font-mono text-slate-500">{u.username}</p>
                            </td>
                            <td className="px-4 py-3 font-mono text-slate-700">{u.role}</td>
                            <td className="px-4 py-3 text-slate-600 tabular-nums">
                              {u.departmentName ?? u.studentCode ?? 'School-wide'}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`rounded-full px-2.5 py-0.5 font-semibold capitalize ${
                                  u.status === 'active'
                                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                    : u.status === 'retired'
                                    ? 'bg-slate-200 text-slate-800 border border-slate-300'
                                    : 'bg-rose-50 text-rose-800 border border-rose-200'
                                }`}
                              >
                                {u.status}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-end space-x-1.5 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setDetailsUserId(u.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-800 hover:bg-slate-100 cursor-pointer"
                              >
                                <Eye className="h-3.5 w-3.5" strokeWidth={1.75} /> View Details
                              </button>
                              <button
                                type="button"
                                disabled={isRetired}
                                onClick={() => {
                                  setResetTarget(u);
                                  setModalMsg(null);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                              >
                                <KeyRound className="h-3.5 w-3.5" strokeWidth={1.75} /> Reset Password
                              </button>
                              <button
                                type="button"
                                disabled={isRetired || (isSelf && u.status === 'active')}
                                title={
                                  isRetired
                                    ? 'Retired administrators are permanently disabled'
                                    : isSelf && u.status === 'active'
                                    ? 'You cannot disable your own active account'
                                    : undefined
                                }
                                onClick={() => void handleToggleStatus(u)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                              >
                                {isRetired ? 'Retired' : u.status === 'active' ? 'Disable Account' : 'Enable Account'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs">
                  <p className="text-slate-600 tabular-nums">
                    Showing{' '}
                    <strong>{(users.data.meta.page - 1) * users.data.meta.pageSize + 1}</strong>–
                    <strong>
                      {Math.min(
                        users.data.meta.page * users.data.meta.pageSize,
                        users.data.meta.totalCount,
                      )}
                    </strong>{' '}
                    of <strong>{users.data.meta.totalCount}</strong> users
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={users.data.meta.page <= 1}
                      onClick={() => setUserPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-45 cursor-pointer"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" /> Previous
                    </button>
                    <span className="font-mono text-slate-700 tabular-nums">
                      Page {users.data.meta.page} / {users.data.meta.totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={users.data.meta.page >= users.data.meta.totalPages}
                      onClick={() => setUserPage((p) => Math.min(users.data.meta.totalPages, p + 1))}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-45 cursor-pointer"
                    >
                      Next <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {tab === 'resets' && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Inbox className="h-5 w-5 text-teal-700" strokeWidth={1.75} />
                Remote Password Reset Requests
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    aria-label="Search reset requests by code or username"
                    value={resetSearch}
                    onChange={(e) => setResetSearch(e.target.value)}
                    placeholder="Search RST-2026-XXXX, user..."
                    className="rounded-lg border border-slate-300 bg-white ps-8 pe-3 py-1.5 text-xs w-56 font-mono"
                  />
                </div>
                <select
                  aria-label="Filter reset requests by status"
                  value={resetStatusFilter}
                  onChange={(e) => setResetStatusFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium"
                >
                  <option value="">All Statuses</option>
                  <option value="Pending">Pending</option>
                  <option value="Completed">Completed</option>
                  <option value="Rejected">Rejected</option>
                </select>
              </div>
            </div>
            {resetRequests.status === 'loading' && <SkeletonShimmer rows={4} />}
            {resetRequests.status === 'error' && (
              <ErrorBanner error={resetRequests.error} onRetry={resetRequests.refetch} />
            )}
            {resetRequests.status === 'success' && resetRequests.data.items.length === 0 && (
              <EmptyState
                title="No password reset requests"
                description="No matching password reset requests were found."
              />
            )}
            {resetRequests.status === 'success' && resetRequests.data.items.length > 0 && (
              <div className="rounded-2xl border border-slate-300 bg-white divide-y divide-slate-100">
                {resetRequests.data.items.map((req) => {
                  const expired = Boolean(req.isExpired);
                  return (
                    <div key={req.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {req.requestCode && (
                            <>
                              <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-xs font-bold text-white">
                                {req.requestCode}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  void navigator.clipboard?.writeText(req.requestCode!);
                                  setCopiedReqCode(req.requestCode!);
                                  setTimeout(() => setCopiedReqCode(null), 1800);
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                              >
                                {copiedReqCode === req.requestCode ? (
                                  <Check className="h-3 w-3 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                                {copiedReqCode === req.requestCode ? 'Copied' : 'Copy Code'}
                              </button>
                            </>
                          )}
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                              expired
                                ? 'bg-rose-50 text-rose-800 border-rose-200'
                                : req.status === 'Completed'
                                ? 'bg-teal-50 text-teal-800 border-teal-200'
                                : req.verificationStatus === 'verified'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            {expired
                              ? 'Expired (24h TTL)'
                              : req.status === 'Completed'
                              ? 'Completed (Used)'
                              : req.verificationStatus === 'verified'
                              ? 'Verified — Active (2/2 Qs)'
                              : 'Unverified Request'}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-slate-900">
                          {req.requestedUsername}{' '}
                          {req.userDisplayName ? (
                            <span className="text-xs font-normal text-slate-500">
                              ({req.userDisplayName} · {req.userRole}
                              {req.studentCode
                                ? ` · ${req.studentCode}`
                                : req.departmentName
                                ? ` · ${req.departmentName}`
                                : ''}
                              )
                            </span>
                          ) : (
                            <span className="text-xs font-semibold text-rose-700">(Unknown username)</span>
                          )}
                        </p>
                        <p className="text-xs text-slate-600">Note: {req.contactNote}</p>
                        <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                          Created: {req.createdAt}
                          {req.expiresAt && req.status === 'Pending'
                            ? ` · Expires: ${req.expiresAt.slice(0, 16).replace('T', ' ')}`
                            : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            expired
                              ? 'bg-rose-100 text-rose-800'
                              : req.status === 'Pending'
                              ? 'bg-amber-100 text-amber-900'
                              : req.status === 'Completed'
                              ? 'bg-emerald-50 text-emerald-800'
                              : 'bg-rose-50 text-rose-800'
                          }`}
                        >
                          {expired ? 'Expired' : req.status}
                        </span>
                        {req.status === 'Pending' && !expired && (
                          <button
                            type="button"
                            onClick={() => {
                              setTicketTarget(req);
                              setHandoffCard(null);
                              setTicketError(null);
                              setTicketTempPass('');
                            }}
                            className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
                          >
                            Reset &amp; Generate Handoff Slip
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {tab === 'timetable' && <WeeklyTimetableGrid endpoint="/api/timetable/week" />}

        {tab === 'leaderboards' && <LeaderboardsView />}

        {tab === 'audit' && (
          <section className="space-y-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileClock className="h-5 w-5 text-slate-800" strokeWidth={1.75} /> Append-Only Audit Logs
            </h2>
            {auditLogs.status === 'loading' && <SkeletonShimmer rows={5} />}
            {auditLogs.status === 'error' && <ErrorBanner error={auditLogs.error} onRetry={auditLogs.refetch} />}
            {auditLogs.status === 'success' && auditLogs.data.length === 0 && (
              <EmptyState title="No audit events yet" description="Administrative and operational mutations will appear here." />
            )}
            {auditLogs.status === 'success' && auditLogs.data.length > 0 && (
              <div className="rounded-2xl border border-slate-300 bg-white overflow-x-auto">
                <table className="w-full text-xs text-start">
                  <thead className="bg-slate-100 border-b border-slate-200 text-slate-600 uppercase">
                    <tr>
                      <th className="px-4 py-3 text-start">Time</th>
                      <th className="px-4 py-3 text-start">Actor</th>
                      <th className="px-4 py-3 text-start">Action</th>
                      <th className="px-4 py-3 text-start">Entity</th>
                      <th className="px-4 py-3 text-start">Reason / Ref</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {auditLogs.data.map((log) => (
                      <tr key={log.id}>
                        <td className="px-4 py-2.5 font-mono text-slate-500 tabular-nums">{log.occurredAt}</td>
                        <td className="px-4 py-2.5 font-medium text-slate-900">{log.actorUsername ?? 'system'}</td>
                        <td className="px-4 py-2.5 font-mono text-slate-800">{log.action}</td>
                        <td className="px-4 py-2.5 text-slate-600 tabular-nums">
                          {log.entityType} {log.entityId ? `#${log.entityId}` : ''}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600">{log.reason ?? log.requestId}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </div>

      {/* Create User Modal (All 4 Roles) */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleCreateUser}
            className="w-full max-w-lg rounded-2xl border border-slate-300 bg-white p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Create New School Account</h3>
              <button type="button" onClick={() => setCreateOpen(false)} aria-label="Close">
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>

            {createMsg && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {createMsg}
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Role</label>
                <select
                  value={createRole}
                  onChange={(e) => setCreateRole(e.target.value as typeof createRole)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="student">Student</option>
                  <option value="teacher">Teacher</option>
                  <option value="head_teacher">Head Teacher</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Username</label>
                <input
                  type="text"
                  required
                  value={createUsername}
                  onChange={(e) => setCreateUsername(e.target.value)}
                  placeholder="e.g. student_121"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Display Name</label>
                <input
                  type="text"
                  required
                  value={createDisplayName}
                  onChange={(e) => setCreateDisplayName(e.target.value)}
                  placeholder="e.g. Layla Mansour"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Temporary Password (min 8)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={createTempPass}
                  onChange={(e) => setCreateTempPass(e.target.value)}
                  placeholder="User must change on first login"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            {(createRole === 'teacher' || createRole === 'head_teacher') && departments.status === 'success' && (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">Department</label>
                <select
                  value={createDeptId}
                  onChange={(e) => setCreateDeptId(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  {departments.data.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                {createRole === 'head_teacher' && (
                  <label className="flex items-center gap-2 text-xs text-slate-700 pt-1">
                    <input
                      type="checkbox"
                      checked={createAssignHead}
                      onChange={(e) => setCreateAssignHead(e.target.checked)}
                      className="h-4 w-4 accent-teal-700"
                    />
                    Assign immediately as Department Head
                  </label>
                )}
              </div>
            )}

            {createRole === 'student' && (
              <div className="space-y-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Student Code</label>
                  <input
                    type="text"
                    required
                    value={createStudentCode}
                    onChange={(e) => setCreateStudentCode(e.target.value)}
                    placeholder="e.g. STU-2026-121"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                {sections.status === 'success' && (
                  <div>
                    <p className="text-xs font-semibold text-slate-700 mb-1">
                      Optional Initial Sections (enforces 30-student cap &amp; clash checks)
                    </p>
                    <div className="max-h-32 overflow-y-auto rounded-lg border border-slate-200 p-2 grid sm:grid-cols-2 gap-1.5">
                      {sections.data.map((s) => (
                        <label key={s.id} className="flex items-center gap-1.5 text-xs text-slate-700">
                          <input
                            type="checkbox"
                            checked={createSectionIds.includes(s.id)}
                            onChange={() => toggleSectionSelection(s.id)}
                            className="accent-teal-700"
                          />
                          <span className="truncate">
                            {s.subjectName} ({s.label}) [{s.enrolledCount}/{s.capacity}]
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={createBusy}
                className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {createBusy ? 'Creating...' : 'Create Account'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Remote Reset Request Completion & One-Time Handoff Slip Modal */}
      {ticketTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl border border-slate-300 bg-white p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Process Reset Request — {ticketTarget.requestedUsername}
            </h3>

            {handoffCard ? (
              <div className="space-y-3">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2 text-xs text-emerald-950">
                  <p className="font-bold">One-Time Handoff Card (Copy &amp; Share Safely)</p>
                  <p className="font-mono break-words select-all">{handoffCard.handoffMessage}</p>
                </div>
                <div className="flex justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void copyHandoff()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                  >
                    {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    {copied ? 'Copied!' : 'Copy Handoff Message'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTicketTarget(null);
                      setHandoffCard(null);
                    }}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p className="text-xs text-slate-600">Verification Note: {ticketTarget.contactNote}</p>
                {ticketError && <p className="text-xs text-rose-700 font-medium">{ticketError}</p>}

                {ticketTarget.userId && (
                  <input
                    type="password"
                    value={ticketTempPass}
                    onChange={(e) => setTicketTempPass(e.target.value)}
                    placeholder="New temporary password (min 8 chars)"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                )}

                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setTicketTarget(null)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCompleteTicket('Rejected')}
                    className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800"
                  >
                    Reject
                  </button>
                  {ticketTarget.userId && (
                    <button
                      type="button"
                      onClick={() => void handleCompleteTicket('Completed')}
                      className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                    >
                      Complete &amp; Generate Handoff
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* High-Contrast Credential Reset Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl border border-slate-300 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <ShieldAlert className="h-6 w-6 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.75} />
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Reset Password — {resetTarget.displayName}
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Target account: <code className="font-mono font-semibold">{resetTarget.username}</code>
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 font-medium">
              Security Notice: Resetting this password will <strong>immediately revoke all active sessions</strong>{' '}
              for this user and write a permanent record to <code className="font-mono">AUDIT_LOGS</code>.
            </div>

            {modalMsg && <p className="text-xs font-semibold text-teal-800">{modalMsg}</p>}

            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New temporary password (min 8 chars)"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={resetReason}
              onChange={(e) => setResetReason(e.target.value)}
              placeholder="Audit reason (optional)"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => void handleResetPassword()}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Confirm Reset &amp; Revoke Sessions
              </button>
            </div>
          </div>
        </div>
      )}
      <AdminUserDetailsDrawer
        userId={detailsUserId}
        onClose={() => setDetailsUserId(null)}
      />

      <AdminHandoverModal
        open={handoverOpen}
        onClose={() => setHandoverOpen(false)}
        onSignOutAfterHandover={() => {
          setHandoverOpen(false);
          void logout();
        }}
      />
    </AppShell>
  );
}
