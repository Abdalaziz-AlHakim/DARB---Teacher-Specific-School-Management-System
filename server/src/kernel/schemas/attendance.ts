import { z } from 'zod';
import { AttendanceStatusSchema, IsoDateSchema, PositiveIntSchema } from './common.js';

export const AttendanceSessionParamsSchema = z.object({
  id: PositiveIntSchema,
  date: IsoDateSchema,
  period: z.coerce.number().int().min(1).max(8),
});

export const AttendanceRecordParamsSchema = AttendanceSessionParamsSchema.extend({
  studentId: PositiveIntSchema,
});

export const AttendanceEntrySchema = z
  .object({
    studentId: PositiveIntSchema,
    status: AttendanceStatusSchema,
  })
  .strict();

export const BulkAttendancePutSchema = z
  .object({
    expectedVersion: z.coerce.number().int().positive().optional(),
    entries: z
      .array(AttendanceEntrySchema)
      .min(1, 'At least one student entry is required')
      .max(30, 'Maximum 30 students per section'),
  })
  .strict();
export type BulkAttendancePutInput = z.infer<typeof BulkAttendancePutSchema>;

export const AttendanceCorrectionPatchSchema = z
  .object({
    status: AttendanceStatusSchema,
    reason: z.string().trim().min(5, 'Correction reason must be at least 5 characters').max(500),
  })
  .strict();
export type AttendanceCorrectionPatchInput = z.infer<typeof AttendanceCorrectionPatchSchema>;

export const AttendanceHistoryQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
    sectionId: PositiveIntSchema.optional(),
    studentId: PositiveIntSchema.optional(),
    status: AttendanceStatusSchema.optional(),
    from: IsoDateSchema.optional(),
    to: IsoDateSchema.optional(),
  })
  .strict();
export type AttendanceHistoryQuery = z.infer<typeof AttendanceHistoryQuerySchema>;
