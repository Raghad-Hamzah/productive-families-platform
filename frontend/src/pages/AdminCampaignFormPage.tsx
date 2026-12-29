import { useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  CalendarIcon,
  ChevronLeftIcon,
  MegaphoneIcon,
  PencilIcon,
  UploadCloudIcon,
} from '../components/AppIcons';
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
import './catalogPages.css';
import './storeManagement.css';
import './promotionsPages.css';

function PaletteIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 3.5C7.3 3.5 3.5 7.3 3.5 12C3.5 16.4 6.9 20 11.2 20H13C14.1 20 15 19.1 15 18C15 17.5 14.8 17 14.5 16.7C14.2 16.3 14 15.9 14 15.4C14 14.3 14.9 13.4 16 13.4H17.8C19.3 13.4 20.5 12.2 20.5 10.7C20.5 6.7 16.7 3.5 12 3.5Z"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <circle cx="8" cy="10.5" r="1.2" fill="currentColor" />
      <circle cx="11.5" cy="7.5" r="1.2" fill="currentColor" />
      <circle cx="15.5" cy="8.5" r="1.2" fill="currentColor" />
    </svg>
  );
}

function ImageSectionIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="9" cy="9.5" r="1.6" stroke="currentColor" strokeWidth="1.5" />
      <path d="M5.5 17L10 12.5L13.2 15.5L15.8 13L18.5 17" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function AdminCampaignFormPage() {
  const { campaignId } = useParams();
  const editingCampaignId = campaignId ? Number(campaignId) : null;
  const isEditing = Boolean(editingCampaignId);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const squareBannerInputRef = useRef<HTMLInputElement | null>(null);
  const homeBannerInputRef = useRef<HTMLInputElement | null>(null);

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
  const primaryColor = draftPrimary ?? existing?.primary_color ?? '#2E5339';
  const secondaryColor = draftSecondary ?? existing?.secondary_color ?? '#C99E58';
  const cardColor = draftCardColor ?? existing?.card_color ?? '#D4AF37';
  const textColor = draftTextColor ?? existing?.text_color ?? '#F4ECE1';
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
        'تعذر حفظ بيانات حملة المناسبات والمواسم.',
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

  const colorPickers = [
    {
      id: 'camp-primary',
      label: 'اللون الأساسي',
      value: primaryColor,
      onChange: setDraftPrimary,
    },
    {
      id: 'camp-secondary',
      label: 'اللون الثانوي',
      value: secondaryColor,
      onChange: setDraftSecondary,
    },
    {
      id: 'camp-bg',
      label: 'اللون المميز',
      value: cardColor,
      onChange: setDraftCardColor,
    },
    {
      id: 'camp-accent',
      label: 'لون الخلفية / النص',
      value: textColor,
      onChange: setDraftTextColor,
    },
  ];

  return (
    <div className="nataj-admin-dashboard">
      <div className="nataj-camp-back-bar">
        <Link
          to="/admin?tab=campaigns"
          className="nataj-round-back-btn"
          aria-label="العودة إلى حملات المناسبات الخاصة والمواسم"
          title="العودة إلى حملات المناسبات الخاصة والمواسم"
        >
          <ChevronLeftIcon size={24} />
        </Link>
      </div>

      <header className="nataj-admin-stitch-heading">
        <div className="nataj-admin-heading-main">
          <span className="nataj-admin-heading-icon">
            <MegaphoneIcon size={30} />
          </span>
          <div>
            <h1>
              {isEditing ? 'تعديل حملة المناسبات والمواسم' : 'إضافة حملة مناسبات ومواسم جديدة'}
            </h1>
            <p className="nataj-admin-heading-sub is-dark">
              إنشاء حملة مناسبات ومواسم جديدة وتخصيص المظهر والألوان والواجهة
            </p>
          </div>
        </div>
      </header>

      <form className="nataj-camp-form-card" onSubmit={handleSubmit} noValidate>
        {/* 1. Basic Info */}
        <section className="nataj-camp-section">
          <h2 className="nataj-camp-section-title">
            <CalendarIcon size={19} />
            <span>1. المعلومات الأساسية</span>
          </h2>

          <div className="nataj-camp-2col">
            <div className="nataj-pf-field">
              <label htmlFor="camp-name">اسم الحملة</label>
              <input
                id="camp-name"
                type="text"
                className="nataj-pf-input"
                placeholder="مثال: حملة عيد الفطر المبارك، حملة رمضان الخير..."
                value={name}
                onChange={(event) => setDraftName(event.target.value)}
              />
              {fieldErrors.name ? (
                <span className="nataj-inline-error">{fieldErrors.name}</span>
              ) : null}
            </div>

            <div className="nataj-pf-field">
              <label htmlFor="camp-desc">وصف الحملة</label>
              <input
                id="camp-desc"
                type="text"
                className="nataj-pf-input"
                placeholder="أدخل وصفًا مختصرًا للحملة يوضح أهدافها والعروض المتاحة..."
                value={description}
                onChange={(event) => setDraftDesc(event.target.value)}
              />
            </div>
          </div>

          <div className="nataj-camp-2col">
            <div className="nataj-pf-field">
              <label htmlFor="camp-start">تاريخ البداية</label>
              <div className="nataj-pf-control-wrap">
                <input
                  id="camp-start"
                  type="date"
                  className="nataj-pf-input"
                  value={startsAt}
                  onChange={(event) => setDraftStartsAt(event.target.value)}
                />
              </div>
              {fieldErrors.starts_at ? (
                <span className="nataj-inline-error">{fieldErrors.starts_at}</span>
              ) : null}
            </div>

            <div className="nataj-pf-field">
              <label htmlFor="camp-end">تاريخ النهاية</label>
              <div className="nataj-pf-control-wrap">
                <input
                  id="camp-end"
                  type="date"
                  className="nataj-pf-input"
                  value={endsAt}
                  onChange={(event) => setDraftEndsAt(event.target.value)}
                />
              </div>
              {fieldErrors.ends_at ? (
                <span className="nataj-inline-error">{fieldErrors.ends_at}</span>
              ) : null}
            </div>
          </div>
        </section>

        {/* 2. Media */}
        <section className="nataj-camp-section">
          <h2 className="nataj-camp-section-title">
            <ImageSectionIcon size={19} />
            <span>2. الصور والوسائط</span>
          </h2>

          <div className="nataj-camp-2col">
            <div className="nataj-pf-field">
              <label htmlFor="camp-page-banner">صورة الحملة</label>
              <input
                ref={squareBannerInputRef}
                id="camp-page-banner"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="visually-hidden"
                onChange={(event) =>
                  setPageBannerFile(event.target.files?.[0] ?? null)
                }
              />
              <button
                type="button"
                className="nataj-camp-dropzone"
                onClick={() => squareBannerInputRef.current?.click()}
              >
                <UploadCloudIcon size={26} />
                <strong>
                  {pageBannerFile
                    ? pageBannerFile.name
                    : 'اسحب الصورة هنا أو اضغط للرفع'}
                </strong>
                <span>PNG, JPG (أبعاد مربعة 1:1، حتى 2 ميجابايت)</span>
              </button>
              {fieldErrors.page_banner_image ? (
                <span className="nataj-inline-error">
                  {fieldErrors.page_banner_image}
                </span>
              ) : null}
            </div>

            <div className="nataj-pf-field">
              <label htmlFor="camp-home-banner">
                صورة الواجهة الرئيسية (البانر)
              </label>
              <input
                ref={homeBannerInputRef}
                id="camp-home-banner"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="visually-hidden"
                onChange={(event) =>
                  setHomeBannerFile(event.target.files?.[0] ?? null)
                }
              />
              <button
                type="button"
                className="nataj-camp-dropzone"
                onClick={() => homeBannerInputRef.current?.click()}
              >
                <UploadCloudIcon size={26} />
                <strong>
                  {homeBannerFile
                    ? homeBannerFile.name
                    : 'اسحب الصورة هنا أو اضغط للرفع'}
                </strong>
                <span>PNG, JPG (أبعاد عرضية 16:9، حتى 5 ميجابايت)</span>
              </button>
              {fieldErrors.home_banner_image ? (
                <span className="nataj-inline-error">
                  {fieldErrors.home_banner_image}
                </span>
              ) : null}
            </div>
          </div>
        </section>

        {/* 3. Colors */}
        <section className="nataj-camp-section">
          <h2 className="nataj-camp-section-title">
            <PaletteIcon size={19} />
            <span>3. ألوان واجهة الحملة (4 ألوان)</span>
          </h2>

          <div className="nataj-camp-4col">
            {colorPickers.map((picker) => (
              <div key={picker.id} className="nataj-pf-field">
                <label htmlFor={picker.id}>{picker.label}</label>
                <label htmlFor={picker.id} className="nataj-camp-color-box">
                  <span className="nataj-camp-color-swatch-wrap">
                    <input
                      id={picker.id}
                      type="color"
                      value={picker.value}
                      onChange={(event) => picker.onChange(event.target.value)}
                    />
                    <PencilIcon size={15} />
                  </span>
                  <span dir="ltr" className="nataj-camp-hex-text">
                    {picker.value.toUpperCase()}
                  </span>
                </label>
              </div>
            ))}
          </div>
        </section>

        {/* 4. Activation & Submit */}
        <section className="nataj-camp-section">
          <h2 className="nataj-camp-section-title">4. حالة التفعيل</h2>

          {submitError ? (
            <div role="alert" className="form-banner-error">
              {submitError}
            </div>
          ) : null}

          <div className="nataj-camp-footer-bar">
            <div className="nataj-camp-toggle-block">
              <div className="nataj-pf-band-header">
                <button
                  type="button"
                  role="switch"
                  aria-checked={isActive}
                  aria-label="تفعيل الحملة الآن"
                  className={`nataj-switch-btn is-sage-green${isActive ? ' is-checked' : ''}`}
                  onClick={() => setDraftIsActive(!isActive)}
                >
                  <span className="nataj-switch-knob" />
                </button>
                <strong>تفعيل الحملة الآن</strong>
              </div>
              <p className="nataj-camp-toggle-note">
                (ملاحظة: سيتم إيقاف الحملة النشطة حاليًا تلقائيًا عند تفعيل هذه الحملة)
              </p>
            </div>

            <div className="nataj-camp-submit-btns">
              <Link to="/admin?tab=campaigns" className="nataj-camp-cancel-btn">
                إلغاء
              </Link>
              <button
                type="submit"
                disabled={isSubmitting}
                className="nataj-camp-save-btn"
              >
                {isSubmitting
                  ? 'جاري الحفظ...'
                  : isEditing
                    ? 'حفظ تعديلات الحملة'
                    : 'حفظ وإضافة الحملة'}
              </button>
            </div>
          </div>
        </section>
      </form>
    </div>
  );
}
