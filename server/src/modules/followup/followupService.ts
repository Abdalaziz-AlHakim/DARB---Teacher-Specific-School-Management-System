import { getDb } from '../../kernel/db.js';
import { withTransaction } from '../../kernel/txManager.js';
import { Errors } from '../../kernel/errors.js';
import { defaultClock, type Clock } from '../../kernel/clock.js';
import type { CaseStatus } from '../../kernel/schemas/common.js';
import type { CreateCaseInput, ListCasesQuery, UpdateCaseInput } from '../../kernel/schemas/support.js';
import { AccessPolicy, type AuthActor } from '../access/index.js';
import { AuditService } from '../audit/index.js';

export class FollowUpService {
  private readonly audit: AuditService;

  constructor(private readonly clock: Clock = defaultClock) {
    this.audit = new AuditService(clock);
  }

  async createCase(actor: AuthActor, input: CreateCaseInput, requestId: string) {
    const now = this.clock.now();
    return withTransaction(async (tx) => {
      const scope = AccessPolicy.scopeFor(actor);
      const enrQb = tx('enrollments as e')
        .join('class_sections as cs', 'e.section_id', 'cs.id')
        .join('subjects as subj', 'cs.subject_id', 'subj.id')
        .where({ 'e.student_id': input.studentId, 'e.section_id': input.sectionId })
        .select('e.section_id', 'subj.department_id as departmentId');
      AccessPolicy.applySectionScope(enrQb, scope);

      const enr = await enrQb.first();
      if (!enr) throw Errors.notFound('Student enrollment not found in your scope');

      const ownerId = input.ownerId ?? actor.userId;
      const ownerStaff = await tx('staff_profiles as sp')
        .join('users as u', 'sp.user_id', 'u.id')
        .where({ 'sp.user_id': ownerId, 'u.status': 'active' })
        .first();
      if (!ownerStaff) {
        throw Errors.validation('Case owner must be an active staff member', [
          { field: 'ownerId', message: 'Active staff member not found' },
        ]);
      }

      const ruleKey = input.ruleKey ?? null;
      const activeKey = `${input.studentId}:${input.sectionId}:${ruleKey ?? 'manual'}`;

      const dup = await tx('follow_up_cases')
        .where({ active_case_key: activeKey })
        .forUpdate()
        .first();
      if (dup) {
        throw Errors.conflict(
          'DUPLICATE_ACTIVE_CASE',
          'An open or in-progress follow-up case already exists for this student, section, and rule',
        );
      }

      const [id] = await tx('follow_up_cases').insert({
        student_id: input.studentId,
        section_id: input.sectionId,
        source: input.source,
        rule_key: ruleKey,
        owner_id: ownerId,
        reason: input.reason,
        status: 'Open',
        next_action: input.nextAction ?? null,
        next_action_due: input.nextActionDue ?? null,
        resolution_note: null,
        version: 1,
        created_by: actor.userId,
        created_at: now,
        updated_at: now,
      });

      await this.audit.record(tx, {
        actorId: actor.userId,
        action: 'CASE_CREATE',
        entityType: 'follow_up_case',
        entityId: Number(id),
        newValue: {
          studentId: input.studentId,
          sectionId: input.sectionId,
          ruleKey,
          ownerId,
          status: 'Open',
        },
        reason: input.reason,
        requestId,
      });

      return {
        id: Number(id),
        studentId: input.studentId,
        sectionId: input.sectionId,
        source: input.source,
        ruleKey,
        ownerId,
        reason: input.reason,
        status: 'Open' as CaseStatus,
        nextAction: input.nextAction ?? null,
        nextActionDue: input.nextActionDue ?? null,
        resolutionNote: null,
        version: 1,
      };
    });
  }

  async listCases(actor: AuthActor, query: ListCasesQuery) {
    const db = getDb();
    const scope = AccessPolicy.scopeFor(actor);
    const todayISO = this.clock.todayISO();

    const base = db('follow_up_cases as fc')
      .join('class_sections as cs', 'fc.section_id', 'cs.id')
      .join('subjects as subj', 'cs.subject_id', 'subj.id')
      .join('departments as d', 'subj.department_id', 'd.id')
      .join('users as stu', 'fc.student_id', 'stu.id')
      .join('student_profiles as stp', 'fc.student_id', 'stp.user_id')
      .join('users as owner', 'fc.owner_id', 'owner.id');

    AccessPolicy.applySectionScope(base, scope);

    if (query.status) base.where('fc.status', query.status);
    if (query.sectionId !== undefined) base.where('fc.section_id', query.sectionId);
    if (query.studentId !== undefined) base.where('fc.student_id', query.studentId);
    if (query.ownerId !== undefined) base.where('fc.owner_id', query.ownerId);
    if (query.overdueOnly) {
      base.whereIn('fc.status', ['Open', 'InProgress']).where('fc.next_action_due', '<', todayISO);
    }

    const [{ total }] = await base.clone().count('* as total');
    const rows = await base
      .clone()
      .select(
        'fc.id',
        'fc.student_id as studentId',
        'stp.student_code as studentCode',
        'stu.display_name as studentName',
        'fc.section_id as sectionId',
        'cs.label as sectionLabel',
        'subj.name as subjectName',
        'd.name as departmentName',
        'fc.source',
        'fc.rule_key as ruleKey',
        'fc.owner_id as ownerId',
        'owner.display_name as ownerName',
        'fc.reason',
        'fc.status',
        'fc.next_action as nextAction',
        'fc.next_action_due as nextActionDue',
        'fc.resolution_note as resolutionNote',
        'fc.version',
        'fc.created_at as createdAt',
        'fc.updated_at as updatedAt',
      )
      .orderByRaw("FIELD(fc.status, 'Open', 'InProgress', 'Closed', 'Cancelled')")
      .orderBy('fc.next_action_due', 'asc')
      .orderBy('fc.id', 'desc')
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);

    return {
      items: rows.map((r) => ({
        ...r,
        id: Number(r.id),
        studentId: Number(r.studentId),
        sectionId: Number(r.sectionId),
        ownerId: Number(r.ownerId),
        version: Number(r.version),
        overdue:
          (r.status === 'Open' || r.status === 'InProgress') &&
          Boolean(r.nextActionDue) &&
          String(r.nextActionDue) < todayISO,
      })),
      meta: {
        page: query.page,
        pageSize: query.pageSize,
        total: Number(total),
      },
    };
  }

  async updateCase(actor: AuthActor, caseId: number, input: UpdateCaseInput, requestId: string) {
    const now = this.clock.now();

    return withTransaction(async (tx) => {
      const scope = AccessPolicy.scopeFor(actor);
      const qb = tx('follow_up_cases as fc')
        .join('class_sections as cs', 'fc.section_id', 'cs.id')
        .join('subjects as subj', 'cs.subject_id', 'subj.id')
        .where('fc.id', caseId)
        .select('fc.*')
        .forUpdate();
      AccessPolicy.applySectionScope(qb, scope);

      const existing = await qb.first();
      if (!existing) throw Errors.notFound('Follow-up case not found');

      const currentStatus = existing.status as CaseStatus;
      const currentVersion = Number(existing.version);

      if (input.expectedVersion !== undefined && input.expectedVersion !== currentVersion) {
        throw Errors.conflict(
          'VERSION_CONFLICT',
          `Case was modified concurrently (expected version ${input.expectedVersion}, current version ${currentVersion})`,
        );
      }

      const nextStatus: CaseStatus = input.status ?? currentStatus;
      const isTerminalNow = currentStatus === 'Closed' || currentStatus === 'Cancelled';
      const isReopening = isTerminalNow && (nextStatus === 'Open' || nextStatus === 'InProgress');

      if (isReopening && actor.role === 'teacher') {
        throw Errors.forbidden('Only Head Teachers or Administrators may reopen a closed or cancelled case');
      }

      const nextResolutionNote =
        input.resolutionNote !== undefined ? input.resolutionNote : existing.resolution_note;

      if (
        (nextStatus === 'Closed' || nextStatus === 'Cancelled') &&
        (!nextResolutionNote || String(nextResolutionNote).trim().length === 0)
      ) {
        throw Errors.validation('A non-blank resolution note is required when closing or cancelling a case', [
          { field: 'resolutionNote', message: 'Resolution or cancellation note is required' },
        ]);
      }

      // If reopening, ensure no other active case already exists for same (student, section, rule)
      if (isReopening) {
        const activeKey = `${existing.student_id}:${existing.section_id}:${existing.rule_key ?? 'manual'}`;
        const conflict = await tx('follow_up_cases')
          .where({ active_case_key: activeKey })
          .andWhereNot({ id: caseId })
          .first();
        if (conflict) {
          throw Errors.conflict(
            'DUPLICATE_ACTIVE_CASE',
            'Cannot reopen because another active case already exists for this student, section, and rule',
          );
        }
      }

      const nextVersion = currentVersion + 1;
      const updates: Record<string, unknown> = {
        status: nextStatus,
        version: nextVersion,
        updated_at: now,
      };
      if (input.ownerId !== undefined) updates.owner_id = input.ownerId;
      if (input.nextAction !== undefined) updates.next_action = input.nextAction;
      if (input.nextActionDue !== undefined) updates.next_action_due = input.nextActionDue;
      if (input.resolutionNote !== undefined) updates.resolution_note = input.resolutionNote;

      await tx('follow_up_cases').where({ id: caseId }).update(updates);

      await this.audit.record(tx, {
        actorId: actor.userId,
        action: isReopening ? 'CASE_REOPEN' : 'CASE_UPDATE',
        entityType: 'follow_up_case',
        entityId: caseId,
        oldValue: {
          status: currentStatus,
          ownerId: Number(existing.owner_id),
          resolutionNote: existing.resolution_note,
          version: currentVersion,
        },
        newValue: {
          status: nextStatus,
          ownerId: input.ownerId ?? Number(existing.owner_id),
          resolutionNote: nextResolutionNote,
          version: nextVersion,
        },
        reason: nextResolutionNote ? String(nextResolutionNote).slice(0, 500) : null,
        requestId,
      });

      return {
        id: caseId,
        status: nextStatus,
        ownerId: input.ownerId ?? Number(existing.owner_id),
        nextAction: input.nextAction !== undefined ? input.nextAction : existing.next_action,
        nextActionDue: input.nextActionDue !== undefined ? input.nextActionDue : existing.next_action_due,
        resolutionNote: nextResolutionNote,
        version: nextVersion,
      };
    });
  }

  async getCaseById(actor: AuthActor, caseId: number) {
    const db = getDb();
    const scope = AccessPolicy.scopeFor(actor);
    const todayISO = this.clock.todayISO();

    const qb = db('follow_up_cases as fc')
      .join('class_sections as cs', 'fc.section_id', 'cs.id')
      .join('subjects as subj', 'cs.subject_id', 'subj.id')
      .join('departments as d', 'subj.department_id', 'd.id')
      .join('users as stu', 'fc.student_id', 'stu.id')
      .join('student_profiles as stp', 'fc.student_id', 'stp.user_id')
      .join('users as owner', 'fc.owner_id', 'owner.id')
      .where('fc.id', caseId)
      .select(
        'fc.id',
        'fc.student_id as studentId',
        'stp.student_code as studentCode',
        'stu.display_name as studentName',
        'fc.section_id as sectionId',
        'cs.label as sectionLabel',
        'subj.name as subjectName',
        'd.name as departmentName',
        'fc.source',
        'fc.rule_key as ruleKey',
        'fc.owner_id as ownerId',
        'owner.display_name as ownerName',
        'fc.reason',
        'fc.status',
        'fc.next_action as nextAction',
        'fc.next_action_due as nextActionDue',
        'fc.resolution_note as resolutionNote',
        'fc.version',
        'fc.created_at as createdAt',
        'fc.updated_at as updatedAt',
      );
    AccessPolicy.applySectionScope(qb, scope);

    const row = await qb.first();
    if (!row) throw Errors.notFound('Follow-up case not found');

    const noteRows = await db('audit_logs as al')
      .leftJoin('users as u', 'al.actor_id', 'u.id')
      .where({ 'al.entity_type': 'follow_up_case', 'al.entity_id': caseId })
      .whereIn('al.action', ['CASE_CREATE', 'CASE_NOTE', 'CASE_UPDATE', 'CASE_REOPEN'])
      .select(
        'al.id',
        'al.action',
        'al.reason as note',
        'al.occurred_at as createdAt',
        'u.display_name as authorName',
      )
      .orderBy('al.occurred_at', 'asc');

    return {
      ...row,
      id: Number(row.id),
      studentId: Number(row.studentId),
      sectionId: Number(row.sectionId),
      ownerId: Number(row.ownerId),
      version: Number(row.version),
      overdue:
        (row.status === 'Open' || row.status === 'InProgress') &&
        Boolean(row.nextActionDue) &&
        String(row.nextActionDue) < todayISO,
      notes: noteRows
        .filter((n) => n.note && String(n.note).trim().length > 0)
        .map((n) => ({
          id: Number(n.id),
          action: String(n.action),
          note: String(n.note),
          authorName: String(n.authorName),
          createdAt: String(n.createdAt),
        })),
    };
  }

  async addCaseNote(actor: AuthActor, caseId: number, note: string, requestId: string) {
    return withTransaction(async (tx) => {
      const scope = AccessPolicy.scopeFor(actor);
      const qb = tx('follow_up_cases as fc')
        .join('class_sections as cs', 'fc.section_id', 'cs.id')
        .join('subjects as subj', 'cs.subject_id', 'subj.id')
        .where('fc.id', caseId)
        .select('fc.id');
      AccessPolicy.applySectionScope(qb, scope);

      const existing = await qb.first();
      if (!existing) throw Errors.notFound('Follow-up case not found');

      const trimmed = note.trim();
      await this.audit.record(tx, {
        actorId: actor.userId,
        action: 'CASE_NOTE',
        entityType: 'follow_up_case',
        entityId: caseId,
        newValue: { note: trimmed },
        reason: trimmed.slice(0, 500),
        requestId,
      });

      return {
        caseId,
        note: trimmed,
        createdAt: this.clock.now().toISOString(),
      };
    });
  }
}
