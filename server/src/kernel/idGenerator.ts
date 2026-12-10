import crypto from 'node:crypto';

/**
 * Injected IdGenerator interface (DD-14) for deterministic testing of requestIds & tokens.
 */
export interface IdGenerator {
  nextRequestId(): string;
  nextToken(bytes?: number): string;
}

export class CryptoIdGenerator implements IdGenerator {
  nextRequestId(): string {
    return crypto.randomUUID();
  }

  nextToken(bytes = 32): string {
    return crypto.randomBytes(bytes).toString('hex');
  }
}

export class FixedIdGenerator implements IdGenerator {
  private counter = 0;

  constructor(private readonly prefix = 'test') {}

  nextRequestId(): string {
    this.counter += 1;
    return `${this.prefix}-req-${String(this.counter).padStart(4, '0')}`;
  }

  nextToken(): string {
    this.counter += 1;
    return `${this.prefix}-tok-${String(this.counter).padStart(4, '0')}`;
  }
}

export const defaultIdGenerator: IdGenerator = new CryptoIdGenerator();
