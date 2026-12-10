import { z } from 'zod';
import type { RouteRegistrar } from '../../http/middleware.js';
import { validate } from '../../http/middleware.js';
import { formatSuccess } from '../../kernel/errors.js';
import type { Clock } from '../../kernel/clock.js';
import { defaultClock } from '../../kernel/clock.js';
import { PositiveIntSchema } from '../../kernel/schemas/common.js';
import {
  MeEmptyQuerySchema,
  MeAttendanceQuerySchema,
  MeResultsQuerySchema,
  UpdateStudentGoalsSchema,
} from '../../kernel/schemas/assessment.js';
import { ProgressService } from './progressService.js';
import { LeaderboardService } from './leaderboardService.js';

const StudentIdParamSchema = z.object({ studentId: PositiveIntSchema });
const SectionIdParamSchema = z.object({ sectionId: PositiveIntSchema });

export function registerProgressRoutes(registrar: RouteRegistrar, deps: { clock?: Clock } = {}): void {
  const progressService = new ProgressService(deps.clock ?? defaultClock);
  const leaderboardService = new LeaderboardService();

  // DD-07 / SEC-03: Student self-service endpoints derive studentId EXCLUSIVELY from req.user.userId (JWT sub)
  // Strict Zod schemas reject unknown query/body parameters (like ?studentId=...) with HTTP 422.
  registrar.register({
    method: 'GET',
    path: '/api/me/profile',
    roles: ['student'],
    middlewares: [validate({ query: MeEmptyQuerySchema })],
    handler: async (req, res) => {
      const profile = await progressService.getStudentProfile(req.user!.userId);
      res.status(200).json(formatSuccess(profile));
    },
  });

  registrar.register({
    method: 'GET',
    path: '/api/me/attendance',
    roles: ['student'],
    middlewares: [validate({ query: MeAttendanceQuerySchema })],
    handler: async (req, res) => {
      const result = await progressService.getStudentAttendance(req.user!.userId, req.query as never);
      res.status(200).json(formatSuccess(result.items, result.meta));
    },
  });

  registrar.register({
    method: 'GET',
    path: '/api/me/results',
    roles: ['student'],
    middlewares: [validate({ query: MeResultsQuerySchema })],
    handler: async (req, res) => {
      const result = await progressService.getStudentPublishedResults(req.user!.userId, req.query as never);
      res.status(200).json(formatSuccess(result.items, result.meta));
    },
  });

  registrar.register({
    method: 'GET',
    path: '/api/me/progress',
    roles: ['student'],
    middlewares: [validate({ query: MeEmptyQuerySchema })],
    handler: async (req, res) => {
      const summary = await progressService.getStudentProgress(req.user!.userId);
      res.status(200).json(formatSuccess(summary));
    },
  });

  registrar.register({
    method: 'GET',
    path: '/api/me/goals',
    roles: ['student'],
    middlewares: [validate({ query: MeEmptyQuerySchema })],
    handler: async (req, res) => {
      const goals = await progressService.getStudentGoals(req.user!.userId);
      res.status(200).json(formatSuccess(goals));
    },
  });

  registrar.register({
    method: 'PUT',
    path: '/api/me/goals',
    roles: ['student'],
    middlewares: [validate({ query: MeEmptyQuerySchema, body: UpdateStudentGoalsSchema })],
    handler: async (req, res) => {
      const goals = await progressService.updateStudentGoals(req.user!.userId, req.body);
      res.status(200).json(formatSuccess(goals));
    },
  });

  registrar.register({
    method: 'POST',
    path: '/api/me/acknowledge-updates',
    roles: ['student'],
    middlewares: [validate({ query: MeEmptyQuerySchema })],
    handler: async (req, res) => {
      const result = await progressService.acknowledgeUpdates(req.user!.userId);
      res.status(200).json(formatSuccess(result));
    },
  });

  // Scoped staff access to longitudinal student progress
  registrar.register({
    method: 'GET',
    path: '/api/students/:studentId/progress',
    roles: ['admin', 'head_teacher', 'teacher'],
    middlewares: [validate({ params: StudentIdParamSchema })],
    handler: async (req, res) => {
      const summary = await progressService.getScopedStudentProgress(
        req.user!,
        Number(req.params.studentId),
      );
      res.status(200).json(formatSuccess(summary));
    },
  });

  // Student Enrolled Sections Picker (strict JWT sub)
  registrar.register({
    method: 'GET',
    path: '/api/me/enrolled-sections',
    roles: ['student'],
    middlewares: [validate({ query: MeEmptyQuerySchema })],
    handler: async (req, res) => {
      const items = await leaderboardService.getStudentEnrolledSections(req.user!.userId);
      res.status(200).json(formatSuccess(items));
    },
  });

  // Weighted Leaderboards (Global Top 15 & Section-Scoped)
  registrar.register({
    method: 'GET',
    path: '/api/leaderboards/global',
    roles: ['admin', 'head_teacher', 'teacher', 'student'],
    handler: async (req, res) => {
      const data = await leaderboardService.getGlobalLeaderboard(req.user!);
      res.status(200).json(formatSuccess(data));
    },
  });

  registrar.register({
    method: 'GET',
    path: '/api/leaderboards/sections/:sectionId',
    roles: ['admin', 'head_teacher', 'teacher', 'student'],
    middlewares: [validate({ params: SectionIdParamSchema })],
    handler: async (req, res) => {
      const data = await leaderboardService.getSectionLeaderboard(
        req.user!,
        Number(req.params.sectionId),
      );
      res.status(200).json(formatSuccess(data));
    },
  });
}
