import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <section className="page-placeholder">
      <h1>الصفحة غير موجودة</h1>
      <p>عذرًا، المسار المطلوب غير موجود.</p>
      <Link to="/">العودة إلى الصفحة الرئيسية</Link>
    </section>
  );
}
