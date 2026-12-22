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
      fileLimits: { maxFileMB: 5, maxFiles: 10 },
      desc: 'جرّب لوحة التحكم والتذكيرات وطلب دعم واحد دون دفع.' },
    { id: 'followup', name: 'متابعة شهرية', price: 790, priceLabel: '790 ر.س', periodLabel: '/ شهر', periodDays: 30,
      limits: { credits: 30, maint: 20, requests: 5 },
      fileLimits: { maxFileMB: 25, maxFiles: 50 },
      desc: 'متابعة الانتهاءات الحكومية والتقارير الشهرية لمنشأة واحدة.' },
    { id: 'growth', name: 'النمو', price: 5990, priceLabel: 'من 5,990 ر.س', periodLabel: 'مرة واحدة', periodDays: 90,
      limits: { credits: 150, maint: 100, requests: 20 },
      fileLimits: { maxFileMB: 100, maxFiles: 200 },
      desc: 'لوحات مؤشرات ونظام متابعة أوسع لفريقك وفروعك.' },
    { id: 'pro', name: 'المتكامل', price: null, priceLabel: 'بعرض سعر', periodLabel: 'حسب الاتفاق', periodDays: 30,
      limits: { credits: null, maint: null, requests: null },
      fileLimits: { maxFileMB: 250, maxFiles: null },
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

  /* ---------- ملفات المشروع: تصنيف وتوقيع وفهرس ZIP (دوال نقية) ---------- */
  var FILE_CATEGORIES = {
    spreadsheet: 'جداول بيانات', image: 'صور', powerbi: 'Power BI', tableau: 'Tableau',
    pdf: 'PDF', presentation: 'عروض تقديمية', document: 'مستندات', archive: 'أرشيف مضغوط', data: 'بيانات'
  };
  var FILE_KINDS = {
    xlsx: 'spreadsheet', xls: 'spreadsheet', csv: 'spreadsheet',
    png: 'image', jpg: 'image', jpeg: 'image', webp: 'image', gif: 'image',
    pbix: 'powerbi', pbit: 'powerbi',
    twbx: 'tableau', twb: 'tableau', hyper: 'tableau',
    pdf: 'pdf', pptx: 'presentation', ppt: 'presentation',
    docx: 'document', doc: 'document', zip: 'archive', json: 'data', parquet: 'data'
  };
  /* امتدادات تنفيذية/سكربت: تُرفض نهائيةً أو وسيطةً (file.xlsx.exe وfile.exe.xlsx) */
  var DANGEROUS_EXTS = ['exe', 'bat', 'cmd', 'sh', 'js', 'mjs', 'html', 'htm', 'php', 'jar', 'msi',
    'dll', 'com', 'scr', 'ps1', 'vbs', 'wsf', 'hta', 'apk', 'dmg', 'iso', 'reg', 'lnk'];

  function classifyFile(name) {
    var base = String(name == null ? '' : name).split(/[\\/]/).pop().trim();
    if (!base) return { ok: false, reason: 'اسم الملف فارغ.' };
    var parts = base.split('.');
    if (parts.length < 2 || !parts[parts.length - 1])
      return { ok: false, reason: 'الملف «' + base + '» بلا امتداد، ولا يمكن التحقق من نوعه.' };
    var ext = parts[parts.length - 1].toLowerCase();
    if (ext === 'svg')
      return { ok: false, reason: 'ملفات SVG مرفوضة لأنها قد تحمل سكربتات (خطر XSS). حوّل الصورة إلى PNG أو JPG وارفعها.' };
    if (DANGEROUS_EXTS.indexOf(ext) !== -1)
      return { ok: false, reason: 'الملف «' + base + '» تنفيذي أو سكربت (.' + ext + ') ومرفوض لأسباب أمنية.' };
    for (var i = 1; i < parts.length - 1; i++) {
      var mid = parts[i].toLowerCase();
      if (DANGEROUS_EXTS.indexOf(mid) !== -1 || mid === 'svg')
        return { ok: false, reason: 'الملف «' + base + '» يحمل امتدادًا وسيطًا خطِرًا (.' + mid + ') ومرفوض لأسباب أمنية.' };
    }
    var category = FILE_KINDS[ext];
    if (!category)
      return { ok: false, reason: 'نوع الملف (.' + ext + ') غير مدعوم. الأنواع المدعومة: Excel وCSV وصور وPower BI وTableau وPDF وPowerPoint وWord وZIP وJSON وParquet.' };
    return { ok: true, name: base, ext: ext, kind: ext, category: category, categoryLabel: FILE_CATEGORIES[category] };
  }

  function bytesOf(input) {
    if (!input) return new Uint8Array(0);
    if (typeof Uint8Array !== 'undefined' && input instanceof Uint8Array) return input;
    if (typeof ArrayBuffer !== 'undefined' && input instanceof ArrayBuffer) return new Uint8Array(input);
    return Uint8Array.from(input);
  }
  function hasPrefix(b, sig, offset) {
    offset = offset || 0;
    if (b.length < offset + sig.length) return false;
    for (var i = 0; i < sig.length; i++) if (b[offset + i] !== sig[i]) return false;
    return true;
  }
  function ascii(b, start, len) {
    var s = '';
    for (var i = start; i < Math.min(b.length, start + len); i++) s += String.fromCharCode(b[i]);
    return s;
  }
  /* التحقق من التوقيع الثنائي (magic bytes) بما يطابق الامتداد المعلن */
  function validateMagic(kind, bytes) {
    var b = bytesOf(bytes), k = String(kind || '').toLowerCase();
    function bad(what) {
      return { ok: false, reason: 'محتوى الملف لا يطابق امتداده (.' + k + '): التوقيع الثنائي ليس ' + what +
        '. قد يكون الملف تالفًا أو أُعيدت تسميته، فتم رفضه.' };
    }
    if (!b.length) return { ok: false, reason: 'الملف فارغ (0 بايت) ولا يمكن رفعه.' };
    var ZIP_KINDS = ['xlsx', 'pbix', 'pbit', 'twbx', 'pptx', 'docx', 'zip'];
    if (ZIP_KINDS.indexOf(k) !== -1) {
      var pk = b[0] === 0x50 && b[1] === 0x4b &&
        ((b[2] === 3 && b[3] === 4) || (b[2] === 5 && b[3] === 6) || (b[2] === 7 && b[3] === 8));
      return pk ? { ok: true } : bad('أرشيف ZIP ‏(PK)');
    }
    if (k === 'xls' || k === 'ppt' || k === 'doc')
      return hasPrefix(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]) ? { ok: true } : bad('مستند OLE قديم');
    if (k === 'png')
      return hasPrefix(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) ? { ok: true } : bad('صورة PNG');
    if (k === 'jpg' || k === 'jpeg')
      return hasPrefix(b, [0xff, 0xd8, 0xff]) ? { ok: true } : bad('صورة JPEG');
    if (k === 'gif')
      return (ascii(b, 0, 6) === 'GIF87a' || ascii(b, 0, 6) === 'GIF89a') ? { ok: true } : bad('صورة GIF');
    if (k === 'webp')
      return (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') ? { ok: true } : bad('صورة WebP ‏(RIFF/WEBP)');
    if (k === 'pdf')
      return ascii(b, 0, 5) === '%PDF-' ? { ok: true } : bad('مستند PDF ‏(%PDF)');
    if (k === 'parquet')
      return ascii(b, 0, 4) === 'PAR1' ? { ok: true } : bad('ملف Parquet ‏(PAR1)');
    if (k === 'json') {
      var j = 0;
      if (hasPrefix(b, [0xef, 0xbb, 0xbf])) j = 3;
      while (j < b.length && (b[j] === 32 || b[j] === 9 || b[j] === 10 || b[j] === 13)) j++;
      return (b[j] === 0x7b || b[j] === 0x5b) ? { ok: true } : bad('JSON يبدأ بـ { أو [');
    }
    if (k === 'csv' || k === 'twb') {
      for (var i = 0; i < b.length; i++) if (b[i] === 0) return bad('نصًا سليمًا (وُجدت بايتات NUL)');
      return { ok: true };
    }
    if (k === 'hyper') return { ok: true }; /* لا توقيع عام موثّق؛ يُقبل بالامتداد والتحليل خادمي */
    return { ok: false, reason: 'نوع الملف (.' + k + ') غير مدعوم.' };
  }

  /* قراءة فهرس ZIP يدويًا: End of Central Directory ثم Central Directory.
     يعيد [{name, size, compressedSize}] أو [] إن لم يكن أرشيفًا صالحًا. لا يفكّ أي ضغط ولا ينفّذ شيئًا. */
  function parseZipIndex(buffer) {
    var b = bytesOf(buffer), len = b.length;
    if (len < 22) return [];
    var view = new DataView(b.buffer, b.byteOffset, b.byteLength);
    var eocd = -1, scanFrom = Math.max(0, len - 65557);
    for (var i = len - 22; i >= scanFrom; i--) {
      if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd === -1) return [];
    var total = view.getUint16(eocd + 10, true);
    var cdOffset = view.getUint32(eocd + 16, true);
    if (cdOffset >= len) return [];
    var entries = [], pos = cdOffset, guard = 0;
    var decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8', { fatal: false }) : null;
    while (pos + 46 <= len && guard < 10000 && (total === 0xffff || entries.length < total)) {
      guard++;
      if (view.getUint32(pos, true) !== 0x02014b50) break;
      var compSize = view.getUint32(pos + 20, true);
      var size = view.getUint32(pos + 24, true);
      var nameLen = view.getUint16(pos + 28, true);
      var extraLen = view.getUint16(pos + 30, true);
      var commentLen = view.getUint16(pos + 32, true);
      var nameStart = pos + 46;
      if (nameStart + nameLen > len) break;
      var nameBytes = b.subarray(nameStart, nameStart + nameLen);
      var name = decoder ? decoder.decode(nameBytes) : ascii(nameBytes, 0, nameBytes.length);
      entries.push({ name: name, size: size, compressedSize: compSize });
      pos = nameStart + nameLen + extraLen + commentLen;
    }
    return entries;
  }

  function formatBytes(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' بايت';
    var units = ['KB', 'MB', 'GB'], v = n, u = -1;
    while (v >= 1024 && u < units.length - 1) { v /= 1024; u++; }
    return (v >= 100 ? Math.round(v) : Math.round(v * 10) / 10) + ' ' + units[u];
  }
  /* تقليص مجموعة بيانات الداشبورد عند الحاجة حتى لا تنفجر localStorage:
     تنصيف الصفوف تدريجيًا ثم اقتطاع النصوص، مع إبقاء العناوين دائمًا. */
  function capDataset(dataset, maxChars) {
    if (!dataset || !dataset.headers) return dataset || null;
    var ds = { headers: dataset.headers.slice(0, 16), rows: (dataset.rows || []).slice(0, 300) };
    maxChars = maxChars || 240000;
    while (ds.rows.length > 20 && JSON.stringify(ds).length > maxChars)
      ds.rows = ds.rows.slice(0, Math.max(20, Math.floor(ds.rows.length / 2)));
    if (JSON.stringify(ds).length > maxChars)
      ds.rows = ds.rows.map(function (r) {
        return r.map(function (v) { return typeof v === 'string' ? v.slice(0, 40) : v; });
      });
    if (JSON.stringify(ds).length > maxChars) ds.rows = ds.rows.slice(0, 20);
    return ds;
  }
  function fileLimitsLabel(plan) {
    var fl = (plan && plan.fileLimits) || { maxFileMB: 5, maxFiles: 10 };
    return 'حتى ' + fl.maxFileMB + 'MB للملف الواحد · ' +
      (fl.maxFiles == null ? 'عدد ملفات بلا حد (يُحفظ ملخص فقط، فانتبه لسعة المتصفح)' : 'حتى ' + fl.maxFiles + ' ملفًا');
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { PLANS: PLANS, esc: esc, planById: planById, canUse: canUse, daysUntil: daysUntil,
      progressOf: progressOf, firstInvoice: firstInvoice, initialSubscription: initialSubscription,
      applyDemoPayment: applyDemoPayment, money: money, FILE_CATEGORIES: FILE_CATEGORIES,
      classifyFile: classifyFile, validateMagic: validateMagic, parseZipIndex: parseZipIndex,
      formatBytes: formatBytes, fileLimitsLabel: fileLimitsLabel, capDataset: capDataset };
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
        '<small>' + esc(p.desc) + '</small><small>' + esc(lim) + '</small>' +
        '<small>ملفات المشروع: ' + esc(fileLimitsLabel(p)) + '</small></label>';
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
        tickets: [], reminders: [], projects: [], files: [], tasks: [], reports: []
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
    if (!sess) {
      if (window.DWWorkflow) window.DWWorkflow.renderClient(null);
      return;
    }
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

    if (!Array.isArray(t.files)) t.files = [];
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
    }).join('') + (function () {
      var fl = plan.fileLimits, usedF = t.files.length;
      var pctF = fl.maxFiles == null ? 0 : Math.min(100, Math.round(usedF / fl.maxFiles * 100));
      return '<div class="usage-row"><div class="usage-head"><b>ملفات المشروع</b>' +
        '<span>' + usedF + ' من ' + (fl.maxFiles == null ? 'بلا حد عدد' : fl.maxFiles + ' ملفًا') +
        ' · حتى ' + fl.maxFileMB + 'MB للملف الواحد</span></div>' +
        (fl.maxFiles == null ? '' : '<div class="bar' + (usedF >= fl.maxFiles ? ' full' : '') +
          '"><i style="width:' + pctF + '%"></i></div>') + '</div>';
    })();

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

    renderFiles(t, plan);
    if (window.DWWorkflow) window.DWWorkflow.renderClient({
      db: db, tenant: t, user: sess.user,
      save: function () { saveDb(db); }, rerender: render, notice: notice
    });
  }

  /* ---------- ملفات المشروع: العرض ---------- */
  function trunc(s, n) {
    s = String(s == null ? '' : s);
    return s.length > n ? s.slice(0, n) + '…' : s;
  }
  function numFmt(n) {
    if (n == null || !isFinite(n)) return '—';
    return Math.round(n * 100) / 100 === Math.round(n)
      ? Number(Math.round(n)).toLocaleString('en-US')
      : Number((Math.round(n * 100) / 100).toFixed(2)).toLocaleString('en-US');
  }
  function summaryHtml(rec) {
    var s = rec.summary || {}, out = '';
    (s.lines || []).forEach(function (l) { out += '<p>' + esc(l) + '</p>'; });
    if (s.sheets && s.sheets.length) {
      out += '<p><b>الأوراق (' + s.sheets.length + '):</b> ' + s.sheets.map(function (sh) {
        return esc(sh.name) + ' (' + sh.rows + ' صف × ' + sh.cols + ' عمود)';
      }).join(' · ') + '</p>';
    }
    if (s.preview && s.preview.length) {
      out += '<div class="file-table-wrap"><table class="file-table"><caption>معاينة أول ' +
        s.preview.length + ' صفوف من أول ورقة</caption><tbody>' + s.preview.map(function (row) {
          return '<tr>' + row.map(function (c) { return '<td>' + esc(trunc(c, 80)) + '</td>'; }).join('') + '</tr>';
        }).join('') + '</tbody></table></div>';
    }
    if (s.numeric && s.numeric.length) {
      out += '<div class="file-table-wrap"><table class="file-table"><caption>ملخص الأعمدة الرقمية (أول ورقة)</caption>' +
        '<thead><tr><th>العمود</th><th>العدد</th><th>المجموع</th><th>المتوسط</th><th>الأعلى</th><th>الأدنى</th></tr></thead><tbody>' +
        s.numeric.map(function (c) {
          return '<tr><td>' + esc(trunc(c.column, 60)) + '</td><td>' + c.count + '</td><td>' + esc(numFmt(c.sum)) +
            '</td><td>' + esc(numFmt(c.avg)) + '</td><td>' + esc(numFmt(c.max)) + '</td><td>' + esc(numFmt(c.min)) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    if (s.components && s.components.length)
      out += '<p><b>مكونات معروفة:</b> ' + s.components.map(function (c) { return esc(c); }).join(' · ') + '</p>';
    if (s.keys && s.keys.length)
      out += '<p><b>المفاتيح:</b> ' + s.keys.map(function (k) { return esc(trunc(k, 60)); }).join('، ') + '</p>';
    if (s.entries && s.entries.length) {
      out += '<p><b>المحتويات الداخلية</b> (عرض ' + s.entries.length + ' من ' + (s.totalEntries || s.entries.length) + '):</p>' +
        '<ul class="file-entries">' + s.entries.map(function (e) {
          return '<li><span dir="ltr">' + esc(trunc(e.name, 140)) + '</span> <small>' + esc(formatBytes(e.size)) + '</small></li>';
        }).join('') + '</ul>';
    }
    if (s.note) out += '<p>' + esc(s.note) + '</p>';
    return out || '<p>لا ملخص تحليل لهذا الملف.</p>';
  }
  function renderFiles(t, plan) {
    var box = $('filesBox'); if (!box) return;
    if (!Array.isArray(t.files)) t.files = [];
    var fl = plan.fileLimits;
    var limBox = $('fileLimitsBox');
    if (limBox) limBox.textContent = 'حدود باقتك «' + plan.name + '»: ' + fileLimitsLabel(plan) +
      ' · المرفوع الآن: ' + t.files.length + (fl.maxFiles == null ? '' : ' من ' + fl.maxFiles) + ' ملفًا.';
    var q = ($('fileSearch') ? $('fileSearch').value : '').trim().toLowerCase();
    var cat = $('fileCategory') ? $('fileCategory').value : '';
    var list = t.files.slice().reverse().filter(function (r) {
      return (!q || String(r.name).toLowerCase().indexOf(q) !== -1) && (!cat || r.category === cat);
    });
    if (!t.files.length) {
      box.innerHTML = '<p class="empty">لا ملفات بعد. ارفع ملفات مشروعك (Excel أو Power BI أو Tableau أو PDF أو صور وغيرها) وسيُحلَّل كل ملف في متصفحك ويُحفظ ملخصه فقط.</p>';
      return;
    }
    if (!list.length) { box.innerHTML = '<p class="empty">لا ملفات مطابقة للبحث أو التصفية الحالية.</p>'; return; }
    box.innerHTML = list.map(function (r) {
      var thumb = (r.thumb && /^data:image\/(jpeg|png|webp);base64,/.test(r.thumb))
        ? '<img class="file-thumb" src="' + r.thumb + '" alt="">' : '';
      return '<div class="item file-item">' + thumb + '<div class="file-main">' +
        '<div class="item-head"><b dir="auto">' + esc(trunc(r.name, 180)) + '</b>' +
        '<span class="badge muted">' + esc(r.categoryLabel || FILE_CATEGORIES[r.category] || r.category) + '</span></div>' +
        '<small>.' + esc(r.ext) + ' · ' + esc(formatBytes(r.size)) + ' · رُفع: ' + fmtDate(r.uploadedAt) + '</small>' +
        '<details class="file-details"><summary>ملخص التحليل</summary>' + summaryHtml(r) + '</details>' +
        '<div class="actions">' +
        '<button type="button" class="btn btn-dark btn-sm" data-action="dl-file-json" data-id="' + esc(r.id) + '">تنزيل الملخص JSON</button>' +
        '<button type="button" class="btn btn-dark btn-sm" data-action="dl-file-csv" data-id="' + esc(r.id) + '">تنزيل الملخص CSV</button>' +
        '<button type="button" class="btn btn-green btn-sm" data-wf-from-file="' + esc(r.id) + '">إنشاء مهمة من هذا الملف</button>' +
        '<button type="button" class="btn btn-dark btn-sm" data-action="del-file" data-id="' + esc(r.id) + '">حذف</button>' +
        '</div></div></div>';
    }).join('');
  }
  function refreshFiles() {
    var db = loadDb(), sess = currentSession(db);
    if (sess) renderFiles(sess.tenant, planById(sess.tenant.planId));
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

  /* ---------- ملفات المشروع: التحليل في المتصفح (لا يُحفظ الأصل أبدًا) ---------- */
  var ANALYSIS_MAX_BYTES = 100 * 1024 * 1024; /* فوقها: بيانات وصفية فقط حتى لا يتجمد المتصفح */
  var THUMB_MAX_CHARS = 60000; /* حد صارم لحجم المصغرة dataURL المحفوظة */

  function analyzeWorkbook(buffer) {
    if (typeof XLSX === 'undefined')
      return { lines: ['مكتبة قراءة Excel غير محمّلة، فحُفظت البيانات الوصفية فقط.'] };
    var wb = XLSX.read(new Uint8Array(buffer), { type: 'array', cellDates: false });
    var sheets = wb.SheetNames.slice(0, 50).map(function (name) {
      var ws = wb.Sheets[name], rows = 0, cols = 0;
      if (ws && ws['!ref']) {
        var rg = XLSX.utils.decode_range(ws['!ref']);
        rows = rg.e.r - rg.s.r + 1; cols = rg.e.c - rg.s.c + 1;
      }
      return { name: trunc(name, 80), rows: rows, cols: cols };
    });
    var summary = { lines: ['عدد الأوراق: ' + wb.SheetNames.length], sheets: sheets, preview: [], numeric: [], dataset: null };
    var first = wb.Sheets[wb.SheetNames[0]];
    if (!first || !first['!ref']) return summary;
    var range = XLSX.utils.decode_range(first['!ref']);
    function cellVal(r, c) {
      var cell = first[XLSX.utils.encode_cell({ r: r, c: c })];
      return cell ? cell.v : '';
    }
    var previewCols = Math.min(range.e.c - range.s.c + 1, 10);
    for (var r = range.s.r; r <= Math.min(range.e.r, range.s.r + 4); r++) {
      var row = [];
      for (var c = range.s.c; c < range.s.c + previewCols; c++) row.push(trunc(cellVal(r, c), 80));
      summary.preview.push(row);
    }
    /* ملخص رقمي: أول ورقة، بحد 20000 صف بيانات و50 عمودًا */
    var lastRow = Math.min(range.e.r, range.s.r + 20000);
    var lastCol = Math.min(range.e.c, range.s.c + 49);
    for (var col = range.s.c; col <= lastCol && summary.numeric.length < 20; col++) {
      var count = 0, sum = 0, min = Infinity, max = -Infinity;
      for (var rr = range.s.r + 1; rr <= lastRow; rr++) {
        var v = cellVal(rr, col), num = null;
        if (typeof v === 'number' && isFinite(v)) num = v;
        else if (typeof v === 'string' && /^-?[\d,]+(\.\d+)?%?$/.test(v.trim()))
          num = parseFloat(v.replace(/,/g, '').replace('%', ''));
        if (num == null || !isFinite(num)) continue;
        count++; sum += num; if (num < min) min = num; if (num > max) max = num;
      }
      if (count) summary.numeric.push({
        column: trunc(cellVal(range.s.r, col) || ('عمود ' + (col - range.s.c + 1)), 60),
        count: count, sum: sum, avg: sum / count, min: min, max: max });
    }
    if (range.e.r - range.s.r > 20000)
      summary.note = 'حُسب الملخص الرقمي من أول 20,000 صف بيانات من أول ورقة.';
    /* مجموعة بيانات الاستوديو: عناوين + حتى 300 صف × 16 عمودًا، أرقام كما هي ونصوص مقتطعة */
    var dsCols = Math.min(range.e.c - range.s.c + 1, 16);
    var headers = [];
    for (var hc = 0; hc < dsCols; hc++)
      headers.push(trunc(cellVal(range.s.r, range.s.c + hc) || ('عمود ' + (hc + 1)), 60));
    var dsRows = [];
    for (var dr = range.s.r + 1; dr <= Math.min(range.e.r, range.s.r + 300) && dsRows.length < 300; dr++) {
      var drow = [], hasVal = false;
      for (var dc = 0; dc < dsCols; dc++) {
        var dv = cellVal(dr, range.s.c + dc);
        if (typeof dv === 'number') { if (!isFinite(dv)) dv = ''; }
        else if (typeof dv === 'boolean') dv = dv ? 'نعم' : 'لا';
        else dv = trunc(dv, 80);
        if (dv !== '') hasVal = true;
        drow.push(dv);
      }
      if (hasVal) dsRows.push(drow);
    }
    summary.dataset = capDataset({ headers: headers, rows: dsRows });
    summary.lines.push('مجموعة بيانات الاستوديو: ' + summary.dataset.rows.length + ' صفًا × ' +
      summary.dataset.headers.length + ' عمودًا محفوظة محليًا لبناء الداشبورد.');
    return summary;
  }

  function zipComponents(kind, entries) {
    var names = entries.map(function (e) { return e.name; }), out = [];
    function has(re, label) { if (names.some(function (n) { return re.test(n); })) out.push(label); }
    function count(re, label) {
      var n = names.filter(function (x) { return re.test(x); }).length;
      if (n) out.push(label + ': ' + n);
    }
    if (kind === 'pbix' || kind === 'pbit') {
      has(/(^|\/)DataModel$/, 'نموذج البيانات DataModel');
      has(/^Report\//, 'تقرير Report');
      has(/(^|\/)Metadata$/, 'بيانات وصفية Metadata');
      has(/(^|\/)DiagramLayout$/, 'مخطط العلاقات DiagramLayout');
      has(/(^|\/)SecurityBindings$/, 'أمان الصفوف SecurityBindings');
      has(/(^|\/)Version$/, 'إصدار الملف Version');
    } else if (kind === 'twbx') {
      count(/\.twb$/i, 'مصنفات Tableau ‏(.twb)');
      count(/\.(hyper|tde)$/i, 'مستخلصات بيانات (.hyper/.tde)');
      has(/^Data\//, 'مجلد بيانات Data');
    } else if (kind === 'pptx') {
      count(/^ppt\/slides\/slide\d+\.xml$/, 'شرائح');
      count(/^ppt\/media\//, 'وسائط مضمّنة');
      has(/^ppt\/notesSlides\//, 'ملاحظات متحدث');
    } else if (kind === 'docx') {
      has(/^word\/document\.xml$/, 'نص المستند');
      count(/^word\/media\//, 'صور مضمّنة');
      has(/^word\/styles\.xml$/, 'أنماط');
    } else if (kind === 'xlsx') {
      count(/^xl\/worksheets\/sheet\d+\.xml$/, 'أوراق عمل');
      has(/^xl\/sharedStrings\.xml$/, 'نصوص مشتركة');
    }
    return out;
  }
  function analyzeZip(buffer, kind) {
    var entries = parseZipIndex(buffer);
    if (!entries.length)
      return { lines: ['تعذّرت قراءة فهرس الأرشيف الداخلي؛ حُفظت البيانات الوصفية فقط.'] };
    var totalSize = entries.reduce(function (s, e) { return s + (e.size || 0); }, 0);
    return {
      lines: ['عدد الملفات الداخلية: ' + entries.length,
        'الحجم بعد فك الضغط: ' + formatBytes(totalSize)],
      components: zipComponents(kind, entries),
      entries: entries.slice(0, 100).map(function (e) {
        return { name: trunc(e.name, 200), size: e.size };
      }),
      totalEntries: entries.length,
      note: entries.length > 100 ? 'يُعرض أول 100 ملف داخلي فقط في الملخص المحفوظ.' : ''
    };
  }

  function analyzeImage(file) {
    return new Promise(function (resolve) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var out = { lines: ['الأبعاد: ' + img.naturalWidth + ' × ' + img.naturalHeight + ' بكسل'], thumb: '' };
        try {
          var scale = Math.min(1, 160 / Math.max(img.naturalWidth, img.naturalHeight, 1));
          var canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          var dataUrl = canvas.toDataURL('image/jpeg', 0.7);
          if (dataUrl.length > THUMB_MAX_CHARS) dataUrl = canvas.toDataURL('image/jpeg', 0.4);
          if (dataUrl.length <= THUMB_MAX_CHARS) out.thumb = dataUrl;
          else out.lines.push('المصغرة أكبر من حد الحفظ فلم تُحفظ.');
        } catch (e) { /* مصغرة اختيارية */ }
        URL.revokeObjectURL(url); resolve(out);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        resolve({ lines: ['تعذّرت قراءة أبعاد الصورة في المتصفح؛ حُفظت البيانات الوصفية فقط.'], thumb: '' });
      };
      img.src = url;
    });
  }

  function analyzeFile(file, cls) {
    if (cls.category === 'image') return analyzeImage(file);
    if (file.size > ANALYSIS_MAX_BYTES)
      return Promise.resolve({ lines: ['حجم الملف كبير على تحليل المتصفح (' + formatBytes(file.size) +
        ')، فحُفظت بياناته الوصفية فقط. التحليل العميق يكون بعد ربط الخادم.'] });
    return file.arrayBuffer().then(function (buffer) {
      var bytes = new Uint8Array(buffer);
      if (cls.category === 'spreadsheet') return analyzeWorkbook(buffer);
      if (['pbix', 'pbit', 'twbx', 'pptx', 'docx', 'zip'].indexOf(cls.kind) !== -1)
        return analyzeZip(buffer, cls.kind);
      if (cls.kind === 'pdf') {
        var text = new TextDecoder('iso-8859-1').decode(bytes);
        var pages = (text.match(/\/Type\s*\/Page(?![A-Za-z])/g) || []).length;
        var counts = [], m, re = /\/Count\s+(\d+)/g;
        while ((m = re.exec(text)) !== null) counts.push(Number(m[1]));
        var est = pages || (counts.length ? Math.max.apply(null, counts) : 0);
        return { lines: ['الحجم: ' + formatBytes(file.size),
          est ? 'عدد الصفحات التقديري: ' + est : 'تعذّر تقدير عدد الصفحات من بنية الملف.'],
          note: 'تقدير الصفحات من بنية PDF الداخلية وقد لا يطابق العدد الفعلي دائمًا.' };
      }
      if (cls.kind === 'json') {
        var data = JSON.parse(new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, ''));
        if (Array.isArray(data)) {
          var firstKeys = data.length && data[0] && typeof data[0] === 'object' && !Array.isArray(data[0])
            ? Object.keys(data[0]).slice(0, 50) : [];
          return { lines: ['النوع: مصفوفة', 'عدد العناصر: ' + data.length], keys: firstKeys,
            note: firstKeys.length ? 'المفاتيح المعروضة من أول عنصر.' : '' };
        }
        var keys = Object.keys(data);
        return { lines: ['النوع: كائن', 'عدد المفاتيح: ' + keys.length], keys: keys.slice(0, 50),
          note: keys.length > 50 ? 'تُعرض أول 50 مفتاحًا فقط.' : '' };
      }
      if (cls.kind === 'parquet') {
        var tailOk = bytes.length >= 8 &&
          ascii(bytes, bytes.length - 4, 4) === 'PAR1';
        return { lines: ['توقيع Parquet ‏(PAR1) سليم في بداية الملف' + (tailOk ? ' ونهايته.' : '، ولم يُعثر عليه في النهاية.'),
          'الحجم: ' + formatBytes(file.size)],
          note: 'التحليل العميق لملفات Parquet (الأعمدة والصفوف) يكون خادميًا بعد ربط الخادم.' };
      }
      if (cls.kind === 'twb') {
        var xml = new TextDecoder('utf-8').decode(bytes);
        function cnt(re) { return (xml.match(re) || []).length; }
        return { lines: ['مصنف Tableau نصي (XML)',
          'أوراق عمل: ' + cnt(/<worksheet[\s>]/g) + ' · لوحات: ' + cnt(/<dashboard[\s>]/g) +
          ' · مصادر بيانات: ' + cnt(/<datasource[\s>]/g)] };
      }
      if (cls.kind === 'hyper')
        return { lines: ['مستخلص بيانات Tableau ‏(.hyper)', 'الحجم: ' + formatBytes(file.size)],
          note: 'تحليل محتوى Hyper العميق يكون خادميًا بعد ربط الخادم.' };
      if (cls.kind === 'ppt' || cls.kind === 'doc')
        return { lines: ['مستند بصيغة قديمة (OLE) ‏.' + cls.kind, 'الحجم: ' + formatBytes(file.size)],
          note: 'التحليل العميق للصيغ القديمة يكون خادميًا؛ يُفضّل إعادة الحفظ بصيغة حديثة (.' + cls.kind + 'x).' };
      return { lines: ['الحجم: ' + formatBytes(file.size)] };
    });
  }

  /* اقتطاع الملخص قبل الحفظ حتى لا تتضخم localStorage */
  function capRecord(rec) {
    var s = rec.summary || {};
    if (s.dataset) s.dataset = capDataset(s.dataset);
    if (s.entries && s.entries.length > 100) s.entries = s.entries.slice(0, 100);
    if (s.preview) s.preview = s.preview.slice(0, 5).map(function (r) { return r.slice(0, 10); });
    if (rec.thumb && rec.thumb.length > THUMB_MAX_CHARS) rec.thumb = '';
    if (s.dataset && JSON.stringify(rec).length > 300000) s.dataset = capDataset(s.dataset, 120000);
    if (s.dataset && JSON.stringify(rec).length > 300000) s.dataset = capDataset(s.dataset, 40000);
    if (JSON.stringify(rec).length > 30000 && !s.dataset) { /* تقليص تدريجي عند الحاجة */
      if (s.entries) s.entries = s.entries.slice(0, 30);
      if (JSON.stringify(rec).length > 30000 && s.preview) s.preview = s.preview.slice(0, 2);
      if (JSON.stringify(rec).length > 30000) rec.thumb = '';
    }
    return rec;
  }

  function fileStatus(msg, errors) {
    var el = $('fileStatus');
    if (el) { el.textContent = msg || ''; el.hidden = !msg; }
    var box = $('fileErrors');
    if (box) {
      box.innerHTML = (errors && errors.length)
        ? '<b>ملفات مرفوضة:</b><ul>' + errors.map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('') + '</ul>'
        : '';
      box.hidden = !(errors && errors.length);
    }
  }

  function handleFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    var db0 = loadDb(), sess0 = currentSession(db0);
    if (!sess0) { render(); return; }
    var plan = planById(sess0.tenant.planId), fl = plan.fileLimits;
    var errors = [], added = 0, chain = Promise.resolve();
    fileStatus('جارٍ فحص وتحليل ' + files.length + ' ملفًا في متصفحك...', []);
    files.forEach(function (file) {
      chain = chain.then(function () {
        var cls = classifyFile(file.name);
        if (!cls.ok) { errors.push(cls.reason); return; }
        if (!file.size) { errors.push('الملف «' + cls.name + '» فارغ (0 بايت) ولا يمكن رفعه.'); return; }
        if (file.size > fl.maxFileMB * 1024 * 1024) {
          errors.push('الملف «' + cls.name + '» حجمه ' + formatBytes(file.size) + ' ويتجاوز حد باقتك «' +
            plan.name + '» (' + fl.maxFileMB + 'MB للملف الواحد).');
          return;
        }
        var dbC = loadDb(), sessC = currentSession(dbC);
        if (!sessC) return;
        if (!Array.isArray(sessC.tenant.files)) sessC.tenant.files = [];
        if (fl.maxFiles != null && sessC.tenant.files.length >= fl.maxFiles) {
          errors.push('بلغت حد عدد الملفات في باقتك «' + plan.name + '» (' + fl.maxFiles +
            ' ملفًا)، فلم يُرفع «' + cls.name + '». احذف ملفات قديمة أو رقِّ باقتك.');
          return;
        }
        return file.slice(0, 8192).arrayBuffer().then(function (head) {
          var magic = validateMagic(cls.kind, new Uint8Array(head));
          if (!magic.ok) { errors.push('«' + cls.name + '»: ' + magic.reason); return; }
          return analyzeFile(file, cls).then(function (summary) {
            var rec = capRecord({
              id: uid('fl'), name: trunc(cls.name, 180), ext: cls.ext, kind: cls.kind,
              category: cls.category, categoryLabel: cls.categoryLabel,
              size: file.size, uploadedAt: Date.now(),
              summary: { lines: summary.lines || [], sheets: summary.sheets || [],
                preview: summary.preview || [], numeric: summary.numeric || [],
                components: summary.components || [], keys: summary.keys || [],
                entries: summary.entries || [], totalEntries: summary.totalEntries || 0,
                note: summary.note || '', dataset: summary.dataset || null },
              thumb: summary.thumb || ''
            });
            var db = loadDb(), sess = currentSession(db);
            if (!sess) return;
            if (!Array.isArray(sess.tenant.files)) sess.tenant.files = [];
            if (fl.maxFiles != null && sess.tenant.files.length >= fl.maxFiles) {
              errors.push('بلغت حد عدد الملفات في باقتك، فلم يُرفع «' + cls.name + '».');
              return;
            }
            sess.tenant.files.push(rec);
            try { saveDb(db); added++; }
            catch (e) { /* سعة localStorage: جرّب بلا مصغرة وبملخص أصغر */
              rec.thumb = '';
              if (rec.summary.dataset) rec.summary.dataset = capDataset(rec.summary.dataset, 30000);
              if (rec.summary.entries) rec.summary.entries = rec.summary.entries.slice(0, 20);
              try { saveDb(db); added++; }
              catch (e2) {
                sess.tenant.files = sess.tenant.files.filter(function (r) { return r.id !== rec.id; });
                errors.push('امتلأت سعة التخزين المحلي في المتصفح، فلم يُحفظ ملخص «' + cls.name +
                  '». احذف ملفات قديمة ثم أعد المحاولة.');
              }
            }
          }).catch(function () {
            errors.push('تعذّر تحليل «' + cls.name + '» في المتصفح (قد يكون تالفًا أو محميًا بكلمة مرور)، فلم يُرفع.');
          });
        });
      });
    });
    chain.then(function () {
      render();
      fileStatus(added
        ? 'تم رفع ' + added + ' ملفًا وتحليله. تذكير: حُفظ ملخص التحليل فقط، والملف الأصلي باقٍ على جهازك حتى ربط الخادم.'
        : '', errors);
      if (added) notice('أُضيف ' + added + ' ملفًا إلى ملفات المشروع (ملخص تحليل فقط، والأصل على جهازك).');
    });
  }

  function csvCell(v) {
    v = String(v == null ? '' : v);
    return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  function downloadSummary(id, format) {
    var db = loadDb(), sess = currentSession(db);
    if (!sess || !Array.isArray(sess.tenant.files)) return;
    var rec = sess.tenant.files.filter(function (r) { return r.id === id; })[0];
    if (!rec) return;
    var base = rec.name.replace(/\.[^.]+$/, '') + '-ملخص-التحليل';
    var content, type;
    if (format === 'json') {
      var copy = JSON.parse(JSON.stringify(rec)); delete copy.thumb;
      content = JSON.stringify(copy, null, 2); type = 'application/json';
    } else {
      var s = rec.summary || {}, rows = [['البند', 'القيمة'],
        ['اسم الملف', rec.name], ['الفئة', rec.categoryLabel], ['الامتداد', rec.ext],
        ['الحجم (بايت)', rec.size], ['تاريخ الرفع', new Date(rec.uploadedAt).toISOString()]];
      (s.lines || []).forEach(function (l) { rows.push(['ملخص', l]); });
      (s.sheets || []).forEach(function (sh) { rows.push(['ورقة', sh.name + ' — ' + sh.rows + ' صف × ' + sh.cols + ' عمود']); });
      (s.numeric || []).forEach(function (c) {
        rows.push(['عمود رقمي: ' + c.column,
          'العدد ' + c.count + '، المجموع ' + c.sum + '، المتوسط ' + c.avg + '، الأعلى ' + c.max + '، الأدنى ' + c.min]);
      });
      (s.components || []).forEach(function (c) { rows.push(['مكوّن', c]); });
      (s.keys || []).forEach(function (k) { rows.push(['مفتاح', k]); });
      (s.entries || []).forEach(function (e) { rows.push(['ملف داخلي', e.name + ' — ' + e.size + ' بايت']); });
      if (s.note) rows.push(['ملاحظة', s.note]);
      content = '\uFEFF' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
      type = 'text/csv;charset=utf-8';
    }
    var url = URL.createObjectURL(new Blob([content], { type: type }));
    var a = document.createElement('a');
    a.href = url; a.download = base + '.' + format;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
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
    } else if (action === 'del-file') {
      mutate(function (t) {
        t.files = (t.files || []).filter(function (r) { return r.id !== id; });
      }, 'حُذف ملخص الملف من ملفات المشروع. الملف الأصلي على جهازك لم يتأثر.');
    } else if (action === 'dl-file-json') {
      downloadSummary(id, 'json');
    } else if (action === 'dl-file-csv') {
      downloadSummary(id, 'csv');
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
    /* ملفات المشروع: اختيار متعدد + سحب وإفلات + بحث وتصفية */
    var fileInput = $('fileInput'), dropzone = $('fileDropzone');
    if (fileInput) fileInput.addEventListener('change', function () {
      handleFiles(fileInput.files); fileInput.value = '';
    });
    if (dropzone && fileInput) {
      dropzone.addEventListener('click', function () { fileInput.click(); });
      ['dragenter', 'dragover'].forEach(function (e) {
        dropzone.addEventListener(e, function (ev) { ev.preventDefault(); dropzone.classList.add('dragging'); });
      });
      ['dragleave', 'drop'].forEach(function (e) {
        dropzone.addEventListener(e, function (ev) { ev.preventDefault(); dropzone.classList.remove('dragging'); });
      });
      dropzone.addEventListener('drop', function (ev) {
        if (ev.dataTransfer) handleFiles(ev.dataTransfer.files);
      });
    }
    if ($('fileSearch')) $('fileSearch').addEventListener('input', refreshFiles);
    if ($('fileCategory')) $('fileCategory').addEventListener('change', refreshFiles);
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
