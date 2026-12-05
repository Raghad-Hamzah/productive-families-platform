const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000';

const ACCESS_TOKEN_KEY = 'access_token';

export class ApiClientError extends Error {
  status: number;
  details: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.details = details;
  }
}

function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

async function readResponseBody(response: Response): Promise<unknown> {
  if (response.status === 204) {
    return undefined;
  }

  const contentType = response.headers.get('content-type') ?? '';

  if (contentType.includes('application/json')) {
    return response.json();
  }

  const text = await response.text();
  return text || undefined;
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
  const accessToken = getAccessToken();

  if (!isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (accessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  const body = await readResponseBody(response);

  if (!response.ok) {
    throw new ApiClientError(
      response.status,
      getErrorMessage(body, response.status),
      body,
    );
  }

  return body as T;
}
