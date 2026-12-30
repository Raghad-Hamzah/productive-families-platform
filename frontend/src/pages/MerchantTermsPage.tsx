import { ShieldCheckIcon } from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCorners } from '../components/BotanicalCorners';
import './commercePages.css';

const MERCHANT_TERMS_SECTIONS = [
  {
    title: '1. جودة المنتجات وسلامتها الغذائية والصحية',
    body: 'تتحمل الأسرة المنتجة المسؤولية الكاملة عن جودة وسلامة المنتجات المعروضة ومطابقتها للوصف والصور، والالتزام بمعايير النظافة والتغليف الآمن خاصةً في المأكولات والحلويات المنزلية.',
  },
  {
    title: '2. دقة الأسعار والمخزون والعملات',
    body: 'يلتزم المتجر بوضع أسعار واضحة وصحيحة بالريال اليمني (YER) أو الريال السعودي (SAR) دون تلاعب، وتحديث الكميات المتاحة وحالة توفر المنتجات والعروض بشكل مستمر.',
  },
  {
    title: '3. الالتزام بمحتوى المنصة وفحص الصور',
    body: 'يُمنع رفع أي صور مخالفة للآداب العامة أو غير مطابقة للمنتج الحقيقي أو منسوخة دون حق. تخضع الصور والمنتجات للفحص والمراجعة الآلية والإدارية للحفاظ على مصداقية منصة نتاج.',
  },
  {
    title: '4. سرية بيانات العملاء والتواصل داخل المنصة',
    body: 'يُحظر استغلال بيانات العملاء أو عناوينهم خارج غرض تنفيذ الطلب وتوصيله، ويفضّل التواصل المباشر عبر محادثات المنصة الداخلية لحفظ حقوق الطرفين.',
  },
  {
    title: '5. سياسة الطلبات والردود والحظر',
    body: 'يلتزم التاجر بمتابعة الطلبات الواردة والرد عليها خلال وقت معقول، وتوضيح سبب الرفض بلباقة عند تعذر التنفيذ. كما يجب استخدام ميزة الحظر بمسؤولية ولحالات الإساءة فقط.',
  },
  {
    title: '6. صلاحية إدارة المنصة في المراجعة والإيقاف',
    body: 'تحتفظ إدارة منصة نتاج بحق مراجعة وثائق التوثيق، وتعليق أو إيقاف أي متجر يثبت مخالفته لهذه الشروط أو تكرار البلاغات الموثّقة ضده حفاظًا على ثقة العملاء.',
  },
];

export function MerchantTermsPage() {
  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />
      <main className="nataj-page-container nataj-commerce-stack">
        <header className="nataj-subpage-header">
          <div className="nataj-subpage-title-row">
            <div className="nataj-subpage-heading">
              <ShieldCheckIcon size={28} />
              <h1>شروط وأحكام فتح متجر في منصة نتاج</h1>
            </div>
            <div className="nataj-subpage-divider" aria-hidden="true" />
          </div>
          <BackButton fallbackTo="/stores/new" label="العودة" />
        </header>

        <section className="nataj-commerce-card">
          <p style={{ margin: 0, color: '#4b5046', lineHeight: 1.75 }}>
            مرحبًا بك في مجتمع الأسر المنتجة على منصة <strong>نتاج</strong>. يضمن التزامك
            بالبنود التالية تجربة تسوّق آمنة وموثوقة للعملاء ولجميع المتاجر المشاركة:
          </p>

          <div className="nataj-commerce-stack" style={{ gap: '0.85rem', marginTop: '0.5rem' }}>
            {MERCHANT_TERMS_SECTIONS.map((sec) => (
              <article
                key={sec.title}
                style={{
                  padding: '0.95rem 1.1rem',
                  borderRadius: '14px',
                  backgroundColor: '#faf8f3',
                  border: '1px solid #e5dfd0',
                }}
              >
                <h2 style={{ margin: '0 0 0.35rem', fontSize: '1.02rem', color: '#244b22' }}>
                  {sec.title}
                </h2>
                <p style={{ margin: 0, color: '#4b5046', fontSize: '0.92rem', lineHeight: 1.7 }}>
                  {sec.body}
                </p>
              </article>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
