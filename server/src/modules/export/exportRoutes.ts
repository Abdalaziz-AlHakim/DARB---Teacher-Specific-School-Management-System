import type { RouteRegistrar } from '../../http/middleware.js';
import type { Clock } from '../../kernel/clock.js';
import { ExportService } from './exportService.js';

export function registerExportRoutes(registrar: RouteRegistrar, deps: { clock: Clock }): void {
  const exportService = new ExportService(deps.clock);

  const wireAbort = (res: import('express').Response) => {
    const ac = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) ac.abort();
    });
    return ac.signal;
  };

  registrar.register({
    method: 'GET',
    path: '/api/export/attendance.csv',
    roles: ['admin', 'head_teacher', 'teacher'],
    handler: async (req, res) => {
      await exportService.streamAttendanceCsv(req.user!, res, wireAbort(res), req.requestId);
    },
  });

  registrar.register({
    method: 'GET',
    path: '/api/export/scores.csv',
    roles: ['admin', 'head_teacher', 'teacher'],
    handler: async (req, res) => {
      await exportService.streamScoresCsv(req.user!, res, wireAbort(res), req.requestId);
    },
  });

  registrar.register({
    method: 'GET',
    path: '/api/export/cases.csv',
    roles: ['admin', 'head_teacher', 'teacher'],
    handler: async (req, res) => {
      await exportService.streamCasesCsv(req.user!, res, wireAbort(res), req.requestId);
    },
  });
}
