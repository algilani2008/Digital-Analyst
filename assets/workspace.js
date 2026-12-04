(() => {
  const api = new URL('../api/', document.currentScript.src);
  const workerUrl = new URL('workspace-worker.js', document.currentScript.src);
  const projectConsole = import(new URL('project-console.js', document.currentScript.src)).catch(() => null);
  const $ = id => document.getElementById(id);
  const label = {
    brand: ['العالم الرقمي', 'Digital World'], title: ['مساحة التحليل', 'Analytics workspace'],
    billing: ['الاشتراكات والرصيد', 'Subscriptions and credits'], logout: ['تسجيل الخروج', 'Sign out'], loading: ['جارٍ التحقق من الاتصال…', 'Checking connection…'],
    offlineTitle: ['مساحة التحليل تحتاج إلى الخادم', 'The analytics workspace requires a server'],
    offlineText: ['يمكنك استخدام أدوات التحليل المجانية في متصفحك الآن.', 'You can still use the free analytics tools in your browser.'],
    tools: ['الأدوات المجانية', 'Free tools'], demo: ['البوابة التجريبية القديمة', 'Legacy demo portal'],
    login: ['تسجيل الدخول', 'Sign in'], signup: ['إنشاء حساب', 'Create account'],
    email: ['البريد الإلكتروني', 'Email'], password: ['كلمة المرور', 'Password'],
    passwordHelp: ['استخدم 12 حرفًا على الأقل.', 'Use at least 12 characters.'], projects: ['المشاريع', 'Projects'],
    projectName: ['اسم المشروع', 'Project name'], create: ['إنشاء مشروع', 'Create project'],
    projectKind: ['نوع المشروع', 'Project type'],
    complete: ['مشروع متكامل', 'Complete project'], feasibility: ['دراسة جدوى', 'Feasibility study'], website: ['تصميم أو تطوير موقع', 'Website design or development'], marketing: ['خطة تسويق', 'Marketing plan'],
    department: ['القسم', 'Department'], brief: ['هدف المشروع', 'Project objective'],
    saveBrief: ['احفظ ملخص المشروع', 'Save project brief'],
    recordedBrief: ['ملخص التسليم المحفوظ', 'Saved project brief'],
    briefSaved: ['حُفظ ملخص المشروع في حسابك.', 'The project brief was saved to your account.'],
    noProject: ['أنشئ مشروعًا لتحليل ملفاتك', 'Create a project to analyze your files'],
    file: ['ملف البيانات', 'Dataset'],
    fileHelp: ['CSV أو Excel أو JSON، حتى 2,000 صف و40 عمودًا. يبدأ الملف بعناوين فريدة وتُقرأ أول ورقة في Excel. تُحفَظ ملخصات الأعمدة في حسابك.',
      'CSV, Excel or JSON, up to 2,000 rows and 40 columns. Start with unique column names. Excel imports the first sheet. Column summaries are saved to your account.'],
    fileSnapshot: ['تحليل لنسخة ملف مرفوعة. تاريخ التحليل لا يحدد فترة البيانات داخل الملف.',
      'Analysis of an uploaded file snapshot. The analysis date does not establish the reporting period in the file.'],
    analyzedAt: ['تاريخ التحليل','Analyzed on'],
    analyze: ['تحليل وحفظ الملخص', 'Analyze and save summary'],
    pending: ['جارٍ المعالجة…', 'Working…'], empty: ['لا توجد تحليلات محفوظة بعد.', 'No saved analyses yet.'],
    saved: ['حُفظ ملخص التحليل.', 'Analysis summary saved.'], csv: ['تنزيل CSV', 'Download CSV'], xlsx: ['تنزيل Excel', 'Download Excel'],
    print: ['طباعة أو حفظ PDF', 'Print or save as PDF'],
    ordered: ['الصفوف مرتبة زمنيًا وعلى فترات متساوية. احسب توقع الفترة التالية.', 'Rows are in chronological order at equal intervals. Forecast the next period.'],
    next: ['التوقع التالي', 'Next forecast'], mae: ['متوسط الخطأ المطلق', 'Mean absolute error'],
    lower: ['الحد الأدنى التجريبي', 'Empirical lower bound'], upper: ['الحد الأعلى التجريبي', 'Empirical upper bound'],
    holdout: ['نقاط الاختبار', 'Holdout points'],
    forecastHelp: ['يستخدم التوقع اتجاه آخر خمس نقاط ويتطلب 12 قيمة رقمية متتالية. النطاق التجريبي مبني على أخطاء الاختبار الزمني.',
      'The forecast uses the trend of the latest five points and requires 12 consecutive numeric values. The empirical range uses chronological holdout errors.'],
    rows: ['عدد الصفوف', 'Rows'], heading: ['العمود', 'Column'], missing: ['مفقودة', 'Missing'], numeric: ['رقمية', 'Numeric'],
    min: ['الأدنى', 'Minimum'], max: ['الأعلى', 'Maximum'], total: ['المجموع', 'Total'], average: ['المتوسط', 'Average'],
    invalid_headers: ['ضع أسماء فريدة وغير فارغة للأعمدة في الصف الأول.', 'Enter unique, non-empty column names in the first row.'],
    invalid_table: ['تحقّق من صف العناوين وحدود الصفوف والأعمدة وطول الخلايا.', 'Check headers, row and column limits, and cell lengths.'],
    invalid_credentials: ['تحقّق من البريد وكلمة المرور.', 'Check your email and password.'],
    invalid_fields: ['تحقّق من الحقول المطلوبة وطولها.', 'Check the required fields and their lengths.'],
    account_exists: ['الحساب موجود. سجّل الدخول.', 'An account exists. Sign in.'],
    quota_exceeded: ['بلغت الحد الأقصى للمشاريع أو التحليلات في هذه المساحة.', 'You reached the workspace limit for projects or analyses.'],
    body_too_large: ['البيانات أكبر من الحد المسموح به (1 ميغابايت).', 'The data exceeds the 1 MiB limit.'],
    invalid_file: ['تعذرت قراءة الملف. استخدم CSV أو Excel أو مصفوفة صفوف JSON.', 'Use a readable CSV, Excel or JSON array of rows.'],
    login_required: ['انتهت الجلسة. سجّل الدخول مرة أخرى.', 'Your session expired. Sign in again.'],
    too_many_attempts: ['محاولات كثيرة. أعد المحاولة خلال 15 دقيقة.', 'Too many attempts. Try again in 15 minutes.'],
    server_error: ['تعذّر إكمال العملية. حاول مرة أخرى.', 'The request could not be completed. Try again.']
  };
  const root = document.documentElement;
  const requested = new URLSearchParams(location.search).get('lang');
  let lang = requested;
  try { lang ||= localStorage.getItem('da_lang'); } catch {}
  lang = lang === 'en' ? 'en' : 'ar';
  const t = key => (label[key] || label.server_error)[lang === 'en' ? 1 : 0];
  $('workspace-billing').href = 'billing.html?lang=' + lang;
  const parameters = new URLSearchParams(location.search);
  const fromOffice = parameters.get('from') === 'office';
  const officeTeams = new URL('office-team.json', document.currentScript.src);
  let departments = [];
  let signup = parameters.get('mode') === 'signup';
  let current;
  let project;
  let selection = 0;

  function localize() {
    root.lang = lang;
    root.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.title = t('title') + ' | ' + t('brand');
    document.querySelectorAll('[data-t]').forEach(node => { node.textContent = t(node.dataset.t); });
    $('language').textContent = lang === 'en' ? 'العربية' : 'English';
  }

  $('language').onclick = () => {
    const target = new URL(location.href);
    target.searchParams.set('lang', lang === 'ar' ? 'en' : 'ar');
    if (!$('access').hidden) target.searchParams.set('mode', signup ? 'signup' : 'login');
    try { localStorage.setItem('da_lang', target.searchParams.get('lang')); } catch {}
    location.href = target;
  };

  async function request(path, body) {
    const response = await fetch(new URL(path, api), body === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    return result;
  }

  function status(key, error = false) {
    $('message').textContent = key ? t(key) : '';
    $('message').hidden = !key;
    $('message').classList.toggle('workspace-error', error);
  }

  function clearMode() {
    const url = new URL(location.href);
    if (url.searchParams.has('mode')) {
      url.searchParams.delete('mode');
      history.replaceState(null, '', url);
    }
  }

  function access() {
    current = null;
    project = null;
    selection++;
    $('dashboard').hidden = true;
    $('project-workflow').hidden = true;
    $('project-workflow').replaceChildren();
    $('results').replaceChildren();
    $('projects').replaceChildren();
    $('analysis-form').reset();
    $('workspace-email').hidden = true;
    $('workspace-email').textContent = '';
    $('logout').hidden = true;
    $('access').hidden = false;
    const action = signup ? 'signup' : 'login';
    $('access-title').textContent = t(action);
    $('access-submit').textContent = t(action);
    $('access-toggle').textContent = t(signup ? 'login' : 'signup');
    $('password').autocomplete = signup ? 'new-password' : 'current-password';
    $('password').minLength = signup ? 12 : 1;
    $('password-help').hidden = !signup;
  }

  function setupIntake(active) {
    const enabled = active && departments.length > 0;
    $('intake-fields').hidden = !enabled;
    $('intake-department').disabled = !enabled;
    $('intake-kind').disabled = !enabled;
    $('intake-brief').disabled = !enabled;
    $('project-submit').textContent = t(enabled ? 'saveBrief' : 'create');
    if (!enabled) return;
    $('intake-department').replaceChildren(...departments.map(room => {
      const option = node('option', room.name[lang === 'en' ? 1 : 0]);
      option.value = room.id;
      option.selected = room.id === parameters.get('department');
      return option;
    }));
    $('intake-kind').replaceChildren(...['complete', 'feasibility', 'website', 'marketing'].map(kind => {
      const option = node('option', t(kind));
      option.value = kind;
      return option;
    }));
  }

  function node(tag, value) {
    const element = document.createElement(tag);
    if (value !== undefined) element.textContent = value;
    return element;
  }

  function renderReport(item, index) {
    const card = node('details');
    card.className = 'workspace-report';
    card.open = index === 0;
    const summary = node('summary', item.name);
    summary.dir = 'auto';
    card.append(summary);
    const bar = node('div');
    bar.className = 'workspace-report-bar';
    const number = new Intl.NumberFormat(lang, { maximumSignificantDigits: 10 });
    bar.append(node('p', t('rows') + ' · ' + number.format(item.report.rows)));
    const downloads = node('div');
    downloads.className = 'workspace-actions';
    for (const format of ['csv', 'xlsx']) {
      const download = node('a', t(format));
      download.href = new URL('analyses/' + item.id + '/' + format + '?lang=' + lang, api);
      download.className = 'btn btn-ghost';
      downloads.append(download);
    }
    const print = node('button', t('print'));
    print.type = 'button';
    print.className = 'btn btn-ghost';
    print.onclick = () => {
      document.body.classList.add('printing-report');
      card.classList.add('report-to-print');
      const cleanup = () => {
        document.body.classList.remove('printing-report');
        card.classList.remove('report-to-print');
      };
      window.addEventListener('afterprint', cleanup, { once: true });
      window.print();
    };
    downloads.append(print);
    bar.append(downloads);
    card.append(bar);
    const analysisDate = new Intl.DateTimeFormat(lang, { dateStyle:'medium', timeStyle:'short' });
    card.append(node('p', t('fileSnapshot') + ' ' + t('analyzedAt') + ' · ' + analysisDate.format(item.created)));
    const scroll = node('div');
    scroll.className = 'workspace-scroll';
    scroll.tabIndex = 0;
    scroll.setAttribute('role', 'region');
    scroll.setAttribute('aria-label', item.name);
    const table = node('table');
    const head = table.createTHead().insertRow();
    const metrics = ['missing', 'numeric', 'min', 'max', 'total', 'average'];
    const forecasts = item.report.ordered ? ['next', 'mae', 'lower', 'upper', 'holdout'] : [];
    for (const key of ['heading', ...metrics, ...forecasts]) {
      const th = node('th', t(key));
      th.scope = 'col';
      head.append(th);
    }
    const body = table.createTBody();
    for (const column of item.report.columns) {
      const row = body.insertRow();
      const th = node('th', column.name);
      th.scope = 'row';
      th.dir = 'auto';
      row.append(th);
      for (const value of [...metrics.map(key => column[key]), ...forecasts.map(key => column.forecast?.[key])]) {
        row.insertCell().textContent = value == null ? '—' : number.format(value);
      }
    }
    scroll.append(table);
    card.append(scroll);
    if (item.report.ordered) {
      const note = node('p', t('forecastHelp'));
      note.className = 'workspace-report-note';
      card.append(note);
    }
    return card;
  }

  async function openProject(item) {
    project = item;
    const id = ++selection;
    for (const button of $('projects').children) button.setAttribute('aria-pressed', String(button.dataset.id === item.id));
    $('project-title').textContent = item.name;
    const room = departments.find(room => room.id === item.department);
    $('brief-summary').hidden = !item.brief;
    $('brief-department').textContent = room ? room.name[lang === 'en' ? 1 : 0] : '';
    $('brief-content').textContent = item.brief || '';
    $('project-workflow').hidden = true;
    $('project-workflow').replaceChildren();
    if (item.brief) projectConsole.then(module => {
      if (id !== selection) return;
      module?.mountProjectConsole({
        panel: $('project-workflow'), project: item, request, api, lang, departments,
        isCurrent: () => id === selection
      });
    });
    $('analysis-form').hidden = false;
    $('analysis-form').reset();
    $('results').replaceChildren(node('p', t('pending')));
    try {
      const reports = await request('projects/' + item.id + '/analyses');
      if (id === selection) $('results').replaceChildren(...(reports.length ? reports.map(renderReport) : [node('p', t('empty'))]));
    } catch (error) {
      if (id === selection) {
        $('results').replaceChildren();
        if (error.message === 'login_required') access();
        status(error.message, true);
      }
    }
  }

  async function refresh(selected) {
    current = await request('workspace');
    $('access').hidden = true;
    clearMode();
    $('logout').hidden = false;
    $('dashboard').hidden = false;
    $('workspace-email').textContent = current.email;
    $('workspace-email').hidden = false;
    $('projects').replaceChildren(...current.projects.map(item => {
      const button = node('button', item.name);
      button.type = 'button';
      button.className = 'btn btn-ghost';
      button.dir = 'auto';
      button.dataset.id = item.id;
      button.onclick = () => openProject(item);
      return button;
    }));
    const active = current.projects.find(item => item.id === selected) || current.projects[0];
    if (active) await openProject(active);
    else {
      $('project-title').textContent = t('noProject');
      $('brief-summary').hidden = true;
      $('analysis-form').hidden = true;
    }
  }

  function onSubmit(id, handler) {
    $(id).addEventListener('submit', async event => {
      event.preventDefault();
      const button = event.submitter;
      if (button.disabled) return;
      button.disabled = true;
      status('pending');
      try {
        await handler(event.currentTarget);
      } catch (error) {
        if (error.message === 'login_required') access();
        status(error.message, true);
      } finally {
        button.disabled = false;
      }
    });
  }

  function parse(file) {
    return new Promise((resolve, reject) => {
      const worker = new Worker(workerUrl);
      const timeout = setTimeout(() => finish({ error: 'invalid_file' }), 8000);
      function finish({ error, rows }) {
        clearTimeout(timeout);
        worker.terminate();
        if (error) reject(new Error(error));
        else resolve(rows);
      }
      worker.onmessage = event => finish(event.data);
      worker.onerror = () => finish({ error: 'invalid_file' });
      worker.postMessage({ file, limits: current.limits });
    });
  }

  $('access-toggle').onclick = () => { signup = !signup; status(); access(); };
  onSubmit('access-form', async form => {
    await request(signup ? 'signup' : 'login', Object.fromEntries(new FormData(form)));
    form.reset();
    status();
    await refresh();
  });
  onSubmit('project-form', async form => {
    const saved = await request('projects', Object.fromEntries(new FormData(form)));
    form.reset();
    await refresh(saved.id);
    if (saved.brief) {
      status('briefSaved');
      const url = new URL(location.href);
      url.searchParams.delete('from');
      url.searchParams.delete('department');
      history.replaceState(null, '', url);
      setupIntake(false);
    } else status();
  });
  onSubmit('analysis-form', async form => {
    const item = project;
    const file = $('file').files[0];
    if (!file || !/\.(csv|xlsx|json)$/i.test(file.name)) throw new Error('invalid_file');
    if (file.size > current.limits.bytes) throw new Error('body_too_large');
    const ordered = $('ordered').checked;
    const rows = await parse(file);
    await request('projects/' + item.id + '/analyses', { name: file.name, rows, ordered });
    if (project?.id === item.id) {
      form.reset();
      await openProject(item);
    }
    status('saved');
  });
  $('logout').onclick = async () => {
    $('logout').disabled = true;
    try {
      await request('logout', {});
      signup = false;
      status();
      access();
    } catch (error) {
      if (error.message === 'login_required') access();
      status(error.message, true);
    } finally {
      $('logout').disabled = false;
    }
  };

  localize();
  (async () => {
    try {
      await request('health');
      try {
        const response = await fetch(officeTeams);
        if (response.ok) departments = await response.json();
      } catch {}
      setupIntake(fromOffice);
      status();
      await refresh();
    } catch (error) {
      status();
      if (error.message === 'login_required') access();
      else $('unavailable').hidden = false;
    }
  })();
})();
