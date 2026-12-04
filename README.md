# productive-families-platform

Backend لمنصة سوق الأسر المنتجة والمشاريع المنزلية.

## التقنيات

- Python 3.14+
- Django 5.2
- Django REST Framework
- PostgreSQL
- drf-spectacular
- cryptography لتشفير أسرار TOTP

## التشغيل على Windows

من داخل مجلد المستودع الرئيسي:

```powershell
.\.venv\Scripts\Activate.ps1
cd backend
pip install -r requirements.txt

```

## إعداد البيئة

انسخي ملف المثال إلى ملف البيئة المحلي:

```powershell
Copy-Item .env.example .env
```

افتحي ملف `.env` وضعي القيم المحلية الحقيقية، ومنها:

- `DJANGO_SECRET_KEY`
- `TOTP_ENCRYPTION_KEY`
- `DB_NAME`
- `DB_USER`
- `DB_PASSWORD`

لتوليد مفتاح Fernet الخاص بـ`TOTP_ENCRYPTION_KEY`:

```powershell
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

لا ترفعي ملف `.env` إلى GitHub.

## تشغيل قاعدة البيانات

بعد إعداد PostgreSQL وملف `.env`:


```powershell
python manage.py migrate
python manage.py seed_initial_data
```

## تشغيل الاختبارات

```powershell
python manage.py test
```

## تشغيل الخادم وSwagger

```powershell
python manage.py runserver
```

Swagger UI:

```text
http://127.0.0.1:8000/api/docs/
```

OpenAPI Schema:

```text
http://127.0.0.1:8000/api/schema/
```
