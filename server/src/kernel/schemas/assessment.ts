import { z } from 'zod';
import { IsoDateSchema, PositiveIntSchema } from './common.js';

export const CreateAssessmentSchema = z
  .object({
    title: z.string().trim().min(2, 'Title is required').max(160),
    assessmentDate: IsoDateSchema,
    maxScore: z.coerce.number().positive('Max score must be greater than 0').max(1000),
  })
  .strict();
export type CreateAssessmentInput = z.infer<typeof CreateAssessmentSchema>;

export const ScoreEntrySchema = z
  .object({
    studentId: PositiveIntSchema,
    value: z.coerce.number().min(0, 'Score cannot be negative'),
  })
  .strict();

export const BatchScoresPutSchema = z
  .object({
    expectedVersion: z.coerce.number().int().positive().optional(),
    reason: z.string().trim().min(5, 'Reason must be at least 5 characters').max(500).optional(),
    scores: z.array(ScoreEntrySchema).min(1, 'At least one score entry is required').max(30),
  })
  .strict();
export type BatchScoresPutInput = z.infer<typeof BatchScoresPutSchema>;

export const MeEmptyQuerySchema = z.object({}).strict();

export const MeAttendanceQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
    from: IsoDateSchema.optional(),
    to: IsoDateSchema.optional(),
  })
  .strict();

export const MeResultsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
    sectionId: PositiveIntSchema.optional(),
  })
  .strict();

export const UpdateStudentGoalsSchema = z
  .object({
    targetAttendancePct: z.coerce.number().min(50, 'Target attendance must be at least 50%').max(100, 'Target attendance cannot exceed 100%'),
    targetGradePct: z.coerce.number().min(50, 'Target grade must be at least 50%').max(100, 'Target grade cannot exceed 100%'),
  })
  .strict();
export type UpdateStudentGoalsInput = z.infer<typeof UpdateStudentGoalsSchema>;
