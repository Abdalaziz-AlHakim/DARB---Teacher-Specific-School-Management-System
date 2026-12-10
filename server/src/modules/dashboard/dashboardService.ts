import { getDb } from '../../kernel/db.js';
import { defaultClock, type Clock } from '../../kernel/clock.js';
import type { RuleKey } from '../../kernel/schemas/common.js';
import { AccessPolicy, type AuthActor } from '../access/index.js';
import {
  ALL_SUPPORT_RULES,
  SUPPORT_RULE_MAP,
  isFlagSuppressed,
  EscalationEvaluator,
  type AttendanceEvidenceItem,
  type ScoreEvidenceItem,
  type ActiveFlagView,
} from '../support/index.js';

function weekdayOfISO(isoDate: string): number {
  return new Date(`${isoDate}T00:00:00Z`).getUTCDay();
}

export class DashboardService {
  constructor(private readonly clock: Clock = defaultClock) {}

  /**
   * DD-12 / PERF-03: Bounded aggregate dashboard executing 6-7 SQL queries total (strictly <= 10).
   */
  async getDashboard(actor: AuthActor, level: 'teacher' | 'department' | 'school') {
    const db = getDb();
    const scope = AccessPolicy.scopeFor(actor);
    const todayISO = this.clock.todayISO();
    const todayWeekday = weekdayOfISO(todayISO);

    // Query 1: Scoped enrollments + sections + departments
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
    const enrollments = await enrollQb;

    const sectionIdSet = new Set(enrollments.map((e) => Number(e.sectionId)));
    const studentIdSet = new Set(enrollments.map((e) => Number(e.studentId)));
    const sectionIds = Array.from(sectionIdSet);

    // Query 2-8 in parallel when sections exist (strictly <= 10 SQL queries total including auth)
    const [settingsRaw, attRows, scoreRows, dismissals, openCases, todaySchedule, schoolSectionHealth, schoolUnassignedTeachers] =
      sectionIds.length > 0
        ? await Promise.all([
            // Query 2: Rule settings
            db('support_rule_settings').select(
              'rule_key as ruleKey',
              'department_id as departmentId',
              'enabled',
              'params',
            ),
            // Query 3: Attendance records
            db('attendance_records as ar')
              .join('attendance_sessions as s', 'ar.session_id', 's.id')
              .whereIn('ar.section_id', sectionIds)
              .select(
                'ar.student_id as studentId',
                'ar.section_id as sectionId',
                's.session_date as date',
                's.period_no as periodNo',
                'ar.status',
              ),
            // Query 4: Published scores
            db('scores as sc')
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
              ),
            // Query 5: Active dismissals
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
            // Query 6: Open & InProgress follow-up cases
            db('follow_up_cases as fc')
              .join('users as stu', 'fc.student_id', 'stu.id')
              .join('student_profiles as stp', 'fc.student_id', 'stp.user_id')
              .join('class_sections as cs', 'fc.section_id', 'cs.id')
              .join('subjects as subj', 'cs.subject_id', 'subj.id')
              .join('users as owner', 'fc.owner_id', 'owner.id')
              .whereIn('fc.section_id', sectionIds)
              .whereIn('fc.status', ['Open', 'InProgress'])
              .select(
                'fc.id',
                'fc.student_id as studentId',
                'stp.student_code as studentCode',
                'stu.display_name as studentName',
                'fc.section_id as sectionId',
                'cs.label as sectionLabel',
                'subj.name as subjectName',
                'fc.rule_key as ruleKey',
                'fc.status',
                'fc.reason',
                'fc.owner_id as ownerId',
                'owner.display_name as ownerName',
                'fc.next_action as nextAction',
                'fc.next_action_due as nextActionDue',
              )
              .orderBy('fc.next_action_due', 'asc')
              .orderBy('fc.id', 'desc'),
            // Query 7 (teacher only): today's scheduled timetable slots
            level === 'teacher'
              ? db('timetable_slots as ts')
                  .join('class_sections as cs', 'ts.section_id', 'cs.id')
                  .join('subjects as subj', 'cs.subject_id', 'subj.id')
                  .where('ts.teacher_id', actor.userId)
                  .andWhere('ts.weekday', todayWeekday)
                  .select(
                    'ts.id as slotId',
                    'ts.section_id as sectionId',
                    'cs.label as sectionLabel',
                    'subj.name as subjectName',
                    'ts.weekday',
                    'ts.period_no as periodNo',
                  )
                  .orderBy('ts.period_no', 'asc')
              : Promise.resolve([]),
            // Query 7 (school admin only): capacity & timetable slot counts per section
            level === 'school'
              ? db('class_sections as cs')
                  .join('subjects as subj', 'cs.subject_id', 'subj.id')
                  .join('departments as d', 'subj.department_id', 'd.id')
                  .leftJoin('enrollments as e', 'cs.id', 'e.section_id')
                  .leftJoin('timetable_slots as ts', 'cs.id', 'ts.section_id')
                  .select(
                    'cs.id as sectionId',
                    'cs.label as sectionLabel',
                    'cs.capacity',
                    'subj.name as subjectName',
                    'd.name as departmentName',
                  )
                  .countDistinct('e.student_id as enrolledCount')
                  .countDistinct('ts.id as slotCount')
                  .groupBy('cs.id', 'cs.label', 'cs.capacity', 'subj.name', 'd.name')
              : Promise.resolve([]),
            // Query 8 (school admin only): active teachers with 0 assigned sections
            level === 'school'
              ? db('users as u')
                  .join('staff_profiles as sp', 'u.id', 'sp.user_id')
                  .join('departments as d', 'sp.department_id', 'd.id')
                  .leftJoin('class_sections as cs', 'u.id', 'cs.teacher_id')
                  .where({ 'u.role': 'teacher', 'u.status': 'active' })
                  .whereNull('cs.id')
                  .select('u.id as teacherId', 'u.display_name as teacherName', 'd.name as departmentName')
              : Promise.resolve([]),
          ])
        : [[], [], [], [], [], [], [], []];

    // Aggregate attendance & score KPIs
    let totalAtt = 0;
    let absentAtt = 0;
    let lateAtt = 0;
    const attByKey = new Map<string, AttendanceEvidenceItem[]>();

    for (const r of attRows) {
      totalAtt += 1;
      if (r.status === 'Absent') absentAtt += 1;
      if (r.status === 'Late') lateAtt += 1;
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
    let scorePctSum = 0;
    let scoreCount = 0;
    for (const r of scoreRows) {
      const value = Number(r.value);
      const maxScore = Number(r.maxScore);
      if (maxScore > 0) {
        scorePctSum += (value / maxScore) * 100;
        scoreCount += 1;
      }
      const k = `${r.studentId}:${r.sectionId}`;
      const list = scoreByKey.get(k) ?? [];
      list.push({
        assessmentId: Number(r.assessmentId),
        title: String(r.title),
        assessmentDate: String(r.assessmentDate),
        value,
        maxScore,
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

    const activeCaseByKey = new Map<string, { id: number; status: string }>();
    let overdueCasesCount = 0;
    for (const c of openCases) {
      if (c.ruleKey) {
        activeCaseByKey.set(`${c.studentId}:${c.sectionId}:${c.ruleKey}`, {
          id: Number(c.id),
          status: String(c.status),
        });
      }
      if (c.nextActionDue && String(c.nextActionDue) < todayISO) {
        overdueCasesCount += 1;
      }
    }

    const settingsNorm = settingsRaw.map((r) => ({
      ruleKey: String(r.ruleKey),
      departmentId: r.departmentId !== null && r.departmentId !== undefined ? Number(r.departmentId) : null,
      enabled: Boolean(r.enabled),
      params: typeof r.params === 'string' ? JSON.parse(r.params) : r.params ?? {},
    }));

    const activeFlags: ActiveFlagView[] = [];
    const flagCountByRule: Record<RuleKey, number> = {
      absence_threshold: 0,
      low_score: 0,
      progress_decline: 0,
    };

    for (const enr of enrollments) {
      const studentId = Number(enr.studentId);
      const sectionId = Number(enr.sectionId);
      const departmentId = Number(enr.departmentId);
      const pairKey = `${studentId}:${sectionId}`;
      const ev = {
        todayISO,
        attendance: attByKey.get(pairKey) ?? [],
        publishedScores: scoreByKey.get(pairKey) ?? [],
      };

      for (const rule of ALL_SUPPORT_RULES) {
        const deptSet = settingsNorm.find((s) => s.ruleKey === rule.ruleKey && s.departmentId === departmentId);
        const globSet = settingsNorm.find((s) => s.ruleKey === rule.ruleKey && s.departmentId === null);
        const chosen = deptSet ?? globSet;
        if (chosen && !chosen.enabled) continue;

        const params = { ...SUPPORT_RULE_MAP[rule.ruleKey].defaultParams, ...(chosen?.params ?? {}) };
        const res = rule.evaluate(ev, params);
        if (!res.triggered) continue;

        const flagKey = `${studentId}:${sectionId}:${rule.ruleKey}`;
        const dismissal = dismissalByKey.get(flagKey) ?? null;
        if (isFlagSuppressed(rule.ruleKey, res.observed, todayISO, dismissal)) continue;

        flagCountByRule[rule.ruleKey] += 1;
        const activeCase = activeCaseByKey.get(flagKey) ?? null;
        activeFlags.push({
          studentId,
          studentCode: String(enr.studentCode),
          studentName: String(enr.studentName),
          sectionId,
          sectionLabel: String(enr.sectionLabel),
          subjectName: String(enr.subjectName),
          departmentId,
          departmentName: String(enr.departmentName),
          ruleKey: rule.ruleKey,
          windowStart: res.windowStart,
          windowEnd: res.windowEnd,
          threshold: res.threshold,
          observed: res.observed,
          summary: res.summary,
          evidence: res.evidence,
          disclaimer: res.disclaimer,
          suppressed: false,
          dismissalId: null,
          activeCaseId: activeCase?.id ?? null,
          activeCaseStatus: activeCase?.status ?? null,
        });
      }
    }

    const attendanceRate =
      totalAtt > 0 ? Number((((totalAtt - absentAtt) / totalAtt) * 100).toFixed(1)) : 100;
    const averageScorePercent =
      scoreCount > 0 ? Number((scorePctSum / scoreCount).toFixed(1)) : null;

    // Track recorded sessions today for Teacher Morning Action Queue
    const recordedTodaySet = new Set<string>();
    for (const r of attRows) {
      if (String(r.date) === todayISO) {
        recordedTodaySet.add(`${r.sectionId}:${r.periodNo}`);
      }
    }

    const enrichedSchedule =
      level === 'teacher'
        ? todaySchedule.map((s) => {
            const secId = Number(s.sectionId);
            const periodNo = Number(s.periodNo);
            const isRecorded = recordedTodaySet.has(`${secId}:${periodNo}`);
            return {
              slotId: Number(s.slotId),
              sectionId: secId,
              sectionLabel: String(s.sectionLabel),
              subjectName: String(s.subjectName),
              weekday: Number(s.weekday),
              periodNo,
              date: todayISO,
              status: isRecorded ? ('Recorded' as const) : ('Pending' as const),
            };
          })
        : [];

    const nextUnrecordedSlot =
      level === 'teacher' ? enrichedSchedule.find((s) => s.status === 'Pending') ?? null : null;

    const rosterHealth =
      level === 'school'
        ? {
            fullCapacitySections: schoolSectionHealth
              .filter((s) => Number(s.enrolledCount) >= Number(s.capacity))
              .map((s) => ({
                sectionId: Number(s.sectionId),
                sectionLabel: String(s.sectionLabel),
                subjectName: String(s.subjectName),
                departmentName: String(s.departmentName),
                enrolledCount: Number(s.enrolledCount),
                capacity: Number(s.capacity),
              })),
            unscheduledSections: schoolSectionHealth
              .filter((s) => Number(s.slotCount) === 0)
              .map((s) => ({
                sectionId: Number(s.sectionId),
                sectionLabel: String(s.sectionLabel),
                subjectName: String(s.subjectName),
                departmentName: String(s.departmentName),
              })),
            unassignedTeachers: schoolUnassignedTeachers.map((t) => ({
              teacherId: Number(t.teacherId),
              teacherName: String(t.teacherName),
              departmentName: String(t.departmentName),
            })),
          }
        : undefined;

    const escalations =
      level === 'department' || level === 'school'
        ? EscalationEvaluator.evaluate(activeFlags).slice(0, 10)
        : [];

    return {
      level,
      asOfDate: todayISO,
      kpis: {
        sectionsCount: sectionIdSet.size,
        studentsCount: studentIdSet.size,
        attendanceRate,
        absentRecordsCount: absentAtt,
        lateRecordsCount: lateAtt,
        averageScorePercent,
        activeFlagsCount: activeFlags.length,
        flagsByRule: flagCountByRule,
        openCasesCount: openCases.length,
        overdueCasesCount,
        urgentEscalationsCount: escalations.length,
      },
      ...(level === 'department' || level === 'school' ? { escalations } : {}),
      topFlags: activeFlags.slice(0, 10),
      topCases: openCases.slice(0, 10).map((c) => ({
        id: Number(c.id),
        studentId: Number(c.studentId),
        studentCode: String(c.studentCode),
        studentName: String(c.studentName),
        sectionId: Number(c.sectionId),
        sectionLabel: String(c.sectionLabel),
        subjectName: String(c.subjectName),
        ruleKey: c.ruleKey ? String(c.ruleKey) : null,
        status: String(c.status),
        reason: String(c.reason),
        ownerId: Number(c.ownerId),
        ownerName: String(c.ownerName),
        nextAction: c.nextAction ? String(c.nextAction) : null,
        nextActionDue: c.nextActionDue ? String(c.nextActionDue) : null,
        overdue: Boolean(c.nextActionDue) && String(c.nextActionDue) < todayISO,
      })),
      ...(level === 'teacher'
        ? {
            todaySchedule: enrichedSchedule,
            nextUnrecordedSlot,
          }
        : {}),
      ...(level === 'school' ? { rosterHealth } : {}),
    };
  }
}
