import bcrypt from 'bcrypt';
import { getDb } from '../../kernel/db.js';
import { withTransaction } from '../../kernel/txManager.js';
import { Errors } from '../../kernel/errors.js';
import { defaultClock, type Clock } from '../../kernel/clock.js';
import type {
  CreateUserInput,
  UpdateUserInput,
  AdminResetPasswordInput,
  CompletePasswordResetRequestInput,
} from '../../kernel/schemas/auth.js';
import type { Role, UserStatus } from '../../kernel/schemas/common.js';
import { AuditService } from '../audit/index.js';
import { AccessPolicy, type AuthActor } from '../access/index.js';
import type { DisciplinaryActionInput } from '../../kernel/schemas/support.js';

const BCRYPT_ROUNDS = 10;

export interface ListUsersFilter {
  page: number;
  pageSize: number;
  role?: Role;
  status?: UserStatus;
  search?: string;
}

export class AccountsService {
  private readonly audit: AuditService;

  constructor(private readonly clock: Clock = defaultClock) {
    this.audit = new AuditService(clock);
  }

  async listUsers(filter: ListUsersFilter) {
    const db = getDb();
    const base = db('users as u')
      .leftJoin('staff_profiles as sp', 'u.id', 'sp.user_id')
      .leftJoin('departments as d', 'sp.department_id', 'd.id')
      .leftJoin('student_profiles as stp', 'u.id', 'stp.user_id');

    if (filter.role) base.where('u.role', filter.role);
    if (filter.status) base.where('u.status', filter.status);
    if (filter.search) {
      const pattern = `%${filter.search}%`;
      base.where(function () {
        this.where('u.username', 'like', pattern)
          .orWhere('u.display_name', 'like', pattern)
          .orWhere('stp.student_code', 'like', pattern);
      });
    }

    const [{ total }] = await base.clone().count('* as total');
    const items = await base
      .clone()
      .select(
        'u.id',
        'u.username',
        'u.display_name as displayName',
        'u.role',
        'u.status',
        'u.must_change_password as mustChangePassword',
        'sp.department_id as departmentId',
        'd.name as departmentName',
        'stp.student_code as studentCode',
        'u.created_at as createdAt',
      )
      .orderBy('u.id', 'asc')
      .limit(filter.pageSize)
      .offset((filter.page - 1) * filter.pageSize);

    return {
      items: items.map((r) => ({
        ...r,
        id: Number(r.id),
        departmentId: r.departmentId !== null && r.departmentId !== undefined ? Number(r.departmentId) : null,
        mustChangePassword: Boolean(r.mustChangePassword),
      })),
      meta: {
        page: filter.page,
        pageSize: filter.pageSize,
        total: Number(total),
      },
    };
  }

  async createUser(actorId: number, input: CreateUserInput, requestId: string) {
    const rawPassword = input.temporaryPassword ?? input.password!;
    const passwordHash = await bcrypt.hash(rawPassword, BCRYPT_ROUNDS);
    const now = this.clock.now();
    const todayISO = this.clock.todayISO();

    return withTransaction(async (tx) => {
      const existing = await tx('users').where({ username: input.username }).first();
      if (existing) {
        throw Errors.conflict('USERNAME_EXISTS', `Username '${input.username}' is already taken`, [
          { field: 'username', message: 'Username already exists' },
        ]);
      }

      if (input.role === 'teacher' || input.role === 'head_teacher') {
        const dept = await tx('departments').where({ id: input.departmentId }).first();
        if (!dept) {
          throw Errors.validation('Invalid departmentId', [
            { field: 'departmentId', message: 'Department does not exist' },
          ]);
        }
      }

      if (input.role === 'student' && input.studentCode) {
        const dupCode = await tx('student_profiles').where({ student_code: input.studentCode }).first();
        if (dupCode) {
          throw Errors.conflict('STUDENT_CODE_EXISTS', `Student code '${input.studentCode}' already exists`, [
            { field: 'studentCode', message: 'Student code already exists' },
          ]);
        }
      }

      const [newId] = await tx('users').insert({
        username: input.username,
        display_name: input.displayName,
        password_hash: passwordHash,
        role: input.role,
        status: 'active',
        must_change_password: true,
        created_at: now,
        updated_at: now,
      });
      const userId = Number(newId);

      if ((input.role === 'teacher' || input.role === 'head_teacher') && input.departmentId) {
        await tx('staff_profiles').insert({
          user_id: userId,
          department_id: input.departmentId,
          created_at: now,
        });

        if (input.role === 'head_teacher' && input.assignAsDepartmentHead) {
          await tx('departments')
            .where({ id: input.departmentId })
            .update({ head_user_id: userId });
        }
      }

      const enrolledSectionIds: number[] = [];
      if (input.role === 'student' && input.studentCode) {
        await tx('student_profiles').insert({
          user_id: userId,
          student_code: input.studentCode,
          created_at: now,
        });

        // Optional initial section enrollments with FOR UPDATE capacity & timetable clash checks
        const uniqueSectionIds = Array.from(new Set(input.sectionIds ?? []));
        for (const sectionId of uniqueSectionIds) {
          const section = await tx('class_sections').where({ id: sectionId }).forUpdate().first();
          if (!section) {
            throw Errors.validation(`Section ${sectionId} does not exist`, [
              { field: 'sectionIds', message: `Section ${sectionId} not found` },
            ]);
          }

          const [{ currentCount }] = await tx('enrollments')
            .where({ section_id: sectionId })
            .count('* as currentCount');
          const capacity = Math.min(30, Number(section.capacity));
          if (Number(currentCount) >= capacity) {
            throw Errors.conflict(
              'SECTION_CAPACITY_FULL',
              `Section ${section.label} has reached its maximum capacity of ${capacity} students`,
            );
          }

          // Check timetable clash against already-selected sections for this new student
          if (enrolledSectionIds.length > 0) {
            const clash = await tx('timetable_slots as target_ts')
              .join('timetable_slots as other_ts', function () {
                this.on('target_ts.weekday', '=', 'other_ts.weekday').andOn(
                  'target_ts.period_no',
                  '=',
                  'other_ts.period_no',
                );
              })
              .where('target_ts.section_id', sectionId)
              .whereIn('other_ts.section_id', enrolledSectionIds)
              .first();
            if (clash) {
              throw Errors.conflict(
                'TIMETABLE_CLASH',
                `Selected sections have overlapping timetable periods (section ${sectionId})`,
              );
            }
          }

          await tx('enrollments').insert({
            section_id: sectionId,
            student_id: userId,
            start_date: todayISO,
            end_date: null,
          });
          enrolledSectionIds.push(sectionId);
        }
      }

      await this.audit.record(tx, {
        actorId,
        action: 'ADMIN_CREATE_USER',
        entityType: 'user',
        entityId: userId,
        newValue: {
          username: input.username,
          displayName: input.displayName,
          role: input.role,
          departmentId: input.departmentId ?? null,
          assignAsDepartmentHead: Boolean(input.assignAsDepartmentHead),
          studentCode: input.studentCode ?? null,
          enrolledSectionIds,
          mustChangePassword: true,
        },
        requestId,
      });

      return {
        id: userId,
        username: input.username,
        displayName: input.displayName,
        role: input.role,
        status: 'active' as const,
        mustChangePassword: true,
        departmentId: input.departmentId ?? null,
        studentCode: input.studentCode ?? null,
        enrolledSectionIds,
      };
    });
  }

  async updateUser(actorId: number, targetUserId: number, input: UpdateUserInput, requestId: string) {
    const now = this.clock.now();

    return withTransaction(async (tx) => {
      const target = await tx('users').where({ id: targetUserId }).forUpdate().first();
      if (!target) {
        throw Errors.notFound('User not found');
      }

      const staffRow = await tx('staff_profiles').where({ user_id: targetUserId }).first();
      const oldSnapshot = {
        displayName: target.display_name,
        status: target.status,
        departmentId: staffRow ? Number(staffRow.department_id) : null,
      };

      let revokedSessions = 0;
      let reassignedCases = 0;

      if (input.status === 'disabled' && target.status !== 'disabled') {
        if (targetUserId === actorId) {
          throw Errors.conflict('SELF_DISABLE_FORBIDDEN', 'You cannot disable your own active account.');
        }
        if (target.role === 'admin') {
          const activeAdmins = await tx('users')
            .where({ role: 'admin', status: 'active' })
            .forUpdate()
            .select('id');
          if (activeAdmins.length <= 1) {
            throw Errors.conflict('LAST_ADMIN_FORBIDDEN', 'Cannot disable the last remaining active administrator.');
          }
        }

        // Revoke all active sessions immediately (DD-15)
        revokedSessions = await tx('sessions')
          .where({ user_id: targetUserId })
          .whereNull('revoked_at')
          .update({ revoked_at: now });

        // Reassign open/in-progress follow-up cases to department Head Teacher (Playbook #7)
        if (staffRow) {
          const dept = await tx('departments').where({ id: staffRow.department_id }).first();
          const headUserId = dept?.head_user_id ? Number(dept.head_user_id) : null;
          if (headUserId && headUserId !== targetUserId) {
            reassignedCases = await tx('follow_up_cases')
              .where({ owner_id: targetUserId })
              .whereIn('status', ['Open', 'InProgress'])
              .update({
                owner_id: headUserId,
                version: tx.raw('version + 1'),
                updated_at: now,
              });
          }
        }
      }

      const updates: Record<string, unknown> = { updated_at: now };
      if (input.displayName !== undefined) updates.display_name = input.displayName;
      if (input.status !== undefined) updates.status = input.status;

      await tx('users').where({ id: targetUserId }).update(updates);

      if (input.departmentId !== undefined && staffRow) {
        const dept = await tx('departments').where({ id: input.departmentId }).first();
        if (!dept) {
          throw Errors.validation('Invalid departmentId', [
            { field: 'departmentId', message: 'Department does not exist' },
          ]);
        }
        await tx('staff_profiles')
          .where({ user_id: targetUserId })
          .update({ department_id: input.departmentId });
      }

      const newSnapshot = {
        displayName: input.displayName ?? target.display_name,
        status: input.status ?? target.status,
        departmentId: input.departmentId ?? (staffRow ? Number(staffRow.department_id) : null),
        revokedSessions,
        reassignedCases,
      };

      await this.audit.record(tx, {
        actorId,
        action: input.status === 'disabled' ? 'ADMIN_DISABLE_USER' : 'ADMIN_UPDATE_USER',
        entityType: 'user',
        entityId: targetUserId,
        oldValue: oldSnapshot,
        newValue: newSnapshot,
        reason: input.reason ?? null,
        requestId,
      });

      return {
        id: targetUserId,
        username: String(target.username),
        role: target.role as Role,
        ...newSnapshot,
      };
    });
  }

  /**
   * DD-15 / FR32: Admin-only password reset; revokes all active SESSIONS in the same transaction.
   */
  async resetPassword(
    actorId: number,
    targetUserId: number,
    input: AdminResetPasswordInput,
    requestId: string,
  ) {
    const passwordHash = await bcrypt.hash(input.newPassword, BCRYPT_ROUNDS);
    const now = this.clock.now();

    return withTransaction(async (tx) => {
      const target = await tx('users').where({ id: targetUserId }).forUpdate().first();
      if (!target) {
        throw Errors.notFound('User not found');
      }

      await tx('users').where({ id: targetUserId }).update({
        password_hash: passwordHash,
        must_change_password: input.mustChangePassword,
        updated_at: now,
      });

      const revokedSessions = await tx('sessions')
        .where({ user_id: targetUserId })
        .whereNull('revoked_at')
        .update({ revoked_at: now });

      await this.audit.record(tx, {
        actorId,
        action: 'ADMIN_RESET_PASSWORD',
        entityType: 'user',
        entityId: targetUserId,
        newValue: {
          mustChangePassword: input.mustChangePassword,
          revokedSessions,
        },
        reason: input.reason ?? 'Admin password reset',
        requestId,
      });

      return {
        userId: targetUserId,
        revokedSessions,
        mustChangePassword: input.mustChangePassword,
      };
    });
  }

  // ---------------- REMOTE PASSWORD RESET REQUESTS (ADMIN QUEUE) ----------------
  async listPasswordResetRequests(status?: 'Pending' | 'Completed' | 'Rejected') {
    const db = getDb();
    const qb = db('password_reset_requests as prr')
      .leftJoin('users as u', 'prr.user_id', 'u.id')
      .leftJoin('users as res', 'prr.resolved_by', 'res.id')
      .select(
        'prr.id',
        'prr.user_id as userId',
        'prr.requested_username as requestedUsername',
        'u.display_name as userDisplayName',
        'u.role as userRole',
        'prr.contact_note as contactNote',
        'prr.status',
        'prr.resolved_by as resolvedBy',
        'res.display_name as resolvedByName',
        'prr.resolved_at as resolvedAt',
        'prr.created_at as createdAt',
      )
      .orderByRaw("FIELD(prr.status, 'Pending', 'Completed', 'Rejected')")
      .orderBy('prr.created_at', 'desc')
      .limit(100);

    if (status) qb.where('prr.status', status);

    const [rows, pendingRow] = await Promise.all([
      qb,
      db('password_reset_requests').where({ status: 'Pending' }).count('* as cnt').first(),
    ]);

    return {
      items: rows.map((r) => ({
        ...r,
        id: Number(r.id),
        userId: r.userId !== null && r.userId !== undefined ? Number(r.userId) : null,
        resolvedBy: r.resolvedBy !== null && r.resolvedBy !== undefined ? Number(r.resolvedBy) : null,
      })),
      meta: {
        pendingCount: Number(pendingRow?.cnt ?? 0),
        total: rows.length,
      },
    };
  }

  async completePasswordResetRequest(
    actorId: number,
    requestRowId: number,
    input: CompletePasswordResetRequestInput,
    requestId: string,
  ) {
    const now = this.clock.now();
    const passwordHash =
      input.action === 'Completed' && input.temporaryPassword
        ? await bcrypt.hash(input.temporaryPassword, BCRYPT_ROUNDS)
        : null;

    return withTransaction(async (tx) => {
      const ticket = await tx('password_reset_requests')
        .where({ id: requestRowId })
        .forUpdate()
        .first();
      if (!ticket) throw Errors.notFound('Password reset request not found');
      if (ticket.status !== 'Pending') {
        throw Errors.conflict('RESET_REQUEST_ALREADY_RESOLVED', `Request is already ${ticket.status}`);
      }

      if (input.action === 'Rejected') {
        await tx('password_reset_requests').where({ id: requestRowId }).update({
          status: 'Rejected',
          resolved_by: actorId,
          resolved_at: now,
        });

        await this.audit.record(tx, {
          actorId,
          action: 'ADMIN_REJECT_RESET_REQUEST',
          entityType: 'password_reset_request',
          entityId: requestRowId,
          newValue: { status: 'Rejected', requestedUsername: ticket.requested_username },
          reason: input.reason ?? 'Rejected by Admin',
          requestId,
        });

        return { id: requestRowId, status: 'Rejected' as const };
      }

      if (!ticket.user_id) {
        throw Errors.validation('Cannot complete reset because requested username does not match an existing account');
      }

      const targetUserId = Number(ticket.user_id);
      const targetUser = await tx('users').where({ id: targetUserId }).forUpdate().first();
      if (!targetUser) throw Errors.notFound('Target user account not found');

      await tx('users').where({ id: targetUserId }).update({
        password_hash: passwordHash,
        must_change_password: true,
        updated_at: now,
      });

      const revokedSessions = await tx('sessions')
        .where({ user_id: targetUserId })
        .whereNull('revoked_at')
        .update({ revoked_at: now });

      await tx('password_reset_requests').where({ id: requestRowId }).update({
        status: 'Completed',
        resolved_by: actorId,
        resolved_at: now,
      });

      await this.audit.record(tx, {
        actorId,
        action: 'ADMIN_COMPLETE_RESET_REQUEST',
        entityType: 'password_reset_request',
        entityId: requestRowId,
        newValue: {
          targetUserId,
          status: 'Completed',
          revokedSessions,
          mustChangePassword: true,
        },
        reason: input.reason ?? 'Completed remote password reset request',
        requestId,
      });

      const tempPass = input.temporaryPassword!;
      return {
        id: requestRowId,
        status: 'Completed' as const,
        revokedSessions,
        handoffCard: {
          username: String(targetUser.username),
          displayName: String(targetUser.display_name),
          temporaryPassword: tempPass,
          handoffMessage: `DARB Account Recovery — Username: ${targetUser.username} | Temporary Password: ${tempPass} | You will be prompted to set a new private password on first sign-in.`,
        },
      };
    });
  }

  /**
   * Human-in-the-loop disciplinary action:
   * - Head Teacher: REMOVE_FROM_SECTION only (within own department)
   * - Admin: REMOVE_FROM_SECTION or EXPEL_FROM_SCHOOL (ends all enrollments, disables user, revokes sessions)
   */
  async executeDisciplinaryAction(
    actor: AuthActor,
    studentId: number,
    input: DisciplinaryActionInput,
    requestId: string,
  ) {
    if (input.action === 'EXPEL_FROM_SCHOOL' && actor.role !== 'admin') {
      throw Errors.forbidden('Only the School Administrator may execute school-wide expulsion');
    }

    const now = this.clock.now();
    const todayISO = this.clock.todayISO();

    return withTransaction(async (tx) => {
      const student = await tx('users as u')
        .join('student_profiles as sp', 'u.id', 'sp.user_id')
        .where({ 'u.id': studentId, 'u.role': 'student' })
        .select('u.id', 'u.username', 'u.display_name as displayName', 'u.status', 'sp.student_code as studentCode')
        .forUpdate()
        .first();
      if (!student) throw Errors.notFound('Student not found');

      if (input.action === 'REMOVE_FROM_SECTION') {
        const sectionId = input.sectionId!;
        const scope = AccessPolicy.scopeFor(actor);
        const secQb = tx('class_sections as cs')
          .join('subjects as subj', 'cs.subject_id', 'subj.id')
          .where('cs.id', sectionId)
          .select('cs.id', 'cs.label', 'subj.name as subjectName');
        AccessPolicy.applySectionScope(secQb, scope);
        const section = await secQb.first();
        if (!section) throw Errors.notFound('Class section not found in your scope');

        const updatedEnrollments = await tx('enrollments')
          .where({ section_id: sectionId, student_id: studentId })
          .whereNull('end_date')
          .update({ end_date: todayISO });

        const closedCases = await tx('follow_up_cases')
          .where({ section_id: sectionId, student_id: studentId })
          .whereIn('status', ['Open', 'InProgress'])
          .update({
            status: 'Closed',
            resolution_note: `[Disciplinary: Removed from Section] ${input.reason}`,
            version: tx.raw('version + 1'),
            updated_at: now,
          });

        await this.audit.record(tx, {
          actorId: actor.userId,
          action: 'DISCIPLINARY_REMOVE_FROM_SECTION',
          entityType: 'enrollment',
          entityId: studentId,
          newValue: { studentId, sectionId, endDate: todayISO, updatedEnrollments, closedCases },
          reason: input.reason,
          requestId,
        });

        return {
          action: input.action,
          studentId,
          sectionId,
          updatedEnrollments,
          closedCases,
          revokedSessions: 0,
        };
      }

      // EXPEL_FROM_SCHOOL (Admin only)
      const updatedEnrollments = await tx('enrollments')
        .where({ student_id: studentId })
        .whereNull('end_date')
        .update({ end_date: todayISO });

      await tx('users')
        .where({ id: studentId })
        .update({ status: 'disabled', updated_at: now });

      const revokedSessions = await tx('sessions')
        .where({ user_id: studentId })
        .whereNull('revoked_at')
        .update({ revoked_at: now });

      const closedCases = await tx('follow_up_cases')
        .where({ student_id: studentId })
        .whereIn('status', ['Open', 'InProgress'])
        .update({
          status: 'Closed',
          resolution_note: `[Disciplinary: Expelled from School] ${input.reason}`,
          version: tx.raw('version + 1'),
          updated_at: now,
        });

      await this.audit.record(tx, {
        actorId: actor.userId,
        action: 'DISCIPLINARY_EXPEL_FROM_SCHOOL',
        entityType: 'user',
        entityId: studentId,
        oldValue: { status: student.status },
        newValue: {
          status: 'disabled',
          endedEnrollments: updatedEnrollments,
          revokedSessions,
          closedCases,
        },
        reason: input.reason,
        requestId,
      });

      return {
        action: input.action,
        studentId,
        sectionId: null,
        updatedEnrollments,
        closedCases,
        revokedSessions,
      };
    });
  }
}
