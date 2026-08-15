import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { flattenValidationErrors } from './validation-error-formatter';

/**
 * The one global ValidationPipe config, shared by main.ts (real boot) and the
 * e2e test (which builds its own Nest app instance) so they can't drift apart.
 *
 * Without a custom exceptionFactory, ValidationPipe throws Nest's own default
 * BadRequestException shape ({ statusCode, message: string[], error }) — different
 * from every other error in this API ({ error: { code, message } }), and not what
 * api-contract.md documents. This normalizes it to match.
 */
export function createGlobalValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true, // strip unknown properties
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (errors) => {
      const details = flattenValidationErrors(errors);
      const message = details[0]?.message ?? 'Validation failed';
      return new BadRequestException({
        error: { code: 'VALIDATION_ERROR', message, details },
      });
    },
  });
}
