import { z } from 'zod';
import { PositiveIntSchema, IsoDateSchema } from './common.js';

export const CreateDepartmentSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    headUserId: PositiveIntSchema.nullable().optional(),
  })
  .strict();

export const UpdateDepartmentSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    headUserId: PositiveIntSchema.nullable().optional(),
  })
  .strict();

export const CreateSubjectSchema = z
  .object({
    departmentId: PositiveIntSchema,
    name: z.string().trim().min(2).max(120),
    code: z.string().trim().min(2).max(32),
  })
  .strict();

export const UpdateSubjectSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    code: z.string().trim().min(2).max(32).optional(),
  })
  .strict();

export const CreateSectionSchema = z
  .object({
    subjectId: PositiveIntSchema,
    teacherId: PositiveIntSchema,
    label: z.string().trim().min(1).max(64),
    capacity: z.coerce.number().int().min(1).max(30).default(30),
  })
  .strict();

export const UpdateSectionSchema = z
  .object({
    teacherId: PositiveIntSchema.optional(),
    label: z.string().trim().min(1).max(64).optional(),
    capacity: z.coerce.number().int().min(1).max(30).optional(),
  })
  .strict();

export const CreateTimetableSlotSchema = z
  .object({
    weekday: z.coerce.number().int().min(0).max(4),
    periodNo: z.coerce.number().int().min(1).max(8),
  })
  .strict();

export const CreateEnrollmentSchema = z
  .object({
    studentId: PositiveIntSchema,
    startDate: IsoDateSchema.optional(),
  })
  .strict();
