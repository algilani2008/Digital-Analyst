/* صفحة الأدمن الرسمية — وضع تجريبي محلي على بيانات dw_saas_v1 نفسها.
   الصلاحيات تُفرض في الواجهة هنا، والفرض الملزم خادمي عند ربط Hostinger
   (انظر server/API.md: قسم الأدوار والصلاحيات). لا كلمات معروفة في الكود. */
(function () {
  'use strict';
  var DB_KEY = 'dw_saas_v1';
  var SESSION_KEY = 'dw_admin_session';
  var PB_ITER = 210000, SESSION_MS = 8 * 60 * 60 * 1000, MAX_FAILED = 5, LOCK_MS = 10 * 60 * 1000;
  var MAX_FILE_BYTES = 25 * 1024 * 1024;

  var PLANS = [
    { id: 'free', name: 'تجربة مجانية', price: 0, periodDays: 30 },
    { id: 'followup', name: 'متابعة شهرية', price: 790, periodDays: 30 },
    { id: 'growth', name: 'النمو', price: 5990, periodDays: 90 },
    { id: 'pro', name: 'المتكامل', price: null, periodDays: 30 }
  ];
  var SUB_STATUS = { active: 'مفعّل', pending_payment: 'بانتظار الدفع', awaiting_quote: 'بانتظار عرض السعر', expired: 'منتهي', paused: 'موقوف', archived: 'مؤرشف' };
  var INV_STATUS = { due: 'مستحقة', paid: 'مدفوعة', awaiting_quote: 'بانتظار عرض السعر' };

  var PERMISSIONS = [
    ['users.view', 'عرض المستخدمين والمنشآت'],
    ['users.manage', 'إدارة المستخدمين وإصدار الدخول'],
    ['tenants.manage', 'إدارة المنشآت وحالتها'],
    ['plans.manage', 'تغيير الباقات والاشتراكات'],
    ['billing.manage', 'الفواتير والمدفوعات'],
    ['files.upload', 'رفع ملفات المشاريع'],
    ['files.download', 'تنزيل الملفات والتقارير'],
    ['files.delete', 'حذف الملفات'],
    ['support.manage', 'طلبات الدعم'],
    ['reports.manage', 'إصدار التقارير النهائية'],
    ['gov.manage', 'الأخبار والمتطلبات الحكومية'],
    ['settings.manage', 'إعدادات المنصة'],
    ['workflow.view', 'عرض خط سير الوكلاء ومراحلي المسندة'],
    ['workflow.manage', 'إدارة مهام الوكلاء والإسناد والمراحل'],
    ['workflow.approve', 'اعتماد مراحل المهام نيابة عن العميل'],
    ['audit.view', 'عرض سجل النشاط']
  ];
  var ALL_PERMS = PERMISSIONS.map(function (p) { return p[0]; });
  var ROLES = {
    owner: { name: 'مالك', perms: ALL_PERMS.slice() },
    ops_manager: { name: 'مدير عمليات', perms: ['users.view', 'users.manage', 'tenants.manage', 'plans.manage', 'files.upload', 'files.download', 'files.delete', 'support.manage', 'reports.manage', 'gov.manage', 'audit.view', 'workflow.view', 'workflow.manage', 'workflow.approve'] },
    analyst: { name: 'محلل بيانات', perms: ['users.view', 'files.upload', 'files.download', 'reports.manage', 'gov.manage', 'workflow.view', 'workflow.manage'] },
    support: { name: 'دعم', perms: ['users.view', 'support.manage', 'files.download', 'workflow.view'] },
    accountant: { name: 'محاسب', perms: ['users.view', 'plans.manage', 'billing.manage', 'audit.view', 'workflow.view'] },
    client: { name: 'عميل منشأة', perms: ['files.upload', 'files.download', 'support.manage', 'workflow.view', 'workflow.approve'] },
    viewer: { name: 'مشاهد', perms: ['users.view', 'workflow.view'] }
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function planById(id) { for (var i = 0; i < PLANS.length; i++) if (PLANS[i].id === id) return PLANS[i]; return PLANS[0]; }
  function fmtDate(ts) {
    if (!ts) return '—';
    var d = typeof ts === 'number' ? new Date(ts) : new Date(ts);
    return isNaN(d) ? String(ts) : d.toLocaleDateString('ar-SA', { year: 'numeric', month: '2-digit', day: '2-digit' });
  }
  function fmtDateTime(ts) { return ts ? new Date(ts).toLocaleString('ar-SA') : '—'; }
  function money(n) { return n == null ? 'بعرض سعر' : Number(n).toLocaleString('ar-SA') + ' ر.س'; }
  function uid(p) {
    var a = new Uint8Array(8); crypto.getRandomValues(a);
    return p + '_' + Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  function hex(bytes) { return Array.prototype.map.call(bytes, function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
  function unhex(h) { var a = new Uint8Array(h.length / 2); for (var i = 0; i < a.length; i++) a[i] = parseInt(h.substr(i * 2, 2), 16); return a; }
  function newSalt() { var a = new Uint8Array(16); crypto.getRandomValues(a); return hex(a); }
  function hashPassword(password, saltHex, iterations) {
    return crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
      .then(function (key) {
        return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unhex(saltHex), iterations: iterations }, key, 256);
      }).then(function (bits) { return hex(new Uint8Array(bits)); });
  }
  function safeEqual(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    var d = 0; for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return d === 0;
  }
  function tempPassword() {
    var alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    var a = new Uint8Array(12); crypto.getRandomValues(a);
    var s = Array.prototype.map.call(a, function (b) { return alphabet[b % alphabet.length]; }).join('');
    return s.slice(0, 6) + '-' + s.slice(6);
  }

  /* ---------- البيانات: نفس dw_saas_v1 + حقول أدمن إضافية ---------- */
  function loadDb() {
    try {
      var raw = localStorage.getItem(DB_KEY);
      if (raw) { var d = JSON.parse(raw); if (d && d.tenants && Array.isArray(d.users)) return normalize(d); }
    } catch (e) { /* بداية جديدة */ }
    return normalize({ tenants: {}, users: [], seq: 1000 });
  }
  function normalize(db) {
    if (!Array.isArray(db.adminUsers)) db.adminUsers = [];
    if (!Array.isArray(db.adminLog)) db.adminLog = [];
    if (!db.rolePermissions || typeof db.rolePermissions !== 'object') db.rolePermissions = {};
    Object.keys(ROLES).forEach(function (r) {
      if (!Array.isArray(db.rolePermissions[r])) db.rolePermissions[r] = ROLES[r].perms.slice();
    });
    db.rolePermissions.owner = ALL_PERMS.slice();
    if (!db.workflowPermsMigrated) { /* ترحيل مرة واحدة: صلاحيات خط السير الافتراضية للأدوار المخزنة */
      Object.keys(ROLES).forEach(function (r) {
        ROLES[r].perms.filter(function (p) { return p.indexOf('workflow.') === 0; }).forEach(function (p) {
          if (db.rolePermissions[r].indexOf(p) === -1) db.rolePermissions[r].push(p);
        });
      });
      db.workflowPermsMigrated = true;
    }
    Object.keys(db.tenants).forEach(function (id) {
      var t = db.tenants[id];
      ['invoices', 'tickets', 'reminders', 'projects', 'files', 'reports', 'tasks'].forEach(function (k) {
        if (!Array.isArray(t[k])) t[k] = [];
      });
      if (!t.status) t.status = 'active';
      if (!t.subscription) t.subscription = { status: 'active', periodStart: t.createdAt || null, periodEnd: null };
      if (!t.usage) t.usage = { credits: 0, maint: 0, requests: 0 };
    });
    return db;
  }
  function saveDb(db) { localStorage.setItem(DB_KEY, JSON.stringify(db)); }
  function logAct(db, actor, action) {
    db.adminLog.unshift({ id: uid('log'), at: Date.now(), actor: actor || 'النظام', action: action });
    db.adminLog = db.adminLog.slice(0, 500);
  }

  /* ---------- الجلسة والصلاحيات ---------- */
  function currentAdmin(db) {
    try {
      var s = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
      if (!s || s.expiresAt < Date.now()) { sessionStorage.removeItem(SESSION_KEY); return null; }
      var u = db.adminUsers.filter(function (x) { return x.id === s.adminId; })[0];
      if (!u || u.active === false) { sessionStorage.removeItem(SESSION_KEY); return null; }
      return u;
    } catch (e) { return null; }
  }
  function permsOf(db, admin) {
    if (!admin) return [];
    if (admin.roleKey === 'owner') return ALL_PERMS.slice();
    if (Array.isArray(admin.permissions)) return admin.permissions.slice();
    return (db.rolePermissions[admin.roleKey] || []).slice();
  }
  function can(db, admin, perm) { return permsOf(db, admin).indexOf(perm) !== -1; }
  function roleName(key) { return (ROLES[key] && ROLES[key].name) || key || '—'; }
  function userRoleKey(u) { return u.roleKey || (u.role === 'owner' ? 'client' : u.role) || 'client'; }

  var $ = function (id) { return document.getElementById(id); };
  var noticeTimer = null;
  function notice(msg) {
    var el = $('notice'); el.textContent = msg; el.hidden = false;
    clearTimeout(noticeTimer); noticeTimer = setTimeout(function () { el.hidden = true; }, 9000);
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function showError(id, msg) { var el = $(id); el.textContent = msg || ''; el.hidden = !msg; }
  function badge(text, cls) { return '<span class="badge' + (cls ? ' ' + cls : '') + '">' + esc(text) + '</span>'; }
  function subBadge(status) {
    return badge(SUB_STATUS[status] || status || '—',
      status === 'active' ? '' : status === 'expired' || status === 'paused' ? 'bad' : 'warn');
  }
  function openModal(title, html) { $('modalTitle').textContent = title; $('modalBody').innerHTML = html; $('modal').hidden = false; }
  function closeModal() { $('modal').hidden = true; $('modalBody').innerHTML = ''; }
  function showSecret(title, lines) {
    openModal(title, '<div class="secret">' + lines.map(esc).join('<br>') + '</div>' +
      '<p class="hint">تظهر هذه البيانات مرة واحدة فقط. سلّمها لصاحبها مباشرة ولا ترسل كلمة المرور عبر واتساب، وسيُطلب تغييرها عند أول دخول.</p>');
  }

  /* ---------- الدخول ---------- */
  function renderAuth(db) {
    var admin = currentAdmin(db);
    $('authView').hidden = !!admin && !admin.mustChange;
    $('dashView').hidden = !admin || !!admin.mustChange;
    $('logoutBtn').hidden = !admin;
    $('who').hidden = !admin;
    if (admin) $('who').textContent = admin.displayName + ' — ' + roleName(admin.roleKey);
    var hasAdmin = db.adminUsers.length > 0;
    $('setupForm').hidden = hasAdmin || !!admin;
    $('loginForm').hidden = !hasAdmin || !!admin;
    $('changeForm').hidden = !(admin && admin.mustChange);
    $('authTitle').textContent = admin && admin.mustChange ? 'عيّن كلمة مرور جديدة' :
      hasAdmin ? 'دخول الأدمن' : 'إنشاء حساب المالك';
    $('authIntro').textContent = hasAdmin || admin ?
      'سجّل دخولك بحساب الأدمن لإدارة المنشآت والمستخدمين والصلاحيات.' :
      'لا يوجد حساب أدمن بعد على هذا الجهاز. أنشئ حساب المالك الأول بكلمة تختارها.';
    return admin;
  }
  function onSetup(ev) {
    ev.preventDefault(); showError('setupError', '');
    var f = new FormData(ev.target), get = function (k) { return String(f.get(k) || '').trim(); };
    var name = get('displayName'), username = get('username').toLowerCase();
    var pw = String(f.get('password') || ''), pw2 = String(f.get('password2') || '');
    if (!name) return showError('setupError', 'اكتب اسم المالك.');
    if (!/^[a-z0-9._-]{3,30}$/.test(username)) return showError('setupError', 'اسم المستخدم: 3 أحرف لاتينية أو أرقام على الأقل.');
    if (pw.length < 10 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return showError('setupError', 'كلمة المرور 10 أحرف على الأقل وفيها حرف ورقم.');
    if (pw !== pw2) return showError('setupError', 'كلمتا المرور غير متطابقتين.');
    var db = loadDb();
    if (db.adminUsers.length) return showError('setupError', 'يوجد حساب أدمن من قبل، سجّل دخولك به.');
    var salt = newSalt();
    hashPassword(pw, salt, PB_ITER).then(function (hash) {
      var user = { id: uid('adm'), username: username, displayName: name, roleKey: 'owner',
        salt: salt, hash: hash, iterations: PB_ITER, failed: 0, lockedUntil: 0,
        active: true, mustChange: false, createdAt: Date.now() };
      db.adminUsers.push(user);
      logAct(db, name, 'أنشأ حساب مالك الأدمن الأول');
      saveDb(db);
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ adminId: user.id, expiresAt: Date.now() + SESSION_MS }));
      ev.target.reset(); render();
      notice('أهلًا ' + name + '. حساب المالك جاهز، وابدأ بزر «إنشاء بيانات تجريبية» أو من تبويب التجربة الموجهة.');
    }).catch(function () { showError('setupError', 'تعذّر إنشاء الحساب في هذا المتصفح.'); });
  }
  function onLogin(ev) {
    ev.preventDefault(); showError('loginError', '');
    var f = new FormData(ev.target);
    var username = String(f.get('username') || '').trim().toLowerCase();
    var pw = String(f.get('password') || '');
    var db = loadDb();
    var user = db.adminUsers.filter(function (u) { return u.username === username; })[0];
    if (!user || user.active === false) return showError('loginError', 'اسم المستخدم أو كلمة المرور غير صحيحة.');
    if (user.lockedUntil && user.lockedUntil > Date.now())
      return showError('loginError', 'الحساب مقفل مؤقتًا. حاول بعد ' + Math.ceil((user.lockedUntil - Date.now()) / 60000) + ' دقيقة تقريبًا.');
    hashPassword(pw, user.salt, user.iterations || PB_ITER).then(function (hash) {
      if (safeEqual(hash, user.hash)) {
        user.failed = 0; user.lockedUntil = 0; user.lastLoginAt = Date.now();
        logAct(db, user.displayName, 'سجّل دخول الأدمن');
        saveDb(db);
        sessionStorage.setItem(SESSION_KEY, JSON.stringify({ adminId: user.id, expiresAt: Date.now() + SESSION_MS }));
        ev.target.reset(); render();
        if (!user.mustChange) notice('أهلًا بعودتك، ' + user.displayName + '.');
      } else {
        user.failed = (user.failed || 0) + 1;
        if (user.failed >= MAX_FAILED) { user.lockedUntil = Date.now() + LOCK_MS; user.failed = 0; }
        logAct(db, username, 'محاولة دخول أدمن فاشلة');
        saveDb(db);
        showError('loginError', user.lockedUntil > Date.now() ?
          'محاولات خاطئة متكررة: قُفل الحساب 10 دقائق حمايةً له.' : 'اسم المستخدم أو كلمة المرور غير صحيحة.');
      }
    }).catch(function () { showError('loginError', 'تعذّر التحقق في هذا المتصفح.'); });
  }
  function onChange(ev) {
    ev.preventDefault(); showError('changeError', '');
    var f = new FormData(ev.target);
    var pw = String(f.get('password') || ''), pw2 = String(f.get('password2') || '');
    if (pw.length < 10 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return showError('changeError', 'كلمة المرور 10 أحرف على الأقل وفيها حرف ورقم.');
    if (pw !== pw2) return showError('changeError', 'كلمتا المرور غير متطابقتين.');
    var db = loadDb(), admin = currentAdmin(db);
    if (!admin) return render();
    var salt = newSalt();
    hashPassword(pw, salt, PB_ITER).then(function (hash) {
      admin.salt = salt; admin.hash = hash; admin.iterations = PB_ITER; admin.mustChange = false;
      logAct(db, admin.displayName, 'غيّر كلمة مروره المؤقتة');
      saveDb(db); ev.target.reset(); render();
      notice('تم تعيين كلمة مرورك الجديدة. أهلًا بك في صفحة الأدمن.');
    });
  }

  /* ---------- العرض والإدارة ---------- */
  function tenantsList(db) {
    return Object.keys(db.tenants).map(function (id) { return db.tenants[id]; })
      .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
  }
  function tenantUsers(db, tenantId) { return db.users.filter(function (u) { return u.tenantId === tenantId; }); }
  function fileName(f) { return (f && (f.name || f.title || f.originalName || f.filename)) || 'ملف بلا اسم'; }
  function fileSize(f) { return f && (f.size != null ? f.size : f.sizeBytes); }
  function formatBytes(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' بايت';
    var u = ['KB', 'MB', 'GB'], v = n, i = -1;
    while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
    return (Math.round(v * 10) / 10) + ' ' + u[i];
  }
  function kpi(label, val, note, warn) {
    return '<div class="kpi' + (warn ? ' warn' : '') + '"><small>' + esc(label) + '</small>' +
      '<div class="val">' + esc(val) + '</div><span class="note">' + esc(note) + '</span></div>';
  }
  function renderOverview(db, admin) {
    var tenants = tenantsList(db);
    var active = tenants.filter(function (t) { return t.status === 'active' && t.subscription.status === 'active'; });
    var due = [], openTickets = 0, files = 0, reports = 0;
    tenants.forEach(function (t) {
      t.invoices.forEach(function (i) { if (i.status === 'due') due.push(i); });
      openTickets += t.tickets.filter(function (x) { return x.status !== 'مغلق'; }).length;
      files += t.files.length; reports += t.reports.length;
    });
    var dueTotal = due.reduce(function (s, i) { return s + (i.amount || 0); }, 0);
    $('kpis').innerHTML =
      kpi('المنشآت', String(tenants.length), active.length + ' باشتراك مفعّل', false) +
      kpi('مستخدمو المنشآت', String(db.users.length), db.adminUsers.length + ' حساب أدمن وفريق', false) +
      kpi('فواتير مستحقة', String(due.length), due.length ? 'بإجمالي ' + money(dueTotal) : 'لا مستحقات', due.length > 0) +
      kpi('طلبات دعم مفتوحة', String(openTickets), openTickets ? 'تحتاج متابعة' : 'لا طلبات مفتوحة', openTickets > 0) +
      kpi('ملفات وتقارير', files + ' / ' + reports, 'ملفات مرفوعة / تقارير صادرة للعملاء', false);
    $('recentTenants').innerHTML = tenants.length ? tenants.slice(0, 6).map(function (t) {
      return '<div class="audit-item"><div><b>' + esc(t.company) + '</b><br><small>' +
        esc(planById(t.planId).name) + ' · ' + esc(t.city || '') + ' · ' + esc(t.activity || '') +
        '</small></div>' + subBadge(t.status === 'active' ? t.subscription.status : t.status) + '</div>';
    }).join('') : '<p class="empty">لا منشآت بعد. أنشئ بيانات تجريبية أو انتظر تسجيل أول عميل من دخول المنشأة.</p>';
    var attention = [];
    tenants.forEach(function (t) {
      if (t.subscription.status === 'pending_payment') attention.push(t.company + ': اشتراك بانتظار الدفع');
      if (t.subscription.status === 'awaiting_quote') attention.push(t.company + ': بانتظار عرض سعر المتكامل');
      t.tickets.filter(function (x) { return x.status !== 'مغلق'; }).forEach(function (x) {
        attention.push(t.company + ': طلب دعم «' + x.title + '» (' + x.status + ')');
      });
      t.reminders.forEach(function (r) {
        var d = Math.round((new Date(r.date + 'T00:00:00') - new Date().setHours(0, 0, 0, 0)) / 86400000);
        if (d <= (r.alertDays || 0)) attention.push(t.company + ': تذكير «' + r.title + '» ينتهي ' + r.date);
      });
    });
    $('attentionBox').innerHTML = attention.length ?
      attention.slice(0, 10).map(function (a) { return '<div class="audit-item"><div>' + esc(a) + '</div></div>'; }).join('') :
      '<p class="empty">لا شيء عاجل الآن.</p>';
  }

  function tenantCard(db, admin, t) {
    var plan = planById(t.planId);
    var users = tenantUsers(db, t.id);
    var due = t.invoices.filter(function (i) { return i.status === 'due'; });
    var canTenants = can(db, admin, 'tenants.manage'), canPlans = can(db, admin, 'plans.manage'),
      canUsers = can(db, admin, 'users.manage'), canBilling = can(db, admin, 'billing.manage');
    return '<article class="entity-card' + (t.status === 'archived' ? ' archived' : '') + '">' +
      '<div class="item-head"><h3>' + esc(t.company) + '</h3>' +
      subBadge(t.status === 'active' ? t.subscription.status : t.status) + '</div>' +
      '<p class="meta">' + esc(t.activity || '') + ' · ' + esc(t.city || '') + '<br>المسؤول: ' +
      esc(t.ownerName || '') + ' · ' + esc(t.contact || '') + '<br>الباقة: <b>' + esc(plan.name) + '</b>' +
      ' · الفترة حتى ' + fmtDate(t.subscription.periodEnd) + ' · أُنشئت ' + fmtDate(t.createdAt) + '</p>' +
      '<div class="counts"><span>مستخدمون ' + users.length + '</span><span>فواتير ' + t.invoices.length +
      (due.length ? ' (' + due.length + ' مستحقة)' : '') + '</span><span>طلبات ' + t.tickets.length +
      '</span><span>تذكيرات ' + t.reminders.length + '</span><span>ملفات ' + t.files.length +
      '</span><span>تقارير ' + t.reports.length + '</span><span>مشاريع ' + t.projects.length + '</span></div>' +
      '<div class="actions">' +
      '<button type="button" class="btn btn-dark btn-sm" data-act="tenant-view" data-id="' + esc(t.id) + '">التفاصيل</button>' +
      '<label>الحالة <select data-change="tenant-status" data-id="' + esc(t.id) + '"' + (canTenants ? '' : ' disabled') + '>' +
      [['active', 'نشطة'], ['paused', 'موقوفة'], ['archived', 'مؤرشفة']].map(function (o) {
        return '<option value="' + o[0] + '"' + (t.status === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select></label>' +
      '<label>الباقة <select data-change="tenant-plan" data-id="' + esc(t.id) + '"' + (canPlans ? '' : ' disabled') + '>' +
      PLANS.map(function (p) {
        return '<option value="' + p.id + '"' + (t.planId === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>';
      }).join('') + '</select></label>' +
      (due.length && canBilling ? '<button type="button" class="btn btn-green btn-sm" data-act="tenant-pay" data-id="' + esc(t.id) + '">تأكيد دفع تجريبي</button>' : '') +
      (users.length && canUsers ? '<button type="button" class="btn btn-dark btn-sm" data-act="user-reset" data-id="' + esc(users[0].id) + '">إعادة تعيين دخول المالك</button>' : '') +
      (canTenants ? '<button type="button" class="btn btn-danger btn-sm" data-act="tenant-delete" data-id="' + esc(t.id) + '">حذف نهائي</button>' : '') +
      '</div></article>';
  }
  function renderTenants(db, admin) {
    var q = ($('tenantSearch').value || '').trim().toLowerCase();
    var list = tenantsList(db).filter(function (t) {
      return !q || [t.company, t.ownerName, t.city, t.activity, t.contact].join(' ').toLowerCase().indexOf(q) !== -1;
    });
    $('tenantsBox').innerHTML = list.length ? list.map(function (t) { return tenantCard(db, admin, t); }).join('') :
      '<p class="empty">لا منشآت مطابقة. جرّب بحثًا آخر أو أنشئ بيانات تجريبية.</p>';
  }
  function tenantDetail(db, t) {
    function list(title, items, fn) {
      return '<h3>' + esc(title) + ' (' + items.length + ')</h3>' +
        (items.length ? items.map(fn).join('') : '<p class="empty">لا عناصر.</p>');
    }
    return '<dl class="kv"><dt>المنشأة</dt><dd>' + esc(t.company) + '</dd>' +
      '<dt>النشاط والمدينة</dt><dd>' + esc(t.activity || '') + ' · ' + esc(t.city || '') + '</dd>' +
      '<dt>المسؤول والتواصل</dt><dd>' + esc(t.ownerName || '') + ' · ' + esc(t.contact || '') + '</dd>' +
      '<dt>الباقة والاشتراك</dt><dd>' + esc(planById(t.planId).name) + ' — ' + esc(SUB_STATUS[t.subscription.status] || t.subscription.status) +
      ' حتى ' + fmtDate(t.subscription.periodEnd) + '</dd>' +
      '<dt>الاستخدام</dt><dd>تحليلات ' + (t.usage.credits || 0) + ' · صيانة ' + (t.usage.maint || 0) + ' · طلبات ' + (t.usage.requests || 0) + '</dd></dl>' +
      list('المستخدمون', tenantUsers(db, t.id), function (u) {
        return '<div class="audit-item"><div><b>' + esc(u.displayName || u.username) + '</b> <small dir="ltr">' + esc(u.username) +
          '</small><br><small>' + esc(roleName(userRoleKey(u))) + (u.mustChange ? ' · يجب تغيير كلمته' : '') + '</small></div>' +
          badge(u.active === false ? 'موقوف' : 'نشط', u.active === false ? 'bad' : '') + '</div>';
      }) +
      list('الفواتير', t.invoices, function (i) {
        return '<div class="audit-item"><div><b>' + esc(i.number || i.id) + '</b> — ' + esc(money(i.amount)) +
          '<br><small>' + esc(i.description || '') + ' · ' + fmtDate(i.issuedAt) + '</small></div>' +
          badge(INV_STATUS[i.status] || i.status, i.status === 'paid' ? '' : 'warn') + '</div>';
      }) +
      list('طلبات الدعم', t.tickets, function (x) {
        return '<div class="audit-item"><div><b>' + esc(x.title) + '</b><br><small>' + esc(x.type || '') +
          ' · أولوية ' + esc(x.priority || '') + '</small></div>' + badge(x.status, x.status === 'مغلق' ? 'muted' : '') + '</div>';
      }) +
      list('التذكيرات الحكومية', t.reminders, function (r) {
        return '<div class="audit-item"><div><b>' + esc(r.title) + '</b><br><small>' + esc(r.entity || '') +
          ' · ' + esc(r.type || '') + '</small></div><small>ينتهي ' + esc(r.date || '') + '</small></div>';
      }) +
      list('ملفات المشروع', t.files, function (f) {
        var a = f.analysis || f.summary || {};
        return '<div class="audit-item"><div><b>' + esc(fileName(f)) + '</b><br><small>' +
          esc(f.categoryLabel || f.category || f.kind || f.type || '') + ' · ' + formatBytes(fileSize(f)) +
          (a.summary ? '<br>' + esc(String(a.summary).slice(0, 220)) : '') + '</small></div>' +
          '<small>' + fmtDate(f.uploadedAt || f.createdAt) + '</small></div>';
      }) +
      list('التقارير الصادرة للعميل', t.reports, function (r) {
        return '<div class="audit-item"><div><b>' + esc(r.title || 'تقرير') + '</b><br><small>' +
          esc(String(r.summary || '').slice(0, 220)) + '</small></div><small>' + fmtDate(r.createdAt) + '</small></div>';
      });
  }

  function renderMatrix(db, admin) {
    var canManage = can(db, admin, 'users.manage');
    var head = '<tr><th>الصلاحية</th>' + Object.keys(ROLES).map(function (r) {
      return '<th>' + esc(ROLES[r].name) + '</th>';
    }).join('') + '</tr>';
    var rows = PERMISSIONS.map(function (p) {
      return '<tr><td>' + esc(p[1]) + '<br><small dir="ltr">' + esc(p[0]) + '</small></td>' +
        Object.keys(ROLES).map(function (r) {
          var on = (db.rolePermissions[r] || []).indexOf(p[0]) !== -1;
          return '<td><input type="checkbox" data-matrix-role="' + r + '" data-matrix-perm="' + p[0] + '"' +
            (on ? ' checked' : '') + (r === 'owner' || !canManage ? ' disabled' : '') +
            ' aria-label="' + esc(ROLES[r].name + ' — ' + p[1]) + '"></td>';
        }).join('') + '</tr>';
    }).join('');
    $('matrixBox').innerHTML = '<table class="matrix">' + head + rows + '</table>';
  }
  function userCard(db, admin, u, isAdminUser) {
    var tenant = u.tenantId ? db.tenants[u.tenantId] : null;
    var rk = isAdminUser ? u.roleKey : userRoleKey(u);
    var canManage = can(db, admin, 'users.manage');
    var custom = Array.isArray(u.permissions);
    return '<article class="entity-card"><div class="item-head"><h3>' + esc(u.displayName || u.name || u.username) + '</h3>' +
      badge(u.active === false ? 'موقوف' : 'نشط', u.active === false ? 'bad' : '') + '</div>' +
      '<p class="meta"><span dir="ltr">' + esc(u.username) + '</span> · ' + esc(roleName(rk)) +
      (isAdminUser ? ' · حساب أدمن/فريق' : ' · منشأة: ' + esc(tenant ? tenant.company : '—')) +
      (u.mustChange ? '<br>يجب تغيير كلمة المرور عند أول دخول' : '') +
      '<br>صلاحيات: ' + (rk === 'owner' ? 'كل الصلاحيات' : custom ? 'مخصصة لهذا المستخدم (' + u.permissions.length + ')' : 'حسب دوره') + '</p>' +
      '<div class="actions">' +
      '<label>الدور <select data-change="' + (isAdminUser ? 'admin-role' : 'user-role') + '" data-id="' + esc(u.id) + '"' +
      (canManage && u.id !== admin.id ? '' : ' disabled') + '>' +
      Object.keys(ROLES).filter(function (r) { return isAdminUser ? r !== 'client' : true; }).map(function (r) {
        return '<option value="' + r + '"' + (rk === r ? ' selected' : '') + '>' + esc(ROLES[r].name) + '</option>';
      }).join('') + '</select></label>' +
      '<button type="button" class="btn btn-dark btn-sm" data-act="user-perms" data-kind="' + (isAdminUser ? 'admin' : 'tenant') +
      '" data-id="' + esc(u.id) + '"' + (canManage ? '' : ' disabled') + '>صلاحيات مخصصة</button>' +
      '<button type="button" class="btn btn-dark btn-sm" data-act="' + (isAdminUser ? 'admin-reset' : 'user-reset') +
      '" data-id="' + esc(u.id) + '"' + (canManage ? '' : ' disabled') + '>كلمة مؤقتة جديدة</button>' +
      '<button type="button" class="btn ' + (u.active === false ? 'btn-green' : 'btn-danger') + ' btn-sm" data-act="' +
      (isAdminUser ? 'admin-toggle' : 'user-toggle') + '" data-id="' + esc(u.id) + '"' +
      (canManage && u.id !== admin.id ? '' : ' disabled') + '>' + (u.active === false ? 'تفعيل' : 'إيقاف') + '</button>' +
      '</div></article>';
  }
  function renderUsers(db, admin) {
    renderMatrix(db, admin);
    var q = ($('userSearch').value || '').trim().toLowerCase();
    function match(u, extra) {
      return !q || [u.username, u.displayName, u.name, roleName(u.roleKey || userRoleKey(u)), extra].join(' ').toLowerCase().indexOf(q) !== -1;
    }
    var cards = db.adminUsers.filter(function (u) { return match(u, 'أدمن'); })
      .map(function (u) { return userCard(db, admin, u, true); })
      .concat(db.users.filter(function (u) {
        return match(u, u.tenantId && db.tenants[u.tenantId] ? db.tenants[u.tenantId].company : '');
      }).map(function (u) { return userCard(db, admin, u, false); }));
    $('usersBox').innerHTML = cards.length ? cards.join('') : '<p class="empty">لا مستخدمين مطابقين.</p>';
    $('staffForm').querySelector('button[type="submit"]').disabled = !can(db, admin, 'users.manage');
  }
  function renderAudit(db) {
    $('auditBox').innerHTML = db.adminLog.length ? db.adminLog.slice(0, 100).map(function (l) {
      return '<div class="audit-item"><div><b>' + esc(l.actor) + '</b> — ' + esc(l.action) +
        '</div><small>' + fmtDateTime(l.at) + '</small></div>';
    }).join('') : '<p class="empty">لا نشاط مسجل بعد.</p>';
  }

  /* ---------- بيانات تجريبية ومسار موجه ---------- */
  var flow = { tenantId: null, file: null, analysis: null, report: null };
  function seedDemo(db, admin) {
    var existing = tenantsList(db).filter(function (t) { return t.demoSeed; })[0];
    if (existing) return { tenant: existing, user: tenantUsers(db, existing.id)[0], password: null, existed: true };
    var now = Date.now();
    db.seq = (db.seq || 1000) + 1;
    var tenant = {
      id: uid('t'), company: 'منشأة النور التجارية (تجريبية)', ownerName: 'سارة العتيبي',
      contact: 'demo@example.sa', city: 'الرياض', activity: 'تجارة تجزئة', planId: 'followup',
      createdAt: now, status: 'active', demoSeed: true,
      subscription: { status: 'pending_payment', periodStart: null, periodEnd: null },
      usage: { credits: 3, maint: 1, requests: 1 },
      invoices: [{ id: uid('inv'), number: 'INV-' + db.seq, planId: 'followup',
        description: 'اشتراك باقة «متابعة شهرية» — / شهر', amount: 790, status: 'due',
        issuedAt: now, dueAt: now, paidAt: null }],
      tickets: [{ id: uid('tk'), title: 'مراجعة لوحة مبيعات الفروع', type: 'تحليل بيانات',
        priority: 'متوسطة', details: 'نحتاج مقارنة مبيعات كل فرع بالشهر الماضي.', status: 'مفتوح',
        createdAt: now, messages: [] }],
      reminders: [{ id: uid('rm'), entity: 'بلدي', type: 'رخصة', title: 'تجديد رخصة الفرع الرئيسي',
        date: new Date(now + 21 * 86400000).toISOString().slice(0, 10), alertDays: 30, createdAt: now }],
      projects: [{ id: uid('pr'), title: 'لوحة مؤشرات المبيعات والمتابعة الحكومية', createdAt: now,
        stages: ['التهيئة وجمع المتطلبات', 'التنفيذ', 'المراجعة والجودة', 'التسليم والمتابعة']
          .map(function (s, i) { return { title: s, done: i === 0 }; }) }],
      files: [], reports: [], tasks: []
    };
    var password = tempPassword(), salt = newSalt();
    return hashPassword(password, salt, PB_ITER).then(function (hash) {
      var user = { id: uid('u'), tenantId: tenant.id, username: 'demo.client',
        displayName: 'سارة العتيبي', role: 'owner', roleKey: 'client',
        permissions: ROLES.client.perms.slice(), salt: salt, hash: hash, iterations: PB_ITER,
        failed: 0, lockedUntil: 0, active: true, mustChange: true, createdAt: now };
      db.tenants[tenant.id] = tenant;
      db.users.push(user);
      logAct(db, admin.displayName, 'أنشأ بيانات تجريبية: منشأة ومستخدم عميل بصلاحيات عميل منشأة');
      saveDb(db);
      return { tenant: tenant, user: user, password: password, existed: false };
    });
  }
  function seedAndShow(db, admin) {
    return Promise.resolve(seedDemo(db, admin)).then(function (r) {
      flow.tenantId = r.tenant.id;
      render();
      if (r.existed) notice('البيانات التجريبية موجودة من قبل: ' + r.tenant.company + '. اخترتها لك في مسار التجربة.');
      else showSecret('بيانات التجربة جاهزة — تظهر مرة واحدة', [
        'المنشأة: ' + r.tenant.company,
        'مستخدم العميل: ' + r.user.username,
        'كلمة المرور المؤقتة: ' + r.password,
        'الدور: عميل منشأة — رفع وتنزيل ملفات وطلبات دعم',
        'الخطوة التالية: تبويب «تجربة الرفع والناتج» ثم ارفع ملفًا.'
      ]);
      return r;
    });
  }

  /* تحليل ملف داخل المتصفح: تصنيف + توقيع + فهرس ZIP + Excel/CSV/صورة.
     نسخة الأدمن الخاصة؛ نقطة الدمج مع وكيل الرفع: tenant.files بنفس الحقول
     {id,name,size,kind,category,categoryLabel,uploadedAt,uploadedBy,analysis}. */
  var FILE_KINDS = {
    xlsx: 'spreadsheet', xls: 'spreadsheet', csv: 'spreadsheet',
    png: 'image', jpg: 'image', jpeg: 'image', webp: 'image', gif: 'image',
    pbix: 'powerbi', pbit: 'powerbi', twbx: 'tableau', twb: 'tableau', hyper: 'tableau',
    pdf: 'pdf', pptx: 'presentation', ppt: 'presentation', docx: 'document', doc: 'document',
    zip: 'archive', json: 'data', parquet: 'data'
  };
  var CATEGORY_LABELS = { spreadsheet: 'جداول بيانات', image: 'صور', powerbi: 'Power BI',
    tableau: 'Tableau', pdf: 'PDF', presentation: 'عروض تقديمية', document: 'مستندات',
    archive: 'أرشيف مضغوط', data: 'بيانات' };
  var DANGEROUS = ['exe', 'bat', 'cmd', 'sh', 'js', 'mjs', 'html', 'htm', 'php', 'jar', 'msi',
    'dll', 'com', 'scr', 'ps1', 'vbs', 'wsf', 'hta', 'apk', 'dmg', 'iso', 'reg', 'lnk', 'svg'];
  function classify(name) {
    var base = String(name || '').split(/[\\/]/).pop().trim();
    var parts = base.split('.');
    if (parts.length < 2) return { ok: false, reason: 'الملف بلا امتداد ولا يمكن التحقق من نوعه.' };
    var ext = parts[parts.length - 1].toLowerCase();
    for (var i = 1; i < parts.length; i++) {
      if (DANGEROUS.indexOf(parts[i].toLowerCase()) !== -1)
        return { ok: false, reason: 'امتداد خطِر (.' + parts[i].toLowerCase() + ') مرفوض أمنيًا، بما فيه SVG لخطر السكربتات.' };
    }
    if (!FILE_KINDS[ext]) return { ok: false, reason: 'نوع الملف (.' + ext + ') غير مدعوم في تجربة الأدمن.' };
    return { ok: true, name: base, ext: ext, category: FILE_KINDS[ext], categoryLabel: CATEGORY_LABELS[FILE_KINDS[ext]] };
  }
  function magicOk(ext, b) {
    function pre(sig, off) { off = off || 0; return sig.every(function (v, i) { return b[off + i] === v; }); }
    function ascii(s, e) { return String.fromCharCode.apply(null, Array.prototype.slice.call(b, s, e)); }
    if (!b.length) return false;
    if (['xlsx', 'pbix', 'pbit', 'twbx', 'pptx', 'docx', 'zip'].indexOf(ext) !== -1)
      return b[0] === 0x50 && b[1] === 0x4b && [3, 5, 7].indexOf(b[2]) !== -1;
    if (['xls', 'ppt', 'doc'].indexOf(ext) !== -1) return pre([0xd0, 0xcf, 0x11, 0xe0]);
    if (ext === 'png') return pre([0x89, 0x50, 0x4e, 0x47]);
    if (ext === 'jpg' || ext === 'jpeg') return pre([0xff, 0xd8, 0xff]);
    if (ext === 'gif') return ascii(0, 4) === 'GIF8';
    if (ext === 'webp') return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP';
    if (ext === 'pdf') return ascii(0, 5) === '%PDF-';
    if (ext === 'parquet') return ascii(0, 4) === 'PAR1';
    if (ext === 'json') { var s = ascii(0, Math.min(64, b.length)).trim(); return s[0] === '{' || s[0] === '['; }
    if (ext === 'csv' || ext === 'twb') return b.indexOf(0) === -1;
    return true; /* hyper: لا توقيع عام موثّق */
  }
  function zipIndex(buffer) {
    var b = new Uint8Array(buffer), len = b.length;
    if (len < 22) return [];
    var view = new DataView(buffer), eocd = -1;
    for (var i = len - 22; i >= Math.max(0, len - 65557); i--) {
      if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd === -1) return [];
    var total = view.getUint16(eocd + 10, true), pos = view.getUint32(eocd + 16, true), out = [];
    var dec = typeof TextDecoder !== 'undefined' ? new TextDecoder() : null;
    while (pos + 46 <= len && out.length < Math.min(total, 500)) {
      if (view.getUint32(pos, true) !== 0x02014b50) break;
      var size = view.getUint32(pos + 24, true), nameLen = view.getUint16(pos + 28, true);
      var extra = view.getUint16(pos + 30, true), comment = view.getUint16(pos + 32, true);
      var nameBytes = b.subarray(pos + 46, pos + 46 + nameLen);
      out.push({ name: dec ? dec.decode(nameBytes) : String.fromCharCode.apply(null, nameBytes), size: size });
      pos += 46 + nameLen + extra + comment;
    }
    return out;
  }
  function numericSummary(rows) {
    if (!rows.length) return [];
    var headers = rows[0].map(function (h, i) { return String(h == null || h === '' ? 'عمود ' + (i + 1) : h); });
    return headers.map(function (h, col) {
      var nums = rows.slice(1).map(function (r) { return Number(String(r[col] == null ? '' : r[col]).replace(/,/g, '')); })
        .filter(function (n) { return isFinite(n); });
      if (nums.length < 2) return null;
      var sum = nums.reduce(function (s, n) { return s + n; }, 0);
      return { column: h, count: nums.length, sum: Math.round(sum * 100) / 100,
        avg: Math.round(sum / nums.length * 100) / 100,
        min: Math.min.apply(null, nums), max: Math.max.apply(null, nums) };
    }).filter(Boolean).slice(0, 12);
  }
  function analyzeFile(file) {
    var cls = classify(file.name);
    if (!cls.ok) return Promise.reject(new Error(cls.reason));
    if (file.size > MAX_FILE_BYTES) return Promise.reject(new Error('الملف أكبر من حد تجربة الأدمن (25MB).'));
    if (!file.size) return Promise.reject(new Error('الملف فارغ.'));
    return file.arrayBuffer().then(function (buffer) {
      var bytes = new Uint8Array(buffer);
      if (!magicOk(cls.ext, bytes))
        throw new Error('محتوى الملف لا يطابق امتداده (.' + cls.ext + ')؛ قد يكون تالفًا أو أعيدت تسميته، فتم رفضه.');
      var a = { name: cls.name, size: file.size, ext: cls.ext, category: cls.category,
        categoryLabel: cls.categoryLabel, metrics: {}, preview: [], numeric: [], entries: [], summary: '' };
      if (['xlsx', 'pbix', 'pbit', 'twbx', 'pptx', 'docx', 'zip'].indexOf(cls.ext) !== -1)
        a.entries = zipIndex(buffer);
      if (cls.category === 'spreadsheet' && cls.ext !== 'csv' && window.XLSX) {
        var wb = window.XLSX.read(buffer, { type: 'array' });
        a.metrics.sheets = wb.SheetNames;
        var first = wb.Sheets[wb.SheetNames[0]];
        var rows = window.XLSX.utils.sheet_to_json(first, { header: 1, defval: '' });
        a.metrics.rows = Math.max(0, rows.length - 1);
        a.metrics.columns = rows.length ? rows[0].length : 0;
        a.preview = rows.slice(0, 6);
        a.numeric = numericSummary(rows);
        a.dataset = { headers: (rows[0] || []).slice(0, 16).map(function (h, i) {
            return String(h == null || h === '' ? 'عمود ' + (i + 1) : h).slice(0, 60); }),
          rows: rows.slice(1, 301).map(function (r) {
            return (rows[0] || []).slice(0, 16).map(function (h, i) {
              var v = r[i]; return typeof v === 'number' ? v : String(v == null ? '' : v).slice(0, 80); }); })
            .filter(function (r) { return r.some(function (v) { return v !== ''; }); }) };
        a.summary = 'جدول بيانات فيه ' + wb.SheetNames.length + ' ورقة، وأول ورقة فيها ' +
          a.metrics.rows + ' صف بيانات و' + a.metrics.columns + ' عمودًا.';
        return a;
      }
      if (cls.ext === 'csv' || cls.ext === 'twb' || cls.ext === 'json') {
        return file.text().then(function (text) {
          if (cls.ext === 'json') {
            try {
              var parsed = JSON.parse(text);
              a.metrics.type = Array.isArray(parsed) ? 'مصفوفة (' + parsed.length + ' عنصرًا)' : 'كائن (' + Object.keys(parsed).length + ' مفتاحًا)';
              a.preview = [[JSON.stringify(parsed).slice(0, 300)]];
            } catch (e) { throw new Error('ملف JSON غير صالح للقراءة.'); }
            a.summary = 'ملف JSON: ' + a.metrics.type + '.';
          } else {
            var lines = text.split(/\r?\n/).filter(function (l) { return l.trim(); });
            var rows = lines.slice(0, 200).map(function (l) { return l.split(/[,;\t]/); });
            a.metrics.rows = Math.max(0, lines.length - 1);
            a.metrics.columns = rows.length ? rows[0].length : 0;
            a.preview = rows.slice(0, 6);
            a.numeric = cls.ext === 'csv' ? numericSummary(rows) : [];
            if (cls.ext === 'csv') a.dataset = { headers: (rows[0] || []).slice(0, 16).map(function (h, i) {
                return String(h == null || h === '' ? 'عمود ' + (i + 1) : h).slice(0, 60); }),
              rows: rows.slice(1, 301).map(function (r) {
                return (rows[0] || []).slice(0, 16).map(function (h, i) {
                  var v = String(r[i] == null ? '' : r[i]).trim();
                  return /^-?[\d,]+(\.\d+)?$/.test(v) ? parseFloat(v.replace(/,/g, '')) : v.slice(0, 80); }); })
                .filter(function (r) { return r.some(function (v) { return v !== ''; }); }) };
            a.summary = (cls.ext === 'csv' ? 'ملف CSV فيه ' + a.metrics.rows + ' صف بيانات و' + a.metrics.columns + ' عمودًا.'
              : 'ملف Tableau نصي (TWB) بصيغة XML، جاهز للمراجعة والربط بمصدر البيانات.');
          }
          return a;
        });
      }
      if (cls.category === 'image') {
        return new Promise(function (resolve) {
          var url = URL.createObjectURL(file), img = new Image();
          img.onload = function () {
            a.metrics.width = img.naturalWidth; a.metrics.height = img.naturalHeight;
            a.previewImage = url;
            a.summary = 'صورة ' + cls.ext.toUpperCase() + ' بأبعاد ' + img.naturalWidth + '×' + img.naturalHeight + ' بكسل.';
            resolve(a);
          };
          img.onerror = function () { URL.revokeObjectURL(url); a.summary = 'صورة تعذّرت معاينتها، وحُفظت بياناتها الوصفية.'; resolve(a); };
          img.src = url;
        });
      }
      var kindText = { powerbi: 'ملف Power BI', tableau: 'ملف Tableau', pdf: 'مستند PDF',
        presentation: 'عرض تقديمي', document: 'مستند', archive: 'أرشيف مضغوط', data: 'ملف بيانات' }[cls.category] || 'ملف';
      a.summary = kindText + ' بحجم ' + formatBytes(file.size) +
        (a.entries.length ? '، وفيه ' + a.entries.length + ' مكوّنًا داخليًا ظاهرًا في الفهرس.' : '.');
      return a;
    });
  }
  function analysisHtml(a) {
    if (!a) return '<p class="empty">ارفع ملفًا لتظهر معاينة التحليل هنا.</p>';
    var html = '<dl class="kv"><dt>الملف</dt><dd>' + esc(a.name) + '</dd>' +
      '<dt>النوع والحجم</dt><dd>' + esc(a.categoryLabel) + ' · ' + formatBytes(a.size) + '</dd>' +
      '<dt>الملخص</dt><dd>' + esc(a.summary) + '</dd></dl>';
    if (a.previewImage) html += '<p><img class="preview" alt="معاينة الصورة المرفوعة" src="' + esc(a.previewImage) + '"></p>';
    if (a.numeric && a.numeric.length) {
      html += '<h3>ملخص الأعمدة الرقمية</h3><div class="table-wrap"><table><tr><th>العمود</th><th>القيم</th><th>المجموع</th><th>المتوسط</th><th>الأدنى</th><th>الأعلى</th></tr>' +
        a.numeric.map(function (n) {
          return '<tr><td>' + esc(n.column) + '</td><td>' + n.count + '</td><td>' + n.sum.toLocaleString('ar-SA') +
            '</td><td>' + n.avg.toLocaleString('ar-SA') + '</td><td>' + n.min.toLocaleString('ar-SA') +
            '</td><td>' + n.max.toLocaleString('ar-SA') + '</td></tr>';
        }).join('') + '</table></div>';
    }
    if (a.preview && a.preview.length) {
      html += '<h3>معاينة أول الصفوف</h3><div class="table-wrap"><table>' + a.preview.map(function (row) {
        return '<tr>' + row.slice(0, 8).map(function (c) { return '<td>' + esc(c) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</table></div>';
    }
    if (a.entries && a.entries.length) {
      html += '<h3>المكونات الداخلية (' + a.entries.length + ')</h3><div class="table-wrap"><table><tr><th>المكوّن</th><th>الحجم</th></tr>' +
        a.entries.slice(0, 30).map(function (e) {
          return '<tr><td dir="ltr">' + esc(e.name) + '</td><td>' + formatBytes(e.size) + '</td></tr>';
        }).join('') + '</table></div>';
    }
    return html;
  }
  function reportHtml(tenant, a, report) {
    return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
      '<title>' + esc(report.title) + '</title><style>body{font-family:system-ui,sans-serif;background:#07120e;color:#e8f3ee;margin:0;padding:36px;line-height:1.9}' +
      '.card{max-width:880px;margin:auto;background:#0a1a13;border:1px solid #24503d;border-radius:18px;padding:30px}' +
      'h1{color:#fff}h2{color:#37d99a}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #24503d;padding:8px;text-align:start}' +
      '.gold{color:#e8c766}</style></head><body><div class="card">' +
      '<p class="gold">العالم الرقمي — أرقامك تفتح لك عالمك</p><h1>' + esc(report.title) + '</h1>' +
      '<p>المنشأة: <b>' + esc(tenant.company) + '</b><br>الملف المحلّل: ' + esc(a.name) +
      ' (' + esc(a.categoryLabel) + ' · ' + formatBytes(a.size) + ')<br>تاريخ الإصدار: ' + fmtDateTime(report.createdAt) + '</p>' +
      '<h2>الملخص التنفيذي</h2><p>' + esc(a.summary) + '</p>' +
      (a.numeric && a.numeric.length ? '<h2>مؤشرات رقمية</h2><table><tr><th>العمود</th><th>المجموع</th><th>المتوسط</th><th>الأدنى</th><th>الأعلى</th></tr>' +
        a.numeric.map(function (n) {
          return '<tr><td>' + esc(n.column) + '</td><td>' + n.sum + '</td><td>' + n.avg + '</td><td>' + n.min + '</td><td>' + n.max + '</td></tr>';
        }).join('') + '</table>' : '') +
      (a.entries && a.entries.length ? '<h2>مكونات الملف</h2><p>عدد المكونات الداخلية: ' + a.entries.length + '</p>' : '') +
      '<h2>الخطوة التالية المقترحة</h2><p>' + esc(report.nextStep) + '</p>' +
      '<p>هذا تقرير تجريبي أُصدر من صفحة الأدمن بناءً على تحليل داخل المتصفح، ويُراجع قبل اعتماده قرارًا نهائيًا.</p>' +
      '</div></body></html>';
  }
  function download(name, content, type) {
    var url = URL.createObjectURL(new Blob([content], { type: type }));
    var a = document.createElement('a'); a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  function renderFlow(db, admin) {
    var tenants = tenantsList(db);
    var sel = $('flowTenant');
    var current = flow.tenantId || sel.value;
    sel.innerHTML = tenants.length ? tenants.map(function (t) {
      return '<option value="' + esc(t.id) + '">' + esc(t.company) + '</option>';
    }).join('') : '<option value="">لا منشآت بعد — أنشئ بيانات تجريبية</option>';
    if (current && db.tenants[current]) sel.value = current;
    flow.tenantId = sel.value || null;
    var t = flow.tenantId ? db.tenants[flow.tenantId] : null;
    var users = t ? tenantUsers(db, t.id) : [];
    $('flowTenantInfo').innerHTML = t ?
      '<p><b>' + esc(t.company) + '</b> — ' + esc(planById(t.planId).name) + ' · ' +
      esc(SUB_STATUS[t.subscription.status] || t.subscription.status) + '<br>مستخدموها: ' +
      (users.map(function (u) { return esc(u.displayName || u.username) + ' (' + esc(roleName(userRoleKey(u))) + ')'; }).join('، ') || 'لا مستخدمين') +
      '<br>ملفاتها: ' + t.files.length + ' · تقاريرها الصادرة: ' + t.reports.length + '</p>' :
      '<p class="empty">ابدأ بزر إنشاء البيانات التجريبية.</p>';
    if (users.length) $('flowRole').value = userRoleKey(users[0]);
    var steps = [
      ['إنشاء منشأة', !!t], ['منح صلاحيات', users.length > 0],
      ['رفع ملف', !!flow.analysis], ['معاينة تحليل', !!flow.analysis],
      ['ناتج نهائي للعميل', !!flow.report]
    ];
    $('flowSteps').innerHTML = steps.map(function (s, i) {
      return '<li class="' + (s[1] ? 'done' : '') + '"><b>' + (i + 1) + ') ' + esc(s[0]) + '</b>' +
        (s[1] ? 'تمت ✓' : 'بانتظار التنفيذ') + '</li>';
    }).join('');
    $('flowAnalysis').innerHTML = analysisHtml(flow.analysis);
    var canUpload = can(db, admin, 'files.upload'), canReport = can(db, admin, 'reports.manage'),
      canDownload = can(db, admin, 'files.download');
    $('flowFile').disabled = !canUpload || !t;
    $('dropZone').style.opacity = canUpload && t ? '1' : '.55';
    $('flowReport').disabled = !(flow.analysis && t && canReport);
    $('flowDownloadHtml').disabled = !(flow.report && canDownload);
    $('flowDownloadCsv').disabled = !(flow.analysis && canDownload);
    $('flowDownloadJson').disabled = !(flow.analysis && canDownload);
    $('flowGrant').disabled = !(t && users.length && can(db, admin, 'users.manage'));
    $('flowSeed').disabled = !can(db, admin, 'tenants.manage');
    $('seedBtn').disabled = !can(db, admin, 'tenants.manage');
  }

  /* ---------- إجراءات ---------- */
  function resetPassword(db, admin, user, kind) {
    var password = tempPassword(), salt = newSalt();
    return hashPassword(password, salt, PB_ITER).then(function (hash) {
      user.salt = salt; user.hash = hash; user.iterations = PB_ITER;
      user.mustChange = true; user.failed = 0; user.lockedUntil = 0; user.active = true;
      logAct(db, admin.displayName, 'أصدر كلمة مؤقتة جديدة لـ' + (user.displayName || user.username) + ' (' + kind + ')');
      saveDb(db); render();
      showSecret('كلمة مؤقتة جديدة — تظهر مرة واحدة', [
        'المستخدم: ' + user.username,
        'كلمة المرور المؤقتة: ' + password,
        'سيُطلب تغييرها عند أول دخول. لا ترسلها عبر واتساب.'
      ]);
    });
  }
  function onDashClick(ev) {
    var btn = ev.target.closest('[data-act]');
    if (!btn || btn.disabled) return;
    var db = loadDb(), admin = currentAdmin(db);
    if (!admin) return render();
    var act = btn.getAttribute('data-act'), id = btn.getAttribute('data-id');
    function denied(perm) {
      if (can(db, admin, perm)) return false;
      notice('دورك الحالي (' + roleName(admin.roleKey) + ') لا يملك صلاحية: ' + perm);
      return true;
    }
    if (act === 'tenant-view') {
      var t = db.tenants[id]; if (t) openModal('تفاصيل ' + t.company, tenantDetail(db, t));
    } else if (act === 'tenant-pay') {
      if (denied('billing.manage')) return;
      var tenant = db.tenants[id], inv = tenant.invoices.filter(function (i) { return i.status === 'due'; })[0];
      if (!inv) return;
      inv.status = 'paid'; inv.paidAt = Date.now();
      var plan = planById(tenant.planId);
      tenant.subscription.status = 'active';
      if (!tenant.subscription.periodStart) tenant.subscription.periodStart = Date.now();
      tenant.subscription.periodEnd = Math.max(Date.now(), tenant.subscription.periodEnd || 0) + plan.periodDays * 86400000;
      tenant.status = 'active';
      logAct(db, admin.displayName, 'أكّد دفعًا تجريبيًا لفاتورة ' + inv.number + ' لمنشأة ' + tenant.company);
      saveDb(db); render(); notice('تم تأكيد الدفع التجريبي وتفعيل اشتراك ' + tenant.company + '. لم يُخصم مال.');
    } else if (act === 'tenant-delete') {
      if (denied('tenants.manage')) return;
      var del = db.tenants[id];
      if (!del || !confirm('حذف نهائي لمنشأة «' + del.company + '» ومستخدميها وبياناتها على هذا الجهاز؟ الأرشفة من قائمة الحالة أأمن.')) return;
      if (!confirm('تأكيد أخير: لا يمكن التراجع عن الحذف النهائي في الوضع التجريبي.')) return;
      delete db.tenants[id];
      db.users = db.users.filter(function (u) { return u.tenantId !== id; });
      logAct(db, admin.displayName, 'حذف نهائيًا منشأة ' + del.company);
      saveDb(db); render(); notice('حُذفت المنشأة نهائيًا من هذا الجهاز.');
    } else if (act === 'user-reset' || act === 'admin-reset') {
      if (denied('users.manage')) return;
      var user = (act === 'admin-reset' ? db.adminUsers : db.users)
        .filter(function (u) { return u.id === id; })[0];
      if (user) resetPassword(db, admin, user, act === 'admin-reset' ? 'أدمن/فريق' : 'عميل منشأة');
    } else if (act === 'user-toggle' || act === 'admin-toggle') {
      if (denied('users.manage')) return;
      var target = (act === 'admin-toggle' ? db.adminUsers : db.users)
        .filter(function (u) { return u.id === id; })[0];
      if (!target || target.id === admin.id) return;
      target.active = target.active === false ? true : false;
      logAct(db, admin.displayName, (target.active ? 'فعّل' : 'أوقف') + ' حساب ' + target.username);
      saveDb(db); render(); notice((target.active ? 'فُعّل' : 'أُوقف') + ' حساب ' + target.username + '.');
    } else if (act === 'user-perms') {
      if (denied('users.manage')) return;
      var kind = btn.getAttribute('data-kind');
      var subject = (kind === 'admin' ? db.adminUsers : db.users).filter(function (u) { return u.id === id; })[0];
      if (!subject) return;
      var rk = kind === 'admin' ? subject.roleKey : userRoleKey(subject);
      var current = Array.isArray(subject.permissions) ? subject.permissions : (db.rolePermissions[rk] || []);
      openModal('صلاحيات ' + (subject.displayName || subject.username),
        '<p class="hint">الدور: ' + esc(roleName(rk)) + '. التخصيص هنا يتجاوز صلاحيات الدور لهذا المستخدم فقط.</p>' +
        '<div class="perm-grid">' + PERMISSIONS.map(function (p) {
          return '<label><input type="checkbox" data-user-perm="' + p[0] + '"' +
            (current.indexOf(p[0]) !== -1 ? ' checked' : '') + (rk === 'owner' ? ' disabled' : '') +
            '>' + esc(p[1]) + '</label>';
        }).join('') + '</div><div class="actions">' +
        '<button type="button" class="btn btn-green btn-sm" id="saveUserPerms" data-kind="' + kind + '" data-id="' + esc(id) + '">حفظ الصلاحيات المخصصة</button>' +
        '<button type="button" class="btn btn-dark btn-sm" id="clearUserPerms" data-kind="' + kind + '" data-id="' + esc(id) + '">العودة لصلاحيات الدور</button></div>');
    }
  }
  function onDashChange(ev) {
    var db = loadDb(), admin = currentAdmin(db);
    if (!admin) return render();
    var matrix = ev.target.closest('[data-matrix-role]');
    if (matrix) {
      if (!can(db, admin, 'users.manage')) return render();
      var role = matrix.getAttribute('data-matrix-role'), perm = matrix.getAttribute('data-matrix-perm');
      var list = db.rolePermissions[role] || (db.rolePermissions[role] = []);
      if (matrix.checked && list.indexOf(perm) === -1) list.push(perm);
      if (!matrix.checked) db.rolePermissions[role] = list.filter(function (p) { return p !== perm; });
      logAct(db, admin.displayName, (matrix.checked ? 'منح' : 'سحب') + ' صلاحية ' + perm + ' من دور ' + roleName(role));
      saveDb(db); render();
      notice('حُدّثت مصفوفة صلاحيات دور ' + roleName(role) + '.');
      return;
    }
    var sel = ev.target.closest('[data-change]');
    if (!sel) return;
    var kind = sel.getAttribute('data-change'), id = sel.getAttribute('data-id');
    if (kind === 'tenant-status') {
      if (!can(db, admin, 'tenants.manage')) return render();
      var t = db.tenants[id]; if (!t) return;
      t.status = sel.value;
      logAct(db, admin.displayName, 'غيّر حالة منشأة ' + t.company + ' إلى ' + sel.value);
      saveDb(db); render(); notice('حُدّثت حالة ' + t.company + '.');
    } else if (kind === 'tenant-plan') {
      if (!can(db, admin, 'plans.manage')) return render();
      var tenant = db.tenants[id]; if (!tenant) return;
      var old = planById(tenant.planId).name;
      tenant.planId = sel.value;
      logAct(db, admin.displayName, 'غيّر باقة ' + tenant.company + ' من ' + old + ' إلى ' + planById(sel.value).name);
      saveDb(db); render(); notice('حُدّثت باقة ' + tenant.company + ' إلى ' + planById(sel.value).name + '.');
    } else if (kind === 'user-role' || kind === 'admin-role') {
      if (!can(db, admin, 'users.manage')) return render();
      var user = (kind === 'admin-role' ? db.adminUsers : db.users).filter(function (u) { return u.id === id; })[0];
      if (!user || user.id === admin.id) return render();
      user.roleKey = sel.value;
      if (kind === 'user-role') user.role = sel.value === 'client' ? 'owner' : sel.value;
      logAct(db, admin.displayName, 'غيّر دور ' + user.username + ' إلى ' + roleName(sel.value));
      saveDb(db); render(); notice('حُدّث دور ' + user.username + ' إلى ' + roleName(sel.value) + '.');
    }
  }
  function onStaff(ev) {
    ev.preventDefault();
    var db = loadDb(), admin = currentAdmin(db);
    if (!admin || !can(db, admin, 'users.manage')) return notice('لا تملك صلاحية إدارة المستخدمين.');
    var f = new FormData(ev.target);
    var name = String(f.get('displayName') || '').trim();
    var username = String(f.get('username') || '').trim().toLowerCase();
    var roleKey = String(f.get('roleKey') || 'viewer');
    if (!name || !/^[a-z0-9._-]{3,30}$/.test(username)) return notice('أكمل الاسم واسم مستخدم لاتينيًا صحيحًا.');
    if (db.adminUsers.some(function (u) { return u.username === username; }) ||
        db.users.some(function (u) { return u.username === username; }))
      return notice('اسم المستخدم مستخدم من قبل.');
    var password = tempPassword(), salt = newSalt();
    hashPassword(password, salt, PB_ITER).then(function (hash) {
      var user = { id: uid('adm'), username: username, displayName: name, roleKey: roleKey,
        salt: salt, hash: hash, iterations: PB_ITER, failed: 0, lockedUntil: 0,
        active: true, mustChange: true, createdAt: Date.now() };
      db.adminUsers.push(user);
      logAct(db, admin.displayName, 'أنشأ مستخدم فريق ' + username + ' بدور ' + roleName(roleKey));
      saveDb(db); ev.target.reset(); render();
      showSecret('مستخدم فريق جديد — تظهر مرة واحدة', [
        'الاسم: ' + name, 'اسم المستخدم: ' + username,
        'الدور: ' + roleName(roleKey), 'كلمة المرور المؤقتة: ' + password,
        'يدخل من صفحة الأدمن وسيُطلب تغيير كلمته أول مرة.'
      ]);
    });
  }

  function handleFlowFile(file) {
    var db = loadDb(), admin = currentAdmin(db);
    showError('flowError', '');
    if (!admin || !can(db, admin, 'files.upload')) return showError('flowError', 'دورك الحالي لا يملك صلاحية رفع الملفات.');
    if (!flow.tenantId || !db.tenants[flow.tenantId]) return showError('flowError', 'اختر منشأة أو أنشئ البيانات التجريبية أولًا.');
    flow.file = file; flow.analysis = null; flow.report = null;
    $('flowPreview').innerHTML = '<p>جارٍ فحص «' + esc(file.name) + '» وتحليله داخل متصفحك...</p>';
    analyzeFile(file).then(function (a) {
      flow.analysis = a;
      var db2 = loadDb(), admin2 = currentAdmin(db2), tenant = db2.tenants[flow.tenantId];
      var record = { id: uid('file'), name: a.name, size: a.size, kind: a.ext,
        category: a.category, categoryLabel: a.categoryLabel, uploadedAt: Date.now(),
        uploadedBy: admin2.displayName,
        analysis: { summary: a.summary, metrics: a.metrics, numeric: a.numeric,
          entriesCount: a.entries.length, preview: a.preview, dataset: a.dataset || null },
        summary: { lines: [a.summary], sheets: [], preview: a.preview || [],
          numeric: a.numeric || [], components: [], entries: [], dataset: a.dataset || null } };
      tenant.files.push(record);
      flow.fileRecordId = record.id;
      logAct(db2, admin2.displayName, 'رفع وحلّل ملف «' + a.name + '» لمنشأة ' + tenant.company);
      saveDb(db2); render();
      notice('تم فحص الملف وتحليله وحفظ ملخصه في ملفات ' + tenant.company + '. عاين النتيجة ثم أصدر التقرير النهائي.');
    }).catch(function (err) {
      flow.analysis = null;
      $('flowPreview').innerHTML = '';
      showError('flowError', err.message || 'تعذّر تحليل الملف.');
      renderFlow(loadDb(), currentAdmin(loadDb()));
    });
  }
  function issueReport() {
    var db = loadDb(), admin = currentAdmin(db);
    if (!admin || !can(db, admin, 'reports.manage')) return notice('لا تملك صلاحية إصدار التقارير.');
    var tenant = db.tenants[flow.tenantId];
    if (!tenant || !flow.analysis) return;
    var report = {
      id: uid('rep'), title: 'تقرير تحليل ملف: ' + flow.analysis.name,
      summary: flow.analysis.summary, fileName: flow.analysis.name,
      fileId: flow.fileRecordId || null, createdAt: Date.now(), createdBy: admin.displayName,
      nextStep: flow.analysis.numeric && flow.analysis.numeric.length ?
        'اعتماد مؤشرات الأعمدة الرقمية في لوحة متابعة شهرية وربطها بتنبيهات الانتهاءات الحكومية.' :
        'مراجعة الملف مع فريق التحليل وربطه بلوحة مؤشرات وخطة متابعة للمنشأة.'
    };
    report.html = reportHtml(tenant, flow.analysis, report);
    tenant.reports.push(report);
    flow.report = report;
    logAct(db, admin.displayName, 'أصدر تقريرًا نهائيًا لمنشأة ' + tenant.company + ' من ملف ' + flow.analysis.name);
    saveDb(db); render();
    $('flowResult').innerHTML = '<div class="secret">صدر التقرير النهائي وحُفظ في تقارير ' + esc(tenant.company) +
      ' ليظهر للعميل في بيانات منشأته. يمكنك تنزيله HTML أو ملخصه CSV/JSON من الأزرار أعلاه.</div>';
    notice('صدر التقرير النهائي وحُفظ للعميل.');
  }

  /* ---------- التهيئة والعرض ---------- */
  function fillRoleSelects() {
    var options = Object.keys(ROLES).map(function (r) {
      return '<option value="' + r + '">' + esc(ROLES[r].name) + '</option>';
    }).join('');
    $('staffRole').innerHTML = Object.keys(ROLES).filter(function (r) { return r !== 'client'; })
      .map(function (r) { return '<option value="' + r + '">' + esc(ROLES[r].name) + '</option>'; }).join('');
    $('flowRole').innerHTML = options;
    $('flowRole').value = 'client';
  }
  function applyTabPermissions(db, admin) {
    var tabPerms = { overview: 'users.view', tenants: 'users.view', users: 'users.view',
      experience: 'files.upload', workflow: 'workflow.view', audit: 'audit.view' };
    var firstAllowed = null, selectedAllowed = false;
    document.querySelectorAll('[data-tab]').forEach(function (btn) {
      var allowed = can(db, admin, tabPerms[btn.getAttribute('data-tab')]);
      btn.hidden = !allowed;
      if (allowed && !firstAllowed) firstAllowed = btn.getAttribute('data-tab');
      if (allowed && btn.getAttribute('aria-selected') === 'true') selectedAllowed = true;
    });
    if (!selectedAllowed && firstAllowed) switchTab(firstAllowed, db, admin);
  }
  function switchTab(name, db, admin) {
    document.querySelectorAll('[data-tab]').forEach(function (btn) {
      btn.setAttribute('aria-selected', String(btn.getAttribute('data-tab') === name));
    });
    document.querySelectorAll('[data-panel]').forEach(function (panel) {
      panel.hidden = panel.getAttribute('data-panel') !== name;
    });
  }
  function render() {
    var db = loadDb();
    var admin = renderAuth(db);
    if (!admin || admin.mustChange) return;
    renderOverview(db, admin);
    renderTenants(db, admin);
    renderUsers(db, admin);
    renderFlow(db, admin);
    if (window.DWWorkflow) window.DWWorkflow.renderAdmin({
      db: db, admin: admin, perms: permsOf(db, admin),
      save: function () { saveDb(db); }, rerender: render, notice: notice, roleName: roleName
    });
    renderAudit(db);
    applyTabPermissions(db, admin);
  }
  function init() {
    fillRoleSelects();
    $('setupForm').addEventListener('submit', onSetup);
    $('loginForm').addEventListener('submit', onLogin);
    $('changeForm').addEventListener('submit', onChange);
    $('logoutBtn').addEventListener('click', function () {
      sessionStorage.removeItem(SESSION_KEY); render(); notice('تم تسجيل خروج الأدمن.');
    });
    document.querySelectorAll('[data-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () { switchTab(btn.getAttribute('data-tab')); });
    });
    $('dashView').addEventListener('click', onDashClick);
    $('dashView').addEventListener('change', onDashChange);
    $('tenantSearch').addEventListener('input', render);
    $('userSearch').addEventListener('input', render);
    $('staffForm').addEventListener('submit', onStaff);
    $('seedBtn').addEventListener('click', function () {
      var db = loadDb(), admin = currentAdmin(db);
      if (admin && can(db, admin, 'tenants.manage')) seedAndShow(db, admin);
    });
    $('flowSeed').addEventListener('click', function () {
      var db = loadDb(), admin = currentAdmin(db);
      if (admin && can(db, admin, 'tenants.manage')) seedAndShow(db, admin);
    });
    $('flowTenant').addEventListener('change', function () {
      flow.tenantId = this.value; flow.analysis = null; flow.report = null; render();
    });
    $('flowGrant').addEventListener('click', function () {
      var db = loadDb(), admin = currentAdmin(db);
      if (!admin || !can(db, admin, 'users.manage')) return notice('لا تملك صلاحية إدارة المستخدمين.');
      var tenant = db.tenants[flow.tenantId], users = tenant ? tenantUsers(db, tenant.id) : [];
      if (!tenant || !users.length) return notice('لا مستخدم لهذه المنشأة بعد.');
      var roleKey = $('flowRole').value;
      users[0].roleKey = roleKey;
      users[0].role = roleKey === 'client' ? 'owner' : roleKey;
      users[0].permissions = (db.rolePermissions[roleKey] || []).slice();
      logAct(db, admin.displayName, 'منح ' + users[0].username + ' دور ' + roleName(roleKey) + ' وصلاحياته في ' + tenant.company);
      saveDb(db); render();
      notice('مُنح ' + users[0].username + ' دور ' + roleName(roleKey) + ' بصلاحياته. الخطوة التالية: ارفع ملفًا.');
    });
    $('flowFile').addEventListener('change', function () {
      if (this.files && this.files[0]) handleFlowFile(this.files[0]);
    });
    var drop = $('dropZone');
    ['dragenter', 'dragover'].forEach(function (e) {
      drop.addEventListener(e, function (ev) { ev.preventDefault(); drop.classList.add('over'); });
    });
    ['dragleave', 'drop'].forEach(function (e) {
      drop.addEventListener(e, function (ev) { ev.preventDefault(); drop.classList.remove('over'); });
    });
    drop.addEventListener('drop', function (ev) {
      var file = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
      if (file) handleFlowFile(file);
    });
    $('flowReport').addEventListener('click', issueReport);
    $('flowDownloadHtml').addEventListener('click', function () {
      if (flow.report) download('تقرير-العالم-الرقمي.html', flow.report.html, 'text/html;charset=utf-8');
    });
    $('flowDownloadCsv').addEventListener('click', function () {
      if (!flow.analysis) return;
      var rows = [['العمود', 'عدد القيم', 'المجموع', 'المتوسط', 'الأدنى', 'الأعلى']]
        .concat((flow.analysis.numeric || []).map(function (n) {
          return [n.column, n.count, n.sum, n.avg, n.min, n.max];
        }));
      if (rows.length === 1) rows.push([flow.analysis.name, '', flow.analysis.summary, '', '', '']);
      download('ملخص-التحليل.csv', '\ufeff' + rows.map(function (r) {
        return r.map(function (c) { return '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"'; }).join(',');
      }).join('\n'), 'text/csv;charset=utf-8');
    });
    $('flowDownloadJson').addEventListener('click', function () {
      if (!flow.analysis) return;
      var copy = Object.assign({}, flow.analysis); delete copy.previewImage;
      download('ملخص-التحليل.json', JSON.stringify(copy, null, 2), 'application/json');
    });
    $('modalClose').addEventListener('click', closeModal);
    $('modal').addEventListener('click', function (ev) {
      if (ev.target === $('modal')) closeModal();
      var save = ev.target.closest('#saveUserPerms'), clear = ev.target.closest('#clearUserPerms');
      if (!save && !clear) return;
      var btn = save || clear, db = loadDb(), admin = currentAdmin(db);
      if (!admin || !can(db, admin, 'users.manage')) return;
      var list = btn.getAttribute('data-kind') === 'admin' ? db.adminUsers : db.users;
      var user = list.filter(function (u) { return u.id === btn.getAttribute('data-id'); })[0];
      if (!user) return;
      if (save) {
        user.permissions = Array.prototype.map.call(
          document.querySelectorAll('[data-user-perm]:checked'),
          function (x) { return x.getAttribute('data-user-perm'); });
        logAct(db, admin.displayName, 'خصّص صلاحيات ' + user.username + ' (' + user.permissions.length + ' صلاحية)');
      } else {
        delete user.permissions;
        logAct(db, admin.displayName, 'أعاد ' + user.username + ' إلى صلاحيات دوره');
      }
      saveDb(db); closeModal(); render(); notice('حُفظت صلاحيات ' + user.username + '.');
    });
    render();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
