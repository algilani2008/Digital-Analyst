/* خط سير عملية الوكلاء + استوديو الداشبوردات — مكوّن مشترك بين app.html وadmin/index.html.
   يعمل على localStorage ‏(dw_saas_v1) نفسه: tenant.tasks[] وtenant.reports[] وtenant.files[].
   وضع تجريبي محلي: الصلاحيات تُفرض في الواجهة فقط، والفرض الملزم خادمي عند ربط الخادم.
   الدوال النقية في الأعلى قابلة للاختبار في Node (module.exports). */
(function () {
  'use strict';

  /* ---------- الوكلاء الـ19 من ميثاق الشركة ---------- */
  var AGENTS = [
    { key: 'data_bi', name: 'وكيل البيانات وذكاء الأعمال' },
    { key: 'content_trends', name: 'وكيل المحتوى والترند' },
    { key: 'apps_websites', name: 'وكيل التطبيقات والمواقع' },
    { key: 'kdp_products', name: 'وكيل Amazon KDP والمنتجات الرقمية' },
    { key: 'gov_hr', name: 'وكيل الموارد البشرية والمتطلبات الحكومية الشاملة' },
    { key: 'job_search', name: 'وكيل البحث عن الوظائف' },
    { key: 'quality_audit', name: 'وكيل الجودة والتدقيق' },
    { key: 'product_manager', name: 'مدير منتج العالم الرقمي' },
    { key: 'sales_acquisition', name: 'وكيل المبيعات وجلب العملاء' },
    { key: 'finance_pricing', name: 'وكيل المالية والتسعير' },
    { key: 'customer_support', name: 'وكيل خدمة العملاء والدعم' },
    { key: 'legal_compliance', name: 'الوكيل القانوني والامتثال' },
    { key: 'backend_db', name: 'مهندس الخادم وقاعدة البيانات' },
    { key: 'ux_brand', name: 'مصمم تجربة المستخدم والهوية' },
    { key: 'site_content_seo', name: 'وكيل محتوى الموقع وSEO' },
    { key: 'automation_ai', name: 'وكيل الأتمتة والذكاء الاصطناعي' },
    { key: 'security_analytics', name: 'وكيل الأمن وقياس الأداء' },
    { key: 'agent_recruitment', name: 'قسم التوظيف واستقطاب الوكلاء' },
    { key: 'training_development', name: 'قسم التدريب والتطوير' }
  ];
  function agentByKey(key) {
    for (var i = 0; i < AGENTS.length; i++) if (AGENTS[i].key === key) return AGENTS[i];
    return AGENTS[0];
  }

  /* ---------- الأهداف وخطوط السير المقترحة ---------- */
  var GOALS = {
    dashboard: { name: 'داشبورد مؤشرات', stages: [
      ['استلام البيانات والتحقق من جودتها', 'data_bi'],
      ['تنظيف البيانات وتجهيزها', 'automation_ai'],
      ['تصميم تجربة الداشبورد والهوية', 'ux_brand'],
      ['بناء المؤشرات والرسوم في الاستوديو', 'data_bi'],
      ['مراجعة الأرقام والجودة', 'quality_audit'],
      ['اعتماد العميل للداشبورد', 'customer_support'],
      ['التسليم والتدريب والمتابعة', 'training_development']
    ] },
    report: { name: 'تقرير تحليلي', stages: [
      ['جمع البيانات والمصادر', 'data_bi'],
      ['التحليل واستخراج الرؤى', 'data_bi'],
      ['صياغة التقرير والمحتوى', 'site_content_seo'],
      ['مراجعة الجودة والأرقام', 'quality_audit'],
      ['اعتماد العميل للتقرير', 'customer_support'],
      ['التسليم والمتابعة', 'sales_acquisition']
    ] },
    feasibility: { name: 'دراسة جدوى', stages: [
      ['تحديد المتطلبات الحكومية والتراخيص', 'gov_hr'],
      ['دراسة السوق والمنافسين', 'data_bi'],
      ['النموذج المالي والتسعير', 'finance_pricing'],
      ['صياغة الدراسة', 'content_trends'],
      ['مراجعة الجودة والامتثال', 'quality_audit'],
      ['اعتماد العميل للدراسة', 'customer_support']
    ] },
    gov: { name: 'متطلبات ومتابعة حكومية', stages: [
      ['حصر المتطلبات والجهات والمواعيد', 'gov_hr'],
      ['مراجعة المستندات والامتثال', 'legal_compliance'],
      ['التنفيذ على المنصات الحكومية', 'gov_hr'],
      ['المتابعة والتذكير بالانتهاءات', 'customer_support'],
      ['مراجعة الجودة وإغلاق الملف', 'quality_audit']
    ] },
    website: { name: 'موقع أو نظام ويب', stages: [
      ['المتطلبات وخارطة المنتج', 'product_manager'],
      ['تصميم تجربة المستخدم والهوية', 'ux_brand'],
      ['محتوى الموقع وSEO', 'site_content_seo'],
      ['التطوير والواجهات', 'apps_websites'],
      ['الخادم وقاعدة البيانات', 'backend_db'],
      ['الأمن وقياس الأداء', 'security_analytics'],
      ['مراجعة الجودة والإطلاق', 'quality_audit'],
      ['اعتماد العميل والإطلاق', 'sales_acquisition']
    ] }
  };
  var STAGE_STATUS = { waiting: 'بانتظار البدء', running: 'جارية', awaiting_client: 'بانتظار اعتماد العميل', done: 'مكتملة', blocked: 'متعثرة' };
  var TASK_STATUS = { waiting: 'بانتظار البدء', running: 'قيد التنفيذ', awaiting_client: 'بانتظار اعتمادك', blocked: 'متعثرة', done: 'مكتملة' };

  /* ---------- دوال نقية ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function trunc(s, n) { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n) + '…' : s; }
  var uidCounter = 0;
  function uid(prefix) {
    uidCounter++;
    var rand = '';
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      var a = new Uint8Array(6); crypto.getRandomValues(a);
      rand = Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    } else rand = Math.random().toString(16).slice(2, 14);
    return prefix + '_' + rand + uidCounter.toString(36);
  }
  function fmtNum(n) {
    if (n == null || !isFinite(n)) return '—';
    var r = Math.round(n * 100) / 100;
    return r.toLocaleString('en-US', { maximumFractionDigits: 2 });
  }
  function fmtDate(ts) {
    if (!ts) return '—';
    var d = typeof ts === 'number' ? new Date(ts) : new Date(ts + (String(ts).length === 10 ? 'T00:00:00' : ''));
    return isNaN(d) ? String(ts) : d.toLocaleDateString('ar-SA', { year: 'numeric', month: '2-digit', day: '2-digit' });
  }
  function fmtDateTime(ts) { return ts ? new Date(ts).toLocaleString('ar-SA') : '—'; }
  function validHex(c) { return /^#[0-9a-fA-F]{6}$/.test(String(c || '')); }

  function makeStage(title, agentKey, now) {
    var agent = agentByKey(agentKey);
    return { id: uid('st'), title: title, agentKey: agent.key, agentName: agent.name,
      assigneeType: 'agent', assigneeId: agent.key, assigneeName: agent.name,
      assigneeRole: 'وكيل ذكاء اصطناعي', status: 'waiting', dueDate: '', notes: '', output: '',
      updatedAt: now || Date.now() };
  }
  function stageTemplate(goal, now) {
    var g = GOALS[goal] || GOALS.dashboard;
    return g.stages.map(function (s, i) {
      var st = makeStage(s[0], s[1], now);
      if (i === 0) st.status = 'running';
      return st;
    });
  }
  function addEvent(task, actor, text, type, now) {
    if (!Array.isArray(task.events)) task.events = [];
    task.events.push({ id: uid('ev'), at: now || Date.now(), actor: actor || 'النظام', text: text, type: type || 'info' });
    return task;
  }
  function createTask(opts) {
    var now = opts.now || Date.now();
    var task = { id: uid('task'), title: opts.title, goal: GOALS[opts.goal] ? opts.goal : 'dashboard',
      clientName: opts.clientName || '', createdAt: now, createdBy: opts.createdBy || '',
      fileIds: (opts.fileIds || []).slice(), status: 'running', dueDate: opts.dueDate || '',
      stages: stageTemplate(opts.goal, now), events: [] };
    addEvent(task, opts.createdBy || 'النظام',
      'أُنشئت المهمة بهدف «' + GOALS[task.goal].name + '» بخط سير من ' + task.stages.length + ' مراحل' +
      (task.fileIds.length ? ' وارتبطت بـ' + task.fileIds.length + ' ملفًا' : '') + '.', 'created', now);
    return task;
  }
  function taskProgress(task) {
    if (!task || !task.stages || !task.stages.length) return 0;
    var done = task.stages.filter(function (s) { return s.status === 'done'; }).length;
    return Math.round(done / task.stages.length * 100);
  }
  function computeTaskStatus(task) {
    var st = (task && task.stages) || [];
    if (!st.length) return 'waiting';
    if (st.every(function (s) { return s.status === 'done'; })) return 'done';
    if (st.some(function (s) { return s.status === 'blocked'; })) return 'blocked';
    if (st.some(function (s) { return s.status === 'awaiting_client'; })) return 'awaiting_client';
    if (st.some(function (s) { return s.status === 'running'; })) return 'running';
    return 'waiting';
  }
  function refreshTask(task) { task.status = computeTaskStatus(task); return task; }
  /* اعتماد مرحلة: تُكملها وتُشغّل أول مرحلة منتظرة بعدها */
  function approveStage(task, stageId, actor, now) {
    var idx = -1;
    task.stages.forEach(function (s, i) { if (s.id === stageId) idx = i; });
    if (idx === -1) return false;
    var st = task.stages[idx];
    st.status = 'done'; st.updatedAt = now || Date.now();
    addEvent(task, actor, 'اعتُمدت مرحلة «' + st.title + '» واكتملت.', 'approve', now);
    for (var i = idx + 1; i < task.stages.length; i++) {
      if (task.stages[i].status === 'waiting') {
        task.stages[i].status = 'running'; task.stages[i].updatedAt = now || Date.now();
        addEvent(task, 'النظام', 'بدأت مرحلة «' + task.stages[i].title + '» (' + task.stages[i].assigneeName + ').', 'status', now);
        break;
      }
    }
    refreshTask(task);
    return true;
  }
  function requestStageChange(task, stageId, actor, comment, now) {
    var st = task.stages.filter(function (s) { return s.id === stageId; })[0];
    if (!st) return false;
    st.status = 'running'; st.updatedAt = now || Date.now();
    if (comment) st.notes = (st.notes ? st.notes + '\n' : '') + 'طلب تعديل من العميل: ' + comment;
    addEvent(task, actor, 'طُلب تعديل على مرحلة «' + st.title + '»' + (comment ? ': ' + comment : '') + '، وأُعيدت للتنفيذ.', 'change', now);
    refreshTask(task);
    return true;
  }

  /* ---------- مجموعة البيانات ---------- */
  function cellClean(v) {
    if (v == null) return '';
    if (typeof v === 'number') return isFinite(v) ? v : '';
    if (typeof v === 'boolean') return v ? 'نعم' : 'لا';
    return trunc(String(v), 80);
  }
  /* من صفوف خام (أول صف عناوين) إلى dataset محدود: 300 صف × 16 عمودًا */
  function datasetFromRows(rows) {
    if (!rows || !rows.length) return { headers: [], rows: [] };
    var headers = (rows[0] || []).slice(0, 16).map(function (h, i) {
      var t = trunc(String(h == null ? '' : h).trim(), 60);
      return t || ('عمود ' + (i + 1));
    });
    var out = [];
    for (var r = 1; r < rows.length && out.length < 300; r++) {
      var row = [];
      for (var c = 0; c < headers.length; c++) row.push(cellClean((rows[r] || [])[c]));
      if (row.some(function (v) { return v !== ''; })) out.push(row);
    }
    return { headers: headers, rows: out };
  }
  function parseNum(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    if (typeof v !== 'string') return null;
    var s = v.trim().replace(/,/g, '').replace(/%$/, '').replace(/[٠-٩]/g, function (d) {
      return '٠١٢٣٤٥٦٧٨٩'.indexOf(d);
    });
    if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
    var n = parseFloat(s);
    return isFinite(n) ? n : null;
  }
  function numericColumns(dataset) {
    if (!dataset || !dataset.headers) return [];
    var out = [];
    dataset.headers.forEach(function (h, col) {
      var nums = [], filled = 0;
      (dataset.rows || []).forEach(function (r) {
        if (r[col] !== '' && r[col] != null) filled++;
        var n = parseNum(r[col]); if (n != null) nums.push(n);
      });
      if (nums.length && filled && nums.length / filled >= 0.5) {
        var sum = nums.reduce(function (a, b) { return a + b; }, 0);
        out.push({ index: col, header: h, count: nums.length, sum: sum, avg: sum / nums.length,
          max: Math.max.apply(null, nums), min: Math.min.apply(null, nums) });
      }
    });
    return out;
  }
  function categoryColumns(dataset) {
    if (!dataset || !dataset.headers) return [];
    var numericIdx = numericColumns(dataset).map(function (c) { return c.index; });
    return dataset.headers.map(function (h, i) { return { index: i, header: h }; })
      .filter(function (c) { return numericIdx.indexOf(c.index) === -1; });
  }
  /* تجميع حقيقي حسب عمود تصنيف: مجموع عمود القيمة، أعلى 8 */
  function aggregate(dataset, catIdx, valIdx, limit) {
    var map = {}, order = [];
    ((dataset && dataset.rows) || []).forEach(function (r) {
      var key = trunc(String(r[catIdx] == null || r[catIdx] === '' ? 'غير مصنّف' : r[catIdx]), 60);
      var v = parseNum(r[valIdx]);
      if (v == null) return;
      if (!(key in map)) { map[key] = 0; order.push(key); }
      map[key] += v;
    });
    return order.map(function (k) { return { label: k, value: map[k] }; })
      .sort(function (a, b) { return b.value - a.value; })
      .slice(0, limit || 8);
  }
  function kpisFor(dataset, valIdx) {
    var nums = ((dataset && dataset.rows) || []).map(function (r) { return parseNum(r[valIdx]); })
      .filter(function (n) { return n != null; });
    var sum = nums.reduce(function (a, b) { return a + b; }, 0);
    return { rows: ((dataset && dataset.rows) || []).length, count: nums.length, sum: sum,
      avg: nums.length ? sum / nums.length : 0, max: nums.length ? Math.max.apply(null, nums) : 0,
      min: nums.length ? Math.min.apply(null, nums) : 0 };
  }

  /* ---------- قوالب الداشبورد ---------- */
  var TEMPLATES = {
    executive: { name: 'تنفيذي كحلي/ذهبي', primary: '#123a7d', accent: '#c9a227', bg: '#07122e', surface: '#0d1d42', text: '#eef3ff', muted: '#a9bce0', tagline: 'لوحة مؤشرات تنفيذية' },
    ops: { name: 'عمليات داكن أخضر', primary: '#0e9f6e', accent: '#37d99a', bg: '#050d0a', surface: '#0b1d15', text: '#e8f3ee', muted: '#8fb3a2', tagline: 'لوحة عمليات ومتابعة' },
    light: { name: 'فاتح نظيف', primary: '#0b6e4f', accent: '#e8a13a', bg: '#f4f7f5', surface: '#ffffff', text: '#14231c', muted: '#5d7268', tagline: 'لوحة مؤشرات واضحة' },
    restaurant: { name: 'مطاعم ومقاهي', primary: '#b3541e', accent: '#e8c766', bg: '#170d07', surface: '#26160c', text: '#fdeedd', muted: '#cfa98a', tagline: 'مبيعات الفروع والطلبات' },
    hr: { name: 'موارد بشرية وسعودة', primary: '#0e7490', accent: '#2dd4bf', bg: '#06141a', surface: '#0b2230', text: '#e6f6fb', muted: '#93b8c6', tagline: 'مؤشرات القوى العاملة والسعودة' },
    sales: { name: 'مبيعات تجزئة', primary: '#6d28d9', accent: '#f472b6', bg: '#12081f', surface: '#1e1033', text: '#f3efff', muted: '#b7a6d9', tagline: 'مبيعات التجزئة والفروع' }
  };
  function templateColors(key, overrides) {
    var t = TEMPLATES[key] || TEMPLATES.executive;
    var o = overrides || {};
    return { primary: validHex(o.primary) ? o.primary : t.primary,
      accent: validHex(o.accent) ? o.accent : t.accent,
      bg: validHex(o.bg) ? o.bg : t.bg,
      surface: t.surface, text: t.text, muted: t.muted, name: t.name, tagline: t.tagline };
  }

  /* ---------- رسوم SVG داخلية (بلا سكربتات) ---------- */
  function barChartSvg(data, colors) {
    if (!data.length) return '<p>لا بيانات للرسم.</p>';
    var w = 640, h = 300, pad = 44, max = Math.max.apply(null, data.map(function (d) { return Math.abs(d.value); }).concat([1]));
    var bw = (w - pad * 2) / data.length;
    var bars = data.map(function (d, i) {
      var bh = Math.max(2, Math.abs(d.value) / max * (h - pad * 2));
      var x = pad + i * bw + bw * 0.18, y = h - pad - bh;
      return '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + (bw * 0.64).toFixed(1) +
        '" height="' + bh.toFixed(1) + '" rx="6" fill="' + (i === 0 ? colors.accent : colors.primary) + '"/>' +
        '<text x="' + (x + bw * 0.32).toFixed(1) + '" y="' + (y - 7) + '" text-anchor="middle" font-size="13" fill="' + colors.text + '">' + esc(fmtNum(d.value)) + '</text>' +
        '<text x="' + (x + bw * 0.32).toFixed(1) + '" y="' + (h - pad + 20) + '" text-anchor="middle" font-size="13" fill="' + colors.muted + '">' + esc(trunc(d.label, 14)) + '</text>';
    }).join('');
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" role="img" aria-label="رسم أعمدة">' +
      '<line x1="' + pad + '" y1="' + (h - pad) + '" x2="' + (w - pad) + '" y2="' + (h - pad) + '" stroke="' + colors.muted + '" stroke-opacity=".4"/>' + bars + '</svg>';
  }
  function lineChartSvg(data, colors) {
    if (!data.length) return '<p>لا بيانات للرسم.</p>';
    var w = 640, h = 300, pad = 44;
    var max = Math.max.apply(null, data.map(function (d) { return d.value; }).concat([1]));
    var min = Math.min.apply(null, data.map(function (d) { return d.value; }).concat([0]));
    var span = (max - min) || 1;
    var pts = data.map(function (d, i) {
      var x = data.length === 1 ? w / 2 : pad + i * (w - pad * 2) / (data.length - 1);
      var y = h - pad - (d.value - min) / span * (h - pad * 2);
      return { x: x, y: y, d: d };
    });
    var path = pts.map(function (p, i) { return (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1); }).join(' ');
    var dots = pts.map(function (p) {
      return '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="5" fill="' + colors.accent + '"/>' +
        '<text x="' + p.x.toFixed(1) + '" y="' + (p.y - 11) + '" text-anchor="middle" font-size="13" fill="' + colors.text + '">' + esc(fmtNum(p.d.value)) + '</text>' +
        '<text x="' + p.x.toFixed(1) + '" y="' + (h - pad + 20) + '" text-anchor="middle" font-size="13" fill="' + colors.muted + '">' + esc(trunc(p.d.label, 14)) + '</text>';
    }).join('');
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" role="img" aria-label="رسم خطي">' +
      '<line x1="' + pad + '" y1="' + (h - pad) + '" x2="' + (w - pad) + '" y2="' + (h - pad) + '" stroke="' + colors.muted + '" stroke-opacity=".4"/>' +
      '<path d="' + path + '" fill="none" stroke="' + colors.primary + '" stroke-width="3.5" stroke-linejoin="round"/>' + dots + '</svg>';
  }
  function donutChartSvg(data, colors) {
    var total = data.reduce(function (a, d) { return a + Math.max(0, d.value); }, 0);
    if (!data.length || total <= 0) return '<p>لا بيانات موجبة للدونات.</p>';
    var palette = [colors.primary, colors.accent, '#37d99a', '#e8c766', '#f472b6', '#38bdf8', '#fb923c', '#a78bfa'];
    var r = 104, cx = 150, cy = 150, circ = 2 * Math.PI * r, offset = 0;
    var segs = data.map(function (d, i) {
      var frac = Math.max(0, d.value) / total;
      var seg = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + palette[i % palette.length] +
        '" stroke-width="42" stroke-dasharray="' + (frac * circ).toFixed(1) + ' ' + circ.toFixed(1) +
        '" stroke-dashoffset="' + (-offset * circ).toFixed(1) + '" transform="rotate(-90 ' + cx + ' ' + cy + ')"/>';
      offset += frac;
      return seg;
    }).join('');
    var legend = data.map(function (d, i) {
      var pct = Math.round(Math.max(0, d.value) / total * 1000) / 10;
      return '<div style="display:flex;gap:8px;align-items:center;margin:5px 0;color:' + colors.text + '">' +
        '<i style="width:13px;height:13px;border-radius:4px;background:' + palette[i % palette.length] + ';display:inline-block;flex-shrink:0"></i>' +
        '<span>' + esc(trunc(d.label, 30)) + ' — ' + esc(fmtNum(d.value)) + ' (' + pct + '%)</span></div>';
    }).join('');
    return '<div style="display:flex;gap:18px;flex-wrap:wrap;align-items:center">' +
      '<svg viewBox="0 0 300 300" width="240" role="img" aria-label="رسم دونات">' + segs +
      '<text x="150" y="144" text-anchor="middle" font-size="17" fill="' + colors.muted + '">الإجمالي</text>' +
      '<text x="150" y="172" text-anchor="middle" font-size="24" font-weight="700" fill="' + colors.text + '">' + esc(fmtNum(total)) + '</text></svg>' +
      '<div>' + legend + '</div></div>';
  }

  /* جسم الداشبورد (معاينة وتصدير): CSS مضمّن، بلا سكربتات، كل النصوص مهربة */
  function dashboardBodyHtml(opts) {
    var c = opts.colors, ds = opts.dataset || { headers: [], rows: [] };
    var agg = aggregate(ds, opts.catIdx, opts.valIdx, 8);
    var k = kpisFor(ds, opts.valIdx);
    var valHeader = ds.headers[opts.valIdx] || 'القيمة';
    var catHeader = ds.headers[opts.catIdx] || 'التصنيف';
    var otherNumeric = numericColumns(ds).filter(function (n) { return n.index !== opts.valIdx; }).slice(0, 3);
    var kpiCards = [
      ['مجموع ' + valHeader, fmtNum(k.sum)], ['متوسط ' + valHeader, fmtNum(k.avg)],
      ['أعلى قيمة', fmtNum(k.max)], ['عدد الصفوف', fmtNum(k.rows)]
    ].concat(otherNumeric.map(function (n) { return ['مجموع ' + n.header, fmtNum(n.sum)]; }));
    var logo = (opts.logo && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(opts.logo))
      ? '<img src="' + opts.logo + '" alt="" style="width:72px;height:72px;object-fit:contain;border-radius:14px;background:' + c.surface + '">' : '';
    var head = ds.headers.map(function (h) {
      return '<th style="padding:9px 12px;text-align:start;color:' + c.accent + ';border-bottom:2px solid ' + c.primary + ';white-space:nowrap">' + esc(h) + '</th>';
    }).join('');
    var body = ds.rows.slice(0, 20).map(function (r) {
      return '<tr>' + ds.headers.map(function (h, i) {
        var v = r[i];
        return '<td style="padding:8px 12px;border-bottom:1px solid ' + c.muted + '33;color:' + c.text + ';white-space:nowrap">' +
          esc(typeof v === 'number' ? fmtNum(v) : trunc(v, 60)) + '</td>';
      }).join('') + '</tr>';
    }).join('');
    function panel(title, inner) {
      return '<section style="background:' + c.surface + ';border:1px solid ' + c.muted + '44;border-radius:16px;padding:20px;margin-bottom:16px">' +
        '<h2 style="margin:0 0 14px;font-size:1.08rem;color:' + c.text + '">' + esc(title) + '</h2>' + inner + '</section>';
    }
    return '<div dir="rtl" lang="ar" style="background:' + c.bg + ';color:' + c.text + ';font-family:system-ui,\'Segoe UI\',Tahoma,sans-serif;padding:28px;border-radius:18px;line-height:1.8">' +
      '<header style="display:flex;gap:16px;align-items:center;flex-wrap:wrap;margin-bottom:20px">' + logo +
      '<div><div style="color:' + c.accent + ';font-weight:700">' + esc(opts.company || 'منشأتي') + '</div>' +
      '<h1 style="margin:2px 0;font-size:1.7rem;color:' + c.text + '">' + esc(opts.title || 'داشبورد المؤشرات') + '</h1>' +
      '<div style="color:' + c.muted + '">' + esc(c.tagline) + ' · ' + esc(catHeader) + ' × ' + esc(valHeader) +
      ' · أُعدّ ' + esc(fmtDate(opts.createdAt || Date.now())) + ' · العالم الرقمي — أرقامك تفتح لك عالمك</div></div></header>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px;margin-bottom:16px">' +
      kpiCards.map(function (card) {
        return '<div style="background:' + c.surface + ';border:1px solid ' + c.muted + '44;border-top:4px solid ' + c.primary + ';border-radius:14px;padding:16px">' +
          '<div style="color:' + c.muted + ';font-size:.9rem">' + esc(card[0]) + '</div>' +
          '<div style="font-size:1.55rem;font-weight:800;color:' + c.text + '">' + esc(card[1]) + '</div></div>';
      }).join('') + '</div>' +
      panel('المجموع حسب ' + catHeader + ' (أعلى 8)', barChartSvg(agg, c)) +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px">' +
      panel('الاتجاه حسب ' + catHeader, lineChartSvg(agg, c)) +
      panel('الحصص حسب ' + catHeader, donutChartSvg(agg, c)) + '</div>' +
      panel('الجدول التفصيلي (أول 20 صفًا من ' + k.rows + ')',
        '<div style="overflow-x:auto"><table style="border-collapse:collapse;width:100%"><thead><tr>' + head +
        '</tr></thead><tbody>' + body + '</tbody></table></div>') +
      '<footer style="color:' + c.muted + ';font-size:.88rem">أُنشئ باستوديو داشبوردات العالم الرقمي من بيانات المنشأة، ويُراجع قبل اعتماده قرارًا نهائيًا.</footer></div>';
  }
  function dashboardExportHtml(opts) {
    return '<!doctype html>\n<html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>' + esc(opts.title || 'داشبورد المؤشرات') + ' — ' + esc(opts.company || '') + '</title>' +
      '<style>body{margin:0;padding:18px;background:' + opts.colors.bg + '}</style></head><body>' +
      dashboardBodyHtml(opts) + '</body></html>';
  }

  /* بيانات تجريبية: مبيعات فروع */
  function sampleDataset() {
    return datasetFromRows([
      ['الفرع', 'الشهر', 'المبيعات', 'الطلبات', 'متوسط الفاتورة'],
      ['الرياض — الرئيسي', 'يناير', 184500, 3210, 57.5], ['جدة — الروضة', 'يناير', 142300, 2680, 53.1],
      ['الدمام', 'يناير', 96800, 1740, 55.6], ['مكة', 'يناير', 112400, 2050, 54.8],
      ['الرياض — الرئيسي', 'فبراير', 196200, 3385, 58.0], ['جدة — الروضة', 'فبراير', 151900, 2795, 54.3],
      ['الدمام', 'فبراير', 101500, 1810, 56.1], ['مكة', 'فبراير', 118700, 2130, 55.7],
      ['الرياض — الرئيسي', 'مارس', 221800, 3720, 59.6], ['جدة — الروضة', 'مارس', 168400, 3010, 55.9],
      ['الدمام', 'مارس', 109300, 1925, 56.8], ['مكة', 'مارس', 131200, 2310, 56.8],
      ['الرياض — الرئيسي', 'أبريل', 208600, 3550, 58.8], ['جدة — الروضة', 'أبريل', 159700, 2890, 55.3],
      ['الدمام', 'أبريل', 104900, 1865, 56.2], ['مكة', 'أبريل', 124500, 2205, 56.5]
    ]);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { AGENTS: AGENTS, GOALS: GOALS, STAGE_STATUS: STAGE_STATUS, TEMPLATES: TEMPLATES,
      esc: esc, uid: uid, fmtNum: fmtNum, validHex: validHex, agentByKey: agentByKey,
      makeStage: makeStage, stageTemplate: stageTemplate, createTask: createTask, addEvent: addEvent,
      taskProgress: taskProgress, computeTaskStatus: computeTaskStatus, approveStage: approveStage,
      requestStageChange: requestStageChange, datasetFromRows: datasetFromRows, parseNum: parseNum,
      numericColumns: numericColumns, categoryColumns: categoryColumns, aggregate: aggregate,
      kpisFor: kpisFor, templateColors: templateColors, barChartSvg: barChartSvg,
      lineChartSvg: lineChartSvg, donutChartSvg: donutChartSvg, dashboardBodyHtml: dashboardBodyHtml,
      dashboardExportHtml: dashboardExportHtml, sampleDataset: sampleDataset };
  }
  if (typeof document === 'undefined') return;

  /* ================= الواجهة ================= */
  var DB_KEY = 'dw_saas_v1';
  var ctxs = { client: null, admin: null };
  var ui = { clientPrefill: null, adminTenantFilter: '', adminCreateTenant: '', adminStatusFilter: '' };
  function freshStudio() {
    return { tenantId: '', source: '', uploadDataset: null, uploadName: '', template: 'executive',
      colors: {}, company: '', logo: '', title: '', catIdx: null, valIdx: null,
      linkStage: '', awaiting: true, msg: '', error: '' };
  }
  var studio = { client: freshStudio(), admin: freshStudio() };

  function $(id) { return document.getElementById(id); }
  function ensureTenant(t) {
    if (!t) return t;
    ['tasks', 'reports', 'files', 'projects'].forEach(function (k) { if (!Array.isArray(t[k])) t[k] = []; });
    return t;
  }
  function loadDbRaw() {
    try {
      var d = JSON.parse(localStorage.getItem(DB_KEY) || 'null');
      if (d && d.tenants && Array.isArray(d.users)) return d;
    } catch (e) { /* بداية جديدة */ }
    return { tenants: {}, users: [], seq: 1000 };
  }
  function saveDbRaw(db) { localStorage.setItem(DB_KEY, JSON.stringify(db)); }
  function persist(mode, msg) {
    var ctx = ctxs[mode];
    if (!ctx) return;
    try { ctx.save(); } catch (e) {
      if (ctx.notice) ctx.notice('امتلأت سعة التخزين المحلي في المتصفح، فلم يُحفظ التغيير. احذف ملفات أو مهام قديمة ثم أعد المحاولة.');
      return;
    }
    ctx.rerender();
    if (msg && ctx.notice) ctx.notice(msg);
  }
  function statusBadge(status) {
    var cls = status === 'done' ? '' : status === 'blocked' ? ' bad' :
      status === 'awaiting_client' ? ' warn' : status === 'running' ? ' gold' : ' muted';
    return '<span class="badge wf-badge' + cls + '">' + esc(STAGE_STATUS[status] || TASK_STATUS[status] || status) + '</span>';
  }
  function fileDataset(file) {
    if (!file) return null;
    if (file.summary && file.summary.dataset && file.summary.dataset.headers) return file.summary.dataset;
    if (file.analysis && file.analysis.dataset && file.analysis.dataset.headers) return file.analysis.dataset;
    if (file.dataset && file.dataset.headers) return file.dataset;
    return null;
  }
  /* ملفات قديمة بلا dataset: بديل من preview أو numeric مع تنبيه إعادة الرفع */
  function fallbackDataset(file) {
    var s = (file && (file.summary || file.analysis)) || {};
    if (s.preview && s.preview.length > 1)
      return { dataset: datasetFromRows(s.preview), note: 'هذا ملف قديم بلا مجموعة بيانات محفوظة؛ تُستخدم معاينة أول الصفوف فقط. أعد رفع الملف للحصول على داشبورد كامل.' };
    if (s.numeric && s.numeric.length)
      return { dataset: datasetFromRows([['العمود', 'المجموع', 'المتوسط', 'الأعلى', 'الأدنى']].concat(
        s.numeric.map(function (n) { return [n.column, n.sum, n.avg, n.max, n.min]; }))),
        note: 'هذا ملف قديم بلا مجموعة بيانات محفوظة؛ يُبنى الداشبورد من ملخص الأعمدة الرقمية فقط. أعد رفع الملف للحصول على داشبورد كامل.' };
    return { dataset: null, note: 'هذا الملف بلا مجموعة بيانات محفوظة (رفع قديم أو نوع غير جدولي). أعد رفعه من ملفات المشروع أو ارفع Excel/CSV مباشرة داخل الاستوديو.' };
  }
  function extractionHtml(file) {
    if (!file) return '';
    var s = file.summary || {}, a = file.analysis || {}, out = '';
    (s.lines || []).forEach(function (l) { out += '<p>' + esc(l) + '</p>'; });
    if (a.summary) out += '<p>' + esc(a.summary) + '</p>';
    var ds = fileDataset(file);
    if (ds) out += '<p><b>مجموعة البيانات الجاهزة للاستوديو:</b> ' + ds.rows.length + ' صفًا × ' + ds.headers.length +
      ' عمودًا (' + ds.headers.map(function (h) { return esc(h); }).join('، ') + ')</p>';
    if (s.sheets && s.sheets.length)
      out += '<p><b>الأوراق:</b> ' + s.sheets.map(function (sh) {
        return esc(sh.name) + ' (' + sh.rows + ' صف × ' + sh.cols + ' عمود)';
      }).join(' · ') + '</p>';
    var numeric = s.numeric || a.numeric || [];
    if (numeric.length)
      out += '<div class="wf-table-wrap"><table class="wf-table"><caption>الأعمدة الرقمية المستخرجة</caption>' +
        '<thead><tr><th>العمود</th><th>العدد</th><th>المجموع</th><th>المتوسط</th><th>الأعلى</th></tr></thead><tbody>' +
        numeric.map(function (n) {
          return '<tr><td>' + esc(trunc(n.column, 50)) + '</td><td>' + n.count + '</td><td>' + esc(fmtNum(n.sum)) +
            '</td><td>' + esc(fmtNum(n.avg)) + '</td><td>' + esc(fmtNum(n.max)) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    if (s.components && s.components.length)
      out += '<p><b>مكونات معروفة:</b> ' + s.components.map(esc).join(' · ') + '</p>';
    if (s.entries && s.entries.length)
      out += '<p><b>المحتويات الداخلية:</b> ' + (s.totalEntries || s.entries.length) + ' مكوّنًا، منها: ' +
        s.entries.slice(0, 8).map(function (e) { return esc(trunc(e.name, 60)); }).join(' · ') + '</p>';
    if (s.note) out += '<p>' + esc(s.note) + '</p>';
    return out || '<p>لا ملخص استخراج لهذا الملف بعد.</p>';
  }
  function timelineHtml(task) {
    var events = (task.events || []).slice().reverse();
    if (!events.length) return '<p class="wf-empty">لا أحداث مسجلة بعد.</p>';
    return '<ol class="wf-timeline">' + events.map(function (e) {
      return '<li><b>' + esc(e.actor) + '</b> — ' + esc(e.text) +
        '<small>' + esc(fmtDateTime(e.at)) + '</small></li>';
    }).join('') + '</ol>';
  }
  function goalOptions(selected) {
    return Object.keys(GOALS).map(function (g) {
      return '<option value="' + g + '"' + (g === selected ? ' selected' : '') + '>' + esc(GOALS[g].name) + '</option>';
    }).join('');
  }
  function goalPreviewHtml(goal) {
    var g = GOALS[goal] || GOALS.dashboard;
    return '<b>خط السير المقترح:</b> ' + g.stages.map(function (s, i) {
      return (i + 1) + ') ' + esc(s[0]) + ' — ' + esc(agentByKey(s[1]).name);
    }).join(' ← ');
  }
  function fileCheckboxes(tenant, checkedIds, name) {
    ensureTenant(tenant);
    if (!tenant.files.length) return '<p class="wf-empty">لا ملفات في هذه المنشأة بعد؛ ارفع ملفات المشروع أولًا أو أنشئ المهمة واربط الملفات لاحقًا من الأدمن.</p>';
    return '<div class="wf-checks">' + tenant.files.slice().reverse().map(function (f) {
      return '<label><input type="checkbox" name="' + name + '" value="' + esc(f.id) + '"' +
        ((checkedIds || []).indexOf(f.id) !== -1 ? ' checked' : '') + '> ' + esc(trunc(f.name, 70)) +
        (fileDataset(f) ? ' <small>(بيانات جاهزة للاستوديو)</small>' : '') + '</label>';
    }).join('') + '</div>';
  }
  function stageInputsHtml(task, tenant, stage) {
    /* مدخلات مرحلة البيانات: نتيجة استخراج الملفات المرتبطة */
    var isDataStage = stage.agentKey === 'data_bi' &&
      task.stages.filter(function (s) { return s.agentKey === 'data_bi'; })[0] === stage;
    if (!isDataStage || !task.fileIds || !task.fileIds.length) return '';
    var files = task.fileIds.map(function (id) {
      return tenant.files.filter(function (f) { return f.id === id; })[0];
    }).filter(Boolean);
    if (!files.length) return '';
    return '<details class="wf-inputs" open><summary>مدخلات مرحلة البيانات: استخراج الملفات المرتبطة</summary>' +
      files.map(function (f) {
        return '<div class="wf-input-file"><b dir="auto">' + esc(trunc(f.name, 90)) + '</b>' + extractionHtml(f) + '</div>';
      }).join('') + '</details>';
  }
  function stageCardHtml(task, tenant, stage, mode, opts) {
    opts = opts || {};
    var html = '<li class="wf-stage wf-stage-' + esc(stage.status) + '">' +
      '<div class="wf-stage-head"><b>' + esc(stage.title) + '</b>' + statusBadge(stage.status) + '</div>' +
      '<small>الوكيل المسؤول: ' + esc(stage.agentName || agentByKey(stage.agentKey).name) +
      ' · المسند إليه: ' + esc(stage.assigneeName || '—') +
      (stage.assigneeRole ? ' (' + esc(stage.assigneeRole) + ')' : '') +
      (stage.dueDate ? ' · الموعد: ' + esc(fmtDate(stage.dueDate)) : '') +
      ' · آخر تحديث: ' + esc(fmtDateTime(stage.updatedAt)) + '</small>';
    if (stage.notes) html += '<p class="wf-notes">' + esc(stage.notes) + '</p>';
    if (stage.output) html += '<p class="wf-output"><b>المخرجات:</b> ' + esc(stage.output) + '</p>';
    html += stageInputsHtml(task, tenant, stage);
    if (opts.canApprove && stage.status === 'awaiting_client') {
      html += '<form class="wf-approve" data-wf-approve-form data-mode="' + mode + '" data-tenant="' + esc(tenant.id) +
        '" data-task="' + esc(task.id) + '" data-stage="' + esc(stage.id) + '">' +
        '<input name="comment" maxlength="500" placeholder="تعليقك عند طلب التعديل (اختياري)">' +
        '<button type="submit" name="decision" value="approve" class="btn btn-green btn-sm">اعتماد المرحلة</button>' +
        '<button type="submit" name="decision" value="change" class="btn btn-dark btn-sm">طلب تعديل</button></form>';
    }
    if (opts.editable) html += stageEditFormHtml(task, tenant, stage, mode, opts);
    return html + '</li>';
  }
  function humansList(db, ctx) {
    var humans = [];
    (db.adminUsers || []).forEach(function (u) {
      humans.push({ id: u.id, name: u.displayName || u.username,
        role: ctx && ctx.roleName ? ctx.roleName(u.roleKey) : (u.roleKey || 'فريق') });
    });
    (db.users || []).forEach(function (u) {
      var t = db.tenants[u.tenantId];
      humans.push({ id: u.id, name: u.displayName || u.username,
        role: 'مستخدم منشأة' + (t ? ' — ' + t.company : '') });
    });
    return humans;
  }
  function assigneeOptions(db, ctx, stage) {
    var current = stage.assigneeType === 'human' ? 'human:' + stage.assigneeId : 'agent:' + stage.agentKey;
    var html = '<optgroup label="وكلاء ذكاء اصطناعي (19)">' + AGENTS.map(function (a) {
      return '<option value="agent:' + a.key + '"' + (current === 'agent:' + a.key ? ' selected' : '') + '>' + esc(a.name) + '</option>';
    }).join('') + '</optgroup>';
    var humans = humansList(db, ctx);
    if (humans.length) html += '<optgroup label="موظفون بشريون">' + humans.map(function (h) {
      return '<option value="human:' + esc(h.id) + '"' + (current === 'human:' + h.id ? ' selected' : '') + '>' +
        esc(h.name) + ' — ' + esc(h.role) + '</option>';
    }).join('') + '</optgroup>';
    html += '<option value="free:"' + (stage.assigneeType === 'human' && !humans.some(function (h) { return h.id === stage.assigneeId; }) ? ' selected' : '') +
      '>اسم حر (اكتبه في الحقل المجاور)</option>';
    return html;
  }
  function stageEditFormHtml(task, tenant, stage, mode, opts) {
    var manage = !!opts.manage;
    return '<form class="wf-stage-edit" data-wf-stage-form data-mode="' + mode + '" data-tenant="' + esc(tenant.id) +
      '" data-task="' + esc(task.id) + '" data-stage="' + esc(stage.id) + '">' +
      '<label>الحالة<select name="status">' + Object.keys(STAGE_STATUS).map(function (s) {
        return '<option value="' + s + '"' + (s === stage.status ? ' selected' : '') + '>' + esc(STAGE_STATUS[s]) + '</option>';
      }).join('') + '</select></label>' +
      (manage
        ? '<label>المسند إليه<select name="assignee">' + assigneeOptions(opts.db, opts.ctx, stage) + '</select></label>' +
          '<label>اسم حر<input name="freeName" maxlength="80" placeholder="عند اختيار اسم حر" value="' +
          esc(stage.assigneeType === 'human' ? stage.assigneeName : '') + '"></label>' +
          '<label>الموعد<input name="dueDate" type="date" value="' + esc(stage.dueDate || '') + '"></label>' +
          '<label class="wf-span2">ملاحظات<textarea name="notes" rows="2" maxlength="1000">' + esc(stage.notes || '') + '</textarea></label>'
        : '') +
      '<label class="wf-span2">المخرجات<textarea name="output" rows="2" maxlength="1500" placeholder="رابط أو وصف الناتج المسلّم">' +
      esc(stage.output || '') + '</textarea></label>' +
      '<button type="submit" class="btn btn-green btn-sm">حفظ المرحلة</button></form>';
  }
  function taskCardHtml(task, tenant, mode, opts) {
    opts = opts || {};
    var pct = taskProgress(task);
    var stages = opts.onlyStages || task.stages;
    return '<article class="wf-task">' +
      '<div class="wf-task-head"><div><b>' + esc(task.title) + '</b>' +
      '<small>' + esc((GOALS[task.goal] || {}).name || task.goal) + ' · ' + esc(task.clientName || tenant.company) +
      ' · أُنشئت ' + esc(fmtDate(task.createdAt)) + ' بواسطة ' + esc(task.createdBy || '—') +
      (task.dueDate ? ' · الموعد النهائي ' + esc(fmtDate(task.dueDate)) : '') +
      (task.fileIds && task.fileIds.length ? ' · ملفات مرتبطة: ' + task.fileIds.length : '') + '</small></div>' +
      statusBadge(computeTaskStatus(task)) + '</div>' +
      '<div class="wf-progress"><div class="wf-bar"><i style="width:' + pct + '%"></i></div><b>' + pct + '%</b>' +
      '<small>' + task.stages.filter(function (s) { return s.status === 'done'; }).length + ' من ' + task.stages.length + ' مراحل مكتملة</small></div>' +
      '<ol class="wf-stages">' + stages.map(function (stage) {
        return stageCardHtml(task, tenant, stage, mode, opts);
      }).join('') + '</ol>' +
      (opts.manage
        ? '<form class="wf-add-stage" data-wf-add-stage data-mode="' + mode + '" data-tenant="' + esc(tenant.id) +
          '" data-task="' + esc(task.id) + '"><input name="title" required maxlength="120" placeholder="عنوان مرحلة جديدة">' +
          '<select name="agentKey">' + AGENTS.map(function (a) {
            return '<option value="' + a.key + '">' + esc(a.name) + '</option>';
          }).join('') + '</select><button type="submit" class="btn btn-dark btn-sm">إضافة مرحلة</button></form>'
        : '') +
      '<details class="wf-timeline-box"><summary>الخط الزمني للمهمة (' + (task.events || []).length + ' حدثًا)</summary>' +
      timelineHtml(task) + '</details></article>';
  }

  /* ---------- منظور العميل ---------- */
  function renderClient(ctx) {
    ctxs.client = ctx || null;
    var box = $('wfClientBox'), studioBox = $('wfStudioBox');
    if (!box && !studioBox) return;
    if (!ctx || !ctx.tenant) {
      var explain = '<p class="wf-empty">خط سير مهامك واستوديو الداشبورد يظهران بعد تسجيل الدخول بمساحة منشأتك. ' +
        'سجّل منشأة جديدة أو ادخل بحسابك، ثم جرّب زر البيانات التجريبية داخل لوحة التحكم.</p>';
      if (box) box.innerHTML = explain;
      if (studioBox) studioBox.innerHTML = explain;
      return;
    }
    var tenant = ensureTenant(ctx.tenant);
    var pre = ui.clientPrefill || {};
    if (box) {
      box.innerHTML =
        '<div class="wf-toolbar"><p>تابع مهام منشأتك مرحلةً مرحلة: من يعمل عليها من وكلاء العالم الرقمي أو فريقنا، ' +
        'وأين وصلت، واعتمد أي مرحلة بانتظار اعتمادك أو اطلب تعديلها.</p>' +
        '<button type="button" class="btn btn-gold btn-sm" data-wf-demo="client">بيانات تجريبية: مهمة داشبورد كاملة</button></div>' +
        '<form class="wf-create" data-wf-create data-mode="client" id="wfClientCreate">' +
        '<label class="wf-span2">عنوان المهمة *<input name="title" required maxlength="140" placeholder="مثال: داشبورد مبيعات الفروع" value="' + esc(pre.title || '') + '"></label>' +
        '<label>الهدف<select name="goal" data-wf-goal>' + goalOptions(pre.goal || 'dashboard') + '</select></label>' +
        '<label>الموعد النهائي<input name="dueDate" type="date"></label>' +
        '<div class="wf-span2 wf-goal-preview" data-wf-goal-preview>' + goalPreviewHtml(pre.goal || 'dashboard') + '</div>' +
        '<fieldset class="wf-span2 wf-files"><legend>ملفات مرتبطة بالمهمة</legend>' +
        fileCheckboxes(tenant, pre.fileId ? [pre.fileId] : [], 'fileIds') + '</fieldset>' +
        '<button type="submit" class="btn btn-green">إنشاء المهمة بخط سير الوكلاء</button></form>' +
        (tenant.tasks.length
          ? tenant.tasks.slice().reverse().map(function (task) {
              return taskCardHtml(task, tenant, 'client', { canApprove: true });
            }).join('')
          : '<p class="wf-empty">لا مهام بعد. أنشئ أول مهمة من النموذج أعلاه، أو اضغط زر البيانات التجريبية لرؤية مهمة داشبورد كاملة فورًا.</p>');
    }
    renderStudio('client');
  }

  /* ---------- منظور الأدمن ---------- */
  function renderAdmin(ctx) {
    ctxs.admin = ctx || null;
    var box = $('wfAdminBox'), studioBox = $('wfAdminStudioBox');
    if (!box && !studioBox) return;
    if (!ctx || !ctx.admin) {
      var explain = '<p class="wf-empty">سجّل دخولك بحساب الأدمن لعرض خط سير الوكلاء.</p>';
      if (box) box.innerHTML = explain;
      if (studioBox) studioBox.innerHTML = explain;
      return;
    }
    var db = ctx.db, perms = ctx.perms || [];
    var canView = perms.indexOf('workflow.view') !== -1;
    var canManage = perms.indexOf('workflow.manage') !== -1;
    var canApprove = perms.indexOf('workflow.approve') !== -1;
    if (!canView && !canManage) {
      var denied = '<p class="wf-empty">دورك الحالي لا يملك صلاحية workflow.view، فلا يظهر لك خط سير الوكلاء. ' +
        'اطلب من المالك منحها من مصفوفة الصلاحيات.</p>';
      if (box) box.innerHTML = denied;
      if (studioBox) studioBox.innerHTML = denied;
      return;
    }
    var tenants = Object.keys(db.tenants).map(function (id) { return ensureTenant(db.tenants[id]); });
    if (box) {
      var html = '<div class="wf-toolbar"><p>' +
        (canManage
          ? 'كل مهام المنشآت ومراحلها: أنشئ وأسند لوكيل من الـ19 أو لموظف بشري، وحدّث الحالة والموعد والملاحظات والمخرجات. كل تغيير يُسجَّل في الخط الزمني.'
          : 'وضع تجريبي بصلاحية عرض فقط: ترى فقط المراحل المسندة إليك (' + esc(ctx.admin.displayName) +
            ') وتحدّث حالتها ومخرجاتها، دون إسناد لغيرك.') + '</p>' +
        (canManage ? '<button type="button" class="btn btn-gold btn-sm" data-wf-demo="admin">بيانات تجريبية: مهمة داشبورد كاملة</button>' : '') + '</div>';
      if (canManage) {
        var createTenant = tenants.filter(function (t) { return t.id === ui.adminCreateTenant; })[0] || tenants[0];
        html += tenants.length
          ? '<form class="wf-create" data-wf-create data-mode="admin">' +
            '<label>المنشأة<select name="tenantId" data-wf-admin-tenant>' + tenants.map(function (t) {
              return '<option value="' + esc(t.id) + '"' + (createTenant && t.id === createTenant.id ? ' selected' : '') + '>' + esc(t.company) + '</option>';
            }).join('') + '</select></label>' +
            '<label class="wf-span2">عنوان المهمة *<input name="title" required maxlength="140" placeholder="مثال: دراسة جدوى فرع جديد"></label>' +
            '<label>الهدف<select name="goal" data-wf-goal>' + goalOptions('dashboard') + '</select></label>' +
            '<label>الموعد النهائي<input name="dueDate" type="date"></label>' +
            '<div class="wf-span2 wf-goal-preview" data-wf-goal-preview>' + goalPreviewHtml('dashboard') + '</div>' +
            '<fieldset class="wf-span2 wf-files"><legend>ملفات مرتبطة من ملفات المنشأة</legend>' +
            (createTenant ? fileCheckboxes(createTenant, [], 'fileIds') : '') + '</fieldset>' +
            '<button type="submit" class="btn btn-green">إنشاء مهمة وإسناد مراحلها للوكلاء</button></form>'
          : '<p class="wf-empty">لا منشآت بعد. اضغط زر البيانات التجريبية لإنشاء منشأة ومهمة داشبورد كاملة فورًا.</p>';
        html += '<div class="wf-filters"><label>تصفية بالمنشأة<select data-wf-filter-tenant>' +
          '<option value="">كل المنشآت</option>' + tenants.map(function (t) {
            return '<option value="' + esc(t.id) + '"' + (ui.adminTenantFilter === t.id ? ' selected' : '') + '>' + esc(t.company) + '</option>';
          }).join('') + '</select></label>' +
          '<label>تصفية بحالة المهمة<select data-wf-filter-status><option value="">كل الحالات</option>' +
          Object.keys(TASK_STATUS).map(function (s) {
            return '<option value="' + s + '"' + (ui.adminStatusFilter === s ? ' selected' : '') + '>' + esc(TASK_STATUS[s]) + '</option>';
          }).join('') + '</select></label></div>';
      }
      var cards = [];
      tenants.forEach(function (tenant) {
        if (canManage && ui.adminTenantFilter && tenant.id !== ui.adminTenantFilter) return;
        tenant.tasks.slice().reverse().forEach(function (task) {
          if (canManage) {
            if (ui.adminStatusFilter && computeTaskStatus(task) !== ui.adminStatusFilter) return;
            cards.push(taskCardHtml(task, tenant, 'admin',
              { manage: true, editable: true, canApprove: canApprove, db: db, ctx: ctx }));
          } else {
            var mine = task.stages.filter(function (s) {
              return s.assigneeType === 'human' &&
                (s.assigneeId === ctx.admin.id || s.assigneeName === ctx.admin.displayName ||
                 s.assigneeName === ctx.admin.username);
            });
            if (mine.length) cards.push(taskCardHtml(task, tenant, 'admin',
              { editable: true, onlyStages: mine, db: db, ctx: ctx }));
          }
        });
      });
      html += cards.length ? cards.join('') :
        '<p class="wf-empty">' + (canManage
          ? 'لا مهام مطابقة. أنشئ مهمة من النموذج أعلاه أو جرّب البيانات التجريبية.'
          : 'لا مراحل مسندة إليك حاليًا. عندما يُسند إليك مدير العمليات مرحلة ستظهر هنا لتحدّث حالتها ومخرجاتها.') + '</p>';
      box.innerHTML = html;
    }
    if (canManage || perms.indexOf('reports.manage') !== -1) renderStudio('admin');
    else if (studioBox) studioBox.innerHTML = '<p class="wf-empty">استوديو الداشبورد في الأدمن يحتاج صلاحية workflow.manage أو reports.manage، ' +
      'حتى لا تظهر بيانات المنشآت لأدوار العرض فقط. مراحلُك المسندة إليك ظاهرة أعلاه.</p>';
  }

  /* ---------- استوديو الداشبورد ---------- */
  function studioTenant(mode) {
    var ctx = ctxs[mode];
    if (!ctx) return null;
    if (mode === 'client') return ensureTenant(ctx.tenant);
    var tenants = Object.keys(ctx.db.tenants).map(function (id) { return ensureTenant(ctx.db.tenants[id]); });
    var st = studio.admin;
    var t = tenants.filter(function (x) { return x.id === st.tenantId; })[0] || tenants[0] || null;
    if (t) st.tenantId = t.id;
    return t;
  }
  function studioDataset(mode, tenant) {
    var st = studio[mode];
    if (!tenant) return { dataset: null, file: null, note: '' };
    if (st.source === 'upload')
      return { dataset: st.uploadDataset, file: null, note: st.uploadDataset ? 'مصدر مباشر داخل الاستوديو: ' + st.uploadName + ' (لا يُحفظ الملف الأصلي).' : '' };
    var files = tenant.files;
    var file = files.filter(function (f) { return 'file:' + f.id === st.source; })[0];
    if (!file) {
      file = files.filter(function (f) { return fileDataset(f); })[0] || files[0] || null;
      if (file) st.source = 'file:' + file.id;
    }
    if (!file) return { dataset: null, file: null, note: '' };
    var ds = fileDataset(file);
    if (ds) return { dataset: ds, file: file, note: 'من ملف «' + file.name + '»: ' + ds.rows.length + ' صفًا × ' + ds.headers.length + ' عمودًا محفوظة من تحليل الرفع.' };
    var fb = fallbackDataset(file);
    return { dataset: fb.dataset, file: file, note: fb.note };
  }
  function renderStudio(mode) {
    var box = $(mode === 'client' ? 'wfStudioBox' : 'wfAdminStudioBox');
    var ctx = ctxs[mode];
    if (!box || !ctx) return;
    var st = studio[mode];
    var tenant = studioTenant(mode);
    if (!tenant) {
      box.innerHTML = '<p class="wf-empty">لا منشأة بعد. أنشئ بيانات تجريبية من خط سير الوكلاء أو سجّل منشأة أولًا، ثم عُد للاستوديو.</p>' +
        '<button type="button" class="btn btn-gold btn-sm" data-wf-demo="' + mode + '">بيانات تجريبية: مهمة داشبورد كاملة</button>';
      return;
    }
    if (!st.company) st.company = tenant.company;
    var resolved = studioDataset(mode, tenant);
    var ds = resolved.dataset;
    var colors = templateColors(st.template, st.colors);
    var numeric = ds ? numericColumns(ds) : [];
    var cats = ds ? categoryColumns(ds) : [];
    if (ds && ds.headers.length) {
      if (st.valIdx == null || !ds.headers[st.valIdx] || !numeric.some(function (n) { return n.index === st.valIdx; }))
        st.valIdx = numeric.length ? numeric[0].index : ds.headers.length - 1;
      if (st.catIdx == null || !ds.headers[st.catIdx] || st.catIdx === st.valIdx)
        st.catIdx = cats.length ? cats[0].index : 0;
    }
    var tenants = mode === 'admin'
      ? Object.keys(ctx.db.tenants).map(function (id) { return ensureTenant(ctx.db.tenants[id]); }) : [tenant];
    var stageOptions = ['<option value="">بدون ربط بمرحلة</option>'];
    tenant.tasks.forEach(function (task) {
      task.stages.forEach(function (stage) {
        var v = tenant.id + '|' + task.id + '|' + stage.id;
        stageOptions.push('<option value="' + esc(v) + '"' + (st.linkStage === v ? ' selected' : '') + '>' +
          esc(trunc(task.title, 40)) + ' ← ' + esc(trunc(stage.title, 40)) + ' (' + esc(STAGE_STATUS[stage.status]) + ')</option>');
      });
    });
    var reports = tenant.reports.filter(function (r) { return r.kind === 'dashboard'; }).slice().reverse();
    box.innerHTML =
      '<p class="wf-studio-intro">ابنِ داشبورد من ملف Excel/CSV حقيقي: اختر المصدر والقالب والأعمدة، عدّل الألوان والشعار، ' +
      'ثم صدّر HTML مستقلًا أو احفظه تقريرًا واربطه بمرحلة مهمة ليصل العميل للاعتماد.</p>' +
      (st.error ? '<p class="wf-error" role="alert">' + esc(st.error) + '</p>' : '') +
      (st.msg ? '<p class="wf-msg" role="status">' + esc(st.msg) + '</p>' : '') +
      '<form class="wf-studio-controls" data-wf-studio data-mode="' + mode + '">' +
      (mode === 'admin'
        ? '<label>المنشأة<select name="tenantId" data-wf-studio-tenant>' + tenants.map(function (t) {
            return '<option value="' + esc(t.id) + '"' + (t.id === tenant.id ? ' selected' : '') + '>' + esc(t.company) + '</option>';
          }).join('') + '</select></label>' : '') +
      '<label>مصدر البيانات<select name="source" data-wf-studio-source>' +
      tenant.files.map(function (f) {
        return '<option value="file:' + esc(f.id) + '"' + (st.source === 'file:' + f.id ? ' selected' : '') + '>' +
          esc(trunc(f.name, 60)) + (fileDataset(f) ? ' (بيانات جاهزة)' : ' (بلا بيانات محفوظة)') + '</option>';
      }).join('') +
      '<option value="upload"' + (st.source === 'upload' ? ' selected' : '') + '>رفع مباشر داخل الاستوديو…</option></select></label>' +
      '<label>رفع Excel/CSV مباشرة<input type="file" name="upload" accept=".xlsx,.xls,.csv" data-wf-studio-upload></label>' +
      '<label>القالب<select name="template" data-wf-studio-template>' + Object.keys(TEMPLATES).map(function (k) {
        return '<option value="' + k + '"' + (st.template === k ? ' selected' : '') + '>' + esc(TEMPLATES[k].name) + '</option>';
      }).join('') + '</select></label>' +
      '<label>عنوان الداشبورد<input name="title" maxlength="120" placeholder="داشبورد مبيعات الفروع" value="' + esc(st.title) + '" data-wf-studio-title></label>' +
      '<label>اسم المنشأة في الداشبورد<input name="company" maxlength="120" value="' + esc(st.company) + '" data-wf-studio-company></label>' +
      '<label>شعار/صورة العميل (png/jpg/webp)<input type="file" name="logo" accept=".png,.jpg,.jpeg,.webp" data-wf-studio-logo></label>' +
      (ds && ds.headers.length
        ? '<label>عمود التصنيف<select name="catIdx" data-wf-studio-cat>' + ds.headers.map(function (h, i) {
            return '<option value="' + i + '"' + (st.catIdx === i ? ' selected' : '') + '>' + esc(h) + '</option>';
          }).join('') + '</select></label>' +
          '<label>عمود القيمة<select name="valIdx" data-wf-studio-val>' + ds.headers.map(function (h, i) {
            return '<option value="' + i + '"' + (st.valIdx === i ? ' selected' : '') + '>' + esc(h) + '</option>';
          }).join('') + '</select></label>'
        : '') +
      '<label>اللون الأساسي<input type="color" name="primary" value="' + colors.primary + '" data-wf-studio-color="primary"></label>' +
      '<label>اللون المميز<input type="color" name="accent" value="' + colors.accent + '" data-wf-studio-color="accent"></label>' +
      '<label>لون الخلفية<input type="color" name="bg" value="' + colors.bg + '" data-wf-studio-color="bg"></label>' +
      '<label class="wf-span2">ربط الحفظ بمرحلة مهمة<select name="linkStage" data-wf-studio-link>' + stageOptions.join('') + '</select></label>' +
      '<label class="wf-check"><input type="checkbox" name="awaiting" data-wf-studio-awaiting' + (st.awaiting ? ' checked' : '') +
      '> جعل المرحلة المرتبطة «بانتظار اعتماد العميل» عند الحفظ</label>' +
      '<div class="wf-studio-actions wf-span2">' +
      '<button type="button" class="btn btn-dark btn-sm" data-wf-studio-export data-mode="' + mode + '"' + (ds ? '' : ' disabled') + '>تصدير HTML مستقل</button>' +
      '<button type="button" class="btn btn-green btn-sm" data-wf-studio-save data-mode="' + mode + '"' + (ds ? '' : ' disabled') + '>حفظ تقرير داشبورد وربطه</button>' +
      (st.logo ? '<button type="button" class="btn btn-dark btn-sm" data-wf-studio-logo-clear data-mode="' + mode + '">إزالة الشعار</button>' : '') +
      '</div></form>' +
      (resolved.note ? '<p class="wf-note">' + esc(resolved.note) + '</p>' : '') +
      (ds && ds.rows.length
        ? '<div class="wf-preview">' + dashboardBodyHtml({ dataset: ds, catIdx: st.catIdx, valIdx: st.valIdx,
            colors: colors, company: st.company, logo: st.logo,
            title: st.title || 'داشبورد مؤشرات ' + tenant.company }) + '</div>'
        : '<p class="wf-empty">لا بيانات للمعاينة بعد: ارفع ملف Excel/CSV في ملفات المشروع (ستُحفظ مجموعة بياناته تلقائيًا) ' +
          'أو ارفعه مباشرة داخل الاستوديو أعلاه، أو اضغط زر البيانات التجريبية في خط السير.</p>') +
      (reports.length
        ? '<h3 class="wf-reports-title">تقارير داشبورد محفوظة لهذه المنشأة</h3><ul class="wf-reports">' +
          reports.map(function (r) {
            return '<li><b>' + esc(r.title) + '</b> <small>' + esc(fmtDateTime(r.createdAt)) + ' · قالب ' +
              esc((TEMPLATES[r.template] || {}).name || r.template || '—') +
              (r.summary && r.summary.rows != null ? ' · ' + r.summary.rows + ' صفًا' : '') + '</small></li>';
          }).join('') + '</ul>'
        : '');
  }

  /* ---------- البيانات التجريبية الجاهزة ---------- */
  function ensureDemo(db, tenant, actor, human) {
    ensureTenant(tenant);
    var now = Date.now();
    var file = tenant.files.filter(function (f) { return f.wfDemo; })[0];
    if (!file) {
      var ds = sampleDataset();
      file = { id: uid('fl'), name: 'مبيعات-الفروع-تجريبي.xlsx', ext: 'xlsx', kind: 'xlsx',
        category: 'spreadsheet', categoryLabel: 'جداول بيانات', size: 18432, uploadedAt: now, wfDemo: true,
        summary: { lines: ['عدد الأوراق: 1', 'ملف عينة مدمج لتجربة خط السير والاستوديو.'],
          sheets: [{ name: 'المبيعات', rows: ds.rows.length + 1, cols: ds.headers.length }],
          preview: [ds.headers].concat(ds.rows.slice(0, 4)),
          numeric: numericColumns(ds).map(function (n) {
            return { column: n.header, count: n.count, sum: n.sum, avg: n.avg, max: n.max, min: n.min };
          }),
          components: [], keys: [], entries: [], totalEntries: 0, note: '', dataset: ds },
        thumb: '' };
      tenant.files.push(file);
    }
    var task = tenant.tasks.filter(function (t) { return t.wfDemo; })[0];
    var report = tenant.reports.filter(function (r) { return r.wfDemo; })[0];
    if (!task) {
      task = createTask({ title: 'داشبورد مبيعات الفروع (تجريبي)', goal: 'dashboard',
        clientName: tenant.company, createdBy: actor, fileIds: [file.id],
        dueDate: new Date(now + 5 * 86400000).toISOString().slice(0, 10), now: now - 2 * 86400000 });
      task.wfDemo = true;
      var s = task.stages;
      s[0].status = 'done'; s[0].output = 'استُخرجت مجموعة البيانات: 16 صفًا × 5 أعمدة، ولا قيم مفقودة.';
      s[1].status = 'done'; s[1].output = 'نُظّفت أسماء الفروع ووُحّدت الشهور.';
      s[2].status = 'running'; s[2].notes = 'قالب تنفيذي كحلي/ذهبي مع هوية المنشأة.';
      if (human) {
        s[2].assigneeType = 'human'; s[2].assigneeId = human.id;
        s[2].assigneeName = human.name; s[2].assigneeRole = human.role;
      }
      s[3].status = 'awaiting_client';
      s[3].output = 'داشبورد جاهز في الاستوديو أسفل الصفحة: مبيعات الفروع والطلبات ومتوسط الفاتورة.';
      s[4].status = 'waiting'; s[5].status = 'waiting'; s[6].status = 'waiting';
      addEvent(task, agentByKey('data_bi').name, 'اكتملت مرحلة «' + s[0].title + '»: ' + s[0].output, 'output', now - 86400000);
      addEvent(task, agentByKey('automation_ai').name, 'اكتملت مرحلة «' + s[1].title + '» وأُسندت مرحلة التصميم إلى ' + s[2].assigneeName + '.', 'assign', now - 20 * 3600000);
      addEvent(task, agentByKey('data_bi').name, 'أُنتج الداشبورد في الاستوديو وأصبحت مرحلة «' + s[3].title + '» بانتظار اعتماد العميل.', 'output', now - 3600000);
      refreshTask(task);
      tenant.tasks.push(task);
    }
    if (!report) {
      var ds2 = fileDataset(file) || sampleDataset();
      var k = kpisFor(ds2, 2);
      report = { id: uid('rep'), kind: 'dashboard', title: 'داشبورد مبيعات الفروع (تجريبي)',
        createdAt: now, template: 'executive', fileId: file.id, taskId: task.id, wfDemo: true,
        summary: { company: tenant.company, rows: ds2.rows.length, cols: ds2.headers.length,
          catHeader: ds2.headers[0], valHeader: ds2.headers[2], kpis: k, top: aggregate(ds2, 0, 2, 8) } };
      tenant.reports.push(report);
      task.dashboardReportId = report.id;
    }
    return { file: file, task: task, report: report };
  }
  function showNoticeFallback(msg) {
    var el = $('notice');
    if (el) { el.textContent = msg; el.hidden = false; el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
  }
  function onDemo(mode) {
    var db = loadDbRaw();
    if (mode === 'client') {
      var sess = null;
      try { sess = JSON.parse(sessionStorage.getItem('dw_saas_session') || 'null'); } catch (e) { sess = null; }
      var user = sess && db.users.filter(function (u) { return u.id === sess.userId; })[0];
      var tenant = user && db.tenants[user.tenantId];
      if (!tenant || !sess || sess.expiresAt < Date.now()) {
        showNoticeFallback('البيانات التجريبية في مساحة المنشأة تحتاج جلسة منشأة: سجّل منشأة جديدة أو سجّل الدخول أولًا، ' +
          'ثم اضغط «بيانات تجريبية: مهمة داشبورد كاملة» داخل لوحة التحكم وستُنشأ المهمة والداشبورد في منشأتك فورًا.');
        return;
      }
      var demo = ensureDemo(db, tenant, user.displayName || user.username,
        { id: user.id, name: user.displayName || user.username, role: 'مسؤول المنشأة (موظف بشري تجريبي)' });
      try { saveDbRaw(db); } catch (e) { showNoticeFallback('امتلأت سعة التخزين المحلي، فتعذّر إنشاء البيانات التجريبية.'); return; }
      studio.client.source = 'file:' + demo.file.id;
      studio.client.company = tenant.company;
      studio.client.title = 'داشبورد مبيعات الفروع';
      studio.client.template = 'executive'; studio.client.colors = {};
      studio.client.catIdx = 0; studio.client.valIdx = 2;
      studio.client.linkStage = tenant.id + '|' + demo.task.id + '|' + demo.task.stages[3].id;
      studio.client.msg = 'الداشبورد التجريبي جاهز للمعاينة الآن، ومهمته في «خط سير مهامي» أعلاه بمرحلة بانتظار اعتمادك.';
      if (ctxs.client) { ctxs.client.db = db; ctxs.client.tenant = tenant; ctxs.client.save = function () { saveDbRaw(db); }; persist('client',
        'جاهز: مهمة داشبورد تجريبية بمراحل موزعة على الوكلاء وموظف بشري، وداشبورد جاهز للمعاينة في الاستوديو.'); }
      var el = $('wfStudioBox');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    /* أدمن */
    var asess = null;
    try { asess = JSON.parse(sessionStorage.getItem('dw_admin_session') || 'null'); } catch (e) { asess = null; }
    var admin = asess && (db.adminUsers || []).filter(function (u) { return u.id === asess.adminId; })[0];
    if (!admin || asess.expiresAt < Date.now()) {
      showNoticeFallback('سجّل دخولك بحساب الأدمن أولًا، ثم اضغط زر البيانات التجريبية في تبويب «خط سير الوكلاء».');
      return;
    }
    if (ctxs.admin && (ctxs.admin.perms || []).indexOf('workflow.manage') === -1) {
      showNoticeFallback('إنشاء البيانات التجريبية في الأدمن يحتاج صلاحية workflow.manage.');
      return;
    }
    var demoTenant = Object.keys(db.tenants).map(function (id) { return db.tenants[id]; })
      .filter(function (t) { return t.demoSeed || t.wfDemo; })[0];
    if (!demoTenant) {
      var now = Date.now();
      demoTenant = { id: uid('t'), company: 'منشأة تجريبية — خط سير الوكلاء', ownerName: 'عميل تجريبي',
        contact: 'demo@example.sa', city: 'الرياض', activity: 'تجارة تجزئة', planId: 'followup',
        createdAt: now, status: 'active', wfDemo: true,
        subscription: { status: 'active', periodStart: now, periodEnd: now + 30 * 86400000 },
        usage: { credits: 0, maint: 0, requests: 0 },
        invoices: [], tickets: [], reminders: [], projects: [], files: [], reports: [], tasks: [] };
      db.tenants[demoTenant.id] = demoTenant;
    }
    var roleLabel = ctxs.admin && ctxs.admin.roleName ? ctxs.admin.roleName(admin.roleKey) : (admin.roleKey || 'فريق');
    var ademo = ensureDemo(db, demoTenant, admin.displayName,
      { id: admin.id, name: admin.displayName, role: roleLabel });
    if (Array.isArray(db.adminLog))
      db.adminLog.unshift({ id: uid('log'), at: Date.now(), actor: admin.displayName,
        action: 'أنشأ/فتح بيانات تجريبية لخط سير الوكلاء في منشأة ' + demoTenant.company });
    try { saveDbRaw(db); } catch (e) { showNoticeFallback('امتلأت سعة التخزين المحلي، فتعذّر إنشاء البيانات التجريبية.'); return; }
    ui.adminTenantFilter = demoTenant.id;
    ui.adminCreateTenant = demoTenant.id;
    studio.admin.tenantId = demoTenant.id;
    studio.admin.source = 'file:' + ademo.file.id;
    studio.admin.company = demoTenant.company;
    studio.admin.title = 'داشبورد مبيعات الفروع';
    studio.admin.template = 'executive'; studio.admin.colors = {};
    studio.admin.catIdx = 0; studio.admin.valIdx = 2;
    studio.admin.linkStage = demoTenant.id + '|' + ademo.task.id + '|' + ademo.task.stages[3].id;
    studio.admin.msg = 'الداشبورد التجريبي جاهز للمعاينة الآن، ومهمته أعلاه بمراحل وكلاء + مرحلة مسندة إليك ومرحلة بانتظار اعتماد العميل.';
    var tab = document.querySelector('[data-tab="workflow"]');
    if (tab) tab.click();
    if (ctxs.admin) { ctxs.admin.db = db; ctxs.admin.save = function () { saveDbRaw(db); }; persist('admin',
      'جاهز: منشأة تجريبية بمهمة داشبورد كاملة وداشبورد جاهز للمعاينة في الاستوديو أسفل التبويب.'); }
    var box = $('wfAdminBox');
    if (box) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ---------- رفع مباشر وشعار ---------- */
  function magicKind(bytes) {
    function ascii(s, e) { return String.fromCharCode.apply(null, Array.prototype.slice.call(bytes, s, e)); }
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) return 'zip';
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf) return 'ole';
    if (bytes[0] === 0x89 && ascii(1, 4) === 'PNG') return 'png';
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
    if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
    return '';
  }
  function readStudioUpload(mode, file) {
    var st = studio[mode];
    st.error = ''; st.msg = '';
    var ext = String(file.name || '').split('.').pop().toLowerCase();
    if (['xlsx', 'xls', 'csv'].indexOf(ext) === -1) {
      st.error = 'الاستوديو يقبل Excel ‏(xlsx/xls) وCSV فقط. ملفات SVG والتنفيذية مرفوضة.';
      renderStudio(mode); return;
    }
    if (!file.size || file.size > 25 * 1024 * 1024) {
      st.error = 'الملف فارغ أو أكبر من 25MB حد الرفع المباشر في الاستوديو.';
      renderStudio(mode); return;
    }
    file.arrayBuffer().then(function (buffer) {
      var bytes = new Uint8Array(buffer), kind = magicKind(bytes);
      if ((ext === 'xlsx' && kind !== 'zip') || (ext === 'xls' && kind !== 'ole') ||
          (ext === 'csv' && bytes.indexOf(0) !== -1))
        throw new Error('محتوى الملف لا يطابق امتداده (.' + ext + ')؛ قد يكون تالفًا أو أُعيدت تسميته، فتم رفضه.');
      if (typeof XLSX === 'undefined') throw new Error('مكتبة قراءة Excel غير محمّلة في هذه الصفحة.');
      var wb = XLSX.read(bytes, { type: 'array' });
      var first = wb.Sheets[wb.SheetNames[0]];
      var rows = XLSX.utils.sheet_to_json(first, { header: 1, defval: '' });
      var ds = datasetFromRows(rows);
      if (!ds.headers.length || !ds.rows.length) throw new Error('لم يُعثر على صف عناوين وبيانات في أول ورقة.');
      st.uploadDataset = ds; st.uploadName = file.name; st.source = 'upload';
      st.catIdx = null; st.valIdx = null;
      st.msg = 'قُرئ «' + file.name + '» داخل متصفحك: ' + ds.rows.length + ' صفًا × ' + ds.headers.length +
        ' عمودًا (بحد 300×16). الملف الأصلي لم يُحفظ ولم يُرفع لخادم.';
      renderStudio(mode);
    }).catch(function (err) {
      st.error = err.message || 'تعذّرت قراءة الملف في الاستوديو.';
      renderStudio(mode);
    });
  }
  function readLogo(mode, file) {
    var st = studio[mode];
    st.error = ''; st.msg = '';
    var ext = String(file.name || '').split('.').pop().toLowerCase();
    if (['png', 'jpg', 'jpeg', 'webp'].indexOf(ext) === -1) {
      st.error = 'الشعار يقبل png/jpg/webp فقط، وSVG مرفوض لأنه قد يحمل سكربتات.';
      renderStudio(mode); return;
    }
    if (!file.size || file.size > 1.5 * 1024 * 1024) {
      st.error = 'حجم الشعار يجب ألا يتجاوز 1.5MB.';
      renderStudio(mode); return;
    }
    file.arrayBuffer().then(function (buffer) {
      var kind = magicKind(new Uint8Array(buffer));
      var expect = ext === 'jpeg' ? 'jpg' : ext;
      if (kind !== expect) throw new Error('محتوى صورة الشعار لا يطابق امتدادها، فتم رفضها.');
      return new Promise(function (resolve, reject) {
        var url = URL.createObjectURL(file), img = new Image();
        img.onload = function () {
          try {
            var scale = Math.min(1, 320 / Math.max(img.naturalWidth, img.naturalHeight, 1));
            var canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
            canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
            canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
            var dataUrl = canvas.toDataURL('image/png');
            if (dataUrl.length > 250000) dataUrl = canvas.toDataURL('image/jpeg', 0.82);
            if (dataUrl.length > 250000) dataUrl = canvas.toDataURL('image/jpeg', 0.6);
            URL.revokeObjectURL(url);
            if (dataUrl.length > 250000) reject(new Error('الشعار بعد التصغير ما زال أكبر من حد الحفظ المحلي (250 ألف حرف)؛ جرّب صورة أبسط أو أصغر.'));
            else resolve(dataUrl);
          } catch (e) { URL.revokeObjectURL(url); reject(e); }
        };
        img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('تعذّرت قراءة صورة الشعار.')); };
        img.src = url;
      });
    }).then(function (dataUrl) {
      st.logo = dataUrl;
      st.msg = 'أُضيف الشعار محليًا بعد تصغيره، وسيظهر في المعاينة والتصدير.';
      renderStudio(mode);
    }).catch(function (err) {
      st.error = err.message || 'تعذّرت إضافة الشعار.';
      renderStudio(mode);
    });
  }
  function download(name, content, type) {
    var url = URL.createObjectURL(new Blob([content], { type: type }));
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }
  function studioOpts(mode) {
    var st = studio[mode], tenant = studioTenant(mode);
    var resolved = studioDataset(mode, tenant);
    return { tenant: tenant, dataset: resolved.dataset, file: resolved.file,
      opts: { dataset: resolved.dataset, catIdx: st.catIdx, valIdx: st.valIdx,
        colors: templateColors(st.template, st.colors), company: st.company || tenant.company,
        logo: st.logo, title: st.title || 'داشبورد مؤشرات ' + tenant.company, createdAt: Date.now() } };
  }
  function saveStudioReport(mode) {
    var ctx = ctxs[mode], st = studio[mode];
    if (!ctx) return;
    if (mode === 'admin' && (ctx.perms || []).indexOf('workflow.manage') === -1 &&
        (ctx.perms || []).indexOf('reports.manage') === -1) {
      st.error = 'حفظ تقرير الداشبورد وربطه بمرحلة يحتاج صلاحية workflow.manage أو reports.manage في دورك.';
      renderStudio(mode); return;
    }
    var built = studioOpts(mode), tenant = ensureTenant(built.tenant), ds = built.dataset;
    if (!ds) { st.error = 'لا بيانات لحفظها بعد.'; renderStudio(mode); return; }
    var link = st.linkStage ? st.linkStage.split('|') : [];
    var task = link.length === 3 ? tenant.tasks.filter(function (t) { return t.id === link[1]; })[0] : null;
    var stage = task ? task.stages.filter(function (s) { return s.id === link[2]; })[0] : null;
    var report = { id: uid('rep'), kind: 'dashboard', title: built.opts.title,
      createdAt: Date.now(), template: st.template,
      fileId: built.file ? built.file.id : null, taskId: task ? task.id : null,
      summary: { company: built.opts.company, rows: ds.rows.length, cols: ds.headers.length,
        catHeader: ds.headers[st.catIdx], valHeader: ds.headers[st.valIdx],
        kpis: kpisFor(ds, st.valIdx), top: aggregate(ds, st.catIdx, st.valIdx, 8),
        source: built.file ? built.file.name : st.uploadName } };
    tenant.reports.push(report);
    if (task && stage) {
      stage.output = 'داشبورد «' + report.title + '» محفوظ كتقرير (' + report.id + ') بقالب ' +
        (TEMPLATES[st.template] || {}).name + '.';
      stage.updatedAt = Date.now();
      if (st.awaiting) stage.status = 'awaiting_client';
      task.dashboardReportId = report.id;
      var actor = mode === 'admin' ? ctx.admin.displayName : (ctx.user.displayName || tenant.ownerName);
      addEvent(task, actor, 'حُفظ داشبورد «' + report.title + '» من الاستوديو ورُبط بمرحلة «' + stage.title + '»' +
        (st.awaiting ? ' وأصبحت بانتظار اعتماد العميل.' : '.'), 'output');
      refreshTask(task);
    }
    st.msg = 'حُفظ التقرير في تقارير ' + tenant.company + (stage ? ' ورُبط بمرحلة «' + stage.title + '».' : '.');
    st.error = '';
    persist(mode, st.msg);
  }

  /* ---------- أحداث مفوّضة ---------- */
  function findTaskStage(ctx, tenantId, taskId, stageId) {
    var tenant = ensureTenant(ctx.db.tenants[tenantId] || (ctx.tenant && ctx.tenant.id === tenantId ? ctx.tenant : null));
    if (!tenant) return {};
    var task = tenant.tasks.filter(function (t) { return t.id === taskId; })[0];
    var stage = task && task.stages.filter(function (s) { return s.id === stageId; })[0];
    return { tenant: tenant, task: task, stage: stage };
  }
  function onClick(ev) {
    var demo = ev.target.closest('[data-wf-demo]');
    if (demo) { onDemo(demo.getAttribute('data-wf-demo')); return; }
    var fromFile = ev.target.closest('[data-wf-from-file]');
    if (fromFile) {
      var ctx = ctxs.client;
      if (!ctx || !ctx.tenant) return;
      var file = ensureTenant(ctx.tenant).files.filter(function (f) {
        return f.id === fromFile.getAttribute('data-wf-from-file');
      })[0];
      if (!file) return;
      ui.clientPrefill = { fileId: file.id,
        title: 'داشبورد من ملف: ' + String(file.name).replace(/\.[^.]+$/, ''),
        goal: file.category === 'spreadsheet' ? 'dashboard' : 'report' };
      renderClient(ctx);
      var form = $('wfClientCreate');
      if (form) { form.scrollIntoView({ behavior: 'smooth', block: 'center' }); form.querySelector('[name="title"]').focus(); }
      if (ctx.notice) ctx.notice('فُتح نموذج مهمة جديدة مرتبطة بملف «' + file.name + '» وبهدف مختار؛ راجع العنوان ثم أنشئ المهمة، وستظهر نتيجة استخراج الملف كمدخلات لمرحلة البيانات.');
      return;
    }
    var exp = ev.target.closest('[data-wf-studio-export]');
    if (exp) {
      var mode = exp.getAttribute('data-mode'), built = studioOpts(mode);
      if (!built.dataset) return;
      download((built.opts.title || 'داشبورد').replace(/[\\/:*?"<>|]/g, '-') + '.html',
        dashboardExportHtml(built.opts), 'text/html;charset=utf-8');
      studio[mode].msg = 'صُدّر الداشبورد ملف HTML مستقلًا (CSS ورسوم SVG مضمّنة، بلا سكربتات).';
      renderStudio(mode);
      return;
    }
    var save = ev.target.closest('[data-wf-studio-save]');
    if (save) { saveStudioReport(save.getAttribute('data-mode')); return; }
    var clearLogo = ev.target.closest('[data-wf-studio-logo-clear]');
    if (clearLogo) {
      var m = clearLogo.getAttribute('data-mode');
      studio[m].logo = ''; renderStudio(m);
    }
  }
  function onChange(ev) {
    var el = ev.target;
    if (el.matches('[data-wf-goal]')) {
      var form = el.closest('form');
      var preview = form && form.querySelector('[data-wf-goal-preview]');
      if (preview) preview.innerHTML = goalPreviewHtml(el.value);
      return;
    }
    if (el.matches('[data-wf-admin-tenant]')) { ui.adminCreateTenant = el.value; renderAdmin(ctxs.admin); return; }
    if (el.matches('[data-wf-filter-tenant]')) { ui.adminTenantFilter = el.value; renderAdmin(ctxs.admin); return; }
    if (el.matches('[data-wf-filter-status]')) { ui.adminStatusFilter = el.value; renderAdmin(ctxs.admin); return; }
    var studioForm = el.closest('[data-wf-studio]');
    if (!studioForm) return;
    var mode = studioForm.getAttribute('data-mode'), st = studio[mode];
    st.error = '';
    if (el.matches('[data-wf-studio-tenant]')) {
      st.tenantId = el.value; st.source = ''; st.company = ''; st.linkStage = '';
      st.catIdx = null; st.valIdx = null;
    } else if (el.matches('[data-wf-studio-source]')) {
      st.source = el.value; st.catIdx = null; st.valIdx = null;
      if (el.value === 'upload' && !st.uploadDataset)
        st.msg = 'اختر ملف Excel/CSV من حقل «رفع Excel/CSV مباشرة» ليُقرأ داخل متصفحك.';
    } else if (el.matches('[data-wf-studio-upload]')) {
      if (el.files && el.files[0]) readStudioUpload(mode, el.files[0]);
      return;
    } else if (el.matches('[data-wf-studio-logo]')) {
      if (el.files && el.files[0]) readLogo(mode, el.files[0]);
      return;
    } else if (el.matches('[data-wf-studio-template]')) {
      st.template = el.value; st.colors = {};
    } else if (el.matches('[data-wf-studio-title]')) st.title = el.value.trim();
    else if (el.matches('[data-wf-studio-company]')) st.company = el.value.trim();
    else if (el.matches('[data-wf-studio-cat]')) st.catIdx = Number(el.value);
    else if (el.matches('[data-wf-studio-val]')) st.valIdx = Number(el.value);
    else if (el.matches('[data-wf-studio-color]')) {
      if (validHex(el.value)) st.colors[el.getAttribute('data-wf-studio-color')] = el.value;
      else { st.error = 'لون غير صالح؛ اختر لونًا بصيغة hex من منتقي الألوان.'; }
    } else if (el.matches('[data-wf-studio-link]')) st.linkStage = el.value;
    else if (el.matches('[data-wf-studio-awaiting]')) st.awaiting = el.checked;
    else return;
    renderStudio(mode);
  }
  function onSubmit(ev) {
    var form = ev.target;
    if (form.matches('[data-wf-create]')) {
      ev.preventDefault();
      var mode = form.getAttribute('data-mode'), ctx = ctxs[mode];
      if (!ctx) return;
      var f = new FormData(form);
      var tenant = mode === 'client' ? ensureTenant(ctx.tenant)
        : ensureTenant(ctx.db.tenants[String(f.get('tenantId') || '')]);
      if (!tenant) return;
      if (mode === 'admin' && (ctx.perms || []).indexOf('workflow.manage') === -1) {
        if (ctx.notice) ctx.notice('إنشاء المهام في الأدمن يحتاج صلاحية workflow.manage.');
        return;
      }
      var actor = mode === 'admin' ? ctx.admin.displayName : (ctx.user.displayName || tenant.ownerName);
      var task = createTask({ title: String(f.get('title') || '').trim(), goal: String(f.get('goal') || 'dashboard'),
        clientName: tenant.company, createdBy: actor,
        fileIds: f.getAll('fileIds').map(String), dueDate: String(f.get('dueDate') || '') });
      if (!task.title) return;
      tenant.tasks.push(task);
      ui.clientPrefill = null;
      persist(mode, 'أُنشئت مهمة «' + task.title + '» بخط سير من ' + task.stages.length + ' مراحل موزعة على الوكلاء.');
      return;
    }
    if (form.matches('[data-wf-approve-form]')) {
      ev.preventDefault();
      var m2 = form.getAttribute('data-mode'), ctx2 = ctxs[m2];
      if (!ctx2) return;
      if (m2 === 'admin' && (ctx2.perms || []).indexOf('workflow.approve') === -1) {
        if (ctx2.notice) ctx2.notice('اعتماد المراحل نيابة عن العميل يحتاج صلاحية workflow.approve.');
        return;
      }
      var found = findTaskStage(ctx2, form.getAttribute('data-tenant'),
        form.getAttribute('data-task'), form.getAttribute('data-stage'));
      if (!found.task || !found.stage) return;
      var fd;
      try { fd = new FormData(form, ev.submitter || undefined); } catch (e) { fd = new FormData(form); }
      var decision = (ev.submitter && ev.submitter.value) || fd.get('decision') || 'approve';
      var comment = String(fd.get('comment') || '').trim();
      var actor2 = m2 === 'admin' ? ctx2.admin.displayName + ' (نيابة عن العميل)'
        : (ctx2.user.displayName || found.tenant.ownerName);
      if (decision === 'approve') {
        approveStage(found.task, found.stage.id, actor2);
        persist(m2, 'اعتُمدت مرحلة «' + found.stage.title + '» وبدأت المرحلة التالية إن وجدت.');
      } else {
        requestStageChange(found.task, found.stage.id, actor2, comment);
        persist(m2, 'أُعيدت مرحلة «' + found.stage.title + '» للتنفيذ مع طلب التعديل.');
      }
      return;
    }
    if (form.matches('[data-wf-stage-form]')) {
      ev.preventDefault();
      var m3 = form.getAttribute('data-mode'), ctx3 = ctxs[m3];
      if (!ctx3) return;
      var perms = ctx3.perms || [];
      var manage = perms.indexOf('workflow.manage') !== -1;
      var found3 = findTaskStage(ctx3, form.getAttribute('data-tenant'),
        form.getAttribute('data-task'), form.getAttribute('data-stage'));
      if (!found3.task || !found3.stage) return;
      var stage = found3.stage, task3 = found3.task;
      if (!manage) {
        var mine = stage.assigneeType === 'human' &&
          (stage.assigneeId === ctx3.admin.id || stage.assigneeName === ctx3.admin.displayName);
        if (!mine || perms.indexOf('workflow.view') === -1) {
          if (ctx3.notice) ctx3.notice('تحدّث فقط المراحل المسندة إليك وبصلاحية workflow.view (وضع تجريبي في الواجهة).');
          return;
        }
      }
      var f3 = new FormData(form), changes = [];
      var newStatus = String(f3.get('status') || stage.status);
      if (Object.keys(STAGE_STATUS).indexOf(newStatus) !== -1 && newStatus !== stage.status) {
        changes.push('الحالة من «' + STAGE_STATUS[stage.status] + '» إلى «' + STAGE_STATUS[newStatus] + '»');
        stage.status = newStatus;
      }
      var newOutput = String(f3.get('output') || '').trim();
      if (newOutput !== (stage.output || '')) {
        stage.output = newOutput;
        changes.push(newOutput ? 'حُدّثت المخرجات: ' + trunc(newOutput, 120) : 'مُسحت المخرجات');
      }
      if (manage) {
        var assignee = String(f3.get('assignee') || '');
        var freeName = String(f3.get('freeName') || '').trim();
        var oldAssignee = stage.assigneeName;
        if (assignee.indexOf('agent:') === 0) {
          var agent = agentByKey(assignee.slice(6));
          stage.agentKey = agent.key; stage.agentName = agent.name;
          stage.assigneeType = 'agent'; stage.assigneeId = agent.key;
          stage.assigneeName = agent.name; stage.assigneeRole = 'وكيل ذكاء اصطناعي';
        } else if (assignee.indexOf('human:') === 0 && assignee.length > 6) {
          var human = humansList(ctx3.db, ctx3).filter(function (h) { return h.id === assignee.slice(6); })[0];
          if (human) {
            stage.assigneeType = 'human'; stage.assigneeId = human.id;
            stage.assigneeName = human.name; stage.assigneeRole = human.role;
          }
        } else if (assignee === 'free:' && freeName) {
          stage.assigneeType = 'human'; stage.assigneeId = 'free:' + freeName;
          stage.assigneeName = freeName; stage.assigneeRole = 'موظف بشري';
        }
        if (stage.assigneeName !== oldAssignee)
          changes.push('أُسندت من ' + oldAssignee + ' إلى ' + stage.assigneeName +
            (stage.assigneeRole ? ' (' + stage.assigneeRole + ')' : ''));
        var newDue = String(f3.get('dueDate') || '');
        if (newDue !== (stage.dueDate || '')) {
          stage.dueDate = newDue;
          changes.push('الموعد أصبح ' + (newDue ? fmtDate(newDue) : 'بلا موعد'));
        }
        var newNotes = String(f3.get('notes') || '').trim();
        if (newNotes !== (stage.notes || '')) { stage.notes = newNotes; changes.push('حُدّثت الملاحظات'); }
      }
      stage.updatedAt = Date.now();
      if (changes.length)
        addEvent(task3, ctx3.admin.displayName, 'مرحلة «' + stage.title + '»: ' + changes.join('؛ ') + '.', 'update');
      refreshTask(task3);
      persist(m3, changes.length ? 'حُفظت مرحلة «' + stage.title + '» وسُجّل التغيير في الخط الزمني.' : 'لا تغييرات لحفظها في هذه المرحلة.');
      return;
    }
    if (form.matches('[data-wf-add-stage]')) {
      ev.preventDefault();
      var m4 = form.getAttribute('data-mode'), ctx4 = ctxs[m4];
      if (!ctx4 || (ctx4.perms || []).indexOf('workflow.manage') === -1) return;
      var found4 = findTaskStage(ctx4, form.getAttribute('data-tenant'), form.getAttribute('data-task'), null);
      if (!found4.task) return;
      var f4 = new FormData(form);
      var title = String(f4.get('title') || '').trim();
      if (!title) return;
      var newStage = makeStage(title, String(f4.get('agentKey') || 'data_bi'));
      found4.task.stages.push(newStage);
      addEvent(found4.task, ctx4.admin.displayName,
        'أُضيفت مرحلة «' + title + '» وأُسندت إلى ' + newStage.assigneeName + '.', 'assign');
      refreshTask(found4.task);
      persist(m4, 'أُضيفت مرحلة «' + title + '» إلى المهمة.');
    }
  }
  var bound = false;
  function bind() {
    if (bound) return;
    bound = true;
    document.addEventListener('click', onClick);
    document.addEventListener('change', onChange);
    document.addEventListener('submit', onSubmit);
  }
  bind();
  window.DWWorkflow = { renderClient: renderClient, renderAdmin: renderAdmin,
    AGENTS: AGENTS, GOALS: GOALS, TEMPLATES: TEMPLATES };
})();
