import type { RouteRegistrar } from '../../http/middleware.js';
import { validate } from '../../http/middleware.js';
import { formatSuccess } from '../../kernel/errors.js';
import { AuditLogsQuerySchema } from '../../kernel/schemas/auth.js';
import type { Clock } from '../../kernel/clock.js';
import { AuditService } from './auditService.js';

export function registerAuditRoutes(registrar: RouteRegistrar, deps: { clock: Clock }): void {
  const auditService = new AuditService(deps.clock);

  registrar.register({
    method: 'GET',
    path: '/api/admin/audit-logs',
    roles: ['admin'],
    middlewares: [validate({ query: AuditLogsQuerySchema })],
    handler: async (req, res) => {
      const result = await auditService.list(req.query as never);
      res.status(200).json(formatSuccess(result.items, result.meta));
    },
  });
}
