import { z } from 'zod';

export const RoleSchema = z.enum(['admin', 'head_teacher', 'teacher', 'student']);
export type Role = z.infer<typeof RoleSchema>;

export const UserStatusSchema = z.enum(['active', 'disabled', 'retired']);
export type UserStatus = z.infer<typeof UserStatusSchema>;

export const AttendanceStatusSchema = z.enum(['Present', 'Absent', 'Late', 'Excused']);
export type AttendanceStatus = z.infer<typeof AttendanceStatusSchema>;

export const CaseStatusSchema = z.enum(['Open', 'InProgress', 'Closed', 'Cancelled']);
export type CaseStatus = z.infer<typeof CaseStatusSchema>;

export const RuleKeySchema = z.enum(['absence_threshold', 'low_score', 'progress_decline']);
export type RuleKey = z.infer<typeof RuleKeySchema>;

export const TrendDirectionSchema = z.enum(['Improving', 'Steady', 'Needs Attention']);
export type TrendDirection = z.infer<typeof TrendDirectionSchema>;

export const PositiveIntSchema = z.coerce.number().int().positive();

export const IsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date format');

export const PaginationQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export const HealthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  database: z.enum(['connected', 'disconnected']),
  latencyMs: z.number().nonnegative(),
  timestamp: z.string(),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
