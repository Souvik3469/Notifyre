import type { ValidationError } from 'class-validator';

export interface ValidationErrorDetail {
  field: string;
  message: string;
}

/**
 * Flattens class-validator's ValidationError tree (including nested DTOs, e.g.
 * CreateTemplateDto.email, and array items, e.g. SetPreferencesDto.preferences)
 * into the flat {field, message}[] shape documented in api-contract.md.
 */
export function flattenValidationErrors(
  errors: ValidationError[],
  parentPath = '',
): ValidationErrorDetail[] {
  const details: ValidationErrorDetail[] = [];

  for (const error of errors) {
    const path = parentPath
      ? `${parentPath}.${error.property}`
      : error.property;

    if (error.constraints) {
      for (const message of Object.values(error.constraints)) {
        details.push({ field: path, message });
      }
    }

    if (error.children?.length) {
      details.push(...flattenValidationErrors(error.children, path));
    }
  }

  return details;
}
