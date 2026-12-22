/* مساحة المنشأة — وضع تجريبي محلي: كل البيانات في localStorage على هذا الجهاز فقط،
   والدفع تجريبي لا يخصم مالًا، حتى ربط الخادم. كلمات المرور PBKDF2-SHA256 بملح عشوائي
   ولا تُحفظ كنص أبدًا. كل منشأة (tenant) معزولة: لا تظهر بيانات منشأة لأخرى. */
(function () {
  'use strict';

  var DB_KEY = 'dw_saas_v1';
  var SESSION_KEY = 'dw_saas_session';
  var PB_ITER = 210000;
  var SESSION_MS = 8 * 60 * 60 * 1000;
  var MAX_FAILED = 5;
  var LOCK_MS = 10 * 60 * 1000;

  var PLANS = [
    { id: 'free', name: 'تجربة مجانية', price: 0, priceLabel: '0 ر.س', periodLabel: 'تجربة', periodDays: 30,
      limits: { credits: 4, maint: 3, requests: 1 },
      desc: 'جرّب لوحة التحكم والتذكيرات وطلب دعم واحد دون دفع.' },
    { id: 'followup', name: 'متابعة شهرية', price: 790, priceLabel: '790 ر.س', periodLabel: '/ شهر', periodDays: 30,
      limits: { credits: 30, maint: 20, requests: 5 },
      desc: 'متابعة الانتهاءات الحكومية والتقارير الشهرية لمنشأة واحدة.' },
    { id: 'growth', name: 'النمو', price: 5990, priceLabel: 'من 5,990 ر.س', periodLabel: 'مرة واحدة', periodDays: 90,
      limits: { credits: 150, maint: 100, requests: 20 },
      desc: 'لوحات مؤشرات ونظام متابعة أوسع لفريقك وفروعك.' },
    { id: 'pro', name: 'المتكامل', price: null, priceLabel: 'بعرض سعر', periodLabel: 'حسب الاتفاق', periodDays: 30,
      limits: { credits: null, maint: null, requests: null },
      desc: 'حل متكامل بلا حدود استخدام، يُسعّر بعد فهم احتياج منشأتك.' }
  ];
  var USAGE_LABELS = { credits: 'رصيد التحليلات والتقارير', maint: 'طلبات الصيانة والمتابعة', requests: 'طلبات الخدمة' };
  var SUB_STATUS = { active: 'مفعّل', pending_payment: 'بانتظار الدفع', awaiting_quote: 'بانتظار عرض السعر', expired: 'منتهي' };
  var INV_STATUS = { due: 'مستحقة', paid: 'مدفوعة', awaiting_quote: 'بانتظار عرض السعر' };
  var DEFAULT_STAGES = ['التهيئة وجمع المتطلبات', 'التنفيذ', 'المراجعة والجودة', 'التسليم والمتابعة'];

  /* ---------- دوال نقية (قابلة للاختبار في Node) ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function planById(id) {
    for (var i = 0; i < PLANS.length; i++) if (PLANS[i].id === id) return PLANS[i];
    return PLANS[0];
  }
  function canUse(usage, limits, key) {
    if (!limits || limits[key] == null) return true;
    return (usage[key] || 0) < limits[key];
  }
  function daysUntil(dateStr, now) {
    var t = new Date(dateStr + 'T00:00:00').getTime();
    var n = new Date(now || Date.now()); n.setHours(0, 0, 0, 0);
    return Math.round((t - n.getTime()) / 86400000);
  }
  function progressOf(stages) {
    if (!stages || !stages.length) return 0;
    var done = stages.filter(function (s) { return s.done; }).length;
    return Math.round(done / stages.length * 100);
  }
  function firstInvoice(plan, now, seq) {
    var base = { id: 'inv_' + seq, number: 'INV-' + seq, planId: plan.id,
      description: 'اشتراك باقة «' + plan.name + '» — ' + plan.periodLabel,
      issuedAt: now, dueAt: now, paidAt: null };
    if (plan.id === 'free') { base.amount = 0; base.status = 'paid'; base.paidAt = now; }
    else if (plan.price == null) { base.amount = null; base.status = 'awaiting_quote'; }
    else { base.amount = plan.price; base.status = 'due'; }
    return base;
  }
  function initialSubscription(plan, now) {
    if (plan.id === 'free') return { status: 'active', periodStart: now, periodEnd: now + plan.periodDays * 86400000 };
    if (plan.price == null) return { status: 'awaiting_quote', periodStart: null, periodEnd: null };
    return { status: 'pending_payment', periodStart: null, periodEnd: null };
  }
  /* تأكيد دفع تجريبي: يعلّم الفاتورة مدفوعة ويفعّل الاشتراك ويمدّ الفترة */
  function applyDemoPayment(tenant, invoiceId, now) {
    var inv = null;
    tenant.invoices.forEach(function (i) { if (i.id === invoiceId) inv = i; });
    if (!inv || inv.status !== 'due') return false;
    inv.status = 'paid'; inv.paidAt = now;
    var plan = planById(tenant.planId);
    var from = Math.max(now, tenant.subscription.periodEnd || 0);
    tenant.subscription.status = 'active';
    if (!tenant.subscription.periodStart) tenant.subscription.periodStart = now;
    tenant.subscription.periodEnd = from + plan.periodDays * 86400000;
    return true;
  }
  function money(n) { return n == null ? 'بعرض سعر' : Number(n).toLocaleString('ar-SA') + ' ر.س'; }
  function fmtDate(ts) {
    if (!ts) return '—';
    return new Date(ts).toLocaleDateString('ar-SA', { year: 'numeric', month: '2-digit', day: '2-digit' });
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { PLANS: PLANS, esc: esc, planById: planById, canUse: canUse, daysUntil: daysUntil,
      progressOf: progressOf, firstInvoice: firstInvoice, initialSubscription: initialSubscription,
      applyDemoPayment: applyDemoPayment, money: money };
  }
  if (typeof document === 'undefined') return;

  /* ---------- التخزين ---------- */
  function loadDb() {
    try {
      var raw = localStorage.getItem(DB_KEY);
      if (raw) { var d = JSON.parse(raw); if (d && d.tenants && Array.isArray(d.users)) return d; }
    } catch (e) { /* بيانات تالفة: نبدأ من جديد */ }
    return { tenants: {}, users: [], seq: 1000 };
  }
  function saveDb(db) { localStorage.setItem(DB_KEY, JSON.stringify(db)); }
  function uid(prefix) {
    var a = new Uint8Array(8); crypto.getRandomValues(a);
    return prefix + '_' + Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }

  /* ---------- كلمات المرور: PBKDF2-SHA256 بملح عشوائي ---------- */
  function hex(bytes) {
    return Array.prototype.map.call(bytes, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  function unhex(h) {
    var a = new Uint8Array(h.length / 2);
    for (var i = 0; i < a.length; i++) a[i] = parseInt(h.substr(i * 2, 2), 16);
    return a;
  }
  function hashPassword(password, saltHex, iterations) {
    var enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits'])
      .then(function (key) {
        return crypto.subtle.deriveBits(
          { name: 'PBKDF2', hash: 'SHA-256', salt: unhex(saltHex), iterations: iterations }, key, 256);
      })
      .then(function (bits) { return hex(new Uint8Array(bits)); });
  }
  function newSalt() { var a = new Uint8Array(16); crypto.getRandomValues(a); return hex(a); }
  function safeEqual(a, b) {
    if (a.length !== b.length) return false;
    var diff = 0;
    for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  }

  /* ---------- الجلسة: 8 ساعات ---------- */
  function startSession(user) {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(
      { userId: user.id, tenantId: user.tenantId, expiresAt: Date.now() + SESSION_MS }));
  }
  function currentSession(db) {
    try {
      var s = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
      if (!s || s.expiresAt < Date.now()) { sessionStorage.removeItem(SESSION_KEY); return null; }
      var user = db.users.filter(function (u) { return u.id === s.userId && u.tenantId === s.tenantId; })[0];
      if (!user || !db.tenants[s.tenantId]) { sessionStorage.removeItem(SESSION_KEY); return null; }
      return { user: user, tenant: db.tenants[s.tenantId] };
    } catch (e) { return null; }
  }
  function endSession() { sessionStorage.removeItem(SESSION_KEY); }

  /* ---------- واجهة ---------- */
  var $ = function (id) { return document.getElementById(id); };
  var noticeTimer = null;
  function notice(msg) {
    var el = $('notice'); el.textContent = msg; el.hidden = false;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(function () { el.hidden = true; }, 6000);
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function showError(id, msg) { var el = $(id); el.textContent = msg; el.hidden = !msg; }

  function renderPlanChoices() {
    $('planChoices').innerHTML = PLANS.map(function (p, i) {
      var lim = ['credits', 'maint', 'requests'].map(function (k) {
        return USAGE_LABELS[k] + ': ' + (p.limits[k] == null ? 'بلا حد' : p.limits[k]);
      }).join(' · ');
      return '<label class="plan"><input type="radio" name="plan" value="' + p.id + '"' + (i === 0 ? ' checked' : '') + '>' +
        '<b>' + esc(p.name) + '</b><span class="price">' + esc(p.priceLabel) + ' <small>' + esc(p.periodLabel) + '</small></span>' +
        '<small>' + esc(p.desc) + '</small><small>' + esc(lim) + '</small></label>';
    }).join('');
  }

  function switchTab(which) {
    var login = which === 'login';
    $('loginForm').hidden = !login;
    $('registerForm').hidden = login;
    $('tabLogin').setAttribute('aria-selected', String(login));
    $('tabRegister').setAttribute('aria-selected', String(!login));
  }

  /* ---------- التسجيل ---------- */
  function onRegister(ev) {
    ev.preventDefault();
    showError('registerError', '');
    var f = new FormData(ev.target);
    var get = function (k) { return String(f.get(k) || '').trim(); };
    var company = get('company'), ownerName = get('ownerName'), contact = get('contact'),
      city = get('city'), activity = get('activity'), username = get('username').toLowerCase(),
      password = String(f.get('password') || ''), password2 = String(f.get('password2') || ''),
      plan = planById(get('plan'));
    if (!company || !ownerName || !contact || !city || !activity) return showError('registerError', 'أكمل كل الحقول المطلوبة.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) && !/^\+?[0-9\s\-]{9,15}$/.test(contact))
      return showError('registerError', 'أدخل جوالًا صحيحًا أو بريدًا إلكترونيًا صحيحًا.');
    if (!/^[a-z0-9._\-]{3,30}$/.test(username))
      return showError('registerError', 'اسم المستخدم: 3 أحرف على الأقل، حروف لاتينية وأرقام و . _ - فقط.');
    if (password.length < 8) return showError('registerError', 'كلمة المرور 8 أحرف على الأقل.');
    if (password !== password2) return showError('registerError', 'كلمتا المرور غير متطابقتين.');

    var db = loadDb();
    if (db.users.some(function (u) { return u.username === username; }))
      return showError('registerError', 'اسم المستخدم مستخدم من قبل، اختر اسمًا آخر.');

    var salt = newSalt();
    hashPassword(password, salt, PB_ITER).then(function (hash) {
      var now = Date.now();
      db.seq = (db.seq || 1000) + 1;
      var tenant = {
        id: uid('t'), company: company, ownerName: ownerName, contact: contact, city: city,
        activity: activity, planId: plan.id, createdAt: now,
        subscription: initialSubscription(plan, now),
        usage: { credits: 0, maint: 0, requests: 0 },
        invoices: [firstInvoice(plan, now, db.seq)],
        tickets: [], reminders: [], projects: []
      };
      var user = { id: uid('u'), tenantId: tenant.id, username: username, displayName: ownerName,
        role: 'owner', salt: salt, hash: hash, iterations: PB_ITER, failed: 0, lockedUntil: 0, createdAt: now };
      db.tenants[tenant.id] = tenant;
      db.users.push(user);
      saveDb(db);
      startSession(user);
      ev.target.reset(); renderPlanChoices();
      render();
      notice(plan.id === 'free'
        ? 'تم إنشاء مساحة منشأتك وتفعيل التجربة المجانية مباشرة. أهلًا بك في العالم الرقمي.'
        : plan.price == null
          ? 'تم إنشاء مساحة منشأتك. اشتراكك بانتظار عرض السعر، وسنتواصل معك على بياناتك المسجلة.'
          : 'تم إنشاء مساحة منشأتك. اشتراكك بانتظار الدفع — أكّد الدفع التجريبي من قسم الفواتير لتفعيله.');
    }).catch(function () { showError('registerError', 'تعذّر إنشاء الحساب في هذا المتصفح، جرّب متصفحًا حديثًا.'); });
  }

  /* ---------- الدخول والخروج ---------- */
  function onLogin(ev) {
    ev.preventDefault();
    showError('loginError', '');
    var f = new FormData(ev.target);
    var username = String(f.get('username') || '').trim().toLowerCase();
    var password = String(f.get('password') || '');
    var db = loadDb();
    var user = db.users.filter(function (u) { return u.username === username; })[0];
    if (!user) return showError('loginError', 'اسم المستخدم أو كلمة المرور غير صحيحة.');
    var now = Date.now();
    if (user.lockedUntil && user.lockedUntil > now) {
      var mins = Math.ceil((user.lockedUntil - now) / 60000);
      return showError('loginError', 'الحساب مقفل مؤقتًا بعد محاولات خاطئة متكررة. حاول بعد ' + mins + ' دقيقة تقريبًا.');
    }
    hashPassword(password, user.salt, user.iterations || PB_ITER).then(function (hash) {
      if (safeEqual(hash, user.hash)) {
        user.failed = 0; user.lockedUntil = 0; saveDb(db);
        startSession(user);
        ev.target.reset();
        render();
        notice('أهلًا بعودتك، ' + user.displayName + '.');
      } else {
        user.failed = (user.failed || 0) + 1;
        if (user.failed >= MAX_FAILED) { user.lockedUntil = Date.now() + LOCK_MS; user.failed = 0; }
        saveDb(db);
        showError('loginError', user.lockedUntil > Date.now()
          ? 'محاولات خاطئة متكررة: قُفل الحساب 10 دقائق حمايةً له.'
          : 'اسم المستخدم أو كلمة المرور غير صحيحة.');
      }
    }).catch(function () { showError('loginError', 'تعذّر التحقق في هذا المتصفح، جرّب متصفحًا حديثًا.'); });
  }

  /* ---------- لوحة التحكم ---------- */
  function badge(status, map) {
    var cls = status === 'active' || status === 'paid' ? '' :
      status === 'due' || status === 'pending_payment' || status === 'awaiting_quote' ? ' warn' :
      status === 'expired' ? ' bad' : ' muted';
    return '<span class="badge' + cls + '">' + esc(map[status] || status) + '</span>';
  }

  function render() {
    var db = loadDb();
    var sess = currentSession(db);
    $('authView').hidden = !!sess;
    $('dashView').hidden = !sess;
    $('logoutBtn').hidden = !sess;
    $('who').hidden = !sess;
    if (!sess) return;
    var t = sess.tenant, plan = planById(t.planId);
    $('who').textContent = sess.user.displayName + ' — مالك الحساب';
    $('dashCompany').textContent = t.company;
    $('dashMeta').textContent = t.activity + ' · ' + t.city + ' · المسؤول: ' + t.ownerName + ' · ' + t.contact;

    var dueInvoices = t.invoices.filter(function (i) { return i.status === 'due'; });
    var dueTotal = dueInvoices.reduce(function (s, i) { return s + (i.amount || 0); }, 0);
    var nearReminders = t.reminders.filter(function (r) { return daysUntil(r.date) <= (r.alertDays || 0); });
    var openTickets = t.tickets.filter(function (x) { return x.status !== 'مغلق'; });
    $('kpis').innerHTML =
      kpi('حالة الاشتراك', SUB_STATUS[t.subscription.status] || t.subscription.status,
        t.subscription.periodEnd ? 'حتى ' + fmtDate(t.subscription.periodEnd) : 'لم تبدأ الفترة بعد',
        t.subscription.status !== 'active') +
      kpi('الباقة الحالية', plan.name, plan.priceLabel + ' ' + plan.periodLabel, false) +
      kpi('فواتير مستحقة', String(dueInvoices.length),
        dueInvoices.length ? 'بإجمالي ' + money(dueTotal) : 'لا مستحقات عليك', dueInvoices.length > 0) +
      kpi('تذكيرات قريبة', String(nearReminders.length),
        nearReminders.length ? 'داخل مدة التنبيه أو متأخرة' : 'لا انتهاءات قريبة', nearReminders.length > 0) +
      kpi('طلبات مفتوحة', String(openTickets.length),
        openTickets.length ? 'قيد المتابعة مع فريقنا' : 'لا طلبات مفتوحة', false);

    $('subscriptionBox').innerHTML =
      '<dl class="kv">' +
      '<dt>الباقة</dt><dd>' + esc(plan.name) + ' — ' + esc(plan.priceLabel) + ' ' + esc(plan.periodLabel) + '</dd>' +
      '<dt>حالة الاشتراك</dt><dd>' + badge(t.subscription.status, SUB_STATUS) + '</dd>' +
      '<dt>بداية الفترة</dt><dd>' + fmtDate(t.subscription.periodStart) + '</dd>' +
      '<dt>نهاية الفترة</dt><dd>' + fmtDate(t.subscription.periodEnd) + '</dd></dl>' +
      (t.subscription.status === 'pending_payment'
        ? '<p class="empty">اشتراكك بانتظار الدفع. أكّد الدفع التجريبي من الفاتورة المستحقة لتفعيله وبدء الفترة.</p>' : '') +
      (t.subscription.status === 'awaiting_quote'
        ? '<p class="empty">باقة المتكامل تُسعّر بعرض سعر خاص بمنشأتك، وسنتواصل معك على بياناتك المسجلة.</p>' : '');

    $('usageBox').innerHTML = ['credits', 'maint', 'requests'].map(function (k) {
      var limit = plan.limits[k], used = t.usage[k] || 0;
      var pct = limit == null ? 0 : Math.min(100, Math.round(used / limit * 100));
      var full = limit != null && used >= limit;
      return '<div class="usage-row"><div class="usage-head"><b>' + esc(USAGE_LABELS[k]) + '</b>' +
        '<span>المستهلك ' + used + ' من ' + (limit == null ? 'بلا حد' : limit) +
        (limit == null ? '' : ' · المتبقي ' + Math.max(0, limit - used)) + '</span></div>' +
        (limit == null ? '' : '<div class="bar' + (full ? ' full' : '') + '"><i style="width:' + pct + '%"></i></div>') +
        '<button type="button" class="btn btn-dark btn-sm" data-action="use" data-key="' + k + '"' +
        (full ? ' disabled' : '') + '>' + (full ? 'بلغت حد الباقة' : 'تجربة استخدام (+1)') + '</button></div>';
    }).join('');

    $('invoicesBox').innerHTML = t.invoices.length ? t.invoices.slice().reverse().map(function (inv) {
      return '<div class="item"><div class="item-head"><b>' + esc(inv.number) + ' — ' + esc(money(inv.amount)) + '</b>' +
        badge(inv.status, INV_STATUS) + '</div>' +
        '<small>' + esc(inv.description) + '<br>صدرت: ' + fmtDate(inv.issuedAt) +
        (inv.paidAt ? ' · دُفعت: ' + fmtDate(inv.paidAt) : '') + '</small>' +
        (inv.status === 'due'
          ? '<div class="actions"><button type="button" class="btn btn-green btn-sm" data-action="pay" data-id="' + esc(inv.id) +
            '">تأكيد دفع تجريبي</button><small>دفع تجريبي لا يخصم مالًا</small></div>' : '') +
        (inv.status === 'awaiting_quote'
          ? '<p>سنرسل عرض السعر بعد مراجعة احتياج منشأتك، ولا دفع قبل اعتمادك العرض.</p>' : '') +
        '</div>';
    }).join('') : '<p class="empty">لا فواتير بعد.</p>';

    $('ticketsBox').innerHTML = t.tickets.length ? t.tickets.slice().reverse().map(function (x) {
      var thread = (x.messages || []).map(function (m) {
        return '<div><b>' + esc(m.from) + '</b><small>' + fmtDate(m.at) + '</small>' + esc(m.text) + '</div>';
      }).join('');
      return '<div class="item"><div class="item-head"><b>' + esc(x.title) + '</b>' +
        '<span class="badge' + (x.status === 'مغلق' ? ' muted' : x.priority === 'عاجلة' ? ' bad' : '') + '">' + esc(x.status) + '</span></div>' +
        '<small>' + esc(x.type) + ' · أولوية ' + esc(x.priority) + ' · ' + fmtDate(x.createdAt) + '</small>' +
        (x.details ? '<p>' + esc(x.details) + '</p>' : '') +
        (thread ? '<div class="thread">' + thread + '</div>' : '') +
        '<div class="actions"><label>الحالة <select class="status-select" data-action-change="ticket-status" data-id="' + esc(x.id) + '">' +
        ['مفتوح', 'قيد المعالجة', 'بانتظار رد المنشأة', 'مغلق'].map(function (s) {
          return '<option' + (s === x.status ? ' selected' : '') + '>' + s + '</option>';
        }).join('') + '</select></label></div>' +
        '<form class="reply-form" data-reply="' + esc(x.id) + '">' +
        '<input name="text" required maxlength="1000" placeholder="رد أو متابعة من المنشأة...">' +
        '<button type="submit" class="btn btn-dark btn-sm">إرسال الرد</button></form></div>';
    }).join('') : '<p class="empty">لا طلبات دعم بعد. أنشئ أول طلب من النموذج أعلاه.</p>';

    var sorted = t.reminders.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    $('remindersBox').innerHTML = sorted.length ? sorted.map(function (r) {
      var d = daysUntil(r.date);
      var label = d < 0 ? 'متأخر منذ ' + Math.abs(d) + ' يوم' : d === 0 ? 'ينتهي اليوم' : 'متبقٍ ' + d + ' يوم';
      var cls = d < 0 ? ' bad' : d <= (r.alertDays || 0) ? ' warn' : '';
      return '<div class="item"><div class="item-head"><b>' + esc(r.title) + '</b>' +
        '<span class="badge' + cls + '">' + esc(label) + '</span></div>' +
        '<small>' + esc(r.entity) + ' · ' + esc(r.type) + ' · الانتهاء: ' + esc(r.date) +
        ' · التنبيه قبل ' + (r.alertDays || 0) + ' يوم</small>' +
        '<div class="actions"><button type="button" class="btn btn-dark btn-sm" data-action="del-reminder" data-id="' +
        esc(r.id) + '">حذف التذكير</button></div></div>';
    }).join('') : '<p class="empty">لا تذكيرات بعد. أضف انتهاءات التراخيص والإقامات والعقود حتى لا يفوتك تجديد.</p>';

    $('projectsBox').innerHTML = t.projects.length ? t.projects.slice().reverse().map(function (p) {
      var pct = progressOf(p.stages);
      return '<div class="item"><div class="item-head"><b>' + esc(p.title) + '</b>' +
        '<span class="badge' + (pct === 100 ? '' : ' muted') + '">' + (pct === 100 ? 'مكتمل' : 'قيد التنفيذ') + '</span></div>' +
        '<small>أُنشئ: ' + fmtDate(p.createdAt) + '</small>' +
        '<ul class="stages">' + p.stages.map(function (s, i) {
          return '<li class="' + (s.done ? 'done' : '') + '"><button type="button" data-action="stage" data-id="' +
            esc(p.id) + '" data-index="' + i + '">' + (s.done ? '✓ منجزة' : 'تعليم منجزة') + '</button>' +
            '<span>' + esc(s.title) + '</span></li>';
        }).join('') + '</ul>' +
        '<div class="progress-line"><div class="bar"><i style="width:' + pct + '%"></i></div><b>' + pct + '%</b></div></div>';
    }).join('') : '<p class="empty">لا مشاريع بعد. أنشئ مشروعًا وستُبنى مراحله الافتراضية تلقائيًا.</p>';
  }
  function kpi(label, val, note, warn) {
    return '<div class="kpi' + (warn ? ' warn' : '') + '"><small>' + esc(label) + '</small>' +
      '<div class="val">' + esc(val) + '</div><span class="note">' + esc(note) + '</span></div>';
  }

  /* تعديل بيانات المنشأة الحالية فقط ثم إعادة الرسم */
  function mutate(fn, msg) {
    var db = loadDb(), sess = currentSession(db);
    if (!sess) { render(); return; }
    fn(sess.tenant, db);
    saveDb(db); render();
    if (msg) notice(msg);
  }

  function onDashClick(ev) {
    var btn = ev.target.closest('[data-action]');
    if (!btn || btn.disabled) return;
    var action = btn.getAttribute('data-action'), id = btn.getAttribute('data-id');
    if (action === 'use') {
      var key = btn.getAttribute('data-key');
      mutate(function (t) {
        var plan = planById(t.planId);
        if (!canUse(t.usage, plan.limits, key)) return;
        t.usage[key] = (t.usage[key] || 0) + 1;
      }, 'تم خصم وحدة من ' + USAGE_LABELS[key] + ' (تجربة استخدام).');
    } else if (action === 'pay') {
      var ok = false;
      mutate(function (t) { ok = applyDemoPayment(t, id, Date.now()); },
        null);
      if (ok) notice('تم تأكيد الدفع التجريبي: الفاتورة مدفوعة والاشتراك مفعّل ومُدّت فترته. لم يُخصم أي مال.');
    } else if (action === 'del-reminder') {
      mutate(function (t) { t.reminders = t.reminders.filter(function (r) { return r.id !== id; }); }, 'حُذف التذكير.');
    } else if (action === 'stage') {
      var idx = Number(btn.getAttribute('data-index'));
      mutate(function (t) {
        var p = t.projects.filter(function (x) { return x.id === id; })[0];
        if (p && p.stages[idx]) p.stages[idx].done = !p.stages[idx].done;
      });
    }
  }

  function init() {
    renderPlanChoices();
    switchTab('login');
    $('tabLogin').addEventListener('click', function () { switchTab('login'); });
    $('tabRegister').addEventListener('click', function () { switchTab('register'); });
    document.querySelectorAll('[data-goto]').forEach(function (b) {
      b.addEventListener('click', function () { switchTab(b.getAttribute('data-goto')); });
    });
    $('loginForm').addEventListener('submit', onLogin);
    $('registerForm').addEventListener('submit', onRegister);
    $('logoutBtn').addEventListener('click', function () {
      endSession(); render(); switchTab('login');
      notice('تم تسجيل الخروج. بيانات منشأتك محفوظة على هذا الجهاز، وادخل بحساب آخر للتبديل بين المنشآت.');
    });
    $('dashView').addEventListener('click', onDashClick);
    $('dashView').addEventListener('change', function (ev) {
      var sel = ev.target.closest('[data-action-change="ticket-status"]');
      if (!sel) return;
      mutate(function (t) {
        var x = t.tickets.filter(function (y) { return y.id === sel.getAttribute('data-id'); })[0];
        if (x) x.status = sel.value;
      }, 'حُدّثت حالة الطلب.');
    });
    $('dashView').addEventListener('submit', function (ev) {
      var form = ev.target.closest('[data-reply]');
      if (!form) return;
      ev.preventDefault();
      var text = String(new FormData(form).get('text') || '').trim();
      if (!text) return;
      mutate(function (t) {
        var x = t.tickets.filter(function (y) { return y.id === form.getAttribute('data-reply'); })[0];
        if (x) x.messages.push({ from: 'المنشأة', text: text, at: Date.now() });
      }, 'أُرسل ردّك على الطلب.');
    });
    $('ticketForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var f = new FormData(ev.target), get = function (k) { return String(f.get(k) || '').trim(); };
      if (!get('title')) return;
      mutate(function (t) {
        t.tickets.push({ id: uid('tk'), title: get('title'), type: get('type'), priority: get('priority'),
          details: get('details'), status: 'مفتوح', createdAt: Date.now(), messages: [] });
      }, 'أُنشئ طلب الدعم وحالته «مفتوح».');
      ev.target.reset();
    });
    $('reminderForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var f = new FormData(ev.target), get = function (k) { return String(f.get(k) || '').trim(); };
      if (!get('title') || !get('date')) return;
      mutate(function (t) {
        t.reminders.push({ id: uid('rm'), entity: get('entity'), type: get('type'), title: get('title'),
          date: get('date'), alertDays: Math.max(0, Math.min(365, Number(get('alertDays')) || 0)),
          createdAt: Date.now() });
      }, 'أُضيف تذكير الانتهاء.');
      ev.target.reset();
      ev.target.querySelector('[name="alertDays"]').value = 14;
    });
    $('projectForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var title = String(new FormData(ev.target).get('title') || '').trim();
      if (!title) return;
      mutate(function (t) {
        t.projects.push({ id: uid('pr'), title: title, createdAt: Date.now(),
          stages: DEFAULT_STAGES.map(function (s) { return { title: s, done: false }; }) });
      }, 'أُنشئ المشروع بمراحله الافتراضية.');
      ev.target.reset();
    });
    render();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
