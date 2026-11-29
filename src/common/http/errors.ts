/**
 * Application error model. Operational errors carry an HTTP status, a
 * stable machine-readable `code`, a human message and optional `details`.
 */

export const ErrorCode = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  AUTHENTICATION_REQUIRED: 'AUTHENTICATION_REQUIRED',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  FORBIDDEN: 'FORBIDDEN',
  FIRM_ACCESS_DENIED: 'FIRM_ACCESS_DENIED',
  NOT_FOUND: 'NOT_FOUND',
  DUPLICATE_RESOURCE: 'DUPLICATE_RESOURCE',
  INVALID_STATUS_TRANSITION: 'INVALID_STATUS_TRANSITION',
  INSUFFICIENT_STOCK: 'INSUFFICIENT_STOCK',
  INSUFFICIENT_FUNDS: 'INSUFFICIENT_FUNDS',
  PAYMENT_EXCEEDS_DUE: 'PAYMENT_EXCEEDS_DUE',
  FILE_INVALID: 'FILE_INVALID',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCodeValue = (typeof ErrorCode)[keyof typeof ErrorCode];

export interface ErrorDetail {
  field?: string;
  message: string;
  code?: string;
}

export class AppError extends Error {
  public readonly status: number;
  public readonly code: ErrorCodeValue;
  public readonly details?: ErrorDetail[];
  public readonly isOperational: boolean;

  constructor(
    code: ErrorCodeValue,
    message: string,
    status = 400,
    details?: ErrorDetail[],
  ) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
    this.details = details;
    this.isOperational = true;
    Object.setPrototypeOf(this, AppError.prototype);
  }

  static validation(message: string, details?: ErrorDetail[]) {
    return new AppError(ErrorCode.VALIDATION_ERROR, message, 400, details);
  }
  static authentication(message = 'Authentication required') {
    return new AppError(ErrorCode.AUTHENTICATION_REQUIRED, message, 401);
  }
  static invalidCredentials(message = 'Invalid email or password') {
    return new AppError(ErrorCode.INVALID_CREDENTIALS, message, 401);
  }
  static forbidden(message = 'You do not have permission to perform this action') {
    return new AppError(ErrorCode.FORBIDDEN, message, 403);
  }
  static firmAccessDenied(message = 'You do not have access to this firm') {
    return new AppError(ErrorCode.FIRM_ACCESS_DENIED, message, 403);
  }
  static notFound(message = 'Resource not found') {
    return new AppError(ErrorCode.NOT_FOUND, message, 404);
  }
  static duplicate(message = 'Resource already exists', details?: ErrorDetail[]) {
    return new AppError(ErrorCode.DUPLICATE_RESOURCE, message, 409, details);
  }
  static invalidStatusTransition(message = 'Invalid status transition') {
    return new AppError(ErrorCode.INVALID_STATUS_TRANSITION, message, 409);
  }
  static insufficientStock(message = 'Insufficient stock') {
    return new AppError(ErrorCode.INSUFFICIENT_STOCK, message, 409);
  }
  static insufficientFunds(message = 'Insufficient funds') {
    return new AppError(ErrorCode.INSUFFICIENT_FUNDS, message, 409);
  }
  static paymentExceedsDue(message = 'Payment exceeds the due amount') {
    return new AppError(ErrorCode.PAYMENT_EXCEEDS_DUE, message, 409);
  }
  static fileInvalid(message = 'The uploaded file is invalid') {
    return new AppError(ErrorCode.FILE_INVALID, message, 400);
  }
  static rateLimited(message = 'Too many requests, please try again later') {
    return new AppError(ErrorCode.RATE_LIMITED, message, 429);
  }
  static internal(message = 'Internal server error') {
    return new AppError(ErrorCode.INTERNAL_ERROR, message, 500);
  }
}

export function isAppError(err: unknown): err is AppError {
  return err instanceof AppError;
}
