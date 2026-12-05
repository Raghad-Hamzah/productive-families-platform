import type { ISODateTimeString } from './common';

export type StoreFollow = {
  id: number;
  user_id: number;
  store_id: number;
  created_at: ISODateTimeString;
};

export type ProductLike = {
  id: number;
  product_id: number;
  user_id: number;
  created_at: ISODateTimeString;
};

export type ProductComment = {
  id: number;
  product_id: number;
  user_id: number;
  comment: string;
  created_at: ISODateTimeString;
  updated_at: ISODateTimeString;
};

export type ProductReportReason =
  | 'inappropriate_content'
  | 'wrong_information'
  | 'fake_product'
  | 'copyright_issue'
  | 'offensive_comment'
  | 'other';

export type ProductReportStatus =
  | 'pending'
  | 'under_review'
  | 'resolved'
  | 'rejected';

export type ProductReport = {
  id: number;
  product_id: number | null;
  comment_id: number | null;
  reported_by_id: number;
  reason: ProductReportReason;
  description: string | null;
  status: ProductReportStatus;
  reviewed_by_id: number | null;
  review_note: string | null;
  created_at: ISODateTimeString;
  reviewed_at: ISODateTimeString | null;
};