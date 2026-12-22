<?php
/* العالم الرقمي: إنشاء حساب المالك مرة واحدة فقط.
   يُرفع إلى public_html/setup.php بعد تجهيز قاعدة البيانات وconfig.php،
   يُفتح من المتصفح مرة واحدة، ثم يحاول حذف نفسه. إن لم يستطع، احذفه يدويًا فورًا. */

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

function da_setup_uuid() {
    $b = random_bytes(16);
    $b[6] = chr((ord($b[6]) & 0x0f) | 0x40);
    $b[8] = chr((ord($b[8]) & 0x3f) | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($b), 4));
}

$cfg = da_setup_config();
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
    $name = isset($_POST['name']) ? trim((string) $_POST['name']) : '';
    $username = isset($_POST['username']) ? strtolower(trim((string) $_POST['username'])) : '';
    $password = isset($_POST['password']) ? (string) $_POST['password'] : '';
    $confirm = isset($_POST['confirm']) ? (string) $_POST['confirm'] : '';
    $nameLen = function_exists('mb_strlen') ? mb_strlen($name, 'UTF-8') : strlen($name);
    $pwLen = function_exists('mb_strlen') ? mb_strlen($password, 'UTF-8') : strlen($password);

    if ($name === '' || $nameLen > 80) {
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
                $insert = $pdo->prepare(
                    'INSERT INTO users (id, username, name, role, client_id, pass_hash, must_change, active)
                     VALUES (?, ?, ?, ?, NULL, ?, 0, 1)');
                $insert->execute(array(
                    da_setup_uuid(), $username, $name, 'owner',
                    password_hash($password, PASSWORD_DEFAULT),
                ));
                try {
                    $log = $pdo->prepare('INSERT INTO activity_log (who, action) VALUES (?, ?)');
                    $log->execute(array($name, 'أُنشئ حساب المالك من setup.php'));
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
                    . '<p><a href="login.html?as=owner">افتح صفحة دخول المالك</a></p>');
            }
        } catch (PDOException $e) {
            $error = 'تعذر إنشاء الحساب. يمكن اسم المستخدم مستخدم من قبل؛ جرّب اسمًا ثانيًا.';
        }
    }
}

$errorHtml = $error !== ''
    ? '<div class="err">' . htmlspecialchars($error, ENT_QUOTES, 'UTF-8') . '</div>' : '';
da_setup_page('إنشاء حساب المالك',
    '<h1>إنشاء حساب المالك</h1>'
    . '<p>هذه الخطوة تتم مرة واحدة فقط. بعد الإنشاء يحاول الملف حذف نفسه، '
    . 'وإن بقي موجودًا احذفه يدويًا من public_html فورًا.</p>'
    . $errorHtml
    . '<form method="post" autocomplete="off">'
    . '<label for="name">اسم المالك</label>'
    . '<input id="name" name="name" maxlength="80" required>'
    . '<label for="username">اسم المستخدم (إنجليزي صغير)</label>'
    . '<input id="username" name="username" dir="ltr" pattern="[a-z0-9_.\-]{3,30}" required>'
    . '<label for="password">كلمة مرور قوية (10 أحرف على الأقل، حرف ورقم)</label>'
    . '<input id="password" name="password" type="password" autocomplete="new-password" required>'
    . '<label for="confirm">تأكيد كلمة المرور</label>'
    . '<input id="confirm" name="confirm" type="password" autocomplete="new-password" required>'
    . '<button type="submit">إنشاء حساب المالك</button></form>');
