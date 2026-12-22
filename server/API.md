# خادم العالم الرقمي على Hostinger (PHP/MySQL)

الواجهات الحالية (`login.html` و`admin/` و`portal/`) تشتغل بوضع تجريبي يحفظ في
المتصفح. الخادم في هذا المجلد جاهز للنشر: لما يتركّب على Hostinger ويتغيّر سطرا
`assets/api.js` (انظر الخطوة 8) تشتغل نفس الشاشات على قاعدة البيانات الحقيقية.

## ملفات الخادم

| الملف | وين يروح على Hostinger |
|---|---|
| `server/schema.sql` | يُستورد في قاعدة MySQL من phpMyAdmin (لا يُرفع كملف للموقع) |
| `server/api/index.php` | `public_html/api/index.php` (الموجّه: كل النقاط) |
| `server/api/lib.php` | `public_html/api/lib.php` (اتصال PDO، جلسات، تحقق) |
| `server/api/.htaccess` | `public_html/api/.htaccess` (يوجّه `/api/...` إلى index.php ويحمي config.php) |
| `server/config.example.php` | يُنسخ باسم `public_html/api/config.php` وتُعبّأ قيمه (لا يُرفع للمستودع أبدًا) |
| `server/setup.php` | `public_html/setup.php` مرة واحدة لإنشاء المالك، ثم يُحذف |

## خطوات النشر خطوة بخطوة (بدون خبرة تقنية)

1. **دومين واحد وSSL أولًا:** الموقع والـAPI على نفس الدومين (الموقع على
   `https://YOUR-DOMAIN` والواجهة على `https://YOUR-DOMAIN/api`)؛ كوكي الجلسة
   `SameSite=Strict` لا يعبر بين دومينين مختلفين، فلا يصح موقع على دومين
   وAPI على دومين ثانٍ. من لوحة Hostinger ← SSL فعّل الشهادة المجانية
   و«فرض HTTPS». كوكيّا الجلسة والحماية آمنان (Secure) فلن يعمل الدخول
   ولا CSRF على http، ولا على تجربة محلية http:// — للتجربة المحلية
   استخدم https محليًا ولا تضعف إعداد الإنتاج.
2. **أنشئ قاعدة بيانات MySQL:** اللوحة ← Databases ← MySQL Databases ← أنشئ قاعدة
   ومستخدمًا لها بكلمة مرور قوية، واربط المستخدم بالقاعدة بكل الصلاحيات.
   اكتب عندك: اسم القاعدة، اسم المستخدم، كلمة المرور (المضيف غالبًا `localhost`).
3. **استورد الجداول:** من نفس الصفحة افتح phpMyAdmin للقاعدة الجديدة ← تبويب
   Import ← اختر ملف `server/schema.sql` من جهازك ← Go. المفروض تظهر جداول مثل
   `clients` و`packages` و`users`، وفي `packages` خمس باقات معتمدة.
   إعادة الاستيراد آمنة: لا تحذف بيانات، لكنها ترجّع الباقات وأسعار الرصيد
   للقيم المكتوبة في الملف.
4. **جهّز ملف الإعدادات:** انسخ `config.example.php` وسمّ النسخة `config.php`،
   وعبّي فيها اسم القاعدة والمستخدم وكلمة المرور، و`site_origin` بدومين موقعك
   الحقيقي بالضبط (`https://YOUR-DOMAIN` بدون شرطة أخيرة، وبـ www أو بدونها
   حسب ما يفتح موقعك فعليًا)، و`setup_token` برمز عشوائي قوي تولّده بنفسك
   (32 حرفًا على الأقل). إن بقي `site_origin` على `example.com` أو غاب،
   يرفض الخادم كل POST بـ 503؛ وإن غاب `setup_token` أو كان قصيرًا/تعليميًا
   يرفض `setup.php` العمل. هذا الملف فيه أسرار: لا ترفعه إلى GitHub أبدًا
   ولا ترسله لأحد (وهو مستثنى في `server/.gitignore`).
5. **ارفع ملفات الخادم:** من مدير الملفات في Hostinger افتح `public_html` وأنشئ
   مجلدًا اسمه `api`، وارفع داخله: `index.php` و`lib.php` و`.htaccess` و`config.php`
   (الأربعة داخل `api`). ثم ارفع `setup.php` إلى `public_html` نفسه (بجانب
   `index.html`، ليس داخل `api`). تنبيه: بعض مديري الملفات يخفون `.htaccess`؛
   فعّل «إظهار الملفات المخفية» وتأكد أنه موجود داخل `api`.
6. **اختبر الخادم قبل أي شيء:** افتح في المتصفح `https://YOUR-DOMAIN/api/auth/status`
   والمفروض يظهر `{"has_owner":false}`. إن ظهر خطأ 404 فغالبًا `.htaccess` ناقص
   أو مجلد `api` في مكان غلط. وإن ظهرت رسالة عربية عن الإعدادات فراجع `config.php`.
7. **أنشئ حساب المالك:** افتح `https://YOUR-DOMAIN/setup.php` واكتب
   `setup_token` الذي وضعته في `config.php` والاسم واسم مستخدم إنجليزي
   وكلمة مرور قوية (10 أحرف على الأقل). بعد النجاح يحاول الملف حذف نفسه؛
   تأكد من مدير الملفات أنه اختفى، وإن بقي احذفه يدويًا فورًا، ثم احذف
   قيمة `setup_token` من `config.php` (أعدها فارغة) حتى لا يبقى سر إعداد
   على الخادم. بعدها افتح `auth/status` مرة ثانية والمفروض يصير
   `{"has_owner":true}`.
   لقاعدة موجودة من قبل: إعادة استيراد `schema.sql` تنشئ الجداول الجديدة
   (`rate_limits` و`auth_tokens` و`webhook_events` و`project_files`
   وجداول مهام سير العمل `tasks` و`task_stages` و`task_events`
   و`task_files` وصلاحيات `workflow.*` وبذرتها)، وبعد الاستيراد شغّل
   سطور `ALTER` المعلّقة أسفل جدول `reports` مرة واحدة لأعمدة ربط
   التقارير بالمهمة/المرحلة (`task_id` و`stage_id` و`output_data`)، وشغّل
   سطور `ALTER` المعلّقة في الملف مرة واحدة لعمودي تدقيق `activity_log`
   (`ip` و`user_id`) ولتفريد `payments.reference` بعد تنظيف أي مراجع مكررة،
   ولأعمدة حدود ملفات `packages` الثلاثة (`lim_file_mb` و`lim_files_total_mb`
   و`lim_file_count`) **قبل** إعادة الاستيراد حتى تُعبّأ قيم الباقات.
8. **اربط الموقع بالخادم:** في `assets/api.js` غيّر سطرين فقط ثم انشر الموقع:
   ```js
   var MODE = "server";
   var BASE_URL = "https://YOUR-DOMAIN/api";
   ```
   بعدها سجّل دخول المالك من `login.html?as=owner`، وأنشئ أول عميل من مركز
   التحكم واصدر له بيانات دخول، وجرّب دخوله من بوابة العملاء ورفع طلب.
9. **مجلد ملفات المشاريع:** أنشئ من مدير الملفات مجلدًا **خارج**
   `public_html` (مثل `da-storage/project-files` بجانبه) بصلاحيات 750،
   واضبط `storage_path` في `config.php` بمساره المطلق إن لم تستخدم
   الافتراضي (انظر «ملفات مشاريع العملاء» أسفل). إن تركته فارغًا ينشئ
   الخادم الافتراضي خارج `public_html` بنفسه متى سمحت الصلاحيات.
10. **نسخ احتياطي:** من phpMyAdmin ← Export صدّر القاعدة دوريًا واحفظ النسخة
    خارج الاستضافة، وفعّل النسخ الاحتياطي التلقائي من لوحة Hostinger إن توفر.
    ملفات المشاريع على القرص خارج القاعدة: انسخ مجلد التخزين معها دوريًا،
    وإلا رجعت سجلات `project_files` بلا ملفات.

## قواعد الأمان المنفذة

- كلمات المرور: `password_hash()` و`password_verify()` فقط، ولا ترجع في أي رد
  (لا `pass_hash` في `admin/all` ولا غيره). الكلمة المؤقتة للعميل ترجع مرة
  واحدة وقت الإصدار وتُلزم العميل بالتغيير أول دخول.
- الجلسة: توكن عشوائي 32 بايت في كوكي `HttpOnly; Secure; SameSite=Strict`،
  وفي القاعدة يُحفظ `sha256` له فقط. تنتهي بعد 8 ساعات، وتُلغى عند الخروج
  أو إيقاف الحساب أو إصدار كلمة مؤقتة جديدة.
- كل طلب عميل يتقيد بـ `client_id` من الجلسة؛ أي `client_id` يرسله المتصفح
  في نقاط العميل يُتجاهل.
- قفل الدخول: 5 محاولات خاطئة لنفس اسم المستخدم أو نفس IP خلال 10 دقائق
  توقف الدخول (429) حتى تخرج المحاولات من نافذة العشر دقائق.
- الاستعلامات كلها PDO مع `prepare` وربط قيم، بدون دمج نصوص من المستخدم.
- حدود الباقة تُحسب على الخادم من `usage_counts` داخل معاملة مقفولة الصف،
  ويرفض الخادم التجاوز (طلبات، صيانة، رصيد تحليل يخصم حسب `credit_costs`).
- CORS لدومين الموقع فقط من `site_origin` في الإعدادات، مع `credentials`،
  وأي POST من دومين مختلف يُرفض، وكل POST يُرفض 503 إن غاب `site_origin`
  أو بقي `example.com`. النشر الصحيح موقع + API على دومين واحد.
- CSRF لكل POST مغيّر للحالة بما فيه الدخول (انظر «تصميم CSRF» أسفل).
- `must_change` مفروض خادميًا: مستخدم بكلمة مؤقتة يُمنع 403 من كل النقاط
  عدا `POST /auth/password` و`POST /auth/logout` و`GET /auth/csrf`
  و`GET /auth/status`، مهما عرض العميل.
- حد معدل عام في جدول `rate_limits` (انظر الجدول أسفل) فوق قفل الدخول
  الحالي في `login_attempts` الذي لم يتغير.
- سجل تدقيق `activity_log` يلتقط `ip` و`user_id` مع كل حدث: دخول ناجح
  وفاشل، إصدار بيانات دخول، تغيير كلمة، إعداد مالك، تفعيل/استرجاع برمز.
  لا أسرار ولا توكنات في السجل أبدًا.
- `setup.php` يطلب `setup_token` من `config.php` ويقارنه بـ `hash_equals`،
  ويرفض إن غاب/كان فارغًا/قصيرًا/افتراضيًا، ونموذجه محمي بـ CSRF وحد معدل.
- الردود JSON، والخطأ `{ "error": "رسالة عربية" }` مع رمز HTTP مناسب
  (400 مدخلات، 401 دخول، 403 صلاحية/حد باقة، 404 غير موجود، 409 تعارض،
  429 قفل دخول، 501 غير مفعّل بعد).
- تحقق من المدخلات والأطوال والتواريخ والقيم المسموحة، وروابط تقارير
  العملاء https فقط، وإجمالي الفاتورة يُحسب على الخادم.
- ملفات المشاريع: قائمة بيضاء بالامتداد + MIME حقيقي (`finfo`) + بصمة
  محتوى (magic bytes)، واسم مخزن عشوائي خارج جذر الويب، وتنزيل مصادق
  بملكية فقط بنوع محتوى من القائمة البيضاء (انظر القسم المخصص أسفل).
- إنشاء المالك من `setup.php` مرة واحدة فقط (يرفض إن وجد مالك) ثم يحذف نفسه،
  وبعدها يُحذف `setup_token` من `config.php`.

## نقاط الواجهة

المسارات نسبة إلى `BASE_URL` المنتهي بـ `/api`.

| الطريقة | المسار | من | المدخلات | المخرجات |
|---|---|---|---|---|
| GET | `/auth/status` | الكل | — | `{ has_owner }` |
| GET | `/auth/csrf` | الكل | — | `{ csrf_token }` + كوكي `da_csrf_hash` |
| POST | `/auth/token/request` | الكل | `{ identifier, purpose }` (`activate`/`reset`) | رد موحّد `{ ok, message }` لا يكشف وجود حساب |
| POST | `/auth/token/resend` | الكل | نفس `request` | نفس الرد الموحّد (يبطل الرمز السابق) |
| POST | `/auth/token/confirm` | الكل | `{ token, new_password? }` | `{ ok, purpose }`؛ يلغي كل جلسات المستخدم |
| POST | `/auth/login` | الكل | `{ username, password, role }` | `{ session: { uid, role, name, username, client_id, must_change } }` + كوكي الجلسة |
| POST | `/auth/logout` | مسجل | — | `{ ok: true }` |
| POST | `/auth/password` | مسجل | `{ old, new }` (old اختياري لما `must_change`) | `{ ok: true }` |
| GET | `/admin/all` | المالك | — | `{ users, packages, clients, projects, requests, reports, invoices, usage, log }` بدون `pass_hash`، ومعها `rents` و`costs` لشاشة المالك الحالية |
| POST | `/admin/save` | المالك | `{ entity, data }` | السجل بعد الحفظ بنفس شكل الوضع التجريبي |
| POST | `/admin/remove` | المالك | `{ entity, id }` | `{ ok: true }` (409 إن فيه بيانات مرتبطة) |
| POST | `/admin/issue-login` | المالك | `{ client_id, username }` | `{ username, password }` مرة وحدة |
| POST | `/admin/user-active` | المالك | `{ client_id, active }` | `{ ok: true }` |
| POST | `/requests/reply` | المالك أو العميل صاحب الطلب | `{ id, text, status? }` | الطلب مع رسائله مرتبة بالوقت |
| GET | `/client/mine` | العميل | — | `{ client, package, projects, requests, reports, invoices, usage }` و`usage` كائن `{credits, maint, requests}` لشهر اليوم |
| POST | `/client/request` | العميل | `{ title, type, priority, text }` | الطلب الجديد (201)، ويرفض 403 لو تعدى حد الباقة |
| GET | `/client/limits` | العميل | — | `{ pkg, company, limits: { credits, maint, requests }, used: { credits, maint, requests } }` و`null` في الحد يعني بدون حد |
| POST | `/client/usage` | العميل | `{ action }` واحد من `manual` أو `file` أو `ai`، أو `{ tool: "maint" }` | `{ used, limit, tool, action, cost }`: الخادم يخصم `credit_costs.cost` ويرفض 403 لو الرصيد ما يكفي |
| POST | `/client/files` | العميل | `multipart/form-data`: حقل `file`، واختياريًا `project_id` (مشروع العميل نفسه) و`kind` | 201 `{ file, usage: { count, total_bytes }, limits: { file_mb, files_total_mb, file_count } }`؛ `client_id` من الجلسة فقط، و`analysis` المرسل يُتجاهل |
| GET | `/client/files` | العميل أو المالك | اختياريًا `q` بحث بالاسم، `kind`، `project_id`، `page`، `per_page` (حتى 100)؛ المالك يقدر يصفّي بـ`client_id` | `{ files, total, page, per_page, usage, limits }`؛ العميل ملفاته فقط، و`usage/limits` بقيمة `null` للمالك بلا تصفية عميل |
| GET | `/client/files/download?id=` | العميل صاحب الملف أو المالك | `id` | الملف نفسه مرفقًا باسمه الأصلي؛ ملف عميل ثانٍ يرجع 404 |
| POST | `/client/files/delete` | العميل صاحب الملف أو المالك | `{ id }` JSON (أو حقل نموذج `id`) | `{ ok: true }` ويحذف السجل والملف من القرص |
| GET | `/workflow/tasks` | عميل (`workflow.view`) أو فريق (`workflow.view`) | اختياريًا `status`، `q`، `page`، `per_page` (حتى 100)؛ الفريق بـ`workflow.manage` يقدر يصفّي بـ`client_id` | `{ tasks, total, page, per_page, scope }` وكل مهمة مع مراحلها وعدّاد إنجازها؛ العميل مهام منشأته فقط، والفريق بلا `manage` المسندة إليه فقط |
| POST | `/workflow/tasks` | العميل لمنشأته، أو فريق `workflow.manage` لأي منشأة | `{ title, goal, goal_type?, due_date?, stages?, file_ids?, client_id? }` (`client_id` للفريق فقط ويُتجاهل من العميل) | 201 تفاصيل المهمة؛ بلا `stages` تُقترح مراحل حسب `goal_type` أو كلمات الهدف، و`file_ids` لازم كلها تخص المنشأة |
| GET | `/workflow/task?id=` | صاحب المنشأة أو فريق مخوّل | `id` | `{ task, stages, files, events, reports }`؛ غير المخوّل 404 مثل غير الموجود |
| POST | `/workflow/stage/update` | `workflow.manage`، أو الموظف المسند إليه، أو عميل المنشأة باعتماد | `{ stage_id, status?, due_date?, notes?, output?, comment?, assignee_*?, agent_*?, title? }` | `{ stage, detail }`؛ العميل فقط اعتماد `awaiting_client` إلى `done` أو طلب تعديل إلى `running` بتعليق، والمسند إليه لا يعيد الإسناد |
| POST | `/workflow/stages` | فريق `workflow.manage` | `{ task_id, stage: { title, agent_key/agent_name أو assignee_*, status?, due_date?, notes?, output?, sort_order? } }` (أو حقول المرحلة مباشرة) | 201 `{ stage, detail }` |
| POST | `/workflow/report` | فريق `reports.manage` أو `workflow.manage` | `{ title, kind?, url?, note?/output?, data?, period?, published?, client_id?/task_id?/stage_id? }` | 201 `{ report, detail }`؛ المنشأة تُشتق من المهمة/المرحلة وأي تعارض يُرفض، وحدث خط زمني عند الربط بمهمة |
| GET | `/public/costs` | الكل | — | `{ manual, file, ai }` |
| GET | `/public/rents` | الكل | — | قائمة أسعار الإيجار مباشرة (مصفوفة) كما تتوقعها `DA.rents()` |
| POST | `/admin/costs` | المالك | `{ manual, file, ai }` | الأسعار بعد الحفظ |
| GET | `/public/geocode?code=RRRD2929` | الكل | — | **غير مفعّل بعد: 501** برسالة عربية (يحتاج مفتاح سبل في الخادم وحد 30 طلب/ساعة لكل IP عند تفعيله) |
| POST | `/client/ai` | العميل | `{ tool, rows }` | **غير مفعّل بعد: 501** برسالة عربية (مفتاح نموذج الذكاء الاصطناعي يُحفظ في الخادم فقط عند تفعيله، ولا يصل للمتصفح أبدًا) |

`entity` واحد من: `clients`، `packages`، `projects`، `requests`، `reports`،
`invoices`، `rents`.

## تصميم CSRF (اتفاق الخادم والعميل)

1. قبل أي POST ينادي العميل `GET /auth/csrf`: الخادم يولّد توكنًا عشوائيًا
   32 بايت، يضبط كوكي `da_csrf_hash=sha256(token)` بـ
   `HttpOnly; Secure; SameSite=Strict; Path=/`، ويرجع `{ csrf_token }`.
2. العميل يحتفظ بالتوكن في الذاكرة ويرسله مع كل POST في هيدر
   `X-CSRF-Token` (مع `credentials` حتى يصل الكوكي).
3. الخادم يتحقق `hash_equals(cookie, sha256(header))` وإلا 403 عربي؛
   عندها يعيد العميل جلب `GET /auth/csrf` مرة ويعيد المحاولة.
4. يشمل ذلك `login` ونقاط الرموز؛ لا POST بلا توكن. نموذج `setup.php`
   بنفس الآلية: GET يضبط الكوكي ويضمّن حقل `csrf_token` مخفيًا.
5. كوكي Secure لا يُحفظ على `http://` محليًا؛ التجربة المحلية تحتاج https
   ولا تُزال Secure من الإنتاج لأجلها.

## حدود المعدل (429 عربي عند التجاوز)

| النقطة | الحد لكل IP |
|---|---|
| `GET /public/costs` و`GET /public/rents` | 120 / دقيقة |
| `GET /auth/status` و`GET /auth/csrf` | 60 / دقيقة |
| `POST /client/request` | 20 / ساعة لكل مستخدم |
| `POST /client/files` (رفع) | 30 / ساعة لكل مستخدم |
| `GET /client/files` | 120 / دقيقة لكل مستخدم |
| `GET /client/files/download` | 120 / ساعة لكل مستخدم |
| `POST /client/files/delete` | 60 / ساعة لكل مستخدم |
| `POST /requests/reply` | 60 / ساعة لكل مستخدم |
| `GET /workflow/tasks` و`GET /workflow/task` | 120 / دقيقة لكل مستخدم |
| `POST /workflow/tasks` (إنشاء مهمة) | 30 / ساعة لكل مستخدم |
| `POST /workflow/stage/update` | 120 / ساعة لكل مستخدم |
| `POST /workflow/stages` و`POST /workflow/report` | 60 / ساعة لكل مستخدم |
| `POST /auth/token/request` و`resend` | 5 / ساعة، و3 / ساعة لكل معرّف |
| `POST /auth/token/confirm` | 10 / ساعة |
| `setup.php` POST | 10 / ساعة |
| الدخول | قفل `login_attempts` الحالي: 5 خاطئة / 10 دقائق (لم يتغير) |

## رموز التفعيل واسترجاع كلمة المرور

- `identifier` اسم مستخدم أو بريد/جوال العميل المسجل؛ `purpose` إما
  `activate` (حساب ما زال `must_change`) أو `reset`.
- الرد موحّد دائمًا سواء وُجد الحساب أم لا، والتوكن العشوائي (32 بايت)
  يُحفظ `sha256` له فقط في `auth_tokens` بانتهاء 30 دقيقة، ويُبطل أي رمز
  سابق غير مستخدم لنفس الغرض. التوكن لا يظهر في رد ولا سجل.
- **الإرسال غير مهيأ بعد:** `mail_provider` و`sms_provider` فارغان في
  الإعدادات ودالة `da_send_auth_token` stub ترجع «غير مهيأة» دون تسريب.
  قبل عرض شاشة «نسيت كلمة المرور» للعملاء لازم اختيار مزود بريد/رسائل
  وتنفيذ الإرسال بمفاتيحه في `config.php` على الخادم فقط.
- `confirm`: يتحقق من البصمة والانتهاء وعدم الاستخدام، يطلب كلمة جديدة
  للاسترجاع (وللتفعيل ما دام `must_change`)، يصفّر `must_change`، يعلّم
  `used_at`، يبطل بقية الرموز، ويلغي كل جلسات المستخدم؛ ثم يسجل دخوله
  من جديد بالكلمة الجديدة (لا دخول تلقائي).

## شكل البيانات

نفس حقول `assets/api.js` في الوضع التجريبي، والخادم يحوّل أعمدة القاعدة لها:

- `requests.messages` = `[{ from, text, at }]` مرتبة بالوقت (`at` بالمللي ثانية)،
  ومعها مرادفات `sender/body` و`created_at/updated_at` لمن يحتاجها.
- `clients.start/end` من `start_date/end_date` (ويرجع الاسمين)، وفيها
  `activity` و`contact_name` الاختياريان.
- `projects.start/due` و`projects.stages` = `[{ name, done, date }]`.
- `reports.date` من `published`، و`invoices.desc` من `description` (ويرجع الاسمين).
- `packages.limits` = `{ credits, maint, requests, file_mb, files_total_mb,
  file_count }` و`null` يعني بدون حد.
  `credits` رصيد تحليل مشترك، وكل استخدام يخصم حسب `credit_costs`.
- الباقات المعتمدة في `schema.sql`: التجربة المجانية 0 مرة واحدة (4/3/1)،
  الانطلاقة 2,990 مرة واحدة (30/20/5)، المتابعة الشهرية 790 شهريًا (30/20/5)،
  النمو 5,990 مرة واحدة (150/100/20)، المتكامل بعرض سعر شهريًا وبدون حدود.
  الأسعار قبل الضريبة.

## ملفات مشاريع العملاء

النقاط الأربع في جدول النقاط أعلاه. الرفع للعميل فقط و`client_id` من
جلسته حصرًا (أي `client_id` مرسل في الرفع يُتجاهل، والمالك لا يرفع باسم
عميل)؛ المالك يقرأ القائمة وينزّل ويحذف ملفات العملاء لعمله عليها.
العميل الموقوف/المنتهي لا يرفع (نفس قاعدة الطلبات والرصيد)، و`must_change`
وCSRF و`site_origin` تنطبق مركزيًا مثل بقية النقاط. أحداث الرفع والتنزيل
والحذف تُسجَّل في `activity_log` بالاسم الأصلي والمستخدم وIP.

### حدود الباقات والسقوف العامة

| الباقة | أكبر ملف | إجمالي ملفات العميل | عدد الملفات |
|---|---|---|---|
| التجربة المجانية `free` | 5 MB | 50 MB | 10 |
| الانطلاقة `start` | 25 MB | 500 MB | 50 |
| المتابعة الشهرية `followup` | 25 MB | 500 MB | 50 |
| النمو `growth` | 100 MB | 5,000 MB | 200 |
| المتكامل `pro` | 250 MB | بدون حد باقة | بدون حد باقة |

القيم في أعمدة `packages` (`lim_file_mb` و`lim_files_total_mb`
و`lim_file_count`، و`NULL` = بدون حد) وتظهر في `packages.limits` بمفاتيح
`file_mb` و`files_total_mb` و`file_count`، و`GET /client/limits` يضيف
`files: { count, total_bytes }`. فوقها سقوف عامة اختيارية في `config.php`
(`max_file_mb` افتراضيًا 250، و`max_files_total_mb` و`max_file_count`
صفر = لا سقف إضافي) والأصغر بين حد الباقة والسقف يطبق. الفحص الحاسم
داخل معاملة تقفل صف العميل (`SELECT ... FOR UPDATE`) ثم تعدّ الملفات
وتجمع أحجامها، فلا يتجاوز رفعان متزامنان الحد؛ وعند أي فشل بعد نقل
الملف يُحذف من القرص حتى لا يبقى يتيمًا. الحجم يُقاس فعليًا من القرص
لا من المتصفح.

### التحقق من الملف

- امتدادات قائمة بيضاء فقط: `xlsx, xls, csv, png, jpg, jpeg, webp, gif,
  pbix, pbit, twbx, twb, hyper, pdf, pptx, ppt, docx, doc, zip, json,
  parquet`. SVG والتنفيذيات وكل ما عداها مرفوض، وكذلك امتداد وسيط خطر
  مثل `file.php.xlsx`، والأسماء المخفية والمسارات.
- MIME حقيقي بـ`finfo` لازم يطابق الامتداد، وفوقه بصمة محتوى
  (magic bytes): `PK` للصيغ المضغوطة (xlsx/docx/pptx/pbix/pbit/twbx/zip)،
  OLE لـxls/doc/ppt، وتواقيع PNG/JPG/GIF/WEBP، و`%PDF-`، و`PAR1` في أول
  Parquet وآخره. `csv` نصي بلا NUL (يُقبل UTF-16 بعلامة BOM)، و`twb`
  XML بجذر `<workbook` وبلا NUL، و`json` لازم JSON صالحًا كاملًا وبحد
  20 MB حتى لا يُقرأ في الذاكرة (الأكبر يُرفع ZIP). `hyper` بلا بصمة
  عامة موثقة فيعتمد على `finfo` والقائمة البيضاء والتخزين الآمن.
- `kind` اختياري من: `data, image, bi, document, archive, other`، وإن
  غاب يُشتق من الامتداد. `analysis` الذي يرسله العميل **غير موثوق
  فيُتجاهل ولا يُخزَّن**؛ عمود `analysis` في `project_files` مخصص
  لتحليل يُعاد حسابه على الخادم لاحقًا، ويرجع `null` حتى يُنفَّذ.
- يُحفظ الملف باسم عشوائي 32 بايت hex + الامتداد الآمن، مع `sha256`
  لمحتواه في السجل. `stored_name` لا يخرج في أي رد أبدًا.

### مجلد التخزين وصلاحياته

- الأفضل خارج جذر الويب تمامًا: `storage_path` في `config.php` بمسار
  مطلق مثل `/home/u123456789/da-storage/project-files` (بجانب
  `public_html` لا داخله). فارغ = الافتراضي `da-storage/project-files`
  فوق `public_html`، وينشئه الخادم بصلاحيات 750 إن سمحت الاستضافة،
  والملفات تُحفظ 640. المجلد لازم يكون قابلًا لكتابة مستخدم PHP وغير
  قابل للتنفيذ منه، ولا يُربط برابط عام أبدًا.
- دفاع إضافي: الخادم يضع في مجلد التخزين `.htaccess` يمنع الوصول
  (`Require all denied`) و`index.html` فارغًا. إن كان المجلد داخل جذر
  الويب وتعذر وضع الحماية يرفض الرفع/التنزيل 503 بدل العمل مكشوفًا،
  لكن الخارجي يبقى المطلوب إنتاجيًا.
- التنزيل فقط عبر `GET /client/files/download?id=` بعد جلسة وملكية
  (ملف عميل ثانٍ = 404 بلا كشف وجوده)، بـ`Content-Disposition: attachment`
  واسم ASCII بديل + `filename*` بترميز UTF-8، و`Content-Type` من القائمة
  البيضاء بالامتداد لا من المستخدم ولا القاعدة، و`nosniff` و
  `Content-Security-Policy: sandbox` وبلا تخزين مؤقت. لا دعم
  Range/استئناف تنزيل حاليًا.

### إعدادات php.ini للرفع

حد الباقة الأكبر 250 MB لا يعمل إن كانت حدود PHP أصغر؛ من لوحة Hostinger
← PHP Configuration (أو `.htaccess`/`php.ini` حسب الخطة) اضبط:

```ini
upload_max_filesize = 250M
post_max_size = 260M
memory_limit = 512M
max_execution_time = 300
max_input_time = 300
max_file_uploads = 5
```

`post_max_size` لازم أكبر من `upload_max_filesize` وإلا وصل الطلب فارغًا.
الخادم لا يقرأ الملف كاملًا في الذاكرة (البصمة والتنزيل متدفقان، وJSON
محدود 20 MB)، لكن رفع 250 MB على اتصال بطيء يحتاج زمن إدخال كافيًا.
إن كانت خطة الاستضافة تحدّ الرفع بأقل من ذلك فالحد الفعلي هو حد الخطة،
ويُخفَّض `max_file_mb` في `config.php` وحدود الباقات لما يوافقه بدل
وعد العملاء برقم لا يصل.

### خطوة إنتاج لاحقة: فحص الفيروسات

لا فحص ClamAV منفذًا حاليًا ولا يُدّعى. قبل فتح الرفع لعملاء حقيقيين
بأحجام كبيرة: فعّل فحصًا خادميًا (ClamAV بـ`clamdscan` إن توفر على
الخادم، أو خدمة فحص) عند الرفع أو بمهمة مجدولة على مجلد التخزين،
واعزل/احذف المصاب وسجّله في `activity_log`، ولا تقدّم ملفًا لم يُفحص
لأي أداة تفك ضغطه أو تفتحه تلقائيًا. حتى يُنفَّذ، الحماية الحالية هي
القائمة البيضاء والبصمة والتخزين خارج الويب والتنزيل كمرفق فقط،
والملفات لا تُنفَّذ ولا تُفك على الخادم.

### ربط الواجهة لاحقًا

- الرفع: `FormData` بحقل `file` (و`project_id`/`kind` اختياريًا) مع
  `credentials: "include"` وهيدر `X-CSRF-Token` من `GET /auth/csrf`
  مثل بقية POST، و**بدون** ضبط `Content-Type` يدويًا حتى يضع المتصفح
  حد الـmultipart بنفسه. لا ترسل `client_id` ولا تعتمد على `analysis`.
- القائمة: `GET /client/files?q=&kind=&page=&per_page=` وتعرض `usage`
  مقابل `limits` (`null` = بدون حد). التنزيل رابط عادي لنفس الدومين
  `download_url` المرجع مع كل ملف (كوكي الجلسة يصل معه). الحذف
  `POST /client/files/delete` بـJSON `{ id }` وهيدر CSRF.
- رسائل الرفض عربية جاهزة للعرض كما هي (حد باقة 403، حجم 413، نوع
  غير مسموح 400، حد معدل 429).

## ما يحتاجه ربط app.html والأدوات بالخادم لاحقًا

شاشات الدخول والمالك والبوابة تعمل بتغيير سطري `api.js` فقط. أما أدوات
الصفحة الرئيسية و`app.html` ففيها أجزاء متزامنة من الوضع التجريبي تحتاج
تعديلًا صغيرًا عند الربط، ولم تُعدّل في هذه المرحلة:

- `DA.portalLimits()` متزامنة وتقرأ المتصفح؛ في وضع الخادم تحتاج نسخة
  غير متزامنة تجلب `GET /client/limits` (وتحوّل `null` إلى «بدون حد»)،
  وعند كل استخدام ترسل `POST /client/usage` بدل تعديل نسخة المتصفح،
  وتعرض رسالة الرفض العربية عند تجاوز الحد.
- `DA.costs()` و`DA.freeCredits()` متزامنتان؛ في وضع الخادم تُجلب الأسعار
  من `GET /public/costs` مرة عند تحميل الصفحة وتُحفظ في الذاكرة.
- `DA.rents()` تعمل على الخادم كما هي، لكنها ترجع أسعار المالك فقط؛ دمجها
  مع `data/rents.json` المنشورة يبقى قرارًا عند الربط (إما يستمر الدمج في
  المتصفح أو تُستورد المنشورة إلى جدول `rents`).
- `DA.geocodeShort()` وزر التحليل بالذكاء الاصطناعي سيعرضان رسالة 501
  العربية حتى تُفعّل النقطتان بمفاتيحهما في الخادم.
- جلسة المتصفح المحفوظة تنتهي بعد 8 ساعات مثل كوكي الخادم؛ عند انتهاء
  كوكي الخادم قبلها ترجع النقاط 401 وتحتاج الشاشات تحويلًا لصفحة الدخول.

## بوابة الدفع: خطوة لاحقة (غير منفذة)

لا دفع إلكتروني في هذه المرحلة، ولا تُحفظ بيانات بطاقات عندنا أبدًا.
عند التفعيل يُختار مزود سعودي واحد (Moyasar أو Tap أو HyperPay) ويُربط كالتالي:

1. حساب تاجر عند المزود ومفاتيحه السرية في `config.php` على الخادم فقط.
2. نقطة إنشاء عملية دفع للفاتورة/الاشتراك ترجع رابط صفحة دفع المزود،
   ويُسجَّل صف `payments` بحالة `pending` ومرجع العملية.
3. Webhook من المزود على الخادم يتحقق من التوقيع، ثم يحدّث `payments`
   إلى `paid/failed` والفاتورة إلى «مدفوعة» والاشتراك إلى `active`
   بفترة جديدة. التأكيد من الـ Webhook فقط، لا من رجوع المتصفح.
4. التجديد التلقائي للمتابعة الشهرية عبر اشتراكات المزود أو دفعات مجدولة،
   مع فواتير ضريبية وإشعارات قبل الخصم وإلغاء من البوابة.

الجداول جاهزة من الآن: `subscriptions` و`payments` (ومرجعها `reference`
فريد عند وجوده، مع سماح MySQL بـ NULL مكررة) و`webhook_events` في
`schema.sql`. لا توجد نقطة webhook منفذة ولا ادعاء تنفيذ بوابة؛ أي نقطة
webhook مستقبلية لازم تتحقق من توقيع المزود قبل أي معالجة، وتسجّل الحدث
في `webhook_events` وتعالجه idempotently اعتمادًا على
`UNIQUE(provider, event_id)` حتى لا يتكرر أثر الحدث نفسه. نقطة الـwebhook
وحدها ستُستثنى من CSRF/كوكي الجلسة لأن المزود يناديها، ويقوم تحقق
التوقيع مقام الحماية.

## نقاط مقترحة للمرحلة الجاية (الجداول جاهزة، النقاط غير منفذة)

- الاشتراكات: `GET /client/subscription`، `POST /admin/subscriptions/save`
  (تفعيل/إيقاف/تمديد فترة)، وربط حالة العميل وباقته بالاشتراك النشط بدل
  التعديل اليدوي، وتنبيه قبل انتهاء الفترة.
- تذكيرات الانتهاء: `GET/POST /client/reminders`، `POST /client/reminders/done`،
  `POST /admin/reminders/save`، ومهمة مجدولة (Cron في Hostinger) ترسل
  التنبيه قبل `lead_days` من `due_date` (بريد/واتساب حسب المتاح).
- متابعة الجهات الحكومية: `GET /public/gov-items` لقرارات وأخبار الجهات
  المنشورة في الموقع، و`POST /admin/gov-items/save` لإدارتها من مركز التحكم.

## الأدوار والصلاحيات الرسمية (صفحة الأدمن)

صفحة الأدمن الرسمية هي `admin/` (واجهة `admin/index.html` + `admin/admin-app.js`).
في الوضع التجريبي تعمل على بيانات `dw_saas_v1` نفسها في المتصفح: حسابات
الأدمن والفريق في `adminUsers`، ومصفوفة الأدوار في `rolePermissions`،
وسجل النشاط في `adminLog`، وتقارير العميل الصادرة في `tenant.reports`.
الفرض في الواجهة إخفاء/تعطيل فقط؛ **الفرض الملزم خادمي** كما يلي.

### الأدوار والصلاحيات

الأدوار: `owner` مالك، `ops_manager` مدير عمليات، `analyst` محلل بيانات،
`support` دعم، `accountant` محاسب، `client` عميل منشأة، `viewer` مشاهد.
الصلاحيات: `users.view`، `users.manage`، `tenants.manage`، `plans.manage`،
`billing.manage`، `files.upload`، `files.download`، `files.delete`،
`support.manage`، `reports.manage`، `gov.manage`، `settings.manage`،
`audit.view`، ولسير العمل `workflow.view` و`workflow.manage` و
`workflow.approve`. الجداول في `schema.sql`: `roles` و`permissions` و
`role_permissions` و`user_permissions` وعمود `users.role_key`، مع بذرة
المصفوفة الافتراضية نفسها في واجهة الأدمن.

قواعد الفرض في `server/api/lib.php` (`da_user_permissions` و
`da_has_permission` و`da_require_permission`):

- المالك (`role='owner'` أو `role_key='owner'`) يملك كل الصلاحيات دائمًا.
- إن وجدت صفوف في `user_permissions` للمستخدم فهي صلاحياته النهائية
  (تخصيص يتجاوز دوره)، وإلا صلاحيات دوره من `role_permissions`.
- قاعدة قديمة بلا جداول الصلاحيات: المالك فقط، ولا فتح صامت لغيره.
  لقاعدة موجودة شغّل مرة واحدة:
  `ALTER TABLE users ADD COLUMN role_key VARCHAR(30) NOT NULL DEFAULT 'client' AFTER role;`
  ثم `UPDATE users SET role_key='owner' WHERE role='owner';` واستورد جداول
  الصلاحيات وبذرتها من `schema.sql`.
- مستخدم الفريق على الخادم: صف في `users` بـ`role='client'` و
  `client_id=NULL` و`role_key` لدوره (مثل `analyst`) وكلمة مؤقتة
  `must_change=1`؛ نقاط العميل الخاصة بمنشأة ترفضه لعدم وجود `client_id`،
  ونقاط الأدمن تسمح له بقدر صلاحياته فقط.

### فرض الصلاحية على النقاط الحالية

| النقطة | الصلاحية المطلوبة |
|---|---|
| `GET /admin/all` | `users.view` |
| `POST /admin/save` و`/admin/remove` | حسب الكيان: عملاء/مشاريع `tenants.manage`، باقات `plans.manage`، فواتير `billing.manage`، تقارير `reports.manage`، طلبات `support.manage`، إيجارات `settings.manage` |
| `POST /admin/issue-login` و`/admin/user-active` | `users.manage` |
| `POST /admin/costs` | `settings.manage` |
| `POST /requests/reply` | العميل صاحب الطلب، أو فريق بصلاحية `support.manage` (يُسجَّل رده كطرف المنصة ويستطيع تغيير الحالة) |
| `GET /client/files` و`/client/files/download` | العميل ملفاته فقط، أو فريق بصلاحية `files.download` |
| `POST /client/files/delete` | العميل ملفه فقط، أو فريق بصلاحية `files.delete` |
| `POST /client/files` (رفع) | العميل صاحب المنشأة فقط من جلسته؛ رفع الأدمن التجريبي في الواجهة يحفظ ملخصًا في `tenant.files` بنفس حقول السجل، ونقطة الدمج الخادمية هي هذه النقطة نفسها عند ربط حساب المنشأة |
| `GET /workflow/tasks` و`GET /workflow/task` | `workflow.view` مع نطاق: عميل منشأته فقط، فريق بـ`workflow.manage` الكل، فريق بدونه المسندة إليه فقط (والتفاصيل لغير المخوّل 404) |
| `POST /workflow/tasks` | العميل لمنشأته بـ`workflow.view`، أو فريق `workflow.manage` لأي منشأة |
| `POST /workflow/stage/update` | `workflow.manage` للكل، أو الموظف المسند إليه لمرحلته دون إعادة إسناد، أو عميل المنشأة بـ`workflow.approve` للاعتماد/طلب التعديل فقط |
| `POST /workflow/stages` | `workflow.manage` |
| `POST /workflow/report` | `reports.manage` أو `workflow.manage` (فريق فقط) |

إدارة الأدوار نفسها (تعديل المصفوفة وتخصيص مستخدم وإنشاء فريق) منفذة
حاليًا في واجهة الأدمن التجريبية؛ نقاطها الخادمية المقترحة عند الربط:
`GET /admin/roles` و`POST /admin/roles/save` و`POST /admin/users/save`
وكلها بصلاحية `users.manage`، وتكتب في الجداول أعلاه وتُسجَّل في
`activity_log`. كلمات المرور المؤقتة تظهر مرة واحدة ولا تُرسل عبر واتساب،
و`must_change` مفروض خادميًا قبل أي نقطة أخرى.

## مهام وخط سير الوكلاء (workflow)

مهمة تطلبها منشأة أو ينشئها الفريق لها، وتمر بمراحل مسندة لوكلاء أو بشر
حتى اعتماد العميل والتسليم، مع خط زمني وملفات مرتبطة وتقارير ناتجة.
النقاط الست في جدول النقاط أعلاه، وكلها جلسة + CSRF للـPOST +
`must_change` + حد معدل + أخطاء عربية مثل بقية الخادم، وكل تغيير يولّد
حدثًا في `task_events` داخل معاملة التغيير نفسها وسجلًا في
`activity_log`.

### الجداول

| الجدول | أهم الحقول والربط |
|---|---|
| `tasks` | `client_id` المنشأة المالكة (FK حذف متسلسل)، `title`، `goal` نص الهدف، `goal_type` (`general/dashboard/report/feasibility/website/hr_gov/content/finance`)، `status` مشتقة (`new/in_progress/awaiting_client/blocked/done`)، `due_date`، `created_by` (FK يصفّر عند حذف المستخدم)، `completed_at` وتواريخ الإنشاء/التحديث. فهارس على (المنشأة، الحالة، الموعد) و(الحالة، الموعد) والمنشئ |
| `task_stages` | `task_id` + `client_id` (نسخة ملكية المهمة لفحص صارم)، `sort_order`، `title`، `agent_key`/`agent_name`، `assignee_type` (`agent`/`human`)، `assignee_user_id` اختياري (FK يصفّر عند حذف المستخدم)، `assignee_name`/`assignee_role`، `status` (`waiting/running/awaiting_client/done/blocked`)، `due_date`، `notes`، `output`، و`started_at`/`completed_at`/تواريخ. فهارس على (المهمة، الترتيب) و(المسند، الحالة) و(المنشأة، الحالة) و(الوكيل، الحالة) |
| `task_events` | `task_id`، `stage_id` اختياري، `client_id`، `type` (مثل `task_created` و`stage_status` و`stage_approved` و`stage_changes_requested` و`stage_added` و`files_linked` و`report_added`)، `body` نص عربي، `actor_user_id` + لقطة `actor_name`، ووقت الحدث |
| `task_files` | ربط `task_id` (+`stage_id` اختياري) بملف `project_files`، مع `client_id` و`added_by`؛ فريد على (المهمة، الملف)، وحذف الملف يحذف الرابط فقط وحذف المهمة لا يحذف الملف |
| `reports` (أعمدة مضافة) | `task_id` و`stage_id` اختياريان (FK يصفّر عند حذف المهمة/المرحلة فالتقرير يبقى للمنشأة) و`output_data` JSON لحمولة داشبورد/ناتج منظمة؛ بقية أعمدة التقارير ونقاطها القديمة كما هي |

حالة المهمة يشتقها الخادم من مراحلها عند كل تغيير ولا تُرسل من
المتصفح: أي مرحلة `awaiting_client` تجعلها بانتظار العميل، ثم `blocked`
بلا مرحلة جارية تجعلها متعثرة، ثم إنجاز كل المراحل `done` (ويُضبط
`completed_at`)، ثم أي جارية/منجزة جزئيًا `in_progress`، وإلا `new`.
إضافة مرحلة لمهمة منجزة ترجعها لقيد التنفيذ تلقائيًا.

### الصلاحيات والمناظير

بذرة `role_permissions` في `schema.sql`: المالك الكل (من `SELECT` على
`permissions`)، `ops_manager` الكل (`view+manage+approve`)، `analyst`
عرض+إدارة، `support` و`accountant` و`viewer` عرض، `client`
عرض+اعتماد. تخصيص `user_permissions` القائم يتجاوز الدور كالمعتاد، فمن
له تخصيص لا تصله صلاحيات `workflow.*` حتى تُضاف له يدويًا.

- **منظور العميل:** قائمة وتفاصيل مهام منشأته فقط (`client_id` من
  الجلسة وأي مرسل يُتجاهل) بـ`workflow.view`، وإنشاء مهمة لمنشأته
  (المنشأة الموقوفة/المنتهية لا تنشئ، مثل الطلبات والملفات). مراحل
  يقترحها بنفسه تُقيَّد خادميًا: حالتها `waiting` دائمًا، بلا `output`،
  وبلا إسناد لحساب موظف بعينه. التغيير الوحيد المسموح له على مرحلة
  قائمة هو الاعتماد بـ`workflow.approve`: من `awaiting_client` إلى
  `done` (اعتماد) أو إلى `running` (طلب تعديل) بشرط تعليق يشرح
  التعديل؛ أي حقل آخر مرسل (موعد/مخرجات/إسناد...) يُرفض 403، ومرحلة
  ليست بانتظار اعتماده 409، ومرحلة منشأة ثانية 404.
- **منظور الأدمن/الإدارة** (`workflow.manage`: مالك ومدير عمليات
  ومحلل): كل المهام مع تصفية اختيارية بمنشأة، إنشاء لأي `client_id`
  موجود (حتى لمنشأة موقوفة، عمل إداري)، إضافة مراحل، وتحديث أي مرحلة
  بما فيه إعادة الإسناد (وكيل/بشري/حساب موظف) والعنوان والموعد
  والملاحظات والمخرجات والحالة.
- **منظور الموظف** (`workflow.view` بلا `manage`: دعم ومحاسب ومن
  خُصّص له العرض): يرى فقط المهام المسندة إليه مرحلة منها، ويحدّث
  مرحلته هو (حالة/موعد/ملاحظات/مخرجات/تعليق خط زمني) دون إعادة إسناد
  — أي محاولة تغيير مسند/وكيل/عنوان بقيمة مختلفة 403. `viewer` عرض
  فقط حتى لو أُسندت إليه مرحلة. تفاصيل مهمة غير مخوّل لها 404 بلا كشف
  وجودها، وكذلك تحديث مرحلة لا تخصه.

### الإنشاء والمراحل المقترحة والملفات

`POST /workflow/tasks` يقبل `title` و`goal` إلزاميين، و`goal_type`
اختياريًا؛ غيابه يُستنتج من كلمات مفتاحية عربية/إنجليزية في
العنوان/الهدف (جدوى، لوحة/داشبورد/مؤشرات، موقع/تطبيق، موارد
بشرية/قوى/ترخيص، محتوى/تسويق، تسعير/تكاليف، تقرير) وإلا `general`.
بلا `stages` تُولَّد 4–5 مراحل مقترحة حسب النوع (جمع/تحقق، تنفيذ،
مراجعة جودة، ثم مرحلة بشرية «اعتماد العميل والتسليم») كلها `waiting`
— لا ادعاء بدء عمل — وموعد المهمة يروح لمرحلة الاعتماد الأخيرة.
`agent_key` أسماء مقترحة بنمط `a-z0-9_-` (مثل `data_bi` و`hr_gov`
و`quality`) وليست سجل وكلاء ملزمًا في القاعدة. مراحل مرسلة: حتى 30،
لكل مرحلة عنوان إلزامي، ومرحلة وكيل تحتاج `agent_key` أو
`agent_name`، ومرحلة بشرية تحتاج حساب موظف أو `assignee_name`، وحساب
المسند لازم موظف فريق نشط (مالك أو بلا منشأة) لا حساب عميل، ومعه
`assignee_type=human` حصرًا. `file_ids` حتى 50 معرّفًا من
`project_files`، وكلها لازم تخص منشأة المهمة وإلا يفشل الإنشاء كله
بلا مهمة جزئية. التواريخ `YYYY-MM-DD` صالحة، والمعرّفات UUID،
والأطوال مضبوطة (عنوان 160، هدف 2000، ملاحظات 2000، مخرجات مرحلة
20000 حرف).

### تحديث مرحلة وإضافة مرحلة

`POST /workflow/stage/update` يغيّر الحقول المرسلة فقط؛ `due_date`
بقيمة `null`/فارغة يمسح الموعد، و`comment` وحده (للفريق) يضيف حدث
خط زمني بلا تغيير حقول. الانتقال إلى `running` يضبط `started_at` أول
مرة، وإلى `done` يضبط `completed_at`، والخروج من `done` يصفّره.
الفحص الحاسم (حالة انتظار الاعتماد، وبقاء الإسناد للموظف) يُعاد داخل
قفل صف المرحلة. `POST /workflow/stages` (`workflow.manage` فقط) يضيف
مرحلة لمهمة موجودة بترتيب افتراضي بعد آخر مرحلة، ويعيد اشتقاق حالة
المهمة. لا نقطة حذف مهمة/مرحلة ولا تعديل عنوان/هدف مهمة بعد إنشائها
حاليًا.

### تقرير داشبورد/ناتج مرتبط

`POST /workflow/report` للفريق بـ`reports.manage` أو `workflow.manage`
يحفظ صفًا في `reports` الحالية نفسها (فتظهر في بوابة العميل وقائمة
تقاريره كالمعتاد) مع `task_id`/`stage_id`/`output_data` عند الربط.
المنشأة تُشتق من المرحلة أو المهمة، وأي `client_id`/`task_id` مرسل
يناقض المشتق يُرفض 400؛ وبلا ربط يلزم `client_id` موجود. `kind`
افتراضيًا `dashboard`، و`url` https فقط، و`note` أو `output` نص
الناتج (حتى 10000 حرف)، و`data` كائن/قائمة JSON لحمولة الداشبورد
حتى 200 ألف بايت بعد الترميز، و`period` بصيغة `YYYY-MM`. الربط
بمهمة يولّد حدث `report_added` في خطها الزمني، وتفاصيل المهمة ترجع
تقاريرها المرتبطة مع `data` مفكوكة. حفظ التقرير لا يغيّر حالة
المرحلة ولا مخرجاتها؛ تحديث المرحلة خطوة منفصلة بنقطتها.

### ترحيل قاعدة موجودة وحدود الاختبار

إعادة استيراد `schema.sql` آمنة: تنشئ جداول workflow الأربعة
وصلاحياتها وبذرة أدوارها (`IF NOT EXISTS`/`INSERT IGNORE`) دون حذف
بيانات. بعدها شغّل مرة واحدة سطور `ALTER` المعلّقة أسفل جدول
`reports` لأعمدة الربط الثلاثة وفهارسها ومفاتيحها (لازم بعد الاستيراد
لأنها تشير لجدولي workflow؛ خطأ «عمود موجود» يعني الترحيل مطبق).
حتى يكتمل الترحيل ترفض نقاط workflow بـ503 عربي صريح، والتقارير
القديمة ونقاطها تشتغل عادي. **حدود ما لم يُختبر:** PHP غير متوفر في
بيئة التطوير الحالية، فلم تُشغَّل النقاط حيًا ضد MySQL ولا فُحصت
بـ`php -l`؛ التحقق المنفذ قراءة بنية ومراجعة مسارات/صلاحيات وتوازن
أقواس وgrep فقط. قبل الإنتاج: استورد المخطط على قاعدة تجريبية، وجرّب
المناظير الثلاثة (عميل يعتمد ويطلب تعديلًا، موظف مسند يحدّث مرحلته
ويُرفض عند إعادة الإسناد، إدارة تنشئ وتربط ملفًا وتقريرًا)، وتأكد أن
مهمة منشأة ثانية ترجع 404 للعميل وللموظف غير المسند.
