import { getDb } from '../../kernel/db.js';
import { withTransaction } from '../../kernel/txManager.js';
import { Errors } from '../../kernel/errors.js';
import { defaultClock, type Clock } from '../../kernel/clock.js';
import type { TrendDirection } from '../../kernel/schemas/common.js';
import type { UpdateStudentGoalsInput } from '../../kernel/schemas/assessment.js';
import { AccessPolicy, type AuthActor } from '../access/index.js';

export interface SectionProgressSummary {
  sectionId: number;
  sectionLabel: string;
  subjectName: string;
  departmentName: string;
  attendanceRate: number;
  totalSessions: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  excusedCount: number;
  punctualityAdvisory: boolean;
  averageScorePercent: number | null;
  publishedAssessmentCount: number;
  trendDirection: TrendDirection;
}

export interface StudentGoalsSummary {
  targetAttendancePct: number;
  targetGradePct: number;
  attendanceDeltaPct: number;
  gradeDeltaPct: number | null;
  sessionsAwayFromAttendanceGoal: number;
  attendanceStatusLabel: string;
  gradeStatusLabel: string;
}

export interface UpcomingPublishedAssessment {
  assessmentId: number;
  sectionId: number;
  sectionLabel: string;
  subjectName: string;
  title: string;
  assessmentDate: string;
  maxScore: number;
  daysRemaining: number;
}

export interface NewUpdatesSummary {
  hasNewUpdates: boolean;
  newPublishedResultsCount: number;
  newAttendanceUpdatesCount: number;
  lastSeenAt: string | null;
}

export interface StudentProgressSummary {
  studentId: number;
  studentCode: string;
  displayName: string;
  attendanceRate: number;
  totalSessions: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  excusedCount: number;
  punctualityAdvisory: boolean;
  averageScorePercent: number | null;
  publishedAssessmentCount: number;
  trendDirection: TrendDirection;
  goals: StudentGoalsSummary;
  upcomingPublishedAssessments: UpcomingPublishedAssessment[];
  newUpdates: NewUpdatesSummary;
  sections: SectionProgressSummary[];
}

function calendarDaysBetween(earlierISO: string, laterISO: string): number {
  const a = new Date(`${earlierISO}T00:00:00Z`).getTime();
  const b = new Date(`${laterISO}T00:00:00Z`).getTime();
  return Math.floor((b - a) / (24 * 60 * 60 * 1000));
}

function computeSessionsAway(total: number, absent: number, targetPct: number): number {
  if (total === 0) return 0;
  const currentPct = ((total - absent) / total) * 100;
  if (currentPct >= targetPct) return 0;
  if (targetPct >= 100) return absent > 0 ? 999 : 0;
  // Solve: (total - absent + k) / (total + k) >= targetPct / 100
  const targetRatio = targetPct / 100;
  const numerator = targetRatio * total - (total - absent);
  const denominator = 1 - targetRatio;
  return Math.max(1, Math.ceil(numerator / denominator));
}

export function computeTrendDirection(
  chronologicalScorePercents: number[],
  attendanceRate: number,
  averageScorePercent: number | null,
): TrendDirection {
  if (chronologicalScorePercents.length >= 2) {
    const mid = Math.floor(chronologicalScorePercents.length / 2);
    const earlier = chronologicalScorePercents.slice(0, mid);
    const recent = chronologicalScorePercents.slice(mid);
    const earlierAvg = earlier.reduce((a, b) => a + b, 0) / earlier.length;
    const recentAvg = recent.reduce((a, b) => a + b, 0) / recent.length;
    const delta = recentAvg - earlierAvg;

    if (delta >= 5) return 'Improving';
    if (delta <= -10) return 'Needs Attention';
  }

  if (attendanceRate < 80 || (averageScorePercent !== null && averageScorePercent < 55)) {
    return 'Needs Attention';
  }
  return 'Steady';
}

export class ProgressService {
  constructor(private readonly clock: Clock = defaultClock) {}

  async getStudentProfile(studentId: number) {
    const db = getDb();
    const row = await db('users as u')
      .join('student_profiles as sp', 'u.id', 'sp.user_id')
      .where('u.id', studentId)
      .select(
        'u.id',
        'u.username',
        'u.display_name as displayName',
        'sp.student_code as studentCode',
        'sp.target_attendance_pct as targetAttendancePct',
        'sp.target_grade_pct as targetGradePct',
        'sp.last_seen_at as lastSeenAt',
      )
      .first();

    if (!row) throw Errors.notFound('Student profile not found');

    const sections = await db('enrollments as e')
      .join('class_sections as cs', 'e.section_id', 'cs.id')
      .join('subjects as subj', 'cs.subject_id', 'subj.id')
      .join('departments as d', 'subj.department_id', 'd.id')
      .join('users as t', 'cs.teacher_id', 't.id')
      .where('e.student_id', studentId)
      .select(
        'cs.id as sectionId',
        'cs.label as sectionLabel',
        'subj.name as subjectName',
        'subj.code as subjectCode',
        'd.name as departmentName',
        't.display_name as teacherName',
      )
      .orderBy('cs.id', 'asc');

    return {
      id: Number(row.id),
      username: String(row.username),
      displayName: String(row.displayName),
      studentCode: String(row.studentCode),
      targetAttendancePct: Number(row.targetAttendancePct),
      targetGradePct: Number(row.targetGradePct),
      lastSeenAt: row.lastSeenAt ? String(row.lastSeenAt) : null,
      enrolledSections: sections.map((s) => ({
        sectionId: Number(s.sectionId),
        sectionLabel: String(s.sectionLabel),
        subjectName: String(s.subjectName),
        subjectCode: String(s.subjectCode),
        departmentName: String(s.departmentName),
        teacherName: String(s.teacherName),
      })),
    };
  }

  async getStudentGoals(studentId: number): Promise<StudentGoalsSummary> {
    const progress = await this.getStudentProgress(studentId);
    return progress.goals;
  }

  async updateStudentGoals(
    studentId: number,
    input: UpdateStudentGoalsInput,
  ): Promise<StudentGoalsSummary> {
    await withTransaction(async (tx) => {
      const updated = await tx('student_profiles')
        .where({ user_id: studentId })
        .update({
          target_attendance_pct: input.targetAttendancePct,
          target_grade_pct: input.targetGradePct,
        });
      if (updated === 0) throw Errors.notFound('Student profile not found');
    });
    return this.getStudentGoals(studentId);
  }

  async acknowledgeUpdates(studentId: number): Promise<{ lastSeenAt: string }> {
    const now = this.clock.now();
    await withTransaction(async (tx) => {
      const updated = await tx('student_profiles')
        .where({ user_id: studentId })
        .update({ last_seen_at: now });
      if (updated === 0) throw Errors.notFound('Student profile not found');
    });
    return { lastSeenAt: now.toISOString() };
  }

  async getStudentAttendance(
    studentId: number,
    filter: { page: number; pageSize: number; from?: string; to?: string },
  ) {
    const db = getDb();
    const profile = await db('student_profiles')
      .where({ user_id: studentId })
      .select('last_seen_at as lastSeenAt')
      .first();
    const lastSeenTime = profile?.lastSeenAt ? new Date(profile.lastSeenAt).getTime() : null;

    const base = db('attendance_records as ar')
      .join('attendance_sessions as s', 'ar.session_id', 's.id')
      .join('class_sections as cs', 'ar.section_id', 'cs.id')
      .join('subjects as subj', 'cs.subject_id', 'subj.id')
      .where('ar.student_id', studentId);

    if (filter.from) base.where('s.session_date', '>=', filter.from);
    if (filter.to) base.where('s.session_date', '<=', filter.to);

    const [{ total }] = await base.clone().count('* as total');
    const rows = await base
      .clone()
      .select(
        's.session_date as date',
        's.period_no as periodNo',
        'cs.id as sectionId',
        'cs.label as sectionLabel',
        'subj.name as subjectName',
        'ar.status',
        'ar.updated_at as updatedAt',
      )
      .orderBy('s.session_date', 'desc')
      .orderBy('s.period_no', 'desc')
      .limit(filter.pageSize)
      .offset((filter.page - 1) * filter.pageSize);

    return {
      items: rows.map((r) => ({
        date: String(r.date),
        periodNo: Number(r.periodNo),
        sectionId: Number(r.sectionId),
        sectionLabel: String(r.sectionLabel),
        subjectName: String(r.subjectName),
        status: String(r.status),
        updatedAt: String(r.updatedAt),
        isNew: lastSeenTime === null || new Date(r.updatedAt).getTime() > lastSeenTime,
      })),
      meta: {
        page: filter.page,
        pageSize: filter.pageSize,
        total: Number(total),
      },
    };
  }

  /**
   * Student self-service published assessment results ONLY (published_at IS NOT NULL).
   */
  async getStudentPublishedResults(
    studentId: number,
    filter: { page: number; pageSize: number; sectionId?: number },
  ) {
    const db = getDb();
    const profile = await db('student_profiles')
      .where({ user_id: studentId })
      .select('last_seen_at as lastSeenAt')
      .first();
    const lastSeenTime = profile?.lastSeenAt ? new Date(profile.lastSeenAt).getTime() : null;

    const base = db('scores as sc')
      .join('assessments as a', 'sc.assessment_id', 'a.id')
      .join('class_sections as cs', 'a.section_id', 'cs.id')
      .join('subjects as subj', 'cs.subject_id', 'subj.id')
      .where('sc.student_id', studentId)
      .whereNotNull('a.published_at');

    if (filter.sectionId !== undefined) base.where('a.section_id', filter.sectionId);

    const [{ total }] = await base.clone().count('* as total');
    const rows = await base
      .clone()
      .select(
        'a.id as assessmentId',
        'a.title',
        'a.assessment_date as assessmentDate',
        'a.max_score as maxScore',
        'a.published_at as publishedAt',
        'sc.value',
        'cs.id as sectionId',
        'cs.label as sectionLabel',
        'subj.name as subjectName',
      )
      .orderBy('a.assessment_date', 'desc')
      .orderBy('a.id', 'desc')
      .limit(filter.pageSize)
      .offset((filter.page - 1) * filter.pageSize);

    return {
      items: rows.map((r) => {
        const value = Number(r.value);
        const maxScore = Number(r.maxScore);
        return {
          assessmentId: Number(r.assessmentId),
          title: String(r.title),
          assessmentDate: String(r.assessmentDate),
          publishedAt: String(r.publishedAt),
          sectionId: Number(r.sectionId),
          sectionLabel: String(r.sectionLabel),
          subjectName: String(r.subjectName),
          value,
          maxScore,
          percentage: Number(((value / maxScore) * 100).toFixed(1)),
          isNew: lastSeenTime === null || new Date(r.publishedAt).getTime() > lastSeenTime,
        };
      }),
      meta: {
        page: filter.page,
        pageSize: filter.pageSize,
        total: Number(total),
      },
    };
  }

  async getStudentProgress(
    studentId: number,
    allowedSectionIds?: number[],
  ): Promise<StudentProgressSummary> {
    const db = getDb();
    const todayISO = this.clock.todayISO();

    const student = await db('users as u')
      .join('student_profiles as sp', 'u.id', 'sp.user_id')
      .where('u.id', studentId)
      .select(
        'u.id',
        'u.display_name as displayName',
        'sp.student_code as studentCode',
        'sp.target_attendance_pct as targetAttendancePct',
        'sp.target_grade_pct as targetGradePct',
        'sp.last_seen_at as lastSeenAt',
      )
      .first();

    if (!student) throw Errors.notFound('Student not found');

    const targetAttendancePct = Number(student.targetAttendancePct ?? 90);
    const targetGradePct = Number(student.targetGradePct ?? 80);
    const lastSeenAt: string | null = student.lastSeenAt ? String(student.lastSeenAt) : null;
    const lastSeenTime = lastSeenAt ? new Date(lastSeenAt).getTime() : null;

    const enrollQb = db('enrollments as e')
      .join('class_sections as cs', 'e.section_id', 'cs.id')
      .join('subjects as subj', 'cs.subject_id', 'subj.id')
      .join('departments as d', 'subj.department_id', 'd.id')
      .where('e.student_id', studentId)
      .select(
        'cs.id as sectionId',
        'cs.label as sectionLabel',
        'subj.name as subjectName',
        'd.name as departmentName',
      )
      .orderBy('cs.id', 'asc');

    if (allowedSectionIds) {
      if (allowedSectionIds.length === 0) throw Errors.notFound('Student not found');
      enrollQb.whereIn('cs.id', allowedSectionIds);
    }

    const enrolledSections = await enrollQb;
    if (allowedSectionIds && enrolledSections.length === 0) {
      throw Errors.notFound('Student not found');
    }

    const sectionIds = enrolledSections.map((s) => Number(s.sectionId));

    const [attRows, scoreRows, upcomingRows] =
      sectionIds.length > 0
        ? await Promise.all([
            db('attendance_records')
              .where('student_id', studentId)
              .whereIn('section_id', sectionIds)
              .select('section_id as sectionId', 'status', 'updated_at as updatedAt'),
            db('scores as sc')
              .join('assessments as a', 'sc.assessment_id', 'a.id')
              .where('sc.student_id', studentId)
              .whereIn('a.section_id', sectionIds)
              .whereNotNull('a.published_at')
              .select(
                'a.section_id as sectionId',
                'a.assessment_date as assessmentDate',
                'a.published_at as publishedAt',
                'sc.value',
                'a.max_score as maxScore',
              )
              .orderBy('a.assessment_date', 'asc')
              .orderBy('a.id', 'asc'),
            // Upcoming PUBLISHED assessments ONLY (never expose drafts!)
            db('assessments as a')
              .join('class_sections as cs', 'a.section_id', 'cs.id')
              .join('subjects as subj', 'cs.subject_id', 'subj.id')
              .whereIn('a.section_id', sectionIds)
              .whereNotNull('a.published_at')
              .andWhere('a.assessment_date', '>=', todayISO)
              .select(
                'a.id as assessmentId',
                'a.section_id as sectionId',
                'cs.label as sectionLabel',
                'subj.name as subjectName',
                'a.title',
                'a.assessment_date as assessmentDate',
                'a.max_score as maxScore',
              )
              .orderBy('a.assessment_date', 'asc')
              .limit(10),
          ])
        : [[], [], []];

    let totalPresent = 0;
    let totalAbsent = 0;
    let totalLate = 0;
    let totalExcused = 0;
    let newAttendanceUpdatesCount = 0;
    let newPublishedResultsCount = 0;
    const allScorePercents: number[] = [];

    for (const ar of attRows) {
      if (lastSeenTime === null || new Date(ar.updatedAt).getTime() > lastSeenTime) {
        newAttendanceUpdatesCount += 1;
      }
    }
    for (const sr of scoreRows) {
      if (lastSeenTime === null || new Date(sr.publishedAt).getTime() > lastSeenTime) {
        newPublishedResultsCount += 1;
      }
    }

    const sections: SectionProgressSummary[] = enrolledSections.map((sec) => {
      const sid = Number(sec.sectionId);
      let present = 0;
      let absent = 0;
      let late = 0;
      let excused = 0;

      for (const ar of attRows) {
        if (Number(ar.sectionId) !== sid) continue;
        if (ar.status === 'Present') present += 1;
        else if (ar.status === 'Absent') absent += 1;
        else if (ar.status === 'Late') late += 1;
        else if (ar.status === 'Excused') excused += 1;
      }

      totalPresent += present;
      totalAbsent += absent;
      totalLate += late;
      totalExcused += excused;

      const totalSessions = present + absent + late + excused;
      const attendanceRate =
        totalSessions > 0 ? Number((((totalSessions - absent) / totalSessions) * 100).toFixed(1)) : 100;

      const secPercents = scoreRows
        .filter((r) => Number(r.sectionId) === sid)
        .map((r) => (Number(r.value) / Number(r.maxScore)) * 100);

      for (const p of secPercents) allScorePercents.push(p);

      const averageScorePercent =
        secPercents.length > 0
          ? Number((secPercents.reduce((a, b) => a + b, 0) / secPercents.length).toFixed(1))
          : null;

      return {
        sectionId: sid,
        sectionLabel: String(sec.sectionLabel),
        subjectName: String(sec.subjectName),
        departmentName: String(sec.departmentName),
        attendanceRate,
        totalSessions,
        presentCount: present,
        absentCount: absent,
        lateCount: late,
        excusedCount: excused,
        punctualityAdvisory: late >= 3,
        averageScorePercent,
        publishedAssessmentCount: secPercents.length,
        trendDirection: computeTrendDirection(secPercents, attendanceRate, averageScorePercent),
      };
    });

    const grandTotalSessions = totalPresent + totalAbsent + totalLate + totalExcused;
    const overallAttendanceRate =
      grandTotalSessions > 0
        ? Number((((grandTotalSessions - totalAbsent) / grandTotalSessions) * 100).toFixed(1))
        : 100;

    const overallAverageScore =
      allScorePercents.length > 0
        ? Number((allScorePercents.reduce((a, b) => a + b, 0) / allScorePercents.length).toFixed(1))
        : null;

    const attendanceDeltaPct = Number((overallAttendanceRate - targetAttendancePct).toFixed(1));
    const sessionsAway = computeSessionsAway(grandTotalSessions, totalAbsent, targetAttendancePct);
    const attendanceStatusLabel =
      attendanceDeltaPct >= 0
        ? `+${attendanceDeltaPct.toFixed(1)}% above target`
        : `${sessionsAway} session${sessionsAway === 1 ? '' : 's'} away from goal`;

    const gradeDeltaPct =
      overallAverageScore !== null ? Number((overallAverageScore - targetGradePct).toFixed(1)) : null;
    const gradeStatusLabel =
      gradeDeltaPct === null
        ? 'No published scores yet'
        : gradeDeltaPct >= 0
        ? `+${gradeDeltaPct.toFixed(1)}% above target`
        : `${Math.abs(gradeDeltaPct).toFixed(1)}% below target`;

    return {
      studentId: Number(student.id),
      studentCode: String(student.studentCode),
      displayName: String(student.displayName),
      attendanceRate: overallAttendanceRate,
      totalSessions: grandTotalSessions,
      presentCount: totalPresent,
      absentCount: totalAbsent,
      lateCount: totalLate,
      excusedCount: totalExcused,
      punctualityAdvisory: totalLate >= 3,
      averageScorePercent: overallAverageScore,
      publishedAssessmentCount: allScorePercents.length,
      trendDirection: computeTrendDirection(allScorePercents, overallAttendanceRate, overallAverageScore),
      goals: {
        targetAttendancePct,
        targetGradePct,
        attendanceDeltaPct,
        gradeDeltaPct,
        sessionsAwayFromAttendanceGoal: sessionsAway,
        attendanceStatusLabel,
        gradeStatusLabel,
      },
      upcomingPublishedAssessments: upcomingRows.map((u) => ({
        assessmentId: Number(u.assessmentId),
        sectionId: Number(u.sectionId),
        sectionLabel: String(u.sectionLabel),
        subjectName: String(u.subjectName),
        title: String(u.title),
        assessmentDate: String(u.assessmentDate),
        maxScore: Number(u.maxScore),
        daysRemaining: Math.max(0, calendarDaysBetween(todayISO, String(u.assessmentDate))),
      })),
      newUpdates: {
        hasNewUpdates: newPublishedResultsCount > 0 || newAttendanceUpdatesCount > 0,
        newPublishedResultsCount,
        newAttendanceUpdatesCount,
        lastSeenAt,
      },
      sections,
    };
  }

  async getScopedStudentProgress(actor: AuthActor, studentId: number): Promise<StudentProgressSummary> {
    const scope = AccessPolicy.scopeFor(actor);
    if (scope.kind === 'admin') {
      return this.getStudentProgress(studentId);
    }

    const db = getDb();
    const qb = db('class_sections as cs')
      .join('subjects as subj', 'cs.subject_id', 'subj.id')
      .join('enrollments as e', 'cs.id', 'e.section_id')
      .where('e.student_id', studentId)
      .select('cs.id');
    AccessPolicy.applySectionScope(qb, scope);

    const rows = await qb;
    const allowedIds = rows.map((r) => Number(r.id));
    if (allowedIds.length === 0) {
      throw Errors.notFound('Student not found');
    }
    return this.getStudentProgress(studentId, allowedIds);
  }
}
