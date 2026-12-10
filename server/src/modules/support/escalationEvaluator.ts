/**
 * Pure-function Student Flag Escalation Evaluator (zero SQL/HTTP imports).
 * Tier 1 (CLASS_DISMISSAL_REVIEW): >= 3 active flags in a single section, OR >= 6 unexcused absences, OR < 45% avg.
 * Tier 2 (SCHOOL_EXPULSION_REVIEW): >= 5 active flags across sections, OR >= 2 Tier-1 Class Dismissal Reviews.
 */
import type { ActiveFlagView } from './supportService.js';

export type EscalationTier = 'CLASS_DISMISSAL_REVIEW' | 'SCHOOL_EXPULSION_REVIEW';

export interface EscalationAlert {
  tier: EscalationTier;
  studentId: number;
  studentCode: string;
  studentName: string;
  sectionId: number | null;
  sectionLabel: string | null;
  subjectName: string | null;
  departmentName: string;
  totalActiveFlags: number;
  triggerReason: string;
  flags: ActiveFlagView[];
}

export interface EscalationThresholds {
  tier1MinFlagsInSection: number;
  tier1MinAbsences: number;
  tier1MaxLowScorePct: number;
  tier2MinTotalFlags: number;
  tier2MinTier1Count: number;
}

export const DEFAULT_ESCALATION_THRESHOLDS: EscalationThresholds = {
  tier1MinFlagsInSection: 3,
  tier1MinAbsences: 6,
  tier1MaxLowScorePct: 45,
  tier2MinTotalFlags: 5,
  tier2MinTier1Count: 2,
};

export const EscalationEvaluator = {
  evaluate(
    activeFlags: ActiveFlagView[],
    thresholds: Partial<EscalationThresholds> = {},
  ): EscalationAlert[] {
    const cfg: EscalationThresholds = { ...DEFAULT_ESCALATION_THRESHOLDS, ...thresholds };
    const alerts: EscalationAlert[] = [];

    // Group active flags by studentId and by (studentId, sectionId)
    const byStudent = new Map<number, ActiveFlagView[]>();
    const byStudentSection = new Map<string, ActiveFlagView[]>();

    for (const f of activeFlags) {
      if (f.suppressed) continue;
      const stuList = byStudent.get(f.studentId) ?? [];
      stuList.push(f);
      byStudent.set(f.studentId, stuList);

      const pairKey = `${f.studentId}:${f.sectionId}`;
      const secList = byStudentSection.get(pairKey) ?? [];
      secList.push(f);
      byStudentSection.set(pairKey, secList);
    }

    const tier1CountByStudent = new Map<number, number>();

    // Tier 1: Class Dismissal Review (per student + section)
    for (const [, secFlags] of byStudentSection.entries()) {
      const first = secFlags[0];
      const hasSevereAbsence = secFlags.some(
        (f) => f.ruleKey === 'absence_threshold' && f.observed >= cfg.tier1MinAbsences,
      );
      const hasSevereLowScore = secFlags.some(
        (f) => f.ruleKey === 'low_score' && f.observed < cfg.tier1MaxLowScorePct,
      );

      if (
        secFlags.length >= cfg.tier1MinFlagsInSection ||
        hasSevereAbsence ||
        hasSevereLowScore
      ) {
        const reasons: string[] = [];
        if (secFlags.length >= cfg.tier1MinFlagsInSection) {
          reasons.push(`${secFlags.length} active flags in section`);
        }
        if (hasSevereAbsence) reasons.push(`>= ${cfg.tier1MinAbsences} unexcused absences`);
        if (hasSevereLowScore) reasons.push(`score average < ${cfg.tier1MaxLowScorePct}%`);

        tier1CountByStudent.set(first.studentId, (tier1CountByStudent.get(first.studentId) ?? 0) + 1);
        alerts.push({
          tier: 'CLASS_DISMISSAL_REVIEW',
          studentId: first.studentId,
          studentCode: first.studentCode,
          studentName: first.studentName,
          sectionId: first.sectionId,
          sectionLabel: first.sectionLabel,
          subjectName: first.subjectName,
          departmentName: first.departmentName,
          totalActiveFlags: secFlags.length,
          triggerReason: reasons.join(' · '),
          flags: secFlags,
        });
      }
    }

    // Tier 2: School Expulsion / Suspension Review (cross-section)
    for (const [studentId, stuFlags] of byStudent.entries()) {
      const tier1Count = tier1CountByStudent.get(studentId) ?? 0;
      if (stuFlags.length >= cfg.tier2MinTotalFlags || tier1Count >= cfg.tier2MinTier1Count) {
        const first = stuFlags[0];
        const reasons: string[] = [];
        if (stuFlags.length >= cfg.tier2MinTotalFlags) {
          reasons.push(`${stuFlags.length} active flags across sections`);
        }
        if (tier1Count >= cfg.tier2MinTier1Count) {
          reasons.push(`${tier1Count} Class Dismissal Reviews`);
        }

        alerts.push({
          tier: 'SCHOOL_EXPULSION_REVIEW',
          studentId: first.studentId,
          studentCode: first.studentCode,
          studentName: first.studentName,
          sectionId: null,
          sectionLabel: null,
          subjectName: null,
          departmentName: first.departmentName,
          totalActiveFlags: stuFlags.length,
          triggerReason: reasons.join(' · '),
          flags: stuFlags,
        });
      }
    }

    // Sort Tier 2 first, then highest flag count
    alerts.sort((a, b) => {
      if (a.tier !== b.tier) {
        return a.tier === 'SCHOOL_EXPULSION_REVIEW' ? -1 : 1;
      }
      return b.totalActiveFlags - a.totalActiveFlags;
    });

    return alerts;
  },
};
