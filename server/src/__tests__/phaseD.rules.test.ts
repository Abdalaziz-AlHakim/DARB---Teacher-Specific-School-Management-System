import { describe, it, expect } from 'vitest';
import {
  AbsenceRule,
  LowScoreRule,
  ProgressDeclineRule,
  isFlagSuppressed,
  NON_DIAGNOSIS_DISCLAIMER,
} from '../modules/support/rules.js';
import { sanitizeCsvCell, serializeCsvRow } from '../modules/export/csvSanitizer.js';
import { PIIStripper } from '../modules/ai-assist/piiStripper.js';

describe('Phase D Unit Tests — Pure SupportRule Strategies, CSV Sanitizer & PIIStripper', () => {
  describe('AbsenceRule', () => {
    it('triggers when unexcused Absent count in 14-day window >= threshold, ignoring Excused/Late and older absences', () => {
      const res = AbsenceRule.evaluate({
        todayISO: '2026-03-19',
        attendance: [
          { date: '2026-03-01', periodNo: 1, status: 'Absent' }, // outside 14-day window (2026-03-06..19)
          { date: '2026-03-06', periodNo: 1, status: 'Absent' }, // boundary inclusive
          { date: '2026-03-10', periodNo: 2, status: 'Excused' },
          { date: '2026-03-12', periodNo: 2, status: 'Late' },
          { date: '2026-03-15', periodNo: 1, status: 'Absent' },
          { date: '2026-03-19', periodNo: 3, status: 'Absent' }, // boundary inclusive
        ],
        publishedScores: [],
      });

      expect(res.triggered).toBe(true);
      expect(res.observed).toBe(3);
      expect(res.threshold).toBe(3);
      expect(res.windowStart).toBe('2026-03-06');
      expect(res.windowEnd).toBe('2026-03-19');
      expect(res.evidence.length).toBe(3);
      expect(res.disclaimer).toBe(NON_DIAGNOSIS_DISCLAIMER);
    });

    it('does not trigger below threshold and respects custom params', () => {
      const res = AbsenceRule.evaluate(
        {
          todayISO: '2026-03-19',
          attendance: [
            { date: '2026-03-15', periodNo: 1, status: 'Absent' },
            { date: '2026-03-18', periodNo: 1, status: 'Absent' },
          ],
          publishedScores: [],
        },
        { windowDays: 7, minAbsences: 3 },
      );

      expect(res.triggered).toBe(false);
      expect(res.observed).toBe(2);
      expect(res.windowStart).toBe('2026-03-13');
    });
  });

  describe('LowScoreRule', () => {
    it('does not trigger when published assessments < minAssessments', () => {
      const res = LowScoreRule.evaluate({
        todayISO: '2026-03-19',
        attendance: [],
        publishedScores: [
          { assessmentId: 1, title: 'Quiz 1', assessmentDate: '2026-03-10', value: 4, maxScore: 20 },
        ],
      });
      expect(res.triggered).toBe(false);
      expect(res.evidence).toEqual([]);
    });

    it('triggers when average published score < thresholdPercent', () => {
      const res = LowScoreRule.evaluate({
        todayISO: '2026-03-19',
        attendance: [],
        publishedScores: [
          { assessmentId: 1, title: 'Quiz 1', assessmentDate: '2026-03-08', value: 8, maxScore: 20 }, // 40%
          { assessmentId: 2, title: 'Midterm', assessmentDate: '2026-03-17', value: 20, maxScore: 50 }, // 40%
        ],
      });
      expect(res.triggered).toBe(true);
      expect(res.observed).toBe(40);
      expect(res.threshold).toBe(50);
      expect(res.evidence.length).toBe(2);
    });

    it('does not trigger when average published score >= thresholdPercent', () => {
      const res = LowScoreRule.evaluate(
        {
          todayISO: '2026-03-19',
          attendance: [],
          publishedScores: [
            { assessmentId: 1, title: 'Quiz 1', assessmentDate: '2026-03-08', value: 12, maxScore: 20 }, // 60%
            { assessmentId: 2, title: 'Midterm', assessmentDate: '2026-03-17', value: 30, maxScore: 50 }, // 60%
          ],
        },
        { thresholdPercent: 60, minAssessments: 2 },
      );
      expect(res.triggered).toBe(false);
      expect(res.observed).toBe(60);
    });
  });

  describe('ProgressDeclineRule', () => {
    it('does not trigger when published assessments < minAssessments', () => {
      const res = ProgressDeclineRule.evaluate({
        todayISO: '2026-03-19',
        attendance: [],
        publishedScores: [
          { assessmentId: 1, title: 'Quiz 1', assessmentDate: '2026-03-08', value: 18, maxScore: 20 },
        ],
      });
      expect(res.triggered).toBe(false);
    });

    it('triggers when recent half drops >= minDropPercent compared to earlier half', () => {
      const res = ProgressDeclineRule.evaluate({
        todayISO: '2026-03-19',
        attendance: [],
        publishedScores: [
          { assessmentId: 2, title: 'Midterm', assessmentDate: '2026-03-17', value: 25, maxScore: 50 }, // 50%
          { assessmentId: 1, title: 'Quiz 1', assessmentDate: '2026-03-08', value: 18, maxScore: 20 }, // 90%
        ],
      });
      expect(res.triggered).toBe(true);
      expect(res.observed).toBe(40);
      expect(res.windowStart).toBe('2026-03-08');
      expect(res.windowEnd).toBe('2026-03-17');
    });

    it('does not trigger when scores are steady or improving', () => {
      const res = ProgressDeclineRule.evaluate({
        todayISO: '2026-03-19',
        attendance: [],
        publishedScores: [
          { assessmentId: 1, title: 'Quiz 1', assessmentDate: '2026-03-08', value: 14, maxScore: 20 }, // 70%
          { assessmentId: 2, title: 'Midterm', assessmentDate: '2026-03-17', value: 40, maxScore: 50 }, // 80%
        ],
      });
      expect(res.triggered).toBe(false);
      expect(res.observed).toBe(-10);
    });
  });

  describe('isFlagSuppressed', () => {
    it('returns false when no dismissal or revoked or snooze expired', () => {
      expect(isFlagSuppressed('absence_threshold', 3, '2026-03-19', null)).toBe(false);
      expect(
        isFlagSuppressed('absence_threshold', 3, '2026-03-19', {
          observedAtDismissal: 3,
          suppressUntil: '2026-03-25',
          revokedAt: '2026-03-18 10:00:00',
        }),
      ).toBe(false);
      expect(
        isFlagSuppressed('absence_threshold', 3, '2026-03-26', {
          observedAtDismissal: 3,
          suppressUntil: '2026-03-25',
          revokedAt: null,
        }),
      ).toBe(false);
    });

    it('suppresses when unchanged, and re-surfaces when metric worsens', () => {
      const active = { observedAtDismissal: 3, suppressUntil: '2026-03-25', revokedAt: null };
      expect(isFlagSuppressed('absence_threshold', 3, '2026-03-19', active)).toBe(true);
      expect(isFlagSuppressed('absence_threshold', 4, '2026-03-19', active)).toBe(false);

      const lowScoreActive = { observedAtDismissal: 45, suppressUntil: null, revokedAt: null };
      expect(isFlagSuppressed('low_score', 45, '2026-03-19', lowScoreActive)).toBe(true);
      expect(isFlagSuppressed('low_score', 40, '2026-03-19', lowScoreActive)).toBe(false);
    });
  });

  describe('CSV Sanitizer & PIIStripper', () => {
    it('neutralizes spreadsheet formula prefixes (=, +, -, @)', () => {
      expect(sanitizeCsvCell("=cmd|'/C calc'!A0")).toBe("'=cmd|'/C calc'!A0");
      expect(sanitizeCsvCell('+1+1')).toBe("'+1+1");
      expect(sanitizeCsvCell('-2+3')).toBe("'-2+3");
      expect(sanitizeCsvCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
      expect(sanitizeCsvCell('Normal text')).toBe('Normal text');
      expect(serializeCsvRow(['=1+1', 'Hello, "World"'])).toBe('\'=1+1,"Hello, ""World"""\r\n');
    });

    it('strips student names, student codes, usernames, emails, and phone numbers', () => {
      const raw =
        'Tarek Abdelrahman (STU-2026-001, student_001) missed class. Contact tarek@example.com or +20 100 123 4567.';
      const stripped = PIIStripper.stripText(raw, {
        studentName: 'Tarek Abdelrahman',
        studentCode: 'STU-2026-001',
        username: 'student_001',
      });
      expect(stripped).not.toContain('Tarek');
      expect(stripped).not.toContain('Abdelrahman');
      expect(stripped).not.toContain('STU-2026-001');
      expect(stripped).not.toContain('student_001');
      expect(stripped).not.toContain('tarek@example.com');
      expect(stripped).not.toContain('100 123 4567');
    });
  });
});
