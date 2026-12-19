import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CheckIcon, MegaphoneIcon } from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { LoadingState } from '../components/LoadingState';
import { campaignFormSchema } from '../schemas/promotionsSchemas';
import {
  createCampaign,
  listAdminCampaigns,
  updateCampaign,
} from '../services/promotionsService';
import {
  extractSubmissionError,
  mapZodErrorToFieldErrors,
  type FieldErrorMap,
} from '../utils/formErrors';
import './storeManagement.css';
import './promotionsPages.css';

export function AdminCampaignFormPage() {
  const { campaignId } = useParams();
  const editingCampaignId = campaignId ? Number(campaignId) : null;
  const isEditing = Boolean(editingCampaignId);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const campaignsQuery = useQuery({
    queryKey: ['admin', 'campaigns'],
    queryFn: () => listAdminCampaigns(),
    enabled: isEditing,
  });

  const existing = isEditing
    ? (campaignsQuery.data?.results ?? []).find(
        (item) => item.id === editingCampaignId,
      )
    : undefined;

  const [draftName, setDraftName] = useState<string | null>(null);
  const [draftDesc, setDraftDesc] = useState<string | null>(null);
  const [draftStartsAt, setDraftStartsAt] = useState<string | null>(null);
  const [draftEndsAt, setDraftEndsAt] = useState<string | null>(null);
  const [draftPrimary, setDraftPrimary] = useState<string | null>(null);
  const [draftSecondary, setDraftSecondary] = useState<string | null>(null);
  const [draftCardColor, setDraftCardColor] = useState<string | null>(null);
  const [draftTextColor, setDraftTextColor] = useState<string | null>(null);
  const [draftIsActive, setDraftIsActive] = useState<boolean | null>(null);
  const [homeBannerFile, setHomeBannerFile] = useState<File | null>(null);
  const [pageBannerFile, setPageBannerFile] = useState<File | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const name = draftName ?? existing?.name ?? '';
  const description = draftDesc ?? existing?.description ?? '';
  const startsAt = draftStartsAt ?? (existing?.starts_at.slice(0, 10) ?? '');
  const endsAt = draftEndsAt ?? (existing?.ends_at.slice(0, 10) ?? '');
  const primaryColor = draftPrimary ?? existing?.primary_color ?? '#55674D';
  const secondaryColor = draftSecondary ?? existing?.secondary_color ?? '#C9A76A';
  const cardColor = draftCardColor ?? existing?.card_color ?? '#FAF5EE';
  const textColor = draftTextColor ?? existing?.text_color ?? '#1C1C18';
  const isActive = draftIsActive ?? (existing ? existing.status === 'active' : true);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setSubmitError(null);

    const parsed = campaignFormSchema.safeParse({
      name: name.trim(),
      description: description.trim() || undefined,
      primary_color: primaryColor,
      secondary_color: secondaryColor,
      card_color: cardColor,
      text_color: textColor,
      starts_at: startsAt ? `${startsAt}T00:00:00Z` : '',
      ends_at: endsAt ? `${endsAt}T23:59:59Z` : '',
      status: isActive ? 'active' : 'draft',
      home_banner_image: homeBannerFile ?? undefined,
      page_banner_image: pageBannerFile ?? undefined,
    });

    if (!parsed.success) {
      setFieldErrors(mapZodErrorToFieldErrors(parsed.error));
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        name: parsed.data.name,
        description: parsed.data.description,
        primary_color: parsed.data.primary_color,
        secondary_color: parsed.data.secondary_color,
        card_color: parsed.data.card_color,
        text_color: parsed.data.text_color,
        starts_at: parsed.data.starts_at,
        ends_at: parsed.data.ends_at,
        status: parsed.data.status,
        ...(homeBannerFile ? { home_banner_image: homeBannerFile } : {}),
        ...(pageBannerFile ? { page_banner_image: pageBannerFile } : {}),
      };

      if (isEditing && editingCampaignId) {
        await updateCampaign(editingCampaignId, payload);
      } else {
        await createCampaign(payload);
      }

      await queryClient.invalidateQueries({ queryKey: ['admin', 'campaigns'] });
      await queryClient.invalidateQueries({
        queryKey: ['promotions', 'active-campaign'],
      });
      navigate('/admin?tab=campaigns');
    } catch (err) {
      const extracted = extractSubmissionError(
        err,
        'تعذر حفظ بيانات الحملة الموسمية.',
      );
      setSubmitError(extracted.message);
      setFieldErrors(extracted.fieldErrors);
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isEditing && campaignsQuery.isPending) {
    return <LoadingState label="جاري تحميل بيانات الحملة..." />;
  }

  return (
    <div className="nataj-admin-dashboard">
      <header className="nataj-admin-stitch-heading">
        <div className="nataj-admin-heading-main">
          <span className="nataj-admin-heading-icon">
            <MegaphoneIcon size={28} />
          </span>
          <div>
            <h1>{isEditing ? 'تعديل الحملة الموسمية' : 'إنشاء حملة موسمية جديدة'}</h1>
            <p className="nataj-admin-heading-sub">
              تخصيص هوية الحملة، الألوان، البنرات الاختيارية، وفترة التشغيل.
            </p>
          </div>
        </div>
        <BackButton fallbackTo="/admin?tab=campaigns" />
      </header>

      <form
        className="nataj-edit-card form-stack"
        onSubmit={handleSubmit}
        noValidate
      >
        <div className="form-field">
          <label htmlFor="camp-name">اسم الحملة الموسمية *</label>
          <input
            id="camp-name"
            type="text"
            className="nataj-pill-input"
            placeholder="مثال: حملة رمضان المبارك"
            value={name}
            onChange={(event) => setDraftName(event.target.value)}
          />
          {fieldErrors.name ? (
            <span className="field-error">{fieldErrors.name}</span>
          ) : null}
        </div>

        <div className="form-field">
          <label htmlFor="camp-desc">وصف الحملة</label>
          <textarea
            id="camp-desc"
            rows={3}
            className="nataj-rounded-textarea"
            placeholder="وصف الحملة وما يميز منتجاتها..."
            value={description}
            onChange={(event) => setDraftDesc(event.target.value)}
          />
        </div>

        <div className="nataj-product-price-split">
          <div className="form-field">
            <label htmlFor="camp-start">تاريخ البداية *</label>
            <input
              id="camp-start"
              type="date"
              className="nataj-pill-input"
              value={startsAt}
              onChange={(event) => setDraftStartsAt(event.target.value)}
            />
            {fieldErrors.starts_at ? (
              <span className="field-error">{fieldErrors.starts_at}</span>
            ) : null}
          </div>

          <div className="form-field">
            <label htmlFor="camp-end">تاريخ النهاية *</label>
            <input
              id="camp-end"
              type="date"
              className="nataj-pill-input"
              value={endsAt}
              onChange={(event) => setDraftEndsAt(event.target.value)}
            />
            {fieldErrors.ends_at ? (
              <span className="field-error">{fieldErrors.ends_at}</span>
            ) : null}
          </div>
        </div>

        <div className="nataj-product-price-split">
          <div className="form-field">
            <label htmlFor="camp-primary">اللون الأساسي</label>
            <div className="nataj-color-input-row">
              <input
                id="camp-primary"
                type="color"
                value={primaryColor}
                onChange={(event) => setDraftPrimary(event.target.value)}
              />
              <span dir="ltr">{primaryColor}</span>
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="camp-secondary">اللون الثانوي</label>
            <div className="nataj-color-input-row">
              <input
                id="camp-secondary"
                type="color"
                value={secondaryColor}
                onChange={(event) => setDraftSecondary(event.target.value)}
              />
              <span dir="ltr">{secondaryColor}</span>
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="camp-bg">لون البطاقات والخلفية</label>
            <div className="nataj-color-input-row">
              <input
                id="camp-bg"
                type="color"
                value={cardColor}
                onChange={(event) => setDraftCardColor(event.target.value)}
              />
              <span dir="ltr">{cardColor}</span>
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="camp-accent">لون النصوص</label>
            <div className="nataj-color-input-row">
              <input
                id="camp-accent"
                type="color"
                value={textColor}
                onChange={(event) => setDraftTextColor(event.target.value)}
              />
              <span dir="ltr">{textColor}</span>
            </div>
          </div>
        </div>

        <div className="nataj-product-price-split">
          <div className="form-field">
            <label htmlFor="camp-home-banner">
              بنر الصفحة الرئيسية (اختياري)
            </label>
            <input
              id="camp-home-banner"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) =>
                setHomeBannerFile(event.target.files?.[0] ?? null)
              }
            />
            {fieldErrors.home_banner_image ? (
              <span className="field-error">{fieldErrors.home_banner_image}</span>
            ) : null}
          </div>

          <div className="form-field">
            <label htmlFor="camp-page-banner">
              بنر صفحة الحملة (اختياري)
            </label>
            <input
              id="camp-page-banner"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) =>
                setPageBannerFile(event.target.files?.[0] ?? null)
              }
            />
            {fieldErrors.page_banner_image ? (
              <span className="field-error">{fieldErrors.page_banner_image}</span>
            ) : null}
          </div>
        </div>

        <label className="nataj-user-row-actions">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(event) => setDraftIsActive(event.target.checked)}
          />
          <span>تفعيل الحملة كحملة نشطة فورًا</span>
        </label>

        {submitError ? (
          <div role="alert" className="form-banner-error">
            {submitError}
          </div>
        ) : null}

        <div className="nataj-form-submit-row">
          <button
            type="submit"
            disabled={isSubmitting}
            className="btn-primary nataj-submit-wide-btn"
          >
            <CheckIcon size={20} />
            <span>
              {isSubmitting
                ? 'جاري الحفظ...'
                : isEditing
                  ? 'حفظ تعديلات الحملة'
                  : 'إنشاء الحملة الموسمية'}
            </span>
          </button>

          <Link
            to="/admin?tab=campaigns"
            className="btn-secondary nataj-submit-wide-btn"
          >
            إلغاء
          </Link>
        </div>
      </form>
    </div>
  );
}
