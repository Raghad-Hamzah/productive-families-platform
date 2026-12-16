import { tokenStorage } from './tokenStorage';

const RAW_API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000';

const API_BASE_URL = RAW_API_BASE_URL.replace(/\/+$/, '').replace(
  /\/api\/v1$/,
  '',
);

export class ApiClientError extends Error {
  status: number;
  details: unknown;
  code?: string;
  fieldErrors?: Record<string, string[]>;

  constructor(
    status: number,
    message: string,
    details?: unknown,
    code?: string,
    fieldErrors?: Record<string, string[]>,
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.details = details;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

async function readResponseBody(response: Response): Promise<unknown> {
  if (response.status === 204) {
    return undefined;
  }

  const contentType = response.headers.get('content-type') ?? '';
  const text = await response.text();

  if (!text) {
    return undefined;
  }

  if (contentType.includes('application/json')) {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return text;
    }
  }

  return text;
}

function extractFieldErrors(
  body: unknown,
): Record<string, string[]> | undefined {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return undefined;
  }

  const record = body as Record<string, unknown>;
  const source =
    typeof record.errors === 'object' &&
    record.errors !== null &&
    !Array.isArray(record.errors)
      ? (record.errors as Record<string, unknown>)
      : typeof record.details === 'object' &&
          record.details !== null &&
          !Array.isArray(record.details)
        ? (record.details as Record<string, unknown>)
        : record;

  const fieldErrors: Record<string, string[]> = {};

  for (const [key, value] of Object.entries(source)) {
    if (key === 'code' || key === 'message' || key === 'detail') {
      continue;
    }

    if (Array.isArray(value)) {
      const messages = value.filter(
        (item): item is string => typeof item === 'string' && item.length > 0,
      );
      if (messages.length > 0) {
        fieldErrors[key] = messages;
      }
    } else if (typeof value === 'string' && value.length > 0) {
      fieldErrors[key] = [value];
    }
  }

  return Object.keys(fieldErrors).length > 0 ? fieldErrors : undefined;
}

function getErrorCode(body: unknown): string | undefined {
  if (typeof body === 'object' && body !== null) {
    const data = body as { code?: unknown };
    if (typeof data.code === 'string' && data.code.length > 0) {
      return data.code;
    }
  }

  return undefined;
}

function getErrorMessage(body: unknown, status: number): string {
  if (typeof body === 'object' && body !== null) {
    const data = body as {
      detail?: string;
      message?: string;
    };

    if (data.detail) {
      return data.detail;
    }

    if (data.message) {
      return data.message;
    }
  }

  if (status === 401) {
    return 'يجب تسجيل الدخول للمتابعة.';
  }

  if (status === 403) {
    return 'ليس لديك صلاحية لتنفيذ هذا الإجراء.';
  }

  if (status === 404) {
    return 'المورد المطلوب غير موجود.';
  }

  if (status === 503) {
    return 'الخدمة غير متاحة حاليًا، يرجى المحاولة لاحقًا.';
  }

  return `فشل طلب API برمز الحالة ${status}.`;
}

export async function apiClient<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  const isFormData = options.body instanceof FormData;
  const accessToken = tokenStorage.getAccess();

  if (!isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (accessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  const response = await fetch(`${API_BASE_URL}${normalizedPath}`, {
    ...options,
    headers,
  });

  const body = await readResponseBody(response);

  if (!response.ok) {
    throw new ApiClientError(
      response.status,
      getErrorMessage(body, response.status),
      body,
      getErrorCode(body),
      extractFieldErrors(body),
    );
  }

  return body as T;
}