export {
  ProgressService,
  computeTrendDirection,
  type StudentProgressSummary,
  type SectionProgressSummary,
} from './progressService.js';
export {
  LeaderboardCalculator,
  badgeForRank,
  type LeaderboardCandidateInput,
  type RankedStudentEntry,
  type MyStanding,
} from './leaderboardCalculator.js';
export { LeaderboardService, type PublicLeaderboardRow } from './leaderboardService.js';
export { registerProgressRoutes } from './progressRoutes.js';
