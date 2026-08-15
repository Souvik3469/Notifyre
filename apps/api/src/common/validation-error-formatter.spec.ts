import type { ValidationError } from 'class-validator';
import { flattenValidationErrors } from './validation-error-formatter';

function makeError(overrides: Partial<ValidationError>): ValidationError {
  return { property: 'field', ...overrides } as ValidationError;
}

describe('flattenValidationErrors', () => {
  it('flattens a single top-level constraint failure', () => {
    const errors = [
      makeError({
        property: 'idempotencyKey',
        constraints: { isNotEmpty: 'idempotencyKey should not be empty' },
      }),
    ];

    expect(flattenValidationErrors(errors)).toEqual([
      {
        field: 'idempotencyKey',
        message: 'idempotencyKey should not be empty',
      },
    ]);
  });

  it('emits one detail per constraint when a field fails more than one rule', () => {
    const errors = [
      makeError({
        property: 'type',
        constraints: {
          isNotEmpty: 'type should not be empty',
          maxLength: 'type must be shorter than or equal to 100 characters',
        },
      }),
    ];

    expect(flattenValidationErrors(errors)).toEqual([
      { field: 'type', message: 'type should not be empty' },
      {
        field: 'type',
        message: 'type must be shorter than or equal to 100 characters',
      },
    ]);
  });

  it('flattens nested DTO errors (e.g. CreateTemplateDto.email.subject) with a dotted path', () => {
    const errors = [
      makeError({
        property: 'email',
        children: [
          makeError({
            property: 'subject',
            constraints: {
              maxLength:
                'subject must be shorter than or equal to 500 characters',
            },
          }),
        ],
      }),
    ];

    expect(flattenValidationErrors(errors)).toEqual([
      {
        field: 'email.subject',
        message: 'subject must be shorter than or equal to 500 characters',
      },
    ]);
  });

  it('handles multiple levels of nesting', () => {
    const errors = [
      makeError({
        property: 'a',
        children: [
          makeError({
            property: 'b',
            children: [
              makeError({
                property: 'c',
                constraints: { isString: 'c must be a string' },
              }),
            ],
          }),
        ],
      }),
    ];

    expect(flattenValidationErrors(errors)).toEqual([
      { field: 'a.b.c', message: 'c must be a string' },
    ]);
  });

  it('returns an empty array for no errors', () => {
    expect(flattenValidationErrors([])).toEqual([]);
  });

  it('ignores a node with neither constraints nor children', () => {
    const errors = [makeError({ property: 'noop' })];
    expect(flattenValidationErrors(errors)).toEqual([]);
  });
});
