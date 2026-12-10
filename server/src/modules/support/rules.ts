/**
 * Pure-function SupportRule strategies (TST-01, DD-10).
 * ZERO SQL or HTTP imports; deterministic via injected Clock / todayISO.
 */
import type { RuleKey } from '../../kernel/schemas/common.js';

export const NON_DIAGNOSIS_DISCLAIMER =
  'Advisory indicator based on school rules—not an academic or clinical diagnosis.';

export interface AttendanceEvidenceItem {
  date: string; // YYYY-MM-DD
  periodNo: number;
  status: 'Present' | 'Absent' | 'Late' | 'Excused';
}

export interface ScoreEvidenceItem {
  assessmentId: number;
  title: string;
  assessmentDate: string; // YYYY-MM-DD
  value: number;
  maxScore: number;
}

export interface StudentRuleEvidence {
  todayISO: string;
  attendance: AttendanceEvidenceItem[];
  publishedScores: ScoreEvidenceItem[];
}

export interface RuleEvaluationResult {
  ruleKey: RuleKey;
  triggered: boolean;
  windowStart: string | null;
  windowEnd: string | null;
  threshold: number;
  observed: number;
  summary: string;
  evidence: Array<Record<string, unknown>>;
  disclaimer: string;
}

export interface SupportRule<P extends Record<string, number> = Record<string, number>> {
  readonly ruleKey: RuleKey;
  readonly defaultParams: P;
  evaluate(evidence: StudentRuleEvidence, params?: Partial<P>): RuleEvaluationResult;
}

function addDaysISO(isoDate: string, deltaDays: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

/**
 * AbsenceRule: triggers when unexcused Absent marks within the last `windowDays`
 * reach or exceed `minAbsences`. Excused and Late marks do not count as Absent.
 */
export const AbsenceRule: SupportRule<{ windowDays: number; minAbsences: number }> = {
  ruleKey: 'absence_threshold',
  defaultParams: { windowDays: 14, minAbsences: 3 },

  evaluate(evidence, params) {
    const windowDays = params?.windowDays ?? this.defaultParams.windowDays;
    const minAbsences = params?.minAbsences ?? this.defaultParams.minAbsences;
    const windowEnd = evidence.todayISO;
    const windowStart = addDaysISO(windowEnd, -(windowDays - 1));

    const matchingAbsences = evidence.attendance.filter(
      (a) => a.status === 'Absent' && a.date >= windowStart && a.date <= windowEnd,
    );

    const observed = matchingAbsences.length;
    const triggered = observed >= minAbsences;

    return {
      ruleKey: this.ruleKey,
      triggered,
      windowStart,
      windowEnd,
      threshold: minAbsences,
      observed,
      summary: `${observed} unexcused absences in the last ${windowDays} days (threshold: >= ${minAbsences})`,
      evidence: matchingAbsences.map((a) => ({
        date: a.date,
        periodNo: a.periodNo,
        status: a.status,
      })),
      disclaimer: NON_DIAGNOSIS_DISCLAIMER,
    };
  },
};

/**
 * LowScoreRule: triggers when a student has at least `minAssessments` published scores
 * and their average score percentage is strictly below `thresholdPercent`.
 */
export const LowScoreRule: SupportRule<{ thresholdPercent: number; minAssessments: number }> = {
  ruleKey: 'low_score',
  defaultParams: { thresholdPercent: 50, minAssessments: 2 },

  evaluate(evidence, params) {
    const thresholdPercent = params?.thresholdPercent ?? this.defaultParams.thresholdPercent;
    const minAssessments = params?.minAssessments ?? this.defaultParams.minAssessments;

    const validScores = evidence.publishedScores.filter((s) => s.maxScore > 0);
    if (validScores.length < minAssessments) {
      return {
        ruleKey: this.ruleKey,
        triggered: false,
        windowStart: null,
        windowEnd: null,
        threshold: thresholdPercent,
        observed: 100,
        summary: `Insufficient published assessments (${validScores.length}/${minAssessments})`,
        evidence: [],
        disclaimer: NON_DIAGNOSIS_DISCLAIMER,
      };
    }

    const sorted = [...validScores].sort((a, b) => a.assessmentDate.localeCompare(b.assessmentDate));
    const percents = sorted.map((s) => (s.value / s.maxScore) * 100);
    const avg = Number((percents.reduce((a, b) => a + b, 0) / percents.length).toFixed(1));
    const triggered = avg < thresholdPercent;

    return {
      ruleKey: this.ruleKey,
      triggered,
      windowStart: sorted[0].assessmentDate,
      windowEnd: sorted[sorted.length - 1].assessmentDate,
      threshold: thresholdPercent,
      observed: avg,
      summary: `Published score average ${avg}% across ${sorted.length} assessments (threshold: < ${thresholdPercent}%)`,
      evidence: sorted.map((s) => ({
        assessmentId: s.assessmentId,
        title: s.title,
        assessmentDate: s.assessmentDate,
        value: s.value,
        maxScore: s.maxScore,
        percentage: Number(((s.value / s.maxScore) * 100).toFixed(1)),
      })),
      disclaimer: NON_DIAGNOSIS_DISCLAIMER,
    };
  },
};

/**
 * ProgressDeclineRule: compares the earlier half vs recent half of chronological published scores.
 * Triggers when `(earlierAvg - recentAvg) >= minDropPercent`.
 */
export const ProgressDeclineRule: SupportRule<{ minDropPercent: number; minAssessments: number }> = {
  ruleKey: 'progress_decline',
  defaultParams: { minDropPercent: 15, minAssessments: 2 },

  evaluate(evidence, params) {
    const minDropPercent = params?.minDropPercent ?? this.defaultParams.minDropPercent;
    const minAssessments = params?.minAssessments ?? this.defaultParams.minAssessments;

    const validScores = evidence.publishedScores.filter((s) => s.maxScore > 0);
    if (validScores.length < minAssessments) {
      return {
        ruleKey: this.ruleKey,
        triggered: false,
        windowStart: null,
        windowEnd: null,
        threshold: minDropPercent,
        observed: 0,
        summary: `Insufficient published assessments (${validScores.length}/${minAssessments})`,
        evidence: [],
        disclaimer: NON_DIAGNOSIS_DISCLAIMER,
      };
    }

    const sorted = [...validScores].sort((a, b) => a.assessmentDate.localeCompare(b.assessmentDate));
    const mid = Math.floor(sorted.length / 2);
    const earlier = sorted.slice(0, mid);
    const recent = sorted.slice(mid);

    const earlierAvg =
      earlier.reduce((sum, s) => sum + (s.value / s.maxScore) * 100, 0) / earlier.length;
    const recentAvg =
      recent.reduce((sum, s) => sum + (s.value / s.maxScore) * 100, 0) / recent.length;

    const drop = Number((earlierAvg - recentAvg).toFixed(1));
    const triggered = drop >= minDropPercent;

    return {
      ruleKey: this.ruleKey,
      triggered,
      windowStart: sorted[0].assessmentDate,
      windowEnd: sorted[sorted.length - 1].assessmentDate,
      threshold: minDropPercent,
      observed: drop,
      summary: `Score trend dropped by ${drop} percentage points (${earlierAvg.toFixed(1)}% -> ${recentAvg.toFixed(1)}%, threshold: >= ${minDropPercent}%)`,
      evidence: sorted.map((s) => ({
        assessmentId: s.assessmentId,
        title: s.title,
        assessmentDate: s.assessmentDate,
        value: s.value,
        maxScore: s.maxScore,
        percentage: Number(((s.value / s.maxScore) * 100).toFixed(1)),
      })),
      disclaimer: NON_DIAGNOSIS_DISCLAIMER,
    };
  },
};

export const ALL_SUPPORT_RULES: readonly SupportRule[] = [
  AbsenceRule,
  LowScoreRule,
  ProgressDeclineRule,
];

export const SUPPORT_RULE_MAP: Record<RuleKey, SupportRule> = {
  absence_threshold: AbsenceRule,
  low_score: LowScoreRule,
  progress_decline: ProgressDeclineRule,
};

/**
 * Pure dismissal suppression check (DD-10):
 * - For `absence_threshold` and `progress_decline`, higher `observed` is worse -> re-surface if `observed > observedAtDismissal`.
 * - For `low_score`, lower `observed` is worse -> re-surface if `observed < observedAtDismissal`.
 * - If `suppressUntil` is set and `todayISO > suppressUntil`, suppression has expired.
 */
export function isFlagSuppressed(
  ruleKey: RuleKey,
  observed: number,
  todayISO: string,
  dismissal: { observedAtDismissal: number; suppressUntil: string | null; revokedAt: string | null } | null,
): boolean {
  if (!dismissal || dismissal.revokedAt !== null) return false;
  if (dismissal.suppressUntil && todayISO > dismissal.suppressUntil) return false;

  if (ruleKey === 'low_score') {
    return observed >= dismissal.observedAtDismissal;
  }
  return observed <= dismissal.observedAtDismissal;
}
