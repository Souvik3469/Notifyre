import { HttpException, HttpStatus } from '@nestjs/common';

export class AppException extends HttpException {
  constructor(
    public readonly code: string,
    message: string,
    status: HttpStatus,
  ) {
    super({ error: { code, message } }, status);
  }
}

export class NotFoundError extends AppException {
  constructor(resource: string) {
    super('NOT_FOUND', `${resource} not found`, HttpStatus.NOT_FOUND);
  }
}

export class UnauthorizedError extends AppException {
  constructor(message = 'Invalid or missing API key') {
    super('UNAUTHORIZED', message, HttpStatus.UNAUTHORIZED);
  }
}

export class ForbiddenError extends AppException {
  constructor(message = 'Access denied') {
    super('FORBIDDEN', message, HttpStatus.FORBIDDEN);
  }
}

export class InvalidCredentialsError extends AppException {
  constructor() {
    // Deliberately generic — never reveal whether the email or the password was wrong.
    super(
      'INVALID_CREDENTIALS',
      'Invalid email or password',
      HttpStatus.UNAUTHORIZED,
    );
  }
}

export class DuplicateError extends AppException {
  constructor(message: string) {
    super('DUPLICATE', message, HttpStatus.CONFLICT);
  }
}

export class ConflictError extends AppException {
  constructor(message: string) {
    super('CONFLICT', message, HttpStatus.CONFLICT);
  }
}

export class UnprocessableError extends AppException {
  constructor(message: string) {
    super('UNPROCESSABLE', message, HttpStatus.UNPROCESSABLE_ENTITY);
  }
}

export class BreachedPasswordError extends AppException {
  constructor() {
    super(
      'PASSWORD_BREACHED',
      'This password has appeared in a known data breach. Choose a different one.',
      HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }
}

export class RateLimitError extends AppException {
  constructor(message = 'Rate limit exceeded') {
    super('RATE_LIMITED', message, HttpStatus.TOO_MANY_REQUESTS);
  }
}
