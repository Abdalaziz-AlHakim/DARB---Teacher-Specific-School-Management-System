import { z } from 'zod';
import type { RouteRegistrar } from '../../http/middleware.js';
import { validate } from '../../http/middleware.js';
import { formatSuccess } from '../../kernel/errors.js';
import { PositiveIntSchema } from '../../kernel/schemas/common.js';
import {
  FlagsQuerySchema,
  FlagDetailParamsSchema,
  CreateFlagDismissalSchema,
  BulkFlagDismissalSchema,
  UpdateRuleSettingSchema,
} from '../../kernel/schemas/support.js';
import type { Clock } from '../../kernel/clock.js';
import { SupportService } from './supportService.js';

const IdParamSchema = z.object({ id: PositiveIntSchema });

export function registerSupportRoutes(registrar: RouteRegistrar, deps: { clock: Clock }): void {
  const supportService = new SupportService(deps.clock);

  registrar.register({
    method: 'GET',
    path: '/api/flags',
    roles: ['admin', 'head_teacher', 'teacher'],
    middlewares: [validate({ query: FlagsQuerySchema })],
    handler: async (req, res) => {
      const items = await supportService.listFlags(req.user!, req.query as never);
      res.status(200).json(formatSuccess(items, { total: items.length }));
    },
  });

  registrar.register({
    method: 'GET',
    path: '/api/flags/:studentId/:sectionId/:ruleKey',
    roles: ['admin', 'head_teacher', 'teacher'],
    middlewares: [validate({ params: FlagDetailParamsSchema })],
    handler: async (req, res) => {
      const detail = await supportService.getFlagDetail(
        req.user!,
        Number(req.params.studentId),
        Number(req.params.sectionId),
        req.params.ruleKey as never,
      );
      res.status(200).json(formatSuccess(detail));
    },
  });

  registrar.register({
    method: 'POST',
    path: '/api/flag-dismissals',
    roles: ['head_teacher', 'teacher'],
    middlewares: [validate({ body: CreateFlagDismissalSchema })],
    handler: async (req, res) => {
      const created = await supportService.dismissFlag(req.user!, req.body, req.requestId);
      res.status(201).json(formatSuccess(created));
    },
  });

  registrar.register({
    method: 'POST',
    path: '/api/flags/bulk-dismiss',
    roles: ['head_teacher'],
    middlewares: [validate({ body: BulkFlagDismissalSchema })],
    handler: async (req, res) => {
      const result = await supportService.bulkDismissFlags(req.user!, req.body, req.requestId);
      res.status(201).json(formatSuccess(result));
    },
  });

  registrar.register({
    method: 'DELETE',
    path: '/api/flag-dismissals/:id',
    roles: ['head_teacher', 'teacher'],
    middlewares: [validate({ params: IdParamSchema })],
    handler: async (req, res) => {
      const result = await supportService.undoDismissal(req.user!, Number(req.params.id), req.requestId);
      res.status(200).json(formatSuccess(result));
    },
  });

  registrar.register({
    method: 'GET',
    path: '/api/rule-settings',
    roles: ['admin', 'head_teacher', 'teacher'],
    handler: async (req, res) => {
      const items = await supportService.listRuleSettings(req.user!);
      res.status(200).json(formatSuccess(items));
    },
  });

  registrar.register({
    method: 'PUT',
    path: '/api/rule-settings',
    roles: ['admin', 'head_teacher'],
    middlewares: [validate({ body: UpdateRuleSettingSchema })],
    handler: async (req, res) => {
      const saved = await supportService.upsertRuleSetting(req.user!, req.body, req.requestId);
      res.status(200).json(formatSuccess(saved));
    },
  });
}
