export type Currency = 'SAR' | 'YER';

export type ISODateTimeString = string;

export type DecimalString = string;

export type PaginationMeta = {
  count: number;
  next: string | null;
  previous: string | null;
};

export type PaginatedResponse<T> = {
  results: T[];
  count: number;
  next: string | null;
  previous: string | null;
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
