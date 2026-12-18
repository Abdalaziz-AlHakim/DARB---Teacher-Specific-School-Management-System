import { z } from 'zod';
import type { RouteRegistrar } from '../../http/middleware.js';
import { validate } from '../../http/middleware.js';
import { formatSuccess } from '../../kernel/errors.js';
import { PositiveIntSchema } from '../../kernel/schemas/common.js';
import { DisciplinaryActionSchema } from '../../kernel/schemas/support.js';
import {
  CreateUserSchema,
  UpdateUserSchema,
  AdminResetPasswordSchema,
  AdminHandoverSchema,
  ListUsersQuerySchema,
  ResetRequestsQuerySchema,
  CompletePasswordResetRequestSchema,
} from '../../kernel/schemas/auth.js';
import type { Clock } from '../../kernel/clock.js';
import { AccountsService } from './accountsService.js';

const UserIdParamSchema = z.object({ id: PositiveIntSchema });
const StudentIdParamSchema = z.object({ studentId: PositiveIntSchema });

export function registerAccountsRoutes(registrar: RouteRegistrar, deps: { clock: Clock }): void {
  const accountsService = new AccountsService(deps.clock);

  registrar.register({
    method: 'GET',
    path: '/api/admin/users',
    roles: ['admin'],
    middlewares: [validate({ query: ListUsersQuerySchema })],
    handler: async (req, res) => {
      const result = await accountsService.listUsers(req.query as never);
      res.status(200).json(formatSuccess(result.items, result.meta));
    },
  });

  registrar.register({
    method: 'GET',
    path: '/api/admin/users/:id',
    roles: ['admin'],
    middlewares: [validate({ params: UserIdParamSchema })],
    handler: async (req, res) => {
      const details = await accountsService.getUserDetails(Number(req.params.id));
      res.status(200).json(formatSuccess(details));
    },
  });

  registrar.register({
    method: 'POST',
    path: '/api/admin/handover',
    roles: ['admin'],
    middlewares: [validate({ body: AdminHandoverSchema })],
    handler: async (req, res) => {
      const result = await accountsService.transferAdminRoleAndRetire(
        req.user!.userId,
        req.body,
        req.requestId,
      );
      res.status(200).json(formatSuccess(result));
    },
  });

  registrar.register({
    method: 'POST',
    path: '/api/admin/users',
    roles: ['admin'],
    middlewares: [validate({ body: CreateUserSchema })],
    handler: async (req, res) => {
      const created = await accountsService.createUser(req.user!.userId, req.body, req.requestId);
      res.status(201).json(formatSuccess(created));
    },
  });

  registrar.register({
    method: 'PATCH',
    path: '/api/admin/users/:id',
    roles: ['admin'],
    middlewares: [validate({ params: UserIdParamSchema, body: UpdateUserSchema })],
    handler: async (req, res) => {
      const targetId = Number(req.params.id);
      const updated = await accountsService.updateUser(req.user!.userId, targetId, req.body, req.requestId);
      res.status(200).json(formatSuccess(updated));
    },
  });

  registrar.register({
    method: 'POST',
    path: '/api/admin/users/:id/disable',
    roles: ['admin'],
    middlewares: [validate({ params: UserIdParamSchema })],
    handler: async (req, res) => {
      const targetId = Number(req.params.id);
      const reason = typeof req.body?.reason === 'string' && req.body.reason.trim().length >= 3
        ? req.body.reason.trim()
        : 'Admin disabled account';
      const updated = await accountsService.updateUser(
        req.user!.userId,
        targetId,
        { status: 'disabled', reason },
        req.requestId,
      );
      res.status(200).json(formatSuccess(updated));
    },
  });

  registrar.register({
    method: 'POST',
    path: '/api/admin/users/:id/reset-password',
    roles: ['admin'],
    middlewares: [validate({ params: UserIdParamSchema, body: AdminResetPasswordSchema })],
    handler: async (req, res) => {
      const targetId = Number(req.params.id);
      const result = await accountsService.resetPassword(req.user!.userId, targetId, req.body, req.requestId);
      res.status(200).json(formatSuccess(result));
    },
  });

  registrar.register({
    method: 'GET',
    path: '/api/admin/password-reset-requests',
    roles: ['admin'],
    middlewares: [validate({ query: ResetRequestsQuerySchema })],
    handler: async (req, res) => {
      const q = req.query as { status?: 'Pending' | 'Completed' | 'Rejected'; q?: string };
      const result = await accountsService.listPasswordResetRequests({ status: q.status, q: q.q });
      res.status(200).json(formatSuccess(result.items, result.meta));
    },
  });

  registrar.register({
    method: 'POST',
    path: '/api/admin/password-reset-requests/:id/complete',
    roles: ['admin'],
    middlewares: [validate({ params: UserIdParamSchema, body: CompletePasswordResetRequestSchema })],
    handler: async (req, res) => {
      const result = await accountsService.completePasswordResetRequest(
        req.user!.userId,
        Number(req.params.id),
        req.body,
        req.requestId,
      );
      res.status(200).json(formatSuccess(result));
    },
  });

  registrar.register({
    method: 'POST',
    path: '/api/admin/students/:studentId/disciplinary-action',
    roles: ['admin', 'head_teacher'],
    middlewares: [validate({ params: StudentIdParamSchema, body: DisciplinaryActionSchema })],
    handler: async (req, res) => {
      const result = await accountsService.executeDisciplinaryAction(
        req.user!,
        Number(req.params.studentId),
        req.body,
        req.requestId,
      );
      res.status(200).json(formatSuccess(result));
    },
  });
}
