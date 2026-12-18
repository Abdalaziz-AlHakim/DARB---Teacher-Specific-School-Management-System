import bcrypt from 'bcrypt';
import seedrandom from 'seedrandom';
import { getDb, closeDb } from '../kernel/db.js';
import { logger } from '../kernel/logger.js';

const SEED_KEY = 'darb-seed-v2';
const FIXED_TIMESTAMP = '2026-03-19 08:00:00';
const FIXED_BCRYPT_SALT = '$2b$10$DarbSeedFixedSalt2026u';
const DEMO_PASSWORD = 'Darb@2026!';

function addDaysISO(baseISO: string, deltaDays: number): string {
  const d = new Date(`${baseISO}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

/** JS getUTCDay(): Sun=0..Thu=4, Fri=5, Sat=6 */
function weekdayOfISO(isoDate: string): number {
  return new Date(`${isoDate}T00:00:00Z`).getUTCDay();
}

async function seed(): Promise<void> {
  const startedAt = Date.now();
  const db = getDb();
  const rng = seedrandom(SEED_KEY);
  const passwordHash = bcrypt.hashSync(DEMO_PASSWORD, FIXED_BCRYPT_SALT);

  const tablesToClear = [
    'password_reset_attempts',
    'password_reset_requests',
    'user_security_questions',
    'audit_logs',
    'login_attempts',
    'sessions',
    'follow_up_cases',
    'flag_dismissals',
    'support_rule_settings',
    'scores',
    'assessments',
    'attendance_records',
    'attendance_sessions',
    'enrollments',
    'timetable_slots',
    'class_sections',
    'subjects',
    'student_profiles',
    'staff_profiles',
    'departments',
    'users',
  ];

  await db.raw('SET FOREIGN_KEY_CHECKS = 0');
  try {
    for (const table of tablesToClear) {
      await db.raw(`TRUNCATE TABLE ${table}`);
    }
  } finally {
    await db.raw('SET FOREIGN_KEY_CHECKS = 1');
  }

  // 1. Users
  // Keep IDs 1..136 stable for existing tests; add 3 extra heads (137..139) + 6 extra teachers (140..145)
  const users: Array<{
    id: number;
    username: string;
    display_name: string;
    password_hash: string;
    role: 'admin' | 'head_teacher' | 'teacher' | 'student';
    status: 'active';
    must_change_password: boolean;
    created_at: string;
    updated_at: string;
  }> = [];

  users.push({
    id: 1,
    username: 'admin',
    display_name: 'Nadia Mansour (School Admin)',
    password_hash: passwordHash,
    role: 'admin',
    status: 'active',
    must_change_password: false,
    created_at: FIXED_TIMESTAMP,
    updated_at: FIXED_TIMESTAMP,
  });

  const headSpecs = [
    { id: 2, username: 'head_math', display_name: 'Dr. Tarek Abdelrahman', deptId: 1 },
    { id: 3, username: 'head_science', display_name: 'Dr. Salma El-Shenawy', deptId: 2 },
    { id: 4, username: 'head_lang', display_name: 'Dr. Hisham Darwish', deptId: 3 },
    { id: 137, username: 'head_english', display_name: 'Dr. Yasmin Khalil', deptId: 4 },
    { id: 138, username: 'head_cs', display_name: 'Dr. Bassem Nassar', deptId: 5 },
    { id: 139, username: 'head_social', display_name: 'Dr. Rana Farouk', deptId: 6 },
  ];

  for (const h of headSpecs) {
    users.push({
      id: h.id,
      username: h.username,
      display_name: h.display_name,
      password_hash: passwordHash,
      role: 'head_teacher',
      status: 'active',
      must_change_password: false,
      created_at: FIXED_TIMESTAMP,
      updated_at: FIXED_TIMESTAMP,
    });
  }

  const coreTeacherSpecs = [
    { id: 5, username: 'teacher_01', display_name: 'Karim El-Shenawy', deptId: 1 },
    { id: 6, username: 'teacher_02', display_name: 'Mona Abdelrahman', deptId: 1 },
    { id: 7, username: 'teacher_03', display_name: 'Youssef Mansour', deptId: 1 },
    { id: 8, username: 'teacher_04', display_name: 'Dina Darwish', deptId: 1 },
    { id: 9, username: 'teacher_05', display_name: 'Omar Farouk', deptId: 2 },
    { id: 10, username: 'teacher_06', display_name: 'Nourhan Salem', deptId: 2 },
    { id: 11, username: 'teacher_07', display_name: 'Hussam El-Din', deptId: 2 },
    { id: 12, username: 'teacher_08', display_name: 'Habiba Khalil', deptId: 2 },
    { id: 13, username: 'teacher_09', display_name: 'Mostafa Salem', deptId: 3 },
    { id: 14, username: 'teacher_10', display_name: 'Farah Nassar', deptId: 3 },
    { id: 15, username: 'teacher_11', display_name: 'Adel Kamal', deptId: 3 },
    { id: 16, username: 'teacher_12', display_name: 'Sara Hassan', deptId: 3 },
    { id: 140, username: 'teacher_13', display_name: 'Rami Darwish', deptId: 4 },
    { id: 141, username: 'teacher_14', display_name: 'Aya Kamal', deptId: 4 },
    { id: 142, username: 'teacher_15', display_name: 'Ziad Hassan', deptId: 5 },
    { id: 143, username: 'teacher_16', display_name: 'Mariam Mansour', deptId: 5 },
    { id: 144, username: 'teacher_17', display_name: 'Tarek Fathy', deptId: 6 },
    { id: 145, username: 'teacher_18', display_name: 'Laila Tawfik', deptId: 6 },
    { id: 146, username: 'teacher_19', display_name: 'Nabil Mansour', deptId: 6 },
  ];

  for (const t of coreTeacherSpecs) {
    users.push({
      id: t.id,
      username: t.username,
      display_name: t.display_name,
      password_hash: passwordHash,
      role: 'teacher',
      status: 'active',
      must_change_password: false,
      created_at: FIXED_TIMESTAMP,
      updated_at: FIXED_TIMESTAMP,
    });
  }

  // Varied authentic Egyptian/Arabic student names (zero repeated "El-Masry")
  const firstNames = [
    'Tarek', 'Salma', 'Youssef', 'Mariam', 'Karim', 'Nourhan', 'Omar', 'Farah', 'Hussam', 'Habiba',
    'Mostafa', 'Yasmin', 'Ziad', 'Dina', 'Rami', 'Rana', 'Adel', 'Sara', 'Bassem', 'Aya',
  ];
  const lastNames = [
    'Abdelrahman', 'Mansour', 'El-Shenawy', 'Farouk', 'El-Din', 'Salem',
    'Hassan', 'Darwish', 'Nassar', 'Khalil', 'Kamal', 'Fathy', 'Tawfik', 'Shaker',
  ];

  const studentSpecs = Array.from({ length: 120 }, (_, idx) => {
    const id = 17 + idx;
    const first = firstNames[idx % firstNames.length];
    const last = lastNames[(Math.floor(idx / 3) + idx * 5) % lastNames.length];
    return {
      id,
      username: `student_${String(idx + 1).padStart(3, '0')}`,
      display_name: `${first} ${last}`,
      student_code: `STU-2026-${String(idx + 1).padStart(3, '0')}`,
    };
  });

  for (const s of studentSpecs) {
    users.push({
      id: s.id,
      username: s.username,
      display_name: s.display_name,
      password_hash: passwordHash,
      role: 'student',
      status: 'active',
      must_change_password: false,
      created_at: FIXED_TIMESTAMP,
      updated_at: FIXED_TIMESTAMP,
    });
  }

  await db('users').insert(users);

  // 2. Departments (6 realistic academic departments)
  await db('departments').insert([
    { id: 1, name: 'Mathematics', head_user_id: 2, created_at: FIXED_TIMESTAMP },
    { id: 2, name: 'Physics & Sciences', head_user_id: 3, created_at: FIXED_TIMESTAMP },
    { id: 3, name: 'Literature & Composition', head_user_id: 4, created_at: FIXED_TIMESTAMP },
    { id: 4, name: 'English Language', head_user_id: 137, created_at: FIXED_TIMESTAMP },
    { id: 5, name: 'Computer & IT Studies', head_user_id: 138, created_at: FIXED_TIMESTAMP },
    { id: 6, name: 'Social Studies & History', head_user_id: 139, created_at: FIXED_TIMESTAMP },
  ]);

  // 3. Staff Profiles
  await db('staff_profiles').insert([
    ...headSpecs.map((h) => ({ user_id: h.id, department_id: h.deptId, created_at: FIXED_TIMESTAMP })),
    ...coreTeacherSpecs.map((t) => ({ user_id: t.id, department_id: t.deptId, created_at: FIXED_TIMESTAMP })),
  ]);

  // 4. Student Profiles
  await db('student_profiles').insert(
    studentSpecs.map((s) => ({
      user_id: s.id,
      student_code: s.student_code,
      created_at: FIXED_TIMESTAMP,
    })),
  );

  // 4b. Default Security Questions for all seeded demo accounts (deterministic hashes)
  const defaultMcqHash = bcrypt.hashSync('cairo', FIXED_BCRYPT_SALT);
  const defaultTfHash = bcrypt.hashSync('true', FIXED_BCRYPT_SALT);
  const defaultMcqOptions = JSON.stringify(['Cairo', 'Alexandria', 'Giza', 'Luxor']);
  await db('user_security_questions').insert(
    users.map((u) => ({
      user_id: u.id,
      mcq_question: 'Which city is your primary DARB school campus located in?',
      mcq_options: defaultMcqOptions,
      mcq_answer_hash: defaultMcqHash,
      tf_question: 'The regular DARB school week runs from Sunday through Thursday.',
      tf_answer_hash: defaultTfHash,
      updated_at: FIXED_TIMESTAMP,
    })),
  );

  // 5. Subjects (12 subjects across 6 departments)
  const subjects = [
    { id: 1, department_id: 1, name: 'Algebra & Calculus', code: 'MATH-101', created_at: FIXED_TIMESTAMP },
    { id: 2, department_id: 1, name: 'Applied Geometry', code: 'MATH-102', created_at: FIXED_TIMESTAMP },
    { id: 3, department_id: 2, name: 'Mechanics & Physics', code: 'PHYS-101', created_at: FIXED_TIMESTAMP },
    { id: 4, department_id: 2, name: 'General Chemistry', code: 'CHEM-102', created_at: FIXED_TIMESTAMP },
    { id: 5, department_id: 3, name: 'Rhetoric & World Literature', code: 'LIT-101', created_at: FIXED_TIMESTAMP },
    { id: 6, department_id: 3, name: 'Advanced Grammar & Style', code: 'LIT-102', created_at: FIXED_TIMESTAMP },
    { id: 7, department_id: 4, name: 'English Composition', code: 'ENG-101', created_at: FIXED_TIMESTAMP },
    { id: 8, department_id: 4, name: 'Academic Reading', code: 'ENG-102', created_at: FIXED_TIMESTAMP },
    { id: 9, department_id: 5, name: 'Programming & Algorithms', code: 'CS-101', created_at: FIXED_TIMESTAMP },
    { id: 10, department_id: 5, name: 'Web Systems & Databases', code: 'CS-102', created_at: FIXED_TIMESTAMP },
    { id: 11, department_id: 6, name: 'Modern World History', code: 'SOC-101', created_at: FIXED_TIMESTAMP },
    { id: 12, department_id: 6, name: 'Geography & Civics', code: 'SOC-102', created_at: FIXED_TIMESTAMP },
  ];
  await db('subjects').insert(subjects);

  // 6. Class Sections (24 realistic sections with varied grade tracks & room labels)
  const sectionLabels = [
    'Grade 10 - A',
    'Grade 10 - B',
    'Grade 11 - Science',
    'Grade 11 - Arts',
    'Grade 12 - A',
    'Grade 12 - B',
  ];
  const roomPool = [
    'Room 103', 'Room 108', 'Room 201', 'Room 208', 'Hall B-12', 'Room 114',
    'Physics Lab 204', 'Chem Lab 206', 'Science Hall 210', 'Lab 202', 'Room 215', 'Lab 209',
    'Room 105', 'Room 112', 'Hall A-04', 'Room 118', 'Room 120', 'Room 122',
    'Language Lab 302', 'Room 305', 'Computer Lab 301', 'CS Studio 304', 'Hall C-08', 'Room 312',
  ];

  const sections: Array<{
    id: number;
    subject_id: number;
    teacher_id: number;
    label: string;
    capacity: number;
    room_label: string;
    created_at: string;
  }> = [];

  let sectionId = 1;
  // Depts 1..3 -> 6 sections each (IDs 1..18)
  for (let deptId = 1; deptId <= 3; deptId++) {
    const deptSubjects = subjects.filter((s) => s.department_id === deptId);
    const deptTeachers = coreTeacherSpecs.filter((t) => t.deptId === deptId);
    for (let sIdx = 0; sIdx < deptSubjects.length; sIdx++) {
      const subj = deptSubjects[sIdx];
      for (let group = 0; group < 3; group++) {
        const teacher = deptTeachers[(sIdx * 3 + group) % deptTeachers.length];
        const nextId = sectionId++;
        sections.push({
          id: nextId,
          subject_id: subj.id,
          teacher_id: teacher.id,
          label: sectionLabels[sIdx * 3 + group],
          capacity: nextId === 3 || nextId === 8 ? 20 : 30,
          room_label: roomPool[nextId - 1],
          created_at: FIXED_TIMESTAMP,
        });
      }
    }
  }
  // Depts 4..6 -> 2 sections each (IDs 19..24)
  for (let deptId = 4; deptId <= 6; deptId++) {
    const deptSubjects = subjects.filter((s) => s.department_id === deptId);
    const deptTeachers = coreTeacherSpecs.filter((t) => t.deptId === deptId);
    for (let sIdx = 0; sIdx < deptSubjects.length; sIdx++) {
      const subj = deptSubjects[sIdx];
      const teacher = deptTeachers[sIdx % deptTeachers.length];
      const nextId = sectionId++;
      sections.push({
        id: nextId,
        subject_id: subj.id,
        teacher_id: teacher.id,
        label: sectionLabels[sIdx],
        capacity: 30,
        room_label: roomPool[nextId - 1],
        created_at: FIXED_TIMESTAMP,
      });
    }
  }
  await db('class_sections').insert(sections);

  // 7. Enrollments: 6 cohorts of 20 students enrolled in Math (1..6), Science (7..12), Arabic (13..18), plus 1 extra elective (19..24)
  const enrollments: Array<{
    section_id: number;
    student_id: number;
    start_date: string;
    end_date: null;
  }> = [];

  for (let cohort = 0; cohort < 6; cohort++) {
    const cohortStudents = studentSpecs.slice(cohort * 20, (cohort + 1) * 20);
    const cohortSections = [cohort + 1, 6 + cohort + 1, 12 + cohort + 1, 18 + cohort + 1];
    for (const secId of cohortSections) {
      for (const stu of cohortStudents) {
        enrollments.push({
          section_id: secId,
          student_id: stu.id,
          start_date: '2026-01-25',
          end_date: null,
        });
      }
    }
  }
  await db('enrollments').insert(enrollments);

  // 8. Timetable Slots (Sun=0..Thu=4, periods 1..8; section 1 guaranteed Sun period 1; zero teacher/section clashes)
  const timetableSlots: Array<{
    id: number;
    section_id: number;
    teacher_id: number;
    weekday: number;
    period_no: number;
  }> = [];

  const teacherOccupied = new Set<string>();
  let slotId = 1;
  const weekdaySets = [
    [0, 2, 4], // Sun, Tue, Thu
    [1, 3, 4], // Mon, Wed, Thu
    [0, 1, 3], // Sun, Mon, Wed
  ];

  for (const sec of sections) {
    if (sec.id === 24) continue; // Leave 1 section unscheduled for realistic Admin Timetable Health
    const days = weekdaySets[(sec.id - 1) % weekdaySets.length];
    for (const weekday of days) {
      let periodNo = ((sec.id - 1) % 8) + 1;
      while (teacherOccupied.has(`${sec.teacher_id}:${weekday}:${periodNo}`)) {
        periodNo = (periodNo % 8) + 1;
      }
      teacherOccupied.add(`${sec.teacher_id}:${weekday}:${periodNo}`);
      timetableSlots.push({
        id: slotId++,
        section_id: sec.id,
        teacher_id: sec.teacher_id,
        weekday,
        period_no: periodNo,
      });
    }
  }
  await db('timetable_slots').insert(timetableSlots);

  // 9. 7 Full School Weeks of Attendance (49 days: 2026-01-30 through 2026-03-19)
  // Week-by-week realistic attendance profile so trend charts show authentic multi-point variation
  const weeklyAbsenceBias = [0.09, 0.075, 0.085, 0.06, 0.055, 0.07, 0.048];
  const attendanceSessions: Array<{
    id: number;
    section_id: number;
    session_date: string;
    period_no: number;
    version: number;
    created_at: string;
    updated_at: string;
  }> = [];

  const attendanceRecords: Array<{
    session_id: number;
    student_id: number;
    section_id: number;
    status: 'Present' | 'Absent' | 'Late' | 'Excused';
    updated_by: number;
    updated_at: string;
  }> = [];

  const enrollmentsBySection = new Map<number, number[]>();
  for (const e of enrollments) {
    const list = enrollmentsBySection.get(e.section_id) ?? [];
    list.push(e.student_id);
    enrollmentsBySection.set(e.section_id, list);
  }

  let attSessionId = 1;
  const startDateISO = '2026-01-30';
  for (let dayOffset = 0; dayOffset < 49; dayOffset++) {
    const dateISO = addDaysISO(startDateISO, dayOffset);
    const wd = weekdayOfISO(dateISO);
    if (wd > 4) continue; // Fri/Sat weekend

    const weekIdx = Math.min(6, Math.floor(dayOffset / 7));
    const baseAbsentProb = weeklyAbsenceBias[weekIdx];

    // Seed all slots on last 14 days, and 1 slot per section per week on earlier 5 weeks (keeps seed < 3s while giving full 7-week trajectory!)
    const daySlots = timetableSlots.filter(
      (s) => s.weekday === wd && (dayOffset >= 35 || s.weekday <= 1),
    );

    for (const slot of daySlots) {
      const currentSessionId = attSessionId++;
      attendanceSessions.push({
        id: currentSessionId,
        section_id: slot.section_id,
        session_date: dateISO,
        period_no: slot.period_no,
        version: 1,
        created_at: FIXED_TIMESTAMP,
        updated_at: FIXED_TIMESTAMP,
      });

      const students = enrollmentsBySection.get(slot.section_id) ?? [];
      for (const studentId of students) {
        const r = rng();
        let status: 'Present' | 'Absent' | 'Late' | 'Excused' = 'Present';
        if (studentId % 15 === 0) {
          status = r < 0.48 ? 'Absent' : r < 0.65 ? 'Late' : 'Present';
        } else if (studentId % 12 === 0) {
          status = r < 0.45 ? 'Late' : r < 0.52 ? 'Absent' : 'Present';
        } else {
          if (r < baseAbsentProb) status = 'Absent';
          else if (r < baseAbsentProb + 0.05) status = 'Late';
          else if (r < baseAbsentProb + 0.08) status = 'Excused';
        }

        attendanceRecords.push({
          session_id: currentSessionId,
          student_id: studentId,
          section_id: slot.section_id,
          status,
          updated_by: slot.teacher_id,
          updated_at: FIXED_TIMESTAMP,
        });
      }
    }
  }

  await db('attendance_sessions').insert(attendanceSessions);
  for (let i = 0; i < attendanceRecords.length; i += 1000) {
    await db('attendance_records').insert(attendanceRecords.slice(i, i + 1000));
  }

  // 10. Multi-Week Assessments (3 published across weeks 2, 4, 7 + 1 draft per section) & Scores
  const assessments: Array<{
    id: number;
    section_id: number;
    title: string;
    assessment_date: string;
    start_date: string;
    due_date: string;
    max_score: number;
    published_at: string | null;
    version: number;
    created_by: number;
    created_at: string;
    updated_at: string;
  }> = [];

  const scores: Array<{
    assessment_id: number;
    student_id: number;
    section_id: number;
    value: number;
    updated_by: number;
    updated_at: string;
  }> = [];

  let assessmentId = 1;
  for (const sec of sections) {
    const q1Id = assessmentId++;
    const q2Id = assessmentId++;
    const q3Id = assessmentId++;
    const draftId = assessmentId++;

    assessments.push(
      {
        id: q1Id,
        section_id: sec.id,
        title: 'Quiz 1 — Core Foundations',
        assessment_date: '2026-02-10',
        start_date: '2026-02-08',
        due_date: '2026-02-14',
        max_score: 20,
        published_at: FIXED_TIMESTAMP,
        version: 1,
        created_by: sec.teacher_id,
        created_at: FIXED_TIMESTAMP,
        updated_at: FIXED_TIMESTAMP,
      },
      {
        id: q2Id,
        section_id: sec.id,
        title: 'Unit 2 — Applied Practice',
        assessment_date: '2026-02-26',
        start_date: '2026-02-24',
        due_date: '2026-03-02',
        max_score: 30,
        published_at: FIXED_TIMESTAMP,
        version: 1,
        created_by: sec.teacher_id,
        created_at: FIXED_TIMESTAMP,
        updated_at: FIXED_TIMESTAMP,
      },
      {
        id: q3Id,
        section_id: sec.id,
        title: 'Midterm Checkpoint Exam',
        assessment_date: '2026-03-17',
        start_date: '2026-03-15',
        due_date: '2026-03-22',
        max_score: 50,
        published_at: FIXED_TIMESTAMP,
        version: 1,
        created_by: sec.teacher_id,
        created_at: FIXED_TIMESTAMP,
        updated_at: FIXED_TIMESTAMP,
      },
      {
        id: draftId,
        section_id: sec.id,
        title: 'Project Milestone (Draft)',
        assessment_date: '2026-03-25',
        start_date: '2026-03-25',
        due_date: '2026-04-01',
        max_score: 25,
        published_at: null,
        version: 1,
        created_by: sec.teacher_id,
        created_at: FIXED_TIMESTAMP,
        updated_at: FIXED_TIMESTAMP,
      },
    );

    const students = enrollmentsBySection.get(sec.id) ?? [];
    for (const studentId of students) {
      let q1Pct = 0.62 + rng() * 0.35;
      let q2Pct = 0.64 + rng() * 0.34;
      let q3Pct = 0.66 + rng() * 0.33;

      if (studentId % 14 === 0) {
        q1Pct = 0.36 + rng() * 0.12;
        q2Pct = 0.34 + rng() * 0.12;
        q3Pct = 0.32 + rng() * 0.14;
      } else if (studentId % 19 === 0) {
        q1Pct = 0.88 + rng() * 0.08;
        q2Pct = 0.72 + rng() * 0.08;
        q3Pct = 0.50 + rng() * 0.08;
      }

      scores.push(
        {
          assessment_id: q1Id,
          student_id: studentId,
          section_id: sec.id,
          value: Number((q1Pct * 20).toFixed(2)),
          updated_by: sec.teacher_id,
          updated_at: FIXED_TIMESTAMP,
        },
        {
          assessment_id: q2Id,
          student_id: studentId,
          section_id: sec.id,
          value: Number((q2Pct * 30).toFixed(2)),
          updated_by: sec.teacher_id,
          updated_at: FIXED_TIMESTAMP,
        },
        {
          assessment_id: q3Id,
          student_id: studentId,
          section_id: sec.id,
          value: Number((q3Pct * 50).toFixed(2)),
          updated_by: sec.teacher_id,
          updated_at: FIXED_TIMESTAMP,
        },
      );
    }
  }

  await db('assessments').insert(assessments);
  for (let i = 0; i < scores.length; i += 1000) {
    await db('scores').insert(scores.slice(i, i + 1000));
  }

  // 11. Global Support Rule Settings
  await db('support_rule_settings').insert([
    {
      id: 1,
      rule_key: 'absence_threshold',
      department_id: null,
      enabled: true,
      params: JSON.stringify({ windowDays: 14, minAbsences: 3 }),
      updated_by: 1,
      updated_at: FIXED_TIMESTAMP,
    },
    {
      id: 2,
      rule_key: 'low_score',
      department_id: null,
      enabled: true,
      params: JSON.stringify({ thresholdPercent: 50, minAssessments: 2 }),
      updated_by: 1,
      updated_at: FIXED_TIMESTAMP,
    },
    {
      id: 3,
      rule_key: 'progress_decline',
      department_id: null,
      enabled: true,
      params: JSON.stringify({ minDropPercent: 15, minAssessments: 2 }),
      updated_by: 1,
      updated_at: FIXED_TIMESTAMP,
    },
  ]);

  const elapsedMs = Date.now() - startedAt;
  logger.info('Deterministic seed completed', {
    elapsedMs,
    counts: {
      users: users.length,
      departments: 6,
      subjects: subjects.length,
      sections: sections.length,
      enrollments: enrollments.length,
      timetableSlots: timetableSlots.length,
      attendanceSessions: attendanceSessions.length,
      attendanceRecords: attendanceRecords.length,
      assessments: assessments.length,
      scores: scores.length,
    },
  });
}

seed()
  .then(() => closeDb())
  .catch(async (err) => {
    logger.error('Seed failed', { error: err instanceof Error ? err.message : String(err) });
    await closeDb();
    process.exit(1);
  });
