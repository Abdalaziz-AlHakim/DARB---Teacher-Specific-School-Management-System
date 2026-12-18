import type { RouteRegistrar } from '../../http/middleware.js';
import { validate } from '../../http/middleware.js';
import { getConfig } from '../../kernel/config.js';
import { formatSuccess } from '../../kernel/errors.js';
import {
  LoginSchema,
  PasswordResetRequestSchema,
  PasswordResetLookupSchema,
  PasswordResetVerifySchema,
  CompleteFirstLoginPasswordSchema,
  UpdateSecurityQuestionsSchema,
} from '../../kernel/schemas/auth.js';
import type { Clock } from '../../kernel/clock.js';
import type { IdGenerator } from '../../kernel/idGenerator.js';
import { AuthService, REFRESH_COOKIE_NAME } from './authService.js';

export function registerAuthRoutes(
  registrar: RouteRegistrar,
  deps: { clock: Clock; idGenerator: IdGenerator },
): void {
  const authService = new AuthService(deps.clock, deps.idGenerator);

  registrar.register({
    method: 'POST',
    path: '/api/auth/login',
    public: true,
    middlewares: [validate({ body: LoginSchema })],
    handler: async (req, res) => {
      const { username, password } = req.body;
      const ipAddress = req.ip || req.socket.remoteAddress || 'unknown';
      const result = await authService.login(username, password, ipAddress, req.requestId);

      const cfg = getConfig();
      res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, {
        httpOnly: true,
        sameSite: 'strict',
        secure: cfg.COOKIE_SECURE,
        path: '/api/auth',
        maxAge: cfg.REFRESH_TOKEN_TTL_HOURS * 60 * 60 * 1000,
      });

      res.status(200).json(
        formatSuccess({
          accessToken: result.accessToken,
          user: result.user,
        }),
      );
    },
  });

  registrar.register({
    method: 'POST',
    path: '/api/auth/refresh',
    public: true,
    handler: async (req, res) => {
      const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
      const result = await authService.refresh(rawToken);
      res.status(200).json(formatSuccess(result));
    },
  });

  registrar.register({
    method: 'POST',
    path: '/api/auth/logout',
    roles: ['admin', 'head_teacher', 'teacher', 'student'],
    handler: async (req, res) => {
      await authService.logout(req.user!.userId, req.user!.sessionId, req.requestId);
      const cfg = getConfig();
      res.clearCookie(REFRESH_COOKIE_NAME, {
        httpOnly: true,
        sameSite: 'strict',
        secure: cfg.COOKIE_SECURE,
        path: '/api/auth',
      });
      res.status(200).json(formatSuccess({ loggedOut: true }));
    },
  });

  registrar.register({
    method: 'GET',
    path: '/api/auth/me',
    roles: ['admin', 'head_teacher', 'teacher', 'student'],
    handler: async (req, res) => {
      const user = await authService.getMe(req.user!.userId);
      res.status(200).json(formatSuccess(user));
    },
  });

  registrar.register({
    method: 'POST',
    path: '/api/auth/password-reset-requests',
    public: true,
    middlewares: [validate({ body: PasswordResetRequestSchema })],
    handler: async (req, res) => {
      const { username, verificationNote } = req.body;
      const ipAddress = req.ip || req.socket.remoteAddress || 'unknown';
      const result = await authService.submitPasswordResetRequest(username, verificationNote, ipAddress);
      res.status(202).json(formatSuccess(result));
    },
  });

  registrar.register({
    method: 'POST',
    path: '/api/auth/password-reset/lookup',
    public: true,
    middlewares: [validate({ body: PasswordResetLookupSchema })],
    handler: async (req, res) => {
      const { username, studentCode } = req.body;
      const ipAddress = req.ip || req.socket.remoteAddress || 'unknown';
      const result = await authService.lookupPasswordResetQuestions(username, studentCode, ipAddress);
      res.status(200).json(formatSuccess(result));
    },
  });

  registrar.register({
    method: 'POST',
    path: '/api/auth/password-reset/verify',
    public: true,
    middlewares: [validate({ body: PasswordResetVerifySchema })],
    handler: async (req, res) => {
      const ipAddress = req.ip || req.socket.remoteAddress || 'unknown';
      const result = await authService.verifyPasswordResetAndCreateRequest(req.body, ipAddress);
      res.status(201).json(formatSuccess(result));
    },
  });

  registrar.register({
    method: 'GET',
    path: '/api/auth/security-questions',
    roles: ['admin', 'head_teacher', 'teacher', 'student'],
    handler: async (req, res) => {
      const result = await authService.getSecurityQuestions(req.user!.userId);
      res.status(200).json(formatSuccess(result));
    },
  });

  registrar.register({
    method: 'PUT',
    path: '/api/auth/security-questions',
    roles: ['admin', 'head_teacher', 'teacher', 'student'],
    middlewares: [validate({ body: UpdateSecurityQuestionsSchema })],
    handler: async (req, res) => {
      const result = await authService.updateSecurityQuestions(
        req.user!.userId,
        req.body,
        req.requestId,
      );
      res.status(200).json(formatSuccess(result));
    },
  });

  registrar.register({
    method: 'POST',
    path: '/api/auth/complete-first-login-password',
    roles: ['admin', 'head_teacher', 'teacher', 'student'],
    middlewares: [validate({ body: CompleteFirstLoginPasswordSchema })],
    handler: async (req, res) => {
      const { currentPassword, newPassword, securityQuestions } = req.body;
      const result = await authService.completeFirstLoginPassword(
        req.user!.userId,
        currentPassword,
        newPassword,
        req.requestId,
        securityQuestions,
      );
      res.status(200).json(formatSuccess(result));
    },
  });
}
