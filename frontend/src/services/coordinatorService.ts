import { ApiClientError, apiClient } from '../api/apiClient';
import type {
  CoordinatorChatPayload,
  CoordinatorChatResponse,
  CoordinatorPlanPayload,
  CoordinatorPlanResponse,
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
