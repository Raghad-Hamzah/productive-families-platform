import type {
  ISODateTimeString,
  PaginatedResponse,
} from './common';

export type Governorate = {
  id: number;
  name: string;
  is_active: boolean;
  created_at: ISODateTimeString;
  updated_at: ISODateTimeString;
};

export type District = {
  id: number;
  governorate_id: number;
  name: string;
  is_active: boolean;
  created_at: ISODateTimeString;
  updated_at: ISODateTimeString;
};

export type GovernorateListResponse = PaginatedResponse<Governorate>;

export type DistrictListResponse = PaginatedResponse<District>;
