import { getDb } from '../../kernel/db.js';
import { withTransaction } from '../../kernel/txManager.js';
import { Errors } from '../../kernel/errors.js';
import { defaultClock, type Clock } from '../../kernel/clock.js';
import { AccessPolicy, type AuthActor } from '../access/index.js';
import { AuditService } from '../audit/index.js';

export class AcademicService {
  private readonly audit: AuditService;

  constructor(private readonly clock: Clock = defaultClock) {
    this.audit = new AuditService(clock);
  }

  // ---------------- DEPARTMENTS ----------------
  async listDepartments(actor: AuthActor) {
    const db = getDb();
    const scope = AccessPolicy.scopeFor(actor);
    const qb = db('departments as d')
      .leftJoin('users as u', 'd.head_user_id', 'u.id')
      .select(
        'd.id',
        'd.name',
        'd.head_user_id as headUserId',
        'u.display_name as headDisplayName',
        'd.created_at as createdAt',
      )
      .orderBy('d.id', 'asc');

    if (scope.kind === 'department' || scope.kind === 'teacher') {
      qb.where('d.id', scope.departmentId);
    }

    const rows = await qb;
    return rows.map((r) => ({
      ...r,
      id: Number(r.id),
      headUserId: r.headUserId !== null && r.headUserId !== undefined ? Number(r.headUserId) : null,
    }));
  }

  async createDepartment(actorId: number, input: { name: string; headUserId?: number | null }, requestId: string) {
    return withTransaction(async (tx) => {
      const dup = await tx('departments').where({ name: input.name }).first();
      if (dup) {
        throw Errors.conflict('DEPARTMENT_EXISTS', `Department '${input.name}' already exists`, [
          { field: 'name', message: 'Department name already exists' },
        ]);
      }

      if (input.headUserId) {
        const head = await tx('users').where({ id: input.headUserId, role: 'head_teacher', status: 'active' }).first();
        if (!head) {
          throw Errors.validation('headUserId must reference an active head_teacher', [
            { field: 'headUserId', message: 'Active head_teacher not found' },
          ]);
        }
      }

      const [id] = await tx('departments').insert({
        name: input.name,
        head_user_id: input.headUserId ?? null,
        created_at: this.clock.now(),
      });

      await this.audit.record(tx, {
        actorId,
        action: 'ACADEMIC_CREATE_DEPARTMENT',
        entityType: 'department',
        entityId: Number(id),
        newValue: { name: input.name, headUserId: input.headUserId ?? null },
        requestId,
      });

      return { id: Number(id), name: input.name, headUserId: input.headUserId ?? null };
    });
  }

  async updateDepartment(
    actorId: number,
    deptId: number,
    input: { name?: string; headUserId?: number | null },
    requestId: string,
  ) {
    return withTransaction(async (tx) => {
      const existing = await tx('departments').where({ id: deptId }).forUpdate().first();
      if (!existing) throw Errors.notFound('Department not found');

      if (input.headUserId) {
        const head = await tx('users').where({ id: input.headUserId, role: 'head_teacher', status: 'active' }).first();
        if (!head) {
          throw Errors.validation('headUserId must reference an active head_teacher', [
            { field: 'headUserId', message: 'Active head_teacher not found' },
          ]);
        }
      }

      const updates: Record<string, unknown> = {};
      if (input.name !== undefined) updates.name = input.name;
      if (input.headUserId !== undefined) updates.head_user_id = input.headUserId;

      if (Object.keys(updates).length > 0) {
        await tx('departments').where({ id: deptId }).update(updates);
      }

      await this.audit.record(tx, {
        actorId,
        action: 'ACADEMIC_UPDATE_DEPARTMENT',
        entityType: 'department',
        entityId: deptId,
        oldValue: { name: existing.name, headUserId: existing.head_user_id },
        newValue: updates,
        requestId,
      });

      return {
        id: deptId,
        name: input.name ?? existing.name,
        headUserId: input.headUserId !== undefined ? input.headUserId : existing.head_user_id,
      };
    });
  }

  // ---------------- SUBJECTS ----------------
  async listSubjects(actor: AuthActor) {
    const db = getDb();
    const scope = AccessPolicy.scopeFor(actor);
    const qb = db('subjects as subj')
      .join('departments as d', 'subj.department_id', 'd.id')
      .select(
        'subj.id',
        'subj.department_id as departmentId',
        'd.name as departmentName',
        'subj.name',
        'subj.code',
      )
      .orderBy('subj.id', 'asc');

    AccessPolicy.applySubjectScope(qb, scope);
    const rows = await qb;
    return rows.map((r) => ({ ...r, id: Number(r.id), departmentId: Number(r.departmentId) }));
  }

  async createSubject(
    actorId: number,
    input: { departmentId: number; name: string; code: string },
    requestId: string,
  ) {
    return withTransaction(async (tx) => {
      const dept = await tx('departments').where({ id: input.departmentId }).first();
      if (!dept) {
        throw Errors.validation('Department does not exist', [
          { field: 'departmentId', message: 'Department not found' },
        ]);
      }

      const dupCode = await tx('subjects').where({ code: input.code }).first();
      if (dupCode) {
        throw Errors.conflict('SUBJECT_CODE_EXISTS', `Subject code '${input.code}' already exists`, [
          { field: 'code', message: 'Subject code already exists' },
        ]);
      }

      const [id] = await tx('subjects').insert({
        department_id: input.departmentId,
        name: input.name,
        code: input.code,
        created_at: this.clock.now(),
      });

      await this.audit.record(tx, {
        actorId,
        action: 'ACADEMIC_CREATE_SUBJECT',
        entityType: 'subject',
        entityId: Number(id),
        newValue: input,
        requestId,
      });

      return { id: Number(id), ...input };
    });
  }

  // ---------------- CLASS SECTIONS ----------------
  async listSections(actor: AuthActor) {
    const db = getDb();
    const scope = AccessPolicy.scopeFor(actor);
    const qb = db('class_sections as cs')
      .join('subjects as subj', 'cs.subject_id', 'subj.id')
      .join('departments as d', 'subj.department_id', 'd.id')
      .join('users as t', 'cs.teacher_id', 't.id')
      .leftJoin('enrollments as e', 'cs.id', 'e.section_id')
      .select(
        'cs.id',
        'cs.label',
        'cs.capacity',
        'cs.subject_id as subjectId',
        'subj.name as subjectName',
        'subj.code as subjectCode',
        'subj.department_id as departmentId',
        'd.name as departmentName',
        'cs.teacher_id as teacherId',
        't.display_name as teacherName',
      )
      .count('e.student_id as enrolledCount')
      .groupBy(
        'cs.id',
        'cs.label',
        'cs.capacity',
        'cs.subject_id',
        'subj.name',
        'subj.code',
        'subj.department_id',
        'd.name',
        'cs.teacher_id',
        't.display_name',
      )
      .orderBy('cs.id', 'asc');

    AccessPolicy.applySectionScope(qb, scope);
    const rows = await qb;
    return rows.map((r) => ({
      ...r,
      id: Number(r.id),
      subjectId: Number(r.subjectId),
      departmentId: Number(r.departmentId),
      teacherId: Number(r.teacherId),
      capacity: Number(r.capacity),
      enrolledCount: Number(r.enrolledCount),
    }));
  }

  /**
   * Returns a single section ONLY if it is within the actor's SQL scope (DD-06).
   * Out-of-scope sections return HTTP 404 (not 403) to prevent resource enumeration.
   */
  async getSectionById(actor: AuthActor, sectionId: number) {
    const db = getDb();
    const scope = AccessPolicy.scopeFor(actor);
    const qb = db('class_sections as cs')
      .join('subjects as subj', 'cs.subject_id', 'subj.id')
      .join('departments as d', 'subj.department_id', 'd.id')
      .join('users as t', 'cs.teacher_id', 't.id')
      .select(
        'cs.id',
        'cs.label',
        'cs.capacity',
        'cs.subject_id as subjectId',
        'subj.name as subjectName',
        'subj.code as subjectCode',
        'subj.department_id as departmentId',
        'd.name as departmentName',
        'cs.teacher_id as teacherId',
        't.display_name as teacherName',
      )
      .where('cs.id', sectionId);

    AccessPolicy.applySectionScope(qb, scope);
    const row = await qb.first();
    if (!row) {
      throw Errors.notFound('Class section not found');
    }

    const [{ enrolledCount }] = await db('enrollments')
      .where({ section_id: sectionId })
      .count('* as enrolledCount');

    return {
      ...row,
      id: Number(row.id),
      subjectId: Number(row.subjectId),
      departmentId: Number(row.departmentId),
      teacherId: Number(row.teacherId),
      capacity: Number(row.capacity),
      enrolledCount: Number(enrolledCount),
    };
  }

  async createSection(
    actorId: number,
    input: { subjectId: number; teacherId: number; label: string; capacity: number },
    requestId: string,
  ) {
    return withTransaction(async (tx) => {
      const subject = await tx('subjects').where({ id: input.subjectId }).first();
      if (!subject) {
        throw Errors.validation('Subject does not exist', [
          { field: 'subjectId', message: 'Subject not found' },
        ]);
      }

      const teacher = await tx('staff_profiles as sp')
        .join('users as u', 'sp.user_id', 'u.id')
        .where({ 'sp.user_id': input.teacherId, 'u.role': 'teacher', 'u.status': 'active' })
        .select('sp.department_id as departmentId')
        .first();

      if (!teacher) {
        throw Errors.validation('Active teacher not found', [
          { field: 'teacherId', message: 'Active teacher not found' },
        ]);
      }

      if (Number(teacher.departmentId) !== Number(subject.department_id)) {
        throw Errors.validation('Teacher must belong to the same department as the subject', [
          { field: 'teacherId', message: 'Teacher department does not match subject department' },
        ]);
      }

      const dup = await tx('class_sections')
        .where({ subject_id: input.subjectId, label: input.label })
        .first();
      if (dup) {
        throw Errors.conflict('SECTION_EXISTS', 'A section with this subject and label already exists');
      }

      const [id] = await tx('class_sections').insert({
        subject_id: input.subjectId,
        teacher_id: input.teacherId,
        label: input.label,
        capacity: input.capacity,
        created_at: this.clock.now(),
      });

      await this.audit.record(tx, {
        actorId,
        action: 'ACADEMIC_CREATE_SECTION',
        entityType: 'class_section',
        entityId: Number(id),
        newValue: input,
        requestId,
      });

      return { id: Number(id), ...input };
    });
  }

  // ---------------- TIMETABLE SLOTS ----------------
  async listTimetable(actor: AuthActor, sectionId: number) {
    await this.getSectionById(actor, sectionId); // enforces SQL scope -> 404 if out of scope
    const db = getDb();
    const rows = await db('timetable_slots')
      .where({ section_id: sectionId })
      .select('id', 'section_id as sectionId', 'teacher_id as teacherId', 'weekday', 'period_no as periodNo')
      .orderBy('weekday', 'asc')
      .orderBy('period_no', 'asc');
    return rows.map((r) => ({
      id: Number(r.id),
      sectionId: Number(r.sectionId),
      teacherId: Number(r.teacherId),
      weekday: Number(r.weekday),
      periodNo: Number(r.periodNo),
    }));
  }

  async addTimetableSlot(
    actorId: number,
    sectionId: number,
    input: { weekday: number; periodNo: number },
    requestId: string,
  ) {
    return withTransaction(async (tx) => {
      const section = await tx('class_sections').where({ id: sectionId }).forUpdate().first();
      if (!section) throw Errors.notFound('Class section not found');

      const teacherId = Number(section.teacher_id);

      // Check section clash
      const sectionClash = await tx('timetable_slots')
        .where({ section_id: sectionId, weekday: input.weekday, period_no: input.periodNo })
        .first();
      if (sectionClash) {
        throw Errors.conflict('TIMETABLE_CLASH', 'Section already has a class scheduled in this slot');
      }

      // Check teacher clash
      const teacherClash = await tx('timetable_slots')
        .where({ teacher_id: teacherId, weekday: input.weekday, period_no: input.periodNo })
        .first();
      if (teacherClash) {
        throw Errors.conflict('TIMETABLE_CLASH', 'Teacher is already scheduled in another section during this slot');
      }

      // Check enrolled student clash across other sections
      const studentClash = await tx('enrollments as e1')
        .join('enrollments as e2', 'e1.student_id', 'e2.student_id')
        .join('timetable_slots as ts', 'e2.section_id', 'ts.section_id')
        .where('e1.section_id', sectionId)
        .andWhereNot('e2.section_id', sectionId)
        .andWhere({ 'ts.weekday': input.weekday, 'ts.period_no': input.periodNo })
        .first();
      if (studentClash) {
        throw Errors.conflict(
          'TIMETABLE_CLASH',
          'One or more enrolled students already have another class during this slot',
        );
      }

      const [id] = await tx('timetable_slots').insert({
        section_id: sectionId,
        teacher_id: teacherId,
        weekday: input.weekday,
        period_no: input.periodNo,
      });

      await this.audit.record(tx, {
        actorId,
        action: 'ACADEMIC_ADD_TIMETABLE_SLOT',
        entityType: 'timetable_slot',
        entityId: Number(id),
        newValue: { sectionId, teacherId, weekday: input.weekday, periodNo: input.periodNo },
        requestId,
      });

      return { id: Number(id), sectionId, teacherId, weekday: input.weekday, periodNo: input.periodNo };
    });
  }

  async deleteTimetableSlot(actorId: number, slotId: number, requestId: string) {
    return withTransaction(async (tx) => {
      const slot = await tx('timetable_slots').where({ id: slotId }).forUpdate().first();
      if (!slot) throw Errors.notFound('Timetable slot not found');

      await tx('timetable_slots').where({ id: slotId }).delete();

      await this.audit.record(tx, {
        actorId,
        action: 'ACADEMIC_DELETE_TIMETABLE_SLOT',
        entityType: 'timetable_slot',
        entityId: slotId,
        oldValue: {
          sectionId: Number(slot.section_id),
          teacherId: Number(slot.teacher_id),
          weekday: Number(slot.weekday),
          periodNo: Number(slot.period_no),
        },
        requestId,
      });

      return { deleted: true, id: slotId };
    });
  }

  // ---------------- ENROLLMENTS (FOR UPDATE <= 30 cap) ----------------
  async listEnrollments(actor: AuthActor, sectionId: number) {
    await this.getSectionById(actor, sectionId); // enforces SQL scope -> 404 if out of scope
    const db = getDb();
    const rows = await db('enrollments as e')
      .join('users as u', 'e.student_id', 'u.id')
      .join('student_profiles as sp', 'e.student_id', 'sp.user_id')
      .where('e.section_id', sectionId)
      .select(
        'e.section_id as sectionId',
        'e.student_id as studentId',
        'sp.student_code as studentCode',
        'u.display_name as displayName',
        'u.username',
        'e.start_date as startDate',
        'e.end_date as endDate',
      )
      .orderBy('sp.student_code', 'asc');

    return rows.map((r) => ({
      ...r,
      sectionId: Number(r.sectionId),
      studentId: Number(r.studentId),
    }));
  }

  async enrollStudent(
    actorId: number,
    sectionId: number,
    input: { studentId: number; startDate?: string },
    requestId: string,
  ) {
    return withTransaction(async (tx) => {
      // Lock section row FOR UPDATE so concurrent enrollments cannot exceed capacity (max 30)
      const section = await tx('class_sections').where({ id: sectionId }).forUpdate().first();
      if (!section) throw Errors.notFound('Class section not found');

      const student = await tx('student_profiles as sp')
        .join('users as u', 'sp.user_id', 'u.id')
        .where({ 'sp.user_id': input.studentId, 'u.status': 'active' })
        .first();
      if (!student) {
        throw Errors.validation('Active student not found', [
          { field: 'studentId', message: 'Active student not found' },
        ]);
      }

      const existing = await tx('enrollments')
        .where({ section_id: sectionId, student_id: input.studentId })
        .first();
      if (existing) {
        throw Errors.conflict('ALREADY_ENROLLED', 'Student is already enrolled in this section');
      }

      const [{ currentCount }] = await tx('enrollments')
        .where({ section_id: sectionId })
        .count('* as currentCount');

      const capacity = Math.min(30, Number(section.capacity));
      if (Number(currentCount) >= capacity) {
        throw Errors.conflict(
          'SECTION_CAPACITY_FULL',
          `Section has reached its maximum capacity of ${capacity} students`,
        );
      }

      // Check timetable clash for this student against existing sections
      const clash = await tx('timetable_slots as target_ts')
        .join('timetable_slots as other_ts', function () {
          this.on('target_ts.weekday', '=', 'other_ts.weekday').andOn('target_ts.period_no', '=', 'other_ts.period_no');
        })
        .join('enrollments as e', 'other_ts.section_id', 'e.section_id')
        .where('target_ts.section_id', sectionId)
        .andWhere('e.student_id', input.studentId)
        .first();
      if (clash) {
        throw Errors.conflict(
          'TIMETABLE_CLASH',
          'Enrolling this student would create a timetable clash with another enrolled section',
        );
      }

      const startDate = input.startDate ?? this.clock.todayISO();
      await tx('enrollments').insert({
        section_id: sectionId,
        student_id: input.studentId,
        start_date: startDate,
        end_date: null,
      });

      await this.audit.record(tx, {
        actorId,
        action: 'ACADEMIC_ENROLL_STUDENT',
        entityType: 'enrollment',
        entityId: sectionId,
        newValue: { sectionId, studentId: input.studentId, startDate },
        requestId,
      });

      return { sectionId, studentId: input.studentId, startDate };
    });
  }

  async unenrollStudent(actorId: number, sectionId: number, studentId: number, requestId: string) {
    return withTransaction(async (tx) => {
      const existing = await tx('enrollments')
        .where({ section_id: sectionId, student_id: studentId })
        .forUpdate()
        .first();
      if (!existing) throw Errors.notFound('Enrollment not found');

      try {
        await tx('enrollments').where({ section_id: sectionId, student_id: studentId }).delete();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('foreign key constraint')) {
          throw Errors.conflict(
            'ENROLLMENT_HAS_RECORDS',
            'Cannot remove enrollment because attendance or score records already exist',
          );
        }
        throw err;
      }

      await this.audit.record(tx, {
        actorId,
        action: 'ACADEMIC_UNENROLL_STUDENT',
        entityType: 'enrollment',
        entityId: sectionId,
        oldValue: { sectionId, studentId },
        requestId,
      });

      return { removed: true, sectionId, studentId };
    });
  }

  // ---------------- WEEKLY TIMETABLE (SUN-THU x PERIODS 1-8) ----------------
  async getWeeklyTimetable(actor: AuthActor, weekStartParam?: string) {
    const db = getDb();
    const scope = AccessPolicy.scopeFor(actor);
    const todayISO = this.clock.todayISO();

    const baseISO = weekStartParam ?? todayISO;
    const baseDate = new Date(`${baseISO}T00:00:00Z`);
    const dayOfWeek = baseDate.getUTCDay(); // Sun=0..Sat=6
    // Snap to Sunday of the school week (if Friday=5 or Saturday=6, snap to the upcoming or current Sunday? Subtract dayOfWeek gives Sunday of that week)
    const sunday = new Date(baseDate.getTime() - dayOfWeek * 24 * 60 * 60 * 1000);

    const addDays = (d: Date, delta: number) => {
      const next = new Date(d.getTime() + delta * 24 * 60 * 60 * 1000);
      return next.toISOString().slice(0, 10);
    };

    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
    const days = dayNames.map((name, weekday) => {
      const date = addDays(sunday, weekday);
      return {
        weekday,
        dayName: name,
        date,
        isToday: date === todayISO,
      };
    });

    const weekStart = days[0].date;
    const weekEnd = days[4].date;

    const slotQb = db('timetable_slots as ts')
      .join('class_sections as cs', 'ts.section_id', 'cs.id')
      .join('subjects as subj', 'cs.subject_id', 'subj.id')
      .join('departments as d', 'subj.department_id', 'd.id')
      .join('users as t', 'cs.teacher_id', 't.id')
      .leftJoin('enrollments as e', 'cs.id', 'e.section_id')
      .select(
        'ts.id as slotId',
        'ts.weekday',
        'ts.period_no as periodNo',
        'cs.id as sectionId',
        'cs.label as sectionLabel',
        'cs.room_label as roomLabel',
        'subj.name as subjectName',
        'subj.code as subjectCode',
        'd.name as departmentName',
        't.display_name as teacherName',
      )
      .countDistinct('e.student_id as enrolledCount')
      .groupBy(
        'ts.id',
        'ts.weekday',
        'ts.period_no',
        'cs.id',
        'cs.label',
        'cs.room_label',
        'subj.name',
        'subj.code',
        'd.name',
        't.display_name',
      )
      .orderBy('ts.weekday', 'asc')
      .orderBy('ts.period_no', 'asc');

    AccessPolicy.applySectionScope(slotQb, scope);
    const slotRows = await slotQb;

    const sectionIds = Array.from(new Set(slotRows.map((r) => Number(r.sectionId))));
    const recordedSet = new Set<string>();
    if (sectionIds.length > 0 && actor.role !== 'student') {
      const sessions = await db('attendance_sessions')
        .whereIn('section_id', sectionIds)
        .andWhere('session_date', '>=', weekStart)
        .andWhere('session_date', '<=', weekEnd)
        .select('section_id as sectionId', 'session_date as date', 'period_no as periodNo');
      for (const s of sessions) {
        recordedSet.add(`${s.sectionId}:${String(s.date)}:${s.periodNo}`);
      }
    }

    const todayMs = new Date(`${todayISO}T00:00:00Z`).getTime();

    const slots = slotRows.map((r) => {
      const weekday = Number(r.weekday);
      const periodNo = Number(r.periodNo);
      const sectionId = Number(r.sectionId);
      const date = days[weekday]?.date ?? weekStart;

      let attendanceStatus: 'Finished' | 'Unlogged' | 'Unrecorded' | 'Pending' | 'Upcoming' | undefined;
      let attendanceSubLabel: string | undefined;
      if (actor.role !== 'student') {
        if (recordedSet.has(`${sectionId}:${date}:${periodNo}`)) {
          attendanceStatus = 'Finished';
          attendanceSubLabel = 'Recorded';
        } else if (date < todayISO) {
          const daysOld = Math.floor(
            (todayMs - new Date(`${date}T00:00:00Z`).getTime()) / (24 * 60 * 60 * 1000),
          );
          if (daysOld <= 7) {
            attendanceStatus = 'Unlogged';
            attendanceSubLabel = 'Needs Log';
          } else {
            attendanceStatus = 'Unrecorded';
            attendanceSubLabel = 'Closed';
          }
        } else if (date === todayISO) {
          attendanceStatus = 'Pending';
          attendanceSubLabel = 'Today';
        } else {
          attendanceStatus = 'Upcoming';
          attendanceSubLabel = 'Upcoming';
        }
      }

      return {
        slotId: Number(r.slotId),
        weekday,
        date,
        periodNo,
        sectionId,
        sectionLabel: String(r.sectionLabel),
        roomLabel: r.roomLabel ? String(r.roomLabel) : `Room ${100 + sectionId}`,
        subjectName: String(r.subjectName),
        subjectCode: String(r.subjectCode),
        departmentName: String(r.departmentName),
        teacherName: String(r.teacherName),
        enrolledCount: Number(r.enrolledCount),
        ...(attendanceStatus ? { attendanceStatus, attendanceSubLabel } : {}),
      };
    });

    return {
      weekStart,
      weekEnd,
      today: todayISO,
      days,
      periods: [1, 2, 3, 4, 5, 6, 7, 8],
      slots,
    };
  }
}
