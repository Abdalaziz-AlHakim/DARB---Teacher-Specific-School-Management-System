import type { Response } from 'express';
import { getDb } from '../../kernel/db.js';
import { withCancellableQuery } from '../../kernel/txManager.js';
import { defaultClock, type Clock } from '../../kernel/clock.js';
import { AccessPolicy, type AuthActor } from '../access/index.js';
import { AuditService } from '../audit/index.js';
import { serializeCsvRow } from './csvSanitizer.js';

export const EXPORT_ROW_CAP = 10_000;

export class ExportService {
  private readonly audit: AuditService;

  constructor(private readonly clock: Clock = defaultClock) {
    this.audit = new AuditService(clock);
  }

  async streamAttendanceCsv(
    actor: AuthActor,
    res: Response,
    signal: AbortSignal,
    requestId: string,
  ): Promise<void> {
    const scope = AccessPolicy.scopeFor(actor);

    // DD-13: Write AUDIT_LOGS BEFORE streaming CSV response
    await this.audit.record(getDb(), {
      actorId: actor.userId,
      action: 'EXPORT_ATTENDANCE_CSV',
      entityType: 'export',
      newValue: { scope: scope.kind, rowCap: EXPORT_ROW_CAP },
      requestId,
    });

    const rows = await withCancellableQuery(
      signal,
      async (trx) => {
        const qb = trx('attendance_records as ar')
          .join('attendance_sessions as s', 'ar.session_id', 's.id')
          .join('class_sections as cs', 'ar.section_id', 'cs.id')
          .join('subjects as subj', 'cs.subject_id', 'subj.id')
          .join('departments as d', 'subj.department_id', 'd.id')
          .join('users as stu', 'ar.student_id', 'stu.id')
          .join('student_profiles as stp', 'ar.student_id', 'stp.user_id')
          .select(
            's.session_date as date',
            's.period_no as periodNo',
            'd.name as department',
            'subj.name as subject',
            'cs.label as section',
            'stp.student_code as studentCode',
            'stu.display_name as studentName',
            'ar.status',
          )
          .orderBy('s.session_date', 'desc')
          .orderBy('s.period_no', 'asc')
          .limit(EXPORT_ROW_CAP);

        AccessPolicy.applySectionScope(qb, scope);
        return qb;
      },
      requestId,
    );

    if (signal.aborted) return;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="darb-attendance.csv"');
    res.write(
      serializeCsvRow([
        'Date',
        'Period',
        'Department',
        'Subject',
        'Section',
        'Student Code',
        'Student Name',
        'Status',
      ]),
    );
    for (const r of rows) {
      res.write(
        serializeCsvRow([
          r.date,
          r.periodNo,
          r.department,
          r.subject,
          r.section,
          r.studentCode,
          r.studentName,
          r.status,
        ]),
      );
    }
    res.end();
  }

  async streamScoresCsv(
    actor: AuthActor,
    res: Response,
    signal: AbortSignal,
    requestId: string,
  ): Promise<void> {
    const scope = AccessPolicy.scopeFor(actor);

    await this.audit.record(getDb(), {
      actorId: actor.userId,
      action: 'EXPORT_SCORES_CSV',
      entityType: 'export',
      newValue: { scope: scope.kind, rowCap: EXPORT_ROW_CAP },
      requestId,
    });

    const rows = await withCancellableQuery(
      signal,
      async (trx) => {
        const qb = trx('scores as sc')
          .join('assessments as a', 'sc.assessment_id', 'a.id')
          .join('class_sections as cs', 'a.section_id', 'cs.id')
          .join('subjects as subj', 'cs.subject_id', 'subj.id')
          .join('departments as d', 'subj.department_id', 'd.id')
          .join('users as stu', 'sc.student_id', 'stu.id')
          .join('student_profiles as stp', 'sc.student_id', 'stp.user_id')
          .select(
            'a.assessment_date as assessmentDate',
            'd.name as department',
            'subj.name as subject',
            'cs.label as section',
            'a.title as assessmentTitle',
            'stp.student_code as studentCode',
            'stu.display_name as studentName',
            'sc.value',
            'a.max_score as maxScore',
            'a.published_at as publishedAt',
          )
          .orderBy('a.assessment_date', 'desc')
          .limit(EXPORT_ROW_CAP);

        AccessPolicy.applySectionScope(qb, scope);
        return qb;
      },
      requestId,
    );

    if (signal.aborted) return;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="darb-scores.csv"');
    res.write(
      serializeCsvRow([
        'Assessment Date',
        'Department',
        'Subject',
        'Section',
        'Title',
        'Student Code',
        'Student Name',
        'Score',
        'Max Score',
        'Published',
      ]),
    );
    for (const r of rows) {
      res.write(
        serializeCsvRow([
          r.assessmentDate,
          r.department,
          r.subject,
          r.section,
          r.assessmentTitle,
          r.studentCode,
          r.studentName,
          r.value,
          r.maxScore,
          r.publishedAt ? 'Yes' : 'Draft',
        ]),
      );
    }
    res.end();
  }

  async streamCasesCsv(
    actor: AuthActor,
    res: Response,
    signal: AbortSignal,
    requestId: string,
  ): Promise<void> {
    const scope = AccessPolicy.scopeFor(actor);

    await this.audit.record(getDb(), {
      actorId: actor.userId,
      action: 'EXPORT_CASES_CSV',
      entityType: 'export',
      newValue: { scope: scope.kind, rowCap: EXPORT_ROW_CAP },
      requestId,
    });

    const rows = await withCancellableQuery(
      signal,
      async (trx) => {
        const qb = trx('follow_up_cases as fc')
          .join('class_sections as cs', 'fc.section_id', 'cs.id')
          .join('subjects as subj', 'cs.subject_id', 'subj.id')
          .join('departments as d', 'subj.department_id', 'd.id')
          .join('users as stu', 'fc.student_id', 'stu.id')
          .join('student_profiles as stp', 'fc.student_id', 'stp.user_id')
          .join('users as owner', 'fc.owner_id', 'owner.id')
          .select(
            'fc.id',
            'd.name as department',
            'subj.name as subject',
            'cs.label as section',
            'stp.student_code as studentCode',
            'stu.display_name as studentName',
            'fc.rule_key as ruleKey',
            'fc.status',
            'owner.display_name as ownerName',
            'fc.reason',
            'fc.next_action as nextAction',
            'fc.next_action_due as nextActionDue',
            'fc.resolution_note as resolutionNote',
          )
          .orderBy('fc.id', 'desc')
          .limit(EXPORT_ROW_CAP);

        AccessPolicy.applySectionScope(qb, scope);
        return qb;
      },
      requestId,
    );

    if (signal.aborted) return;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="darb-cases.csv"');
    res.write(
      serializeCsvRow([
        'Case ID',
        'Department',
        'Subject',
        'Section',
        'Student Code',
        'Student Name',
        'Rule',
        'Status',
        'Owner',
        'Reason',
        'Next Action',
        'Due Date',
        'Resolution Note',
      ]),
    );
    for (const r of rows) {
      res.write(
        serializeCsvRow([
          r.id,
          r.department,
          r.subject,
          r.section,
          r.studentCode,
          r.studentName,
          r.ruleKey ?? 'manual',
          r.status,
          r.ownerName,
          r.reason,
          r.nextAction ?? '',
          r.nextActionDue ?? '',
          r.resolutionNote ?? '',
        ]),
      );
    }
    res.end();
  }
}
