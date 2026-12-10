import type { Knex } from 'knex';
import { getDb } from '../../kernel/db.js';
import { withTransaction } from '../../kernel/txManager.js';
import { Errors } from '../../kernel/errors.js';
import { defaultClock, type Clock } from '../../kernel/clock.js';
import type { RuleKey } from '../../kernel/schemas/common.js';
import type { CreateFlagDismissalInput, BulkFlagDismissalInput, UpdateRuleSettingInput } from '../../kernel/schemas/support.js';
import { AccessPolicy, type AuthActor } from '../access/index.js';
import { AuditService } from '../audit/index.js';
import {
  ALL_SUPPORT_RULES,
  SUPPORT_RULE_MAP,
  isFlagSuppressed,
  type AttendanceEvidenceItem,
  type ScoreEvidenceItem,
  type RuleEvaluationResult,
} from './rules.js';

export interface ActiveFlagView {
  studentId: number;
  studentCode: string;
  studentName: string;
  sectionId: number;
  sectionLabel: string;
  subjectName: string;
  departmentId: number;
  departmentName: string;
  ruleKey: RuleKey;
  windowStart: string | null;
  windowEnd: string | null;
  threshold: number;
  observed: number;
  summary: string;
  evidence: Array<Record<string, unknown>>;
  disclaimer: string;
  suppressed: boolean;
  dismissalId: number | null;
  activeCaseId: number | null;
  activeCaseStatus: string | null;
}

interface EffectiveRuleConfig {
  enabled: boolean;
  params: Record<string, number>;
}

export class SupportService {
  private readonly audit: AuditService;

  constructor(private readonly clock: Clock = defaultClock) {
    this.audit = new AuditService(clock);
  }

  private resolveRuleConfig(
    settingsRows: Array<{
      ruleKey: string;
      departmentId: number | null;
      enabled: boolean;
      params: unknown;
    }>,
    ruleKey: RuleKey,
    departmentId: number,
  ): EffectiveRuleConfig {
    const rule = SUPPORT_RULE_MAP[ruleKey];
    const deptOverride = settingsRows.find(
      (r) => r.ruleKey === ruleKey && r.departmentId === departmentId,
    );
    const globalSetting = settingsRows.find(
      (r) => r.ruleKey === ruleKey && r.departmentId === null,
    );
    const chosen = deptOverride ?? globalSetting;

    if (!chosen) {
      return { enabled: true, params: { ...rule.defaultParams } };
    }

    const parsedParams =
      typeof chosen.params === 'string'
        ? (JSON.parse(chosen.params) as Record<string, number>)
        : ((chosen.params ?? {}) as Record<string, number>);

    return {
      enabled: Boolean(chosen.enabled),
      params: { ...rule.defaultParams, ...parsedParams },
    };
  }

  /**
   * Computes on-demand support flags in bounded SQL (5 queries total, zero N+1).
   */
  async listFlags(
    actor: AuthActor,
    filter: { sectionId?: number; ruleKey?: RuleKey; includeDismissed?: boolean } = {},
    db: Knex = getDb(),
  ): Promise<ActiveFlagView[]> {
    const scope = AccessPolicy.scopeFor(actor);
    const todayISO = this.clock.todayISO();

    // Query 1: Scoped enrollments
    const enrollQb = db('enrollments as e')
      .join('class_sections as cs', 'e.section_id', 'cs.id')
      .join('subjects as subj', 'cs.subject_id', 'subj.id')
      .join('departments as d', 'subj.department_id', 'd.id')
      .join('users as stu', 'e.student_id', 'stu.id')
      .join('student_profiles as stp', 'e.student_id', 'stp.user_id')
      .select(
        'e.student_id as studentId',
        'stp.student_code as studentCode',
        'stu.display_name as studentName',
        'cs.id as sectionId',
        'cs.label as sectionLabel',
        'subj.name as subjectName',
        'd.id as departmentId',
        'd.name as departmentName',
      );
    AccessPolicy.applySectionScope(enrollQb, scope);
    if (filter.sectionId !== undefined) enrollQb.where('cs.id', filter.sectionId);

    const enrollments = await enrollQb;
    if (enrollments.length === 0) return [];

    const sectionIds = Array.from(new Set(enrollments.map((e) => Number(e.sectionId))));

    // Query 2: Rule settings (global + department overrides)
    const settingsRaw = await db('support_rule_settings').select(
      'rule_key as ruleKey',
      'department_id as departmentId',
      'enabled',
      'params',
    );
    const settingsRows = settingsRaw.map((r) => ({
      ruleKey: String(r.ruleKey),
      departmentId: r.departmentId !== null && r.departmentId !== undefined ? Number(r.departmentId) : null,
      enabled: Boolean(r.enabled),
      params: r.params,
    }));

    // Query 3: Attendance records for scoped sections
    const attRows = await db('attendance_records as ar')
      .join('attendance_sessions as s', 'ar.session_id', 's.id')
      .whereIn('ar.section_id', sectionIds)
      .select(
        'ar.student_id as studentId',
        'ar.section_id as sectionId',
        's.session_date as date',
        's.period_no as periodNo',
        'ar.status',
      );

    // Query 4: Published scores for scoped sections
    const scoreRows = await db('scores as sc')
      .join('assessments as a', 'sc.assessment_id', 'a.id')
      .whereIn('a.section_id', sectionIds)
      .whereNotNull('a.published_at')
      .select(
        'sc.student_id as studentId',
        'a.section_id as sectionId',
        'a.id as assessmentId',
        'a.title',
        'a.assessment_date as assessmentDate',
        'sc.value',
        'a.max_score as maxScore',
      );

    // Query 5: Active dismissals + active follow-up cases in one pass (2 tiny indexed queries -> 6 total)
    const [dismissals, activeCases] = await Promise.all([
      db('flag_dismissals')
        .whereIn('section_id', sectionIds)
        .whereNull('revoked_at')
        .select(
          'id',
          'student_id as studentId',
          'section_id as sectionId',
          'rule_key as ruleKey',
          'observed_at_dismissal as observedAtDismissal',
          'suppress_until as suppressUntil',
          'revoked_at as revokedAt',
        )
        .orderBy('id', 'desc'),
      db('follow_up_cases')
        .whereIn('section_id', sectionIds)
        .whereIn('status', ['Open', 'InProgress'])
        .select(
          'id',
          'student_id as studentId',
          'section_id as sectionId',
          'rule_key as ruleKey',
          'status',
        ),
    ]);

    // Index by `${studentId}:${sectionId}`
    const attByKey = new Map<string, AttendanceEvidenceItem[]>();
    for (const r of attRows) {
      const k = `${r.studentId}:${r.sectionId}`;
      const list = attByKey.get(k) ?? [];
      list.push({
        date: String(r.date),
        periodNo: Number(r.periodNo),
        status: r.status as AttendanceEvidenceItem['status'],
      });
      attByKey.set(k, list);
    }

    const scoreByKey = new Map<string, ScoreEvidenceItem[]>();
    for (const r of scoreRows) {
      const k = `${r.studentId}:${r.sectionId}`;
      const list = scoreByKey.get(k) ?? [];
      list.push({
        assessmentId: Number(r.assessmentId),
        title: String(r.title),
        assessmentDate: String(r.assessmentDate),
        value: Number(r.value),
        maxScore: Number(r.maxScore),
      });
      scoreByKey.set(k, list);
    }

    const dismissalByKey = new Map<
      string,
      { id: number; observedAtDismissal: number; suppressUntil: string | null; revokedAt: string | null }
    >();
    for (const d of dismissals) {
      const k = `${d.studentId}:${d.sectionId}:${d.ruleKey}`;
      if (!dismissalByKey.has(k)) {
        dismissalByKey.set(k, {
          id: Number(d.id),
          observedAtDismissal: Number(d.observedAtDismissal),
          suppressUntil: d.suppressUntil ? String(d.suppressUntil) : null,
          revokedAt: d.revokedAt ? String(d.revokedAt) : null,
        });
      }
    }

    const caseByKey = new Map<string, { id: number; status: string }>();
    for (const c of activeCases) {
      if (c.ruleKey) {
        caseByKey.set(`${c.studentId}:${c.sectionId}:${c.ruleKey}`, {
          id: Number(c.id),
          status: String(c.status),
        });
      }
    }

    const rulesToRun = filter.ruleKey ? [SUPPORT_RULE_MAP[filter.ruleKey]] : ALL_SUPPORT_RULES;
    const flags: ActiveFlagView[] = [];

    for (const enr of enrollments) {
      const studentId = Number(enr.studentId);
      const sectionId = Number(enr.sectionId);
      const departmentId = Number(enr.departmentId);
      const pairKey = `${studentId}:${sectionId}`;

      const evidence = {
        todayISO,
        attendance: attByKey.get(pairKey) ?? [],
        publishedScores: scoreByKey.get(pairKey) ?? [],
      };

      for (const rule of rulesToRun) {
        const cfg = this.resolveRuleConfig(settingsRows, rule.ruleKey, departmentId);
        if (!cfg.enabled) continue;

        const result: RuleEvaluationResult = rule.evaluate(evidence, cfg.params);
        if (!result.triggered) continue;

        const flagKey = `${studentId}:${sectionId}:${rule.ruleKey}`;
        const dismissal = dismissalByKey.get(flagKey) ?? null;
        const suppressed = isFlagSuppressed(rule.ruleKey, result.observed, todayISO, dismissal);

        if (suppressed && !filter.includeDismissed) continue;

        const activeCase = caseByKey.get(flagKey) ?? null;

        flags.push({
          studentId,
          studentCode: String(enr.studentCode),
          studentName: String(enr.studentName),
          sectionId,
          sectionLabel: String(enr.sectionLabel),
          subjectName: String(enr.subjectName),
          departmentId,
          departmentName: String(enr.departmentName),
          ruleKey: rule.ruleKey,
          windowStart: result.windowStart,
          windowEnd: result.windowEnd,
          threshold: result.threshold,
          observed: result.observed,
          summary: result.summary,
          evidence: result.evidence,
          disclaimer: result.disclaimer,
          suppressed,
          dismissalId: dismissal?.id ?? null,
          activeCaseId: activeCase?.id ?? null,
          activeCaseStatus: activeCase?.status ?? null,
        });
      }
    }

    // Sort highest severity first (absence/decline descending, low_score ascending)
    flags.sort((a, b) => {
      if (a.ruleKey === b.ruleKey) {
        return a.ruleKey === 'low_score' ? a.observed - b.observed : b.observed - a.observed;
      }
      return a.ruleKey.localeCompare(b.ruleKey);
    });

    return flags;
  }

  async getFlagDetail(actor: AuthActor, studentId: number, sectionId: number, ruleKey: RuleKey) {
    const db = getDb();
    const scope = AccessPolicy.scopeFor(actor);

    const enrQb = db('enrollments as e')
      .join('class_sections as cs', 'e.section_id', 'cs.id')
      .join('subjects as subj', 'cs.subject_id', 'subj.id')
      .join('departments as d', 'subj.department_id', 'd.id')
      .join('users as stu', 'e.student_id', 'stu.id')
      .join('student_profiles as stp', 'e.student_id', 'stp.user_id')
      .where({ 'e.student_id': studentId, 'e.section_id': sectionId })
      .select(
        'e.student_id as studentId',
        'stp.student_code as studentCode',
        'stu.display_name as studentName',
        'cs.id as sectionId',
        'cs.label as sectionLabel',
        'subj.name as subjectName',
        'd.id as departmentId',
        'd.name as departmentName',
      );
    AccessPolicy.applySectionScope(enrQb, scope);

    const enr = await enrQb.first();
    if (!enr) throw Errors.notFound('Flag target not found');

    const flags = await this.listFlags(actor, { sectionId, ruleKey, includeDismissed: true });
    const match = flags.find((f) => f.studentId === studentId && f.sectionId === sectionId && f.ruleKey === ruleKey);

    if (!match) {
      throw Errors.notFound('No active flag found for this student, section, and rule');
    }
    return match;
  }

  async dismissFlag(actor: AuthActor, input: CreateFlagDismissalInput, requestId: string) {
    const now = this.clock.now();
    return withTransaction(async (tx) => {
      const scope = AccessPolicy.scopeFor(actor);
      const enrQb = tx('enrollments as e')
        .join('class_sections as cs', 'e.section_id', 'cs.id')
        .join('subjects as subj', 'cs.subject_id', 'subj.id')
        .where({ 'e.student_id': input.studentId, 'e.section_id': input.sectionId })
        .select('e.section_id');
      AccessPolicy.applySectionScope(enrQb, scope);

      const enr = await enrQb.first();
      if (!enr) throw Errors.notFound('Student enrollment not found in your scope');

      const [id] = await tx('flag_dismissals').insert({
        student_id: input.studentId,
        section_id: input.sectionId,
        rule_key: input.ruleKey,
        observed_at_dismissal: input.observedAtDismissal,
        suppress_until: input.suppressUntil ?? null,
        reason: input.reason,
        dismissed_by: actor.userId,
        dismissed_at: now,
        revoked_at: null,
        revoked_by: null,
      });

      await this.audit.record(tx, {
        actorId: actor.userId,
        action: 'SUPPORT_FLAG_DISMISS',
        entityType: 'flag_dismissal',
        entityId: Number(id),
        newValue: { ...input },
        reason: input.reason,
        requestId,
      });

      return {
        id: Number(id),
        ...input,
        dismissedBy: actor.userId,
        dismissedAt: now.toISOString(),
      };
    });
  }

  /**
   * Head Teacher atomic bulk flag dismissal: validates every item within SQL scope
   * and writes individual flag_dismissals + AUDIT_LOGS rows inside a single transaction.
   * Any out-of-scope or invalid item rolls back the entire batch.
   */
  async bulkDismissFlags(actor: AuthActor, input: BulkFlagDismissalInput, requestId: string) {
    const now = this.clock.now();
    return withTransaction(async (tx) => {
      const scope = AccessPolicy.scopeFor(actor);
      const createdIds: number[] = [];

      for (const item of input.flags) {
        const enrQb = tx('enrollments as e')
          .join('class_sections as cs', 'e.section_id', 'cs.id')
          .join('subjects as subj', 'cs.subject_id', 'subj.id')
          .where({ 'e.student_id': item.studentId, 'e.section_id': item.sectionId })
          .select('e.section_id');
        AccessPolicy.applySectionScope(enrQb, scope);

        const enr = await enrQb.first();
        if (!enr) {
          throw Errors.notFound(
            `Student ${item.studentId} enrollment in section ${item.sectionId} not found in your scope`,
          );
        }

        const [id] = await tx('flag_dismissals').insert({
          student_id: item.studentId,
          section_id: item.sectionId,
          rule_key: item.ruleKey,
          observed_at_dismissal: item.observedAtDismissal,
          suppress_until: input.suppressUntil ?? null,
          reason: input.reason,
          dismissed_by: actor.userId,
          dismissed_at: now,
          revoked_at: null,
          revoked_by: null,
        });
        const dismissalId = Number(id);
        createdIds.push(dismissalId);

        await this.audit.record(tx, {
          actorId: actor.userId,
          action: 'SUPPORT_FLAG_BULK_DISMISS',
          entityType: 'flag_dismissal',
          entityId: dismissalId,
          newValue: {
            studentId: item.studentId,
            sectionId: item.sectionId,
            ruleKey: item.ruleKey,
            observedAtDismissal: item.observedAtDismissal,
            suppressUntil: input.suppressUntil ?? null,
          },
          reason: input.reason,
          requestId,
        });
      }

      return {
        dismissedCount: createdIds.length,
        dismissalIds: createdIds,
        dismissedAt: now.toISOString(),
      };
    });
  }

  async undoDismissal(actor: AuthActor, dismissalId: number, requestId: string) {
    const now = this.clock.now();
    return withTransaction(async (tx) => {
      const scope = AccessPolicy.scopeFor(actor);
      const qb = tx('flag_dismissals as fd')
        .join('class_sections as cs', 'fd.section_id', 'cs.id')
        .join('subjects as subj', 'cs.subject_id', 'subj.id')
        .where('fd.id', dismissalId)
        .select('fd.id', 'fd.revoked_at as revokedAt', 'fd.student_id as studentId', 'fd.section_id as sectionId', 'fd.rule_key as ruleKey')
        .forUpdate();
      AccessPolicy.applySectionScope(qb, scope);

      const row = await qb.first();
      if (!row) throw Errors.notFound('Flag dismissal not found');

      if (row.revokedAt === null) {
        await tx('flag_dismissals')
          .where({ id: dismissalId })
          .update({ revoked_at: now, revoked_by: actor.userId });

        await this.audit.record(tx, {
          actorId: actor.userId,
          action: 'SUPPORT_FLAG_DISMISS_UNDO',
          entityType: 'flag_dismissal',
          entityId: dismissalId,
          oldValue: { revokedAt: null },
          newValue: { revokedAt: now.toISOString() },
          requestId,
        });
      }

      return { id: dismissalId, revoked: true };
    });
  }

  async listRuleSettings(actor: AuthActor) {
    const db = getDb();
    const scope = AccessPolicy.scopeFor(actor);
    const qb = db('support_rule_settings as srs')
      .leftJoin('departments as d', 'srs.department_id', 'd.id')
      .select(
        'srs.id',
        'srs.rule_key as ruleKey',
        'srs.department_id as departmentId',
        'd.name as departmentName',
        'srs.enabled',
        'srs.params',
        'srs.updated_at as updatedAt',
      )
      .orderBy('srs.rule_key', 'asc')
      .orderBy('srs.dept_scope_id', 'asc');

    if (scope.kind === 'department' || scope.kind === 'teacher') {
      qb.where(function () {
        this.whereNull('srs.department_id').orWhere('srs.department_id', scope.departmentId);
      });
    }

    const rows = await qb;
    return rows.map((r) => ({
      id: Number(r.id),
      ruleKey: r.ruleKey as RuleKey,
      departmentId: r.departmentId !== null && r.departmentId !== undefined ? Number(r.departmentId) : null,
      departmentName: r.departmentName ? String(r.departmentName) : 'Global Default',
      enabled: Boolean(r.enabled),
      params: typeof r.params === 'string' ? JSON.parse(r.params) : r.params,
      updatedAt: String(r.updatedAt),
    }));
  }

  async upsertRuleSetting(actor: AuthActor, input: UpdateRuleSettingInput, requestId: string) {
    let targetDeptId: number | null = input.departmentId ?? null;

    if (actor.role === 'head_teacher') {
      if (actor.departmentId === null) {
        throw Errors.forbidden('Head teacher has no assigned department');
      }
      if (targetDeptId !== null && targetDeptId !== actor.departmentId) {
        throw Errors.forbidden('Head teachers may only configure settings for their own department');
      }
      targetDeptId = actor.departmentId;
    }

    const now = this.clock.now();
    return withTransaction(async (tx) => {
      if (targetDeptId !== null) {
        const dept = await tx('departments').where({ id: targetDeptId }).first();
        if (!dept) {
          throw Errors.validation('Department not found', [
            { field: 'departmentId', message: 'Department does not exist' },
          ]);
        }
      }

      const deptScopeId = targetDeptId ?? 0;
      const existing = await tx('support_rule_settings')
        .where({ rule_key: input.ruleKey, dept_scope_id: deptScopeId })
        .forUpdate()
        .first();

      let id: number;
      if (existing) {
        id = Number(existing.id);
        await tx('support_rule_settings')
          .where({ id })
          .update({
            enabled: input.enabled,
            params: JSON.stringify(input.params),
            updated_by: actor.userId,
            updated_at: now,
          });
      } else {
        const [insertedId] = await tx('support_rule_settings').insert({
          rule_key: input.ruleKey,
          department_id: targetDeptId,
          enabled: input.enabled,
          params: JSON.stringify(input.params),
          updated_by: actor.userId,
          updated_at: now,
        });
        id = Number(insertedId);
      }

      await this.audit.record(tx, {
        actorId: actor.userId,
        action: 'SUPPORT_RULE_SETTING_UPSERT',
        entityType: 'support_rule_setting',
        entityId: id,
        oldValue: existing ? { enabled: Boolean(existing.enabled), params: existing.params } : null,
        newValue: { ruleKey: input.ruleKey, departmentId: targetDeptId, enabled: input.enabled, params: input.params },
        requestId,
      });

      return {
        id,
        ruleKey: input.ruleKey,
        departmentId: targetDeptId,
        enabled: input.enabled,
        params: input.params,
      };
    });
  }
}
