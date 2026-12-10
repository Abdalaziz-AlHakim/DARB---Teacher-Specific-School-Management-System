import { z } from 'zod';
import type { RouteRegistrar } from '../../http/middleware.js';
import { validate } from '../../http/middleware.js';
import { formatSuccess } from '../../kernel/errors.js';
import { PositiveIntSchema } from '../../kernel/schemas/common.js';
import { CreateCaseSchema, ListCasesQuerySchema, UpdateCaseSchema } from '../../kernel/schemas/support.js';
import type { Clock } from '../../kernel/clock.js';
import { FollowUpService } from './followupService.js';

const IdParamSchema = z.object({ id: PositiveIntSchema });
const AddNoteBodySchema = z
  .object({
    note: z.string().trim().min(2, 'Note must be at least 2 characters').max(500),
  })
  .strict();

export function registerFollowUpRoutes(registrar: RouteRegistrar, deps: { clock: Clock }): void {
  const followUpService = new FollowUpService(deps.clock);

  registrar.register({
    method: 'POST',
    path: '/api/cases',
    roles: ['head_teacher', 'teacher'],
    middlewares: [validate({ body: CreateCaseSchema })],
    handler: async (req, res) => {
      const created = await followUpService.createCase(req.user!, req.body, req.requestId);
      res.status(201).json(formatSuccess(created));
    },
  });

  registrar.register({
    method: 'GET',
    path: '/api/cases',
    roles: ['admin', 'head_teacher', 'teacher'],
    middlewares: [validate({ query: ListCasesQuerySchema })],
    handler: async (req, res) => {
      const result = await followUpService.listCases(req.user!, req.query as never);
      res.status(200).json(formatSuccess(result.items, result.meta));
    },
  });

  registrar.register({
    method: 'GET',
    path: '/api/cases/:id',
    roles: ['admin', 'head_teacher', 'teacher'],
    middlewares: [validate({ params: IdParamSchema })],
    handler: async (req, res) => {
      const detail = await followUpService.getCaseById(req.user!, Number(req.params.id));
      res.status(200).json(formatSuccess(detail));
    },
  });

  registrar.register({
    method: 'POST',
    path: '/api/cases/:id/notes',
    roles: ['admin', 'head_teacher', 'teacher'],
    middlewares: [validate({ params: IdParamSchema, body: AddNoteBodySchema })],
    handler: async (req, res) => {
      const created = await followUpService.addCaseNote(
        req.user!,
        Number(req.params.id),
        req.body.note,
        req.requestId,
      );
      res.status(201).json(formatSuccess(created));
    },
  });

  registrar.register({
    method: 'PATCH',
    path: '/api/cases/:id',
    roles: ['admin', 'head_teacher', 'teacher'],
    middlewares: [validate({ params: IdParamSchema, body: UpdateCaseSchema })],
    handler: async (req, res) => {
      const updated = await followUpService.updateCase(
        req.user!,
        Number(req.params.id),
        req.body,
        req.requestId,
      );
      res.status(200).json(formatSuccess(updated));
    },
  });
}
