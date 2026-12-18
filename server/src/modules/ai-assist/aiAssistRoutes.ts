import type { Request, Response, NextFunction } from 'express';
import type { RouteRegistrar } from '../../http/middleware.js';
import { validate } from '../../http/middleware.js';
import { Errors, formatSuccess } from '../../kernel/errors.js';
import { DraftActionPlanSchema, TranslateFilterSchema } from '../../kernel/schemas/support.js';
import type { Clock } from '../../kernel/clock.js';
import type { LLMGateway } from './llmGateway.js';
import { AIAssistService } from './aiAssistService.js';

const AI_RATE_LIMIT_MAX = 20;
const AI_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

export function createAiRateLimiter(clock: Clock, maxRequests = AI_RATE_LIMIT_MAX) {
  const buckets = new Map<number, number[]>();

  return (req: Request, _res: Response, next: NextFunction): void => {
    const actorId = req.user?.userId;
    if (!actorId) {
      next();
      return;
    }
    const nowMs = clock.now().getTime();
    const windowStart = nowMs - AI_RATE_LIMIT_WINDOW_MS;
    const recent = (buckets.get(actorId) ?? []).filter((ts) => ts >= windowStart);

    if (recent.length >= maxRequests) {
      next(
        Errors.tooManyRequests(
          `AI Assist rate limit exceeded (max ${maxRequests} requests per 15 minutes). Please wait before retrying.`,
        ),
      );
      return;
    }
    recent.push(nowMs);
    buckets.set(actorId, recent);
    next();
  };
}

export function registerAIAssistRoutes(
  registrar: RouteRegistrar,
  deps: { clock: Clock; llmGateway?: LLMGateway },
): void {
  const aiService = new AIAssistService(deps.llmGateway, deps.clock);
  const aiRateLimit = createAiRateLimiter(deps.clock);

  registrar.register({
    method: 'POST',
    path: '/api/ai/draft-action-plan',
    roles: ['head_teacher', 'teacher'],
    middlewares: [aiRateLimit, validate({ body: DraftActionPlanSchema })],
    handler: async (req, res) => {
      const result = await aiService.draftActionPlan(req.user!, req.body);
      res.status(200).json(formatSuccess(result));
    },
  });

  registrar.register({
    method: 'POST',
    path: '/api/ai/translate-filter',
    roles: ['head_teacher', 'teacher'],
    middlewares: [aiRateLimit, validate({ body: TranslateFilterSchema })],
    handler: async (req, res) => {
      const result = await aiService.translateFilter(req.body.query);
      res.status(200).json(formatSuccess(result));
    },
  });

  registrar.register({
    method: 'POST',
    path: '/api/ai/trend-digest',
    roles: ['admin', 'head_teacher', 'teacher'],
    middlewares: [aiRateLimit],
    handler: async (req, res) => {
      const result = await aiService.summarizeFlaggedTrends(req.user!);
      res.status(200).json(formatSuccess(result));
    },
  });
}
