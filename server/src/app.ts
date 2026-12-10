import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import { getDb } from './kernel/db.js';
import { getConfig } from './kernel/config.js';
import { defaultIdGenerator, type IdGenerator } from './kernel/idGenerator.js';
import { defaultClock, type Clock } from './kernel/clock.js';
import { AppError, formatError, formatSuccess } from './kernel/errors.js';
import { logger } from './kernel/logger.js';
import { RouteRegistry } from './modules/access/index.js';
import {
  createRateLimiter,
  createAuthenticateMiddleware,
  createRouteRegistrar,
} from './http/middleware.js';
import { registerAuthRoutes } from './modules/auth/index.js';
import { registerAccountsRoutes } from './modules/accounts/index.js';
import { registerAcademicRoutes } from './modules/academic/index.js';
import { registerAuditRoutes } from './modules/audit/index.js';
import { registerAttendanceRoutes } from './modules/attendance/index.js';
import { registerAssessmentRoutes } from './modules/assessment/index.js';
import { registerProgressRoutes } from './modules/progress/index.js';
import { registerSupportRoutes } from './modules/support/index.js';
import { registerFollowUpRoutes } from './modules/followup/index.js';
import { registerDashboardRoutes } from './modules/dashboard/index.js';
import { registerExportRoutes } from './modules/export/index.js';
import { registerAIAssistRoutes, type LLMGateway } from './modules/ai-assist/index.js';

export interface AppDependencies {
  clock?: Clock;
  idGenerator?: IdGenerator;
  llmGateway?: LLMGateway;
}

export interface DarbAppInstance {
  app: Express;
  routeRegistry: RouteRegistry;
}

export function createAppWithRegistry(deps: AppDependencies = {}): DarbAppInstance {
  const clock = deps.clock ?? defaultClock;
  const idGen = deps.idGenerator ?? defaultIdGenerator;
  const routeRegistry = new RouteRegistry();

  const app = express();
  app.use(helmet());
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // 1. requestId middleware
  app.use((req: Request, res: Response, next: NextFunction) => {
    const incoming = req.header('x-request-id');
    req.requestId = incoming && incoming.trim().length > 0 ? incoming.trim() : idGen.nextRequestId();
    res.setHeader('x-request-id', req.requestId);
    next();
  });

  // 2. General rate limiter
  app.use(createRateLimiter());

  // 3. Central route registrar (enforces RBAC registration on 100% of routes)
  const authenticateMw = createAuthenticateMiddleware(clock);
  const registrar = createRouteRegistrar(app, routeRegistry, authenticateMw);

  // Public Health Endpoint
  registrar.register({
    method: 'GET',
    path: '/api/health',
    public: true,
    handler: async (_req: Request, res: Response) => {
      const start = Date.now();
      const cfg = getConfig();
      const apiKey = (cfg.LLM_API_KEY ?? '').trim();
      const aiAssist = {
        configured: Boolean(apiKey) && (cfg.AI_ASSIST_ENABLED ?? true),
        provider: cfg.LLM_BASE_URL.includes('groq') ? 'groq' : 'openai-compatible',
        model: cfg.LLM_MODEL,
        keyPrefix: apiKey.length >= 8 ? `${apiKey.slice(0, 4)}...${apiKey.slice(-4)}` : null,
      };

      try {
        await getDb().raw('SELECT 1');
        const latencyMs = Date.now() - start;
        res.status(200).json(
          formatSuccess({
            status: 'ok',
            database: 'connected',
            latencyMs,
            timestamp: clock.now().toISOString(),
            aiAssist,
          }),
        );
      } catch (err) {
        const latencyMs = Date.now() - start;
        logger.error('Health check database failure', {
          error: err instanceof Error ? err.message : String(err),
        });
        res.status(503).json(
          formatSuccess({
            status: 'degraded',
            database: 'disconnected',
            latencyMs,
            timestamp: clock.now().toISOString(),
            aiAssist,
          }),
        );
      }
    },
  });

  // Phase B Modules
  registerAuthRoutes(registrar, { clock, idGenerator: idGen });
  registerAccountsRoutes(registrar, { clock });
  registerAcademicRoutes(registrar, { clock });
  registerAuditRoutes(registrar, { clock });

  // Phase C Modules
  registerAttendanceRoutes(registrar, { clock });
  registerAssessmentRoutes(registrar, { clock });
  registerProgressRoutes(registrar, { clock });

  // Phase D Modules
  registerSupportRoutes(registrar, { clock });
  registerFollowUpRoutes(registrar, { clock });
  registerDashboardRoutes(registrar, { clock });
  registerExportRoutes(registrar, { clock });
  registerAIAssistRoutes(registrar, { clock, llmGateway: deps.llmGateway });

  // 404 fallback
  app.use((req: Request, res: Response) => {
    res.status(404).json(formatError('NOT_FOUND', `Route ${req.method} ${req.path} not found`, req.requestId));
  });

  // Global error handler (MOD-05 uniform error envelope)
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json(formatError(err.code, err.message, req.requestId, err.details));
      return;
    }
    logger.error('Unhandled server error', {
      requestId: req.requestId,
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json(formatError('INTERNAL_ERROR', 'An unexpected error occurred', req.requestId));
  });

  return { app, routeRegistry };
}

export function createApp(deps: AppDependencies = {}): Express {
  return createAppWithRegistry(deps).app;
}
