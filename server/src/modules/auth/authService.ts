import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { getConfig } from '../../kernel/config.js';
import { getDb } from '../../kernel/db.js';
import { withTransaction } from '../../kernel/txManager.js';
import { Errors } from '../../kernel/errors.js';
import { defaultClock, type Clock } from '../../kernel/clock.js';
import { defaultIdGenerator, type IdGenerator } from '../../kernel/idGenerator.js';
import type { Role } from '../../kernel/schemas/common.js';
import type {
  SecurityQuestionsPayload,
  UpdateSecurityQuestionsInput,
  PasswordResetVerifyInput,
} from '../../kernel/schemas/auth.js';
import { AuditService } from '../audit/index.js';
import type { AccessTokenPayload } from '../../http/middleware.js';

export const REFRESH_COOKIE_NAME = 'darb_refresh';

// Valid bcrypt hash used for constant-time comparison when username is unknown
const DUMMY_BCRYPT_HASH = '$2b$10$DarbSeedFixedSalt2026uN2hQ1jN2hQ1jN2hQ1jN2hQ1jN2hQ1jN';
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_WINDOW_MINUTES = 15;
const MAX_RESET_FAILED_ATTEMPTS = 3;
const RESET_LOCKOUT_WINDOW_MINUTES = 30;

function generateResetRequestCode(year: number): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `RST-${year}-${suffix}`;
}

export function hashRefreshToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export interface AuthUserView {
  id: number;
  username: string;
  displayName: string;
  role: Role;
  departmentId: number | null;
  departmentName: string | null;
  studentCode: string | null;
  mustChangePassword: boolean;
}

export class AuthService {
  private readonly audit: AuditService;

  constructor(
    private readonly clock: Clock = defaultClock,
    private readonly idGen: IdGenerator = defaultIdGenerator,
  ) {
    this.audit = new AuditService(clock);
  }

  private signAccessToken(user: AuthUserView, sessionId: number): string {
    const cfg = getConfig();
    const payload: AccessTokenPayload = {
      sub: String(user.id),
      role: user.role,
      sid: sessionId,
      username: user.username,
      displayName: user.displayName,
      departmentId: user.departmentId,
    };
    return jwt.sign(payload, cfg.JWT_ACCESS_SECRET, {
      expiresIn: cfg.JWT_ACCESS_EXPIRES_IN as SignOptions['expiresIn'],
    });
  }

  async login(
    username: string,
    password: string,
    ipAddress: string,
    requestId: string,
  ): Promise<{ accessToken: string; refreshToken: string; user: AuthUserView }> {
    const db = getDb();
    const now = this.clock.now();
    const windowStart = new Date(now.getTime() - LOCKOUT_WINDOW_MINUTES * 60 * 1000);

    // 1. Check brute-force threshold (5 failed attempts in 15 min per username + IP)
    const [{ failCount }] = await db('login_attempts')
      .where({ username, ip_address: ipAddress, succeeded: false })
      .andWhere('attempted_at', '>=', windowStart)
      .count('* as failCount');

    if (Number(failCount) >= MAX_FAILED_ATTEMPTS) {
      throw Errors.tooManyRequests(
        'Too many failed login attempts. Please wait 15 minutes before trying again.',
      );
    }

    // 2. Lookup user + profile
    const row = await db('users as u')
      .leftJoin('staff_profiles as sp', 'u.id', 'sp.user_id')
      .leftJoin('departments as d', 'sp.department_id', 'd.id')
      .leftJoin('student_profiles as stp', 'u.id', 'stp.user_id')
      .select(
        'u.id',
        'u.username',
        'u.display_name as displayName',
        'u.password_hash as passwordHash',
        'u.role',
        'u.status',
        'u.must_change_password as mustChangePassword',
        'sp.department_id as departmentId',
        'd.name as departmentName',
        'stp.student_code as studentCode',
      )
      .where('u.username', username)
      .first();

    // 3. Constant-time bcrypt check (runs even if user is unknown)
    const hashToCompare = row ? String(row.passwordHash) : DUMMY_BCRYPT_HASH;
    const passwordMatches = await bcrypt.compare(password, hashToCompare);

    if (!row || !passwordMatches) {
      await db('login_attempts').insert({
        username,
        ip_address: ipAddress,
        succeeded: false,
        attempted_at: now,
      });
      throw Errors.unauthorized('Invalid username or password');
    }

    if (row.status !== 'active') {
      await db('login_attempts').insert({
        username,
        ip_address: ipAddress,
        succeeded: false,
        attempted_at: now,
      });
      throw Errors.forbidden('Account is disabled. Contact the school administrator.');
    }

    const user: AuthUserView = {
      id: Number(row.id),
      username: String(row.username),
      displayName: String(row.displayName),
      role: row.role as Role,
      departmentId: row.departmentId !== null && row.departmentId !== undefined ? Number(row.departmentId) : null,
      departmentName: row.departmentName ? String(row.departmentName) : null,
      studentCode: row.studentCode ? String(row.studentCode) : null,
      mustChangePassword: Boolean(row.mustChangePassword),
    };

    const cfg = getConfig();
    const rawRefreshToken = this.idGen.nextToken(32);
    const refreshHash = hashRefreshToken(rawRefreshToken);
    const expiresAt = new Date(now.getTime() + cfg.REFRESH_TOKEN_TTL_HOURS * 60 * 60 * 1000);

    const sessionId = await withTransaction(async (tx) => {
      await tx('login_attempts').insert({
        username,
        ip_address: ipAddress,
        succeeded: true,
        attempted_at: now,
      });

      const [sid] = await tx('sessions').insert({
        user_id: user.id,
        refresh_hash: refreshHash,
        expires_at: expiresAt,
        revoked_at: null,
        created_at: now,
      });

      await this.audit.record(tx, {
        actorId: user.id,
        action: 'AUTH_LOGIN',
        entityType: 'session',
        entityId: Number(sid),
        newValue: { username: user.username, role: user.role },
        requestId,
      });

      return Number(sid);
    });

    const accessToken = this.signAccessToken(user, sessionId);
    return { accessToken, refreshToken: rawRefreshToken, user };
  }

  /**
   * DD-05: Does NOT rotate refresh token so concurrent browser tabs never invalidate each other.
   */
  async refresh(rawRefreshToken: string | undefined): Promise<{ accessToken: string; user: AuthUserView }> {
    if (!rawRefreshToken) {
      throw Errors.unauthorized('Missing refresh cookie');
    }

    const db = getDb();
    const refreshHash = hashRefreshToken(rawRefreshToken);
    const now = this.clock.now();

    const row = await db('sessions as s')
      .join('users as u', 's.user_id', 'u.id')
      .leftJoin('staff_profiles as sp', 'u.id', 'sp.user_id')
      .leftJoin('departments as d', 'sp.department_id', 'd.id')
      .leftJoin('student_profiles as stp', 'u.id', 'stp.user_id')
      .select(
        's.id as sessionId',
        's.revoked_at as revokedAt',
        's.expires_at as expiresAt',
        'u.id',
        'u.username',
        'u.display_name as displayName',
        'u.role',
        'u.status',
        'u.must_change_password as mustChangePassword',
        'sp.department_id as departmentId',
        'd.name as departmentName',
        'stp.student_code as studentCode',
      )
      .where('s.refresh_hash', refreshHash)
      .first();

    if (!row || row.revokedAt !== null || new Date(row.expiresAt) <= now) {
      throw Errors.unauthorized('Refresh session expired or revoked');
    }
    if (row.status !== 'active') {
      throw Errors.unauthorized('Account is disabled');
    }

    const user: AuthUserView = {
      id: Number(row.id),
      username: String(row.username),
      displayName: String(row.displayName),
      role: row.role as Role,
      departmentId: row.departmentId !== null && row.departmentId !== undefined ? Number(row.departmentId) : null,
      departmentName: row.departmentName ? String(row.departmentName) : null,
      studentCode: row.studentCode ? String(row.studentCode) : null,
      mustChangePassword: Boolean(row.mustChangePassword),
    };

    const accessToken = this.signAccessToken(user, Number(row.sessionId));
    return { accessToken, user };
  }

  async logout(userId: number, sessionId: number, requestId: string): Promise<void> {
    const now = this.clock.now();
    await withTransaction(async (tx) => {
      await tx('sessions')
        .where({ id: sessionId, user_id: userId })
        .whereNull('revoked_at')
        .update({ revoked_at: now });

      await this.audit.record(tx, {
        actorId: userId,
        action: 'AUTH_LOGOUT',
        entityType: 'session',
        entityId: sessionId,
        requestId,
      });
    });
  }

  async getMe(userId: number): Promise<AuthUserView> {
    const db = getDb();
    const row = await db('users as u')
      .leftJoin('staff_profiles as sp', 'u.id', 'sp.user_id')
      .leftJoin('departments as d', 'sp.department_id', 'd.id')
      .leftJoin('student_profiles as stp', 'u.id', 'stp.user_id')
      .select(
        'u.id',
        'u.username',
        'u.display_name as displayName',
        'u.role',
        'u.must_change_password as mustChangePassword',
        'sp.department_id as departmentId',
        'd.name as departmentName',
        'stp.student_code as studentCode',
      )
      .where('u.id', userId)
      .first();

    if (!row) {
      throw Errors.unauthorized('User not found');
    }

    return {
      id: Number(row.id),
      username: String(row.username),
      displayName: String(row.displayName),
      role: row.role as Role,
      departmentId: row.departmentId !== null && row.departmentId !== undefined ? Number(row.departmentId) : null,
      departmentName: row.departmentName ? String(row.departmentName) : null,
      studentCode: row.studentCode ? String(row.studentCode) : null,
      mustChangePassword: Boolean(row.mustChangePassword),
    };
  }

  /**
   * Public unauthenticated remote password reset request (max 3 per IP per 15 min).
   * Always returns generic message to prevent username enumeration.
   */
  async submitPasswordResetRequest(
    username: string,
    verificationNote: string,
    ipAddress: string,
  ): Promise<{ accepted: true; message: string }> {
    const db = getDb();
    const now = this.clock.now();
    const windowStart = new Date(now.getTime() - 15 * 60 * 1000);

    const [{ recentCount }] = await db('password_reset_requests')
      .where({ ip_address: ipAddress })
      .andWhere('created_at', '>=', windowStart)
      .count('* as recentCount');

    if (Number(recentCount) >= 3) {
      throw Errors.tooManyRequests(
        'Too many password reset requests from this network. Please wait 15 minutes before trying again.',
      );
    }

    const user = await db('users').where({ username }).select('id').first();
    const requestCode = generateResetRequestCode(now.getUTCFullYear());
    await db('password_reset_requests').insert({
      request_code: requestCode,
      user_id: user ? Number(user.id) : null,
      requested_username: username,
      contact_note: verificationNote,
      status: 'Pending',
      verification_status: 'unverified',
      verified_at: null,
      ip_address: ipAddress,
      created_at: now,
    });

    return {
      accepted: true,
      message: 'If the account exists, your request has been sent to the school Admin.',
    };
  }

  // ---------------- SECURITY QUESTIONS & 2-STEP RESET ----------------
  async getSecurityQuestions(userId: number) {
    const db = getDb();
    const row = await db('user_security_questions').where({ user_id: userId }).first();
    if (!row) {
      return { configured: false as const };
    }
    const opts = typeof row.mcq_options === 'string' ? JSON.parse(row.mcq_options) : row.mcq_options;
    return {
      configured: true as const,
      mcqQuestion: String(row.mcq_question),
      mcqOptions: Array.isArray(opts) ? opts.map(String) : [],
      tfQuestion: String(row.tf_question),
      updatedAt: String(row.updated_at),
    };
  }

  async updateSecurityQuestions(
    userId: number,
    input: UpdateSecurityQuestionsInput,
    requestId: string,
  ): Promise<{ updated: true }> {
    const now = this.clock.now();
    const mcqHash = await bcrypt.hash(input.mcqAnswer.trim().toLowerCase(), 10);
    const tfHash = await bcrypt.hash(input.tfAnswer, 10);

    await withTransaction(async (tx) => {
      const user = await tx('users').where({ id: userId }).forUpdate().first();
      if (!user) throw Errors.unauthorized('User not found');

      const matches = await bcrypt.compare(input.currentPassword, String(user.password_hash));
      if (!matches) {
        throw Errors.validation('Current password is incorrect', [
          { field: 'currentPassword', message: 'Current password does not match' },
        ]);
      }

      const existing = await tx('user_security_questions').where({ user_id: userId }).first();
      const payload = {
        mcq_question: input.mcqQuestion,
        mcq_options: JSON.stringify(input.mcqOptions),
        mcq_answer_hash: mcqHash,
        tf_question: input.tfQuestion,
        tf_answer_hash: tfHash,
        updated_at: now,
      };
      if (existing) {
        await tx('user_security_questions').where({ user_id: userId }).update(payload);
      } else {
        await tx('user_security_questions').insert({ user_id: userId, ...payload });
      }

      await this.audit.record(tx, {
        actorId: userId,
        action: 'AUTH_SECURITY_QUESTIONS_SET',
        entityType: 'user',
        entityId: userId,
        newValue: { configured: true },
        requestId,
      });
    });

    return { updated: true };
  }

  private async assertResetRateLimit(username: string, ipAddress: string): Promise<void> {
    const db = getDb();
    const now = this.clock.now();
    const windowStart = new Date(now.getTime() - RESET_LOCKOUT_WINDOW_MINUTES * 60 * 1000);

    const [{ failCount }] = await db('password_reset_attempts')
      .where({ ip_address: ipAddress, succeeded: false })
      .andWhere(function () {
        this.where({ username }).orWhere({ ip_address: ipAddress });
      })
      .andWhere('attempted_at', '>=', windowStart)
      .count('* as failCount');

    if (Number(failCount) >= MAX_RESET_FAILED_ATTEMPTS) {
      throw Errors.tooManyRequests(
        'Too many failed password reset verification attempts. Please wait 30 minutes or contact the School Admin in person.',
      );
    }
  }

  async lookupPasswordResetQuestions(
    username: string,
    studentCode: string | undefined,
    ipAddress: string,
  ) {
    await this.assertResetRateLimit(username, ipAddress);
    const db = getDb();
    const now = this.clock.now();

    const user = await db('users as u')
      .leftJoin('student_profiles as sp', 'u.id', 'sp.user_id')
      .where('u.username', username)
      .select('u.id', 'u.username', 'u.role', 'u.status', 'sp.student_code as studentCode')
      .first();

    if (!user || user.status !== 'active') {
      await db('password_reset_attempts').insert({
        username,
        ip_address: ipAddress,
        succeeded: false,
        attempted_at: now,
      });
      throw Errors.unauthorized('Account could not be verified. Check your username or contact the School Admin.');
    }

    if (user.role === 'student' && studentCode && studentCode.trim().length > 0) {
      if (String(user.studentCode ?? '').toLowerCase() !== studentCode.trim().toLowerCase()) {
        await db('password_reset_attempts').insert({
          username,
          ip_address: ipAddress,
          succeeded: false,
          attempted_at: now,
        });
        throw Errors.unauthorized('Account could not be verified. Check your username and student code.');
      }
    }

    const secQ = await db('user_security_questions').where({ user_id: Number(user.id) }).first();
    if (!secQ) {
      return {
        configured: false as const,
        message: 'Security questions are not configured for this account. Please contact the School Admin in person.',
      };
    }

    const opts = typeof secQ.mcq_options === 'string' ? JSON.parse(secQ.mcq_options) : secQ.mcq_options;
    return {
      configured: true as const,
      username: String(user.username),
      mcqQuestion: String(secQ.mcq_question),
      mcqOptions: Array.isArray(opts) ? opts.map(String) : [],
      tfQuestion: String(secQ.tf_question),
    };
  }

  async verifyPasswordResetAndCreateRequest(
    input: PasswordResetVerifyInput,
    ipAddress: string,
  ): Promise<{ accepted: true; requestCode: string; verificationStatus: 'verified'; message: string }> {
    await this.assertResetRateLimit(input.username, ipAddress);
    const db = getDb();
    const now = this.clock.now();

    const user = await db('users as u')
      .leftJoin('student_profiles as sp', 'u.id', 'sp.user_id')
      .where('u.username', input.username)
      .select('u.id', 'u.username', 'u.role', 'u.status', 'sp.student_code as studentCode')
      .first();

    const secQ = user
      ? await db('user_security_questions').where({ user_id: Number(user.id) }).first()
      : null;

    const mcqHash = secQ ? String(secQ.mcq_answer_hash) : DUMMY_BCRYPT_HASH;
    const tfHash = secQ ? String(secQ.tf_answer_hash) : DUMMY_BCRYPT_HASH;

    const [mcqOk, tfOk] = await Promise.all([
      bcrypt.compare(input.mcqAnswer.trim().toLowerCase(), mcqHash),
      bcrypt.compare(input.tfAnswer, tfHash),
    ]);

    const studentCodeOk =
      !user ||
      user.role !== 'student' ||
      !input.studentCode ||
      input.studentCode.trim().length === 0 ||
      String(user.studentCode ?? '').toLowerCase() === input.studentCode.trim().toLowerCase();

    if (!user || user.status !== 'active' || !secQ || !studentCodeOk || !mcqOk || !tfOk) {
      await db('password_reset_attempts').insert({
        username: input.username,
        ip_address: ipAddress,
        succeeded: false,
        attempted_at: now,
      });
      throw Errors.unauthorized('Security verification failed. Check your answers and try again.');
    }

    let requestCode = generateResetRequestCode(now.getUTCFullYear());
    for (let attempt = 0; attempt < 5; attempt++) {
      const collision = await db('password_reset_requests').where({ request_code: requestCode }).first();
      if (!collision) break;
      requestCode = generateResetRequestCode(now.getUTCFullYear());
    }

    await withTransaction(async (tx) => {
      await tx('password_reset_attempts').insert({
        username: input.username,
        ip_address: ipAddress,
        succeeded: true,
        attempted_at: now,
      });

      await tx('password_reset_requests').insert({
        request_code: requestCode,
        user_id: Number(user.id),
        requested_username: String(user.username),
        contact_note: input.studentCode
          ? `Identity Verified (2/2 Qs) · Student Code: ${input.studentCode}`
          : 'Identity Verified (2/2 Security Questions)',
        status: 'Pending',
        verification_status: 'verified',
        verified_at: now,
        ip_address: ipAddress,
        created_at: now,
      });
    });

    return {
      accepted: true,
      requestCode,
      verificationStatus: 'verified',
      message: `Identity verified! Share reference code ${requestCode} with the School Admin to receive your temporary password.`,
    };
  }

  /**
   * Mandatory first-login password update when must_change_password === true.
   * Also saves the user's 2 security questions when provided.
   */
  async completeFirstLoginPassword(
    userId: number,
    currentPassword: string,
    newPassword: string,
    requestId: string,
    securityQuestions?: SecurityQuestionsPayload,
  ): Promise<{ updated: true }> {
    const now = this.clock.now();
    const newHash = await bcrypt.hash(newPassword, 10);
    const mcqHash = securityQuestions
      ? await bcrypt.hash(securityQuestions.mcqAnswer.trim().toLowerCase(), 10)
      : null;
    const tfHash = securityQuestions
      ? await bcrypt.hash(securityQuestions.tfAnswer, 10)
      : null;

    await withTransaction(async (tx) => {
      const user = await tx('users').where({ id: userId }).forUpdate().first();
      if (!user) throw Errors.unauthorized('User not found');

      const matches = await bcrypt.compare(currentPassword, String(user.password_hash));
      if (!matches) {
        throw Errors.validation('Current temporary password is incorrect', [
          { field: 'currentPassword', message: 'Current password does not match' },
        ]);
      }

      if (currentPassword === newPassword) {
        throw Errors.validation('New password must differ from your temporary password', [
          { field: 'newPassword', message: 'Choose a different private password' },
        ]);
      }

      await tx('users').where({ id: userId }).update({
        password_hash: newHash,
        must_change_password: false,
        updated_at: now,
      });

      if (securityQuestions && mcqHash && tfHash) {
        const existingQ = await tx('user_security_questions').where({ user_id: userId }).first();
        const qPayload = {
          mcq_question: securityQuestions.mcqQuestion,
          mcq_options: JSON.stringify(securityQuestions.mcqOptions),
          mcq_answer_hash: mcqHash,
          tf_question: securityQuestions.tfQuestion,
          tf_answer_hash: tfHash,
          updated_at: now,
        };
        if (existingQ) {
          await tx('user_security_questions').where({ user_id: userId }).update(qPayload);
        } else {
          await tx('user_security_questions').insert({ user_id: userId, ...qPayload });
        }
      }

      await this.audit.record(tx, {
        actorId: userId,
        action: 'AUTH_FIRST_LOGIN_PASSWORD_SET',
        entityType: 'user',
        entityId: userId,
        newValue: {
          mustChangePassword: false,
          securityQuestionsConfigured: Boolean(securityQuestions),
        },
        requestId,
      });
    });

    return { updated: true };
  }
}
