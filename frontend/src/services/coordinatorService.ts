import { ApiClientError, apiClient } from '../api/apiClient';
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
    return await apiClient<CoordinatorChatResponse>('/api/v1/coordinator/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  } catch (error) {
    normalizeCoordinatorError(error);
  }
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
