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

أما الزائر فيستطيع البحث في جميع المحافظات.

### العروض والحملات والتفاعل — v0.4

| المسار | الطريقة | الوصول |
|---|---|---|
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
