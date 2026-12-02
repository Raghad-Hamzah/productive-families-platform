export type Currency = 'SAR' | 'YER';

export type ISODateTimeString = string;

export type DecimalString = string;

export type JsonPrimitive = string | number | boolean | null;

export type JsonValue =
  | JsonPrimitive
  | JsonValue[]
  | { [key: string]: JsonValue };

export type PaginatedResponse<T> = {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
};

export type ApiErrorDetail = {
  field?: string;
  message: string;
  code?: string;
};

export type ApiErrorResponse = {
  detail?: string;
  message?: string;
  errors?: Record<string, string[]>;
  details?: ApiErrorDetail[];
};