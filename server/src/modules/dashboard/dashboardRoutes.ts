import { z } from 'zod';
import type { RouteRegistrar } from '../../http/middleware.js';
import { validate } from '../../http/middleware.js';
import { formatSuccess } from '../../kernel/errors.js';
import { PositiveIntSchema } from '../../kernel/schemas/common.js';
import { MeEmptyQuerySchema } from '../../kernel/schemas/assessment.js';
import type { Clock } from '../../kernel/clock.js';
import { DashboardService } from './dashboardService.js';
import { AnalyticsService } from './analyticsService.js';

const TeacherAnalyticsQuerySchema = z
  .object({
    sectionId: PositiveIntSchema.optional(),
  })
  .strict();

export function registerDashboardRoutes(registrar: RouteRegistrar, deps: { clock: Clock }): void {
  const dashboardService = new DashboardService(deps.clock);
  const analyticsService = new AnalyticsService(deps.clock);

  registrar.register({
    method: 'GET',
    path: '/api/dashboard/teacher',
    roles: ['teacher'],
    handler: async (req, res) => {
      const data = await dashboardService.getDashboard(req.user!, 'teacher');
      res.status(200).json(formatSuccess(data));
    },
  });

  registrar.register({
    method: 'GET',
    path: '/api/dashboard/department',
    roles: ['head_teacher'],
    handler: async (req, res) => {
      const data = await dashboardService.getDashboard(req.user!, 'department');
      res.status(200).json(formatSuccess(data));
    },
  });

  registrar.register({
    method: 'GET',
    path: '/api/dashboard/school',
    roles: ['admin'],
    handler: async (req, res) => {
      const data = await dashboardService.getDashboard(req.user!, 'school');
      res.status(200).json(formatSuccess(data));
    },
  });

  // Role-Tailored Statistical Analytics Endpoints
  registrar.register({
    method: 'GET',
    path: '/api/me/analytics',
    roles: ['student'],
    middlewares: [validate({ query: MeEmptyQuerySchema })],
    handler: async (req, res) => {
      const data = await analyticsService.getStudentAnalytics(req.user!.userId);
      res.status(200).json(formatSuccess(data));
    },
  });

  registrar.register({
    method: 'GET',
    path: '/api/dashboard/teacher/analytics',
    roles: ['teacher'],
    middlewares: [validate({ query: TeacherAnalyticsQuerySchema })],
    handler: async (req, res) => {
      const sectionId = (req.query as { sectionId?: number }).sectionId;
      const data = await analyticsService.getTeacherAnalytics(req.user!, sectionId);
      res.status(200).json(formatSuccess(data));
    },
  });

  registrar.register({
    method: 'GET',
    path: '/api/dashboard/department/analytics',
    roles: ['head_teacher'],
    handler: async (req, res) => {
      const data = await analyticsService.getDepartmentAnalytics(req.user!);
      res.status(200).json(formatSuccess(data));
    },
  });

  registrar.register({
    method: 'GET',
    path: '/api/dashboard/school/analytics',
    roles: ['admin'],
    handler: async (_req, res) => {
      const data = await analyticsService.getSchoolAnalytics();
      res.status(200).json(formatSuccess(data));
    },
  });
}
