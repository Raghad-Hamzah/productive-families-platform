import type { z } from 'zod';
import { ApiClientError } from '../api/apiClient';

export type FieldErrorMap = Record<string, string>;

export function mapZodErrorToFieldErrors(error: z.ZodError): FieldErrorMap {
  const fieldErrors: FieldErrorMap = {};

  for (const issue of error.issues) {
    const fieldName = issue.path[0];
    if (typeof fieldName === 'string' && !fieldErrors[fieldName]) {
      fieldErrors[fieldName] = issue.message;
    }
  }

  return fieldErrors;
}

export function extractSubmissionError(
  error: unknown,
  fallbackMessage = 'حدث خطأ غير متوقع، يرجى المحاولة مرة أخرى.',
): { message: string; fieldErrors: FieldErrorMap } {
  if (error instanceof ApiClientError) {
    const fieldErrors: FieldErrorMap = {};

    if (error.fieldErrors) {
      for (const [field, messages] of Object.entries(error.fieldErrors)) {
        if (messages.length > 0) {
          fieldErrors[field] = messages[0];
        }
      }
    }

    return {
      message: error.message,
      fieldErrors,
    };
  }

  if (error instanceof Error && error.message) {
    return {
      message: error.message,
      fieldErrors: {},
    };
  }

  return {
    message: fallbackMessage,
    fieldErrors: {},
  };
}