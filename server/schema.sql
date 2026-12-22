-- العالم الرقمي: قاعدة بيانات MySQL على Hostinger
-- تُستورد من phpMyAdmin في لوحة Hostinger: افتح قاعدة البيانات ثم Import واختر هذا الملف.
-- كلمات المرور تُحفظ بـ password_hash في PHP، وما تُحفظ كنص أبدًا.
--
-- إعادة التشغيل: آمنة قدر الإمكان.
--   * كل الجداول CREATE TABLE IF NOT EXISTS، فإعادة الاستيراد لا تحذف بيانات موجودة.
--   * الباقات وأسعار الرصيد INSERT ... ON DUPLICATE KEY UPDATE، فإعادة الاستيراد
--     تحدّثها للقيم المعتمدة هنا (تنبيه: أي تعديل يدوي على باقة من مركز التحكم
--     يرجع لهذه القيم عند إعادة الاستيراد).
--   * الجداول الموجودة من قبل لا تتغير أعمدتها تلقائيًا؛ عمودا clients الاختياريان
--     (activity وcontact_name) لهما ALTER معلّق أسفل جدول clients يُشغَّل مرة واحدة يدويًا.

SET NAMES utf8mb4;
SET time_zone = '+03:00';

CREATE TABLE IF NOT EXISTS packages (
  id          VARCHAR(20)  PRIMARY KEY,
  name        VARCHAR(40)  NOT NULL,
  price       DECIMAL(12,2) NULL,                 -- NULL = حسب عرض السعر (قبل الضريبة)
  period      ENUM('monthly','once') NOT NULL DEFAULT 'monthly',
  lim_credits DECIMAL(10,2) NULL,                 -- رصيد التحليل الشهري، NULL = بدون حد
  lim_maint   INT NULL,
  lim_requests INT NULL,
  features    JSON NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS clients (
  id          CHAR(36)     PRIMARY KEY,
  name        VARCHAR(80)  NOT NULL,
  company     VARCHAR(100) NOT NULL,
  activity    VARCHAR(80)  NULL,                  -- نشاط المنشأة (اختياري)
  contact_name VARCHAR(80) NULL,                  -- مسؤول التواصل (اختياري)
  phone       VARCHAR(20)  NULL,
  email       VARCHAR(120) NULL,
  city        VARCHAR(40)  NULL,
  package_id  VARCHAR(20)  NOT NULL,
  start_date  DATE NULL,
  end_date    DATE NULL,
  status      ENUM('active','paused','ended') NOT NULL DEFAULT 'active',
  notes       TEXT NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_client_pkg FOREIGN KEY (package_id) REFERENCES packages(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- لقاعدة موجودة من قبل بدون العمودين الاختياريين: شغّل السطرين التاليين مرة واحدة فقط
-- (إن ظهر خطأ «عمود موجود» فهما موجودان أصلًا، تجاهل الخطأ). بدونهما يشتغل الخادم
-- عادي ويتجاهل الحقلين، وتُحفظ أي معلومة إضافية في notes.
-- ALTER TABLE clients ADD COLUMN activity VARCHAR(80) NULL AFTER company;
-- ALTER TABLE clients ADD COLUMN contact_name VARCHAR(80) NULL AFTER activity;

CREATE TABLE IF NOT EXISTS users (
  id          CHAR(36)     PRIMARY KEY,
  username    VARCHAR(30)  NOT NULL UNIQUE,
  name        VARCHAR(80)  NOT NULL,
  role        ENUM('owner','client') NOT NULL,
  client_id   CHAR(36)     NULL UNIQUE,           -- حساب واحد لكل عميل
  pass_hash   VARCHAR(255) NOT NULL,              -- password_hash()
  must_change TINYINT(1)   NOT NULL DEFAULT 1,
  active      TINYINT(1)   NOT NULL DEFAULT 1,
  last_login  TIMESTAMP NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_user_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash  CHAR(64)     PRIMARY KEY,           -- sha256 للتوكن، والتوكن نفسه في كوكي HttpOnly
  user_id     CHAR(36)     NOT NULL,
  expires_at  TIMESTAMP    NOT NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sess_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS login_attempts (
  username    VARCHAR(30) NOT NULL,
  ip          VARCHAR(45) NOT NULL,
  at          TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (username, at), INDEX (ip, at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS projects (
  id          CHAR(36)     PRIMARY KEY,
  client_id   CHAR(36)     NOT NULL,
  title       VARCHAR(120) NOT NULL,
  status      ENUM('active','done') NOT NULL DEFAULT 'active',
  start_date  DATE NULL,
  due_date    DATE NULL,
  stages      JSON NOT NULL,                      -- [{name, done, date}]
  CONSTRAINT fk_proj_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS requests (
  id          CHAR(36)     PRIMARY KEY,
  no          INT          NOT NULL AUTO_INCREMENT UNIQUE,
  client_id   CHAR(36)     NOT NULL,
  title       VARCHAR(160) NOT NULL,
  type        VARCHAR(20)  NOT NULL,
  priority    VARCHAR(10)  NOT NULL,
  status      ENUM('جديد','قيد التنفيذ','بانتظار العميل','مغلق') NOT NULL DEFAULT 'جديد',
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_req_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=100 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS request_messages (
  id          BIGINT AUTO_INCREMENT PRIMARY KEY,
  request_id  CHAR(36)  NOT NULL,
  sender      ENUM('client','owner') NOT NULL,
  body        TEXT      NOT NULL,
  at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_msg_req FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS reports (
  id          CHAR(36)     PRIMARY KEY,
  client_id   CHAR(36)     NOT NULL,
  title       VARCHAR(140) NOT NULL,
  kind        VARCHAR(20)  NOT NULL,
  url         VARCHAR(500) NULL,                  -- https فقط (يتحقق الخادم)
  note        TEXT NULL,
  period      CHAR(7) NULL,
  published   DATE NOT NULL,
  CONSTRAINT fk_rep_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS invoices (
  id          CHAR(36)     PRIMARY KEY,
  no          INT          NOT NULL AUTO_INCREMENT UNIQUE,
  client_id   CHAR(36)     NOT NULL,
  description VARCHAR(160) NOT NULL,
  amount      DECIMAL(12,2) NOT NULL,
  vat         DECIMAL(12,2) NOT NULL DEFAULT 0,
  total       DECIMAL(12,2) NOT NULL,
  issued      DATE NOT NULL,
  due         DATE NOT NULL,
  status      ENUM('مستحقة','مدفوعة','ملغاة') NOT NULL DEFAULT 'مستحقة',
  paid_at     DATE NULL,
  CONSTRAINT fk_inv_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=1000 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS usage_counts (
  client_id   CHAR(36)    NOT NULL,
  tool        ENUM('credits','maint','requests') NOT NULL,
  month       CHAR(7)     NOT NULL,               -- 2026-11
  count       DECIMAL(10,2) NOT NULL DEFAULT 0,   -- الرصيد يقبل كسور (مثل 0.5 للإدخال اليدوي)
  PRIMARY KEY (client_id, tool, month),
  CONSTRAINT fk_use_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- كم يخصم كل نوع استخدام من رصيد التحليل (يعدّلها المالك من الإعدادات)
CREATE TABLE IF NOT EXISTS credit_costs (
  action      ENUM('manual','file','ai') PRIMARY KEY,
  cost        DECIMAL(6,2) NOT NULL
) ENGINE=InnoDB;
INSERT INTO credit_costs (action, cost) VALUES ('manual',1),('file',2),('ai',5)
  ON DUPLICATE KEY UPDATE cost = VALUES(cost);

-- أسعار الإيجار: m2 = ريال للمتر سنويًا، unit = ريال للوحدة سنويًا (حسب النوع)
CREATE TABLE IF NOT EXISTS rents (
  id          CHAR(36)     PRIMARY KEY,
  city        VARCHAR(40)  NOT NULL,
  district    VARCHAR(80)  NOT NULL,
  type        ENUM('shop','office','mall','warehouse','factory','farm','apartment','villa') NOT NULL,
  min         DECIMAL(12,2) NULL,
  avg         DECIMAL(12,2) NOT NULL,
  max         DECIMAL(12,2) NULL,
  source      VARCHAR(120) NULL,
  date        CHAR(7)      NULL,
  sample      TINYINT(1)   NOT NULL DEFAULT 0,  -- 1 = تقديري، يظهر للزائر بعلامة «تقديري»
  INDEX ix_rent (city, type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS activity_log (
  id          BIGINT AUTO_INCREMENT PRIMARY KEY,
  at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  who         VARCHAR(100) NOT NULL,
  action      VARCHAR(300) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ===== جداول المرحلة الجاية: الاشتراكات والدفعات والتذكيرات ومتابعة الجهات =====
-- تُنشأ من الآن حتى لا تحتاج ترحيلًا لاحقًا؛ نقاط الواجهة لها مقترحة في API.md
-- ولم تُنفذ بعد، والخادم الحالي لا يعتمد عليها.

CREATE TABLE IF NOT EXISTS subscriptions (
  id           CHAR(36)  PRIMARY KEY,
  client_id    CHAR(36)  NOT NULL,
  package_id   VARCHAR(20) NOT NULL,
  status       ENUM('pending','active','paused','ended') NOT NULL DEFAULT 'pending',
  period_start DATE NULL,
  period_end   DATE NULL,
  auto_renew   TINYINT(1) NOT NULL DEFAULT 0,
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX ix_sub_client (client_id, status),
  CONSTRAINT fk_sub_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
  CONSTRAINT fk_sub_pkg FOREIGN KEY (package_id) REFERENCES packages(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payments (
  id         CHAR(36)  PRIMARY KEY,
  invoice_id CHAR(36)  NOT NULL,
  method     VARCHAR(40) NULL,                    -- مثل moyasar / tap / hyperpay / تحويل بنكي
  reference  VARCHAR(120) NULL,                   -- مرجع عملية بوابة الدفع
  status     ENUM('pending','paid','failed','refunded') NOT NULL DEFAULT 'pending',
  amount     DECIMAL(12,2) NOT NULL,
  paid_at    TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX ix_pay_invoice (invoice_id, status),
  CONSTRAINT fk_pay_invoice FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS reminders (
  id         CHAR(36)  PRIMARY KEY,
  client_id  CHAR(36)  NOT NULL,
  entity     VARCHAR(80) NULL,                    -- الجهة: قوى، مقيم، بلدي...
  type       VARCHAR(40) NULL,                    -- نوع الانتهاء: رخصة، إقامة، اشتراك...
  title      VARCHAR(160) NOT NULL,
  due_date   DATE NOT NULL,
  lead_days  INT NOT NULL DEFAULT 7,              -- التنبيه قبل كم يوم
  status     ENUM('active','done') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX ix_rem_client (client_id, status, due_date),
  CONSTRAINT fk_rem_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS gov_items (
  id           CHAR(36)  PRIMARY KEY,
  entity       VARCHAR(80) NOT NULL,              -- الجهة الحكومية
  title        VARCHAR(200) NOT NULL,
  summary      TEXT NULL,
  source_url   VARCHAR(500) NULL,                 -- رابط المصدر الرسمي (https)
  published_at DATETIME NULL,
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX ix_gov_entity (entity, published_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- الباقات المعتمدة (الأسعار قبل الضريبة؛ الحدود شهرية: رصيد تحليل / صيانة / طلبات، NULL = بدون حد)
INSERT INTO packages (id, name, price, period, lim_credits, lim_maint, lim_requests, features) VALUES
 ('free',     'التجربة المجانية', 0,    'once',    4,    3,    1,    JSON_ARRAY('تجربة الأدوات على بياناتك','استشارة أولى')),
 ('start',    'الانطلاقة',        2990, 'once',    30,   20,   5,    JSON_ARRAY('موقع تعريفي حتى 5 صفحات','نموذج تواصل وربط واتساب','إعداد Google Analytics 4')),
 ('followup', 'المتابعة الشهرية', 790,  'monthly', 30,   20,   5,    JSON_ARRAY('متابعة شهرية للمؤشرات','تقرير شهري بالتوصيات','تذكيرات الانتهاء والمتابعة')),
 ('growth',   'النمو',            5990, 'once',    150,  100,  20,   JSON_ARRAY('كل ما في الانطلاقة','لوحة مؤشرات أداء','تتبع مصادر العملاء والإعلانات','تقرير شهري بالتوصيات')),
 ('pro',      'المتكامل',         NULL, 'monthly', NULL, NULL, NULL, JSON_ARRAY('وثيقة متطلبات النظام','مخططات سير العمل وقاعدة البيانات','واجهات وصلاحيات','لوحة إدارية لمتابعة الأداء'))
ON DUPLICATE KEY UPDATE
  name = VALUES(name), price = VALUES(price), period = VALUES(period),
  lim_credits = VALUES(lim_credits), lim_maint = VALUES(lim_maint),
  lim_requests = VALUES(lim_requests), features = VALUES(features);
-- حساب المالك يُنشأ مرة وحدة بسكربت setup.php يحذف نفسه بعد التشغيل (انظر API.md).
