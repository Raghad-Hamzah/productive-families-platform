# عقود واجهات API — v0.1

هذا الملف يعرّف المعايير المرجعية الأولية لواجهات Backend المتوقعة في الإصدارات v0.2 إلى v0.5.

هذه العقود توثيق تخطيطي في v0.1، ولا تعني أن جميع المسارات منفذة حاليًا. يجب مطابقة أي تنفيذ فعلي مع `DATA_DICTIONARY.md` وSwagger والاختبارات.

## مصدر الحقيقة

المراجع المعتمدة هي:

- `DATA_DICTIONARY.md`
- نماذج Backend الفعلية
- Serializers وViews وURLs
- اختبارات Backend
- قرارات `docs/DECISIONS.md`

عند وجود اختلاف في اسم كيان أو حقل أو نوع بيانات أو صلاحية، يجب فتح Issue وتوثيق القرار قبل اعتماد التغيير.

## القواعد العامة

### البادئة

تستخدم جميع واجهات المنصة البادئة:

```text
/api/v1/
```

ويكون رابط توثيق Swagger:

```text
/api/docs/
```

### المصادقة

ترسل الواجهات المحمية بيانات المصادقة في ترويسة:

```text
Authorization: Bearer <access-token>
```

ويجب إرسال نوع المحتوى عند إرسال JSON:

```text
Content-Type: application/json
```

أما رفع الملفات فيستخدم:

```text
Content-Type: multipart/form-data
```

لا تُرسل كلمات المرور أو الرموز السرية أو مفاتيح الذكاء الاصطناعي في الاستجابات أو سجلات التدقيق.

### المستخدم الزائر

يمكن للزائر استخدام الواجهات العامة فقط، مثل تصفح المتاجر والمنتجات والبحث والعروض والحملات.

لا يستطيع الزائر:

- الإعجاب.
- التعليق.
- متابعة متجر.
- إنشاء طلب.
- الاشتراك.
- استخدام المنسق.
- إرسال بلاغ.

### الصلاحيات

تتحقق Backend من الصلاحية في كل طلب محمي، ولا تعتمد على إخفاء الأزرار في React.

مستويات الوصول المستخدمة في الخطة:

- زائر.
- مستخدم مسجل.
- مالك متجر.
- موظف متجر بصلاحية مناسبة.
- مشرف بصلاحية إدارية مع 2FA.
- مدير رئيسي.

## الاستجابة الناجحة

تستخدم الاستجابة الناجحة بنية واضحة، ويحدد كل endpoint البيانات الخاصة به.

مثال عام:

```json
{
  "data": {},
  "meta": {}
}
```

في القوائم يُستخدم Pagination القياسي في Django REST Framework (المتطابق مع `PaginatedResponse<T>` في Frontend):

```json
{
  "count": 0,
  "next": null,
  "previous": null,
  "results": []
}
```

## استجابة الخطأ

تستخدم الأخطاء بنية موحدة:

```json
{
  "code": "validation_error",
  "message": "The request contains invalid data.",
  "details": {}
}
```

أمثلة لقيم `code`:

```text
authentication_required
permission_denied
not_found
validation_error
conflict
rate_limited
service_unavailable
timeout
internal_error
```

لا تحتوي `details` على أسرار أو كلمات مرور أو رموز وصول.

## قواعد البيانات والعملات

- تستخدم الأسعار `DecimalField` وليس `FloatField`.
- العملات المعتمدة فقط هي `SAR` و`YER`.
- لا يحوّل النظام العملة تلقائيًا.
- لا يقارن Backend أسعارًا بعملات مختلفة دون تحويل معتمد.
- يحتفظ الطلب بنسخة تاريخية من عنوان التسليم في `Order.delivery_address` بصيغة JSON.
- لا يعتمد الطلب على عنوان المستخدم الحالي بعد إنشائه.

## خريطة المسارات المخططة

### الهوية والمواقع — v0.2

| المسار | الطريقة | الوصول |
|---|---|---|
| `/api/v1/auth/register` | POST | زائر |
| `/api/v1/auth/login` | POST | زائر |
| `/api/v1/auth/me` | GET/PATCH | مستخدم مسجل |
| `/api/v1/governorates` | GET | زائر |
| `/api/v1/governorates/{id}/districts` | GET | زائر |
| `/api/v1/stores` | GET | زائر |
| `/api/v1/stores` | POST | مستخدم مسجل |
| `/api/v1/stores/{id}` | GET/PATCH | زائر / مالك المتجر |
| `/api/v1/stores/{id}/verification-documents` | GET/POST | مالك المتجر / مشرف مخول |
| `/api/v1/stores/{id}/employees` | GET/POST | مالك المتجر |
| `/api/v1/admin/2fa/challenge` | POST | مشرف أو مدير رئيسي |
| `/api/v1/admin/2fa/verify` | POST | مشرف أو مدير رئيسي |
| `/api/v1/admin/supervisor-permissions` | GET/POST/PATCH | مدير رئيسي |

### المنتجات والبحث — v0.3

| المسار | الطريقة | الوصول |
|---|---|---|
| `/api/v1/categories` | GET | زائر |
| `/api/v1/categories` | POST/PATCH | مشرف مخول / مدير رئيسي |
| `/api/v1/products` | GET | زائر |
| `/api/v1/products` | POST | مالك متجر / موظف بصلاحية |
| `/api/v1/products/{id}` | GET/PATCH | زائر / مالك أو موظف مخول |
| `/api/v1/products/{id}/images` | GET/POST | زائر / مالك أو موظف مخول |
| `/api/v1/search` | GET | زائر أو مستخدم مسجل |
| `/api/v1/image-search` | POST | زائر أو مستخدم مسجل |

البحث النصي والترتيب الجغرافي مسؤولية Backend. للمستخدم المسجل يكون ترتيب النتائج:

```text
مديرية المستخدم ← محافظته ← المحافظات الأخرى
```

أما الزائر فيستطيع البحث في جميع المحافظات
### أمثلة مسارات التصنيفات

#### إنشاء تصنيف

```http
POST /api/v1/categories
Authorization: Bearer <access_token>
Content-Type: application/json
```

```json
{
  "name": "مخبوزات",
  "description": "منتجات المخبوزات"
}
```

يتطلب إنشاء التصنيف صلاحية إدارية `manage_products` مع اجتياز 2FA، وتُسجل العملية في `AuditLog`.

#### عرض التصنيفات

```http
GET /api/v1/categories
```

#### عرض تصنيف واحد

```http
GET /api/v1/categories/{category_id}
```

#### تعديل تصنيف

```http
PATCH /api/v1/categories/{category_id}
Authorization: Bearer <access_token>
Content-Type: application/json
```

```json
{
  "name": "مخبوزات منزلية",
  "description": "منتجات المخبوزات المنزلية"
}
```

يتطلب التعديل صلاحية إدارية `manage_products` مع اجتياز 2FA، وتُسجل العملية في `AuditLog`.
### أمثلة مسارات المنتجات

#### عرض المنتجات

```http
GET /api/v1/products
```

الوصول:

```text
زائر أو مستخدم مسجل
```

تعرض النتائج المنتجات التي تحقق شروط الظهور العامة:

- `availability_status = active`
- المنتج فعال.
- المتجر معتمد وفعال.
- التصنيف فعال.
- توجد صورة رئيسية للمنتج.

#### إنشاء منتج

```http
POST /api/v1/products
Authorization: Bearer <access_token>
Content-Type: application/json
```

```json
{
  "store_id": 1,
  "category_id": 1,
  "name": "كعك منزلي",
  "description": "كعك منزلي طازج",
  "price": "25.00",
  "currency": "YER",
  "quantity": 10,
  "availability_status": "draft"
}
```

يتطلب إنشاء المنتج أن يكون المستخدم مالك المتجر أو موظفًا نشطًا يملك صلاحية `manage_products`.

#### عرض منتجات المستخدم

```http
GET /api/v1/products/my
Authorization: Bearer <access_token>
```

يعرض المنتجات التي يملك المستخدم صلاحية إدارتها حسب ملكية المتجر أو صلاحيات الموظف.

#### عرض منتج محدد

```http
GET /api/v1/products/{product_id}
```

#### تعديل منتج

```http
PATCH /api/v1/products/{product_id}
Authorization: Bearer <access_token>
Content-Type: application/json
```

```json
{
  "name": "كعك منزلي فاخر",
  "description": "وصف محدث",
  "price": "30.00",
  "currency": "YER",
  "quantity": 8,
  "availability_status": "active"
}
```

يتطلب التعديل أن يكون المستخدم مالك المتجر أو موظفًا نشطًا يملك صلاحية `manage_products`.

يتحقق Backend من أن:

- العملة إما `SAR` أو `YER`.
- السعر أكبر من أو يساوي صفرًا.
- التصنيف فعال.
- المستخدم يملك الصلاحية على المتجر نفسه.

#### أرشفة منتج

```http
DELETE /api/v1/products/{product_id}
Authorization: Bearer <access_token>
```

لا يحذف Backend المنتج حذفًا نهائيًا عند ارتباطه ببيانات أخرى، بل يستخدم الأرشفة أو التعطيل حسب القواعد المعتمدة.

عند أرشفة المنتج، تُحذف متجهات صوره من خدمة البحث بالصورة عبر مسار الحذف الفردي لكل صورة:

```http
DELETE /api/v1/image-search/images/{product_image_id}
```

#### أخطاء الصلاحيات والتحقق

```text
400 validation_error
403 permission_denied
404 not_found
```

يرفض Backend المستخدم غير المخول أو موظف متجر آخر، ويرفض العملات غير المعتمدة والأسعار السالبة والتصنيفات غير الفعالة.


### العروض والحملات والتفاعل — v0.4

| المسار | الطريقة | الوصول |
|---|---|---|
| `/api/v1/favorites` | GET | مستخدم مسجل |
| `/api/v1/favorites/sync` | POST | مستخدم مسجل |
| `/api/v1/products/{id}/favorite` | POST/DELETE | مستخدم مسجل |
| `/api/v1/offers` | GET | زائر |
| `/api/v1/offers` | POST/PATCH | مالك متجر / موظف بصلاحية |
| `/api/v1/campaigns` | GET | زائر |
| `/api/v1/campaigns` | POST/PATCH | مشرف مخول / مدير رئيسي |
| `/api/v1/campaigns/{id}/products` | POST/DELETE | مالك متجر / موظف بصلاحية |
| `/api/v1/stores/{id}/follow` | POST/DELETE | مستخدم مسجل |
| `/api/v1/products/{id}/like` | POST/DELETE | مستخدم مسجل |
| `/api/v1/products/{id}/comments` | GET/POST | زائر للقراءة / مستخدم مسجل للكتابة |
| `/api/v1/products/{id}/reports` | POST | مستخدم مسجل |
| `/api/v1/admin/reports` | GET/PATCH | مشرف بصلاحية |

لا توجد تقييمات بالنجوم، ولا نقاط، ولا سحوبات، ولا كيان مستقل لإعجاب المتجر أو تقييمه.

### الطلبات والمحادثات والإشعارات — v0.5

| المسار | الطريقة | الوصول |
|---|---|---|
| `/api/v1/orders` | GET/POST | مستخدم مسجل |
| `/api/v1/orders/{id}` | GET/PATCH | العميل / مالك المتجر / موظف بصلاحية |
| `/api/v1/conversations` | GET/POST | عميل / مالك متجر / موظف بصلاحية |
| `/api/v1/conversations/{id}/messages` | GET/POST | طرف مسموح في المحادثة |
| `/api/v1/notifications` | GET | مستخدم مسجل |
| `/api/v1/notifications/{id}/read` | POST | صاحب الإشعار |

يقسم Backend السلة إلى طلب مستقل لكل متجر، ويحسب الإجماليات والأسعار بنفسه.

### الاشتراكات والمنسق — v0.5

| المسار | الطريقة | الوصول |
|---|---|---|
| `/api/v1/subscription-packages` | GET | مستخدم مسجل |
| `/api/v1/subscriptions` | GET/POST | مستخدم مسجل |
| `/api/v1/subscriptions/{id}/payment-proofs` | GET/POST | صاحب الاشتراك |
| `/api/v1/admin/subscriptions/{id}/review` | POST | مشرف بصلاحية / مدير رئيسي |
| `/api/v1/coordinator/sessions` | GET/POST | مستخدم باشتراك فعال |
| `/api/v1/coordinator/sessions/{id}/messages` | GET/POST | مستخدم باشتراك فعال |

يعتمد اشتراك المنسق على الأيام فقط من خلال `starts_at` و`ends_at`، ولا يعتمد على حد لعدد الرسائل.

## قواعد التحقق

يجب على Backend:

- التحقق من صلاحية المستخدم في كل طلب محمي.
- التحقق من تبعية المديرية للمحافظة عند التسجيل.
- التحقق من ملكية المتجر أو صلاحية الموظف.
- التحقق من أن المنتج والمتجر والتصنيف فعالون عند ظهوره للعامة.
- التحقق من العملة قبل حساب الأسعار.
- حساب الإجماليات وعدم الوثوق بقيم يرسلها React.
- منع الوصول إلى ملفات التحقق الخاصة بروابط عامة.
- تسجيل العمليات الحساسة في `AuditLog` عند الحاجة.

## التعامل مع الأخطاء

عند انتهاء الجلسة أو غياب الصلاحية يعيد Backend خطأ مناسبًا دون كشف معلومات حساسة.

وعند فشل خدمة خارجية، يجب إعادة خطأ منظم مثل:

```json
{
  "code": "service_unavailable",
  "message": "The requested service is temporarily unavailable.",
  "details": {}
}
```

لا يجوز أن يؤدي تعطل خدمة AI إلى كشف أسرار أو انهيار Backend أو اختراع بيانات بديلة.

## حالة الوثيقة

هذه الخريطة مرجعية ومخططة في v0.1. لا يعني وجود المسار في هذا الملف أنه منفذ أو مختبر. تصبح الواجهة معتمدة بعد:

1. تنفيذها في Backend.
2. تحديث Swagger.
3. كتابة الاختبارات ونجاحها.
4. مراجعة الصلاحيات.
5. دمجها في `main`.

أي تغيير لاحق يجب توثيقه في Issue وتسجيل القرار في `docs/DECISIONS.md`.
---

## أمثلة العقود الحية للإصدار v0.2

هذا القسم مخصص لتوثيق أمثلة JSON الفعلية بعد استلامها من Backend ومراجعتها مع Frontend. لا تُعتمد أي صيغة نهائية قبل مطابقتها مع Swagger والاختبارات.

### الهوية

#### التسجيل

المسار:

```text
POST /api/v1/auth/register
```

الطلب:

```json
سيُضاف بعد اعتماد صيغة الطلب الفعلية من Backend.
```

الاستجابة الناجحة:

```json
سيُضاف بعد اعتماد صيغة الاستجابة الفعلية من Backend.
```

الأخطاء المتوقعة:

- `400 validation_error`
- `409 conflict`

#### تسجيل الدخول

المسار:

```text
POST /api/v1/auth/login
```

الطلب:

```json
سيُضاف بعد اعتماد صيغة الطلب الفعلية من Backend.
```

الاستجابة الناجحة:

```json
سيُضاف بعد اعتماد صيغة الاستجابة الفعلية من Backend.
```

الأخطاء المتوقعة:

- `400 validation_error`
- `401 authentication_required`

#### الملف الشخصي

المسار:

```text
GET /api/v1/auth/me
PATCH /api/v1/auth/me
```

الطلب:

```json
سيُضاف بعد اعتماد الحقول الفعلية من Backend.
```

الاستجابة الناجحة:

```json
سيُضاف بعد اعتماد بنية SessionUser الفعلية من Backend وFrontend.
```

الأخطاء المتوقعة:

- `401 authentication_required`
- `400 validation_error`

### المواقع

#### قائمة المحافظات

المسار:

```text
GET /api/v1/governorates
```

الاستجابة الناجحة:

```json
سيُضاف بعد اعتماد بنية الاستجابة الفعلية من Backend.
```

#### مديريات المحافظة

المسار:

```text
GET /api/v1/governorates/{id}/districts
```

الاستجابة الناجحة:

```json
سيُضاف بعد اعتماد بنية الاستجابة الفعلية من Backend.
```

الأخطاء المتوقعة:

- `404 not_found`

### المتاجر

#### إنشاء متجر

المسار:

```text
POST /api/v1/stores
```

الطلب:

```json
سيُضاف بعد اعتماد الحقول الفعلية من Backend.
```

الاستجابة الناجحة:

```json
سيُضاف بعد اعتماد صيغة الاستجابة الفعلية من Backend.
```

الأخطاء المتوقعة:

- `400 validation_error`
- `401 authentication_required`
- `403 permission_denied`

### وثائق التحقق

#### إضافة وثيقة تحقق

المسار:

```text
POST /api/v1/stores/{id}/verification-documents
```

القيم المعتمدة لـ `document_type` هي:

- `identity`
- `license`
- `other`

الطلب والاستجابة:

```json
سيُضافان بعد اعتماد الصيغة الفعلية من Backend.
```

الأخطاء المتوقعة:

- `400 validation_error`
- `401 authentication_required`
- `403 permission_denied`
- `404 not_found`

### الموظفون

#### إدارة موظفي المتجر

المسارات:

```text
GET /api/v1/stores/{id}/employees
POST /api/v1/stores/{id}/employees
```

الطلب والاستجابة:

```json
ستُضاف الأمثلة بعد اعتماد الصيغة الفعلية من Backend.
```

يجب التحقق من صلاحيات الموظف المعتمدة في `DATA_DICTIONARY.md`، وعدم السماح إلا بالمالك أو المستخدم الذي يملك الصلاحية المناسبة.

### المصادقة الثنائية

#### إنشاء طلب تحقق ثنائي

المسار:

```text
POST /api/v1/admin/2fa/challenge
```

الطلب والاستجابة:

```json
ستُضاف الأمثلة بعد اعتماد الصيغة الفعلية من Backend.
```

#### التحقق من المصادقة الثنائية

المسار:

```text
POST /api/v1/admin/2fa/verify
```

الطلب والاستجابة:

```json
ستُضاف الأمثلة بعد اعتماد الصيغة الفعلية من Backend.
```

الأخطاء المتوقعة:

- `400 validation_error`
- `401 authentication_required`
- `403 permission_denied`

### قاعدة التحديث

لا تُعتبر هذه الأمثلة مكتملة أو معتمدة حتى:

1. يرسل Backend الصيغة الفعلية.
2. تُراجع الصيغة مقابل `DATA_DICTIONARY.md`.
3. تُراجع مع Frontend مقابل `SessionUser` وZod Schemas.
4. تُختبر عبر Swagger أو Postman.
5. تُسجل أي اختلافات في Issue من نوع `contract:`.

---

## عقود v0.2 الفعلية: الهوية والمواقع

تم توثيق هذه الصيغ بناءً على التنفيذ المرفوع من Backend في فرع `backend`، وعلى الأمثلة المعتمدة في Issue `#27`. يجب مطابقة الصيغ مع Swagger والاختبارات قبل اعتمادها نهائيًا بعد الدمج في `main`.

### البادئة والمصادقة

البادئة الموحدة لجميع المسارات هي:

```text
/api/v1/
```

تم ضبط CORS للواجهة على:

```text
http://localhost:5173
http://127.0.0.1:5173
```

لا يقبل التسجيل أو تحديث الملف الشخصي حقول الأدوار الممنوعة مثل:

```text
role
is_merchant
```

### تسجيل مستخدم جديد

المسار:

```text
POST /api/v1/auth/register
```

الصلاحية:

```text
AllowAny
```

بيانات الطلب:

```json
{
  "email": "user@example.com",
  "full_name": "أبرار مطيع",
  "password": "كلمة-المرور",
  "district_id": 1
}
```

يمكن إرسال `governorate_id` اختياريًا للتحقق من أن المديرية تتبع المحافظة المحددة.

لا يُقبل إرسال:

```text
role
is_merchant
```

الاستجابة الناجحة:

```text
201 Created
```

بنية الاستجابة:

```json
{
  "access": "<jwt-access-token>",
  "refresh": "<jwt-refresh-token>",
  "user": {
    "id": 1,
    "email": "user@example.com",
    "full_name": "أبرار مطيع",
    "district_id": 1,
    "district_name": "الظهار",
    "governorate_id": 1,
    "governorate_name": "إب",
    "is_active": true,
    "is_verified": false,
    "is_superuser": false,
    "admin_permissions": [],
    "owned_store_ids": [],
    "owned_stores": [],
    "employee_stores": [],
    "has_two_factor_enabled": false,
    "admin_two_factor_verified": false,
    "last_login": "2026-12-05T15:50:00+03:00",
    "created_at": "2026-12-05T15:50:00+03:00",
    "updated_at": "2026-12-05T15:50:00+03:00"
  }
}
```

يعيد التسجيل التوكن وبيانات المستخدم مباشرة لتسجيل الدخول التلقائي.

### تسجيل الدخول

المسار:

```text
POST /api/v1/auth/login
```

الصلاحية:

```text
AllowAny
```

بيانات الطلب:

```json
{
  "email": "user@example.com",
  "password": "كلمة-المرور"
}
```

الاستجابة الناجحة:

```text
200 OK
```

وتستخدم البنية نفسها لاستجابة التسجيل:

```json
{
  "access": "<jwt-access-token>",
  "refresh": "<jwt-refresh-token>",
  "user": {
    "id": 1,
    "email": "user@example.com",
    "full_name": "أبرار مطيع",
    "district_id": 1,
    "district_name": "الظهار",
    "governorate_id": 1,
    "governorate_name": "إب",
    "is_active": true,
    "is_verified": false,
    "is_superuser": false,
    "admin_permissions": [],
    "owned_store_ids": [],
    "owned_stores": [],
    "employee_stores": [],
    "has_two_factor_enabled": false,
    "admin_two_factor_verified": false,
    "last_login": "2026-12-05T15:50:00+03:00",
    "created_at": "2026-12-05T15:50:00+03:00",
    "updated_at": "2026-12-05T15:50:00+03:00"
  }
}
```

يرفض النظام المستخدم الذي تكون قيمة `is_active` لديه `false`.

### تجديد التوكن

المسار:

```text
POST /api/v1/auth/refresh
```

يستخدم `refresh` لتجديد `access` حسب إعدادات المصادقة المعتمدة في Backend.

### بيانات المستخدم الحالي

المسار:

```text
GET /api/v1/auth/me
```

يتطلب مستخدمًا مسجلًا وترويسة المصادقة:

```text
Authorization: Bearer <access-token>
```

الاستجابة الناجحة تعيد كائن المستخدم نفسه بصيغة `SessionUser`:

```json
{
  "id": 1,
  "email": "user@example.com",
  "full_name": "أبرار مطيع",
  "district_id": 1,
  "district_name": "الظهار",
  "governorate_id": 1,
  "governorate_name": "إب",
  "is_active": true,
  "is_verified": false,
  "is_superuser": false,
  "admin_permissions": [],
  "owned_store_ids": [],
  "owned_stores": [],
  "employee_stores": [],
  "has_two_factor_enabled": false,
  "admin_two_factor_verified": false,
  "last_login": "2026-12-05T15:50:00+03:00",
  "created_at": "2026-12-05T15:50:00+03:00",
  "updated_at": "2026-12-05T15:50:00+03:00"
}
```

لا يحتوي الكائن على:

```text
role
is_merchant
is_visitor
```

تُستخرج `governorate_id` و`governorate_name` من `district.governorate` للعرض فقط، ولا يوجد عمود `governorate_id` داخل `User`.

تعرض `employee_stores` العلاقات الفعالة فقط عندما تكون:

```text
employment_status = active
```

### تعديل بيانات المستخدم الحالي

المسار:

```text
PATCH /api/v1/auth/me
```

الحقول المسموح بتعديلها:

```json
{
  "full_name": "الاسم الجديد",
  "district_id": 2
}
```

يمكن إرسال `governorate_id` اختياريًا للتحقق من تبعية المديرية.

تعيد الاستجابة كائن `user` نفسه بعد التحديث.

### قائمة المحافظات

المسار:

```text
GET /api/v1/governorates
```

تعيد الواجهة السجلات الفعالة فقط:

```text
is_active = true
```

بنية الاستجابة هي `PaginatedResponse` بحجم صفحة 20:

```json
{
  "count": 1,
  "next": null,
  "previous": null,
  "results": [
    {
      "id": 1,
      "name": "إب",
      "is_active": true,
      "created_at": "2026-12-05T10:00:00+03:00",
      "updated_at": "2026-12-05T10:00:00+03:00"
    }
  ]
}
```

### قائمة مديريات المحافظة

المسار:

```text
GET /api/v1/governorates/{governorate_id}/districts
```

تعيد الواجهة المديريات الفعالة التابعة للمحافظة فقط.

بنية الاستجابة:

```json
{
  "count": 1,
  "next": null,
  "previous": null,
  "results": [
    {
      "id": 1,
      "governorate_id": 1,
      "name": "الظهار",
      "is_active": true,
      "created_at": "2026-12-05T10:00:00+03:00",
      "updated_at": "2026-12-05T10:00:00+03:00"
    }
  ]
}
```

يعيد المسار `404 not_found` إذا كانت المحافظة غير موجودة أو غير فعالة.

### بنية أخطاء v0.2

تلتزم أخطاء API بالبنية الموحدة التالية:

```json
{
  "code": "validation_error",
  "message": "رسالة الخطأ",
  "details": {}
}
```

وتستخدم البنية نفسها لأخطاء مثل:

```text
400 validation_error
401 authentication_required
403 permission_denied
404 not_found
409 conflict
```

### مصادر التحقق

تم التحقق من مسارات الهوية والمواقع من خلال:

```text
backend/config/urls.py
backend/accounts/urls.py
backend/locations/urls.py
```

كما أكد Backend توفر توثيق Swagger عبر:

```text
/api/docs/
```

وذكر نجاح:

```text
python manage.py test
```

بعدد:

```text
93 اختبارًا ناجحًا
```

تبقى هذه الصيغ بحاجة إلى التأكد من دمج فرع Backend في `main` قبل اعتبارها جزءًا نهائيًا من الإصدار.
---

## عقود v0.2 الفعلية: المتاجر ووثائق التحقق والموظفون

تم توثيق هذا القسم بناءً على:
- Issue #36 الخاصة بمسارات المتاجر ووثائق التحقق والموظفين ومراجعة الإدارة.
- ملفات Frontend الفعلية `storesService.ts` و`storeManagementService.ts`.
- أنواع Frontend في `frontend/src/types/stores.ts`.
- الصلاحيات وقيم الوثائق المعتمدة في عقود v0.2.

لا تُعتبر هذه المسارات مدمجة نهائيًا في `main` إلا بعد نجاح الاختبارات ودمج فرع Backend وفق قاعدة حالة الوثيقة في هذا الملف.

### المتاجر

#### قائمة المتاجر العامة

المسار:

```text
GET /api/v1/stores
الوصول:
زائر أو مستخدم مسجل
تُعرض المتاجر المعتمدة والفعالة للعامة.
تدعم القائمة معاملات الاستعلام التالية عند الحاجة:
page
search
district_id
governorate_id
الاستجابة الناجحة تستخدم PaginatedResponse:
{
  "count": "<number>",
  "next": "<url-or-null>",
  "previous": "<url-or-null>",
  "results": [
    {
      "id": "<number>",
      "owner_id": "<number>",
      "name": "<string>",
      "description": "<string-or-null>",
      "logo": "<url-or-null>",
      "cover_image": "<url-or-null>",
      "district_id": "<number>",
      "district_name": "<string-or-optional>",
      "governorate_id": "<number-or-optional>",
      "governorate_name": "<string-or-optional>",
      "address": "<string-or-null>",
      "status": "pending | approved | rejected | suspended",
      "is_active": "<boolean>",
      "created_at": "<ISO-8601-datetime>",
      "updated_at": "<ISO-8601-datetime>"
    }
  ]
}
إنشاء متجر
المسار:
POST /api/v1/stores
الوصول:
مستخدم مسجل
ينشأ المتجر بحالة pending حسب عقد Backend.
بيانات الطلب:
name: string
description: string اختياري
district_id: number
address: string اختياري
logo: ملف اختياري
cover_image: ملف اختياري
يُستخدم multipart/form-data عند إرسال logo أو cover_image. ويمكن استخدام JSON عندما لا توجد ملفات.
الاستجابة الناجحة تعيد بيانات المتجر وفق بنية المتجر الموثقة في قسم قائمة المتاجر.
الأخطاء المتوقعة:
400 validation_error
401 authentication_required
403 permission_denied
متاجر المستخدم
المسار:
GET /api/v1/stores/my
الوصول:
مستخدم مسجل
تعيد المسارات متاجر المستخدم، وتستخدم عناصر المتجر نفسها الموثقة في StoreDetails.
قراءة متجر محدد
المسار:
GET /api/v1/stores/{id}
الوصول:
زائر أو مستخدم مسجل حسب حالة المتجر
تعديل متجر
المسار:
PATCH /api/v1/stores/{id}
الوصول:
مالك المتجر فقط
يمكن تعديل الحقول التالية:
name
description
district_id
address
logo
cover_image
لا يغيّر التعديل حالة المتجر تلقائيًا.
يُستخدم multipart/form-data عند إرسال ملف، وapplication/json عند عدم إرسال ملفات.
الأخطاء المتوقعة:
400 validation_error
401 authentication_required
403 permission_denied
404 not_found
وثائق التحقق
إضافة وثيقة تحقق
المسار:
POST /api/v1/stores/{id}/verification-documents
الوصول:
مالك المتجر
نوع المحتوى:
multipart/form-data
بيانات الطلب:
document_type: identity | license | other
file: ملف الوثيقة
القيم المسموحة لـ document_type هي فقط:
identity
license
other
الاستجابة الناجحة تعيد وثيقة تحتوي على:
id
store_id
document_type
file
status
reviewed_by_id
review_note
created_at
reviewed_at
الحالة الأولية للوثيقة تكون pending حسب دورة المراجعة المعتمدة.
الأخطاء المتوقعة:
400 validation_error
401 authentication_required
403 permission_denied
404 not_found
عرض وثائق متجر
المسار:
GET /api/v1/stores/{id}/verification-documents
الوصول:
مالك المتجر أو مشرف مخول حسب الصلاحية
تحميل ملف وثيقة محمية
المسار:
GET /api/v1/verification-documents/{id}/file
الوصول:
صاحب الصلاحية فقط
يجب ألا تكون ملفات وثائق التحقق متاحة بروابط عامة، ولا يجوز كشفها للزوار أو لمتجر آخر.
موظفو المتجر
دعوة موظف
المسار:
POST /api/v1/stores/{id}/employees
الوصول:
مالك المتجر فقط
بيانات الطلب:
{
  "email": "<email>",
  "permissions": [
    "manage_products",
    "manage_orders"
  ]
}
تُرسل الدعوة عبر email، ولا يُستخدم user_id بدلًا منه في طلب الدعوة.
الصلاحيات المسموحة هي فقط:
manage_products
manage_orders
reply_to_conversations
view_notifications
view_analytics
manage_campaign_products
لا يُسمح بإرسال:
manage_employees
عرض موظفي المتجر
المسار:
GET /api/v1/stores/{id}/employees
الوصول:
مالك المتجر فقط
تعديل موظف
المسار:
PATCH /api/v1/stores/{id}/employees/{employee_id}
الوصول:

مالك المتجر فقط
الحقول القابلة للتعديل:
permissions
employment_status
القيم المسموحة لـ employment_status في التعديل هي:

active
suspended
ended
دعوات الموظف
عرض الدعوات:

GET /api/v1/employee-invitations
قبول أو رفض الدعوة:

POST /api/v1/employee-invitations/{employee_id}/respond
بيانات الطلب:

{
  "action": "accept | reject"
}
بعد قبول الدعوة تصبح العلاقة فعالة حسب قواعد Backend والصلاحيات المعتمدة.
مراجعة الإدارة
مراجعة المتاجر
عرض المتاجر التي تحتاج مراجعة:

GET /api/v1/admin/stores
تنفيذ مراجعة متجر:

POST /api/v1/admin/stores/{id}/review
بيانات الطلب:

{
  "status": "approved | rejected | suspended",
  "review_note": "<string>"
}
مراجعة وثائق التحقق
عرض الوثائق التي تحتاج مراجعة:

GET /api/v1/admin/verification-documents
تنفيذ مراجعة وثيقة:

POST /api/v1/admin/verification-documents/{id}/review
بيانات الطلب:

{
  "status": "approved | rejected",
  "review_note": "<string>"
}
تكون review_note إلزامية عند استخدام الحالة:
rejected
يجب تسجيل كل مراجعة متجر أو وثيقة في AuditLog حسب قواعد Backend.
الأخطاء المتوقعة لمسارات المراجعة:

400 validation_error
401 authentication_required
403 permission_denied
404 not_found
حالات الاختبار السلبية المطلوبة في Postman
يجب أن تتضمن مجموعة Postman الحالات التالية:
إرسال وثيقة بحالة rejected دون review_note، ويجب رفض الطلب بخطأ 400 validation_error.
إرسال صلاحية موظف غير معتمدة مثل manage_employees، ويجب رفض الطلب بخطأ 400 validation_error.
محاولة تعديل متجر من مستخدم ليس مالكه، ويجب رفض الطلب بخطأ 403 permission_denied.
محاولة تحميل ملف وثيقة دون الصلاحية المناسبة، ويجب رفض الطلب دون كشف الملف.
إرسال district_id أو store_id غير صالح، ويجب إعادة خطأ موحد يتبع البنية:
{
  "code": "<error-code>",
  "message": "<error-message>",
  "details": {}
}
قاعدة اعتماد عقود المتاجر
لا تُعتبر أمثلة المتاجر والوثائق والموظفين ومراجعة الإدارة مكتملة نهائيًا إلا بعد:
مطابقتها مع تنفيذ Backend الفعلي.
مراجعتها مقابل DATA_DICTIONARY.md.
مطابقتها مع خدمات وأنواع Frontend.
تجربتها عبر Swagger أو Postman.
نجاح الاختبارات المرتبطة بها.
توثيق أي اختلاف لاحق في Issue من نوع contract: أو fix:.


---

## تحديث QA لليوم الخامس: عقد المصادقة الثنائية والإدارة

تم توثيق المسارات التالية بناءً على العقد المعتمد في Issue #27. هذا القسم يثبت صيغة العقد المطلوبة، ولا يثبت اكتمال التنفيذ أو نجاح الربط الحي قبل توفر ملفات Backend وFrontend ونتائج الاختبارات.

### إعداد المصادقة الثنائية للإدارة

مسار الإعداد الأولي:

```text
POST /api/v1/admin/2fa/setup
```

الوصول:

```text
مشرف يملك الصلاحية المناسبة أو مدير رئيسي
```

الاستجابة المتوقعة عند نجاح الإعداد:

```json
{
  "method": "totp",
  "provisioning_uri": "<uri>",
  "manual_secret": "<secret>",
  "is_enabled": false
}
```

يُسمح بإظهار `manual_secret` أثناء الإعداد الأولي فقط، ولا يُكشف السر بعد تفعيل المصادقة الثنائية.

### تفعيل المصادقة الثنائية

المسار:

```text
POST /api/v1/admin/2fa/enable
```

بيانات الطلب:

```json
{
  "code": "123456"
}
```

الاستجابة المتوقعة عند نجاح التفعيل:

```json
{
  "is_enabled": true,
  "admin_two_factor_verified": true,
  "access": "<new-access-token>",
  "user": {}
}
```
### إنشاء تحدي المصادقة الثنائية

المسار:

```text
POST /api/v1/admin/2fa/challenge
```

بيانات الطلب:

```json
{
  "purpose": "admin_panel"
}
```

الاستجابة المتوقعة:

```json
{
  "challenge_id": 1,
  "purpose": "admin_panel",
  "method": "totp",
  "expires_at": "<ISO-8601-datetime>"
}
```

القيمة المعتمدة للحقل `purpose` هي:

```text
admin_panel
```

### التحقق من تحدي المصادقة الثنائية

المسار:

```text
POST /api/v1/admin/2fa/verify
```

بيانات الطلب:

```json
{
  "challenge_id": 1,
  "code": "123456"
}
```

الاستجابة المتوقعة عند نجاح التحقق:

```json
{
  "admin_two_factor_verified": true,
  "access": "<new-access-token>",
  "user": {}
}
```

بعد نجاح التحقق، تستخدم الواجهة رمز الوصول الجديد عند الحاجة. لا تمنح المصادقة الثنائية صلاحية إدارية وحدها؛ يجب أن يملك المستخدم الصلاحية الإدارية المطلوبة أيضًا.

### قواعد الوصول الإدارية

يجب على Backend التحقق من الشرطين معًا عند حماية مسارات الإدارة:

```text
الصلاحية الإدارية المناسبة
المصادقة الثنائية الناجحة
```

لا يسمح بنجاح العملية الإدارية في الحالات التالية:

```text
مستخدم يملك 2FA دون الصلاحية المطلوبة.
مشرف يملك الصلاحية دون إكمال 2FA.
مستخدم غير مصرح له يحاول الوصول إلى لوحة الإدارة.
```
### SupervisorPermission وAuditLog

يبقى مسار إدارة صلاحيات المشرفين كما هو مخطط في خريطة v0.2:

```text
GET/POST/PATCH /api/v1/admin/supervisor-permissions
```

الوصول:

```text
المدير الرئيسي فقط
```

ولا تُعتبر تفاصيل الطلب والاستجابة أو التنفيذ الفعلي لهذا المسار معتمدة هنا قبل استلام دليل Backend وSwagger والاختبارات.

يجب تسجيل العمليات الإدارية الحساسة في `AuditLog`، ومنها:

```text
مراجعة متجر.
مراجعة وثيقة تحقق.
تغيير صلاحية مشرف.
تفعيل أو تحقق 2FA عند تطبيق سجل التدقيق المعتمد.
```

### أخطاء مسارات 2FA والإدارة

تستخدم الأخطاء البنية الموحدة:

```json
{
  "code": "<error-code>",
  "message": "<error-message>",
  "details": {}
}
```

الحالات المتوقعة:

```text
400 validation_error
401 authentication_required
403 permission_denied
404 not_found
```

### حالة التحقق في اليوم الخامس

هذا القسم يوثق العقد المطلوب للمراجعة. لا تُسجل مسارات 2FA أو صلاحيات المشرفين على أنها `Implemented` قبل اكتمال الشروط التالية:

1. وجود تنفيذ Backend فعلي.
2. وجود تنفيذ Frontend فعلي.
3. تحديث Swagger.
4. نجاح اختبارات Backend وFrontend.
5. تجربة المسارات عبر Swagger أو Postman.
6. تسجيل عمليات الإدارة في AuditLog.
7. دمج التنفيذ في `main`.

---

# عقود v0.4

## المتاجر والهوية والخرائط

### قراءة متجر بالمعرف أو اسم المستخدم

```http
GET /api/v1/stores/{store_id}
```

يقبل `{store_id}` أحد القيم التالية:

- المعرف الرقمي.
- `username`.
- `@username`.

الاستجابة العامة تتضمن:

```json
{
  "id": 1,
  "name": "متجر الأسر المنتجة",
  "username": "family_store",
  "share_path": "/stores/@family_store",
  "governorate_name": "إب",
  "district_name": "الظهار",
  "latitude": null,
  "longitude": null,
  "show_on_map": false,
  "is_verified_store": false,
  "has_bank_transfer": false,
  "accepted_payment_methods": ["cash_on_delivery"]
}
```

لا تتضمن الاستجابة العامة أرقام الحسابات أو أرقام الهاتف أو بيانات واتساب.

### خريطة المتاجر

```http
GET /api/v1/stores/map
```

الوصول:

```text
زائر أو مستخدم مسجل
```

تعيد الاستجابة المتاجر التي فعّل أصحابها عرضها على الخريطة:

```json
{
  "results": [
    {
      "id": 1,
      "name": "متجر الأسر المنتجة",
      "username": "family_store",
      "logo": null,
      "governorate_name": "إب",
      "district_name": "الظهار",
      "latitude": 13.9667,
      "longitude": 44.1833,
      "share_path": "/stores/@family_store",
      "is_verified_store": true
    }
  ]
}
```

لا يظهر الموقع إلا عندما تكون:

```text
show_on_map = true
latitude موجودة
longitude موجودة
```

### حسابات الدفع

```http
GET /api/v1/stores/{store_id}/payment-accounts
POST /api/v1/stores/{store_id}/payment-accounts
```

الوصول:

```text
مالك المتجر
```

تستخدم حسابات الدفع للتحويل البنكي أو المحفظة عند تنفيذ الطلب. لا تظهر بيانات الحساب التفصيلية في الاستجابات العامة للمتجر، وتعرض الاستجابة العامة فقط:

```text
has_bank_transfer
accepted_payment_methods
```

### التوثيق الاختياري

```http
POST /api/v1/stores/{store_id}/verification-documents
DELETE /api/v1/stores/{store_id}/verification-documents/{document_id}
```

الوصول:

```text
مالك المتجر أو المشرف المخول حسب العملية
```

القيم المعتمدة لـ`document_type`:

```text
identity
license
other
social_link
text_note
```

يجب إرسال واحد على الأقل من:

```text
file
external_url
note
```

الحد الأقصى هو خمسة عناصر توثيق غير مرفوضة. يسمح الحذف فقط للوثائق غير المعتمدة.

الأخطاء المتوقعة:

```text
400 validation_error
401 authentication_required
403 permission_denied
404 not_found
409 conflict
```

### الحظر وإزالة المتابع وخروج الموظف

```http
GET /api/v1/stores/{store_id}/blocks
POST /api/v1/stores/{store_id}/blocks
DELETE /api/v1/stores/{store_id}/blocks/{user_id}
DELETE /api/v1/stores/{store_id}/followers/{user_id}
POST /api/v1/stores/{store_id}/employees/leave
```

تتطلب إدارة الحظر مالك المتجر أو موظفًا نشطًا يملك إحدى الصلاحيتين:

```text
reply_to_conversations
manage_orders
```

عند حظر مستخدم، تُحذف متابعته للمتجر تلقائيًا. ويستطيع الموظف النشط تنفيذ `leave` لنفسه فقط.

لا تكشف المسارات بيانات حساسة، وتسجل العمليات الإدارية في `AuditLog` عند الحاجة.

## أمان كلمات المرور وكلمة سر لوحة الإدارة

### طلب استعادة كلمة مرور الحساب

```http
POST /api/v1/auth/password-reset/request
```

بيانات الطلب:

```json
{
  "email": "user@example.com"
}
```

لا يكشف المسار ما إذا كان البريد موجودًا، ويعيد استجابة عامة لمنع كشف الحسابات.

### تأكيد استعادة كلمة المرور

```http
POST /api/v1/auth/password-reset/confirm
```

بيانات الطلب:

```json
{
  "email": "user@example.com",
  "otp_code": "123456",
  "new_password": "NewStrongPassword"
}
```

عند تفعيل 2FA يضاف:

```json
{
  "totp_code": "123456"
}
```

الأخطاء المتوقعة:

```text
400 validation_error
401 authentication_required
429 rate_limited
```

### تغيير كلمة مرور الحساب

```http
POST /api/v1/auth/change-password
Authorization: Bearer <access_token>
Content-Type: application/json
```

بيانات الطلب:

```json
{
  "current_password": "CurrentPassword",
  "new_password": "NewStrongPassword"
}
```

### حالة كلمة سر لوحة الإدارة

```http
GET /api/v1/admin/password/status
Authorization: Bearer <access_token>
```

الاستجابة:

```json
{
  "has_admin_password": false,
  "admin_password_verified": false
}
```

يتطلب المسار صلاحية إدارية واجتياز 2FA.

### إعداد كلمة سر لوحة الإدارة

```http
POST /api/v1/admin/password/setup
Authorization: Bearer <access_token>
Content-Type: application/json
```

بيانات الطلب:

```json
{
  "admin_password": "StrongAdminPassword"
}
```

ينشئ المشرف كلمة السر بنفسه عند أول دخول، ولا يرسلها المدير ولا يستطيع رؤيتها.

### التحقق من كلمة سر لوحة الإدارة

```http
POST /api/v1/admin/password/verify
Authorization: Bearer <access_token>
Content-Type: application/json
```

بيانات الطلب:

```json
{
  "admin_password": "StrongAdminPassword"
}
```

### تغيير كلمة سر لوحة الإدارة

```http
POST /api/v1/admin/password/change
Authorization: Bearer <access_token>
Content-Type: application/json
```

بيانات الطلب:

```json
{
  "current_admin_password": "CurrentAdminPassword",
  "new_admin_password": "NewAdminPassword"
}
```

### إعادة تعيين كلمة سر لوحة الإدارة

```http
POST /api/v1/admin/password/reset/request
POST /api/v1/admin/password/reset
```

بيانات التأكيد:

```json
{
  "otp_code": "123456",
  "totp_code": "123456",
  "new_admin_password": "NewAdminPassword"
}
```

لا تحفظ كلمات المرور أو رموز OTP أو رموز 2FA مكشوفة، ولا تظهر في الاستجابات أو سجلات `AuditLog`.

الأخطاء المتوقعة:

```text
400 validation_error
401 authentication_required
403 permission_denied
404 not_found
429 rate_limited
```

### تحديث بيانات المستخدم الحالي

يضيف المسار:

```http
GET /api/v1/auth/me
```

الحقول الآمنة الجديدة:

```json
{
  "has_admin_access": false,
  "has_admin_password": false,
  "admin_password_verified": false
}
```
## التفاعلات والمفضلة والبلاغات

### عرض مفضلات المستخدم

```http
GET /api/v1/favorites
Authorization: Bearer <access_token>
```

الوصول:

```text
مستخدم مسجل
```

يعيد المسار قائمة المنتجات المحفوظة في مفضلة المستخدم.

### إضافة مفضلة لمنتج

```http
POST /api/v1/products/{product_id}/favorite
Authorization: Bearer <access_token>
```

الوصول:

```text
مستخدم مسجل
```

### حذف مفضلة منتج

```http
DELETE /api/v1/products/{product_id}/favorite
Authorization: Bearer <access_token>
```

الوصول:

```text
مستخدم مسجل
```

### مزامنة مفضلة الزائر

```http
POST /api/v1/favorites/sync
Authorization: Bearer <access_token>
Content-Type: application/json
```

بيانات الطلب:

```json
{
  "product_ids": [1, 2, 3]
}
```

لا يجوز تكرار المنتج نفسه في مفضلة المستخدم، وتبقى المفضلة منفصلة عن الإعجاب.

### الإعجاب

```http
POST /api/v1/products/{product_id}/like
DELETE /api/v1/products/{product_id}/like
Authorization: Bearer <access_token>
```

### متابعة متجر وإلغاء المتابعة

```http
POST /api/v1/stores/{store_id}/follow
DELETE /api/v1/stores/{store_id}/follow
Authorization: Bearer <access_token>
```

### التعليقات

```http
GET /api/v1/products/{product_id}/comments
POST /api/v1/products/{product_id}/comments
Authorization: Bearer <access_token>
```

القراءة متاحة للزائر، أما إنشاء التعليق فيتطلب مستخدمًا مسجلًا.

### البلاغات

```http
POST /api/v1/products/{product_id}/reports
Authorization: Bearer <access_token>
```

يمنع Backend تكرار البلاغ المفتوح من المستخدم نفسه على الهدف نفسه.

### إدارة البلاغات

```http
GET /api/v1/admin/reports
PATCH /api/v1/admin/reports/{report_id}
Authorization: Bearer <access_token>
```

تتطلب المسارات صلاحية إدارية مناسبة مع اجتياز 2FA.

الأخطاء المتوقعة:

```text
400 validation_error
401 authentication_required
403 permission_denied
404 not_found
409 conflict
```

## العروض والحملات

### العروض

```http
GET /api/v1/offers
POST /api/v1/offers
GET /api/v1/offers/{offer_id}
PATCH /api/v1/offers/{offer_id}
DELETE /api/v1/offers/{offer_id}
```

يعرض `GET` العروض الفعالة فقط للعامة.

يتحقق Backend من:

- أن سعر الخصم أقل من السعر الأصلي.
- أن السعرين غير سالبين.
- تطابق العملة مع عملة المنتج.
- أن وقت البداية يسبق وقت النهاية.
- عدم وجود عرضين فعالين متداخلين للمنتج نفسه.
- أن `remaining_quantity` لا تتجاوز `quantity_limit` عند تحديدها.

الأخطاء المتوقعة:

```text
400 validation_error
401 authentication_required
403 permission_denied
409 conflict
```

### الحملات الفعالة

```http
GET /api/v1/campaigns/active
GET /api/v1/campaigns/active/products
```

تعرض المسارات الحملة الفعالة ومنتجاتها فقط، ولا تعرض الحملات المنتهية أو الملغاة.

### إدارة الحملات

```http
POST /api/v1/admin/campaigns
PATCH /api/v1/admin/campaigns/{campaign_id}
GET /api/v1/admin/campaigns
```

الوصول:

```text
مشرف مخول أو مدير رئيسي مع 2FA
```

### منتجات الحملة

```http
POST /api/v1/campaigns/{campaign_id}/products
DELETE /api/v1/campaigns/{campaign_id}/products/{product_id}
```

يسمح بإدارة منتجات الحملة لمالك المتجر أو الموظف النشط الذي يملك:

```text
manage_campaign_products
```

يمنع Backend إضافة المنتج نفسه إلى الحملة بطريقة مكررة أو إضافة منتج من متجر غير مخول.

## تهيئة مؤشرات التحليلات

```http
POST /api/v1/analytics/prep
Authorization: Bearer <access_token>
```

تجهز الاستجابة البيانات المطلوبة لخدمة التحليلات دون اختراع أرقام أو خلط العملات.

يجب فصل مؤشرات `SAR` عن مؤشرات `YER`، ولا تتضمن الاستجابة بيانات سرية أو بيانات متجر غير مصرح بها.
---

## الاعتماد النهائي لمؤشرات Analytics وعتبة الطلبات المرفوضة في v0.4

تم اعتماد هذا التحديث من Backend في Issue #64.

### مؤشرات Analytics الفعلية

يوفر Backend مؤشرات المتجر عبر المسار:

```http
GET /api/v1/stores/{store_id}/analytics/metrics
```

وتتضمن البيانات الفعلية:

```text
rejected_orders
total_orders
```

يجب فصل المؤشرات حسب العملة وعدم خلط بيانات:

```text
SAR
YER
```

### أولوية توصية الطلبات المرفوضة

تحسب نسبة الطلبات المرفوضة كما يلي:

```text
rejected_orders / total_orders
```

وتطبق القواعد التالية:

- إذا كانت النسبة `20%` أو أكثر، تكون الأولوية `high`.
- إذا كانت النسبة أكبر من `0%` وأقل من `20%`، تكون الأولوية `medium`.
- إذا كان `total_orders = 0`، لا تُحسب النسبة ولا تُصدر أولوية مبنية عليها.
- لا يوجد حد أدنى إضافي لعدد الطلبات في هذه القاعدة.

### البيانات المتناقضة

يرفض Backend البيانات المتناقضة، مثل تجاوز مجموع الطلبات المكتملة والمرفوضة لقيمة `total_orders`، بالاستجابة:

```json
{
  "code": "invalid_metrics",
  "message": "The provided analytics metrics are inconsistent.",
  "details": {}
}
```

ويكون رمز الاستجابة:

```text
400 Bad Request
```

### أثر القرار

لا يضيف هذا القرار حقولًا جديدة إلى عقد Analytics، وإنما يحدد دلالة قيمة `priority` اعتمادًا على `rejected_orders` و`total_orders` الفعلية التي يوفرها Backend.

لا تُعتبر اختبارات التكامل مكتملة إلا بعد تشغيل المسار والتحقق من الحالات التالية:

- `total_orders = 0`.
- نسبة رفض أقل من `20%`.
- نسبة رفض تساوي `20%`.
- نسبة رفض أكبر من `20%`.
- بيانات متناقضة تؤدي إلى `400 invalid_metrics`.

