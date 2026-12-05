import { apiClient } from '../api/apiClient';
import type { PaginatedResponse } from '../types/common';
import type { District, Governorate } from '../types/locations';

type LocationsListResponse<T> = T[] | PaginatedResponse<T>;

function unwrapLocationsList<T>(response: LocationsListResponse<T>): T[] {
  return Array.isArray(response) ? response : response.results;
}

export async function getGovernorates(): Promise<Governorate[]> {
  const response = await apiClient<LocationsListResponse<Governorate>>(
    '/api/v1/governorates',
  );

  return unwrapLocationsList(response).filter((item) => item.is_active);
}

export async function getDistrictsByGovernorate(
  governorateId: number,
): Promise<District[]> {
  if (!Number.isInteger(governorateId) || governorateId <= 0) {
    throw new Error('معرّف المحافظة غير صالح');
  }

  const response = await apiClient<LocationsListResponse<District>>(
    `/api/v1/governorates/${governorateId}/districts`,
  );

  return unwrapLocationsList(response).filter((item) => item.is_active);
}