<?php
/* العالم الرقمي: موجّه واجهة الخادم (Hostinger PHP/MySQL).
   المسارات نسبة إلى BASE_URL المنتهي بـ /api، مثل POST /api/auth/login.
   العقد الكامل وقواعد الأمان في server/API.md. */

require __DIR__ . '/lib.php';

da_cors();
$method = isset($_SERVER['REQUEST_METHOD']) ? $_SERVER['REQUEST_METHOD'] : 'GET';
$route = da_route();

/* CSRF إلزامي لكل POST (مغيّر للحالة، بما فيه login ورموز التفعيل/الاسترجاع):
   العميل يجلب GET auth/csrf أولًا ثم يرسل هيدر X-CSRF-Token. انظر lib.php. */
if ($method === 'POST') da_csrf_require();

$pdo = da_db();

/* فرض must_change خادميًا: مستخدم مسجل بكلمة مؤقتة لا يصل لأي نقطة عدا
   تغيير كلمته أو الخروج (وجلب CSRF وحالة المالك للتهيئة)، مهما فعل العميل. */
$mustChangeAllowed = array('POST auth/password', 'POST auth/logout',
    'GET auth/csrf', 'GET auth/status');
if (!in_array($method . ' ' . $route, $mustChangeAllowed, true)) {
    $sessionUser = da_current_user($pdo);
    if ($sessionUser !== null && (int) $sessionUser['must_change'] === 1) {
        da_error('لازم تغيّر كلمة المرور المؤقتة أولًا قبل استخدام الحساب.', 403);
    }
}

/* خارج النطاق حاليًا: رد واضح بدل خطأ غامض */
if ($route === 'public/geocode') {
    da_error('تحديد العنوان الوطني غير مفعّل على الخادم بعد. افتحه من خرائط العنوان الوطني.', 501);
}
if ($route === 'client/ai') {
    da_error('التحليل بالذكاء الاصطناعي غير مفعّل بعد، وهو خطوة لاحقة.', 501);
}

$routes = array(
    'GET auth/status' => 'da_h_auth_status',
    'GET auth/csrf' => 'da_h_auth_csrf',
    'POST auth/token/request' => 'da_h_token_request',
    'POST auth/token/resend' => 'da_h_token_request',
    'POST auth/token/confirm' => 'da_h_token_confirm',
    'POST auth/login' => 'da_h_login',
    'POST auth/logout' => 'da_h_logout',
    'POST auth/password' => 'da_h_password',
    'GET admin/all' => 'da_h_admin_all',
    'POST admin/save' => 'da_h_admin_save',
    'POST admin/remove' => 'da_h_admin_remove',
    'POST admin/issue-login' => 'da_h_issue_login',
    'POST admin/user-active' => 'da_h_user_active',
    'POST requests/reply' => 'da_h_reply',
    'GET client/mine' => 'da_h_client_mine',
    'POST client/request' => 'da_h_client_request',
    'GET client/limits' => 'da_h_client_limits',
    'POST client/usage' => 'da_h_client_usage',
    'POST client/files' => 'da_h_client_file_upload',
    'GET client/files' => 'da_h_client_files',
    'GET client/files/download' => 'da_h_client_file_download',
    'POST client/files/delete' => 'da_h_client_file_delete',
    'GET workflow/tasks' => 'da_h_workflow_tasks',
    'POST workflow/tasks' => 'da_h_workflow_task_create',
    'GET workflow/task' => 'da_h_workflow_task',
    'POST workflow/stage/update' => 'da_h_workflow_stage_update',
    'POST workflow/stages' => 'da_h_workflow_stage_add',
    'POST workflow/report' => 'da_h_workflow_report',
    'GET public/costs' => 'da_h_public_costs',
    'GET public/rents' => 'da_h_public_rents',
    'POST admin/costs' => 'da_h_admin_costs',
);

$key = $method . ' ' . $route;
if (isset($routes[$key])) {
    call_user_func($routes[$key], $pdo);
    da_error('حدث خطأ غير متوقع.', 500);
}
foreach (array_keys($routes) as $known) {
    $parts = explode(' ', $known, 2);
    if ($parts[1] === $route) da_error('طريقة الطلب غير صحيحة لهذه النقطة.', 405);
}
if ($route === '' && $method === 'GET') {
    da_json(array('ok' => true, 'service' => 'العالم الرقمي API'), 200);
}
da_error('النقطة المطلوبة غير موجودة.', 404);

/* ---------- الموجّه ---------- */

/* يستخرج المسار بعد /api من الرابط، ويدعم /api/index.php/auth/login أيضًا */
function da_route() {
    $uri = isset($_SERVER['REQUEST_URI']) ? $_SERVER['REQUEST_URI'] : '/';
    $path = parse_url($uri, PHP_URL_PATH);
    if (!is_string($path)) $path = '/';
    $path = urldecode($path);
    $pos = strpos($path, '/api/');
    if ($pos !== false) return trim(substr($path, $pos + 5), '/');
    if (substr($path, -4) === '/api') return '';
    if (!empty($_SERVER['PATH_INFO'])) return trim((string) $_SERVER['PATH_INFO'], '/');
    $trimmed = trim($path, '/');
    if ($trimmed === 'index.php' || substr($trimmed, -10) === '/index.php') return '';
    return $trimmed;
}

/* ---------- الدخول والجلسة ---------- */

function da_h_auth_status($pdo) {
    da_rate_limit($pdo, 'auth_status', 60, 60, '');
    $row = da_one($pdo, "SELECT COUNT(*) AS n FROM users WHERE role = 'owner'", array());
    da_json(array('has_owner' => $row !== null && (int) $row['n'] > 0), 200);
}

/* يصدر توكن CSRF ويضبط كوكي بصمته؛ العميل يناديه قبل أي POST وعند 403 حماية */
function da_h_auth_csrf($pdo) {
    da_rate_limit($pdo, 'auth_csrf', 60, 60, '');
    da_json(array('csrf_token' => da_csrf_issue()), 200);
}

function da_h_login($pdo) {
    $body = da_body();
    $username = da_username(isset($body['username']) ? $body['username'] : '');
    $password = isset($body['password']) && is_string($body['password']) ? $body['password'] : '';
    if ($password === '' || da_len($password) > 200) {
        da_error('اسم المستخدم أو كلمة المرور غير صحيحة.', 401);
    }
    $role = isset($body['role']) ? da_str($body, 'role', 10, false) : '';
    if ($role !== '') da_enum($role, array('owner', 'client'), 'نوع الحساب');
    $ip = da_ip();

    /* قفل الدخول: 5 محاولات خاطئة لنفس username أو IP خلال 10 دقائق توقف الدخول */
    $byUser = da_one($pdo,
        'SELECT COUNT(*) AS n FROM login_attempts WHERE username = ? AND at > NOW() - INTERVAL 10 MINUTE',
        array($username));
    $byIp = da_one($pdo,
        'SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ? AND at > NOW() - INTERVAL 10 MINUTE',
        array($ip));
    if ((int) $byUser['n'] >= 5 || (int) $byIp['n'] >= 5) {
        da_error('محاولات دخول كثيرة. جرّب بعد 10 دقائق.', 429);
    }
    /* تنظيف المحاولات القديمة حتى لا يكبر الجدول */
    da_q($pdo, 'DELETE FROM login_attempts WHERE at < NOW() - INTERVAL 1 DAY', array());

    if ($role !== '') {
        $user = da_one($pdo, 'SELECT * FROM users WHERE username = ? AND role = ?', array($username, $role));
    } else {
        $user = da_one($pdo, 'SELECT * FROM users WHERE username = ?', array($username));
    }
    /* تحقق وهمي عند غياب المستخدم حتى لا يفرّق التوقيت بين الحالتين */
    $hash = $user !== null ? $user['pass_hash']
        : '$2y$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';
    if ($user === null || !password_verify($password, $hash)) {
        da_q($pdo, 'INSERT INTO login_attempts (username, ip) VALUES (?, ?)', array($username, $ip));
        da_log($pdo, $username, 'محاولة دخول فاشلة', $user !== null ? $user['id'] : null);
        da_error('اسم المستخدم أو كلمة المرور غير صحيحة.', 401);
    }
    if ((int) $user['active'] !== 1) {
        da_log($pdo, $user['name'], 'محاولة دخول لحساب موقوف', $user['id']);
        da_error('الحساب موقوف. تواصل مع العالم الرقمي.', 403);
    }
    if ($user['role'] === 'client') {
        $client = da_one($pdo, 'SELECT status FROM clients WHERE id = ?', array($user['client_id']));
        if ($client === null) da_error('ما لقينا حسابك. تواصل مع العالم الرقمي.', 403);
        if ($client['status'] === 'ended') da_error('انتهى اشتراكك. تواصل معنا لتجديده.', 403);
    }

    da_q($pdo, 'DELETE FROM login_attempts WHERE username = ?', array($username));
    da_q($pdo, 'DELETE FROM sessions WHERE expires_at <= NOW()', array());
    $token = bin2hex(random_bytes(32));
    $expires = time() + 8 * 3600;
    da_q($pdo, 'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
        array(hash('sha256', $token), $user['id'], date('Y-m-d H:i:s', $expires)));
    da_q($pdo, 'UPDATE users SET last_login = NOW() WHERE id = ?', array($user['id']));
    da_log($pdo, $user['name'], 'تسجيل دخول ناجح', $user['id']);
    da_set_cookie($token, $expires);
    da_json(array('session' => array(
        'uid' => $user['id'],
        'role' => $user['role'],
        'name' => $user['name'],
        'username' => $user['username'],
        'client_id' => $user['client_id'],
        'must_change' => (bool) (int) $user['must_change'],
    )), 200);
}

function da_h_logout($pdo) {
    $name = da_cookie_name();
    if (isset($_COOKIE[$name]) && preg_match('/^[a-f0-9]{64}$/', (string) $_COOKIE[$name])) {
        da_q($pdo, 'DELETE FROM sessions WHERE token_hash = ?',
            array(hash('sha256', (string) $_COOKIE[$name])));
    }
    da_clear_cookie();
    da_json(array('ok' => true), 200);
}

function da_h_password($pdo) {
    $user = da_require_user($pdo);
    $body = da_body();
    $new = isset($body['new']) && is_string($body['new']) ? $body['new'] : '';
    da_strong_password($new, 8);
    $full = da_one($pdo, 'SELECT pass_hash, must_change FROM users WHERE id = ?', array($user['id']));
    if ($full === null) da_error('سجّل دخول أول.', 401);
    /* كلمة المرور الحالية اختيارية فقط عند أول دخول بكلمة مؤقتة */
    if ((int) $full['must_change'] !== 1) {
        $old = isset($body['old']) && is_string($body['old']) ? $body['old'] : '';
        if ($old === '' || !password_verify($old, $full['pass_hash'])) {
            da_error('كلمة المرور الحالية غير صحيحة.', 401);
        }
    }
    da_q($pdo, 'UPDATE users SET pass_hash = ?, must_change = 0 WHERE id = ?',
        array(password_hash($new, PASSWORD_DEFAULT), $user['id']));
    /* إلغاء باقي الجلسات وإبقاء جلسة الجهاز الحالي */
    $name = da_cookie_name();
    $keep = isset($_COOKIE[$name]) ? hash('sha256', (string) $_COOKIE[$name]) : '';
    da_q($pdo, 'DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?', array($user['id'], $keep));
    da_log($pdo, $user['name'], 'غيّر كلمة المرور', $user['id']);
    da_json(array('ok' => true), 200);
}

/* ---------- المالك ---------- */

function da_h_admin_all($pdo) {
    da_require_permission($pdo, 'users.view');
    $users = array();
    foreach (da_all_rows($pdo,
        'SELECT id, username, name, role, client_id, must_change, active, last_login, created_at
         FROM users ORDER BY created_at ASC', array()) as $r) {
        $users[] = da_map_user($r);
    }
    $packages = array();
    foreach (da_all_rows($pdo, 'SELECT * FROM packages ORDER BY price IS NULL, price ASC, id ASC', array()) as $r) {
        $packages[] = da_map_package($r);
    }
    $clients = array();
    foreach (da_all_rows($pdo, 'SELECT * FROM clients ORDER BY created_at ASC', array()) as $r) {
        $clients[] = da_map_client($r);
    }
    $projects = array();
    foreach (da_all_rows($pdo, 'SELECT * FROM projects ORDER BY due_date IS NULL, due_date ASC', array()) as $r) {
        $projects[] = da_map_project($r);
    }
    $reports = array();
    foreach (da_all_rows($pdo, 'SELECT * FROM reports ORDER BY published DESC', array()) as $r) {
        $reports[] = da_map_report($r);
    }
    $invoices = array();
    foreach (da_all_rows($pdo, 'SELECT * FROM invoices ORDER BY issued DESC, no DESC', array()) as $r) {
        $invoices[] = da_map_invoice($r);
    }
    $usage = array();
    foreach (da_all_rows($pdo, 'SELECT * FROM usage_counts ORDER BY month DESC, client_id ASC', array()) as $r) {
        $usage[] = da_map_usage_row($r);
    }
    $rents = array();
    foreach (da_all_rows($pdo, 'SELECT * FROM rents ORDER BY city ASC, district ASC', array()) as $r) {
        $rents[] = da_map_rent($r);
    }
    /* آخر 500 سجل، مرتبة من الأقدم للأحدث مثل الوضع التجريبي */
    $logRows = da_all_rows($pdo, 'SELECT * FROM activity_log ORDER BY id DESC LIMIT 500', array());
    $log = array();
    foreach (array_reverse($logRows) as $r) $log[] = da_map_log($r);

    da_json(array(
        'users' => $users,
        'packages' => $packages,
        'clients' => $clients,
        'projects' => $projects,
        'requests' => da_fetch_requests($pdo, null),
        'reports' => $reports,
        'invoices' => $invoices,
        'usage' => $usage,
        'log' => $log,
        /* إضافات تحتاجها شاشة المالك الحالية فوق قائمة العقد */
        'rents' => $rents,
        'costs' => da_costs($pdo),
    ), 200);
}

function da_entity_tables() {
    return array(
        'clients' => 'clients', 'packages' => 'packages', 'projects' => 'projects',
        'requests' => 'requests', 'reports' => 'reports', 'invoices' => 'invoices',
        'rents' => 'rents',
    );
}

function da_require_client_exists($pdo, $clientId) {
    $row = da_one($pdo, 'SELECT id FROM clients WHERE id = ?', array($clientId));
    if ($row === null) da_error('العميل غير موجود.', 400);
}

/* يحوّل مدخلات entity إلى أعمدة جدول بعد التحقق؛ أسماء الأعمدة ثابتة هنا فقط */
function da_entity_columns($pdo, $entity, $data) {
    if ($entity === 'clients') {
        $packageId = da_str($data, 'package_id', 20, true);
        if (da_one($pdo, 'SELECT id FROM packages WHERE id = ?', array($packageId)) === null) {
            da_error('الباقة غير موجودة.', 400);
        }
        $email = da_str($data, 'email', 120, false);
        if ($email !== '' && filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
            da_error('البريد الإلكتروني غير صحيح.', 400);
        }
        if (!isset($data['start_date']) && isset($data['start'])) $data['start_date'] = $data['start'];
        if (!isset($data['end_date']) && isset($data['end'])) $data['end_date'] = $data['end'];
        $status = da_str($data, 'status', 10, false);
        if ($status === '') $status = 'active';
        $cols = array(
            'name' => da_str($data, 'name', 80, true),
            'company' => da_str($data, 'company', 100, true),
            'phone' => da_str($data, 'phone', 20, false) ?: null,
            'email' => $email !== '' ? $email : null,
            'city' => da_str($data, 'city', 40, false) ?: null,
            'package_id' => $packageId,
            'start_date' => da_date($data, 'start_date', false),
            'end_date' => da_date($data, 'end_date', false),
            'status' => da_enum($status, array('active', 'paused', 'ended'), 'حالة العميل'),
            'notes' => da_str($data, 'notes', 2000, false) ?: null,
        );
        /* أعمدة اختيارية: تُحفظ إن وجدت في القاعدة (انظر ترحيل schema.sql) */
        if (da_has_column($pdo, 'clients', 'activity')) {
            $cols['activity'] = da_str($data, 'activity', 80, false) ?: null;
        }
        if (da_has_column($pdo, 'clients', 'contact_name')) {
            $cols['contact_name'] = da_str($data, 'contact_name', 80, false) ?: null;
        }
        return $cols;
    }
    if ($entity === 'packages') {
        $period = da_str($data, 'period', 10, false);
        if ($period === '') $period = 'monthly';
        if (!isset($data['limits']) || !is_array($data['limits'])) {
            da_error('حدود الباقة ناقصة.', 400);
        }
        $limits = $data['limits'];
        $features = array();
        if (isset($data['features'])) {
            if (!is_array($data['features']) || count($data['features']) > 20) {
                da_error('مزايا الباقة غير صحيحة.', 400);
            }
            foreach ($data['features'] as $f) {
                if (!is_string($f)) da_error('مزايا الباقة غير صحيحة.', 400);
                $f = trim($f);
                if ($f !== '') $features[] = da_cut($f, 200);
            }
        }
        $maint = da_num($limits, 'maint', false, 0, 100000);
        $reqs = da_num($limits, 'requests', false, 0, 100000);
        $cols = array(
            'name' => da_str($data, 'name', 40, true),
            'price' => da_num($data, 'price', false, 0, 1000000),
            'period' => da_enum($period, array('monthly', 'once'), 'فترة الباقة'),
            'lim_credits' => da_num($limits, 'credits', false, 0, 100000),
            'lim_maint' => $maint === null ? null : (int) floor($maint),
            'lim_requests' => $reqs === null ? null : (int) floor($reqs),
            'features' => json_encode($features, JSON_UNESCAPED_UNICODE),
        );
        /* حدود الملفات تُحفظ فقط إن أُرسلت صراحة ووُجدت أعمدتها، حتى لا
           تمسح شاشة مالك قديمة حدودًا لا تعرفها بتحويلها إلى NULL */
        $fileLimitCols = array('file_mb' => 'lim_file_mb',
            'files_total_mb' => 'lim_files_total_mb', 'file_count' => 'lim_file_count');
        foreach ($fileLimitCols as $key => $col) {
            if (array_key_exists($key, $limits)
                && da_has_column($pdo, 'packages', $col)) {
                $v = da_num($limits, $key, false, 0, 1000000);
                $cols[$col] = $v === null ? null : (int) floor($v);
            }
        }
        return $cols;
    }
    if ($entity === 'projects') {
        $clientId = da_str($data, 'client_id', 36, true);
        da_require_client_exists($pdo, $clientId);
        if (!isset($data['start_date']) && isset($data['start'])) $data['start_date'] = $data['start'];
        if (!isset($data['due_date']) && isset($data['due'])) $data['due_date'] = $data['due'];
        $status = da_str($data, 'status', 10, false);
        if ($status === '') $status = 'active';
        $stages = array();
        if (isset($data['stages'])) {
            if (!is_array($data['stages']) || count($data['stages']) > 50) {
                da_error('مراحل المشروع غير صحيحة.', 400);
            }
            foreach ($data['stages'] as $s) {
                if (!is_array($s)) da_error('مراحل المشروع غير صحيحة.', 400);
                $name = da_str($s, 'name', 80, true);
                $date = da_date($s, 'date', false);
                $stages[] = array(
                    'name' => $name,
                    'done' => isset($s['done']) ? (bool) $s['done'] : false,
                    'date' => $date === null ? '' : $date,
                );
            }
        }
        return array(
            'client_id' => $clientId,
            'title' => da_str($data, 'title', 120, true),
            'status' => da_enum($status, array('active', 'done'), 'حالة المشروع'),
            'start_date' => da_date($data, 'start_date', false),
            'due_date' => da_date($data, 'due_date', false),
            'stages' => json_encode($stages, JSON_UNESCAPED_UNICODE),
        );
    }
    if ($entity === 'requests') {
        $clientId = da_str($data, 'client_id', 36, true);
        da_require_client_exists($pdo, $clientId);
        $type = da_str($data, 'type', 20, false);
        $priority = da_str($data, 'priority', 10, false);
        $status = da_str($data, 'status', 20, false);
        return array(
            'client_id' => $clientId,
            'title' => da_str($data, 'title', 160, true),
            'type' => $type === '' ? 'استفسار' : $type,
            'priority' => da_enum($priority === '' ? 'متوسطة' : $priority,
                array('عالية', 'متوسطة', 'منخفضة'), 'أولوية الطلب'),
            'status' => da_enum($status === '' ? 'جديد' : $status,
                array('جديد', 'قيد التنفيذ', 'بانتظار العميل', 'مغلق'), 'حالة الطلب'),
        );
    }
    if ($entity === 'reports') {
        $clientId = da_str($data, 'client_id', 36, true);
        da_require_client_exists($pdo, $clientId);
        if (!isset($data['published']) && isset($data['date'])) $data['published'] = $data['date'];
        $url = da_str($data, 'url', 500, false);
        if ($url !== '') {
            $parts = parse_url($url);
            if ($parts === false || !isset($parts['scheme']) || $parts['scheme'] !== 'https'
                || empty($parts['host'])) {
                da_error('رابط التقرير لازم يبدأ بـ https://.', 400);
            }
        }
        $published = da_date($data, 'published', false);
        $kind = da_str($data, 'kind', 20, false);
        return array(
            'client_id' => $clientId,
            'title' => da_str($data, 'title', 140, true),
            'kind' => $kind === '' ? 'تقرير' : $kind,
            'url' => $url === '' ? null : $url,
            'note' => da_str($data, 'note', 1500, false) ?: null,
            'period' => da_month_value($data, 'period', false),
            'published' => $published === null ? date('Y-m-d') : $published,
        );
    }
    if ($entity === 'invoices') {
        $clientId = da_str($data, 'client_id', 36, true);
        da_require_client_exists($pdo, $clientId);
        if (!isset($data['description']) && isset($data['desc'])) $data['description'] = $data['desc'];
        $amount = da_num($data, 'amount', true, 0, 10000000);
        $vat = da_num($data, 'vat', false, 0, 10000000);
        if ($vat === null) $vat = 0;
        $issued = da_date($data, 'issued', false);
        $due = da_date($data, 'due', false);
        $status = da_str($data, 'status', 10, false);
        return array(
            'client_id' => $clientId,
            'description' => da_str($data, 'description', 160, true),
            'amount' => round($amount, 2),
            'vat' => round($vat, 2),
            /* الإجمالي يُحسب على الخادم ولا يُؤخذ من المتصفح */
            'total' => round($amount + $vat, 2),
            'issued' => $issued === null ? date('Y-m-d') : $issued,
            'due' => $due === null ? date('Y-m-d', time() + 7 * 86400) : $due,
            'status' => da_enum($status === '' ? 'مستحقة' : $status,
                array('مستحقة', 'مدفوعة', 'ملغاة'), 'حالة الفاتورة'),
            'paid_at' => da_date($data, 'paid_at', false),
        );
    }
    /* rents */
    $type = da_str($data, 'type', 20, true);
    $min = da_num($data, 'min', false, 0, 100000000);
    $avg = da_num($data, 'avg', true, 0, 100000000);
    $max = da_num($data, 'max', false, 0, 100000000);
    if (($min !== null && $min > $avg) || ($max !== null && $max < $avg)) {
        da_error('أسعار الإيجار غير مرتبة: الأدنى ثم المتوسط ثم الأعلى.', 400);
    }
    $sample = da_bool($data, 'sample', false);
    return array(
        'city' => da_str($data, 'city', 40, true),
        'district' => da_str($data, 'district', 80, true),
        'type' => da_enum($type, array('shop', 'office', 'mall', 'warehouse',
            'factory', 'farm', 'apartment', 'villa'), 'نوع العقار'),
        'min' => $min,
        'avg' => $avg,
        'max' => $max,
        'source' => da_str($data, 'source', 120, false) ?: null,
        'date' => da_month_value($data, 'date', false),
        'sample' => $sample ? 1 : 0,
    );
}

function da_fetch_entity($pdo, $entity, $id) {
    $tables = da_entity_tables();
    if ($entity === 'requests') return da_fetch_request($pdo, $id);
    $row = da_one($pdo, 'SELECT * FROM ' . $tables[$entity] . ' WHERE id = ?', array($id));
    if ($row === null) return null;
    if ($entity === 'clients') return da_map_client($row);
    if ($entity === 'packages') return da_map_package($row);
    if ($entity === 'projects') return da_map_project($row);
    if ($entity === 'reports') return da_map_report($row);
    if ($entity === 'invoices') return da_map_invoice($row);
    return da_map_rent($row);
}

function da_entity_permission($entity) {
    $map = array('clients' => 'tenants.manage', 'packages' => 'plans.manage',
        'invoices' => 'billing.manage', 'reports' => 'reports.manage',
        'requests' => 'support.manage', 'projects' => 'tenants.manage',
        'rents' => 'settings.manage');
    return isset($map[$entity]) ? $map[$entity] : 'settings.manage';
}

function da_h_admin_save($pdo) {
    $body = da_body();
    $entity = da_str($body, 'entity', 20, true);
    $tables = da_entity_tables();
    if (!isset($tables[$entity])) da_error('نوع غير معروف.', 400);
    $owner = da_require_permission($pdo, da_entity_permission($entity));
    if (!isset($body['data']) || !is_array($body['data'])) da_error('بيانات الحفظ ناقصة.', 400);
    $data = $body['data'];
    $cols = da_entity_columns($pdo, $entity, $data);

    if ($entity === 'packages') {
        $id = da_str($data, 'id', 20, true);
        if (!preg_match('/^[a-z0-9_-]{2,20}$/', $id)) {
            da_error('معرّف الباقة حروف إنجليزية صغيرة وأرقام فقط.', 400);
        }
    } else {
        $id = isset($data['id']) && is_string($data['id']) ? trim($data['id']) : '';
        /* معرّفات الأسعار المنشورة تبدأ بـ p: وتتحول لسجل مالك جديد عند الحفظ */
        if ($id === '' || strpos($id, 'p:') === 0 || strlen($id) > 36) {
            $id = da_uuid();
        } elseif (!preg_match('/^[A-Za-z0-9_-]{1,36}$/', $id)) {
            da_error('معرّف السجل غير صحيح.', 400);
        }
    }

    /* تحقق رسائل الطلب قبل فتح المعاملة حتى لا نبدأ حذفًا ثم نكتشف خطأ */
    $messagesToSave = null;
    if ($entity === 'requests' && isset($data['messages'])) {
        if (!is_array($data['messages']) || count($data['messages']) > 200) {
            da_error('رسائل الطلب غير صحيحة.', 400);
        }
        $messagesToSave = array();
        foreach ($data['messages'] as $m) {
            if (!is_array($m)) da_error('رسائل الطلب غير صحيحة.', 400);
            $from = isset($m['from']) ? $m['from'] : (isset($m['sender']) ? $m['sender'] : '');
            $text = isset($m['text']) ? $m['text'] : (isset($m['body']) ? $m['body'] : '');
            da_enum($from, array('client', 'owner'), 'مرسل الرسالة');
            if (!is_string($text) || trim($text) === '' || da_len($text) > 3000) {
                da_error('نص رسالة الطلب غير صحيح.', 400);
            }
            $messagesToSave[] = array($from, trim($text));
        }
    }

    $table = $tables[$entity];
    $exists = da_one($pdo, 'SELECT id FROM ' . $table . ' WHERE id = ?', array($id)) !== null;
    try {
        $pdo->beginTransaction();
        if ($exists) {
            $sets = array();
            $params = array();
            foreach ($cols as $col => $value) {
                $sets[] = '`' . $col . '` = ?';
                $params[] = $value;
            }
            $params[] = $id;
            da_q($pdo, 'UPDATE ' . $table . ' SET ' . implode(', ', $sets) . ' WHERE id = ?', $params);
        } else {
            $names = array('`id`');
            foreach (array_keys($cols) as $colName) $names[] = '`' . $colName . '`';
            $marks = array();
            for ($i = 0; $i < count($names); $i++) $marks[] = '?';
            da_q($pdo,
                'INSERT INTO ' . $table . ' (' . implode(', ', $names) . ') VALUES (' . implode(', ', $marks) . ')',
                array_merge(array($id), array_values($cols)));
        }
        /* رسائل الطلب تُستبدل فقط إن أُرسلت صراحة في data.messages */
        if ($messagesToSave !== null) {
            da_q($pdo, 'DELETE FROM request_messages WHERE request_id = ?', array($id));
            foreach ($messagesToSave as $m) {
                da_q($pdo, 'INSERT INTO request_messages (request_id, sender, body) VALUES (?, ?, ?)',
                    array($id, $m[0], $m[1]));
            }
        }
        $pdo->commit();
    } catch (PDOException $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        da_error('تعذر الحفظ. تأكد من البيانات المرتبطة (عميل أو باقة) وجرّب مرة ثانية.', 400);
    }
    $labels = array('clients' => 'عميل', 'projects' => 'مشروع', 'requests' => 'طلب',
        'reports' => 'تقرير', 'invoices' => 'فاتورة', 'packages' => 'باقة', 'rents' => 'سعر إيجار');
    da_log($pdo, $owner['name'], ($exists ? 'عدّل ' : 'أضاف ') . $labels[$entity], $owner['id']);
    da_json(da_fetch_entity($pdo, $entity, $id), 200);
}

function da_h_admin_remove($pdo) {
    $body = da_body();
    $entity = da_str($body, 'entity', 20, true);
    $tables = da_entity_tables();
    if (!isset($tables[$entity])) da_error('نوع غير معروف.', 400);
    $owner = da_require_permission($pdo, da_entity_permission($entity));
    $id = da_str($body, 'id', 36, true);
    try {
        $st = da_q($pdo, 'DELETE FROM ' . $tables[$entity] . ' WHERE id = ?', array($id));
    } catch (PDOException $e) {
        da_error('ما قدرنا نحذف: فيه بيانات مرتبطة بهذا السجل.', 409);
    }
    if ($st->rowCount() === 0) da_error('السجل غير موجود.', 404);
    da_log($pdo, $owner['name'], 'حذف من ' . $entity, $owner['id']);
    da_json(array('ok' => true), 200);
}

function da_h_issue_login($pdo) {
    $owner = da_require_permission($pdo, 'users.manage');
    $body = da_body();
    $clientId = da_str($body, 'client_id', 36, true);
    $username = da_username(isset($body['username']) ? $body['username'] : '');
    $client = da_one($pdo, 'SELECT id, name, company FROM clients WHERE id = ?', array($clientId));
    if ($client === null) da_error('العميل غير موجود.', 404);
    $other = da_one($pdo,
        'SELECT id FROM users WHERE username = ? AND (client_id IS NULL OR client_id <> ?)',
        array($username, $clientId));
    if ($other !== null) da_error('اسم المستخدم مستخدم لحساب ثاني.', 409);

    $password = da_temp_password();
    $hash = password_hash($password, PASSWORD_DEFAULT);
    $existing = da_one($pdo, 'SELECT id FROM users WHERE client_id = ?', array($clientId));
    try {
        $pdo->beginTransaction();
        if ($existing !== null) {
            da_q($pdo,
                'UPDATE users SET username = ?, name = ?, pass_hash = ?, must_change = 1, active = 1 WHERE id = ?',
                array($username, $client['name'], $hash, $existing['id']));
            da_q($pdo, 'DELETE FROM sessions WHERE user_id = ?', array($existing['id']));
        } else {
            da_q($pdo,
                'INSERT INTO users (id, username, name, role, client_id, pass_hash, must_change, active)
                 VALUES (?, ?, ?, ?, ?, ?, 1, 1)',
                array(da_uuid(), $username, $client['name'], 'client', $clientId, $hash));
        }
        $pdo->commit();
    } catch (PDOException $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        da_error('تعذر إصدار بيانات الدخول. جرّب اسم مستخدم ثاني.', 409);
    }
    da_log($pdo, $owner['name'], 'أصدر بيانات دخول للعميل: ' . $client['company'], $owner['id']);
    /* كلمة المرور المؤقتة ترجع مرة واحدة فقط ولا تُحفظ كنص */
    da_json(array('username' => $username, 'password' => $password), 200);
}

function da_h_user_active($pdo) {
    $owner = da_require_permission($pdo, 'users.manage');
    $body = da_body();
    $clientId = da_str($body, 'client_id', 36, true);
    $active = da_bool($body, 'active', true);
    $user = da_one($pdo, 'SELECT id FROM users WHERE client_id = ?', array($clientId));
    if ($user === null) da_error('هذا العميل ما له حساب دخول بعد.', 404);
    da_q($pdo, 'UPDATE users SET active = ? WHERE id = ?', array($active ? 1 : 0, $user['id']));
    if (!$active) da_q($pdo, 'DELETE FROM sessions WHERE user_id = ?', array($user['id']));
    da_log($pdo, $owner['name'], ($active ? 'فعّل' : 'أوقف') . ' حساب دخول عميل', $owner['id']);
    da_json(array('ok' => true), 200);
}

function da_h_admin_costs($pdo) {
    $owner = da_require_permission($pdo, 'settings.manage');
    $body = da_body();
    $changed = 0;
    foreach (array('manual', 'file', 'ai') as $action) {
        if (!isset($body[$action])) continue;
        $cost = da_num($body, $action, true, 0, 1000);
        da_q($pdo,
            'INSERT INTO credit_costs (action, cost) VALUES (?, ?)
             ON DUPLICATE KEY UPDATE cost = VALUES(cost)',
            array($action, round($cost, 2)));
        $changed++;
    }
    if ($changed === 0) da_error('ما وصلت أسعار جديدة.', 400);
    da_log($pdo, $owner['name'], 'عدّل أسعار الرصيد', $owner['id']);
    da_json(da_costs($pdo), 200);
}

/* ---------- الطلبات والردود ---------- */

function da_h_reply($pdo) {
    $user = da_require_user($pdo);
    da_rate_limit($pdo, 'request_reply', 60, 3600, $user['id']);
    $body = da_body();
    $id = da_str($body, 'id', 36, true);
    $text = da_str($body, 'text', 3000, false);
    $status = da_str($body, 'status', 20, false);
    if ($text === '' && $status === '') da_error('اكتب ردًا أو غيّر الحالة.', 400);
    if ($status !== '') {
        da_enum($status, array('جديد', 'قيد التنفيذ', 'بانتظار العميل', 'مغلق'), 'حالة الطلب');
    }
    try {
        $pdo->beginTransaction();
        $request = da_one($pdo, 'SELECT * FROM requests WHERE id = ? FOR UPDATE', array($id));
        /* العميل يرد على طلبه فقط، وclient_id من الجلسة لا من المتصفح */
        $isClientOwner = $user['role'] === 'client' && !empty($user['client_id'])
            && $request !== null && $request['client_id'] === $user['client_id'];
        $isStaff = !$isClientOwner && da_has_permission($pdo, $user, 'support.manage');
        if ($request === null || (!$isClientOwner && !$isStaff)) {
            $pdo->rollBack();
            da_error('الطلب غير موجود.', 404);
        }
        if ($text !== '') {
            da_q($pdo, 'INSERT INTO request_messages (request_id, sender, body) VALUES (?, ?, ?)',
                array($id, $isStaff ? 'owner' : 'client', $text));
        }
        $newStatus = $request['status'];
        if ($isStaff && $status !== '') {
            $newStatus = $status;
        } elseif ($isClientOwner && $request['status'] === 'بانتظار العميل' && $text !== '') {
            $newStatus = 'قيد التنفيذ';
        }
        da_q($pdo, 'UPDATE requests SET status = ?, updated_at = NOW() WHERE id = ?',
            array($newStatus, $id));
        $pdo->commit();
    } catch (PDOException $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        da_error('تعذر حفظ الرد. جرّب مرة ثانية.', 500);
    }
    da_json(da_fetch_request($pdo, $id), 200);
}

/* ---------- العميل: بياناته فقط من الجلسة ---------- */

function da_h_client_mine($pdo) {
    $user = da_require_client($pdo);
    $clientId = $user['client_id'];
    list($client, $package) = da_client_and_package($pdo, $clientId);
    $projects = array();
    foreach (da_all_rows($pdo,
        'SELECT * FROM projects WHERE client_id = ? ORDER BY due_date IS NULL, due_date ASC',
        array($clientId)) as $r) {
        $projects[] = da_map_project($r);
    }
    $reports = array();
    foreach (da_all_rows($pdo,
        'SELECT * FROM reports WHERE client_id = ? ORDER BY published DESC', array($clientId)) as $r) {
        $reports[] = da_map_report($r);
    }
    $invoices = array();
    foreach (da_all_rows($pdo,
        'SELECT * FROM invoices WHERE client_id = ? ORDER BY issued DESC, no DESC', array($clientId)) as $r) {
        $invoices[] = da_map_invoice($r);
    }
    da_json(array(
        'client' => da_map_client($client),
        'package' => da_map_package($package),
        'projects' => $projects,
        'requests' => da_fetch_requests($pdo, $clientId),
        'reports' => $reports,
        'invoices' => $invoices,
        'usage' => da_usage_current($pdo, $clientId),
    ), 200);
}

/* يرفض العميل الموقوف/المنتهي من إنشاء طلب أو استهلاك رصيد (القراءة تبقى للموقوف) */
function da_require_active_client($client) {
    if ($client['status'] === 'ended') da_error('انتهى اشتراكك. تواصل معنا لتجديده.', 403);
    if ($client['status'] !== 'active') da_error('حسابك موقوف مؤقتًا. تواصل مع العالم الرقمي.', 403);
}

function da_h_client_request($pdo) {
    $user = da_require_client($pdo);
    da_rate_limit($pdo, 'client_request', 20, 3600, $user['id']);
    $body = da_body();
    $title = da_str($body, 'title', 160, true);
    $text = da_str($body, 'text', 3000, true);
    $type = da_str($body, 'type', 20, false);
    $priority = da_str($body, 'priority', 10, false);
    if ($type === '') $type = 'استفسار';
    $priority = da_enum($priority === '' ? 'متوسطة' : $priority,
        array('عالية', 'متوسطة', 'منخفضة'), 'أولوية الطلب');

    $requestId = da_uuid();
    try {
        $pdo->beginTransaction();
        /* قفل صف العميل حتى لا يتجاوز طلبان متزامنان حد الباقة */
        $client = da_one($pdo, 'SELECT * FROM clients WHERE id = ? FOR UPDATE', array($user['client_id']));
        if ($client === null) { $pdo->rollBack(); da_error('ما لقينا حسابك.', 404); }
        if ($client['status'] !== 'active') {
            $pdo->rollBack();
            da_require_active_client($client);
        }
        $package = da_one($pdo, 'SELECT * FROM packages WHERE id = ?', array($client['package_id']));
        $used = da_usage_current($pdo, $client['id']);
        $limit = $package === null ? null : da_num_out($package['lim_requests']);
        if ($limit !== null && $used['requests'] >= $limit) {
            $pdo->rollBack();
            da_error('وصلت حد الطلبات في باقتك لهذا الشهر (' . $limit . '). تواصل معنا للترقية.', 403);
        }
        da_q($pdo,
            'INSERT INTO requests (id, client_id, title, type, priority, status) VALUES (?, ?, ?, ?, ?, ?)',
            array($requestId, $client['id'], $title, $type, $priority, 'جديد'));
        da_q($pdo, 'INSERT INTO request_messages (request_id, sender, body) VALUES (?, ?, ?)',
            array($requestId, 'client', $text));
        da_bump_usage($pdo, $client['id'], 'requests', 1);
        $pdo->commit();
    } catch (PDOException $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        da_error('تعذر رفع الطلب. جرّب مرة ثانية.', 500);
    }
    da_log($pdo, $user['name'], 'رفع طلب: ' . $title, $user['id']);
    da_json(da_fetch_request($pdo, $requestId), 201);
}

function da_h_client_limits($pdo) {
    $user = da_require_client($pdo);
    list($client, $package) = da_client_and_package($pdo, $user['client_id']);
    $mapped = da_map_package($package);
    da_json(array(
        'pkg' => $package['name'],
        'company' => $client['company'],
        /* null في الحد يعني بدون حد (JSON لا يعرف Infinity) */
        'limits' => $mapped['limits'],
        'used' => da_usage_current($pdo, $client['id']),
        /* استخدام ملفات المشاريع إن هُيئ جدولها (schema.sql الأخير) */
        'files' => da_has_column($pdo, 'project_files', 'id')
            ? da_files_usage($pdo, $client['id']) : null,
    ), 200);
}

function da_h_client_usage($pdo) {
    $user = da_require_client($pdo);
    $body = da_body();
    $action = da_str($body, 'action', 10, false);
    $tool = da_str($body, 'tool', 10, false);
    if ($action !== '' && $tool !== '') da_error('اختر نوع استخدام واحدًا.', 400);
    if ($action === '' && $tool === '') da_error('نوع الاستخدام ناقص.', 400);

    if ($tool !== '') {
        da_enum($tool, array('maint'), 'الأداة');
        $usageTool = 'maint';
        $amount = 1;
        $cost = null;
    } else {
        da_enum($action, array('manual', 'file', 'ai'), 'نوع التحليل');
        $usageTool = 'credits';
        $costs = da_costs($pdo);
        $amount = (float) $costs[$action];
        $cost = da_num_out($amount);
    }

    try {
        $pdo->beginTransaction();
        $client = da_one($pdo, 'SELECT * FROM clients WHERE id = ? FOR UPDATE', array($user['client_id']));
        if ($client === null) { $pdo->rollBack(); da_error('ما لقينا حسابك.', 404); }
        if ($client['status'] !== 'active') {
            $pdo->rollBack();
            da_require_active_client($client);
        }
        $package = da_one($pdo, 'SELECT * FROM packages WHERE id = ?', array($client['package_id']));
        if ($package === null) { $pdo->rollBack(); da_error('باقة حسابك غير موجودة.', 500); }
        $limit = da_num_out($usageTool === 'credits' ? $package['lim_credits'] : $package['lim_maint']);
        $used = da_usage_current($pdo, $client['id']);
        $current = (float) $used[$usageTool];
        if ($limit !== null && $current + $amount > $limit) {
            $pdo->rollBack();
            da_error($usageTool === 'credits'
                ? 'رصيد التحليل في باقتك ما يكفي لهذا الاستخدام. تواصل معنا للترقية.'
                : 'وصلت حد طلبات الصيانة في باقتك لهذا الشهر. تواصل معنا للترقية.', 403);
        }
        da_bump_usage($pdo, $client['id'], $usageTool, $amount);
        $pdo->commit();
    } catch (PDOException $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        da_error('تعذر تسجيل الاستخدام. جرّب مرة ثانية.', 500);
    }
    $after = da_usage_current($pdo, $user['client_id']);
    da_json(array(
        'used' => $after[$usageTool],
        'limit' => $limit,
        'tool' => $usageTool,
        'action' => $action === '' ? null : $action,
        'cost' => $cost,
    ), 200);
}

/* ---------- عامة بدون دخول ---------- */

function da_h_public_costs($pdo) {
    da_rate_limit($pdo, 'public_costs', 120, 60, '');
    da_json(da_costs($pdo), 200);
}

function da_h_public_rents($pdo) {
    da_rate_limit($pdo, 'public_rents', 120, 60, '');
    $rents = array();
    foreach (da_all_rows($pdo, 'SELECT * FROM rents ORDER BY city ASC, district ASC', array()) as $r) {
        $rents[] = da_map_rent($r);
    }
    /* قائمة مباشرة مثل ما تتوقعها DA.rents() في assets/api.js */
    da_json($rents, 200);
}

/* ---------- رموز التفعيل واسترجاع كلمة المرور ----------
   التوكن عشوائي 32 بايت يُرسل لقناة العميل المسجلة (بريد/جوال) عبر مزود
   يُهيأ لاحقًا (da_send_auth_token في lib.php stub حاليًا)، ويُحفظ في القاعدة
   sha256 له فقط مع انتهاء 30 دقيقة. الرد موحّد دائمًا حتى لا يكشف وجود حساب،
   والتوكن لا يظهر في أي رد أو سجل. */

function da_h_token_request($pdo) {
    $body = da_body();
    $identifier = da_str($body, 'identifier', 120, true);
    $purpose = da_str($body, 'purpose', 10, false);
    if ($purpose === '') $purpose = 'reset';
    da_enum($purpose, array('activate', 'reset'), 'غرض الرمز');
    /* حد معدل بالـIP وببصمة المعرّف حتى لا يُغرق حساب بعينه */
    da_rate_limit($pdo, 'auth_token_ip', 5, 3600, '');
    da_rate_limit($pdo, 'auth_token_id', 3, 3600, hash('sha256', strtolower($identifier)));

    $uniform = array('ok' => true,
        'message' => 'إذا كان الحساب موجودًا وبيانات التواصل صحيحة، بيوصلك رمز خلال دقائق.');

    /* المعرّف: اسم مستخدم أو بريد/جوال العميل المسجل. أكثر من حساب مطابق
       (بريد مكرر مثلًا) يعني لا إصدار، وبنفس الرد الموحّد. */
    $matches = da_all_rows($pdo,
        'SELECT u.id, u.username, u.name, u.role, u.client_id, u.must_change, u.active,
                c.email AS client_email, c.phone AS client_phone
         FROM users u LEFT JOIN clients c ON c.id = u.client_id
         WHERE u.username = ? OR c.email = ? OR c.phone = ? LIMIT 2',
        array(strtolower($identifier), $identifier, $identifier));
    if (count($matches) !== 1) da_json($uniform, 200);
    $user = $matches[0];
    if ((int) $user['active'] !== 1) da_json($uniform, 200);
    /* التفعيل لحساب لم يغيّر كلمته المؤقتة بعد؛ غيره يستخدم reset */
    if ($purpose === 'activate' && (int) $user['must_change'] !== 1) da_json($uniform, 200);

    $token = bin2hex(random_bytes(32));
    try {
        $pdo->beginTransaction();
        /* إبطال أي رمز سابق غير مستخدم لنفس الغرض قبل إصدار الجديد */
        da_q($pdo,
            'UPDATE auth_tokens SET used_at = NOW()
             WHERE user_id = ? AND purpose = ? AND used_at IS NULL',
            array($user['id'], $purpose));
        da_q($pdo,
            'INSERT INTO auth_tokens (user_id, client_id, purpose, token_hash, expires_at, ip)
             VALUES (?, ?, ?, ?, ?, ?)',
            array($user['id'], $user['client_id'], $purpose, hash('sha256', $token),
                date('Y-m-d H:i:s', time() + 30 * 60), da_ip()));
        $pdo->commit();
    } catch (PDOException $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        da_error('الخادم غير مهيأ بعد: حدّث قاعدة البيانات بملف schema.sql الأخير.', 503);
    }
    /* stub حاليًا: يرجع false دون تسريب التوكن؛ الرد يبقى موحّدًا */
    da_send_auth_token($user, $purpose, $token);
    da_log($pdo, $user['name'],
        $purpose === 'activate' ? 'طُلب رمز تفعيل' : 'طُلب رمز استرجاع كلمة مرور', $user['id']);
    da_json($uniform, 200);
}

function da_h_token_confirm($pdo) {
    da_rate_limit($pdo, 'auth_token_confirm', 10, 3600, '');
    $body = da_body();
    $token = isset($body['token']) && is_string($body['token']) ? trim($body['token']) : '';
    $new = isset($body['new_password']) && is_string($body['new_password'])
        ? $body['new_password'] : '';
    $invalid = 'الرمز غير صحيح أو منتهي. اطلب رمزًا جديدًا.';
    if (!preg_match('/^[a-f0-9]{64}$/', $token)) da_error($invalid, 400);

    try {
        $pdo->beginTransaction();
        $row = da_one($pdo,
            'SELECT t.id, t.user_id, t.purpose, t.expires_at, t.used_at,
                    u.name, u.active, u.must_change
             FROM auth_tokens t JOIN users u ON u.id = t.user_id
             WHERE t.token_hash = ? FOR UPDATE',
            array(hash('sha256', $token)));
        if ($row === null || $row['used_at'] !== null
            || strtotime($row['expires_at']) <= time() || (int) $row['active'] !== 1) {
            $pdo->rollBack();
            da_error($invalid, 400);
        }
        /* كلمة جديدة إلزامية للاسترجاع، وللتفعيل ما دام must_change قائمًا؛
           تُفحص قبل حرق الرمز حتى لا يضيع بسبب كلمة ضعيفة */
        $needsPassword = $row['purpose'] === 'reset' || (int) $row['must_change'] === 1;
        if ($needsPassword && $new === '') {
            $pdo->rollBack();
            da_error('اكتب كلمة مرور جديدة.', 400);
        }
        if ($new !== '') da_strong_password($new, 8);

        $used = da_q($pdo,
            'UPDATE auth_tokens SET used_at = NOW()
             WHERE id = ? AND used_at IS NULL AND expires_at > NOW()',
            array($row['id']));
        if ($used->rowCount() !== 1) {
            $pdo->rollBack();
            da_error($invalid, 400);
        }
        if ($new !== '') {
            da_q($pdo, 'UPDATE users SET pass_hash = ?, must_change = 0 WHERE id = ?',
                array(password_hash($new, PASSWORD_DEFAULT), $row['user_id']));
        } else {
            da_q($pdo, 'UPDATE users SET must_change = 0 WHERE id = ?', array($row['user_id']));
        }
        /* إلغاء كل جلسات المستخدم وأي رموز أخرى غير مستخدمة */
        da_q($pdo, 'DELETE FROM sessions WHERE user_id = ?', array($row['user_id']));
        da_q($pdo,
            'UPDATE auth_tokens SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL',
            array($row['user_id']));
        $pdo->commit();
    } catch (PDOException $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        da_error('تعذر تأكيد الرمز. جرّب مرة ثانية.', 500);
    }
    da_log($pdo, $row['name'],
        $row['purpose'] === 'activate' ? 'فعّل حسابه برمز التفعيل' : 'استرجع كلمة المرور برمز',
        $row['user_id']);
    da_json(array('ok' => true, 'purpose' => $row['purpose']), 200);
}

/* ---------- ملفات مشاريع العملاء ----------
   الرفع للعميل فقط وclient_id من جلسته حصرًا (أي client_id مرسل يُتجاهل).
   المالك يقرأ وينزّل ويحذف ملفات العملاء لعمله عليها، ولا يرفع باسم عميل.
   CSRF وsite_origin وmust_change مفروضة مركزيًا أعلى هذا الملف على كل
   النقاط، وحد المعدل والتدقيق داخل كل معالج. تحليل يرسله العميل
   (analysis) غير موثوق فيُتجاهل ولا يُخزَّن؛ عمود analysis لتحليل
   يُعاد حسابه على الخادم لاحقًا. */

function da_require_files_schema($pdo) {
    if (!da_has_column($pdo, 'project_files', 'id')
        || !da_has_column($pdo, 'packages', 'lim_file_mb')) {
        da_error('الخادم غير مهيأ لملفات المشاريع بعد: حدّث قاعدة البيانات بملف schema.sql الأخير.', 503);
    }
}

function da_file_uuid_param($value, $label) {
    $v = is_string($value) ? trim($value) : '';
    if (!preg_match('/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/', $v)) {
        da_error($label . ' غير صحيح.', 400);
    }
    return strtolower($v);
}

/* يفحص حدود الباقة على حجم/عدد/إجمالي؛ يرجع رسالة رفض أو null */
function da_file_limit_error($limits, $usage, $sizeBytes) {
    $mb = 1024 * 1024;
    if ($limits['file_mb'] !== null && $sizeBytes > $limits['file_mb'] * $mb) {
        return array('حجم الملف أكبر من حد باقتك (' . $limits['file_mb'] . ' ميجابايت للملف الواحد).', 413);
    }
    if ($limits['file_count'] !== null && $usage['count'] >= $limits['file_count']) {
        return array('وصلت حد عدد الملفات في باقتك (' . $limits['file_count'] . ' ملف). احذف ملفًا قديمًا أو تواصل معنا للترقية.', 403);
    }
    if ($limits['files_total_mb'] !== null
        && $usage['total_bytes'] + $sizeBytes > $limits['files_total_mb'] * $mb) {
        return array('إجمالي حجم ملفاتك بيعدّي حد باقتك (' . $limits['files_total_mb'] . ' ميجابايت). احذف ملفًا قديمًا أو تواصل معنا للترقية.', 403);
    }
    return null;
}

function da_h_client_file_upload($pdo) {
    $user = da_require_client($pdo);
    da_rate_limit($pdo, 'client_file_upload', 30, 3600, $user['id']);
    da_require_files_schema($pdo);

    if (!isset($_FILES['file']) || !is_array($_FILES['file'])
        || !isset($_FILES['file']['error']) || is_array($_FILES['file']['error'])) {
        da_error('ما وصل ملف. اختر ملفًا وجرّب مرة ثانية.', 400);
    }
    $upload = $_FILES['file'];
    $error = (int) $upload['error'];
    if ($error !== UPLOAD_ERR_OK) {
        if ($error === UPLOAD_ERR_INI_SIZE || $error === UPLOAD_ERR_FORM_SIZE) {
            da_error('حجم الملف أكبر من حد الخادم. قلّل حجمه أو تواصل معنا.', 413);
        }
        if ($error === UPLOAD_ERR_PARTIAL) {
            da_error('ما اكتمل رفع الملف. جرّب مرة ثانية.', 400);
        }
        if ($error === UPLOAD_ERR_NO_FILE) {
            da_error('ما وصل ملف. اختر ملفًا وجرّب مرة ثانية.', 400);
        }
        da_error('تعذر استقبال الملف على الخادم. جرّب بعد قليل.', 503);
    }
    $tmpPath = isset($upload['tmp_name']) ? (string) $upload['tmp_name'] : '';
    if ($tmpPath === '' || !is_uploaded_file($tmpPath)) {
        da_error('ما وصل ملف صحيح. جرّب مرة ثانية.', 400);
    }
    /* الحجم الفعلي من القرص، لا من $_FILES ولا من العميل */
    $size = filesize($tmpPath);
    if ($size === false || $size <= 0) da_error('الملف فارغ.', 400);

    list($originalName, $ext) = da_original_filename(
        isset($upload['name']) ? (string) $upload['name'] : '');
    $types = da_file_types();
    $kind = isset($_POST['kind']) && is_string($_POST['kind']) ? trim($_POST['kind']) : '';
    if ($kind === '') {
        $kind = $types[$ext]['kind'];
    } else {
        da_enum($kind, da_file_kinds(), 'نوع الملف');
    }
    /* $_POST['analysis'] يُتجاهل عمدًا: تحليل العميل غير موثوق ولا يُخزَّن */

    $projectId = null;
    if (isset($_POST['project_id']) && is_string($_POST['project_id'])
        && trim($_POST['project_id']) !== '') {
        $projectId = da_file_uuid_param($_POST['project_id'], 'معرّف المشروع');
        $project = da_one($pdo,
            'SELECT id FROM projects WHERE id = ? AND client_id = ?',
            array($projectId, $user['client_id']));
        if ($project === null) da_error('المشروع غير موجود.', 404);
    }

    list($client, $package) = da_client_and_package($pdo, $user['client_id']);
    da_require_active_client($client);
    $limits = da_file_limits($package);
    $limitError = da_file_limit_error($limits, da_files_usage($pdo, $client['id']), $size);
    if ($limitError !== null) da_error($limitError[0], $limitError[1]);

    $mime = da_validate_uploaded_file($tmpPath, $ext, $size);
    $sha256 = hash_file('sha256', $tmpPath);
    if ($sha256 === false) da_error('تعذر فحص الملف. جرّب مرة ثانية.', 500);

    $dir = da_storage_dir();
    $storedName = '';
    $destPath = '';
    for ($i = 0; $i < 5; $i++) {
        $storedName = bin2hex(random_bytes(32)) . '.' . $ext;
        $destPath = $dir . '/' . $storedName;
        if (!file_exists($destPath)) break;
        $storedName = '';
    }
    if ($storedName === '' || !move_uploaded_file($tmpPath, $destPath)) {
        da_error('تعذر حفظ الملف على الخادم. جرّب بعد قليل.', 503);
    }
    @chmod($destPath, 0640);

    $fileId = da_uuid();
    try {
        $pdo->beginTransaction();
        /* قفل صف العميل: فحص الحدود الحاسم داخل المعاملة حتى لا يتجاوز
           رفعان متزامنان حد العدد أو الإجمالي */
        $locked = da_one($pdo, 'SELECT * FROM clients WHERE id = ? FOR UPDATE',
            array($user['client_id']));
        if ($locked === null) {
            $pdo->rollBack();
            @unlink($destPath);
            da_error('ما لقينا حسابك.', 404);
        }
        if ($locked['status'] !== 'active') {
            $pdo->rollBack();
            @unlink($destPath);
            da_require_active_client($locked);
        }
        $lockedPackage = da_one($pdo, 'SELECT * FROM packages WHERE id = ?',
            array($locked['package_id']));
        if ($lockedPackage === null) {
            $pdo->rollBack();
            @unlink($destPath);
            da_error('باقة حسابك غير موجودة. تواصل مع العالم الرقمي.', 500);
        }
        $limits = da_file_limits($lockedPackage);
        $limitError = da_file_limit_error($limits,
            da_files_usage($pdo, $locked['id']), $size);
        if ($limitError !== null) {
            $pdo->rollBack();
            @unlink($destPath);
            da_error($limitError[0], $limitError[1]);
        }
        da_q($pdo,
            'INSERT INTO project_files
               (id, client_id, project_id, original_name, stored_name, mime,
                size_bytes, sha256, kind, analysis, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)',
            array($fileId, $locked['id'], $projectId, $originalName, $storedName,
                $mime, $size, $sha256, $kind, $user['id']));
        $pdo->commit();
    } catch (PDOException $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        /* لا ملف يتيم على القرص عند فشل قاعدة البيانات */
        @unlink($destPath);
        da_error('تعذر حفظ بيانات الملف. جرّب مرة ثانية.', 500);
    }
    da_log($pdo, $user['name'],
        'رفع ملف مشروع: ' . $originalName . ' (' . $size . ' بايت)', $user['id']);
    $row = da_one($pdo, 'SELECT * FROM project_files WHERE id = ?', array($fileId));
    da_json(array(
        'file' => da_map_project_file($row, false),
        'usage' => da_files_usage($pdo, $user['client_id']),
        'limits' => $limits,
    ), 201);
}

function da_h_client_files($pdo) {
    $user = da_require_user($pdo);
    da_rate_limit($pdo, 'client_files_list', 120, 60, $user['id']);
    da_require_files_schema($pdo);

    /* العميل ملفاته فقط من الجلسة؛ الفريق بصلاحية files.download الكل أو عميل يحدده */
    $scopeClientId = null;
    if ($user['role'] === 'client' && !empty($user['client_id'])) {
        if (empty($user['client_id'])) da_error('سجّل دخول كعميل.', 403);
        $scopeClientId = $user['client_id'];
    } elseif (!da_has_permission($pdo, $user, 'files.download')) {
        da_error('دورك الحالي لا يملك صلاحية عرض ملفات العملاء.', 403);
    } elseif (isset($_GET['client_id']) && is_string($_GET['client_id'])
        && trim($_GET['client_id']) !== '') {
        $scopeClientId = da_file_uuid_param($_GET['client_id'], 'معرّف العميل');
        if (da_one($pdo, 'SELECT id FROM clients WHERE id = ?',
                array($scopeClientId)) === null) {
            da_error('العميل غير موجود.', 404);
        }
    }

    $where = array();
    $params = array();
    if ($scopeClientId !== null) {
        $where[] = 'client_id = ?';
        $params[] = $scopeClientId;
    }
    $q = isset($_GET['q']) && is_string($_GET['q']) ? trim($_GET['q']) : '';
    if ($q !== '') {
        if (da_len($q) > 100) da_error('نص البحث طويل.', 400);
        $escaped = str_replace(array('\\', '%', '_'), array('\\\\', '\\%', '\\_'), $q);
        $where[] = "original_name LIKE ? ESCAPE '\\\\'";
        $params[] = '%' . $escaped . '%';
    }
    $kind = isset($_GET['kind']) && is_string($_GET['kind']) ? trim($_GET['kind']) : '';
    if ($kind !== '') {
        da_enum($kind, da_file_kinds(), 'نوع الملف');
        $where[] = 'kind = ?';
        $params[] = $kind;
    }
    if (isset($_GET['project_id']) && is_string($_GET['project_id'])
        && trim($_GET['project_id']) !== '') {
        $where[] = 'project_id = ?';
        $params[] = da_file_uuid_param($_GET['project_id'], 'معرّف المشروع');
    }
    $whereSql = $where === array() ? '' : ' WHERE ' . implode(' AND ', $where);

    $page = isset($_GET['page']) && is_numeric($_GET['page']) ? (int) $_GET['page'] : 1;
    $perPage = isset($_GET['per_page']) && is_numeric($_GET['per_page'])
        ? (int) $_GET['per_page'] : 20;
    if ($page < 1) $page = 1;
    if ($perPage < 1) $perPage = 20;
    if ($perPage > 100) $perPage = 100;
    $offset = ($page - 1) * $perPage;

    $countRow = da_one($pdo,
        'SELECT COUNT(*) AS n FROM project_files' . $whereSql, $params);
    $total = $countRow === null ? 0 : (int) $countRow['n'];
    /* LIMIT/OFFSET أعداد صحيحة مُتحقق منها ومُدمجة، لأن ربطها كنصوص مع
       PDO native prepares يرفضه MySQL */
    $rows = da_all_rows($pdo,
        'SELECT * FROM project_files' . $whereSql
        . ' ORDER BY created_at DESC, id DESC LIMIT ' . $perPage . ' OFFSET ' . $offset,
        $params);
    $files = array();
    foreach ($rows as $r) {
        $files[] = da_map_project_file($r, $user['role'] === 'owner');
    }

    $usage = null;
    $limits = null;
    if ($scopeClientId !== null) {
        list($scopeClient, $scopePackage) = da_client_and_package($pdo, $scopeClientId);
        $usage = da_files_usage($pdo, $scopeClientId);
        $limits = da_file_limits($scopePackage);
    }
    da_json(array(
        'files' => $files,
        'total' => $total,
        'page' => $page,
        'per_page' => $perPage,
        'usage' => $usage,
        'limits' => $limits,
    ), 200);
}

/* سجل ملف بصلاحية الطالب: العميل ملفه فقط (غيره 404 بلا كشف وجود)، المالك أي ملف */
function da_fetch_owned_file($pdo, $user, $id) {
    $row = da_one($pdo, 'SELECT * FROM project_files WHERE id = ?', array($id));
    $isClientOwner = $user['role'] === 'client' && !empty($user['client_id'])
        && $row !== null && $row['client_id'] === $user['client_id'];
    $isStaff = da_has_permission($pdo, $user, 'files.download')
        || da_has_permission($pdo, $user, 'files.delete');
    if ($row === null || (!$isClientOwner && !$isStaff)) {
        da_error('الملف غير موجود.', 404);
    }
    return $row;
}

/* مسار الملف على القرص بعد التحقق أن stored_name عشوائي آمن وداخل مجلد التخزين */
function da_project_file_path($row) {
    $stored = (string) $row['stored_name'];
    if (!preg_match('/^[a-f0-9]{64}\.[a-z0-9]{2,7}$/', $stored)) {
        da_error('تعذر الوصول للملف. تواصل مع العالم الرقمي.', 500);
    }
    $dir = da_storage_dir();
    $path = $dir . '/' . $stored;
    $real = realpath($path);
    if ($real === false || dirname($real) !== $dir || !is_file($real)) {
        da_error('الملف غير موجود على الخادم. تواصل مع العالم الرقمي.', 404);
    }
    return $real;
}

function da_h_client_file_download($pdo) {
    $user = da_require_user($pdo);
    if (!($user['role'] === 'client' && !empty($user['client_id']))
        && !da_has_permission($pdo, $user, 'files.download')) {
        da_error('دورك الحالي لا يملك صلاحية تنزيل الملفات.', 403);
    }
    da_rate_limit($pdo, 'client_file_download', 120, 3600, $user['id']);
    da_require_files_schema($pdo);
    $id = da_file_uuid_param(
        isset($_GET['id']) && is_string($_GET['id']) ? $_GET['id'] : '', 'معرّف الملف');
    $row = da_fetch_owned_file($pdo, $user, $id);
    $path = da_project_file_path($row);
    $size = filesize($path);
    if ($size === false) da_error('تعذر قراءة الملف. جرّب بعد قليل.', 500);

    /* نوع المحتوى من القائمة البيضاء بالامتداد المخزن، لا من العميل ولا القاعدة */
    $dot = strrpos((string) $row['stored_name'], '.');
    $ext = $dot === false ? '' : substr((string) $row['stored_name'], $dot + 1);
    $types = da_file_types();
    $contentType = isset($types[$ext]) ? $types[$ext]['type'] : 'application/octet-stream';

    /* اسم تنزيل آمن: بديل ASCII + filename* بترميز UTF-8 للعربي */
    $original = (string) $row['original_name'];
    $ascii = preg_replace('/[^A-Za-z0-9._-]+/', '_', $original);
    if ($ascii === '' || $ascii === '.' || $ascii === '..') $ascii = 'file.' . $ext;
    da_log($pdo, $user['name'], 'نزّل ملف مشروع: ' . $original, $user['id']);

    http_response_code(200);
    header('Content-Type: ' . $contentType);
    header('Content-Disposition: attachment; filename="' . $ascii
        . '"; filename*=UTF-8\'\'' . rawurlencode($original));
    header('Content-Length: ' . $size);
    header('X-Content-Type-Options: nosniff');
    header('Content-Security-Policy: sandbox');
    header('Cache-Control: private, no-store');
    header('Referrer-Policy: no-referrer');
    readfile($path);
    exit;
}

function da_h_client_file_delete($pdo) {
    $user = da_require_user($pdo);
    if (!($user['role'] === 'client' && !empty($user['client_id']))
        && !da_has_permission($pdo, $user, 'files.delete')) {
        da_error('دورك الحالي لا يملك صلاحية حذف الملفات.', 403);
    }
    da_rate_limit($pdo, 'client_file_delete', 60, 3600, $user['id']);
    da_require_files_schema($pdo);
    /* JSON مثل بقية النقاط، أو حقل نموذج id عند إرساله multipart/urlencoded */
    $contentType = isset($_SERVER['CONTENT_TYPE']) ? (string) $_SERVER['CONTENT_TYPE'] : '';
    if (strpos($contentType, 'multipart/form-data') !== false
        || strpos($contentType, 'application/x-www-form-urlencoded') !== false) {
        $rawId = isset($_POST['id']) && is_string($_POST['id']) ? $_POST['id'] : '';
    } else {
        $body = da_body();
        $rawId = isset($body['id']) && is_string($body['id']) ? $body['id'] : '';
    }
    $id = da_file_uuid_param($rawId, 'معرّف الملف');
    $row = da_fetch_owned_file($pdo, $user, $id);

    /* ننقل الملف لاسم مؤقت أولًا: إن فشل حذف السجل نعيده، وإن نجح نحذفه */
    $dir = da_storage_dir();
    $stored = (string) $row['stored_name'];
    $path = $dir . '/' . $stored;
    $trashPath = null;
    if (preg_match('/^[a-f0-9]{64}\.[a-z0-9]{2,7}$/', $stored) && is_file($path)) {
        $candidate = $path . '.del-' . bin2hex(random_bytes(8));
        if (@rename($path, $candidate)) $trashPath = $candidate;
    }
    try {
        $deleted = da_q($pdo, 'DELETE FROM project_files WHERE id = ?', array($id));
        if ($deleted->rowCount() !== 1) {
            if ($trashPath !== null) @rename($trashPath, $path);
            da_error('الملف غير موجود.', 404);
        }
    } catch (PDOException $e) {
        if ($trashPath !== null) @rename($trashPath, $path);
        da_error('تعذر حذف الملف. جرّب مرة ثانية.', 500);
    }
    if ($trashPath !== null && !@unlink($trashPath)) {
        da_log($pdo, $user['name'],
            'حذف سجل ملف مشروع وبقي ملفه على القرص للحذف اليدوي: '
            . $row['original_name'], $user['id']);
    }
    da_log($pdo, $user['name'], 'حذف ملف مشروع: ' . $row['original_name'], $user['id']);
    da_json(array('ok' => true), 200);
}

/* ---------- مهام وخط سير الوكلاء (workflow) ----------
   منظور العميل: مهام منشأته فقط من جلسته (workflow.view)، ينشئ مهمة
   لمنشأته، ويعتمد مرحلة بانتظار اعتماده أو يطلب تعديلها
   (workflow.approve) — لا يغيّر غير ذلك.
   منظور الأدمن/مدير العمليات والمحلل (workflow.manage): كل المهام،
   إنشاء لأي منشأة، إضافة مراحل وإعادة إسناد وتحديث أي مرحلة.
   منظور الموظف (workflow.view بلا manage): المسندة إليه مرحلة منها فقط،
   ويحدّث مرحلته هو دون إعادة إسناد. غير المخوّل لتفاصيل مهمة يأخذ 404
   بلا كشف وجودها. CSRF وmust_change مفروضان مركزيًا أعلى هذا الملف،
   وحد المعدل والتدقيق وحدث الخط الزمني داخل كل معالج مغيّر. */

/* تفاصيل مهمة كاملة: مراحل مرتبة، ملفات مرتبطة، آخر 300 حدث، تقاريرها */
function da_wf_detail($pdo, $task) {
    $stages = array();
    foreach (da_all_rows($pdo,
        'SELECT * FROM task_stages WHERE task_id = ? ORDER BY sort_order ASC, created_at ASC, id ASC',
        array($task['id'])) as $r) {
        $stages[] = da_map_task_stage($r);
    }
    $files = array();
    foreach (da_all_rows($pdo,
        'SELECT pf.*, tf.id AS task_file_id, tf.stage_id AS task_stage_id,
                tf.created_at AS linked_at
         FROM task_files tf JOIN project_files pf ON pf.id = tf.file_id
         WHERE tf.task_id = ? ORDER BY tf.created_at ASC, tf.id ASC',
        array($task['id'])) as $r) {
        $mapped = da_map_project_file($r, false);
        $mapped['task_file_id'] = $r['task_file_id'];
        $mapped['stage_id'] = $r['task_stage_id'];
        $mapped['linked_at'] = $r['linked_at'];
        $files[] = $mapped;
    }
    $eventRows = da_all_rows($pdo,
        'SELECT * FROM task_events WHERE task_id = ? ORDER BY id DESC LIMIT 300',
        array($task['id']));
    $events = array();
    foreach (array_reverse($eventRows) as $r) $events[] = da_map_task_event($r);
    $reports = array();
    foreach (da_all_rows($pdo,
        'SELECT * FROM reports WHERE task_id = ? ORDER BY published DESC, id DESC',
        array($task['id'])) as $r) {
        $reports[] = da_map_workflow_report($r);
    }
    return array(
        'task' => da_map_task($task),
        'stages' => $stages,
        'files' => $files,
        'events' => $events,
        'reports' => $reports,
    );
}

function da_wf_fetch_task($pdo, $taskId) {
    return da_one($pdo,
        'SELECT t.*, c.company AS client_company
         FROM tasks t JOIN clients c ON c.id = t.client_id WHERE t.id = ?',
        array($taskId));
}

function da_h_workflow_tasks($pdo) {
    $user = da_require_user($pdo);
    da_rate_limit($pdo, 'workflow_tasks', 120, 60, $user['id']);
    da_require_workflow_schema($pdo);
    if (!da_has_permission($pdo, $user, 'workflow.view')) {
        da_error('دورك الحالي لا يملك صلاحية عرض مهام سير العمل (workflow.view).', 403);
    }
    $where = array();
    $params = array();
    $scope = '';
    if (da_wf_is_client($user)) {
        /* client_id من الجلسة حصرًا؛ أي مرسل في الرابط يُتجاهل */
        $where[] = 't.client_id = ?';
        $params[] = $user['client_id'];
        $scope = 'client';
    } elseif (da_wf_is_staff($user) && da_has_permission($pdo, $user, 'workflow.manage')) {
        $scope = 'all';
        if (isset($_GET['client_id']) && is_string($_GET['client_id'])
            && trim($_GET['client_id']) !== '') {
            $filterClient = da_file_uuid_param($_GET['client_id'], 'معرّف العميل');
            if (da_one($pdo, 'SELECT id FROM clients WHERE id = ?',
                    array($filterClient)) === null) {
                da_error('العميل غير موجود.', 404);
            }
            $where[] = 't.client_id = ?';
            $params[] = $filterClient;
        }
    } elseif (da_wf_is_staff($user)) {
        /* فريق بلا manage: المسندة إليه مرحلة منها فقط */
        $where[] = 'EXISTS (SELECT 1 FROM task_stages s
                    WHERE s.task_id = t.id AND s.assignee_user_id = ?)';
        $params[] = $user['id'];
        $scope = 'assigned';
        if (isset($_GET['client_id']) && is_string($_GET['client_id'])
            && trim($_GET['client_id']) !== '') {
            $where[] = 't.client_id = ?';
            $params[] = da_file_uuid_param($_GET['client_id'], 'معرّف العميل');
        }
    } else {
        da_error('دورك الحالي لا يملك صلاحية عرض مهام سير العمل (workflow.view).', 403);
    }
    $status = isset($_GET['status']) && is_string($_GET['status']) ? trim($_GET['status']) : '';
    if ($status !== '') {
        da_enum($status, da_wf_task_statuses(), 'حالة المهمة');
        $where[] = 't.status = ?';
        $params[] = $status;
    }
    $q = isset($_GET['q']) && is_string($_GET['q']) ? trim($_GET['q']) : '';
    if ($q !== '') {
        if (da_len($q) > 100) da_error('نص البحث طويل.', 400);
        $escaped = str_replace(array('\\', '%', '_'), array('\\\\', '\\%', '\\_'), $q);
        $where[] = "t.title LIKE ? ESCAPE '\\\\'";
        $params[] = '%' . $escaped . '%';
    }
    $whereSql = ' WHERE ' . implode(' AND ', $where);
    $page = isset($_GET['page']) && is_numeric($_GET['page']) ? (int) $_GET['page'] : 1;
    $perPage = isset($_GET['per_page']) && is_numeric($_GET['per_page'])
        ? (int) $_GET['per_page'] : 20;
    if ($page < 1) $page = 1;
    if ($perPage < 1) $perPage = 20;
    if ($perPage > 100) $perPage = 100;
    $countRow = da_one($pdo, 'SELECT COUNT(*) AS n FROM tasks t' . $whereSql, $params);
    $total = $countRow === null ? 0 : (int) $countRow['n'];
    $rows = da_all_rows($pdo,
        'SELECT t.*, c.company AS client_company
         FROM tasks t JOIN clients c ON c.id = t.client_id' . $whereSql
        . ' ORDER BY t.updated_at DESC, t.id DESC LIMIT ' . $perPage
        . ' OFFSET ' . (($page - 1) * $perPage),
        $params);
    /* مراحل مهام الصفحة باستعلام واحد */
    $stagesByTask = array();
    if ($rows !== array()) {
        $marks = array();
        $ids = array();
        foreach ($rows as $r) { $marks[] = '?'; $ids[] = $r['id']; }
        foreach (da_all_rows($pdo,
            'SELECT * FROM task_stages WHERE task_id IN (' . implode(', ', $marks) . ')
             ORDER BY sort_order ASC, created_at ASC, id ASC', $ids) as $s) {
            if (!isset($stagesByTask[$s['task_id']])) $stagesByTask[$s['task_id']] = array();
            $stagesByTask[$s['task_id']][] = da_map_task_stage($s);
        }
    }
    $tasks = array();
    foreach ($rows as $r) {
        $mapped = da_map_task($r);
        $stages = isset($stagesByTask[$r['id']]) ? $stagesByTask[$r['id']] : array();
        $done = 0;
        foreach ($stages as $s) { if ($s['status'] === 'done') $done++; }
        $mapped['stages'] = $stages;
        $mapped['stages_count'] = count($stages);
        $mapped['stages_done'] = $done;
        $tasks[] = $mapped;
    }
    da_json(array(
        'tasks' => $tasks, 'total' => $total, 'page' => $page,
        'per_page' => $perPage, 'scope' => $scope,
    ), 200);
}

function da_h_workflow_task_create($pdo) {
    $user = da_require_user($pdo);
    da_rate_limit($pdo, 'workflow_task_create', 30, 3600, $user['id']);
    da_require_workflow_schema($pdo);
    $body = da_body();
    $fromClient = da_wf_is_client($user);
    if ($fromClient) {
        if (!da_has_permission($pdo, $user, 'workflow.view')) {
            da_error('دورك الحالي لا يملك صلاحية إنشاء مهام سير العمل.', 403);
        }
        /* client_id من الجلسة حصرًا؛ أي مرسل يُتجاهل */
        $clientId = $user['client_id'];
        $client = da_one($pdo, 'SELECT * FROM clients WHERE id = ?', array($clientId));
        if ($client === null) da_error('ما لقينا حسابك. تواصل مع العالم الرقمي.', 404);
        da_require_active_client($client);
    } elseif (da_wf_is_staff($user)
        && da_has_permission($pdo, $user, 'workflow.manage')) {
        if (!isset($body['client_id']) || !da_is_uuid($body['client_id'])) {
            da_error('معرّف العميل غير صحيح.', 400);
        }
        $clientId = strtolower(trim($body['client_id']));
        da_require_client_exists($pdo, $clientId);
    } else {
        da_error('إنشاء مهمة لمنشأة ثانية يحتاج صلاحية workflow.manage.', 403);
    }

    $title = da_str($body, 'title', 160, true);
    $goal = da_str($body, 'goal', 2000, true);
    $goalType = da_wf_goal_type($body, $title, $goal);
    $dueDate = da_date($body, 'due_date', false);

    if (isset($body['stages']) && $body['stages'] !== null) {
        if (!is_array($body['stages']) || $body['stages'] === array()
            || count($body['stages']) > 30) {
            da_error('مراحل المهمة غير صحيحة: من مرحلة إلى 30 مرحلة.', 400);
        }
        $stages = array();
        $i = 0;
        foreach ($body['stages'] as $stageData) {
            $i++;
            $stages[] = da_wf_clean_stage($pdo, $stageData, $fromClient, $i * 10);
        }
    } else {
        $stages = da_wf_suggested_stages($goalType, $dueDate);
    }

    $fileIds = array();
    if (isset($body['file_ids']) && $body['file_ids'] !== null) {
        if (!is_array($body['file_ids']) || count($body['file_ids']) > 50) {
            da_error('قائمة الملفات غير صحيحة: حتى 50 ملفًا.', 400);
        }
        foreach ($body['file_ids'] as $fileId) {
            if (!da_is_uuid($fileId)) da_error('معرّف ملف غير صحيح.', 400);
            $fileIds[strtolower(trim($fileId))] = true;
        }
        $fileIds = array_keys($fileIds);
    }

    $taskId = da_uuid();
    try {
        $pdo->beginTransaction();
        if ($fileIds !== array()) {
            /* كل ملف لازم يخص نفس المنشأة، وإلا تفشل المهمة كلها بلا جزئي */
            $marks = array();
            foreach ($fileIds as $ignored) $marks[] = '?';
            $owned = da_one($pdo,
                'SELECT COUNT(*) AS n FROM project_files
                 WHERE client_id = ? AND id IN (' . implode(', ', $marks) . ')',
                array_merge(array($clientId), $fileIds));
            if ($owned === null || (int) $owned['n'] !== count($fileIds)) {
                $pdo->rollBack();
                da_error('فيه ملف غير موجود أو لا يخص هذه المنشأة.', 400);
            }
        }
        da_q($pdo,
            'INSERT INTO tasks (id, client_id, title, goal, goal_type, status, due_date, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            array($taskId, $clientId, $title, $goal, $goalType, 'new', $dueDate, $user['id']));
        foreach ($stages as $stage) {
            da_q($pdo,
                'INSERT INTO task_stages
                   (id, task_id, client_id, sort_order, title, agent_key, agent_name,
                    assignee_type, assignee_user_id, assignee_name, assignee_role,
                    status, due_date, notes, output, started_at, completed_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                         CASE WHEN ? = ? THEN NOW() ELSE NULL END,
                         CASE WHEN ? = ? THEN NOW() ELSE NULL END)',
                array(da_uuid(), $taskId, $clientId, $stage['sort_order'], $stage['title'],
                    $stage['agent_key'], $stage['agent_name'], $stage['assignee_type'],
                    $stage['assignee_user_id'], $stage['assignee_name'], $stage['assignee_role'],
                    $stage['status'], $stage['due_date'], $stage['notes'], $stage['output'],
                    $stage['status'], 'running', $stage['status'], 'done'));
        }
        foreach ($fileIds as $fileId) {
            da_q($pdo,
                'INSERT INTO task_files (id, task_id, stage_id, client_id, file_id, added_by)
                 VALUES (?, ?, NULL, ?, ?, ?)',
                array(da_uuid(), $taskId, $clientId, $fileId, $user['id']));
        }
        da_wf_sync_task_status($pdo, $taskId);
        da_wf_event($pdo, $taskId, null, $clientId, 'task_created',
            'أُنشئت المهمة «' . $title . '» بـ' . count($stages) . ' مرحلة'
            . ($fileIds !== array() ? ' و' . count($fileIds) . ' ملف مرتبط' : '') . '.',
            $user);
        if ($fileIds !== array()) {
            da_wf_event($pdo, $taskId, null, $clientId, 'files_linked',
                'رُبط ' . count($fileIds) . ' ملف من ملفات المنشأة بالمهمة.', $user);
        }
        $pdo->commit();
    } catch (PDOException $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        da_error('تعذر إنشاء المهمة. تأكد من البيانات المرتبطة وجرّب مرة ثانية.', 500);
    }
    da_log($pdo, $user['name'], 'أنشأ مهمة سير عمل: ' . $title, $user['id']);
    da_json(da_wf_detail($pdo, da_wf_fetch_task($pdo, $taskId)), 201);
}

function da_h_workflow_task($pdo) {
    $user = da_require_user($pdo);
    da_rate_limit($pdo, 'workflow_task_detail', 120, 60, $user['id']);
    da_require_workflow_schema($pdo);
    $id = da_file_uuid_param(
        isset($_GET['id']) && is_string($_GET['id']) ? $_GET['id'] : '', 'معرّف المهمة');
    $task = da_wf_fetch_task($pdo, $id);
    /* فحص وصول صارم: غير المخوّل 404 مثل غير الموجود، بلا كشف وجودها */
    if ($task === null || !da_wf_can_view_task($pdo, $user, $task)) {
        da_error('المهمة غير موجودة.', 404);
    }
    da_json(da_wf_detail($pdo, $task), 200);
}

function da_h_workflow_stage_add($pdo) {
    $user = da_require_user($pdo);
    da_rate_limit($pdo, 'workflow_stage_add', 60, 3600, $user['id']);
    da_require_workflow_schema($pdo);
    if (!da_wf_is_staff($user) || !da_has_permission($pdo, $user, 'workflow.manage')) {
        da_error('إضافة مرحلة تحتاج صلاحية workflow.manage.', 403);
    }
    $body = da_body();
    if (!isset($body['task_id']) || !da_is_uuid($body['task_id'])) {
        da_error('معرّف المهمة غير صحيح.', 400);
    }
    $taskId = strtolower(trim($body['task_id']));
    $task = da_wf_fetch_task($pdo, $taskId);
    if ($task === null) da_error('المهمة غير موجودة.', 404);
    $stageData = isset($body['stage']) && is_array($body['stage']) ? $body['stage'] : $body;
    $maxRow = da_one($pdo,
        'SELECT COALESCE(MAX(sort_order), 0) AS m FROM task_stages WHERE task_id = ?',
        array($taskId));
    $stage = da_wf_clean_stage($pdo, $stageData, false,
        ($maxRow === null ? 0 : (int) $maxRow['m']) + 10);
    $stageId = da_uuid();
    try {
        $pdo->beginTransaction();
        $locked = da_one($pdo, 'SELECT id FROM tasks WHERE id = ? FOR UPDATE', array($taskId));
        if ($locked === null) {
            $pdo->rollBack();
            da_error('المهمة غير موجودة.', 404);
        }
        da_q($pdo,
            'INSERT INTO task_stages
               (id, task_id, client_id, sort_order, title, agent_key, agent_name,
                assignee_type, assignee_user_id, assignee_name, assignee_role,
                status, due_date, notes, output, started_at, completed_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                     CASE WHEN ? = ? THEN NOW() ELSE NULL END,
                     CASE WHEN ? = ? THEN NOW() ELSE NULL END)',
            array($stageId, $taskId, $task['client_id'], $stage['sort_order'], $stage['title'],
                $stage['agent_key'], $stage['agent_name'], $stage['assignee_type'],
                $stage['assignee_user_id'], $stage['assignee_name'], $stage['assignee_role'],
                $stage['status'], $stage['due_date'], $stage['notes'], $stage['output'],
                $stage['status'], 'running', $stage['status'], 'done'));
        da_wf_sync_task_status($pdo, $taskId);
        da_wf_event($pdo, $taskId, $stageId, $task['client_id'], 'stage_added',
            'أُضيفت مرحلة «' . $stage['title'] . '» إلى المهمة.', $user);
        $pdo->commit();
    } catch (PDOException $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        da_error('تعذر إضافة المرحلة. جرّب مرة ثانية.', 500);
    }
    da_log($pdo, $user['name'],
        'أضاف مرحلة سير عمل: ' . $stage['title'], $user['id']);
    $stageRow = da_one($pdo, 'SELECT * FROM task_stages WHERE id = ?', array($stageId));
    da_json(array(
        'stage' => da_map_task_stage($stageRow),
        'detail' => da_wf_detail($pdo, da_wf_fetch_task($pdo, $taskId)),
    ), 201);
}

function da_h_workflow_stage_update($pdo) {
    $user = da_require_user($pdo);
    da_rate_limit($pdo, 'workflow_stage_update', 120, 3600, $user['id']);
    da_require_workflow_schema($pdo);
    $body = da_body();
    $rawId = isset($body['stage_id']) ? $body['stage_id']
        : (isset($body['id']) ? $body['id'] : null);
    if (!da_is_uuid($rawId)) da_error('معرّف المرحلة غير صحيح.', 400);
    $stageId = strtolower(trim($rawId));
    $stage = da_one($pdo,
        'SELECT s.*, t.title AS task_title FROM task_stages s
         JOIN tasks t ON t.id = s.task_id WHERE s.id = ?',
        array($stageId));
    if ($stage === null) da_error('المرحلة غير موجودة.', 404);

    $isClient = da_wf_is_client($user);
    $manage = da_wf_is_staff($user) && da_has_permission($pdo, $user, 'workflow.manage');
    /* المشاهد عرض فقط حتى لو أُسندت إليه مرحلة بالخطأ */
    $assigned = da_wf_is_staff($user) && !$manage
        && $stage['assignee_user_id'] === $user['id']
        && (!isset($user['role_key']) || $user['role_key'] !== 'viewer')
        && da_has_permission($pdo, $user, 'workflow.view');
    if ($isClient && $stage['client_id'] !== $user['client_id']) {
        da_error('المرحلة غير موجودة.', 404);
    }
    if (!$isClient && !$manage && !$assigned) {
        da_error('المرحلة غير موجودة.', 404);
    }

    $comment = da_str($body, 'comment', 2000, false);
    $changes = array();
    $eventType = 'stage_updated';
    $summary = array();

    if ($isClient) {
        /* العميل: اعتماد awaiting_client إلى done، أو طلب تعديل إلى
           running بتعليق إلزامي، وبصلاحية workflow.approve فقط */
        if (!da_has_permission($pdo, $user, 'workflow.approve')) {
            da_error('دورك الحالي لا يملك صلاحية اعتماد مراحل المهام (workflow.approve).', 403);
        }
        foreach (array('due_date', 'output', 'assignee_type', 'assignee_user_id',
            'assignee_name', 'assignee_role', 'agent_key', 'agent_name', 'title') as $field) {
            if (array_key_exists($field, $body)) {
                da_error('العميل يعتمد المرحلة أو يطلب تعديلها فقط، ولا يغيّر بقية حقولها.', 403);
            }
        }
        if ($comment === '' && isset($body['notes'])) {
            $comment = da_str($body, 'notes', 2000, false);
        }
        $status = da_str($body, 'status', 20, true);
        da_enum($status, array('done', 'running'), 'قرار الاعتماد');
        if ($stage['status'] !== 'awaiting_client') {
            da_error('هذه المرحلة ليست بانتظار اعتمادك الآن.', 409);
        }
        if ($status === 'running' && $comment === '') {
            da_error('اكتب ملاحظة التعديل المطلوب حتى يعرف الفريق وش يعدّل.', 400);
        }
        $changes['status'] = $status;
        $eventType = $status === 'done' ? 'stage_approved' : 'stage_changes_requested';
        $summary[] = $status === 'done'
            ? 'اعتمد العميل مرحلة «' . $stage['title'] . '».'
            : 'طلب العميل تعديل مرحلة «' . $stage['title'] . '» وأعادها للتنفيذ.';
    } else {
        /* فريق: manage الكل، والمسند إليه مرحلته دون إعادة إسناد */
        if (array_key_exists('status', $body)) {
            $status = da_str($body, 'status', 20, true);
            da_enum($status, da_wf_stage_statuses(), 'حالة المرحلة');
            if ($status !== $stage['status']) {
                $changes['status'] = $status;
                $eventType = 'stage_status';
                $summary[] = 'حالة مرحلة «' . $stage['title'] . '» من '
                    . da_wf_status_label($stage['status']) . ' إلى '
                    . da_wf_status_label($status) . '.';
            }
        }
        if (array_key_exists('due_date', $body)) {
            $due = ($body['due_date'] === null || $body['due_date'] === '')
                ? null : da_date($body, 'due_date', false);
            if ($due !== $stage['due_date']) {
                $changes['due_date'] = $due;
                $summary[] = 'موعد مرحلة «' . $stage['title'] . '» صار '
                    . ($due === null ? 'بدون موعد' : $due) . '.';
            }
        }
        if (array_key_exists('notes', $body)) {
            $notes = da_str($body, 'notes', 2000, false) ?: null;
            if ($notes !== $stage['notes']) {
                $changes['notes'] = $notes;
                $summary[] = 'حُدّثت ملاحظات مرحلة «' . $stage['title'] . '».';
            }
        }
        if (array_key_exists('output', $body)) {
            $output = da_str($body, 'output', 20000, false) ?: null;
            if ($output !== $stage['output']) {
                $changes['output'] = $output;
                $summary[] = 'حُدّثت مخرجات مرحلة «' . $stage['title'] . '».';
            }
        }
        $reassignFields = array('title', 'assignee_type', 'assignee_user_id',
            'assignee_name', 'assignee_role', 'agent_key', 'agent_name');
        $wantsReassign = false;
        foreach ($reassignFields as $field) {
            if (!array_key_exists($field, $body)) continue;
            $sent = $body[$field];
            if ($field === 'assignee_user_id') {
                $sentNorm = ($sent === null || $sent === '') ? null
                    : (is_string($sent) ? strtolower(trim($sent)) : $sent);
                if ($sentNorm !== $stage['assignee_user_id']) $wantsReassign = true;
            } elseif (is_string($sent) && trim($sent) !== (string) $stage[$field]) {
                $wantsReassign = true;
            } elseif ($sent === null && $stage[$field] !== null) {
                $wantsReassign = true;
            }
        }
        if ($wantsReassign && !$manage) {
            da_error('الموظف المسند إليه يحدّث مرحلته فقط ولا يعيد إسنادها.', 403);
        }
        if ($manage && $wantsReassign) {
            if (array_key_exists('title', $body)) {
                $changes['title'] = da_str($body, 'title', 160, true);
            }
            $type = array_key_exists('assignee_type', $body)
                ? da_str($body, 'assignee_type', 10, true) : $stage['assignee_type'];
            da_enum($type, array('agent', 'human'), 'نوع المسند إليه');
            $changes['assignee_type'] = $type;
            $assigneeUserId = $stage['assignee_user_id'];
            if (array_key_exists('assignee_user_id', $body)) {
                if ($body['assignee_user_id'] === null || $body['assignee_user_id'] === '') {
                    $assigneeUserId = null;
                } else {
                    if (!da_is_uuid($body['assignee_user_id'])) {
                        da_error('معرّف المستخدم المسند إليه غير صحيح.', 400);
                    }
                    if ($type !== 'human') {
                        da_error('إسناد حساب موظف يحتاج assignee_type بقيمة human.', 400);
                    }
                    $assigneeUserId = strtolower(trim($body['assignee_user_id']));
                    $assignee = da_wf_assignee_user($pdo, $assigneeUserId);
                    if (!array_key_exists('assignee_name', $body)) {
                        $changes['assignee_name'] = $assignee['name'];
                    }
                    if (!array_key_exists('assignee_role', $body)) {
                        $changes['assignee_role'] = $assignee['role_key'];
                    }
                }
            }
            if ($type === 'agent') $assigneeUserId = null;
            $changes['assignee_user_id'] = $assigneeUserId;
            foreach (array('assignee_name', 'assignee_role', 'agent_name') as $field) {
                if (array_key_exists($field, $body)) {
                    $changes[$field] = da_str($body, $field, 80, false) ?: null;
                }
            }
            if (array_key_exists('agent_key', $body)) {
                $agentKey = da_str($body, 'agent_key', 50, false);
                if ($agentKey !== '' && !preg_match('/^[a-z0-9_-]{1,50}$/', $agentKey)) {
                    da_error('مفتاح الوكيل حروف إنجليزية صغيرة وأرقام وشرطات فقط.', 400);
                }
                $changes['agent_key'] = $agentKey === '' ? null : $agentKey;
            }
            $mergedName = isset($changes['assignee_name'])
                ? $changes['assignee_name'] : $stage['assignee_name'];
            $mergedAgentKey = isset($changes['agent_key'])
                ? $changes['agent_key'] : $stage['agent_key'];
            $mergedAgentName = isset($changes['agent_name'])
                ? $changes['agent_name'] : $stage['agent_name'];
            if ($type === 'human' && $assigneeUserId === null && empty($mergedName)) {
                da_error('مرحلة المسند البشري تحتاج حساب موظف أو assignee_name.', 400);
            }
            if ($type === 'agent' && empty($mergedAgentKey) && empty($mergedAgentName)) {
                da_error('مرحلة الوكيل تحتاج agent_key أو agent_name.', 400);
            }
            $summary[] = 'أُعيد إسناد مرحلة «' . $stage['title'] . '».';
        }
        if ($changes === array() && $comment === '') {
            da_error('ما وصل تغيير لحفظه في المرحلة.', 400);
        }
        if ($changes === array()) $eventType = 'stage_comment';
    }
    if ($comment !== '') $summary[] = $comment;

    try {
        $pdo->beginTransaction();
        $locked = da_one($pdo, 'SELECT * FROM task_stages WHERE id = ? FOR UPDATE',
            array($stageId));
        if ($locked === null) {
            $pdo->rollBack();
            da_error('المرحلة غير موجودة.', 404);
        }
        /* إعادة فحص الحاسم داخل القفل: اعتماد العميل وإسناد الموظف */
        if ($isClient && $locked['status'] !== 'awaiting_client') {
            $pdo->rollBack();
            da_error('هذه المرحلة ليست بانتظار اعتمادك الآن.', 409);
        }
        if ($assigned && $locked['assignee_user_id'] !== $user['id']) {
            $pdo->rollBack();
            da_error('المرحلة غير موجودة.', 404);
        }
        if ($changes !== array()) {
            $sets = array();
            $params = array();
            foreach ($changes as $col => $value) {
                $sets[] = '`' . $col . '` = ?';
                $params[] = $value;
            }
            if (isset($changes['status'])) {
                if ($changes['status'] === 'running') {
                    $sets[] = 'started_at = COALESCE(started_at, NOW())';
                }
                $sets[] = $changes['status'] === 'done'
                    ? 'completed_at = COALESCE(completed_at, NOW())'
                    : 'completed_at = NULL';
            }
            $sets[] = 'updated_at = NOW()';
            $params[] = $stageId;
            da_q($pdo,
                'UPDATE task_stages SET ' . implode(', ', $sets) . ' WHERE id = ?', $params);
        }
        da_wf_sync_task_status($pdo, $stage['task_id']);
        da_wf_event($pdo, $stage['task_id'], $stageId, $stage['client_id'],
            $eventType, implode(' ', $summary), $user);
        $pdo->commit();
    } catch (PDOException $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        da_error('تعذر تحديث المرحلة. جرّب مرة ثانية.', 500);
    }
    da_log($pdo, $user['name'],
        'حدّث مرحلة سير عمل: ' . $stage['title'], $user['id']);
    $stageRow = da_one($pdo, 'SELECT * FROM task_stages WHERE id = ?', array($stageId));
    da_json(array(
        'stage' => da_map_task_stage($stageRow),
        'detail' => da_wf_detail($pdo, da_wf_fetch_task($pdo, $stage['task_id'])),
    ), 200);
}

function da_h_workflow_report($pdo) {
    $user = da_require_user($pdo);
    da_rate_limit($pdo, 'workflow_report', 60, 3600, $user['id']);
    da_require_workflow_schema($pdo);
    if (!da_wf_is_staff($user)
        || (!da_has_permission($pdo, $user, 'reports.manage')
            && !da_has_permission($pdo, $user, 'workflow.manage'))) {
        da_error('حفظ تقرير سير عمل يحتاج صلاحية reports.manage أو workflow.manage.', 403);
    }
    $body = da_body();
    $title = da_str($body, 'title', 140, true);
    $kind = da_str($body, 'kind', 20, false);
    if ($kind === '') $kind = 'dashboard';
    $url = da_str($body, 'url', 500, false);
    if ($url !== '') {
        $parts = parse_url($url);
        if ($parts === false || !isset($parts['scheme']) || $parts['scheme'] !== 'https'
            || empty($parts['host'])) {
            da_error('رابط التقرير لازم يبدأ بـ https://.', 400);
        }
    }
    $note = da_str($body, 'note', 10000, false);
    if ($note === '') $note = da_str($body, 'output', 10000, false);
    $period = da_month_value($body, 'period', false);
    $published = da_date($body, 'published', false);
    if ($published === null) $published = date('Y-m-d');
    $outputData = null;
    if (isset($body['data']) && $body['data'] !== null) {
        if (!is_array($body['data'])) {
            da_error('حمولة التقرير data لازم تكون كائنًا أو قائمة JSON.', 400);
        }
        $outputData = json_encode($body['data'], JSON_UNESCAPED_UNICODE);
        if ($outputData === false || strlen($outputData) > 200000) {
            da_error('حمولة التقرير أكبر من المسموح (200 ألف بايت).', 413);
        }
    }

    /* الربط: مرحلة تحدد مهمتها ومنشأتها، ومهمة تحدد منشأتها، وأي تعارض
       بين المرسل والمشتق يُرفض بدل ربط تقرير بمنشأة ثانية صامتًا */
    $taskId = null;
    $stageId = null;
    $clientId = null;
    if (isset($body['stage_id']) && $body['stage_id'] !== null && $body['stage_id'] !== '') {
        if (!da_is_uuid($body['stage_id'])) da_error('معرّف المرحلة غير صحيح.', 400);
        $stageId = strtolower(trim($body['stage_id']));
        $stage = da_one($pdo, 'SELECT * FROM task_stages WHERE id = ?', array($stageId));
        if ($stage === null) da_error('المرحلة غير موجودة.', 404);
        $taskId = $stage['task_id'];
        $clientId = $stage['client_id'];
    }
    if (isset($body['task_id']) && $body['task_id'] !== null && $body['task_id'] !== '') {
        if (!da_is_uuid($body['task_id'])) da_error('معرّف المهمة غير صحيح.', 400);
        $sentTaskId = strtolower(trim($body['task_id']));
        if ($taskId !== null && $sentTaskId !== $taskId) {
            da_error('المرحلة لا تخص المهمة المرسلة.', 400);
        }
        $task = da_wf_fetch_task($pdo, $sentTaskId);
        if ($task === null) da_error('المهمة غير موجودة.', 404);
        $taskId = $sentTaskId;
        $clientId = $task['client_id'];
    }
    if (isset($body['client_id']) && $body['client_id'] !== null && $body['client_id'] !== '') {
        if (!da_is_uuid($body['client_id'])) da_error('معرّف العميل غير صحيح.', 400);
        $sentClientId = strtolower(trim($body['client_id']));
        if ($clientId !== null && $sentClientId !== $clientId) {
            da_error('المنشأة المرسلة لا تطابق منشأة المهمة أو المرحلة.', 400);
        }
        $clientId = $sentClientId;
    }
    if ($clientId === null) {
        da_error('حدّد منشأة التقرير client_id أو اربطه بمهمة أو مرحلة.', 400);
    }
    da_require_client_exists($pdo, $clientId);

    $reportId = da_uuid();
    try {
        $pdo->beginTransaction();
        da_q($pdo,
            'INSERT INTO reports
               (id, client_id, task_id, stage_id, title, kind, url, note, output_data, period, published)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            array($reportId, $clientId, $taskId, $stageId, $title, $kind,
                $url === '' ? null : $url, $note === '' ? null : $note,
                $outputData, $period, $published));
        if ($taskId !== null) {
            da_wf_event($pdo, $taskId, $stageId, $clientId, 'report_added',
                'حُفظ تقرير «' . $title . '» وربط بالمهمة'
                . ($stageId !== null ? ' ومرحلتها' : '') . '.', $user);
            da_q($pdo, 'UPDATE tasks SET updated_at = NOW() WHERE id = ?', array($taskId));
        }
        $pdo->commit();
    } catch (PDOException $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        da_error('تعذر حفظ التقرير. جرّب مرة ثانية.', 500);
    }
    da_log($pdo, $user['name'], 'حفظ تقرير سير عمل: ' . $title, $user['id']);
    $reportRow = da_one($pdo, 'SELECT * FROM reports WHERE id = ?', array($reportId));
    da_json(array(
        'report' => da_map_workflow_report($reportRow),
        'detail' => $taskId === null ? null
            : da_wf_detail($pdo, da_wf_fetch_task($pdo, $taskId)),
    ), 201);
}
