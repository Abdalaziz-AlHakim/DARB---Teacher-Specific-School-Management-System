import { z } from 'zod';
import type { RouteRegistrar } from '../../http/middleware.js';
import { validate } from '../../http/middleware.js';
import { formatSuccess } from '../../kernel/errors.js';
import { PositiveIntSchema } from '../../kernel/schemas/common.js';
import { WeekTimetableQuerySchema } from '../../kernel/schemas/auth.js';
import {
  CreateDepartmentSchema,
  UpdateDepartmentSchema,
  CreateSubjectSchema,
  CreateSectionSchema,
  CreateTimetableSlotSchema,
  CreateEnrollmentSchema,
} from '../../kernel/schemas/academic.js';
import type { Clock } from '../../kernel/clock.js';
import { AcademicService } from './academicService.js';

const IdParamSchema = z.object({ id: PositiveIntSchema });
const EnrollmentParamSchema = z.object({ id: PositiveIntSchema, studentId: PositiveIntSchema });

export function registerAcademicRoutes(registrar: RouteRegistrar, deps: { clock: Clock }): void {
  const academicService = new AcademicService(deps.clock);

  // Departments
  registrar.register({
    method: 'GET',
    path: '/api/departments',
    roles: ['admin', 'head_teacher', 'teacher'],
    handler: async (req, res) => {
      const items = await academicService.listDepartments(req.user!);
      res.status(200).json(formatSuccess(items));
    },
  });

  registrar.register({
    method: 'POST',
    path: '/api/departments',
    roles: ['admin'],
    middlewares: [validate({ body: CreateDepartmentSchema })],
    handler: async (req, res) => {
      const created = await academicService.createDepartment(req.user!.userId, req.body, req.requestId);
      res.status(201).json(formatSuccess(created));
    },
  });

  registrar.register({
    method: 'PATCH',
    path: '/api/departments/:id',
    roles: ['admin'],
    middlewares: [validate({ params: IdParamSchema, body: UpdateDepartmentSchema })],
    handler: async (req, res) => {
      const updated = await academicService.updateDepartment(
        req.user!.userId,
        Number(req.params.id),
        req.body,
        req.requestId,
      );
      res.status(200).json(formatSuccess(updated));
    },
  });

  // Subjects
  registrar.register({
    method: 'GET',
    path: '/api/subjects',
    roles: ['admin', 'head_teacher', 'teacher'],
    handler: async (req, res) => {
      const items = await academicService.listSubjects(req.user!);
      res.status(200).json(formatSuccess(items));
    },
  });

  registrar.register({
    method: 'POST',
    path: '/api/subjects',
    roles: ['admin'],
    middlewares: [validate({ body: CreateSubjectSchema })],
    handler: async (req, res) => {
      const created = await academicService.createSubject(req.user!.userId, req.body, req.requestId);
      res.status(201).json(formatSuccess(created));
    },
  });

  // Class Sections
  registrar.register({
    method: 'GET',
    path: '/api/sections',
    roles: ['admin', 'head_teacher', 'teacher'],
    handler: async (req, res) => {
      const items = await academicService.listSections(req.user!);
      res.status(200).json(formatSuccess(items));
    },
  });

  registrar.register({
    method: 'GET',
    path: '/api/sections/:id',
    roles: ['admin', 'head_teacher', 'teacher'],
    middlewares: [validate({ params: IdParamSchema })],
    handler: async (req, res) => {
      const section = await academicService.getSectionById(req.user!, Number(req.params.id));
      res.status(200).json(formatSuccess(section));
    },
  });

  registrar.register({
    method: 'POST',
    path: '/api/sections',
    roles: ['admin'],
    middlewares: [validate({ body: CreateSectionSchema })],
    handler: async (req, res) => {
      const created = await academicService.createSection(req.user!.userId, req.body, req.requestId);
      res.status(201).json(formatSuccess(created));
    },
  });

  // Timetable Slots
  registrar.register({
    method: 'GET',
    path: '/api/sections/:id/timetable',
    roles: ['admin', 'head_teacher', 'teacher'],
    middlewares: [validate({ params: IdParamSchema })],
    handler: async (req, res) => {
      const slots = await academicService.listTimetable(req.user!, Number(req.params.id));
      res.status(200).json(formatSuccess(slots));
    },
  });

  registrar.register({
    method: 'POST',
    path: '/api/sections/:id/timetable',
    roles: ['admin'],
    middlewares: [validate({ params: IdParamSchema, body: CreateTimetableSlotSchema })],
    handler: async (req, res) => {
      const slot = await academicService.addTimetableSlot(
        req.user!.userId,
        Number(req.params.id),
        req.body,
        req.requestId,
      );
      res.status(201).json(formatSuccess(slot));
    },
  });

  registrar.register({
    method: 'DELETE',
    path: '/api/timetable-slots/:id',
    roles: ['admin'],
    middlewares: [validate({ params: IdParamSchema })],
    handler: async (req, res) => {
      const result = await academicService.deleteTimetableSlot(
        req.user!.userId,
        Number(req.params.id),
        req.requestId,
      );
      res.status(200).json(formatSuccess(result));
    },
  });

  // Enrollments
  registrar.register({
    method: 'GET',
    path: '/api/sections/:id/enrollments',
    roles: ['admin', 'head_teacher', 'teacher'],
    middlewares: [validate({ params: IdParamSchema })],
    handler: async (req, res) => {
      const items = await academicService.listEnrollments(req.user!, Number(req.params.id));
      res.status(200).json(formatSuccess(items));
    },
  });

  registrar.register({
    method: 'POST',
    path: '/api/sections/:id/enrollments',
    roles: ['admin'],
    middlewares: [validate({ params: IdParamSchema, body: CreateEnrollmentSchema })],
    handler: async (req, res) => {
      const enrolled = await academicService.enrollStudent(
        req.user!.userId,
        Number(req.params.id),
        req.body,
        req.requestId,
      );
      res.status(201).json(formatSuccess(enrolled));
    },
  });

  registrar.register({
    method: 'DELETE',
    path: '/api/sections/:id/enrollments/:studentId',
    roles: ['admin'],
    middlewares: [validate({ params: EnrollmentParamSchema })],
    handler: async (req, res) => {
      const result = await academicService.unenrollStudent(
        req.user!.userId,
        Number(req.params.id),
        Number(req.params.studentId),
        req.requestId,
      );
      res.status(200).json(formatSuccess(result));
    },
  });

  // Weekly Timetable (Sun-Thu x Periods 1-8)
  registrar.register({
    method: 'GET',
    path: '/api/me/timetable/week',
    roles: ['student'],
    middlewares: [validate({ query: WeekTimetableQuerySchema })],
    handler: async (req, res) => {
      const weekStart = (req.query as { weekStart?: string }).weekStart;
      const data = await academicService.getWeeklyTimetable(req.user!, weekStart);
      res.status(200).json(formatSuccess(data));
    },
  });

  registrar.register({
    method: 'GET',
    path: '/api/timetable/week',
    roles: ['admin', 'head_teacher', 'teacher'],
    middlewares: [validate({ query: WeekTimetableQuerySchema })],
    handler: async (req, res) => {
      const weekStart = (req.query as { weekStart?: string }).weekStart;
      const data = await academicService.getWeeklyTimetable(req.user!, weekStart);
      res.status(200).json(formatSuccess(data));
    },
  });
}
