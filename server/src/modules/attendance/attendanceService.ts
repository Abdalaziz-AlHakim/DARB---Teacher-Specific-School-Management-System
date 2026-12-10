import type { Knex } from 'knex';
import { getDb } from '../../kernel/db.js';
import { withTransaction, withCancellableQuery } from '../../kernel/txManager.js';
import { Errors } from '../../kernel/errors.js';
import { defaultClock, type Clock } from '../../kernel/clock.js';
import type { AttendanceStatus } from '../../kernel/schemas/common.js';
import type {
  BulkAttendancePutInput,
  AttendanceCorrectionPatchInput,
  AttendanceHistoryQuery,
} from '../../kernel/schemas/attendance.js';
import { AccessPolicy, type AuthActor } from '../access/index.js';
import { AuditService } from '../audit/index.js';

const TEACHER_EDIT_WINDOW_DAYS = 7;

function weekdayOfISO(isoDate: string): number {
  return new Date(`${isoDate}T00:00:00Z`).getUTCDay();
}

function calendarDaysBetween(earlierISO: string, laterISO: string): number {
  const a = new Date(`${earlierISO}T00:00:00Z`).getTime();
  const b = new Date(`${laterISO}T00:00:00Z`).getTime();
  return Math.floor((b - a) / (24 * 60 * 60 * 1000));
}

export interface SaveSessionHooks {
  /** Optional test hook invoked before each row write (1-based index) for rollback fault-injection tests. */
  onBeforeRowWrite?: (rowIndex: number, studentId: number) => void;
}

export class AttendanceService {
  private readonly audit: AuditService;

  constructor(private readonly clock: Clock = defaultClock) {
    this.audit = new AuditService(clock);
  }

  private async verifyScopedSectionAndSlot(
    qbOrTx: Knex,
    actor: AuthActor,
    sectionId: number,
    dateISO: string,
    periodNo: number,
  ) {
    const scope = AccessPolicy.scopeFor(actor);
    const secQuery = qbOrTx('class_sections as cs')
      .join('subjects as subj', 'cs.subject_id', 'subj.id')
      .select('cs.id', 'cs.label', 'cs.teacher_id as teacherId', 'subj.name as subjectName', 'subj.department_id as departmentId')
      .where('cs.id', sectionId);
    AccessPolicy.applySectionScope(secQuery, scope);

    const section = await secQuery.first();
    if (!section) {
      throw Errors.notFound('Class section not found');
    }

    const weekday = weekdayOfISO(dateISO);
    const slot = await qbOrTx('timetable_slots')
      .where({ section_id: sectionId, weekday, period_no: periodNo })
      .first();

    if (!slot) {
      throw Errors.validation('No scheduled timetable slot for this section, date, and period', [
        { field: 'period', message: `Section is not scheduled on ${dateISO} period ${periodNo}` },
      ]);
    }

    return section;
  }

  private checkEditWindow(actor: AuthActor, dateISO: string): { daysOld: number } {
    const todayISO = this.clock.todayISO();
    if (dateISO > todayISO) {
      throw Errors.validation('Cannot record or edit attendance for a future date', [
        { field: 'date', message: 'Future dates are not allowed' },
      ]);
    }

    const daysOld = calendarDaysBetween(dateISO, todayISO);
    if (actor.role === 'teacher' && daysOld > TEACHER_EDIT_WINDOW_DAYS) {
      throw Errors.forbidden(
        `Teachers may only edit attendance within ${TEACHER_EDIT_WINDOW_DAYS} calendar days. Contact your Head Teacher for post-window corrections.`,
      );
    }
    return { daysOld };
  }

  async getSessionRoster(actor: AuthActor, sectionId: number, dateISO: string, periodNo: number) {
    const db = getDb();
    const section = await this.verifyScopedSectionAndSlot(db, actor, sectionId, dateISO, periodNo);

    const session = await db('attendance_sessions')
      .where({ section_id: sectionId, session_date: dateISO, period_no: periodNo })
      .first();

    const enrolled = await db('enrollments as e')
      .join('users as u', 'e.student_id', 'u.id')
      .join('student_profiles as sp', 'e.student_id', 'sp.user_id')
      .where('e.section_id', sectionId)
      .select(
        'e.student_id as studentId',
        'sp.student_code as studentCode',
        'u.display_name as displayName',
      )
      .orderBy('sp.student_code', 'asc');

    const recordMap = new Map<number, { status: AttendanceStatus; updatedAt: string }>();
    if (session) {
      const records = await db('attendance_records')
        .where({ session_id: session.id })
        .select('student_id as studentId', 'status', 'updated_at as updatedAt');
      for (const r of records) {
        recordMap.set(Number(r.studentId), {
          status: r.status as AttendanceStatus,
          updatedAt: String(r.updatedAt),
        });
      }
    }

    const todayISO = this.clock.todayISO();
    const daysOld = calendarDaysBetween(dateISO, todayISO);
    const editable =
      dateISO <= todayISO &&
      (actor.role === 'head_teacher' || (actor.role === 'teacher' && daysOld <= TEACHER_EDIT_WINDOW_DAYS));

    return {
      sectionId,
      sectionLabel: String(section.label),
      subjectName: String(section.subjectName),
      date: dateISO,
      periodNo,
      sessionId: session ? Number(session.id) : null,
      version: session ? Number(session.version) : 0,
      exists: Boolean(session),
      editable,
      daysOld,
      roster: enrolled.map((s) => {
        const rec = recordMap.get(Number(s.studentId));
        return {
          studentId: Number(s.studentId),
          studentCode: String(s.studentCode),
          displayName: String(s.displayName),
          status: rec?.status ?? ('Present' as AttendanceStatus),
          recorded: Boolean(rec),
          updatedAt: rec?.updatedAt ?? null,
        };
      }),
    };
  }

  /**
   * DD-08 / REL-01: Transactional bulk attendance PUT with SELECT ... FOR UPDATE,
   * diff detection (200 on empty diff), optimistic version locking (409 on conflict),
   * 7-day teacher edit window, and same-transaction AUDIT_LOGS.
   */
  async saveSession(
    actor: AuthActor,
    sectionId: number,
    dateISO: string,
    periodNo: number,
    input: BulkAttendancePutInput,
    requestId: string,
    hooks?: SaveSessionHooks,
  ) {
    this.checkEditWindow(actor, dateISO);

    // Check duplicate studentIds in payload
    const seen = new Set<number>();
    for (const entry of input.entries) {
      if (seen.has(entry.studentId)) {
        throw Errors.validation('Duplicate studentId in attendance entries', [
          { field: 'entries', message: `Duplicate studentId ${entry.studentId}` },
        ]);
      }
      seen.add(entry.studentId);
    }

    const now = this.clock.now();

    return withTransaction(async (tx) => {
      // 1. Scope & scheduled timetable check
      await this.verifyScopedSectionAndSlot(tx, actor, sectionId, dateISO, periodNo);

      // 2. Lock section row first so concurrent first-time session creations serialize cleanly
      await tx('class_sections').where({ id: sectionId }).forUpdate().first();

      // 3. Validate all submitted students are enrolled in this section
      const enrolledRows = await tx('enrollments')
        .where({ section_id: sectionId })
        .select('student_id as studentId');
      const enrolledSet = new Set(enrolledRows.map((r) => Number(r.studentId)));

      for (const entry of input.entries) {
        if (!enrolledSet.has(entry.studentId)) {
          throw Errors.validation('Student is not enrolled in this section', [
            { field: 'entries', message: `Student ${entry.studentId} is not enrolled in section ${sectionId}` },
          ]);
        }
      }

      // 4. Lock existing attendance_sessions row FOR UPDATE (if present)
      let session = await tx('attendance_sessions')
        .where({ section_id: sectionId, session_date: dateISO, period_no: periodNo })
        .forUpdate()
        .first();

      const existingMap = new Map<number, AttendanceStatus>();
      if (session) {
        const existingRecords = await tx('attendance_records')
          .where({ session_id: session.id })
          .select('student_id as studentId', 'status');
        for (const r of existingRecords) {
          existingMap.set(Number(r.studentId), r.status as AttendanceStatus);
        }
      }

      // 5. Compute row diffs BEFORE checking version (Playbook #3: idempotent double-click -> 200)
      const changedRows: Array<{
        studentId: number;
        oldStatus: AttendanceStatus | null;
        newStatus: AttendanceStatus;
      }> = [];

      for (const entry of input.entries) {
        const prev = existingMap.get(entry.studentId) ?? null;
        if (prev !== entry.status) {
          changedRows.push({
            studentId: entry.studentId,
            oldStatus: prev,
            newStatus: entry.status,
          });
        }
      }

      if (session && changedRows.length === 0) {
        return {
          sessionId: Number(session.id),
          sectionId,
          date: dateISO,
          periodNo,
          version: Number(session.version),
          changedCount: 0,
          idempotent: true,
        };
      }

      // 6. Optimistic version check on non-empty diff
      if (
        session &&
        input.expectedVersion !== undefined &&
        input.expectedVersion !== Number(session.version)
      ) {
        throw Errors.conflict(
          'VERSION_CONFLICT',
          `Attendance session was modified concurrently (expected version ${input.expectedVersion}, current version ${session.version})`,
        );
      }

      let sessionId: number;
      let nextVersion: number;

      if (!session) {
        const [insertedId] = await tx('attendance_sessions').insert({
          section_id: sectionId,
          session_date: dateISO,
          period_no: periodNo,
          version: 1,
          created_at: now,
          updated_at: now,
        });
        sessionId = Number(insertedId);
        nextVersion = 1;
      } else {
        sessionId = Number(session.id);
        nextVersion = Number(session.version) + 1;
        await tx('attendance_sessions')
          .where({ id: sessionId })
          .update({ version: nextVersion, updated_at: now });
      }

      // 7. Upsert changed rows inside the same transaction
      for (let i = 0; i < changedRows.length; i++) {
        const row = changedRows[i];
        if (hooks?.onBeforeRowWrite) {
          hooks.onBeforeRowWrite(i + 1, row.studentId);
        }

        await tx('attendance_records')
          .insert({
            session_id: sessionId,
            student_id: row.studentId,
            section_id: sectionId,
            status: row.newStatus,
            updated_by: actor.userId,
            updated_at: now,
          })
          .onConflict(['session_id', 'student_id'])
          .merge({
            status: row.newStatus,
            updated_by: actor.userId,
            updated_at: now,
          });
      }

      // 8. Same-transaction AUDIT_LOGS (DD-09)
      await this.audit.record(tx, {
        actorId: actor.userId,
        action: 'ATTENDANCE_BULK_SAVE',
        entityType: 'attendance_session',
        entityId: sessionId,
        newValue: {
          sectionId,
          date: dateISO,
          periodNo,
          version: nextVersion,
          changedCount: changedRows.length,
        },
        requestId,
      });

      return {
        sessionId,
        sectionId,
        date: dateISO,
        periodNo,
        version: nextVersion,
        changedCount: changedRows.length,
        idempotent: false,
      };
    });
  }

  /**
   * Single-entry correction with mandatory audit reason.
   * Teachers: within 7 days (reason >= 5 chars).
   * Head Teachers: unlimited window (post-7-day requires reason >= 10 chars per Policy 2.3).
   */
  async correctRecord(
    actor: AuthActor,
    sectionId: number,
    dateISO: string,
    periodNo: number,
    studentId: number,
    input: AttendanceCorrectionPatchInput,
    requestId: string,
  ) {
    const { daysOld } = this.checkEditWindow(actor, dateISO);
    if (daysOld > TEACHER_EDIT_WINDOW_DAYS && input.reason.trim().length < 10) {
      throw Errors.validation('Post-7-day attendance corrections require a reason of at least 10 characters', [
        { field: 'reason', message: 'Reason must be at least 10 characters for post-window corrections' },
      ]);
    }

    const now = this.clock.now();

    return withTransaction(async (tx) => {
      await this.verifyScopedSectionAndSlot(tx, actor, sectionId, dateISO, periodNo);

      const session = await tx('attendance_sessions')
        .where({ section_id: sectionId, session_date: dateISO, period_no: periodNo })
        .forUpdate()
        .first();
      if (!session) {
        throw Errors.notFound('Attendance session not found');
      }

      const existing = await tx('attendance_records')
        .where({ session_id: session.id, student_id: studentId })
        .forUpdate()
        .first();
      if (!existing) {
        throw Errors.notFound('Attendance record not found for student');
      }

      const oldStatus = existing.status as AttendanceStatus;
      const nextVersion = Number(session.version) + 1;

      await tx('attendance_sessions')
        .where({ id: session.id })
        .update({ version: nextVersion, updated_at: now });

      await tx('attendance_records')
        .where({ session_id: session.id, student_id: studentId })
        .update({
          status: input.status,
          updated_by: actor.userId,
          updated_at: now,
        });

      await this.audit.record(tx, {
        actorId: actor.userId,
        action: 'ATTENDANCE_CORRECTION',
        entityType: 'attendance_record',
        entityId: Number(session.id),
        oldValue: { studentId, status: oldStatus },
        newValue: { studentId, status: input.status, version: nextVersion },
        reason: input.reason,
        requestId,
      });

      return {
        sessionId: Number(session.id),
        sectionId,
        studentId,
        date: dateISO,
        periodNo,
        oldStatus,
        status: input.status,
        version: nextVersion,
      };
    });
  }

  /**
   * Paginated attendance history (max 50/page) with SQL organizational scope and cooperative cancellation.
   */
  async listHistory(
    actor: AuthActor,
    query: AttendanceHistoryQuery,
    signal?: AbortSignal,
    requestId?: string,
  ) {
    const scope = AccessPolicy.scopeFor(actor);

    return withCancellableQuery(
      signal,
      async (trx) => {
        const base = trx('attendance_records as ar')
          .join('attendance_sessions as s', 'ar.session_id', 's.id')
          .join('class_sections as cs', 'ar.section_id', 'cs.id')
          .join('subjects as subj', 'cs.subject_id', 'subj.id')
          .join('users as stu', 'ar.student_id', 'stu.id')
          .join('student_profiles as stp', 'ar.student_id', 'stp.user_id');

        AccessPolicy.applySectionScope(base, scope);

        if (query.sectionId !== undefined) base.where('ar.section_id', query.sectionId);
        if (query.studentId !== undefined) base.where('ar.student_id', query.studentId);
        if (query.status !== undefined) base.where('ar.status', query.status);
        if (query.from) base.where('s.session_date', '>=', query.from);
        if (query.to) base.where('s.session_date', '<=', query.to);

        const [{ total }] = await base.clone().count('* as total');
        const rows = await base
          .clone()
          .select(
            's.id as sessionId',
            's.session_date as date',
            's.period_no as periodNo',
            'ar.section_id as sectionId',
            'cs.label as sectionLabel',
            'subj.name as subjectName',
            'ar.student_id as studentId',
            'stp.student_code as studentCode',
            'stu.display_name as studentName',
            'ar.status',
            'ar.updated_at as updatedAt',
          )
          .orderBy('s.session_date', 'desc')
          .orderBy('s.period_no', 'desc')
          .orderBy('stp.student_code', 'asc')
          .limit(query.pageSize)
          .offset((query.page - 1) * query.pageSize);

        return {
          items: rows.map((r) => ({
            ...r,
            sessionId: Number(r.sessionId),
            sectionId: Number(r.sectionId),
            studentId: Number(r.studentId),
            periodNo: Number(r.periodNo),
          })),
          meta: {
            page: query.page,
            pageSize: query.pageSize,
            total: Number(total),
          },
        };
      },
      requestId,
    );
  }
}
