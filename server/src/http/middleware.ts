import type { Express, Request, Response, NextFunction, RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import type { ZodTypeAny } from 'zod';
import { getConfig } from '../kernel/config.js';
import { getDb } from '../kernel/db.js';
import { Errors } from '../kernel/errors.js';
import type { Role } from '../kernel/schemas/common.js';
import { defaultClock, type Clock } from '../kernel/clock.js';
import type { AuthActor, HttpMethod, RouteRegistry } from '../modules/access/index.js';

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      user?: AuthActor;
      abortController?: AbortController;
    }
  }
}

export interface AccessTokenPayload {
  sub: string;
  role: Role;
  sid: number;
  username: string;
  displayName: string;
  departmentId: number | null;
}

/**
 * Simple in-memory sliding-window API rate limiter (general protection;
 * login brute-force protection is DB-backed in `login_attempts`).
 */
export function createRateLimiter(maxRequests = 300, windowMs = 60_000): RequestHandler {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, _res: Response, next: NextFunction) => {
    if (getConfig().NODE_ENV === 'test') {
      next();
      return;
    }
    const ip = req.ip || 'unknown';
    const now = Date.now();
    const entry = hits.get(ip);
    if (!entry || now > entry.resetAt) {
      hits.set(ip, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    entry.count += 1;
    if (entry.count > maxRequests) {
      next(Errors.tooManyRequests());
      return;
    }
    next();
  };
}

/**
 * DD-05: Verifies Bearer JWT AND confirms the underlying DB `sessions` row is active,
 * non-revoked, non-expired, and the user is still `active`.
 */
export function createAuthenticateMiddleware(clock: Clock = defaultClock): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const authHeader = req.header('authorization');
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        throw Errors.unauthorized('Missing Bearer access token');
      }
      const token = authHeader.slice('Bearer '.length).trim();
      if (!token) {
        throw Errors.unauthorized('Empty Bearer access token');
      }

      let payload: AccessTokenPayload;
      try {
        payload = jwt.verify(token, getConfig().JWT_ACCESS_SECRET) as AccessTokenPayload;
      } catch {
        throw Errors.unauthorized('Invalid or expired access token');
      }

      const userId = Number(payload.sub);
      const sessionId = Number(payload.sid);
      if (!Number.isInteger(userId) || !Number.isInteger(sessionId)) {
        throw Errors.unauthorized('Malformed access token claims');
      }

      const db = getDb();
      const row = await db('sessions as s')
        .join('users as u', 's.user_id', 'u.id')
        .leftJoin('staff_profiles as sp', 'u.id', 'sp.user_id')
        .select(
          'u.id as userId',
          'u.username',
          'u.display_name as displayName',
          'u.role',
          'u.status',
          's.id as sessionId',
          's.revoked_at as revokedAt',
          's.expires_at as expiresAt',
          'sp.department_id as departmentId',
        )
        .where('s.id', sessionId)
        .andWhere('s.user_id', userId)
        .first();

      if (!row || row.revokedAt !== null || new Date(row.expiresAt) <= clock.now()) {
        throw Errors.unauthorized('Session has been revoked or expired');
      }
      if (row.status !== 'active') {
        throw Errors.unauthorized('Account is disabled');
      }

      req.user = {
        userId: Number(row.userId),
        username: String(row.username),
        displayName: String(row.displayName),
        role: row.role as Role,
        sessionId: Number(row.sessionId),
        departmentId: row.departmentId !== null && row.departmentId !== undefined ? Number(row.departmentId) : null,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Deny-by-default RBAC middleware.
 */
export function authorize(allowedRoles: readonly Role[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      next(Errors.unauthorized());
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(Errors.forbidden(`Role '${req.user.role}' is not permitted to access this resource`));
      return;
    }
    next();
  };
}

/**
 * Zod request validation middleware (body / query / params) returning HTTP 422 with field details.
 */
export function validate(schemas: {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const details: Array<{ field: string; message: string }> = [];

    if (schemas.params) {
      const parsed = schemas.params.safeParse(req.params);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          details.push({ field: `params.${issue.path.join('.')}`, message: issue.message });
        }
      } else {
        req.params = parsed.data;
      }
    }

    if (schemas.query) {
      const parsed = schemas.query.safeParse(req.query);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          details.push({ field: `query.${issue.path.join('.') || '_'}`, message: issue.message });
        }
      } else {
        req.query = parsed.data;
      }
    }

    if (schemas.body) {
      const parsed = schemas.body.safeParse(req.body);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          details.push({ field: issue.path.join('.') || 'body', message: issue.message });
        }
      } else {
        req.body = parsed.data;
      }
    }

    if (details.length > 0) {
      next(Errors.validation('Request validation failed', details));
      return;
    }
    next();
  };
}

/**
 * Wraps async Express handlers so rejected promises forward cleanly to errorHandler.
 */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

/**
 * Central route registrar that enforces 100% RBAC registration in RouteRegistry.
 */
export interface RouteDefinition {
  method: HttpMethod;
  path: string;
  public?: boolean;
  roles?: readonly Role[];
  middlewares?: RequestHandler[];
  handler: (req: Request, res: Response, next: NextFunction) => Promise<void> | void;
}

export function createRouteRegistrar(
  app: Express,
  registry: RouteRegistry,
  authenticateMw: RequestHandler,
) {
  return {
    register(def: RouteDefinition): void {
      const isPublic = def.public === true;
      const roles = def.roles ?? [];
      registry.register({
        method: def.method,
        path: def.path,
        public: isPublic,
        roles,
      });

      const chain: RequestHandler[] = [];
      if (!isPublic) {
        chain.push(authenticateMw, authorize(roles));
      }
      if (def.middlewares) {
        chain.push(...def.middlewares);
      }
      chain.push(asyncHandler(async (req, res, next) => {
        await def.handler(req, res, next);
      }));

      const methodFn = def.method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete';
      app[methodFn](def.path, ...chain);
    },
  };
}

export type RouteRegistrar = ReturnType<typeof createRouteRegistrar>;
