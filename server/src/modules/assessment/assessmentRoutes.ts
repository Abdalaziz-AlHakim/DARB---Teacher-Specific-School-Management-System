import { z } from 'zod';
import type { RouteRegistrar } from '../../http/middleware.js';
import { validate } from '../../http/middleware.js';
import { formatSuccess } from '../../kernel/errors.js';
import { PositiveIntSchema } from '../../kernel/schemas/common.js';
import { CreateAssessmentSchema, BatchScoresPutSchema } from '../../kernel/schemas/assessment.js';
import type { Clock } from '../../kernel/clock.js';
import { AssessmentService } from './assessmentService.js';

const IdParamSchema = z.object({ id: PositiveIntSchema });
const SectionAssessmentParamSchema = z.object({
  sectionId: PositiveIntSchema,
  assessmentId: PositiveIntSchema,
});

export function registerAssessmentRoutes(registrar: RouteRegistrar, deps: { clock: Clock }): void {
  const assessmentService = new AssessmentService(deps.clock);

  registrar.register({
    method: 'GET',
    path: '/api/sections/:id/assessments',
    roles: ['admin', 'head_teacher', 'teacher'],
    middlewares: [validate({ params: IdParamSchema })],
    handler: async (req, res) => {
      const items = await assessmentService.listSectionAssessments(req.user!, Number(req.params.id));
      res.status(200).json(formatSuccess(items));
    },
  });

  registrar.register({
    method: 'GET',
    path: '/api/assessments/:id/scores',
    roles: ['admin', 'head_teacher', 'teacher'],
    middlewares: [validate({ params: IdParamSchema })],
    handler: async (req, res) => {
      const data = await assessmentService.getAssessmentScores(req.user!, Number(req.params.id));
      res.status(200).json(formatSuccess(data));
    },
  });

  registrar.register({
    method: 'POST',
    path: '/api/sections/:id/assessments',
    roles: ['teacher'],
    middlewares: [validate({ params: IdParamSchema, body: CreateAssessmentSchema })],
    handler: async (req, res) => {
      const created = await assessmentService.createAssessment(
        req.user!,
        Number(req.params.id),
        req.body,
        req.requestId,
      );
      res.status(201).json(formatSuccess(created));
    },
  });

  registrar.register({
    method: 'DELETE',
    path: '/api/assessments/:id',
    roles: ['teacher'],
    middlewares: [validate({ params: IdParamSchema })],
    handler: async (req, res) => {
      const result = await assessmentService.deleteDraftAssessment(
        req.user!,
        Number(req.params.id),
        req.requestId,
      );
      res.status(200).json(formatSuccess(result));
    },
  });

  registrar.register({
    method: 'PUT',
    path: '/api/assessments/:id/scores',
    roles: ['teacher'],
    middlewares: [validate({ params: IdParamSchema, body: BatchScoresPutSchema })],
    handler: async (req, res) => {
      const result = await assessmentService.saveBatchScores(
        req.user!,
        Number(req.params.id),
        req.body,
        req.requestId,
      );
      res.status(200).json(formatSuccess(result));
    },
  });

  registrar.register({
    method: 'GET',
    path: '/api/sections/:sectionId/assessments/:assessmentId/scores',
    roles: ['admin', 'head_teacher', 'teacher'],
    middlewares: [validate({ params: SectionAssessmentParamSchema })],
    handler: async (req, res) => {
      const data = await assessmentService.getAssessmentScores(
        req.user!,
        Number(req.params.assessmentId),
        Number(req.params.sectionId),
      );
      res.status(200).json(formatSuccess(data));
    },
  });

  registrar.register({
    method: 'PUT',
    path: '/api/sections/:sectionId/assessments/:assessmentId/scores',
    roles: ['teacher'],
    middlewares: [validate({ params: SectionAssessmentParamSchema, body: BatchScoresPutSchema })],
    handler: async (req, res) => {
      const result = await assessmentService.saveBatchScores(
        req.user!,
        Number(req.params.assessmentId),
        req.body,
        req.requestId,
        Number(req.params.sectionId),
      );
      res.status(200).json(formatSuccess(result));
    },
  });

  registrar.register({
    method: 'POST',
    path: '/api/assessments/:id/publish',
    roles: ['teacher'],
    middlewares: [validate({ params: IdParamSchema })],
    handler: async (req, res) => {
      const result = await assessmentService.publishAssessment(
        req.user!,
        Number(req.params.id),
        req.requestId,
      );
      res.status(200).json(formatSuccess(result));
    },
  });
}
