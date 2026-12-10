/**
 * Injected Clock interface (DD-14) so 7-day edit windows, 14-day absence windows,
 * and snooze/suppression dates are deterministically testable.
 */
export interface Clock {
  now(): Date;
  todayISO(): string; // YYYY-MM-DD in school timezone (Africa/Cairo)
}

function formatCairoDate(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }

  todayISO(): string {
    return formatCairoDate(this.now());
  }
}

export class FixedClock implements Clock {
  private fixedDate: Date;

  constructor(isoDateOrDate: string | Date) {
    this.fixedDate = typeof isoDateOrDate === 'string' ? new Date(isoDateOrDate) : new Date(isoDateOrDate.getTime());
  }

  now(): Date {
    return new Date(this.fixedDate.getTime());
  }

  todayISO(): string {
    return formatCairoDate(this.fixedDate);
  }

  advanceDays(days: number): void {
    this.fixedDate = new Date(this.fixedDate.getTime() + days * 24 * 60 * 60 * 1000);
  }

  set(isoDateOrDate: string | Date): void {
    this.fixedDate = typeof isoDateOrDate === 'string' ? new Date(isoDateOrDate) : new Date(isoDateOrDate.getTime());
  }
}

export const defaultClock: Clock = new SystemClock();
