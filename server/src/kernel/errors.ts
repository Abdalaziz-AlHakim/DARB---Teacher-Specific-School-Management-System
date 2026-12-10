export interface FieldErrorDetail {
  field: string;
  message: string;
}

export interface ErrorEnvelope {
  error: {
    code: string;
    message: string;
    details?: FieldErrorDetail[];
    requestId: string;
  };
}

export interface SuccessEnvelope<T> {
  data: T;
  meta?: {
    page?: number;
    pageSize?: number;
    total?: number;
    [key: string]: unknown;
  };
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: FieldErrorDetail[];

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: FieldErrorDetail[],
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export const Errors = {
  unauthorized: (message = 'Authentication required') =>
    new AppError(401, 'UNAUTHORIZED', message),
  forbidden: (message = 'Insufficient permissions') =>
    new AppError(403, 'FORBIDDEN', message),
  notFound: (message = 'Resource not found') =>
    new AppError(404, 'NOT_FOUND', message),
  conflict: (code: string, message: string, details?: FieldErrorDetail[]) =>
    new AppError(409, code, message, details),
  validation: (message = 'Validation failed', details?: FieldErrorDetail[]) =>
    new AppError(422, 'VALIDATION_ERROR', message, details),
  tooManyRequests: (message = 'Too many requests, please try again later') =>
    new AppError(429, 'RATE_LIMITED', message),
  serviceUnavailable: (message = 'Service temporarily unavailable') =>
    new AppError(503, 'SERVICE_UNAVAILABLE', message),
  internal: (message = 'Internal server error') =>
    new AppError(500, 'INTERNAL_ERROR', message),
};

export function formatSuccess<T>(
  data: T,
  meta?: SuccessEnvelope<T>['meta'],
): SuccessEnvelope<T> {
  return meta ? { data, meta } : { data };
}

export function formatError(
  code: string,
  message: string,
  requestId: string,
  details?: FieldErrorDetail[],
): ErrorEnvelope {
  return {
    error: {
      code,
      message,
      ...(details && details.length > 0 ? { details } : {}),
      requestId,
    },
  };
}
