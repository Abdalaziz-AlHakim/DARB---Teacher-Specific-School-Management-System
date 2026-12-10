import { z } from 'zod';
import { CaseStatusSchema, IsoDateSchema, PositiveIntSchema, RuleKeySchema } from './common.js';

export const FlagsQuerySchema = z
  .object({
    sectionId: PositiveIntSchema.optional(),
    ruleKey: RuleKeySchema.optional(),
    includeDismissed: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => v === 'true'),
  })
  .strict();

export const FlagDetailParamsSchema = z.object({
  studentId: PositiveIntSchema,
  sectionId: PositiveIntSchema,
  ruleKey: RuleKeySchema,
});

export const CreateFlagDismissalSchema = z
  .object({
    studentId: PositiveIntSchema,
    sectionId: PositiveIntSchema,
    ruleKey: RuleKeySchema,
    observedAtDismissal: z.coerce.number().nonnegative(),
    suppressUntil: IsoDateSchema.nullable().optional(),
    reason: z.string().trim().min(5, 'Dismissal reason must be at least 5 characters').max(500),
  })
  .strict();
export type CreateFlagDismissalInput = z.infer<typeof CreateFlagDismissalSchema>;

export const BulkFlagDismissalSchema = z
  .object({
    flags: z
      .array(
        z
          .object({
            studentId: PositiveIntSchema,
            sectionId: PositiveIntSchema,
            ruleKey: RuleKeySchema,
            observedAtDismissal: z.coerce.number().nonnegative(),
          })
          .strict(),
      )
      .min(1, 'Select at least one flag to dismiss')
      .max(50, 'Cannot bulk-dismiss more than 50 flags at once'),
    suppressUntil: IsoDateSchema.nullable().optional(),
    reason: z.string().trim().min(5, 'Dismissal reason must be at least 5 characters').max(500),
  })
  .strict();
export type BulkFlagDismissalInput = z.infer<typeof BulkFlagDismissalSchema>;

export const UpdateRuleSettingSchema = z
  .object({
    ruleKey: RuleKeySchema,
    departmentId: PositiveIntSchema.nullable().optional(),
    enabled: z.boolean(),
    params: z.record(z.string(), z.number().positive()),
  })
  .strict();
export type UpdateRuleSettingInput = z.infer<typeof UpdateRuleSettingSchema>;

export const CreateCaseSchema = z
  .object({
    studentId: PositiveIntSchema,
    sectionId: PositiveIntSchema,
    source: z.enum(['flag', 'manual']).default('flag'),
    ruleKey: RuleKeySchema.nullable().optional(),
    ownerId: PositiveIntSchema.optional(),
    reason: z.string().trim().min(5, 'Reason must be at least 5 characters').max(500),
    nextAction: z.string().trim().max(500).nullable().optional(),
    nextActionDue: IsoDateSchema.nullable().optional(),
  })
  .strict();
export type CreateCaseInput = z.infer<typeof CreateCaseSchema>;

export const ListCasesQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
    status: CaseStatusSchema.optional(),
    sectionId: PositiveIntSchema.optional(),
    studentId: PositiveIntSchema.optional(),
    ownerId: PositiveIntSchema.optional(),
    overdueOnly: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => v === 'true'),
  })
  .strict();
export type ListCasesQuery = z.infer<typeof ListCasesQuerySchema>;

export const UpdateCaseSchema = z
  .object({
    status: CaseStatusSchema.optional(),
    ownerId: PositiveIntSchema.optional(),
    nextAction: z.string().trim().max(500).nullable().optional(),
    nextActionDue: IsoDateSchema.nullable().optional(),
    resolutionNote: z.string().trim().max(2000).nullable().optional(),
    expectedVersion: z.coerce.number().int().positive().optional(),
  })
  .strict();
export type UpdateCaseInput = z.infer<typeof UpdateCaseSchema>;

export const DraftActionPlanSchema = z
  .object({
    studentId: PositiveIntSchema,
    sectionId: PositiveIntSchema,
    ruleKey: RuleKeySchema,
    contextNote: z.string().trim().max(400).optional(),
  })
  .strict();

export const TranslateFilterSchema = z
  .object({
    query: z.string().trim().min(2).max(300),
  })
  .strict();

export const DisciplinaryActionSchema = z
  .object({
    action: z.enum(['REMOVE_FROM_SECTION', 'EXPEL_FROM_SCHOOL']),
    sectionId: PositiveIntSchema.optional(),
    reason: z
      .string()
      .trim()
      .min(15, 'Formal disciplinary justification must be at least 15 characters')
      .max(1000),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.action === 'REMOVE_FROM_SECTION' && !val.sectionId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['sectionId'],
        message: 'sectionId is required when removing a student from a class section',
      });
    }
  });
export type DisciplinaryActionInput = z.infer<typeof DisciplinaryActionSchema>;
