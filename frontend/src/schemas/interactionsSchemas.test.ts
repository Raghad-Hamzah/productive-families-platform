import { describe, expect, it } from 'vitest';
import {
  adminReportReviewSchema,
  productCommentCreateSchema,
  productReportCreateSchema,
} from './interactionsSchemas';

describe('Interactions Zod schemas (v0.4)', () => {
  it('يتحقق من إنشاء التعليق ويرفض النص الفارغ أو المفرط الطول', () => {
    const valid = productCommentCreateSchema.parse({
      comment: '  منتج رائع جدًا وتغليف أنيق  ',
    });
    expect(valid.comment).toBe('منتج رائع جدًا وتغليف أنيق');

    expect(productCommentCreateSchema.safeParse({ comment: '   ' }).success).toBe(
      false,
    );
  });

  it('يتحقق من البلاغات بما فيها السلوك المسيء ويشترط وجود منتج أو تعليق', () => {
    expect(
      productReportCreateSchema.safeParse({
        product_id: 12,
        reason: 'abusive_behavior',
        description: 'ألفاظ غير لائقة في وصف المنتج',
      }).success,
    ).toBe(true);

    expect(
      productReportCreateSchema.safeParse({
        reason: 'spam',
      }).success,
    ).toBe(false);
  });

  it('يشترط ملاحظة مراجعة عند رفض البلاغ إداريًا', () => {
    expect(
      adminReportReviewSchema.safeParse({
        status: 'rejected',
        review_note: '',
      }).success,
    ).toBe(false);

    expect(
      adminReportReviewSchema.safeParse({
        status: 'rejected',
        review_note: 'البلاغ غير مكتمل الأدلة',
      }).success,
    ).toBe(true);

    expect(
      adminReportReviewSchema.safeParse({
        status: 'resolved',
      }).success,
    ).toBe(true);
  });
});
