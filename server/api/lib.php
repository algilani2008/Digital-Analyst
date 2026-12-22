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
    $user = da_one($pdo,
        'SELECT u.id, u.username, u.name, u.role, u.client_id, u.must_change, u.active, u.last_login, u.created_at
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > NOW()',
        array(hash('sha256', $token)));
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
