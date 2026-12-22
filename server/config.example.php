<?php
/* العالم الرقمي: مثال إعدادات الخادم — بدون أي أسرار حقيقية.
   على Hostinger: انسخ هذا الملف باسم config.php داخل مجلد api على الخادم
   (public_html/api/config.php) وعبّي القيم من لوحة Hostinger.
   لا ترفع config.php الحقيقي إلى GitHub أبدًا (مذكور في server/.gitignore). */

return array(
    /* بيانات قاعدة MySQL من لوحة Hostinger: Databases ← MySQL Databases */
    'db_host' => 'localhost',
    'db_name' => 'u123456789_digital',   // اسم القاعدة كما يظهر في اللوحة
    'db_user' => 'u123456789_admin',     // مستخدم القاعدة
    'db_pass' => 'ضع-كلمة-مرور-القاعدة-هنا',

    /* دومين الموقع بالضبط كما يفتحه الزائر، بدون شرطة أخيرة.
       هذا هو الدومين الوحيد المسموح له بالاتصال بالواجهة (CORS مع credentials).
       إن كان الموقع يفتح بـ www اكتبه بـ www، وإن كان بدونها اكتبه بدونها. */
    'site_origin' => 'https://example.com',

    /* اسم كوكي الجلسة (غيّره فقط عند الحاجة) */
    'cookie_name' => 'da_session',
);
