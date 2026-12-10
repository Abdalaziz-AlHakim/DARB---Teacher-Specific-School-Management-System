import type { Knex } from 'knex';
import type { Role } from '../../kernel/schemas/common.js';
import { Errors } from '../../kernel/errors.js';

export interface AuthActor {
  userId: number;
  username: string;
  displayName: string;
  role: Role;
  sessionId: number;
  departmentId: number | null;
}

export type Scope =
  | { kind: 'admin' }
  | { kind: 'department'; departmentId: number }
  | { kind: 'teacher'; teacherId: number; departmentId: number }
  | { kind: 'student'; studentId: number };

/**
 * DD-06: Organizational Scope builder injected directly into SQL WHERE clauses.
 * Out-of-scope resources return HTTP 404; unauthorized roles return HTTP 403.
 */
export const AccessPolicy = {
  scopeFor(actor: AuthActor): Scope {
    switch (actor.role) {
      case 'admin':
        return { kind: 'admin' };
      case 'head_teacher':
        if (actor.departmentId === null) {
          throw Errors.forbidden('Head teacher has no assigned department');
        }
        return { kind: 'department', departmentId: actor.departmentId };
      case 'teacher':
        if (actor.departmentId === null) {
          throw Errors.forbidden('Teacher has no assigned department');
        }
        return { kind: 'teacher', teacherId: actor.userId, departmentId: actor.departmentId };
      case 'student':
        return { kind: 'student', studentId: actor.userId };
    }
  },

  /**
   * Applies organizational scope predicates to a query that already joins
   * `class_sections as cs` and `subjects as subj`.
   */
  applySectionScope(qb: Knex.QueryBuilder, scope: Scope): Knex.QueryBuilder {
    switch (scope.kind) {
      case 'admin':
        return qb;
      case 'department':
        return qb.where('subj.department_id', scope.departmentId);
      case 'teacher':
        return qb.where('cs.teacher_id', scope.teacherId);
      case 'student':
        return qb.whereExists(function () {
          this.select(1)
            .from('enrollments as enr_scope')
            .whereRaw('enr_scope.section_id = cs.id')
            .andWhere('enr_scope.student_id', scope.studentId);
        });
    }
  },

  /**
   * Applies organizational scope to a query on `subjects as subj`.
   */
  applySubjectScope(qb: Knex.QueryBuilder, scope: Scope): Knex.QueryBuilder {
    switch (scope.kind) {
      case 'admin':
        return qb;
      case 'department':
      case 'teacher':
        return qb.where('subj.department_id', scope.departmentId);
      case 'student':
        return qb.whereRaw('1 = 0');
    }
  },
};
