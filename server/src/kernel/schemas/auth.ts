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
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
    role: RoleSchema.optional(),
    status: UserStatusSchema.optional(),
    search: z.string().trim().max(100).optional(),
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

export const CompleteFirstLoginPasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current temporary password is required').max(128),
    newPassword: z.string().min(8, 'New private password must be at least 8 characters').max(128),
  })
  .strict();
export type CompleteFirstLoginPasswordInput = z.infer<typeof CompleteFirstLoginPasswordSchema>;

export const ResetRequestsQuerySchema = z
  .object({
    status: z.enum(['Pending', 'Completed', 'Rejected']).optional(),
  })
  .strict();

export const WeekTimetableQuerySchema = z
  .object({
    weekStart: IsoDateSchema.optional(),
  })
  .strict();
