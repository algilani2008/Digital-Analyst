<?php
/* العالم الرقمي: إنشاء حساب المالك مرة واحدة فقط.
   يُرفع إلى public_html/setup.php بعد تجهيز قاعدة البيانات وconfig.php
   (فيه site_origin الحقيقي وsetup_token قوي)، يُفتح من المتصفح مرة واحدة،
   ثم يحاول حذف نفسه. إن لم يستطع، احذفه يدويًا فورًا، واحذف setup_token
   من config.php بعد الإعداد. */

date_default_timezone_set('Asia/Riyadh');
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store');
header('X-Robots-Tag: noindex, nofollow');

function da_setup_page($title, $bodyHtml) {
    echo '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">'
        . '<meta name="viewport" content="width=device-width, initial-scale=1">'
        . '<title>' . htmlspecialchars($title, ENT_QUOTES, 'UTF-8') . ' | العالم الرقمي</title>'
        . '<style>body{font-family:system-ui,Tahoma,Arial,sans-serif;background:#0b1220;color:#eef2f7;'
        . 'margin:0;padding:24px}main{max-width:480px;margin:40px auto;background:#131d31;'
        . 'border:1px solid #263650;border-radius:16px;padding:28px}h1{font-size:22px;margin:0 0 12px}'
        . 'p{line-height:1.9;color:#c6d2e3}label{display:block;margin:14px 0 6px;font-weight:600}'
        . 'input{width:100%;box-sizing:border-box;padding:12px;border-radius:10px;border:1px solid #334a6b;'
        . 'background:#0b1220;color:#fff;font-size:16px}button{width:100%;margin-top:20px;padding:13px;'
        . 'border:0;border-radius:10px;background:#c9a227;color:#111;font-size:16px;font-weight:700;cursor:pointer}'
        . '.err{background:#3a1620;border:1px solid #7a2b3d;color:#ffd7de;padding:12px;border-radius:10px}'
        . '.ok{background:#123324;border:1px solid #256b47;color:#c9f2dc;padding:12px;border-radius:10px}'
        . 'a{color:#e8c85a}</style></head><body><main>' . $bodyHtml . '</main></body></html>';
    exit;
}

function da_setup_delete_self() {
    $deleted = false;
    try {
        $deleted = @unlink(__FILE__);
    } catch (Exception $e) {
        $deleted = false;
    }
    return $deleted
        ? '<p>حذف الملف نفسه تلقائيًا. تأكد من مدير الملفات في Hostinger أن setup.php غير موجود.</p>'
        : '<p><strong>تنبيه مهم:</strong> ما قدر الملف يحذف نفسه. افتح مدير الملفات في Hostinger '
          . 'واحذف setup.php من public_html الآن قبل أي خطوة ثانية.</p>';
}

function da_setup_config() {
    $paths = array(
        __DIR__ . '/api/config.php',
        __DIR__ . '/config.php',
        dirname(__DIR__) . '/da-config.php',
    );
    foreach ($paths as $p) {
        if (is_file($p)) {
            $loaded = require $p;
            if (is_array($loaded)) return $loaded;
        }
    }
    return null;
}

/* setup_token صالح فقط إن ضُبط فعليًا في config.php: فارغ أو قصير أو قيمة
   افتراضية/تعليمية من المثال يعني رفض الإعداد كليًا. ولّد رمزًا عشوائيًا
   32 حرفًا على الأقل وضعه في config.php على الخادم فقط. */
function da_setup_token_ok($cfg) {
    $t = isset($cfg['setup_token']) ? trim((string) $cfg['setup_token']) : '';
    if (strlen($t) < 32) return false;
    $lower = strtolower($t);
    foreach (array('example', 'placeholder', 'change-me', 'changeme') as $bad) {
        if (strpos($lower, $bad) !== false) return false;
    }
    if (strpos($t, 'ضع-') !== false) return false;
    return true;
}

function da_setup_site_origin_ok($cfg) {
    $allowed = isset($cfg['site_origin']) ? rtrim(trim((string) $cfg['site_origin']), '/') : '';
    if ($allowed === '') return false;
    $parts = parse_url($allowed);
    if ($parts === false || empty($parts['scheme']) || empty($parts['host'])) return false;
    $host = strtolower($parts['host']);
    return $host !== 'example.com' && $host !== 'www.example.com';
}

/* CSRF بنفس تصميم الواجهة: كوكي da_csrf_hash=sha256(token) بـ
   HttpOnly; Secure; SameSite=Strict; Path=/ وحقل مخفي في النموذج.
   كوكي Secure يحتاج https؛ التجربة على http محليًا لن تحفظه. */
function da_setup_csrf_issue() {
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

function da_setup_csrf_valid($token) {
    if (!is_string($token) || !preg_match('/^[a-f0-9]{64}$/', $token)) return false;
    $cookie = isset($_COOKIE['da_csrf_hash']) ? (string) $_COOKIE['da_csrf_hash'] : '';
    if (!preg_match('/^[a-f0-9]{64}$/', $cookie)) return false;
    return hash_equals($cookie, hash('sha256', $token));
}

function da_setup_uuid() {
    $b = random_bytes(16);
    $b[6] = chr((ord($b[6]) & 0x0f) | 0x40);
    $b[8] = chr((ord($b[8]) & 0x3f) | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($b), 4));
}

$cfg = da_setup_config();
if ($cfg !== null && !da_setup_site_origin_ok($cfg)) {
    da_setup_page('site_origin غير مضبوط',
        '<h1>site_origin غير مضبوط</h1><p>اضبط site_origin في config.php بدومين موقعك الحقيقي '
        . '(الموقع والـAPI على دومين واحد، بدون example.com الافتراضي)، ثم حدّث هذه الصفحة.</p>');
}
if ($cfg !== null && !da_setup_token_ok($cfg)) {
    da_setup_page('رمز الإعداد غير مضبوط',
        '<h1>رمز الإعداد غير مضبوط</h1><p>ضع setup_token قويًا وعشوائيًا (32 حرفًا على الأقل) '
        . 'في config.php على الخادم، ثم حدّث هذه الصفحة. لا ترفع config.php إلى GitHub أبدًا.</p>');
}
if ($cfg === null || empty($cfg['db_host']) || empty($cfg['db_name'])
    || empty($cfg['db_user']) || !isset($cfg['db_pass']) || $cfg['db_pass'] === '') {
    da_setup_page('الإعدادات ناقصة',
        '<h1>الإعدادات ناقصة</h1><p>ملف config.php غير موجود أو بيانات قاعدة البيانات ناقصة فيه. '
        . 'انسخ config.example.php باسم config.php داخل مجلد api على الخادم وعبّي بيانات القاعدة، '
        . 'ثم حدّث هذه الصفحة. الخطوات الكاملة في server/API.md.</p>');
}

try {
    $pdo = new PDO(
        'mysql:host=' . $cfg['db_host'] . ';dbname=' . $cfg['db_name'] . ';charset=utf8mb4',
        $cfg['db_user'],
        $cfg['db_pass'],
        array(
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        )
    );
} catch (PDOException $e) {
    da_setup_page('تعذر الاتصال بالقاعدة',
        '<h1>تعذر الاتصال بقاعدة البيانات</h1><p>راجع اسم القاعدة والمستخدم وكلمة المرور في config.php، '
        . 'وتأكد أنك استوردت schema.sql في phpMyAdmin، ثم حدّث الصفحة.</p>');
}

try {
    $st = $pdo->prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'owner'");
    $st->execute();
    $row = $st->fetch();
} catch (PDOException $e) {
    da_setup_page('الجداول غير موجودة',
        '<h1>الجداول غير موجودة</h1><p>استورد ملف schema.sql في قاعدة البيانات من phpMyAdmin أولًا، '
        . 'ثم حدّث هذه الصفحة.</p>');
}

if ($row !== false && (int) $row['n'] > 0) {
    $note = da_setup_delete_self();
    da_setup_page('المالك موجود',
        '<h1>فيه مالك مسجل من قبل</h1><p>هذا الملف يشتغل مرة واحدة فقط، ولن ينشئ حسابًا ثانيًا.</p>' . $note);
}

$error = '';
if (isset($_SERVER['REQUEST_METHOD']) && $_SERVER['REQUEST_METHOD'] === 'POST') {
    /* حد معدل لمحاولات الإعداد إن وجد جدول rate_limits (schema.sql الأخير) */
    try {
        $ip = isset($_SERVER['REMOTE_ADDR']) ? substr((string) $_SERVER['REMOTE_ADDR'], 0, 45) : '';
        $window = (int) (floor(time() / 3600) * 3600);
        $keyHash = hash('sha256', 'setup|' . $ip . '|');
        $rl = $pdo->prepare(
            'INSERT INTO rate_limits (bucket, key_hash, ip, window_start, `count`)
             VALUES (?, ?, ?, ?, 1)
             ON DUPLICATE KEY UPDATE `count` = `count` + 1, ip = VALUES(ip)');
        $rl->execute(array('setup', $keyHash, $ip, date('Y-m-d H:i:s', $window)));
        $rlCheck = $pdo->prepare(
            'SELECT `count` FROM rate_limits WHERE bucket = ? AND key_hash = ? AND window_start = ?');
        $rlCheck->execute(array('setup', $keyHash, date('Y-m-d H:i:s', $window)));
        $rlRow = $rlCheck->fetch();
        if ($rlRow !== false && (int) $rlRow['count'] > 10) {
            $error = 'محاولات إعداد كثيرة. انتظر ساعة وجرّب مرة ثانية.';
        }
    } catch (PDOException $rlError) {
        /* جدول حد المعدل غير موجود بعد: بقية الحمايات (رمز الإعداد وCSRF) قائمة */
    }
    $postedCsrf = isset($_POST['csrf_token']) ? (string) $_POST['csrf_token'] : '';
    $postedSetupToken = isset($_POST['setup_token']) ? trim((string) $_POST['setup_token']) : '';
    if ($error === '' && !da_setup_csrf_valid($postedCsrf)) {
        $error = 'انتهت صلاحية النموذج أو نقص رمز الحماية. حدّث الصفحة وجرّب مرة ثانية.';
    } elseif ($error === ''
        && !hash_equals(trim((string) $cfg['setup_token']), $postedSetupToken)) {
        $error = 'رمز الإعداد غير صحيح.';
    }
    $name = isset($_POST['name']) ? trim((string) $_POST['name']) : '';
    $username = isset($_POST['username']) ? strtolower(trim((string) $_POST['username'])) : '';
    $password = isset($_POST['password']) ? (string) $_POST['password'] : '';
    $confirm = isset($_POST['confirm']) ? (string) $_POST['confirm'] : '';
    $nameLen = function_exists('mb_strlen') ? mb_strlen($name, 'UTF-8') : strlen($name);
    $pwLen = function_exists('mb_strlen') ? mb_strlen($password, 'UTF-8') : strlen($password);

    if ($error !== '') {
        /* خطأ حماية/حد معدل أعلاه: لا نكمل للإنشاء */
    } elseif ($name === '' || $nameLen > 80) {
        $error = 'اكتب اسم المالك (حتى 80 حرفًا).';
    } elseif (!preg_match('/^[a-z0-9_.-]{3,30}$/', $username)) {
        $error = 'اسم المستخدم من 3 إلى 30 حرفًا إنجليزيًا صغيرًا أو رقمًا.';
    } elseif ($pwLen < 10 || $pwLen > 200 || !preg_match('/[A-Za-z]/', $password)
        || !preg_match('/\d/', $password)) {
        $error = 'كلمة المرور 10 أحرف على الأقل وفيها حرف ورقم. الأفضل تضيف رمزًا أيضًا.';
    } elseif ($password !== $confirm) {
        $error = 'كلمتا المرور غير متطابقتين.';
    } else {
        try {
            /* قفل قصير يمنع إنشاء مالكين لو فُتح النموذج مرتين في نفس اللحظة */
            $lock = $pdo->prepare("SELECT GET_LOCK('da_setup_owner', 5) AS got");
            $lock->execute();
            $lockRow = $lock->fetch();
            if ($lockRow === false || (int) $lockRow['got'] !== 1) {
                $error = 'فيه عملية إعداد ثانية شغالة. انتظر ثواني وجرّب مرة ثانية.';
            } else {
                $check = $pdo->prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'owner'");
                $check->execute();
                $checkRow = $check->fetch();
                if ($checkRow !== false && (int) $checkRow['n'] > 0) {
                    $release = $pdo->prepare("SELECT RELEASE_LOCK('da_setup_owner')");
                    $release->execute();
                    $note = da_setup_delete_self();
                    da_setup_page('المالك موجود',
                        '<h1>فيه مالك مسجل من قبل</h1><p>لن يُنشأ حساب ثاني من هذا الملف.</p>' . $note);
                }
                $ownerId = da_setup_uuid();
                $insert = $pdo->prepare(
                    'INSERT INTO users (id, username, name, role, client_id, pass_hash, must_change, active)
                     VALUES (?, ?, ?, ?, NULL, ?, 0, 1)');
                $insert->execute(array(
                    $ownerId, $username, $name, 'owner',
                    password_hash($password, PASSWORD_DEFAULT),
                ));
                try {
                    $logIp = isset($_SERVER['REMOTE_ADDR'])
                        ? substr((string) $_SERVER['REMOTE_ADDR'], 0, 45) : null;
                    try {
                        $log = $pdo->prepare(
                            'INSERT INTO activity_log (who, action, ip, user_id) VALUES (?, ?, ?, ?)');
                        $log->execute(array($name, 'أُنشئ حساب المالك من setup.php', $logIp, $ownerId));
                    } catch (PDOException $logColsError) {
                        $log = $pdo->prepare('INSERT INTO activity_log (who, action) VALUES (?, ?)');
                        $log->execute(array($name, 'أُنشئ حساب المالك من setup.php'));
                    }
                } catch (PDOException $logError) {
                    /* السجل لا يلغي نجاح إنشاء المالك */
                }
                $release = $pdo->prepare("SELECT RELEASE_LOCK('da_setup_owner')");
                $release->execute();
                $note = da_setup_delete_self();
                da_setup_page('تم إنشاء المالك',
                    '<h1>تم إنشاء حساب المالك</h1><div class="ok">تقدر تسجل دخول الحين باسم المستخدم '
                    . '<strong dir="ltr">' . htmlspecialchars($username, ENT_QUOTES, 'UTF-8') . '</strong>.</div>'
                    . $note
                    . '<p>واحذف setup_token من config.php الآن حتى لا يبقى سر إعداد على الخادم.</p>'
                    . '<p><a href="login.html?as=owner">افتح صفحة دخول المالك</a></p>');
            }
        } catch (PDOException $e) {
            $error = 'تعذر إنشاء الحساب. يمكن اسم المستخدم مستخدم من قبل؛ جرّب اسمًا ثانيًا.';
        }
    }
}

$errorHtml = $error !== ''
    ? '<div class="err">' . htmlspecialchars($error, ENT_QUOTES, 'UTF-8') . '</div>' : '';
$csrfToken = da_setup_csrf_issue();
da_setup_page('إنشاء حساب المالك',
    '<h1>إنشاء حساب المالك</h1>'
    . '<p>هذه الخطوة تتم مرة واحدة فقط. بعد الإنشاء يحاول الملف حذف نفسه، '
    . 'وإن بقي موجودًا احذفه يدويًا من public_html فورًا.</p>'
    . $errorHtml
    . '<form method="post" autocomplete="off">'
    . '<input type="hidden" name="csrf_token" value="'
    . htmlspecialchars($csrfToken, ENT_QUOTES, 'UTF-8') . '">'
    . '<label for="setup_token">رمز الإعداد (من config.php)</label>'
    . '<input id="setup_token" name="setup_token" type="password" autocomplete="off" required>'
    . '<label for="name">اسم المالك</label>'
    . '<input id="name" name="name" maxlength="80" required>'
    . '<label for="username">اسم المستخدم (إنجليزي صغير)</label>'
    . '<input id="username" name="username" dir="ltr" pattern="[a-z0-9_.\-]{3,30}" required>'
    . '<label for="password">كلمة مرور قوية (10 أحرف على الأقل، حرف ورقم)</label>'
    . '<input id="password" name="password" type="password" autocomplete="new-password" required>'
    . '<label for="confirm">تأكيد كلمة المرور</label>'
    . '<input id="confirm" name="confirm" type="password" autocomplete="new-password" required>'
    . '<button type="submit">إنشاء حساب المالك</button></form>');
