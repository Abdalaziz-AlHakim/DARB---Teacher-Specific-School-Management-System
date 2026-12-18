import { getDb } from '../../kernel/db.js';
import { Errors } from '../../kernel/errors.js';
import { AccessPolicy, type AuthActor } from '../access/index.js';
import {
  LeaderboardCalculator,
  type LeaderboardCandidateInput,
  type RankedStudentEntry,
  type MyStanding,
} from './leaderboardCalculator.js';

export interface PublicLeaderboardRow {
  rank: number;
  studentId: number | null;
  displayName: string;
  studentCode: string | null;
  isCurrentUser: boolean;
  compositeScore: number;
  academicAvg: number;
  attendancePct: number;
  publishedAssessmentCount: number;
  badgeTier: 'Gold' | 'Silver' | 'Bronze' | null;
  trendDelta: number | null;
}

function toPublicRow(r: RankedStudentEntry, actor: AuthActor): PublicLeaderboardRow {
  const isSelf = actor.role === 'student' && r.studentId === actor.userId;
  if (actor.role === 'student' && !isSelf) {
    // Server-side peer anonymization: strip peer displayName, studentCode, and studentId
    return {
      rank: r.rank,
      studentId: null,
      displayName: `Student #${r.rank}`,
      studentCode: null,
      isCurrentUser: false,
      compositeScore: r.compositeScore,
      academicAvg: r.academicAvg,
      attendancePct: r.attendancePct,
      publishedAssessmentCount: r.publishedAssessmentCount,
      badgeTier: r.badgeTier,
      trendDelta: r.trendDelta,
    };
  }
  return {
    rank: r.rank,
    studentId: r.studentId,
    displayName: r.displayName,
    studentCode: r.studentCode,
    isCurrentUser: isSelf,
    compositeScore: r.compositeScore,
    academicAvg: r.academicAvg,
    attendancePct: r.attendancePct,
    publishedAssessmentCount: r.publishedAssessmentCount,
    badgeTier: r.badgeTier,
    trendDelta: r.trendDelta,
  };
}

export class LeaderboardService {
  /**
   * SQL-aggregated candidate loader (zero N+1, bounded GROUP BY queries).
   */
  private async loadAggregatedCandidates(sectionId?: number): Promise<LeaderboardCandidateInput[]> {
    const db = getDb();

    // Query 1: Aggregated published scores per student
    const scoreQb = db('scores as sc')
      .join('assessments as a', 'sc.assessment_id', 'a.id')
      .join('users as u', 'sc.student_id', 'u.id')
      .join('student_profiles as sp', 'sc.student_id', 'sp.user_id')
      .whereNotNull('a.published_at')
      .andWhere('u.status', 'active')
      .groupBy('sc.student_id', 'u.display_name', 'sp.student_code')
      .select(
        'sc.student_id as studentId',
        'u.display_name as displayName',
        'sp.student_code as studentCode',
      )
      .countDistinct('a.id as publishedAssessmentCount')
      .sum('sc.value as scoreValueSum')
      .sum('a.max_score as maxScoreSum');

    if (sectionId !== undefined) {
      scoreQb.andWhere('a.section_id', sectionId);
    }

    // Query 2: Aggregated attendance consistency weights per student
    const attQb = db('attendance_records as ar')
      .groupBy('ar.student_id')
      .select('ar.student_id as studentId')
      .count('* as totalSessions')
      .select(
        db.raw(
          "SUM(CASE ar.status WHEN 'Present' THEN 1.0 WHEN 'Excused' THEN 1.0 WHEN 'Late' THEN 0.75 ELSE 0.0 END) as weightedAttendanceSum",
        ),
      );

    if (sectionId !== undefined) {
      attQb.andWhere('ar.section_id', sectionId);
    }

    const [scoreRows, attRows] = await Promise.all([scoreQb, attQb]);

    const attMap = new Map<number, { totalSessions: number; weightedAttendanceSum: number }>();
    for (const r of attRows) {
      attMap.set(Number(r.studentId), {
        totalSessions: Number(r.totalSessions),
        weightedAttendanceSum: Number(r.weightedAttendanceSum),
      });
    }

    return scoreRows.map((r) => {
      const sid = Number(r.studentId);
      const att = attMap.get(sid);
      return {
        studentId: sid,
        displayName: String(r.displayName),
        studentCode: String(r.studentCode),
        publishedAssessmentCount: Number(r.publishedAssessmentCount),
        scoreValueSum: Number(r.scoreValueSum),
        maxScoreSum: Number(r.maxScoreSum),
        totalSessions: att?.totalSessions ?? 0,
        weightedAttendanceSum: att?.weightedAttendanceSum ?? 0,
      };
    });
  }

  /**
   * GET /api/leaderboards/global: Top 15 school-wide + myStanding for Students (no rank #16+ peer leakage).
   */
  async getGlobalLeaderboard(actor: AuthActor): Promise<{
    scope: 'global';
    totalEligibleStudents: number;
    formula: string;
    entries: PublicLeaderboardRow[];
    myStanding?: MyStanding;
  }> {
    const candidates = await this.loadAggregatedCandidates();
    const ranked = LeaderboardCalculator.computeRankings(candidates);
    const top15 = ranked.slice(0, 15).map((r) => toPublicRow(r, actor));

    return {
      scope: 'global',
      totalEligibleStudents: ranked.length,
      formula: '85% Weighted Published Assessment Average + 15% Attendance Consistency (min 2 published assessments)',
      entries: top15,
      ...(actor.role === 'student'
        ? { myStanding: LeaderboardCalculator.computeMyStanding(ranked, actor.userId) }
        : {}),
    };
  }

  /**
   * GET /api/leaderboards/sections/:sectionId: Strict enrollment/scope privacy guard (404 if out of scope).
   */
  async getSectionLeaderboard(actor: AuthActor, sectionId: number) {
    const db = getDb();
    const scope = AccessPolicy.scopeFor(actor);

    const secQb = db('class_sections as cs')
      .join('subjects as subj', 'cs.subject_id', 'subj.id')
      .join('departments as d', 'subj.department_id', 'd.id')
      .where('cs.id', sectionId)
      .select(
        'cs.id as sectionId',
        'cs.label as sectionLabel',
        'subj.name as subjectName',
        'd.name as departmentName',
      );
    AccessPolicy.applySectionScope(secQb, scope);

    const section = await secQb.first();
    if (!section) {
      // Unenrolled student, non-owner teacher, or out-of-department head teacher -> 404
      throw Errors.notFound('Class section not found');
    }

    const candidates = await this.loadAggregatedCandidates(sectionId);
    const ranked = LeaderboardCalculator.computeRankings(candidates);

    return {
      scope: 'section' as const,
      section: {
        sectionId: Number(section.sectionId),
        sectionLabel: String(section.sectionLabel),
        subjectName: String(section.subjectName),
        departmentName: String(section.departmentName),
      },
      totalEligibleStudents: ranked.length,
      formula: '85% Weighted Published Assessment Average + 15% Attendance Consistency (min 2 published assessments)',
      entries: ranked.slice(0, 15).map((r) => toPublicRow(r, actor)),
      ...(actor.role === 'student'
        ? { myStanding: LeaderboardCalculator.computeMyStanding(ranked, actor.userId) }
        : {}),
    };
  }

  /**
   * GET /api/me/enrolled-sections: strictly derived from JWT sub for Student section picker.
   */
  async getStudentEnrolledSections(studentId: number) {
    const db = getDb();
    const rows = await db('enrollments as e')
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

    return rows.map((r) => ({
      sectionId: Number(r.sectionId),
      sectionLabel: String(r.sectionLabel),
      subjectName: String(r.subjectName),
      departmentName: String(r.departmentName),
    }));
  }
}
