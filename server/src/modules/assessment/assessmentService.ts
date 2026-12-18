import type { Knex } from 'knex';
import { getDb } from '../../kernel/db.js';
import { withTransaction } from '../../kernel/txManager.js';
import { Errors } from '../../kernel/errors.js';
import { defaultClock, type Clock } from '../../kernel/clock.js';
import type { CreateAssessmentInput, BatchScoresPutInput } from '../../kernel/schemas/assessment.js';
import { AccessPolicy, type AuthActor } from '../access/index.js';
import { AuditService } from '../audit/index.js';

export class AssessmentService {
  private readonly audit: AuditService;

  constructor(private readonly clock: Clock = defaultClock) {
    this.audit = new AuditService(clock);
  }

  private async verifyScopedSection(qbOrTx: Knex, actor: AuthActor, sectionId: number) {
    const scope = AccessPolicy.scopeFor(actor);
    const qb = qbOrTx('class_sections as cs')
      .join('subjects as subj', 'cs.subject_id', 'subj.id')
      .select('cs.id', 'cs.label', 'cs.teacher_id as teacherId', 'subj.name as subjectName')
      .where('cs.id', sectionId);
    AccessPolicy.applySectionScope(qb, scope);
    const row = await qb.first();
    if (!row) throw Errors.notFound('Class section not found');
    return row;
  }

  private computeGradingWindowStatus(startDate: string, dueDate: string): 'Upcoming' | 'Open for Grading' | 'Past Due' {
    const todayISO = this.clock.todayISO();
    if (todayISO < startDate) return 'Upcoming';
    if (todayISO > dueDate) return 'Past Due';
    return 'Open for Grading';
  }

  private async getScopedAssessment(qbOrTx: Knex, actor: AuthActor, assessmentId: number, lock = false) {
    const scope = AccessPolicy.scopeFor(actor);
    const qb = qbOrTx('assessments as a')
      .join('class_sections as cs', 'a.section_id', 'cs.id')
      .join('subjects as subj', 'cs.subject_id', 'subj.id')
      .select(
        'a.id',
        'a.section_id as sectionId',
        'a.title',
        'a.assessment_date as assessmentDate',
        'a.start_date as startDate',
        'a.due_date as dueDate',
        'a.max_score as maxScore',
        'a.published_at as publishedAt',
        'a.version',
        'cs.label as sectionLabel',
        'subj.name as subjectName',
      )
      .where('a.id', assessmentId);
    AccessPolicy.applySectionScope(qb, scope);
    if (lock) qb.forUpdate();
    const row = await qb.first();
    if (!row) throw Errors.notFound('Assessment not found');
    return row;
  }

  async listSectionAssessments(actor: AuthActor, sectionId: number) {
    const db = getDb();
    await this.verifyScopedSection(db, actor, sectionId);

    const rows = await db('assessments as a')
      .leftJoin('scores as sc', 'a.id', 'sc.assessment_id')
      .where('a.section_id', sectionId)
      .select(
        'a.id',
        'a.section_id as sectionId',
        'a.title',
        'a.assessment_date as assessmentDate',
        'a.start_date as startDate',
        'a.due_date as dueDate',
        'a.max_score as maxScore',
        'a.published_at as publishedAt',
        'a.version',
      )
      .count('sc.student_id as scoreCount')
      .avg('sc.value as averageScore')
      .groupBy(
        'a.id',
        'a.section_id',
        'a.title',
        'a.assessment_date',
        'a.start_date',
        'a.due_date',
        'a.max_score',
        'a.published_at',
        'a.version',
      )
      .orderBy('a.start_date', 'desc')
      .orderBy('a.id', 'desc');

    return rows.map((r) => {
      const startDate = String(r.startDate ?? r.assessmentDate);
      const dueDate = String(r.dueDate ?? startDate);
      return {
        id: Number(r.id),
        sectionId: Number(r.sectionId),
        title: String(r.title),
        assessmentDate: String(r.assessmentDate),
        startDate,
        dueDate,
        gradingWindowStatus: this.computeGradingWindowStatus(startDate, dueDate),
        maxScore: Number(r.maxScore),
        publishedAt: r.publishedAt ? String(r.publishedAt) : null,
        status: r.publishedAt ? 'Published' : 'Draft',
        version: Number(r.version),
        scoreCount: Number(r.scoreCount),
        averageScore: r.averageScore !== null && r.averageScore !== undefined ? Number(Number(r.averageScore).toFixed(2)) : null,
      };
    });
  }

  async getAssessmentScores(actor: AuthActor, assessmentId: number, expectedSectionId?: number) {
    const db = getDb();
    const assessment = await this.getScopedAssessment(db, actor, assessmentId);
    if (expectedSectionId !== undefined && Number(assessment.sectionId) !== expectedSectionId) {
      throw Errors.notFound('Assessment not found in this section');
    }

    const roster = await db('enrollments as e')
      .join('users as u', 'e.student_id', 'u.id')
      .join('student_profiles as sp', 'e.student_id', 'sp.user_id')
      .leftJoin('scores as sc', function () {
        this.on('sc.student_id', '=', 'e.student_id').andOnVal('sc.assessment_id', '=', assessmentId);
      })
      .where('e.section_id', assessment.sectionId)
      .select(
        'e.student_id as studentId',
        'sp.student_code as studentCode',
        'u.display_name as displayName',
        'sc.value',
        'sc.updated_at as updatedAt',
      )
      .orderBy('sp.student_code', 'asc');

    const startDate = String(assessment.startDate ?? assessment.assessmentDate);
    const dueDate = String(assessment.dueDate ?? startDate);

    return {
      assessment: {
        id: Number(assessment.id),
        sectionId: Number(assessment.sectionId),
        sectionLabel: String(assessment.sectionLabel),
        subjectName: String(assessment.subjectName),
        title: String(assessment.title),
        assessmentDate: String(assessment.assessmentDate),
        startDate,
        dueDate,
        gradingWindowStatus: this.computeGradingWindowStatus(startDate, dueDate),
        maxScore: Number(assessment.maxScore),
        publishedAt: assessment.publishedAt ? String(assessment.publishedAt) : null,
        status: assessment.publishedAt ? 'Published' : 'Draft',
        version: Number(assessment.version),
      },
      scores: roster.map((r) => ({
        studentId: Number(r.studentId),
        studentCode: String(r.studentCode),
        displayName: String(r.displayName),
        value: r.value !== null && r.value !== undefined ? Number(r.value) : null,
        updatedAt: r.updatedAt ? String(r.updatedAt) : null,
      })),
    };
  }

  async createAssessment(
    actor: AuthActor,
    sectionId: number,
    input: CreateAssessmentInput,
    requestId: string,
  ) {
    const now = this.clock.now();
    const startDate = String(input.startDate ?? input.assessmentDate ?? this.clock.todayISO());
    const dueDate = String(input.dueDate ?? startDate);
    const assessmentDate = String(input.assessmentDate ?? startDate);

    return withTransaction(async (tx) => {
      await this.verifyScopedSection(tx, actor, sectionId);

      const [id] = await tx('assessments').insert({
        section_id: sectionId,
        title: input.title,
        assessment_date: assessmentDate,
        start_date: startDate,
        due_date: dueDate,
        max_score: input.maxScore,
        published_at: null,
        version: 1,
        created_by: actor.userId,
        created_at: now,
        updated_at: now,
      });

      await this.audit.record(tx, {
        actorId: actor.userId,
        action: 'ASSESSMENT_CREATE',
        entityType: 'assessment',
        entityId: Number(id),
        newValue: { sectionId, title: input.title, startDate, dueDate, maxScore: input.maxScore },
        requestId,
      });

      return {
        id: Number(id),
        sectionId,
        title: input.title,
        assessmentDate,
        startDate,
        dueDate,
        gradingWindowStatus: this.computeGradingWindowStatus(startDate, dueDate),
        maxScore: input.maxScore,
        publishedAt: null,
        status: 'Draft' as const,
        version: 1,
      };
    });
  }

  /**
   * Draft assessment deletion (DD-16): allowed ONLY when published_at IS NULL AND score_count === 0.
   */
  async deleteDraftAssessment(actor: AuthActor, assessmentId: number, requestId: string) {
    return withTransaction(async (tx) => {
      const assessment = await this.getScopedAssessment(tx, actor, assessmentId, true);

      if (assessment.publishedAt !== null) {
        throw Errors.conflict(
          'ASSESSMENT_NOT_DELETABLE',
          'Published assessments cannot be deleted',
        );
      }

      const [{ scoreCount }] = await tx('scores')
        .where({ assessment_id: assessmentId })
        .count('* as scoreCount');

      if (Number(scoreCount) > 0) {
        throw Errors.conflict(
          'ASSESSMENT_NOT_DELETABLE',
          'Cannot delete an assessment that already has recorded scores',
        );
      }

      await tx('assessments').where({ id: assessmentId }).delete();

      await this.audit.record(tx, {
        actorId: actor.userId,
        action: 'ASSESSMENT_DELETE_DRAFT',
        entityType: 'assessment',
        entityId: assessmentId,
        oldValue: {
          sectionId: Number(assessment.sectionId),
          title: String(assessment.title),
          maxScore: Number(assessment.maxScore),
        },
        requestId,
      });

      return { deleted: true, id: assessmentId };
    });
  }

  async saveBatchScores(
    actor: AuthActor,
    assessmentId: number,
    input: BatchScoresPutInput,
    requestId: string,
    expectedSectionId?: number,
  ) {
    const seen = new Set<number>();
    for (const entry of input.scores) {
      if (seen.has(entry.studentId)) {
        throw Errors.validation('Duplicate studentId in score batch', [
          { field: 'scores', message: `Duplicate studentId ${entry.studentId}` },
        ]);
      }
      seen.add(entry.studentId);
    }

    const now = this.clock.now();
    const todayISO = this.clock.todayISO();

    return withTransaction(async (tx) => {
      const assessment = await this.getScopedAssessment(tx, actor, assessmentId, true);
      const sectionId = Number(assessment.sectionId);
      if (expectedSectionId !== undefined && sectionId !== expectedSectionId) {
        throw Errors.notFound('Assessment not found in this section');
      }
      const startDate = String(assessment.startDate ?? assessment.assessmentDate);
      if (todayISO < startDate) {
        throw Errors.conflict('ASSESSMENT_NOT_STARTED', `Grading opens on ${startDate}`);
      }
      const maxScore = Number(assessment.maxScore);
      const currentVersion = Number(assessment.version);

      if (input.expectedVersion !== undefined && input.expectedVersion !== currentVersion) {
        throw Errors.conflict(
          'VERSION_CONFLICT',
          `Assessment was modified concurrently (expected version ${input.expectedVersion}, current version ${currentVersion})`,
        );
      }

      // Policy 2.3: Post-publication edits to already-recorded scores require a mandatory audit reason
      const [{ existingScoreCount }] = await tx('scores')
        .where({ assessment_id: assessmentId })
        .count('* as existingScoreCount');
      const hasExistingScores = Number(existingScoreCount) > 0;
      if (assessment.publishedAt !== null && hasExistingScores && (!input.reason || input.reason.trim().length < 5)) {
        throw Errors.validation('A reason of at least 5 characters is required to edit published scores', [
          { field: 'reason', message: 'Mandatory audit reason required after publication' },
        ]);
      }

      const enrolledRows = await tx('enrollments')
        .where({ section_id: sectionId })
        .select('student_id as studentId');
      const enrolledSet = new Set(enrolledRows.map((r) => Number(r.studentId)));

      const details: Array<{ field: string; message: string }> = [];
      for (let i = 0; i < input.scores.length; i++) {
        const entry = input.scores[i];
        if (!enrolledSet.has(entry.studentId)) {
          details.push({
            field: `scores.${i}.studentId`,
            message: `Student ${entry.studentId} is not enrolled in section ${sectionId}`,
          });
        }
        if (entry.value < 0 || entry.value > maxScore) {
          details.push({
            field: `scores.${i}.value`,
            message: `Score must be between 0 and ${maxScore}`,
          });
        }
      }
      if (details.length > 0) {
        throw Errors.validation('One or more score entries are invalid', details);
      }

      for (const entry of input.scores) {
        await tx('scores')
          .insert({
            assessment_id: assessmentId,
            student_id: entry.studentId,
            section_id: sectionId,
            value: entry.value,
            updated_by: actor.userId,
            updated_at: now,
          })
          .onConflict(['assessment_id', 'student_id'])
          .merge({
            value: entry.value,
            updated_by: actor.userId,
            updated_at: now,
          });
      }

      const dueDate = String(assessment.dueDate ?? assessment.startDate ?? assessment.assessmentDate);
      const pastDue = todayISO > dueDate;

      const nextVersion = currentVersion + 1;
      await tx('assessments')
        .where({ id: assessmentId })
        .update({ version: nextVersion, updated_at: now });

      await this.audit.record(tx, {
        actorId: actor.userId,
        action: assessment.publishedAt !== null ? 'ASSESSMENT_SCORES_POST_PUBLISH_EDIT' : 'ASSESSMENT_SCORES_SAVED',
        entityType: 'assessment',
        entityId: assessmentId,
        newValue: {
          sectionId,
          updatedCount: input.scores.length,
          version: nextVersion,
          pastDue,
          dueDate,
        },
        reason: input.reason ?? null,
        requestId,
      });

      return {
        assessmentId,
        sectionId,
        updatedCount: input.scores.length,
        version: nextVersion,
        pastDue,
        dueDate,
      };
    });
  }

  async publishAssessment(actor: AuthActor, assessmentId: number, requestId: string) {
    const now = this.clock.now();
    return withTransaction(async (tx) => {
      const assessment = await this.getScopedAssessment(tx, actor, assessmentId, true);

      if (assessment.publishedAt !== null) {
        return {
          assessmentId,
          publishedAt: String(assessment.publishedAt),
          version: Number(assessment.version),
          alreadyPublished: true,
        };
      }

      const nextVersion = Number(assessment.version) + 1;
      await tx('assessments')
        .where({ id: assessmentId })
        .update({
          published_at: now,
          version: nextVersion,
          updated_at: now,
        });

      await this.audit.record(tx, {
        actorId: actor.userId,
        action: 'ASSESSMENT_PUBLISH',
        entityType: 'assessment',
        entityId: assessmentId,
        newValue: {
          sectionId: Number(assessment.sectionId),
          publishedAt: now.toISOString(),
          version: nextVersion,
        },
        requestId,
      });

      return {
        assessmentId,
        publishedAt: now.toISOString(),
        version: nextVersion,
        alreadyPublished: false,
      };
    });
  }
}
