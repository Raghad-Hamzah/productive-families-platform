import type { Product } from './catalog';
import type { ISODateTimeString } from './common';

export type StoreFollow = {
  id: number;
  user_id: number;
  store_id: number;
  created_at: ISODateTimeString;
};

export type StoreFollowResponse = {
  store_id: number;
  is_following: boolean;
  followers_count: number;
};

export type ProductLike = {
  id: number;
  product_id: number;
  user_id: number;
  created_at: ISODateTimeString;
};

export type ProductLikeResponse = {
  product_id: number;
  is_liked: boolean;
  likes_count: number;
  store_likes_count?: number;
};

export type ProductFavorite = {
  id: number;
  user_id: number;
  product_id: number;
  created_at: ISODateTimeString;
};

export type FavoriteToggleResponse = {
  product_id: number;
  is_favorited: boolean;
};

export type FavoritesSyncResponse = {
  synced_count: number;
  already_favorited_count: number;
  skipped_ids: number[];
  total_favorites: number;
  results: Product[];
};

export type ProductComment = {
  id: number;
  product_id: number;
  user_id: number;
  user_name?: string;
  comment: string;
  is_verified_buyer?: boolean;
  created_at: ISODateTimeString;
  updated_at: ISODateTimeString;
};

export type ProductReportReason =
  | 'inappropriate_content'
  | 'wrong_information'
  | 'fake_product'
  | 'copyright_issue'
  | 'offensive_comment'
  | 'abusive_behavior'
  | 'other';

export type ProductReportStatus =
  | 'pending'
  | 'under_review'
  | 'resolved'
  | 'rejected';

export type ProductReport = {
  id: number;
  product_id: number | null;
  product_name?: string | null;
  comment_id: number | null;
  reported_by_id: number;
  reported_by_email?: string;
  store_id?: number | null;
  store_name?: string | null;
  store_pending_reports_count?: number;
  has_report_alert?: boolean;
  reason: ProductReportReason;
  description: string | null;
  status: ProductReportStatus;
  reviewed_by_id: number | null;
  review_note: string | null;
  created_at: ISODateTimeString;
  reviewed_at: ISODateTimeString | null;
};
