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
--     (activity وcontact_name) لهما ALTER معلّق أسفل جدول clients يُشغَّل مرة واحدة يدويًا،
--     وأعمدة ربط reports بمهام سير العمل لها ALTER معلّق أسفل جدول reports يُشغَّل
--     مرة واحدة بعد إعادة الاستيراد (جداول workflow وصلاحياتها تُنشأ بالاستيراد نفسه).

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
  lim_file_mb INT NULL,                           -- أكبر ملف مشروع واحد بالميجابايت، NULL = بدون حد باقة
  lim_files_total_mb INT NULL,                    -- إجمالي حجم ملفات المشاريع بالميجابايت، NULL = بدون حد باقة
  lim_file_count INT NULL,                        -- أكبر عدد ملفات مشاريع، NULL = بدون حد باقة
  features    JSON NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- لقاعدة موجودة من قبل بدون أعمدة حدود الملفات: شغّل الأسطر الثلاثة التالية مرة
-- واحدة فقط قبل إعادة استيراد هذا الملف (إن ظهر خطأ «عمود موجود» فهي موجودة
-- أصلًا، تجاهل الخطأ)، ثم أعد الاستيراد لتعبئة قيم الباقات المعتمدة أسفل الملف.
-- ALTER TABLE packages ADD COLUMN lim_file_mb INT NULL AFTER lim_requests;
-- ALTER TABLE packages ADD COLUMN lim_files_total_mb INT NULL AFTER lim_file_mb;
-- ALTER TABLE packages ADD COLUMN lim_file_count INT NULL AFTER lim_files_total_mb;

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
  role_key    VARCHAR(30)  NOT NULL DEFAULT 'client', -- owner/ops_manager/analyst/support/accountant/client/viewer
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

-- ملفات مشاريع العملاء: الملف نفسه على القرص خارج جذر الويب باسم عشوائي
-- (stored_name)، وهنا البيانات الوصفية فقط. لا يُقدَّم أي ملف برابط مباشر؛
-- التنزيل عبر GET client/files/download بعد تحقق الجلسة والملكية.
-- analysis لتحليل يُحسب على الخادم مستقبلًا؛ تحليل يرسله العميل لا يُوثق به
-- ولا يُخزَّن (انظر API.md).
CREATE TABLE IF NOT EXISTS project_files (
  id            CHAR(36)     PRIMARY KEY,
  client_id     CHAR(36)     NOT NULL,
  project_id    CHAR(36)     NULL,                -- اختياري: ربط الملف بمشروع العميل
  original_name VARCHAR(255) NOT NULL,            -- اسم العميل الأصلي للعرض والتنزيل فقط
  stored_name   VARCHAR(80)  NOT NULL UNIQUE,     -- عشوائي 32 بايت hex + امتداد آمن
  mime          VARCHAR(100) NOT NULL,            -- MIME الحقيقي من finfo وقت الرفع
  size_bytes    BIGINT UNSIGNED NOT NULL,
  sha256        CHAR(64)     NOT NULL,            -- بصمة محتوى الملف
  kind          VARCHAR(20)  NOT NULL,            -- data/image/bi/document/archive/other
  analysis      JSON NULL,                        -- تحليل خادمي مستقبلًا، لا من العميل
  created_by    CHAR(36)     NULL,                -- يبقى السجل إن حُذف حساب الرافع
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX ix_pf_client_created (client_id, created_at),
  INDEX ix_pf_client_kind (client_id, kind),
  INDEX ix_pf_project (project_id),
  INDEX ix_pf_created (created_at),
  CONSTRAINT fk_pf_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
  CONSTRAINT fk_pf_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL,
  CONSTRAINT fk_pf_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ===== مهام وخط سير الوكلاء (workflow) =====
-- مهمة يطلبها عميل منشأة أو ينشئها الفريق لها، وتمر بمراحل مسندة لوكلاء
-- (agent_key/agent_name) أو بشر (assignee_user_id اختياريًا أو اسم/دور فقط
-- مثل اعتماد العميل). الملكية دائمًا client_id (المنشأة)، والخادم يفرضها من
-- الجلسة للعميل ولا يثق بأي client_id مرسل منه. حالة المهمة يشتقها الخادم
-- من حالات مراحلها عند كل تغيير (انظر API.md)، فلا تُعدَّل يدويًا.
-- لقاعدة موجودة: إعادة استيراد هذا الملف تنشئ الجداول الأربعة وصلاحيات
-- workflow.* وبذرتها (CREATE IF NOT EXISTS وINSERT IGNORE)، ثم شغّل سطور
-- ALTER المعلّقة أسفل جدول reports مرة واحدة لربط التقارير بالمهمة/المرحلة
-- (لازم بعد الاستيراد لأن مفاتيحها الأجنبية تشير لجدولي tasks/task_stages).
-- تنبيه: مستخدم له صفوف user_permissions مخصصة لا تصله صلاحيات workflow
-- الجديدة تلقائيًا (تخصيصه يتجاوز دوره)؛ أضفها له يدويًا أو احذف تخصيصه.
CREATE TABLE IF NOT EXISTS tasks (
  id           CHAR(36)     PRIMARY KEY,
  client_id    CHAR(36)     NOT NULL,             -- المنشأة المالكة
  title        VARCHAR(160) NOT NULL,
  goal         TEXT         NOT NULL,             -- الهدف بنص العميل/الفريق
  goal_type    ENUM('general','dashboard','report','feasibility','website','hr_gov','content','finance')
               NOT NULL DEFAULT 'general',        -- يقود المراحل المقترحة عند الإنشاء
  status       ENUM('new','in_progress','awaiting_client','blocked','done')
               NOT NULL DEFAULT 'new',            -- مشتقة من المراحل خادميًا
  due_date     DATE         NULL,
  created_by   CHAR(36)     NULL,                 -- يبقى السجل إن حُذف حساب المنشئ
  completed_at TIMESTAMP    NULL,
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX ix_task_client_status (client_id, status, due_date),
  INDEX ix_task_status_due (status, due_date),
  INDEX ix_task_creator (created_by),
  CONSTRAINT fk_task_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
  CONSTRAINT fk_task_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS task_stages (
  id               CHAR(36)     PRIMARY KEY,
  task_id          CHAR(36)     NOT NULL,
  client_id        CHAR(36)     NOT NULL,         -- نسخة ملكية المهمة لفحص وصول صارم وفهارس
  sort_order       INT          NOT NULL DEFAULT 10,
  title            VARCHAR(160) NOT NULL,
  agent_key        VARCHAR(50)  NULL,             -- مثل data_bi (نص حر مضبوط النمط، لا سجل وكلاء)
  agent_name       VARCHAR(80)  NULL,
  assignee_type    ENUM('agent','human') NOT NULL DEFAULT 'agent',
  assignee_user_id CHAR(36)     NULL,             -- موظف فريق فقط، ويتحقق الخادم أنه ليس حساب عميل
  assignee_name    VARCHAR(80)  NULL,             -- اسم المسند البشري عند غياب حساب (مثل العميل)
  assignee_role    VARCHAR(80)  NULL,
  status           ENUM('waiting','running','awaiting_client','done','blocked')
                   NOT NULL DEFAULT 'waiting',
  due_date         DATE         NULL,
  notes            TEXT         NULL,
  output           MEDIUMTEXT   NULL,             -- مخرجات المرحلة النصية
  started_at       TIMESTAMP    NULL,
  completed_at     TIMESTAMP    NULL,
  created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX ix_stage_task_order (task_id, sort_order),
  INDEX ix_stage_assignee (assignee_user_id, status),
  INDEX ix_stage_client_status (client_id, status),
  INDEX ix_stage_agent (agent_key, status),
  CONSTRAINT fk_stage_task FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  CONSTRAINT fk_stage_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
  CONSTRAINT fk_stage_assignee FOREIGN KEY (assignee_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- خط زمني المهمة: كل إنشاء/تغيير مرحلة/اعتماد/ربط ملف/تقرير يولّد حدثًا.
CREATE TABLE IF NOT EXISTS task_events (
  id            BIGINT AUTO_INCREMENT PRIMARY KEY,
  task_id       CHAR(36)     NOT NULL,
  stage_id      CHAR(36)     NULL,
  client_id     CHAR(36)     NOT NULL,
  type          VARCHAR(40)  NOT NULL,            -- task_created/stage_updated/stage_approved/...
  body          TEXT         NOT NULL,
  actor_user_id CHAR(36)     NULL,                -- يبقى الحدث إن حُذف حساب الفاعل
  actor_name    VARCHAR(80)  NULL,                -- لقطة اسم الفاعل وقت الحدث
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX ix_event_task_at (task_id, created_at),
  INDEX ix_event_stage_at (stage_id, created_at),
  INDEX ix_event_client_at (client_id, created_at),
  CONSTRAINT fk_event_task FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  CONSTRAINT fk_event_stage FOREIGN KEY (stage_id) REFERENCES task_stages(id) ON DELETE SET NULL,
  CONSTRAINT fk_event_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
  CONSTRAINT fk_event_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ربط ملفات مشاريع موجودة (project_files) بمهمة ومرحلة اختياريًا؛ حذف
-- الملف يحذف الرابط فقط، وحذف المهمة لا يحذف الملف نفسه.
CREATE TABLE IF NOT EXISTS task_files (
  id         CHAR(36)     PRIMARY KEY,
  task_id    CHAR(36)     NOT NULL,
  stage_id   CHAR(36)     NULL,
  client_id  CHAR(36)     NOT NULL,               -- لازم يطابق ملكية المهمة والملف (يفرضه الخادم)
  file_id    CHAR(36)     NOT NULL,
  added_by   CHAR(36)     NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_task_file (task_id, file_id),
  INDEX ix_tf_file (file_id),
  INDEX ix_tf_stage (stage_id),
  INDEX ix_tf_client (client_id, created_at),
  CONSTRAINT fk_tf_task FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  CONSTRAINT fk_tf_stage FOREIGN KEY (stage_id) REFERENCES task_stages(id) ON DELETE SET NULL,
  CONSTRAINT fk_tf_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
  CONSTRAINT fk_tf_file FOREIGN KEY (file_id) REFERENCES project_files(id) ON DELETE CASCADE,
  CONSTRAINT fk_tf_user FOREIGN KEY (added_by) REFERENCES users(id) ON DELETE SET NULL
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
  task_id     CHAR(36)     NULL,                  -- ربط اختياري بمهمة سير عمل (workflow/report)
  stage_id    CHAR(36)     NULL,                  -- ربط اختياري بمرحلة داخل المهمة
  title       VARCHAR(140) NOT NULL,
  kind        VARCHAR(20)  NOT NULL,
  url         VARCHAR(500) NULL,                  -- https فقط (يتحقق الخادم)
  note        TEXT NULL,
  output_data JSON NULL,                          -- حمولة داشبورد/ناتج منظمة من الفريق فقط
  period      CHAR(7) NULL,
  published   DATE NOT NULL,
  INDEX ix_rep_task (task_id, published),
  INDEX ix_rep_stage (stage_id),
  CONSTRAINT fk_rep_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
  CONSTRAINT fk_rep_task FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE SET NULL,
  CONSTRAINT fk_rep_stage FOREIGN KEY (stage_id) REFERENCES task_stages(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- لقاعدة موجودة فيها reports من قبل: أعد استيراد هذا الملف أولًا (ينشئ
-- جداول workflow)، ثم شغّل الأسطر التالية مرة واحدة فقط (إن ظهر خطأ «عمود
-- موجود» فالترحيل مطبق أصلًا، تجاهله). بدونها تعمل التقارير القديمة عادي،
-- لكن نقاط workflow ترفض 503 وتطلب تحديث القاعدة بدل حفظ ربط ناقص صامتًا.
-- ALTER TABLE reports
--   ADD COLUMN task_id CHAR(36) NULL AFTER client_id,
--   ADD COLUMN stage_id CHAR(36) NULL AFTER task_id,
--   ADD COLUMN output_data JSON NULL AFTER note,
--   ADD INDEX ix_rep_task (task_id, published),
--   ADD INDEX ix_rep_stage (stage_id),
--   ADD CONSTRAINT fk_rep_task FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE SET NULL,
--   ADD CONSTRAINT fk_rep_stage FOREIGN KEY (stage_id) REFERENCES task_stages(id) ON DELETE SET NULL;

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
  action      VARCHAR(300) NOT NULL,
  ip          VARCHAR(45) NULL,                   -- IP وقت الحدث (سجل تدقيق)
  user_id     CHAR(36) NULL,                      -- بلا FK عمدًا: السجل يبقى بعد حذف مستخدم
  INDEX ix_log_user_at (user_id, at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- لقاعدة موجودة من قبل بدون عمودي التدقيق: شغّل السطرين التاليين مرة واحدة
-- (إن ظهر خطأ «عمود موجود» فهما موجودان أصلًا). بدونهما يعمل الخادم ويسجّل
-- who/action فقط، لكن ip/user_id لا يُحفظان.
-- ALTER TABLE activity_log ADD COLUMN ip VARCHAR(45) NULL AFTER action;
-- ALTER TABLE activity_log ADD COLUMN user_id CHAR(36) NULL AFTER ip, ADD INDEX ix_log_user_at (user_id, at);

-- حد المعدل العام (نافذة ثابتة): bucket + بصمة المفتاح (IP وربما معرّف)
CREATE TABLE IF NOT EXISTS rate_limits (
  bucket       VARCHAR(60) NOT NULL,
  key_hash     CHAR(64)    NOT NULL,              -- sha256(bucket|ip|مفتاح إضافي)
  ip           VARCHAR(45) NOT NULL,
  window_start TIMESTAMP   NOT NULL,
  count        INT         NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, key_hash, window_start),
  INDEX ix_rate_window (window_start)
) ENGINE=InnoDB;

-- رموز التفعيل واسترجاع كلمة المرور: sha256 للتوكن فقط، انتهاء قصير، استخدام واحد
CREATE TABLE IF NOT EXISTS auth_tokens (
  id         BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id    CHAR(36) NOT NULL,
  client_id  CHAR(36) NULL,
  purpose    ENUM('activate','reset') NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,            -- sha256 للتوكن، لا التوكن نفسه
  expires_at TIMESTAMP NOT NULL,
  used_at    TIMESTAMP NULL,                      -- يُعلَّم عند الاستخدام أو الإبطال
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ip         VARCHAR(45) NULL,
  INDEX ix_token_user (user_id, purpose, used_at),
  INDEX ix_token_expires (expires_at),
  CONSTRAINT fk_token_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_token_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL
) ENGINE=InnoDB;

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
  reference  VARCHAR(120) NULL,                   -- مرجع عملية بوابة الدفع، فريد عند وجوده
  status     ENUM('pending','paid','failed','refunded') NOT NULL DEFAULT 'pending',
  amount     DECIMAL(12,2) NOT NULL,
  paid_at    TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_pay_reference (reference),        -- MySQL يسمح بـ NULL مكررة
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

-- لقاعدة موجودة فيها payments من قبل: نظّف أي reference مكررة أولًا ثم شغّل
-- مرة واحدة (إن ظهر خطأ «مفتاح موجود» فهو مضاف أصلًا):
-- ALTER TABLE payments ADD UNIQUE KEY uq_pay_reference (reference);

-- أحداث Webhook بوابة الدفع مستقبلًا: استعداد فقط، لا نقطة webhook منفذة بعد.
-- أي نقطة مستقبلية لازم تتحقق من توقيع المزود قبل أي معالجة، وتكون
-- idempotent: UNIQUE(provider, event_id) يمنع معالجة الحدث نفسه مرتين.
CREATE TABLE IF NOT EXISTS webhook_events (
  id           BIGINT AUTO_INCREMENT PRIMARY KEY,
  provider     VARCHAR(40)  NOT NULL,             -- مثل moyasar / tap / hyperpay
  event_id     VARCHAR(120) NOT NULL,             -- معرّف الحدث عند المزود
  type         VARCHAR(80)  NOT NULL,
  payload      JSON NULL,
  payload_hash CHAR(64) NULL,                     -- sha256 للحمولة الخام
  status       ENUM('received','processed','failed','ignored') NOT NULL DEFAULT 'received',
  received_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  processed_at TIMESTAMP NULL,
  UNIQUE KEY uq_webhook_event (provider, event_id),
  INDEX ix_webhook_status (status, received_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- الباقات المعتمدة (الأسعار قبل الضريبة؛ الحدود شهرية: رصيد تحليل / صيانة / طلبات،
-- وحدود ملفات المشاريع: أكبر ملف MB / إجمالي MB / عدد ملفات، NULL = بدون حد باقة)
INSERT INTO packages (id, name, price, period, lim_credits, lim_maint, lim_requests,
  lim_file_mb, lim_files_total_mb, lim_file_count, features) VALUES
 ('free',     'التجربة المجانية', 0,    'once',    4,    3,    1,    5,   50,   10,   JSON_ARRAY('تجربة الأدوات على بياناتك','استشارة أولى')),
 ('start',    'الانطلاقة',        2990, 'once',    30,   20,   5,    25,  500,  50,   JSON_ARRAY('موقع تعريفي حتى 5 صفحات','نموذج تواصل وربط واتساب','إعداد Google Analytics 4')),
 ('followup', 'المتابعة الشهرية', 790,  'monthly', 30,   20,   5,    25,  500,  50,   JSON_ARRAY('متابعة شهرية للمؤشرات','تقرير شهري بالتوصيات','تذكيرات الانتهاء والمتابعة')),
 ('growth',   'النمو',            5990, 'once',    150,  100,  20,   100, 5000, 200,  JSON_ARRAY('كل ما في الانطلاقة','لوحة مؤشرات أداء','تتبع مصادر العملاء والإعلانات','تقرير شهري بالتوصيات')),
 ('pro',      'المتكامل',         NULL, 'monthly', NULL, NULL, NULL, 250, NULL, NULL, JSON_ARRAY('وثيقة متطلبات النظام','مخططات سير العمل وقاعدة البيانات','واجهات وصلاحيات','لوحة إدارية لمتابعة الأداء'))
ON DUPLICATE KEY UPDATE
  name = VALUES(name), price = VALUES(price), period = VALUES(period),
  lim_credits = VALUES(lim_credits), lim_maint = VALUES(lim_maint),
  lim_requests = VALUES(lim_requests),
  lim_file_mb = VALUES(lim_file_mb), lim_files_total_mb = VALUES(lim_files_total_mb),
  lim_file_count = VALUES(lim_file_count), features = VALUES(features);
-- حساب المالك يُنشأ مرة وحدة بسكربت setup.php يحذف نفسه بعد التشغيل (انظر API.md).

-- ===== الأدوار والصلاحيات الرسمية (صفحة الأدمن) =====
-- لقاعدة موجودة: ALTER TABLE users ADD COLUMN role_key VARCHAR(30) NOT NULL DEFAULT 'client' AFTER role;
-- ثم حدّث مالكًا موجودًا: UPDATE users SET role_key='owner' WHERE role='owner';
CREATE TABLE IF NOT EXISTS roles (
  id          VARCHAR(30) PRIMARY KEY,   -- owner/ops_manager/analyst/support/accountant/client/viewer
  name        VARCHAR(60) NOT NULL,
  description VARCHAR(200) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS permissions (
  id          VARCHAR(50) PRIMARY KEY,   -- مثل users.manage
  name        VARCHAR(100) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id       VARCHAR(30) NOT NULL,
  permission_id VARCHAR(50) NOT NULL,
  PRIMARY KEY (role_id, permission_id),
  CONSTRAINT fk_rp_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
  CONSTRAINT fk_rp_perm FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- تخصيص مستخدم: إن وجدت صفوف له فهي صلاحياته النهائية بدل صلاحيات دوره.
CREATE TABLE IF NOT EXISTS user_permissions (
  user_id       CHAR(36) NOT NULL,
  permission_id VARCHAR(50) NOT NULL,
  granted_by    CHAR(36) NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, permission_id),
  CONSTRAINT fk_up_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_up_perm FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB;

INSERT INTO roles (id, name, description) VALUES
 ('owner','مالك','كل الصلاحيات دائمًا'),
 ('ops_manager','مدير عمليات','تشغيل المنشآت والمستخدمين والدعم والتقارير'),
 ('analyst','محلل بيانات','رفع وتحليل ملفات وإصدار تقارير'),
 ('support','دعم','طلبات الدعم وعرض المنشآت'),
 ('accountant','محاسب','باقات وفواتير وسجل نشاط'),
 ('client','عميل منشأة','ملفات وطلبات منشأته فقط'),
 ('viewer','مشاهد','عرض فقط')
ON DUPLICATE KEY UPDATE name=VALUES(name), description=VALUES(description);

INSERT INTO permissions (id, name) VALUES
 ('users.view','عرض المستخدمين والمنشآت'),('users.manage','إدارة المستخدمين وإصدار الدخول'),
 ('tenants.manage','إدارة المنشآت وحالتها'),('plans.manage','تغيير الباقات والاشتراكات'),
 ('billing.manage','الفواتير والمدفوعات'),('files.upload','رفع ملفات المشاريع'),
 ('files.download','تنزيل الملفات والتقارير'),('files.delete','حذف الملفات'),
 ('support.manage','طلبات الدعم'),('reports.manage','إصدار التقارير النهائية'),
 ('gov.manage','الأخبار والمتطلبات الحكومية'),('settings.manage','إعدادات المنصة'),
 ('audit.view','عرض سجل النشاط'),
 ('workflow.view','عرض مهام وخط سير الوكلاء'),
 ('workflow.manage','إدارة مهام ومراحل سير العمل وإسنادها'),
 ('workflow.approve','اعتماد العميل لمراحل مهام منشأته أو طلب تعديلها')
ON DUPLICATE KEY UPDATE name=VALUES(name);

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT 'owner', id FROM permissions;
INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES
 ('ops_manager','users.view'),('ops_manager','users.manage'),('ops_manager','tenants.manage'),
 ('ops_manager','plans.manage'),('ops_manager','files.upload'),('ops_manager','files.download'),
 ('ops_manager','files.delete'),('ops_manager','support.manage'),('ops_manager','reports.manage'),
 ('ops_manager','gov.manage'),('ops_manager','audit.view'),
 ('analyst','users.view'),('analyst','files.upload'),('analyst','files.download'),
 ('analyst','reports.manage'),('analyst','gov.manage'),
 ('support','users.view'),('support','support.manage'),('support','files.download'),
 ('accountant','users.view'),('accountant','plans.manage'),('accountant','billing.manage'),
 ('accountant','audit.view'),
 ('client','files.upload'),('client','files.download'),('client','support.manage'),
 ('viewer','users.view');
-- مهام وخط سير الوكلاء: المالك أخذها أعلاه من SELECT على permissions كلها،
-- ومدير العمليات الكل، والمحلل عرض+إدارة، والدعم والمحاسب والمشاهد عرض،
-- والعميل عرض+اعتماد (لمنشأته فقط، يفرضها الخادم من الجلسة).
INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES
 ('ops_manager','workflow.view'),('ops_manager','workflow.manage'),
 ('ops_manager','workflow.approve'),
 ('analyst','workflow.view'),('analyst','workflow.manage'),
 ('support','workflow.view'),
 ('accountant','workflow.view'),
 ('client','workflow.view'),('client','workflow.approve'),
 ('viewer','workflow.view');
