import type { RouteRegistrar } from '../../http/middleware.js';
import { validate } from '../../http/middleware.js';
import { formatSuccess } from '../../kernel/errors.js';
import { DraftActionPlanSchema, TranslateFilterSchema } from '../../kernel/schemas/support.js';
import type { Clock } from '../../kernel/clock.js';
import type { LLMGateway } from './llmGateway.js';
import { AIAssistService } from './aiAssistService.js';

export function registerAIAssistRoutes(
  registrar: RouteRegistrar,
  deps: { clock: Clock; llmGateway?: LLMGateway },
): void {
  const aiService = new AIAssistService(deps.llmGateway, deps.clock);

  registrar.register({
    method: 'POST',
    path: '/api/ai/draft-action-plan',
    roles: ['head_teacher', 'teacher'],
    middlewares: [validate({ body: DraftActionPlanSchema })],
    handler: async (req, res) => {
      const result = await aiService.draftActionPlan(req.user!, req.body);
      res.status(200).json(formatSuccess(result));
    },
  });

  registrar.register({
    method: 'POST',
    path: '/api/ai/translate-filter',
    roles: ['head_teacher', 'teacher'],
    middlewares: [validate({ body: TranslateFilterSchema })],
    handler: async (req, res) => {
      const result = await aiService.translateFilter(req.body.query);
      res.status(200).json(formatSuccess(result));
    },
  });
}
