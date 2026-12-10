import type { RouteRegistrar } from '../../http/middleware.js';
import { validate } from '../../http/middleware.js';
import { formatSuccess } from '../../kernel/errors.js';
import {
  AttendanceSessionParamsSchema,
  AttendanceRecordParamsSchema,
  BulkAttendancePutSchema,
  AttendanceCorrectionPatchSchema,
  AttendanceHistoryQuerySchema,
} from '../../kernel/schemas/attendance.js';
import type { Clock } from '../../kernel/clock.js';
import { AttendanceService } from './attendanceService.js';

export function registerAttendanceRoutes(registrar: RouteRegistrar, deps: { clock: Clock }): void {
  const attendanceService = new AttendanceService(deps.clock);

  registrar.register({
    method: 'GET',
    path: '/api/sections/:id/attendance/:date/:period',
    roles: ['admin', 'head_teacher', 'teacher'],
    middlewares: [validate({ params: AttendanceSessionParamsSchema })],
    handler: async (req, res) => {
      const result = await attendanceService.getSessionRoster(
        req.user!,
        Number(req.params.id),
        String(req.params.date),
        Number(req.params.period),
      );
      res.status(200).json(formatSuccess(result));
    },
  });

  registrar.register({
    method: 'PUT',
    path: '/api/sections/:id/attendance/:date/:period',
    roles: ['head_teacher', 'teacher'],
    middlewares: [validate({ params: AttendanceSessionParamsSchema, body: BulkAttendancePutSchema })],
    handler: async (req, res) => {
      const result = await attendanceService.saveSession(
        req.user!,
        Number(req.params.id),
        String(req.params.date),
        Number(req.params.period),
        req.body,
        req.requestId,
      );
      res.status(200).json(formatSuccess(result));
    },
  });

  registrar.register({
    method: 'PATCH',
    path: '/api/sections/:id/attendance/:date/:period/records/:studentId',
    roles: ['head_teacher', 'teacher'],
    middlewares: [validate({ params: AttendanceRecordParamsSchema, body: AttendanceCorrectionPatchSchema })],
    handler: async (req, res) => {
      const result = await attendanceService.correctRecord(
        req.user!,
        Number(req.params.id),
        String(req.params.date),
        Number(req.params.period),
        Number(req.params.studentId),
        req.body,
        req.requestId,
      );
      res.status(200).json(formatSuccess(result));
    },
  });

  registrar.register({
    method: 'GET',
    path: '/api/attendance',
    roles: ['admin', 'head_teacher', 'teacher'],
    middlewares: [validate({ query: AttendanceHistoryQuerySchema })],
    handler: async (req, res) => {
      const ac = new AbortController();
      res.on('close', () => {
        if (!res.writableEnded) ac.abort();
      });

      const result = await attendanceService.listHistory(
        req.user!,
        req.query as never,
        ac.signal,
        req.requestId,
      );
      res.status(200).json(formatSuccess(result.items, result.meta));
    },
  });
}
