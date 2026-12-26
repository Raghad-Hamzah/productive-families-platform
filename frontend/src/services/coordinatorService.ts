import { ApiClientError, apiClient } from '../api/apiClient';
import { tokenStorage } from '../api/tokenStorage';
import type { PaginatedResponse } from '../types/common';
import type {
  CoordinatorChatPayload,
  CoordinatorChatResponse,
  CoordinatorPlanPayload,
  CoordinatorPlanResponse,
  CoordinatorSessionDetail,
  CoordinatorSessionSummary,
  CoordinatorSwapPayload,
  CoordinatorSwapResponse,
  CoordinatorTranscribeResponse,
} from '../types/coordinator';

const COORDINATOR_UNAVAILABLE_MESSAGE =
  'خدمة المنسّق الذكي غير متاحة مؤقتًا، يرجى المحاولة مرة أخرى بعد قليل.';

function normalizeCoordinatorError(error: unknown): never {
  if (
    error instanceof ApiClientError &&
    (error.status === 503 || error.status === 504)
  ) {
    throw new ApiClientError(
      error.status,
      COORDINATOR_UNAVAILABLE_MESSAGE,
      error.details,
      error.code ?? 'coordinator_unavailable',
    );
  }
  throw error;
}

export async function chatCoordinator(
  payload: CoordinatorChatPayload,
): Promise<CoordinatorChatResponse> {
  try {
    if (payload.inspiration_image) {
      const formData = new FormData();
      formData.append('message', payload.message);
      formData.append('image', payload.inspiration_image);
      formData.append('inspiration_image', payload.inspiration_image);
      if (payload.session_id !== undefined && payload.session_id !== null) {
        formData.append('session_id', String(payload.session_id));
      }
      if (payload.history && payload.history.length > 0) {
        formData.append('history', JSON.stringify(payload.history));
      }
      if (payload.context) {
        formData.append('context', JSON.stringify(payload.context));
      }
      if (payload.currency) {
        formData.append('currency', payload.currency);
      }
      if (payload.clear_location) {
        formData.append('clear_location', 'true');
      }
      if (payload.voice_mode) {
        formData.append('voice_mode', 'true');
      }
      if (payload.governorate_id) {
        formData.append('governorate_id', String(payload.governorate_id));
      }
      if (payload.district_id) {
        formData.append('district_id', String(payload.district_id));
      }
      if (payload.locked_product_ids && payload.locked_product_ids.length > 0) {
        formData.append(
          'locked_product_ids',
          JSON.stringify(payload.locked_product_ids),
        );
      }
      if (
        payload.excluded_product_ids &&
        payload.excluded_product_ids.length > 0
      ) {
        formData.append(
          'excluded_product_ids',
          JSON.stringify(payload.excluded_product_ids),
        );
      }
      return await apiClient<CoordinatorChatResponse>(
        '/api/v1/coordinator/chat',
        {
          method: 'POST',
          body: formData,
        },
      );
    }

    const jsonPayload = { ...payload };
    delete jsonPayload.inspiration_image;

    return await apiClient<CoordinatorChatResponse>('/api/v1/coordinator/chat', {
      method: 'POST',
      body: JSON.stringify(jsonPayload),
    });
  } catch (error) {
    normalizeCoordinatorError(error);
  }
}

export async function transcribeCoordinatorAudio(
  audioBlob: Blob,
  filename = 'voice-note.webm',
): Promise<CoordinatorTranscribeResponse> {
  try {
    const formData = new FormData();
    formData.append('audio', audioBlob, filename);
    return await apiClient<CoordinatorTranscribeResponse>(
      '/api/v1/coordinator/transcribe',
      {
        method: 'POST',
        body: formData,
      },
    );
  } catch (error) {
    normalizeCoordinatorError(error);
  }
}

export async function speakCoordinatorText(
  text: string,
  signal?: AbortSignal,
): Promise<Blob> {
  const rawBase = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000';
  const baseUrl = rawBase.replace(/\/+$/, '').replace(/\/api\/v1$/, '');
  const headers = new Headers({ 'Content-Type': 'application/json' });
  const accessToken = tokenStorage.getAccess();
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  const response = await fetch(`${baseUrl}/api/v1/coordinator/speak`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ text: text.trim() }),
    signal,
  });

  if (!response.ok) {
    throw new ApiClientError(
      response.status,
      'تعذر توليد الصوت من الخادم حاليًا.',
    );
  }

  const blob = await response.blob();
  if (!blob || blob.size === 0) {
    throw new ApiClientError(500, 'استجابة صوتية فارغة.');
  }
  return blob;
}

export async function planCoordinatorBundle(
  payload: CoordinatorPlanPayload,
): Promise<CoordinatorPlanResponse> {
  try {
    return await apiClient<CoordinatorPlanResponse>('/api/v1/coordinator/plan', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  } catch (error) {
    normalizeCoordinatorError(error);
  }
}

export async function swapCoordinatorItem(
  payload: CoordinatorSwapPayload,
): Promise<CoordinatorSwapResponse> {
  try {
    return await apiClient<CoordinatorSwapResponse>('/api/v1/coordinator/swap', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  } catch (error) {
    normalizeCoordinatorError(error);
  }
}

export async function listCoordinatorSessions(): Promise<
  CoordinatorSessionSummary[]
> {
  try {
    const response = await apiClient<
      CoordinatorSessionSummary[] | PaginatedResponse<CoordinatorSessionSummary>
    >('/api/v1/coordinator/sessions');
    return Array.isArray(response) ? response : response.results;
  } catch (error) {
    normalizeCoordinatorError(error);
  }
}

export async function getCoordinatorSession(
  sessionId: number | string,
): Promise<CoordinatorSessionDetail> {
  try {
    return await apiClient<CoordinatorSessionDetail>(
      `/api/v1/coordinator/sessions/${sessionId}`,
    );
  } catch (error) {
    normalizeCoordinatorError(error);
  }
}

export async function deleteCoordinatorSession(
  sessionId: number | string,
): Promise<void> {
  try {
    await apiClient<void>(`/api/v1/coordinator/sessions/${sessionId}`, {
      method: 'DELETE',
    });
  } catch (error) {
    normalizeCoordinatorError(error);
  }
}
