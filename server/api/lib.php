<?php
/* العالم الرقمي: مكتبة الخادم المشتركة (اتصال، جلسات، JSON، تحقق، تحويل شكل البيانات).
   تُرفع مع index.php إلى public_html/api/، ولا تُفتح مباشرة من المتصفح. */

date_default_timezone_set('Asia/Riyadh');

/* ---------- الإعدادات ---------- */

/* يبحث عن config.php الحقيقي (لا يوجد في المستودع؛ يُنسخ من config.example.php على الخادم):
   1) بجانب هذا الملف: public_html/api/config.php  (المكان الموصى به، ومحمي بـ .htaccess)
   2) في المجلد الأب:   public_html/config.php
   3) فوق public_html:  da-config.php  (الأكثر أمانًا إن سمحت الاستضافة) */
function da_config() {
    static $cfg = null;
    if ($cfg !== null) return $cfg;
    $paths = array(
        __DIR__ . '/config.php',
        dirname(__DIR__) . '/config.php',
        dirname(dirname(__DIR__)) . '/da-config.php',
    );
    foreach ($paths as $p) {
        if (is_file($p)) {
            $loaded = require $p;
            if (is_array($loaded)) { $cfg = $loaded; return $cfg; }
        }
    }
    da_error('الخادم غير مهيأ بعد: ملف الإعدادات config.php غير موجود.', 500);
    return array();
}

function da_cfg($key, $default) {
    $cfg = da_config();
    return isset($cfg[$key]) && $cfg[$key] !== '' ? $cfg[$key] : $default;
}

function da_cookie_name() {
    $name = (string) da_cfg('cookie_name', 'da_session');
    return preg_match('/^[A-Za-z0-9_-]{1,40}$/', $name) ? $name : 'da_session';
}

/* ---------- قاعدة البيانات ---------- */

function da_db() {
    static $pdo = null;
    if ($pdo !== null) return $pdo;
    $cfg = da_config();
    foreach (array('db_host', 'db_name', 'db_user', 'db_pass') as $k) {
        if (!isset($cfg[$k]) || $cfg[$k] === '') {
            da_error('الخادم غير مهيأ بعد: إعدادات قاعدة البيانات ناقصة في config.php.', 500);
        }
    }
    try {
        $dsn = 'mysql:host=' . $cfg['db_host'] . ';dbname=' . $cfg['db_name'] . ';charset=utf8mb4';
        $pdo = new PDO($dsn, $cfg['db_user'], $cfg['db_pass'], array(
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ));
        $pdo->prepare("SET time_zone = '+03:00'")->execute();
    } catch (PDOException $e) {
        /* لا نعرض تفاصيل الاتصال للزائر أبدًا */
        da_error('تعذر الاتصال بقاعدة البيانات. جرّب بعد قليل.', 500);
    }
    return $pdo;
}

/* استعلام مُجهّز واحد: كل الاستعلامات في الخادم تمر من هنا أو من prepare مباشرة */
function da_q($pdo, $sql, $params) {
    $st = $pdo->prepare($sql);
    $st->execute($params);
    return $st;
}

function da_one($pdo, $sql, $params) {
    $row = da_q($pdo, $sql, $params)->fetch();
    return $row === false ? null : $row;
}

function da_all_rows($pdo, $sql, $params) {
    return da_q($pdo, $sql, $params)->fetchAll();
}

/* هل يوجد عمود في جدول؟ (لتوافق قاعدة قديمة قبل ترحيل activity/contact_name) */
function da_has_column($pdo, $table, $column) {
    static $cache = array();
    $key = $table . '.' . $column;
    if (isset($cache[$key])) return $cache[$key];
    $row = da_one($pdo,
        'SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
        array($table, $column));
    $cache[$key] = $row !== null && (int) $row['n'] > 0;
    return $cache[$key];
}

function da_has_table($pdo, $table) {
    static $cache = array();
    if (isset($cache[$table])) return $cache[$table];
    $row = da_one($pdo,
        'SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
        array($table));
    $cache[$table] = $row !== null && (int) $row['n'] > 0;
    return $cache[$table];
}

/* سجل تدقيق: يلتقط IP والمستخدم تلقائيًا إن وجد عموداهما (schema.sql).
   لقاعدة قديمة لم تُرحَّل بعد يرجع للإدراج القديم بدل كسر العملية.
   لا تمرّر أي سر أو توكن في $action أبدًا. */
function da_log($pdo, $who, $action, $userId = null) {
    try {
        if (da_has_column($pdo, 'activity_log', 'ip')
            && da_has_column($pdo, 'activity_log', 'user_id')) {
            da_q($pdo, 'INSERT INTO activity_log (who, action, ip, user_id) VALUES (?, ?, ?, ?)',
                array(da_cut((string) $who, 100), da_cut((string) $action, 300),
                    da_ip() !== '' ? da_ip() : null, $userId));
        } else {
            da_q($pdo, 'INSERT INTO activity_log (who, action) VALUES (?, ?)',
                array(da_cut((string) $who, 100), da_cut((string) $action, 300)));
        }
    } catch (PDOException $e) {
        /* السجل لا يوقف العملية الأساسية */
    }
}

/* ---------- JSON والأخطاء وCORS ---------- */

function da_json($data, $code) {
    if ($code === null) $code = 200;
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function da_error($message, $code) {
    if ($code === null) $code = 400;
    da_json(array('error' => $message), $code);
}

/* site_origin صالح فقط إن كان مضبوطًا فعليًا في config.php: غيابه أو بقاؤه
   على القيمة الافتراضية example.com يعني أن النشر غير مهيأ، فنرفض كل POST
   بدل قبول طلبات مغيّرة للحالة بلا دومين موثوق. يرجع الأصل أو null. */
function da_site_origin() {
    $allowed = rtrim(trim((string) da_cfg('site_origin', '')), '/');
    if ($allowed === '') return null;
    $parts = parse_url($allowed);
    if ($parts === false || empty($parts['scheme']) || empty($parts['host'])) return null;
    $host = strtolower($parts['host']);
    if ($host === 'example.com' || $host === 'www.example.com') return null;
    return $allowed;
}

/* CORS لدومين الموقع فقط (site_origin في config.php) مع credentials.
   النشر الصحيح: الموقع والـAPI على دومين واحد (مثل example-domain.com
   وexample-domain.com/api)؛ كوكي SameSite=Strict لا يعبر بين دومينين مختلفين.
   أي POST من Origin مختلف يُرفض، وPOST بلا site_origin مهيأ يُرفض 503. */
function da_cors() {
    $origin = isset($_SERVER['HTTP_ORIGIN']) ? trim($_SERVER['HTTP_ORIGIN']) : '';
    $allowed = da_site_origin();
    $method = isset($_SERVER['REQUEST_METHOD']) ? $_SERVER['REQUEST_METHOD'] : 'GET';
    if ($origin !== '' && $allowed !== null && $origin === $allowed) {
        header('Access-Control-Allow-Origin: ' . $allowed);
        header('Access-Control-Allow-Credentials: true');
        header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type, Authorization, X-CSRF-Token');
        header('Vary: Origin');
    }
    if ($method === 'OPTIONS') {
        if ($allowed === null || ($origin !== '' && $origin !== $allowed)) {
            da_error('هذا الدومين غير مسموح له بالاتصال بالخادم.', 403);
        }
        http_response_code(204);
        exit;
    }
    if ($method === 'POST') {
        if ($allowed === null) {
            da_error('الخادم غير مهيأ بعد: اضبط site_origin في config.php بدومين الموقع الحقيقي.', 503);
        }
        if ($origin !== '' && $origin !== $allowed) {
            da_error('هذا الدومين غير مسموح له بالاتصال بالخادم.', 403);
        }
    }
}

/* ---------- CSRF (لكل POST مغيّر للحالة، بما فيه login) ----------
   التصميم المتفق مع العميل: GET auth/csrf يولّد توكنًا عشوائيًا 32 بايت،
   يضبط كوكي da_csrf_hash = sha256(token) بـ HttpOnly; Secure; SameSite=Strict;
   Path=/، ويرجع {csrf_token}. العميل يرسل التوكن في هيدر X-CSRF-Token مع كل
   POST، والخادم يقارن hash_equals(cookie, sha256(header)).
   ملاحظة: كوكي Secure لا يُحفظ على http:// محليًا، فالتجربة المحلية تحتاج
   https (أو localhost بشهادة)؛ لا نضعف الإنتاج بإزالة Secure. */
function da_csrf_issue() {
    $token = bin2hex(random_bytes(32));
    setcookie('da_csrf_hash', hash('sha256', $token), array(
        'expires' => time() + 8 * 3600,
        'path' => '/',
        'secure' => true,
        'httponly' => true,
        'samesite' => 'Strict',
    ));
    return $token;
}

function da_csrf_valid($token) {
    if (!is_string($token) || !preg_match('/^[a-f0-9]{64}$/', $token)) return false;
    $cookie = isset($_COOKIE['da_csrf_hash']) ? (string) $_COOKIE['da_csrf_hash'] : '';
    if (!preg_match('/^[a-f0-9]{64}$/', $cookie)) return false;
    return hash_equals($cookie, hash('sha256', $token));
}

function da_csrf_require() {
    $header = isset($_SERVER['HTTP_X_CSRF_TOKEN']) ? (string) $_SERVER['HTTP_X_CSRF_TOKEN'] : '';
    if (!da_csrf_valid($header)) {
        da_json(array('error' => 'انتهت صلاحية نموذج الطلب أو نقص رمز الحماية. حدّث الصفحة وجرّب مرة ثانية.', 'code' => 'csrf'), 403);
    }
}

/* ---------- حد المعدل العام (rate_limits) ----------
   نافذة ثابتة: bucket + بصمة sha256(bucket|ip|مفتاح إضافي) + window_start.
   يتجاوز الحد => 429 عربي. لا يستبدل login_attempts الخاص بقفل الدخول.
   إن غاب الجدول (قاعدة لم تُحدّث بـ schema.sql) نرفض 503 بدل الفتح الصامت. */
function da_rate_limit($pdo, $bucket, $limit, $windowSeconds, $keyExtra) {
    if ($keyExtra === null) $keyExtra = '';
    $windowStart = (int) (floor(time() / $windowSeconds) * $windowSeconds);
    $keyHash = hash('sha256', $bucket . '|' . da_ip() . '|' . $keyExtra);
    try {
        da_q($pdo,
            'INSERT INTO rate_limits (bucket, key_hash, ip, window_start, `count`)
             VALUES (?, ?, ?, ?, 1)
             ON DUPLICATE KEY UPDATE `count` = `count` + 1, ip = VALUES(ip)',
            array($bucket, $keyHash, da_ip(), date('Y-m-d H:i:s', $windowStart)));
        $row = da_one($pdo,
            'SELECT `count` FROM rate_limits WHERE bucket = ? AND key_hash = ? AND window_start = ?',
            array($bucket, $keyHash, date('Y-m-d H:i:s', $windowStart)));
        if (random_int(1, 100) === 1) {
            da_q($pdo, 'DELETE FROM rate_limits WHERE window_start < NOW() - INTERVAL 2 DAY', array());
        }
    } catch (PDOException $e) {
        da_error('الخادم غير مهيأ بعد: حدّث قاعدة البيانات بملف schema.sql الأخير.', 503);
    }
    if ($row !== null && (int) $row['count'] > $limit) {
        da_error('طلبات كثيرة في وقت قصير. انتظر قليلًا وجرّب مرة ثانية.', 429);
    }
}

/* ---------- إرسال رموز التفعيل/الاسترجاع (واجهة فقط) ----------
   لا مزود بريد/رسائل مهيأ حاليًا: mail_provider وsms_provider فارغان في
   config.example.php وبلا مفاتيح. هذه الدالة stub ترجع false (غير مهيأة)
   ولا تطبع التوكن في رد أو سجل أبدًا. عند اختيار مزود تُنفَّذ هنا فقط،
   بمفاتيح في config.php على الخادم، ويُرسل التوكن لقناة العميل المسجلة. */
function da_send_auth_token($user, $purpose, $token) {
    $mail = trim((string) da_cfg('mail_provider', ''));
    $sms = trim((string) da_cfg('sms_provider', ''));
    if ($mail === '' && $sms === '') return false;
    /* مزود مذكور في الإعدادات لكن لا تنفيذ إرسال بعد: لا ندّعي الإرسال. */
    return false;
}

function da_body() {
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') return array();
    if (strlen($raw) > 1000000) da_error('حجم الطلب أكبر من المسموح.', 413);
    $data = json_decode($raw, true);
    if (!is_array($data)) da_error('صيغة الطلب غير صحيحة.', 400);
    return $data;
}

/* ---------- تحقق المدخلات ---------- */

function da_len($s) {
    return function_exists('mb_strlen') ? mb_strlen($s, 'UTF-8') : strlen($s);
}

function da_cut($s, $max) {
    return function_exists('mb_substr') ? mb_substr($s, 0, $max, 'UTF-8') : substr($s, 0, $max);
}

/* نص من جسم الطلب مع حد طول؛ $required يرفض الفراغ */
function da_str($data, $key, $max, $required) {
    if (!isset($data[$key]) || $data[$key] === null) {
        if ($required) da_error('فيه حقل ناقص: ' . $key . '.', 400);
        return '';
    }
    if (!is_string($data[$key]) && !is_numeric($data[$key])) {
        da_error('قيمة غير صحيحة في حقل: ' . $key . '.', 400);
    }
    $v = trim((string) $data[$key]);
    if ($required && $v === '') da_error('فيه حقل ناقص: ' . $key . '.', 400);
    if (da_len($v) > $max) da_error('النص أطول من المسموح في حقل: ' . $key . '.', 400);
    return $v;
}

function da_enum($value, $allowed, $label) {
    if (!in_array($value, $allowed, true)) da_error('قيمة غير صحيحة: ' . $label . '.', 400);
    return $value;
}

function da_num($data, $key, $required, $min, $max) {
    if (!isset($data[$key]) || $data[$key] === '' || $data[$key] === null) {
        if ($required) da_error('فيه حقل ناقص: ' . $key . '.', 400);
        return null;
    }
    if (!is_numeric($data[$key])) da_error('قيمة رقمية غير صحيحة في حقل: ' . $key . '.', 400);
    $v = (float) $data[$key];
    if ($min !== null && $v < $min) da_error('القيمة أقل من المسموح في حقل: ' . $key . '.', 400);
    if ($max !== null && $v > $max) da_error('القيمة أكبر من المسموح في حقل: ' . $key . '.', 400);
    return $v;
}

function da_bool($data, $key, $required) {
    if (!isset($data[$key]) || $data[$key] === null) {
        if ($required) da_error('فيه حقل ناقص: ' . $key . '.', 400);
        return null;
    }
    $v = $data[$key];
    if (is_bool($v)) return $v;
    if ($v === 1 || $v === '1' || $v === 'true') return true;
    if ($v === 0 || $v === '0' || $v === 'false') return false;
    da_error('قيمة غير صحيحة في حقل: ' . $key . '.', 400);
    return null;
}

/* تاريخ YYYY-MM-DD أو فارغ (يرجع null) */
function da_date($data, $key, $required) {
    $v = da_str($data, $key, 10, $required);
    if ($v === '') return null;
    $d = DateTimeImmutable::createFromFormat('Y-m-d', $v);
    if ($d === false || $d->format('Y-m-d') !== $v) da_error('تاريخ غير صحيح في حقل: ' . $key . '.', 400);
    return $v;
}

/* شهر YYYY-MM أو فارغ (يرجع null) */
function da_month_value($data, $key, $required) {
    $v = da_str($data, $key, 7, $required);
    if ($v === '') return null;
    if (!preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $v)) da_error('شهر غير صحيح في حقل: ' . $key . '.', 400);
    return $v;
}

function da_username($value) {
    $u = strtolower(trim((string) $value));
    if (!preg_match('/^[a-z0-9_.-]{3,30}$/', $u)) {
        da_error('اسم المستخدم من 3 إلى 30 حرفًا إنجليزيًا صغيرًا أو رقمًا.', 400);
    }
    return $u;
}

function da_strong_password($pw, $min) {
    if (!is_string($pw) || da_len($pw) < $min || da_len($pw) > 200
        || !preg_match('/[A-Za-z]/', $pw) || !preg_match('/\d/', $pw)) {
        da_error('كلمة المرور ' . $min . ' أحرف على الأقل وفيها حرف ورقم.', 400);
    }
}

function da_uuid() {
    $b = random_bytes(16);
    $b[6] = chr((ord($b[6]) & 0x0f) | 0x40);
    $b[8] = chr((ord($b[8]) & 0x3f) | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($b), 4));
}

function da_temp_password() {
    $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    $out = '';
    for ($i = 0; $i < 10; $i++) {
        $out .= $alphabet[random_int(0, strlen($alphabet) - 1)];
    }
    return substr($out, 0, 5) . '-' . substr($out, 5);
}

function da_ip() {
    $ip = isset($_SERVER['REMOTE_ADDR']) ? (string) $_SERVER['REMOTE_ADDR'] : '';
    return da_cut($ip, 45);
}

/* ---------- الجلسة ---------- */

function da_set_cookie($token, $expiresTs) {
    setcookie(da_cookie_name(), $token, array(
        'expires' => $expiresTs,
        'path' => '/',
        'secure' => true,
        'httponly' => true,
        'samesite' => 'Strict',
    ));
}

function da_clear_cookie() {
    setcookie(da_cookie_name(), '', array(
        'expires' => time() - 3600,
        'path' => '/',
        'secure' => true,
        'httponly' => true,
        'samesite' => 'Strict',
    ));
}

/* المستخدم الحالي من كوكي الجلسة فقط؛ التوكن نفسه لا يُحفظ، sha256 له فقط */
function da_current_user($pdo) {
    $name = da_cookie_name();
    if (!isset($_COOKIE[$name])) return null;
    $token = (string) $_COOKIE[$name];
    if (!preg_match('/^[a-f0-9]{64}$/', $token)) return null;
    $roleKeyCol = da_has_column($pdo, 'users', 'role_key') ? ', u.role_key' : '';
    $user = da_one($pdo,
        'SELECT u.id, u.username, u.name, u.role, u.client_id, u.must_change, u.active, u.last_login, u.created_at'
        . $roleKeyCol . '
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > NOW()',
        array(hash('sha256', $token)));
    if ($user !== null && !isset($user['role_key'])) {
        $user['role_key'] = $user['role'] === 'owner' ? 'owner' : 'client';
    }
    if ($user === null || (int) $user['active'] !== 1) return null;
    return $user;
}

function da_require_user($pdo) {
    $user = da_current_user($pdo);
    if ($user === null) da_error('سجّل دخول أول.', 401);
    return $user;
}

function da_require_owner($pdo) {
    $user = da_require_user($pdo);
    if ($user['role'] !== 'owner') da_error('هذه العملية للمالك فقط.', 403);
    return $user;
}

/* صلاحيات الأدوار: المالك كل شيء. غيره: user_permissions إن وجدت صفوف له
   فهي النهائية، وإلا role_permissions لدوره role_key. قاعدة قديمة بلا جداول
   الصلاحيات: المالك فقط (لا فتح صامت). */
function da_user_permissions($pdo, $user) {
    if ($user['role'] === 'owner' || (isset($user['role_key']) && $user['role_key'] === 'owner')) {
        return array('*');
    }
    if (!da_has_table($pdo, 'user_permissions') || !da_has_table($pdo, 'role_permissions')) {
        return array();
    }
    $custom = da_all_rows($pdo,
        'SELECT permission_id FROM user_permissions WHERE user_id = ?', array($user['id']));
    if ($custom !== array()) {
        return array_map(function ($r) { return $r['permission_id']; }, $custom);
    }
    $roleKey = isset($user['role_key']) && $user['role_key'] !== '' ? $user['role_key'] : 'client';
    $rows = da_all_rows($pdo,
        'SELECT permission_id FROM role_permissions WHERE role_id = ?', array($roleKey));
    return array_map(function ($r) { return $r['permission_id']; }, $rows);
}

function da_has_permission($pdo, $user, $permission) {
    $perms = da_user_permissions($pdo, $user);
    return in_array('*', $perms, true) || in_array($permission, $perms, true);
}

function da_require_permission($pdo, $permission) {
    $user = da_require_user($pdo);
    if (!da_has_permission($pdo, $user, $permission)) {
        da_error('دورك الحالي لا يملك صلاحية تنفيذ هذه العملية (' . $permission . ').', 403);
    }
    return $user;
}

function da_require_client($pdo) {
    $user = da_require_user($pdo);
    if ($user['role'] !== 'client' || empty($user['client_id'])) {
        da_error('سجّل دخول كعميل.', 403);
    }
    return $user;
}

/* ---------- تحويل شكل البيانات لما تتوقعه assets/api.js ---------- */

function da_num_out($v) {
    if ($v === null || $v === '') return null;
    $f = (float) $v;
    return floor($f) === $f ? (int) $f : $f;
}

function da_ms($datetime) {
    if ($datetime === null || $datetime === '') return null;
    $ts = strtotime((string) $datetime);
    return $ts === false ? null : $ts * 1000;
}

function da_map_user($r) {
    return array(
        'id' => $r['id'],
        'username' => $r['username'],
        'name' => $r['name'],
        'role' => $r['role'],
        'client_id' => $r['client_id'],
        'active' => (bool) (int) $r['active'],
        'must_change' => (bool) (int) $r['must_change'],
        'last_login' => da_ms(isset($r['last_login']) ? $r['last_login'] : null),
        'created' => da_ms(isset($r['created_at']) ? $r['created_at'] : null),
    );
}

function da_map_package($r) {
    $features = array();
    if (!empty($r['features'])) {
        $decoded = json_decode($r['features'], true);
        if (is_array($decoded)) $features = $decoded;
    }
    return array(
        'id' => $r['id'],
        'name' => $r['name'],
        'price' => da_num_out($r['price']),
        'period' => $r['period'],
        'limits' => array(
            'credits' => da_num_out($r['lim_credits']),
            'maint' => da_num_out($r['lim_maint']),
            'requests' => da_num_out($r['lim_requests']),
            /* حدود ملفات المشاريع؛ null = بدون حد باقة (وقاعدة قديمة بلا الأعمدة) */
            'file_mb' => da_num_out(isset($r['lim_file_mb']) ? $r['lim_file_mb'] : null),
            'files_total_mb' => da_num_out(isset($r['lim_files_total_mb']) ? $r['lim_files_total_mb'] : null),
            'file_count' => da_num_out(isset($r['lim_file_count']) ? $r['lim_file_count'] : null),
        ),
        'features' => $features,
    );
}

function da_map_client($r) {
    return array(
        'id' => $r['id'],
        'name' => $r['name'],
        'company' => $r['company'],
        'activity' => isset($r['activity']) ? $r['activity'] : null,
        'contact_name' => isset($r['contact_name']) ? $r['contact_name'] : null,
        'phone' => $r['phone'],
        'email' => $r['email'],
        'city' => $r['city'],
        'package_id' => $r['package_id'],
        'start' => $r['start_date'],
        'end' => $r['end_date'],
        'start_date' => $r['start_date'],
        'end_date' => $r['end_date'],
        'status' => $r['status'],
        'notes' => $r['notes'],
        'created' => da_ms(isset($r['created_at']) ? $r['created_at'] : null),
    );
}

function da_map_project($r) {
    $stages = array();
    if (!empty($r['stages'])) {
        $decoded = json_decode($r['stages'], true);
        if (is_array($decoded)) $stages = $decoded;
    }
    return array(
        'id' => $r['id'],
        'client_id' => $r['client_id'],
        'title' => $r['title'],
        'status' => $r['status'],
        'start' => $r['start_date'],
        'due' => $r['due_date'],
        'start_date' => $r['start_date'],
        'due_date' => $r['due_date'],
        'stages' => $stages,
    );
}

function da_map_message($r) {
    return array(
        'from' => $r['sender'],
        'sender' => $r['sender'],
        'text' => $r['body'],
        'body' => $r['body'],
        'at' => da_ms($r['at']),
    );
}

function da_map_request($r, $messages) {
    return array(
        'id' => $r['id'],
        'no' => (int) $r['no'],
        'client_id' => $r['client_id'],
        'title' => $r['title'],
        'type' => $r['type'],
        'priority' => $r['priority'],
        'status' => $r['status'],
        'created' => da_ms($r['created_at']),
        'updated' => da_ms($r['updated_at']),
        'created_at' => $r['created_at'],
        'updated_at' => $r['updated_at'],
        'messages' => $messages,
    );
}

function da_map_report($r) {
    return array(
        'id' => $r['id'],
        'client_id' => $r['client_id'],
        'title' => $r['title'],
        'kind' => $r['kind'],
        'url' => $r['url'] === null ? '' : $r['url'],
        'note' => $r['note'] === null ? '' : $r['note'],
        'period' => $r['period'] === null ? '' : $r['period'],
        'date' => $r['published'],
        'published' => $r['published'],
    );
}

function da_map_invoice($r) {
    return array(
        'id' => $r['id'],
        'no' => (int) $r['no'],
        'client_id' => $r['client_id'],
        'desc' => $r['description'],
        'description' => $r['description'],
        'amount' => da_num_out($r['amount']),
        'vat' => da_num_out($r['vat']),
        'total' => da_num_out($r['total']),
        'issued' => $r['issued'],
        'due' => $r['due'],
        'status' => $r['status'],
        'paid_at' => $r['paid_at'],
    );
}

function da_map_rent($r) {
    $sample = (bool) (int) $r['sample'];
    return array(
        'id' => $r['id'],
        'city' => $r['city'],
        'district' => $r['district'],
        'type' => $r['type'],
        'min' => da_num_out($r['min']),
        'avg' => da_num_out($r['avg']),
        'max' => da_num_out($r['max']),
        'source' => $r['source'],
        'date' => $r['date'],
        'sample' => $sample,
        'confidence' => $sample ? 'estimate' : 'owner',
        'auto' => false,
    );
}

function da_map_usage_row($r) {
    return array(
        'client_id' => $r['client_id'],
        'tool' => $r['tool'],
        'month' => $r['month'],
        'count' => da_num_out($r['count']),
    );
}

function da_map_log($r) {
    return array(
        'id' => (int) $r['id'],
        'at' => da_ms($r['at']),
        'who' => $r['who'],
        'action' => $r['action'],
        'ip' => isset($r['ip']) ? $r['ip'] : null,
        'user_id' => isset($r['user_id']) ? $r['user_id'] : null,
    );
}

/* طلب واحد مع رسائله مرتبة بالوقت */
function da_fetch_request($pdo, $id) {
    $row = da_one($pdo, 'SELECT * FROM requests WHERE id = ?', array($id));
    if ($row === null) return null;
    $msgs = da_all_rows($pdo,
        'SELECT * FROM request_messages WHERE request_id = ? ORDER BY at ASC, id ASC', array($id));
    $mapped = array();
    foreach ($msgs as $m) $mapped[] = da_map_message($m);
    return da_map_request($row, $mapped);
}

/* كل الطلبات (أو طلبات عميل واحد) مع رسائلها مرتبة */
function da_fetch_requests($pdo, $clientId) {
    if ($clientId === null) {
        $rows = da_all_rows($pdo, 'SELECT * FROM requests ORDER BY created_at ASC, no ASC', array());
        $msgs = da_all_rows($pdo, 'SELECT * FROM request_messages ORDER BY at ASC, id ASC', array());
    } else {
        $rows = da_all_rows($pdo,
            'SELECT * FROM requests WHERE client_id = ? ORDER BY created_at ASC, no ASC', array($clientId));
        $msgs = da_all_rows($pdo,
            'SELECT m.* FROM request_messages m JOIN requests r ON r.id = m.request_id
             WHERE r.client_id = ? ORDER BY m.at ASC, m.id ASC', array($clientId));
    }
    $byRequest = array();
    foreach ($msgs as $m) {
        if (!isset($byRequest[$m['request_id']])) $byRequest[$m['request_id']] = array();
        $byRequest[$m['request_id']][] = da_map_message($m);
    }
    $out = array();
    foreach ($rows as $r) {
        $out[] = da_map_request($r, isset($byRequest[$r['id']]) ? $byRequest[$r['id']] : array());
    }
    return $out;
}

/* العميل وباقته؛ يرجع array(clientRow, packageRow) أو يوقف بخطأ */
function da_client_and_package($pdo, $clientId) {
    $client = da_one($pdo, 'SELECT * FROM clients WHERE id = ?', array($clientId));
    if ($client === null) da_error('ما لقينا حسابك. تواصل مع العالم الرقمي.', 404);
    $package = da_one($pdo, 'SELECT * FROM packages WHERE id = ?', array($client['package_id']));
    if ($package === null) da_error('باقة حسابك غير موجودة. تواصل مع العالم الرقمي.', 500);
    return array($client, $package);
}

/* استخدام الشهر الحالي: {credits, maint, requests} */
function da_usage_current($pdo, $clientId) {
    $used = array('credits' => 0, 'maint' => 0, 'requests' => 0);
    $rows = da_all_rows($pdo,
        'SELECT tool, `count` FROM usage_counts WHERE client_id = ? AND month = ?',
        array($clientId, date('Y-m')));
    foreach ($rows as $r) {
        if (isset($used[$r['tool']])) $used[$r['tool']] = da_num_out($r['count']);
    }
    return $used;
}

function da_bump_usage($pdo, $clientId, $tool, $amount) {
    da_q($pdo,
        'INSERT INTO usage_counts (client_id, tool, month, `count`) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE `count` = `count` + VALUES(`count`)',
        array($clientId, $tool, date('Y-m'), $amount));
}

/* أسعار خصم الرصيد مع قيم افتراضية لو الجدول ناقص */
function da_costs($pdo) {
    $costs = array('manual' => 1, 'file' => 2, 'ai' => 5);
    $rows = da_all_rows($pdo, 'SELECT action, cost FROM credit_costs', array());
    foreach ($rows as $r) {
        if (isset($costs[$r['action']])) $costs[$r['action']] = da_num_out($r['cost']);
    }
    return $costs;
}

/* ---------- ملفات مشاريع العملاء ----------
   قائمة بيضاء صارمة بالامتداد + MIME الحقيقي (finfo) + بصمة المحتوى
   (magic bytes) للأنواع الرئيسية. SVG والتنفيذيات مرفوضة لأنها ليست في
   القائمة أصلًا. الملف يُحفظ باسم عشوائي خارج جذر الويب، ولا يُقدَّم إلا
   عبر نقطة التنزيل المصادقة، ونوع المحتوى عند التنزيل من هذه القائمة
   فقط لا من المستخدم ولا من قاعدة البيانات. */

function da_cfg_int($key, $default) {
    $v = da_cfg($key, $default);
    return is_numeric($v) ? (int) $v : (int) $default;
}

/* ext => نوع التنزيل الآمن، أنواع finfo المقبولة، نوع البصمة، kind الافتراضي */
function da_file_types() {
    $zipMimes = array('application/zip', 'application/octet-stream');
    $oleMimes = array('application/octet-stream', 'application/x-ole-storage', 'application/CDFV2');
    return array(
        'xlsx' => array('type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'mimes' => array_merge(array('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'), $zipMimes),
            'magic' => 'zip', 'kind' => 'data'),
        'xls' => array('type' => 'application/vnd.ms-excel',
            'mimes' => array_merge(array('application/vnd.ms-excel'), $oleMimes),
            'magic' => 'ole', 'kind' => 'data'),
        'csv' => array('type' => 'text/csv; charset=utf-8',
            'mimes' => array('text/plain', 'text/csv', 'application/csv', 'text/x-csv'),
            'magic' => 'text', 'kind' => 'data'),
        'png' => array('type' => 'image/png', 'mimes' => array('image/png'),
            'magic' => 'png', 'kind' => 'image'),
        'jpg' => array('type' => 'image/jpeg', 'mimes' => array('image/jpeg'),
            'magic' => 'jpg', 'kind' => 'image'),
        'jpeg' => array('type' => 'image/jpeg', 'mimes' => array('image/jpeg'),
            'magic' => 'jpg', 'kind' => 'image'),
        'webp' => array('type' => 'image/webp', 'mimes' => array('image/webp'),
            'magic' => 'webp', 'kind' => 'image'),
        'gif' => array('type' => 'image/gif', 'mimes' => array('image/gif'),
            'magic' => 'gif', 'kind' => 'image'),
        'pbix' => array('type' => 'application/octet-stream', 'mimes' => $zipMimes,
            'magic' => 'zip', 'kind' => 'bi'),
        'pbit' => array('type' => 'application/octet-stream', 'mimes' => $zipMimes,
            'magic' => 'zip', 'kind' => 'bi'),
        'twbx' => array('type' => 'application/octet-stream', 'mimes' => $zipMimes,
            'magic' => 'zip', 'kind' => 'bi'),
        'twb' => array('type' => 'application/xml',
            'mimes' => array('text/xml', 'application/xml', 'text/plain'),
            'magic' => 'twb', 'kind' => 'bi'),
        'hyper' => array('type' => 'application/octet-stream',
            'mimes' => array('application/octet-stream'),
            'magic' => 'hyper', 'kind' => 'bi'),
        'pdf' => array('type' => 'application/pdf', 'mimes' => array('application/pdf'),
            'magic' => 'pdf', 'kind' => 'document'),
        'pptx' => array('type' => 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            'mimes' => array_merge(array('application/vnd.openxmlformats-officedocument.presentationml.presentation'), $zipMimes),
            'magic' => 'zip', 'kind' => 'document'),
        'ppt' => array('type' => 'application/vnd.ms-powerpoint',
            'mimes' => array_merge(array('application/vnd.ms-powerpoint'), $oleMimes),
            'magic' => 'ole', 'kind' => 'document'),
        'docx' => array('type' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'mimes' => array_merge(array('application/vnd.openxmlformats-officedocument.wordprocessingml.document'), $zipMimes),
            'magic' => 'zip', 'kind' => 'document'),
        'doc' => array('type' => 'application/msword',
            'mimes' => array_merge(array('application/msword'), $oleMimes),
            'magic' => 'ole', 'kind' => 'document'),
        'zip' => array('type' => 'application/zip', 'mimes' => $zipMimes,
            'magic' => 'zip', 'kind' => 'archive'),
        'json' => array('type' => 'application/json',
            'mimes' => array('application/json', 'text/plain'),
            'magic' => 'json', 'kind' => 'data'),
        'parquet' => array('type' => 'application/vnd.apache.parquet',
            'mimes' => array('application/octet-stream', 'application/vnd.apache.parquet'),
            'magic' => 'parquet', 'kind' => 'data'),
    );
}

function da_file_kinds() {
    return array('data', 'image', 'bi', 'document', 'archive', 'other');
}

/* يتحقق من اسم العميل الأصلي ويرجع array(الاسم الآمن للعرض, الامتداد).
   يرفض: مسارات، أسماء مخفية، امتدادًا خارج القائمة البيضاء (SVG ضمنها)،
   وامتدادًا وسيطًا خطرًا مثل file.php.xlsx. */
function da_original_filename($raw) {
    $name = basename(str_replace('\\', '/', (string) $raw));
    if ($name === '' || $name === '.' || $name === '..'
        || preg_match('/[\x00-\x1F\x7F]/', $name)
        || $name[0] === '.' || preg_match('/[.\s]$/', $name)
        || da_len($name) > 255) {
        da_error('اسم الملف غير صحيح.', 400);
    }
    $dot = strrpos($name, '.');
    if ($dot === false || $dot === 0) {
        da_error('نوع الملف غير مسموح. الأنواع المقبولة: Excel وCSV وPDF وصور وملفات Power BI وTableau وWord وPowerPoint وZIP وJSON وParquet.', 400);
    }
    $ext = strtolower(substr($name, $dot + 1));
    $types = da_file_types();
    if (!isset($types[$ext])) {
        da_error('نوع الملف غير مسموح. الأنواع المقبولة: Excel وCSV وPDF وصور وملفات Power BI وTableau وWord وPowerPoint وZIP وJSON وParquet.', 400);
    }
    $dangerous = array('php', 'phtml', 'phar', 'exe', 'com', 'bat', 'cmd', 'sh',
        'js', 'mjs', 'html', 'htm', 'xhtml', 'svg', 'htaccess', 'asp', 'aspx',
        'jsp', 'py', 'pl', 'rb', 'jar', 'war', 'swf', 'cgi', 'dll', 'so', 'msi');
    $parts = explode('.', $name);
    for ($i = 1; $i < count($parts) - 1; $i++) {
        if (in_array(strtolower($parts[$i]), $dangerous, true)) {
            da_error('اسم الملف غير صحيح.', 400);
        }
    }
    return array($name, $ext);
}

/* بصمة المحتوى للأنواع الرئيسية؛ $head أول 64KB على الأكثر */
function da_file_magic_ok($magic, $head, $tmpPath, $size) {
    if ($magic === 'zip') {
        return substr($head, 0, 4) === "PK\x03\x04"
            || substr($head, 0, 4) === "PK\x05\x06"
            || substr($head, 0, 4) === "PK\x07\x08";
    }
    if ($magic === 'ole') {
        return substr($head, 0, 8) === "\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1";
    }
    if ($magic === 'png') {
        return substr($head, 0, 8) === "\x89PNG\r\n\x1A\n";
    }
    if ($magic === 'jpg') {
        return substr($head, 0, 3) === "\xFF\xD8\xFF";
    }
    if ($magic === 'gif') {
        $sig = substr($head, 0, 6);
        return $sig === 'GIF87a' || $sig === 'GIF89a';
    }
    if ($magic === 'webp') {
        return substr($head, 0, 4) === 'RIFF' && substr($head, 8, 4) === 'WEBP';
    }
    if ($magic === 'pdf') {
        return substr($head, 0, 5) === '%PDF-';
    }
    if ($magic === 'parquet') {
        if (substr($head, 0, 4) !== 'PAR1' || $size < 12) return false;
        $fh = @fopen($tmpPath, 'rb');
        if ($fh === false) return false;
        fseek($fh, -4, SEEK_END);
        $tail = fread($fh, 4);
        fclose($fh);
        return $tail === 'PAR1';
    }
    if ($magic === 'twb') {
        /* ملف Tableau XML: لا NUL وجذر workbook في البداية */
        return strpos($head, "\x00") === false
            && preg_match('/<workbook[\s>]/', $head) === 1;
    }
    if ($magic === 'text') {
        /* CSV نصي: لا NUL (إلا ملف UTF-16 بعلامة BOM)، ويفحص الباقي مقطّعًا */
        if (substr($head, 0, 2) === "\xFF\xFE" || substr($head, 0, 2) === "\xFE\xFF") {
            return true;
        }
        $fh = @fopen($tmpPath, 'rb');
        if ($fh === false) return false;
        $ok = true;
        while (!feof($fh)) {
            $chunk = fread($fh, 65536);
            if ($chunk === false) { $ok = false; break; }
            if (strpos($chunk, "\x00") !== false) { $ok = false; break; }
        }
        fclose($fh);
        return $ok;
    }
    if ($magic === 'json') {
        /* JSON صالح كاملًا؛ سقف 20MB حتى لا يُقرأ ملف ضخم في الذاكرة */
        if ($size > 20 * 1024 * 1024) {
            da_error('ملف JSON أكبر من 20 ميجابايت؛ قسّمه أو ارفعه مضغوطًا ZIP.', 413);
        }
        $raw = @file_get_contents($tmpPath);
        if ($raw === false || strpos($raw, "\x00") !== false) return false;
        json_decode($raw);
        return json_last_error() === JSON_ERROR_NONE;
    }
    /* hyper: لا بصمة عامة موثقة؛ يعتمد على finfo والقائمة البيضاء والتخزين الآمن */
    return $magic === 'hyper';
}

/* التحقق الكامل من محتوى ملف مرفوع؛ يرجع MIME الحقيقي أو يوقف بخطأ عربي */
function da_validate_uploaded_file($tmpPath, $ext, $size) {
    $types = da_file_types();
    if (!isset($types[$ext])) da_error('نوع الملف غير مسموح.', 400);
    if (!function_exists('finfo_open')) {
        da_error('الخادم غير مهيأ لفحص الملفات بعد. تواصل مع العالم الرقمي.', 503);
    }
    $finfo = finfo_open(FILEINFO_MIME_TYPE);
    $mime = $finfo === false ? false : finfo_file($finfo, $tmpPath);
    if ($finfo !== false) finfo_close($finfo);
    if (!is_string($mime) || !in_array($mime, $types[$ext]['mimes'], true)) {
        da_error('محتوى الملف لا يطابق نوعه المعلن. تأكد من الملف وجرّب مرة ثانية.', 400);
    }
    $fh = @fopen($tmpPath, 'rb');
    if ($fh === false) da_error('تعذر قراءة الملف المرفوع. جرّب مرة ثانية.', 400);
    $head = fread($fh, 65536);
    fclose($fh);
    if (!is_string($head) || !da_file_magic_ok($types[$ext]['magic'], $head, $tmpPath, $size)) {
        da_error('محتوى الملف لا يطابق نوعه المعلن. تأكد من الملف وجرّب مرة ثانية.', 400);
    }
    return $mime;
}

/* مجلد التخزين: من storage_path أو افتراضيًا خارج public_html. ينشئه عند
   الحاجة بصلاحيات 750 ويضع .htaccess مانعًا وindex.html فارغًا دفاعًا
   إضافيًا؛ إن كان داخل جذر الويب وتعذر وضع الحماية يرفض العمل (fail closed). */
function da_storage_dir() {
    $configured = trim((string) da_cfg('storage_path', ''));
    if ($configured !== '') {
        $dir = rtrim($configured, '/');
        if ($dir === '' || $dir[0] !== '/') {
            /* مسار نسبي يُحسب من فوق public_html لا من داخله */
            $dir = dirname(dirname(__DIR__)) . '/' . $dir;
        }
    } else {
        /* __DIR__ هو public_html/api؛ فوق public_html بدرجة */
        $dir = dirname(dirname(__DIR__)) . '/da-storage/project-files';
    }
    if (!is_dir($dir)) {
        if (!@mkdir($dir, 0750, true) && !is_dir($dir)) {
            da_error('الخادم غير مهيأ لتخزين الملفات بعد: أنشئ مجلد التخزين خارج public_html واجعله قابلًا لكتابة PHP، أو اضبط storage_path في config.php.', 503);
        }
        @chmod($dir, 0750);
    }
    if (!is_writable($dir)) {
        da_error('الخادم غير مهيأ لتخزين الملفات بعد: مجلد التخزين غير قابل لكتابة PHP.', 503);
    }
    $real = realpath($dir);
    if ($real !== false) $dir = $real;
    $webRoots = array(dirname(__DIR__));
    if (!empty($_SERVER['DOCUMENT_ROOT'])) $webRoots[] = (string) $_SERVER['DOCUMENT_ROOT'];
    $insideWeb = false;
    foreach ($webRoots as $root) {
        $rootReal = realpath($root);
        if ($rootReal !== false
            && ($dir === $rootReal || strpos($dir, $rootReal . '/') === 0)) {
            $insideWeb = true;
        }
    }
    $htaccess = $dir . '/.htaccess';
    if (!is_file($htaccess)) {
        $rules = "Options -Indexes -ExecCGI\n"
            . "<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n"
            . "<IfModule !mod_authz_core.c>\nOrder allow,deny\nDeny from all\n</IfModule>\n";
        if (@file_put_contents($htaccess, $rules) === false && $insideWeb) {
            da_error('الخادم غير مهيأ لتخزين الملفات بعد: مجلد التخزين داخل جذر الويب وتعذر حمايته. انقله خارج public_html.', 503);
        }
    }
    if (!is_file($dir . '/index.html')) {
        @file_put_contents($dir . '/index.html', '');
    }
    return $dir;
}

/* حدود ملفات الباقة بعد سقوف الإعدادات العامة؛ null = بدون حد */
function da_file_limits($package) {
    $limits = array(
        'file_mb' => da_num_out(isset($package['lim_file_mb']) ? $package['lim_file_mb'] : null),
        'files_total_mb' => da_num_out(isset($package['lim_files_total_mb']) ? $package['lim_files_total_mb'] : null),
        'file_count' => da_num_out(isset($package['lim_file_count']) ? $package['lim_file_count'] : null),
    );
    $caps = array(
        'file_mb' => da_cfg_int('max_file_mb', 250),
        'files_total_mb' => da_cfg_int('max_files_total_mb', 0),
        'file_count' => da_cfg_int('max_file_count', 0),
    );
    foreach ($caps as $key => $cap) {
        if ($cap > 0 && ($limits[$key] === null || $cap < $limits[$key])) {
            $limits[$key] = $cap;
        }
    }
    return $limits;
}

/* استخدام ملفات عميل: العدد والإجمالي بالبايت */
function da_files_usage($pdo, $clientId) {
    $row = da_one($pdo,
        'SELECT COUNT(*) AS n, COALESCE(SUM(size_bytes), 0) AS total
         FROM project_files WHERE client_id = ?',
        array($clientId));
    return array(
        'count' => $row === null ? 0 : (int) $row['n'],
        'total_bytes' => $row === null ? 0 : (int) $row['total'],
    );
}

/* شكل ملف مشروع للواجهة؛ stored_name لا يخرج أبدًا */
function da_map_project_file($r, $includeClient) {
    $analysis = null;
    if (!empty($r['analysis'])) {
        $decoded = json_decode($r['analysis'], true);
        if (is_array($decoded)) $analysis = $decoded;
    }
    $dot = strrpos((string) $r['original_name'], '.');
    $out = array(
        'id' => $r['id'],
        'project_id' => $r['project_id'],
        'original_name' => $r['original_name'],
        'ext' => $dot === false ? '' : strtolower(substr((string) $r['original_name'], $dot + 1)),
        'mime' => $r['mime'],
        'size_bytes' => (int) $r['size_bytes'],
        'sha256' => $r['sha256'],
        'kind' => $r['kind'],
        /* analysis خادمي فقط مستقبلًا؛ ما يرسله العميل يُتجاهل ولا يُخزَّن */
        'analysis' => $analysis,
        'created' => da_ms(isset($r['created_at']) ? $r['created_at'] : null),
        'created_at' => isset($r['created_at']) ? $r['created_at'] : null,
        'download_url' => 'client/files/download?id=' . $r['id'],
    );
    if ($includeClient) $out['client_id'] = $r['client_id'];
    return $out;
}

/* ---------- مهام وخط سير الوكلاء (workflow) ----------
   مهمة مملوكة لمنشأة (client_id) ومراحل مسندة لوكلاء أو بشر، وخط زمني
   أحداث، وربط ملفات مشاريع وتقارير. الملكية والصلاحية تُفرضان في
   index.php؛ هنا القوالب والتحقق والتحويل واشتقاق الحالة فقط. */

function da_wf_goal_types() {
    return array('general', 'dashboard', 'report', 'feasibility',
        'website', 'hr_gov', 'content', 'finance');
}

function da_wf_stage_statuses() {
    return array('waiting', 'running', 'awaiting_client', 'done', 'blocked');
}

function da_wf_task_statuses() {
    return array('new', 'in_progress', 'awaiting_client', 'blocked', 'done');
}

function da_wf_status_label($status) {
    $labels = array(
        'new' => 'جديدة', 'waiting' => 'بانتظار البدء', 'running' => 'قيد التنفيذ',
        'awaiting_client' => 'بانتظار اعتماد العميل', 'done' => 'منجزة',
        'blocked' => 'متعثرة', 'in_progress' => 'قيد التنفيذ',
    );
    return isset($labels[$status]) ? $labels[$status] : $status;
}

function da_is_uuid($value) {
    return is_string($value)
        && preg_match('/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/', trim($value)) === 1;
}

/* عميل منشأة: حساب client مرتبط بمنشأة. فريق: مالك، أو حساب بلا منشأة
   ودوره ليس client (محلل/دعم/محاسب/مشاهد/مدير عمليات). حساب client بلا
   منشأة ودور client مكسور الإعداد فلا هو عميل ولا فريق. */
function da_wf_is_client($user) {
    return $user['role'] === 'client' && !empty($user['client_id']);
}

function da_wf_is_staff($user) {
    if ($user['role'] === 'owner') return true;
    if (!empty($user['client_id'])) return false;
    $roleKey = isset($user['role_key']) ? $user['role_key'] : 'client';
    return $roleKey !== 'client';
}

/* جداول workflow وأعمدة ربط التقارير لازم تكون مرحّلة؛ غيابها 503 صريح
   بدل حفظ ناقص أو خطأ SQL مكشوف (انظر ترحيل schema.sql وAPI.md). */
function da_require_workflow_schema($pdo) {
    foreach (array('tasks', 'task_stages', 'task_events', 'task_files') as $table) {
        if (!da_has_table($pdo, $table)) {
            da_error('الخادم غير مهيأ لمهام سير العمل بعد: حدّث قاعدة البيانات بملف schema.sql الأخير.', 503);
        }
    }
    foreach (array('task_id', 'stage_id', 'output_data') as $column) {
        if (!da_has_column($pdo, 'reports', $column)) {
            da_error('الخادم غير مهيأ لمهام سير العمل بعد: حدّث قاعدة البيانات بملف schema.sql الأخير وشغّل ترحيل أعمدة التقارير المعلّق فيه.', 503);
        }
    }
}

/* هل يقدر المستخدم يشوف مهمة بعينها؟ عميل: منشأته وبصلاحية workflow.view.
   فريق: workflow.view ومعها workflow.manage للكل، وبدون manage المسندة
   إليه مرحلة منها فقط. غير ذلك false ويرد المعالج 404 بلا كشف وجودها. */
function da_wf_can_view_task($pdo, $user, $task) {
    if (!da_has_permission($pdo, $user, 'workflow.view')) return false;
    if (da_wf_is_client($user)) return $task['client_id'] === $user['client_id'];
    if (!da_wf_is_staff($user)) return false;
    if (da_has_permission($pdo, $user, 'workflow.manage')) return true;
    $row = da_one($pdo,
        'SELECT COUNT(*) AS n FROM task_stages WHERE task_id = ? AND assignee_user_id = ?',
        array($task['id'], $user['id']));
    return $row !== null && (int) $row['n'] > 0;
}

/* مراحل مقترحة حسب نوع الهدف؛ agent_key أسماء مقترحة لا سجل وكلاء ملزم،
   ومرحلة الاعتماد بشرية باسم العميل. كلها waiting: لا ندّعي بدء عمل لم يبدأ. */
function da_wf_templates() {
    $approval = array('اعتماد العميل والتسليم', null, null, 'human', 'العميل', 'اعتماد وتسليم');
    return array(
        'dashboard' => array(
            array('جمع البيانات والتحقق منها', 'data_bi', 'وكيل البيانات وذكاء الأعمال', 'agent', null, null),
            array('تصميم المؤشرات ولوحة المتابعة', 'data_bi', 'وكيل البيانات وذكاء الأعمال', 'agent', null, null),
            array('مراجعة الجودة والأرقام', 'quality', 'وكيل الجودة والتدقيق', 'agent', null, null),
            $approval,
        ),
        'report' => array(
            array('جمع البيانات وتنظيفها', 'data_bi', 'وكيل البيانات وذكاء الأعمال', 'agent', null, null),
            array('التحليل واستخراج النتائج', 'data_bi', 'وكيل البيانات وذكاء الأعمال', 'agent', null, null),
            array('إعداد التقرير والتوصيات', 'data_bi', 'وكيل البيانات وذكاء الأعمال', 'agent', null, null),
            $approval,
        ),
        'feasibility' => array(
            array('جمع بيانات السوق والتكاليف', 'finance', 'وكيل المالية والتسعير', 'agent', null, null),
            array('بناء النموذج المالي والافتراضات', 'finance', 'وكيل المالية والتسعير', 'agent', null, null),
            array('مراجعة الجودة والمخاطر', 'quality', 'وكيل الجودة والتدقيق', 'agent', null, null),
            $approval,
        ),
        'website' => array(
            array('تحديد المتطلبات والمحتوى', 'product', 'وكيل إدارة المنتج', 'agent', null, null),
            array('التصميم والهوية', 'ux_brand', 'وكيل تجربة المستخدم والهوية', 'agent', null, null),
            array('التطوير والربط', 'apps_web', 'وكيل التطبيقات والمواقع', 'agent', null, null),
            array('الاختبار والإطلاق', 'quality', 'وكيل الجودة والتدقيق', 'agent', null, null),
            $approval,
        ),
        'hr_gov' => array(
            array('مراجعة المتطلبات والجهات المعنية', 'hr_gov', 'وكيل الموارد البشرية والجهات الحكومية', 'agent', null, null),
            array('تجهيز المستندات والبيانات', 'hr_gov', 'وكيل الموارد البشرية والجهات الحكومية', 'agent', null, null),
            array('التنفيذ والمتابعة مع الجهة', 'hr_gov', 'وكيل الموارد البشرية والجهات الحكومية', 'agent', null, null),
            $approval,
        ),
        'content' => array(
            array('بحث الموضوع والاتجاهات', 'content', 'وكيل المحتوى والاتجاهات', 'agent', null, null),
            array('إعداد المحتوى', 'content', 'وكيل المحتوى والاتجاهات', 'agent', null, null),
            array('مراجعة الجودة', 'quality', 'وكيل الجودة والتدقيق', 'agent', null, null),
            $approval,
        ),
        'finance' => array(
            array('جمع البيانات المالية', 'finance', 'وكيل المالية والتسعير', 'agent', null, null),
            array('التحليل والتسعير', 'finance', 'وكيل المالية والتسعير', 'agent', null, null),
            array('مراجعة الجودة والأرقام', 'quality', 'وكيل الجودة والتدقيق', 'agent', null, null),
            $approval,
        ),
        'general' => array(
            array('فهم الهدف وجمع المعلومات', 'ops', 'وكيل إدارة العمليات', 'agent', null, null),
            array('التنفيذ', 'ops', 'وكيل إدارة العمليات', 'agent', null, null),
            array('مراجعة الجودة', 'quality', 'وكيل الجودة والتدقيق', 'agent', null, null),
            $approval,
        ),
    );
}

/* نوع الهدف من حقل صريح، وإلا كلمات مفتاحية في العنوان/الهدف، وإلا general */
function da_wf_goal_type($data, $title, $goal) {
    $explicit = da_str($data, 'goal_type', 20, false);
    if ($explicit !== '') return da_enum($explicit, da_wf_goal_types(), 'نوع الهدف');
    $text = $title . ' ' . $goal;
    $rules = array(
        'feasibility' => array('جدوى', 'feasibility'),
        'dashboard' => array('لوحة', 'داشبورد', 'dashboard', 'مؤشرات', 'kpi'),
        'website' => array('موقع', 'تطبيق', 'website', 'متجر إلكتروني'),
        'hr_gov' => array('موارد بشرية', 'سعودة', 'قوى', 'مقيم', 'ترخيص', 'بلدي', 'حكومي', 'إقامات'),
        'content' => array('محتوى', 'تسويق', 'منشورات', 'content'),
        'finance' => array('تسعير', 'تكاليف', 'ميزانية', 'finance'),
        'report' => array('تقرير', 'تحليل مبيعات', 'report'),
    );
    foreach ($rules as $type => $words) {
        foreach ($words as $word) {
            if (stripos($text, $word) !== false) return $type;
        }
    }
    return 'general';
}

function da_wf_suggested_stages($goalType, $taskDueDate) {
    $templates = da_wf_templates();
    $rows = isset($templates[$goalType]) ? $templates[$goalType] : $templates['general'];
    $stages = array();
    $count = count($rows);
    for ($i = 0; $i < $count; $i++) {
        $r = $rows[$i];
        $stages[] = array(
            'sort_order' => ($i + 1) * 10,
            'title' => $r[0],
            'agent_key' => $r[1],
            'agent_name' => $r[2],
            'assignee_type' => $r[3],
            'assignee_user_id' => null,
            'assignee_name' => $r[4],
            'assignee_role' => $r[5],
            'status' => 'waiting',
            /* موعد المهمة يروح لمرحلة الاعتماد الأخيرة؛ الوسيطة يضبطها الفريق */
            'due_date' => $i === $count - 1 ? $taskDueDate : null,
            'notes' => null,
            'output' => null,
        );
    }
    return $stages;
}

/* مسند بشري بحساب: لازم مستخدم فريق نشط (مالك أو بلا منشأة)، لا حساب
   عميل منشأة. يرجع صف المستخدم أو يوقف بخطأ عربي. */
function da_wf_assignee_user($pdo, $userId) {
    $roleKeyCol = da_has_column($pdo, 'users', 'role_key') ? ', role_key' : '';
    $row = da_one($pdo,
        'SELECT id, name, role, client_id, active' . $roleKeyCol . ' FROM users WHERE id = ?',
        array($userId));
    if ($row === null || (int) $row['active'] !== 1
        || !($row['role'] === 'owner' || empty($row['client_id']))) {
        da_error('المستخدم المسند إليه غير موجود أو ليس من فريق العمل.', 400);
    }
    if (!isset($row['role_key'])) $row['role_key'] = $row['role'] === 'owner' ? 'owner' : 'client';
    return $row;
}

/* ينظّف مرحلة كاملة للإنشاء/الإضافة ويرجع أعمدتها. مرحلة يرسلها عميل
   تُقيَّد: حالتها waiting، بلا مخرجات، وبلا إسناد لحساب موظف — العميل
   يقترح الخطوات ولا يدّعي إنجازها ولا يسند فريقنا. */
function da_wf_clean_stage($pdo, $data, $fromClient, $defaultOrder) {
    if (!is_array($data)) da_error('بيانات المرحلة غير صحيحة.', 400);
    $order = $defaultOrder;
    if (isset($data['sort_order']) && $data['sort_order'] !== '' && $data['sort_order'] !== null) {
        $num = da_num($data, 'sort_order', true, 0, 100000);
        $order = (int) floor($num);
    }
    $agentKey = da_str($data, 'agent_key', 50, false);
    if ($agentKey !== '' && !preg_match('/^[a-z0-9_-]{1,50}$/', $agentKey)) {
        da_error('مفتاح الوكيل حروف إنجليزية صغيرة وأرقام وشرطات فقط.', 400);
    }
    $type = da_str($data, 'assignee_type', 10, false);
    if ($type === '') $type = 'agent';
    da_enum($type, array('agent', 'human'), 'نوع المسند إليه');
    $status = da_str($data, 'status', 20, false);
    if ($status === '') $status = 'waiting';
    da_enum($status, da_wf_stage_statuses(), 'حالة المرحلة');

    $assigneeUserId = null;
    $assigneeName = da_str($data, 'assignee_name', 80, false);
    $assigneeRole = da_str($data, 'assignee_role', 80, false);
    if (isset($data['assignee_user_id']) && $data['assignee_user_id'] !== null
        && $data['assignee_user_id'] !== '') {
        if ($fromClient) {
            da_error('إسناد مرحلة لموظف بعينه من صلاحية فريق العمل.', 403);
        }
        if (!da_is_uuid($data['assignee_user_id'])) {
            da_error('معرّف المستخدم المسند إليه غير صحيح.', 400);
        }
        if ($type !== 'human') {
            da_error('إسناد حساب موظف يحتاج assignee_type بقيمة human.', 400);
        }
        $assigneeUserId = strtolower(trim($data['assignee_user_id']));
        $assignee = da_wf_assignee_user($pdo, $assigneeUserId);
        if ($assigneeName === '') $assigneeName = $assignee['name'];
        if ($assigneeRole === '') $assigneeRole = $assignee['role_key'];
    }
    $agentName = da_str($data, 'agent_name', 80, false);
    if ($type === 'agent' && $agentKey === '' && $agentName === '') {
        da_error('مرحلة الوكيل تحتاج agent_key أو agent_name.', 400);
    }
    if ($type === 'human' && $assigneeUserId === null && $assigneeName === '') {
        da_error('مرحلة المسند البشري تحتاج حساب موظف أو assignee_name.', 400);
    }
    if ($fromClient) $status = 'waiting';
    return array(
        'sort_order' => $order,
        'title' => da_str($data, 'title', 160, true),
        'agent_key' => $agentKey === '' ? null : $agentKey,
        'agent_name' => $agentName === '' ? null : $agentName,
        'assignee_type' => $type,
        'assignee_user_id' => $assigneeUserId,
        'assignee_name' => $assigneeName === '' ? null : $assigneeName,
        'assignee_role' => $assigneeRole === '' ? null : $assigneeRole,
        'status' => $status,
        'due_date' => da_date($data, 'due_date', false),
        'notes' => da_str($data, 'notes', 2000, false) ?: null,
        'output' => $fromClient ? null : (da_str($data, 'output', 20000, false) ?: null),
    );
}

/* حدث خط زمني؛ يُستدعى داخل معاملة التغيير نفسه حتى لا يضيع أو يتقدمه */
function da_wf_event($pdo, $taskId, $stageId, $clientId, $type, $body, $user) {
    da_q($pdo,
        'INSERT INTO task_events (task_id, stage_id, client_id, type, body, actor_user_id, actor_name)
         VALUES (?, ?, ?, ?, ?, ?, ?)',
        array($taskId, $stageId, $clientId, da_cut($type, 40), da_cut($body, 2000),
            $user !== null ? $user['id'] : null,
            $user !== null ? da_cut($user['name'], 80) : null));
}

/* حالة المهمة مشتقة من مراحلها: اعتماد منتظر أولًا، ثم تعثر بلا تنفيذ،
   ثم إنجاز الكل، ثم تنفيذ/إنجاز جزئي، وإلا جديدة. يرجع الحالة الجديدة. */
function da_wf_sync_task_status($pdo, $taskId) {
    $rows = da_all_rows($pdo, 'SELECT status FROM task_stages WHERE task_id = ?', array($taskId));
    $seen = array();
    foreach ($rows as $r) $seen[$r['status']] = true;
    if (isset($seen['awaiting_client'])) {
        $status = 'awaiting_client';
    } elseif (isset($seen['blocked']) && !isset($seen['running'])) {
        $status = 'blocked';
    } elseif ($rows !== array() && count($seen) === 1 && isset($seen['done'])) {
        $status = 'done';
    } elseif (isset($seen['running']) || isset($seen['done']) || isset($seen['blocked'])) {
        $status = 'in_progress';
    } else {
        $status = 'new';
    }
    da_q($pdo,
        'UPDATE tasks SET status = ?,
           completed_at = CASE WHEN ? = ? THEN COALESCE(completed_at, NOW()) ELSE NULL END,
           updated_at = NOW()
         WHERE id = ?',
        array($status, $status, 'done', $taskId));
    return $status;
}

function da_map_task($r) {
    return array(
        'id' => $r['id'],
        'client_id' => $r['client_id'],
        'client_company' => isset($r['client_company']) ? $r['client_company'] : null,
        'title' => $r['title'],
        'goal' => $r['goal'],
        'goal_type' => $r['goal_type'],
        'status' => $r['status'],
        'status_label' => da_wf_status_label($r['status']),
        'due_date' => $r['due_date'],
        'created_by' => $r['created_by'],
        'completed_at' => isset($r['completed_at']) ? $r['completed_at'] : null,
        'created' => da_ms(isset($r['created_at']) ? $r['created_at'] : null),
        'created_at' => isset($r['created_at']) ? $r['created_at'] : null,
        'updated' => da_ms(isset($r['updated_at']) ? $r['updated_at'] : null),
        'updated_at' => isset($r['updated_at']) ? $r['updated_at'] : null,
    );
}

function da_map_task_stage($r) {
    return array(
        'id' => $r['id'],
        'task_id' => $r['task_id'],
        'client_id' => $r['client_id'],
        'sort_order' => (int) $r['sort_order'],
        'title' => $r['title'],
        'agent_key' => $r['agent_key'],
        'agent_name' => $r['agent_name'],
        'assignee_type' => $r['assignee_type'],
        'assignee_user_id' => $r['assignee_user_id'],
        'assignee_name' => $r['assignee_name'],
        'assignee_role' => $r['assignee_role'],
        'status' => $r['status'],
        'status_label' => da_wf_status_label($r['status']),
        'due_date' => $r['due_date'],
        'notes' => $r['notes'],
        'output' => $r['output'],
        'started_at' => isset($r['started_at']) ? $r['started_at'] : null,
        'completed_at' => isset($r['completed_at']) ? $r['completed_at'] : null,
        'created_at' => isset($r['created_at']) ? $r['created_at'] : null,
        'updated_at' => isset($r['updated_at']) ? $r['updated_at'] : null,
    );
}

function da_map_task_event($r) {
    return array(
        'id' => (int) $r['id'],
        'task_id' => $r['task_id'],
        'stage_id' => $r['stage_id'],
        'client_id' => $r['client_id'],
        'type' => $r['type'],
        'body' => $r['body'],
        'actor_user_id' => $r['actor_user_id'],
        'actor_name' => $r['actor_name'],
        'at' => da_ms($r['created_at']),
        'created_at' => $r['created_at'],
    );
}

/* تقرير مرتبط بسير عمل: شكل da_map_report نفسه مضافًا له الربط والحمولة */
function da_map_workflow_report($r) {
    $out = da_map_report($r);
    $data = null;
    if (!empty($r['output_data'])) {
        $decoded = json_decode($r['output_data'], true);
        if (is_array($decoded)) $data = $decoded;
    }
    $out['task_id'] = isset($r['task_id']) ? $r['task_id'] : null;
    $out['stage_id'] = isset($r['stage_id']) ? $r['stage_id'] : null;
    $out['data'] = $data;
    return $out;
}
