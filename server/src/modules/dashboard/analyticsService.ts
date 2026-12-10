import { getDb } from '../../kernel/db.js';
import { defaultClock, type Clock } from '../../kernel/clock.js';
import { AccessPolicy, type AuthActor } from '../access/index.js';
import { SupportService } from '../support/index.js';

function addDaysISO(baseISO: string, delta: number): string {
  const d = new Date(`${baseISO}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function weekBucketOfISO(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  const sunday = new Date(d.getTime() - d.getUTCDay() * 24 * 60 * 60 * 1000);
  return sunday.toISOString().slice(0, 10);
}

export class AnalyticsService {
  private readonly supportService: SupportService;

  constructor(private readonly clock: Clock = defaultClock) {
    this.supportService = new SupportService(clock);
  }

  /**
   * GET /api/me/analytics (Student): Subject vs anonymous class avg, 6-week attendance trend, status breakdown.
   */
  async getStudentAnalytics(studentId: number) {
    const db = getDb();

    // Query 1: Student's enrolled sections
    const sections = await db('enrollments as e')
      .join('class_sections as cs', 'e.section_id', 'cs.id')
      .join('subjects as subj', 'cs.subject_id', 'subj.id')
      .where('e.student_id', studentId)
      .select('cs.id as sectionId', 'cs.label as sectionLabel', 'subj.name as subjectName')
      .orderBy('cs.id', 'asc');

    const sectionIds = sections.map((s) => Number(s.sectionId));
    if (sectionIds.length === 0) {
      return {
        subjectComparison: [],
        attendanceBreakdown: { Present: 0, Late: 0, Excused: 0, Absent: 0 },
        weeklyAttendanceTrend: [],
      };
    }

    const [studentScoreAgg, classScoreAgg, attRows] = await Promise.all([
      // Query 2: Student's own weighted published average per section
      db('scores as sc')
        .join('assessments as a', 'sc.assessment_id', 'a.id')
        .where('sc.student_id', studentId)
        .whereIn('a.section_id', sectionIds)
        .whereNotNull('a.published_at')
        .groupBy('a.section_id')
        .select('a.section_id as sectionId')
        .sum('sc.value as valSum')
        .sum('a.max_score as maxSum'),
      // Query 3: Anonymized class aggregate average per section (zero peer names)
      db('scores as sc')
        .join('assessments as a', 'sc.assessment_id', 'a.id')
        .whereIn('a.section_id', sectionIds)
        .whereNotNull('a.published_at')
        .groupBy('a.section_id')
        .select('a.section_id as sectionId')
        .sum('sc.value as valSum')
        .sum('a.max_score as maxSum'),
      // Query 4: Student's attendance records with session dates
      db('attendance_records as ar')
        .join('attendance_sessions as s', 'ar.session_id', 's.id')
        .where('ar.student_id', studentId)
        .whereIn('ar.section_id', sectionIds)
        .select('s.session_date as date', 'ar.status')
        .orderBy('s.session_date', 'asc'),
    ]);

    const stuMap = new Map<number, number>();
    for (const r of studentScoreAgg) {
      if (Number(r.maxSum) > 0) {
        stuMap.set(Number(r.sectionId), Number(((Number(r.valSum) / Number(r.maxSum)) * 100).toFixed(1)));
      }
    }

    const clsMap = new Map<number, number>();
    for (const r of classScoreAgg) {
      if (Number(r.maxSum) > 0) {
        clsMap.set(Number(r.sectionId), Number(((Number(r.valSum) / Number(r.maxSum)) * 100).toFixed(1)));
      }
    }

    const attendanceBreakdown = { Present: 0, Late: 0, Excused: 0, Absent: 0 };
    const weekMap = new Map<string, { total: number; attended: number }>();

    for (const r of attRows) {
      const st = r.status as keyof typeof attendanceBreakdown;
      if (st in attendanceBreakdown) attendanceBreakdown[st] += 1;

      const wk = weekBucketOfISO(String(r.date));
      const curr = weekMap.get(wk) ?? { total: 0, attended: 0 };
      curr.total += 1;
      if (r.status !== 'Absent') curr.attended += 1;
      weekMap.set(wk, curr);
    }

    const weeklyAttendanceTrend = Array.from(weekMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-6)
      .map(([weekStart, agg]) => ({
        weekStart,
        attendanceRate: agg.total > 0 ? Number(((agg.attended / agg.total) * 100).toFixed(1)) : 100,
        totalSessions: agg.total,
      }));

    return {
      subjectComparison: sections.map((s) => {
        const sid = Number(s.sectionId);
        return {
          sectionId: sid,
          sectionLabel: String(s.sectionLabel),
          subjectName: String(s.subjectName),
          studentAvg: stuMap.get(sid) ?? null,
          classAvg: clsMap.get(sid) ?? null,
        };
      }),
      attendanceBreakdown,
      weeklyAttendanceTrend,
    };
  }

  /**
   * GET /api/dashboard/teacher/analytics?sectionId=...:
   * Score distribution histogram buckets (count + % share), pass rate (>= 65%),
   * section selector metadata, and multi-week attendance trend with delta vs prior week.
   */
  async getTeacherAnalytics(actor: AuthActor, filterSectionId?: number) {
    const db = getDb();
    const scope = AccessPolicy.scopeFor(actor);

    const secQb = db('class_sections as cs')
      .join('subjects as subj', 'cs.subject_id', 'subj.id')
      .select('cs.id as sectionId', 'cs.label as sectionLabel', 'subj.name as subjectName')
      .orderBy('cs.id', 'asc');
    AccessPolicy.applySectionScope(secQb, scope);
    const assignedSections = await secQb;

    const assignedIds = assignedSections.map((r) => Number(r.sectionId));
    const targetIds =
      filterSectionId !== undefined && assignedIds.includes(filterSectionId)
        ? [filterSectionId]
        : assignedIds;

    const emptyBuckets = [
      { label: '<50%', count: 0, pctShare: 0 },
      { label: '50-64%', count: 0, pctShare: 0 },
      { label: '65-79%', count: 0, pctShare: 0 },
      { label: '80-89%', count: 0, pctShare: 0 },
      { label: '90-100%', count: 0, pctShare: 0 },
    ];

    const sectionList = assignedSections.map((s) => ({
      sectionId: Number(s.sectionId),
      sectionLabel: String(s.sectionLabel),
      subjectName: String(s.subjectName),
    }));

    if (targetIds.length === 0) {
      return {
        sections: sectionList,
        selectedSectionId: filterSectionId ?? null,
        totalGradedCount: 0,
        passRatePct: 0,
        targetAttendancePct: 90,
        attendanceDeltaVsPriorWeek: null,
        scoreDistribution: emptyBuckets,
        weeklyAttendanceTrend: [],
      };
    }

    const [scoreRows, attRows] = await Promise.all([
      db('scores as sc')
        .join('assessments as a', 'sc.assessment_id', 'a.id')
        .whereIn('a.section_id', targetIds)
        .whereNotNull('a.published_at')
        .select('sc.value', 'a.max_score as maxScore'),
      db('attendance_records as ar')
        .join('attendance_sessions as s', 'ar.session_id', 's.id')
        .whereIn('ar.section_id', targetIds)
        .select('s.id as sessionId', 's.session_date as date', 'ar.status'),
    ]);

    let totalGradedCount = 0;
    let passedCount = 0;
    for (const r of scoreRows) {
      const max = Number(r.maxScore);
      if (max <= 0) continue;
      totalGradedCount += 1;
      const pct = (Number(r.value) / max) * 100;
      if (pct >= 65) passedCount += 1;
      if (pct < 50) emptyBuckets[0].count += 1;
      else if (pct < 65) emptyBuckets[1].count += 1;
      else if (pct < 80) emptyBuckets[2].count += 1;
      else if (pct < 90) emptyBuckets[3].count += 1;
      else emptyBuckets[4].count += 1;
    }

    for (const b of emptyBuckets) {
      b.pctShare = totalGradedCount > 0 ? Number(((b.count / totalGradedCount) * 100).toFixed(1)) : 0;
    }
    const passRatePct =
      totalGradedCount > 0 ? Number(((passedCount / totalGradedCount) * 100).toFixed(1)) : 0;

    const weekMap = new Map<string, { total: number; attended: number; sessions: Set<number> }>();
    for (const r of attRows) {
      const wk = weekBucketOfISO(String(r.date));
      const curr = weekMap.get(wk) ?? { total: 0, attended: 0, sessions: new Set<number>() };
      curr.total += 1;
      if (r.status !== 'Absent') curr.attended += 1;
      curr.sessions.add(Number(r.sessionId));
      weekMap.set(wk, curr);
    }

    const sortedWeeks = Array.from(weekMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-8);

    const weeklyAttendanceTrend = sortedWeeks.map(([weekStart, agg], idx) => ({
      weekStart,
      weekLabel: `W${idx + 1}`,
      attendanceRate: agg.total > 0 ? Number(((agg.attended / agg.total) * 100).toFixed(1)) : 100,
      totalSessions: agg.sessions.size,
      totalRecords: agg.total,
    }));

    const attendanceDeltaVsPriorWeek =
      weeklyAttendanceTrend.length >= 2
        ? Number(
            (
              weeklyAttendanceTrend[weeklyAttendanceTrend.length - 1].attendanceRate -
              weeklyAttendanceTrend[weeklyAttendanceTrend.length - 2].attendanceRate
            ).toFixed(1),
          )
        : null;

    return {
      sections: sectionList,
      selectedSectionId: filterSectionId ?? null,
      totalGradedCount,
      passRatePct,
      targetAttendancePct: 90,
      attendanceDeltaVsPriorWeek,
      scoreDistribution: emptyBuckets,
      weeklyAttendanceTrend,
    };
  }

  /**
   * GET /api/dashboard/department/analytics: Subject-vs-Subject benchmarks, flag breakdown, case breakdown.
   */
  async getDepartmentAnalytics(actor: AuthActor) {
    const db = getDb();
    const scope = AccessPolicy.scopeFor(actor);

    const [scoreBySubj, attBySubj, casesByStatus, activeFlags] = await Promise.all([
      (() => {
        const qb = db('subjects as subj')
          .join('class_sections as cs', 'subj.id', 'cs.subject_id')
          .leftJoin('assessments as a', function () {
            this.on('a.section_id', '=', 'cs.id').andOnNotNull('a.published_at');
          })
          .leftJoin('scores as sc', 'sc.assessment_id', 'a.id')
          .groupBy('subj.id', 'subj.name')
          .select('subj.id as subjectId', 'subj.name as subjectName')
          .sum('sc.value as valSum')
          .sum('a.max_score as maxSum');
        AccessPolicy.applySectionScope(qb, scope);
        return qb;
      })(),
      (() => {
        const qb = db('subjects as subj')
          .join('class_sections as cs', 'subj.id', 'cs.subject_id')
          .leftJoin('attendance_records as ar', 'ar.section_id', 'cs.id')
          .groupBy('subj.id')
          .select('subj.id as subjectId')
          .count('ar.student_id as totalAtt')
          .select(db.raw("SUM(CASE WHEN ar.status = 'Absent' THEN 1 ELSE 0 END) as absentCount"));
        AccessPolicy.applySectionScope(qb, scope);
        return qb;
      })(),
      (() => {
        const qb = db('follow_up_cases as fc')
          .join('class_sections as cs', 'fc.section_id', 'cs.id')
          .join('subjects as subj', 'cs.subject_id', 'subj.id')
          .groupBy('fc.status')
          .select('fc.status')
          .count('* as cnt');
        AccessPolicy.applySectionScope(qb, scope);
        return qb;
      })(),
      this.supportService.listFlags(actor),
    ]);

    const attSubjMap = new Map<number, number>();
    for (const r of attBySubj) {
      const total = Number(r.totalAtt);
      const absent = Number(r.absentCount ?? 0);
      attSubjMap.set(
        Number(r.subjectId),
        total > 0 ? Number((((total - absent) / total) * 100).toFixed(1)) : 100,
      );
    }

    const flagBreakdown = { absence_threshold: 0, low_score: 0, progress_decline: 0 };
    for (const f of activeFlags) {
      flagBreakdown[f.ruleKey] += 1;
    }

    const caseBreakdown = { Open: 0, InProgress: 0, Closed: 0, Cancelled: 0 };
    for (const c of casesByStatus) {
      const st = c.status as keyof typeof caseBreakdown;
      if (st in caseBreakdown) caseBreakdown[st] = Number(c.cnt);
    }

    return {
      subjectBenchmarks: scoreBySubj.map((r) => {
        const sid = Number(r.subjectId);
        const maxSum = Number(r.maxSum ?? 0);
        return {
          subjectId: sid,
          subjectName: String(r.subjectName),
          averageScorePct: maxSum > 0 ? Number(((Number(r.valSum) / maxSum) * 100).toFixed(1)) : null,
          attendanceRate: attSubjMap.get(sid) ?? 100,
        };
      }),
      flagBreakdown,
      caseBreakdown,
    };
  }

  /**
   * GET /api/dashboard/school/analytics (Admin): Dept matrix, enrollment fill rate, 14-day audit sparkline.
   */
  async getSchoolAnalytics() {
    const db = getDb();
    const todayISO = this.clock.todayISO();
    const start14d = addDaysISO(todayISO, -13);

    const [deptCapacity, deptScores, deptAtt, auditDaily] = await Promise.all([
      db('departments as d')
        .leftJoin('subjects as subj', 'd.id', 'subj.department_id')
        .leftJoin('class_sections as cs', 'subj.id', 'cs.subject_id')
        .leftJoin('enrollments as e', 'cs.id', 'e.section_id')
        .groupBy('d.id', 'd.name')
        .select('d.id as departmentId', 'd.name as departmentName')
        .countDistinct('cs.id as sectionCount')
        .select(db.raw('COUNT(e.student_id) as enrolledSeats'))
        .orderBy('d.id', 'asc'),
      db('departments as d')
        .join('subjects as subj', 'd.id', 'subj.department_id')
        .join('class_sections as cs', 'subj.id', 'cs.subject_id')
        .join('assessments as a', 'cs.id', 'a.section_id')
        .join('scores as sc', 'a.id', 'sc.assessment_id')
        .whereNotNull('a.published_at')
        .groupBy('d.id')
        .select('d.id as departmentId')
        .sum('sc.value as valSum')
        .sum('a.max_score as maxSum'),
      db('departments as d')
        .join('subjects as subj', 'd.id', 'subj.department_id')
        .join('class_sections as cs', 'subj.id', 'cs.subject_id')
        .join('attendance_records as ar', 'cs.id', 'ar.section_id')
        .groupBy('d.id')
        .select('d.id as departmentId')
        .count('* as totalAtt')
        .select(db.raw("SUM(CASE WHEN ar.status = 'Absent' THEN 1 ELSE 0 END) as absentCount")),
      db('audit_logs')
        .where('occurred_at', '>=', `${start14d} 00:00:00`)
        .groupByRaw('DATE(occurred_at)')
        .select(db.raw('DATE(occurred_at) as day'))
        .count('* as cnt'),
    ]);

    const scoreMap = new Map<number, number>();
    for (const r of deptScores) {
      if (Number(r.maxSum) > 0) {
        scoreMap.set(Number(r.departmentId), Number(((Number(r.valSum) / Number(r.maxSum)) * 100).toFixed(1)));
      }
    }

    const attMap = new Map<number, number>();
    for (const r of deptAtt) {
      const total = Number(r.totalAtt);
      const absent = Number(r.absentCount ?? 0);
      attMap.set(
        Number(r.departmentId),
        total > 0 ? Number((((total - absent) / total) * 100).toFixed(1)) : 100,
      );
    }

    let totalEnrolled = 0;
    let totalSeats = 0;

    const departmentMatrix = deptCapacity.map((r) => {
      const did = Number(r.departmentId);
      const secCount = Number(r.sectionCount);
      const enrolled = Number(r.enrolledSeats ?? 0);
      const cap = secCount * 30;
      totalEnrolled += enrolled;
      totalSeats += cap;

      return {
        departmentId: did,
        departmentName: String(r.departmentName),
        sectionCount: secCount,
        enrolledSeats: enrolled,
        totalCapacity: cap,
        fillRatePct: cap > 0 ? Number(((enrolled / cap) * 100).toFixed(1)) : 0,
        attendanceRate: attMap.get(did) ?? 100,
        averageScorePct: scoreMap.get(did) ?? null,
      };
    });

    const auditCountByDay = new Map<string, number>();
    for (const r of auditDaily) {
      auditCountByDay.set(String(r.day).slice(0, 10), Number(r.cnt));
    }

    const auditActivity14d = Array.from({ length: 14 }, (_, i) => {
      const date = addDaysISO(start14d, i);
      return { date, count: auditCountByDay.get(date) ?? 0 };
    });

    return {
      departmentMatrix,
      schoolFillRatePct: totalSeats > 0 ? Number(((totalEnrolled / totalSeats) * 100).toFixed(1)) : 0,
      auditActivity14d,
    };
  }
}
