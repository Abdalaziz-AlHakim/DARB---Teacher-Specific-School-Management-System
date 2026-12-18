import { z } from 'zod';
import { RoleSchema, UserStatusSchema, PositiveIntSchema, IsoDateSchema } from './common.js';

export const LoginSchema = z
  .object({
    username: z.string().trim().min(1, 'Username is required').max(64),
    password: z.string().min(1, 'Password is required').max(128),
  })
  .strict();
export type LoginInput = z.infer<typeof LoginSchema>;

export const CreateUserSchema = z
  .object({
    username: z
      .string()
      .trim()
      .min(3)
      .max(64)
      .regex(/^[a-zA-Z0-9._-]+$/, 'Username may contain letters, numbers, ., _, -'),
    displayName: z.string().trim().min(2).max(120),
    temporaryPassword: z.string().min(8, 'Temporary password must be at least 8 characters').max(128).optional(),
    password: z.string().min(8, 'Password must be at least 8 characters').max(128).optional(),
    role: RoleSchema,
    departmentId: PositiveIntSchema.optional(),
    assignAsDepartmentHead: z.boolean().optional().default(false),
    studentCode: z.string().trim().min(3).max(32).optional(),
    sectionIds: z.array(PositiveIntSchema).max(12).optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (!val.temporaryPassword && !val.password) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['temporaryPassword'],
        message: 'temporaryPassword is required (min 8 characters)',
      });
    }
    if ((val.role === 'teacher' || val.role === 'head_teacher') && !val.departmentId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['departmentId'],
        message: 'departmentId is required for teachers and head teachers',
      });
    }
    if (val.role === 'student' && !val.studentCode) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['studentCode'],
        message: 'studentCode is required for students',
      });
    }
  });
export type CreateUserInput = z.infer<typeof CreateUserSchema>;

export const UpdateUserSchema = z
  .object({
    displayName: z.string().trim().min(2).max(120).optional(),
    status: UserStatusSchema.optional(),
    departmentId: PositiveIntSchema.optional(),
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .strict();
export type UpdateUserInput = z.infer<typeof UpdateUserSchema>;

export const AdminResetPasswordSchema = z
  .object({
    newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
    mustChangePassword: z.boolean().default(false),
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .strict();
export type AdminResetPasswordInput = z.infer<typeof AdminResetPasswordSchema>;

export const ListUsersQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(25),
    role: RoleSchema.optional(),
    status: UserStatusSchema.optional(),
    search: z.string().trim().max(100).optional(),
    q: z.string().trim().max(100).optional(),
    sort: z.enum(['newest', 'id_asc', 'username']).optional().default('newest'),
  })
  .strict();

export const AuditLogsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
    actorId: PositiveIntSchema.optional(),
    entityType: z.string().trim().max(64).optional(),
    action: z.string().trim().max(80).optional(),
    from: IsoDateSchema.optional(),
    to: IsoDateSchema.optional(),
  })
  .strict();

export const PasswordResetRequestSchema = z
  .object({
    username: z.string().trim().min(2, 'Username is required').max(64),
    verificationNote: z.string().trim().min(3, 'Please provide a verification note (e.g. student code or phone)').max(500),
  })
  .strict();
export type PasswordResetRequestInput = z.infer<typeof PasswordResetRequestSchema>;

export const CompletePasswordResetRequestSchema = z
  .object({
    temporaryPassword: z.string().min(8, 'Temporary password must be at least 8 characters').max(128).optional(),
    action: z.enum(['Completed', 'Rejected']).default('Completed'),
    reason: z.string().trim().max(500).optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.action === 'Completed' && !val.temporaryPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['temporaryPassword'],
        message: 'temporaryPassword is required when completing a reset request',
      });
    }
  });
export type CompletePasswordResetRequestInput = z.infer<typeof CompletePasswordResetRequestSchema>;

export const SecurityQuestionsPayloadSchema = z
  .object({
    mcqQuestion: z.string().trim().min(5, 'MCQ question must be at least 5 characters').max(255),
    mcqOptions: z
      .array(z.string().trim().min(1, 'Option cannot be empty').max(120))
      .length(4, 'Exactly 4 MCQ options are required'),
    mcqAnswer: z.string().trim().min(1, 'Select the correct MCQ option').max(120),
    tfQuestion: z.string().trim().min(5, 'True/False statement must be at least 5 characters').max(255),
    tfAnswer: z.enum(['true', 'false']),
  })
  .strict()
  .superRefine((val, ctx) => {
    const normalizedOpts = val.mcqOptions.map((o) => o.trim().toLowerCase());
    if (!normalizedOpts.includes(val.mcqAnswer.trim().toLowerCase())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['mcqAnswer'],
        message: 'MCQ answer must match one of the 4 provided options',
      });
    }
  });
export type SecurityQuestionsPayload = z.infer<typeof SecurityQuestionsPayloadSchema>;

export const UpdateSecurityQuestionsSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required').max(128),
    mcqQuestion: z.string().trim().min(5).max(255),
    mcqOptions: z.array(z.string().trim().min(1).max(120)).length(4),
    mcqAnswer: z.string().trim().min(1).max(120),
    tfQuestion: z.string().trim().min(5).max(255),
    tfAnswer: z.enum(['true', 'false']),
  })
  .strict()
  .superRefine((val, ctx) => {
    const normalizedOpts = val.mcqOptions.map((o) => o.trim().toLowerCase());
    if (!normalizedOpts.includes(val.mcqAnswer.trim().toLowerCase())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['mcqAnswer'],
        message: 'MCQ answer must match one of the 4 provided options',
      });
    }
  });
export type UpdateSecurityQuestionsInput = z.infer<typeof UpdateSecurityQuestionsSchema>;

export const PasswordResetLookupSchema = z
  .object({
    username: z.string().trim().min(2, 'Username is required').max(64),
    studentCode: z.string().trim().max(32).optional(),
  })
  .strict();
export type PasswordResetLookupInput = z.infer<typeof PasswordResetLookupSchema>;

export const PasswordResetVerifySchema = z
  .object({
    username: z.string().trim().min(2, 'Username is required').max(64),
    studentCode: z.string().trim().max(32).optional(),
    mcqAnswer: z.string().trim().min(1, 'Please select an answer for Question 1').max(120),
    tfAnswer: z.enum(['true', 'false']),
  })
  .strict();
export type PasswordResetVerifyInput = z.infer<typeof PasswordResetVerifySchema>;

export const CompleteFirstLoginPasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current temporary password is required').max(128),
    newPassword: z.string().min(8, 'New private password must be at least 8 characters').max(128),
    securityQuestions: SecurityQuestionsPayloadSchema.optional(),
  })
  .strict();
export type CompleteFirstLoginPasswordInput = z.infer<typeof CompleteFirstLoginPasswordSchema>;

export const AdminHandoverSchema = z
  .object({
    currentPassword: z.string().min(1, 'Your current password is required').max(128),
    successorUsername: z
      .string()
      .trim()
      .min(3)
      .max(64)
      .regex(/^[a-zA-Z0-9._-]+$/, 'Username may contain letters, numbers, ., _, -'),
    successorDisplayName: z.string().trim().min(2).max(120),
    temporaryPassword: z.string().min(8, 'Temporary password must be at least 8 characters').max(128),
    confirmRetire: z.literal(true, {
      errorMap: () => ({ message: 'You must confirm that your current Admin account will be permanently retired' }),
    }),
  })
  .strict();
export type AdminHandoverInput = z.infer<typeof AdminHandoverSchema>;

export const ResetRequestsQuerySchema = z
  .object({
    status: z.enum(['Pending', 'Completed', 'Rejected']).optional(),
    q: z.string().trim().max(100).optional(),
  })
  .strict();

export const WeekTimetableQuerySchema = z
  .object({
    weekStart: IsoDateSchema.optional(),
  })
  .strict();
