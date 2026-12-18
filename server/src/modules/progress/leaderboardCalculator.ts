/**
 * Pure-function Weighted Leaderboard Calculator (TST-01, zero SQL/HTTP imports).
 * Formula:
 *  - Eligibility: publishedAssessmentCount >= 2
 *  - Weighted Academic Score A = (sumValue / sumMaxScore) * 100
 *  - Attendance Consistency P = (weightedAttendanceSum / totalSessions) * 100
 *      where Present=1.0, Excused=1.0, Late=0.75, Absent=0.0
 *  - Composite Rank Score S = round(0.85 * A + 0.15 * P, 2)
 *  - Tie-breaker: S DESC, A DESC, P DESC, publishedAssessmentCount DESC, studentId ASC
 */

export type BadgeTier = 'Gold' | 'Silver' | 'Bronze' | null;

export interface LeaderboardCandidateInput {
  studentId: number;
  displayName: string;
  studentCode: string;
  publishedAssessmentCount: number;
  scoreValueSum: number;
  maxScoreSum: number;
  totalSessions: number;
  weightedAttendanceSum: number;
  recentAcademicAvg?: number | null;
  earlierAcademicAvg?: number | null;
}

export interface RankedStudentEntry {
  rank: number;
  studentId: number;
  displayName: string;
  studentCode: string;
  compositeScore: number;
  academicAvg: number;
  attendancePct: number;
  publishedAssessmentCount: number;
  badgeTier: BadgeTier;
  trendDelta: number | null;
}

export interface MyStanding {
  eligible: boolean;
  rank: number | null;
  totalEligibleStudents: number;
  compositeScore: number | null;
  academicAvg: number | null;
  attendancePct: number | null;
  percentile: number | null;
  pointsToNextRank: number | null;
  gapToTop15: number | null;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function badgeForRank(rank: number): BadgeTier {
  if (rank <= 3) return 'Gold';
  if (rank <= 10) return 'Silver';
  if (rank <= 15) return 'Bronze';
  return null;
}

export const LeaderboardCalculator = {
  MIN_PUBLISHED_ASSESSMENTS: 2,

  computeRankings(candidates: LeaderboardCandidateInput[]): RankedStudentEntry[] {
    const eligible = candidates
      .filter((c) => c.publishedAssessmentCount >= this.MIN_PUBLISHED_ASSESSMENTS && c.maxScoreSum > 0)
      .map((c) => {
        const academicAvg = round2((c.scoreValueSum / c.maxScoreSum) * 100);
        const attendancePct =
          c.totalSessions > 0 ? round2((c.weightedAttendanceSum / c.totalSessions) * 100) : 100;
        const compositeScore = round2(0.85 * academicAvg + 0.15 * attendancePct);
        const trendDelta =
          c.recentAcademicAvg !== undefined &&
          c.recentAcademicAvg !== null &&
          c.earlierAcademicAvg !== undefined &&
          c.earlierAcademicAvg !== null
            ? round2(c.recentAcademicAvg - c.earlierAcademicAvg)
            : null;

        return {
          studentId: c.studentId,
          displayName: c.displayName,
          studentCode: c.studentCode,
          compositeScore,
          academicAvg,
          attendancePct,
          publishedAssessmentCount: c.publishedAssessmentCount,
          trendDelta,
        };
      });

    eligible.sort((a, b) => {
      if (b.compositeScore !== a.compositeScore) return b.compositeScore - a.compositeScore;
      if (b.academicAvg !== a.academicAvg) return b.academicAvg - a.academicAvg;
      if (b.attendancePct !== a.attendancePct) return b.attendancePct - a.attendancePct;
      if (b.publishedAssessmentCount !== a.publishedAssessmentCount) {
        return b.publishedAssessmentCount - a.publishedAssessmentCount;
      }
      return a.studentId - b.studentId;
    });

    return eligible.map((item, idx) => {
      const rank = idx + 1;
      return {
        rank,
        ...item,
        badgeTier: badgeForRank(rank),
      };
    });
  },

  computeMyStanding(ranked: RankedStudentEntry[], studentId: number): MyStanding {
    const totalEligibleStudents = ranked.length;
    const idx = ranked.findIndex((r) => r.studentId === studentId);
    if (idx === -1) {
      return {
        eligible: false,
        rank: null,
        totalEligibleStudents,
        compositeScore: null,
        academicAvg: null,
        attendancePct: null,
        percentile: null,
        pointsToNextRank: null,
        gapToTop15: null,
      };
    }

    const me = ranked[idx];
    const percentile =
      totalEligibleStudents > 1
        ? round2(((totalEligibleStudents - me.rank) / (totalEligibleStudents - 1)) * 100)
        : 100;
    const pointsToNextRank =
      idx > 0 ? round2(Math.max(0, ranked[idx - 1].compositeScore - me.compositeScore)) : 0;
    const gapToTop15 =
      me.rank > 15 && ranked.length >= 15
        ? round2(Math.max(0, ranked[14].compositeScore - me.compositeScore))
        : 0;

    return {
      eligible: true,
      rank: me.rank,
      totalEligibleStudents,
      compositeScore: me.compositeScore,
      academicAvg: me.academicAvg,
      attendancePct: me.attendancePct,
      percentile,
      pointsToNextRank,
      gapToTop15,
    };
  },
};
