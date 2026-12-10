/**
 * DD-17: Strips all PII (student names, student codes, emails, phone numbers, usernames)
 * before any payload leaves the DARB server to an external LLM API.
 */
export interface KnownPiiContext {
  studentName?: string;
  studentCode?: string;
  username?: string;
}

const STUDENT_CODE_RE = /\bSTU-\d{4}-\d{3,6}\b/gi;
const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PHONE_RE = /(?:\+?\d[\d\s\-()]{7,}\d)/g;
const USERNAME_RE = /\bstudent_\d{1,6}\b/gi;

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const PIIStripper = {
  stripText(input: string, ctx: KnownPiiContext = {}): string {
    let out = input;

    if (ctx.studentName && ctx.studentName.trim().length > 0) {
      out = out.replace(new RegExp(escapeRegex(ctx.studentName.trim()), 'gi'), '[STUDENT]');
      for (const token of ctx.studentName.trim().split(/\s+/)) {
        if (token.length >= 3 && !token.startsWith('#')) {
          out = out.replace(new RegExp(`\\b${escapeRegex(token)}\\b`, 'gi'), '[STUDENT]');
        }
      }
    }

    if (ctx.studentCode && ctx.studentCode.trim().length > 0) {
      out = out.replace(new RegExp(escapeRegex(ctx.studentCode.trim()), 'gi'), '[CODE]');
    }

    if (ctx.username && ctx.username.trim().length > 0) {
      out = out.replace(new RegExp(escapeRegex(ctx.username.trim()), 'gi'), '[USER]');
    }

    out = out
      .replace(STUDENT_CODE_RE, '[CODE]')
      .replace(EMAIL_RE, '[EMAIL]')
      .replace(PHONE_RE, '[PHONE]')
      .replace(USERNAME_RE, '[USER]');

    return out;
  },
};
