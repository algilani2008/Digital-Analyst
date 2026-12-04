const labels = {
  heading: ['سجل المشروع عند المدير العام', 'General manager project register'],
  intro: ['أودع مستنداتك هنا. تظهر المسودة الآلية وسجل التسليم، وتبقى المراجعة البشرية خطوة مستقلة.',
    'Deposit your documents here. The automated draft and handoff log appear below. Human review is a separate step.'],
  received: ['استلام ملخص المشروع', 'Project brief received'],
  quote_requested: ['أُودع طلب عرض سعر لدى المدير العام', 'Quote request recorded in the management register'],
  file_received: ['إيداع ملف في سجل المدير العام', 'File deposited in the general manager register'],
  study_ready: ['إعداد مسودة الدراسة آليًا', 'Automated study draft prepared'],
  website_plan: ['إعداد نطاق تصميم وتطوير الموقع', 'Website design and development scope prepared'],
  marketing_plan: ['إعداد خطة تسويقية أولية', 'Initial marketing plan prepared'],
  review_checklist: ['إرفاق قائمة التحقق والمراجعة', 'Review checklist added'],
  awaiting_review: ['أُعيدت المسودة للمدير العام للمراجعة', 'Draft returned to the general manager for review'],
  manager: ['المدير العام', 'General manager'],
  current: ['المسؤول الحالي', 'Current owner'],
  activity: ['نوع النشاط', 'Business category'], city: ['المدينة', 'City'], district: ['الحي', 'District'],
  rentType: ['نوع المقر', 'Site type'], area: ['المساحة بالمتر المربع', 'Area in square metres'],
  monthlyRent: ['عرض الإيجار الشهري بالريال، إن توفر', 'Monthly rent quote in SAR, if available'],
  dailyOrders: ['متوسط الطلبات يوميًا', 'Average daily orders'], price: ['متوسط الطلب بالريال', 'Average order value in SAR'],
  variableRate: ['التكلفة المتغيرة %', 'Variable cost %'], fixedCosts: ['المصاريف الثابتة الشهرية دون الإيجار', 'Monthly fixed costs excluding rent'],
  operatingDays: ['أيام التشغيل شهريًا', 'Operating days per month'],
  startupCosts: ['تكاليف التأسيس بالريال، إن توفرت', 'Startup costs in SAR, if available'],
  payback: ['مدة استرداد رأس المال تقريبًا بالأشهر', 'Approximate payback in months'],
  none: ['لا يوجد مقر', 'No physical premises'], shop: ['محل تجاري', 'Retail unit'],
  office: ['مكتب', 'Office'], warehouse: ['مستودع', 'Warehouse'], mall: ['محل في مركز تجاري', 'Mall unit'],
  unknown: ['غير محدد', 'Not selected'], assumptions: ['مدخلات الدراسة', 'Study inputs'],
  upload: ['أودع ملفًا لدى المدير العام', 'Deposit a file with the general manager'],
  file: ['مرفق المشروع', 'Project attachment'], fileHelp: ['PDF أو XLSX أو CSV أو JSON. الحد ٧٠٠ كيلوبايت للملف. تُحفَظ المرفقات ضمن سجل المشروع.',
    'PDF, XLSX, CSV or JSON. Up to 700 KB per file. Attachments are kept in the project register.'],
  run: ['ولّد مسودة الدراسة', 'Generate study draft'], rerun: ['حدّث مسودة الدراسة', 'Refresh study draft'],
  waiting: ['تُحمّل بيانات المشروع…', 'Loading project data…'],
  ready: ['حُفظت المسودة وسُجّلت انتقالاتها.', 'The draft and its handoffs were saved.'],
  stored: ['حُفظ المرفق في سجل المدير العام.', 'Attachment saved to the general manager register.'],
  working: ['جارٍ الحفظ…', 'Saving…'], transcript: ['سجل الانتقالات', 'Handoff log'],
  attachments: ['الملفات المسلّمة', 'Files handed over'], noFiles: ['لا توجد مرفقات.', 'No attachments yet.'],
  noDraft: ['أدخل معلومات المشروع لتوليد أول مسودة.', 'Enter the project details to generate the first draft.'],
  draft: ['مسودة دراسة المشروع', 'Project study draft'],
  scope: ['مسودة آلية مبنية على المدخلات والبيانات المتاحة. تحتاج مراجعة قبل اتخاذ قرار استثماري أو إجراء رسمي.',
    'An automated draft based on inputs and available data. Review it before an investment decision or government filing.'],
  market: ['المنتجات والسوق', 'Products and market'],
  marketFeed: ['مؤشر اقتصادي من المصدر','Economic indicator from the source'],
  savedIndicator: ['المؤشر عند إعداد المسودة','Indicator when the draft was created'],
  inflation: ['التضخم السنوي في السعودية','Saudi annual inflation'],
  worldBank: ['البنك الدولي، سلسلة أسعار المستهلك','World Bank consumer prices series'],
  observed: ['سنة الرصد','Observation year'], fetched: ['آخر جلب ناجح','Last successful fetch'],
  marketUnavailable: ['لا تتوفر قراءة من المصدر الآن.','No reading is available from the source right now.'],
  marketStale: ['تجاوزت آخر قراءة محفوظة فترة التحديث.','The last saved reading is past its refresh window.'],
  marketContext: ['مؤشر وطني سنوي للسياق. تُحسب أرقام المشروع من مدخلاته.','Annual national context. Project figures use project inputs.'],
  marketRefresh: ['تحقق من المصدر','Check source'],
  archive: ['مؤشرات مرجعية محفوظة','Archived reference indicators'],
  collectionDate: ['تاريخ نسخة البيانات','Dataset snapshot date'],
  rentArchive: ['الإيجار المرجعي للسياق. أدخل مبلغ عرض إيجار للمشروع حتى تكتمل الحسابات.','Reference rent is for context. Enter a rental quote amount to complete the calculations.'],
  legacyRent: ['استخدمت هذه المسودة السابقة إيجارًا مرجعيًا. حدّث المسودة بمبلغ عرض للمشروع قبل الاعتماد عليها.','This older draft used a reference rent. Update the draft with a project quote before relying on it.'], location: ['الموقع والإيجار', 'Location and rent'],
  money: ['النموذج المالي الشهري', 'Monthly financial model'], requirements: ['مراجعة الجهات الحكومية', 'Government requirements review'],
  governmentNote: ['راجع اشتراطات النشاط والرسوم والتسجيل الضريبي لدى الجهات المختصة. تختلف بحسب المدينة والنشاط وشكل المنشأة.',
    'Verify requirements, fees and tax setup with the relevant authorities. They vary by location, activity and entity.'],
  web: ['خطة تصميم وتطوير الموقع', 'Website design and development plan'],
  marketing: ['خطة التسويق والإطلاق', 'Marketing and launch plan'],
  marketGap: ['اختر نشاطًا مدعومًا للحصول على مؤشرات المنتجات المتاحة.', 'Choose a supported category to see available product indicators.'],
  estimate: ['تقدير', 'Estimate'], official: ['مصدر رسمي', 'Official source'], report: ['تقرير منشور', 'Published report'],
  rentGap: ['أضف عرض إيجار أو اختر حيًا ونوع مقر لهما بيانات مطابقة.', 'Enter a rental quote or choose a district and property type with matching data.'],
  rentMonth: ['إيجار شهري', 'Monthly rent'], rentYear: ['الإيجار السنوي للمتر', 'Annual rent per square metre'],
  client: ['عرض العميل', 'Customer quote'], dataset: ['مشتق من البيانات المتاحة', 'Estimated from available data'],
  updated: ['تاريخ البيانات', 'Data date'], demand: ['مؤشر الطلب داخل النشاط', 'Demand index within the category'],
  rentTool: ['افتح خريطة الإيجارات', 'Open the rent map'], financialTool: ['افتح حاسبة الجدوى التفصيلية', 'Open the detailed feasibility calculator'], fee: ['ر.س', 'SAR'],
  financialGap: ['أكمل عدد الطلبات والسعر والتكاليف والإيجار لحساب السيناريوهات.',
    'Enter orders, price, costs and rent to calculate scenarios.'],
  financialNote: ['السيناريوهات تغيّر عدد الطلبات بنسبة ٢٠٪. النتيجة التشغيلية قبل الضريبة ودون رأس المال الأولي.',
    'Scenarios vary orders by 20%. Operating results exclude tax and initial investment.'],
  scenario: ['السيناريو', 'Scenario'], sales: ['الإيراد', 'Revenue'], net: ['النتيجة التشغيلية', 'Operating result'],
  volume: ['الطلبات', 'Orders'], downside: ['طلب أقل', 'Lower demand'], base: ['الأساسي', 'Base'], upside: ['طلب أعلى', 'Higher demand'],
  breakEven: ['طلبات التعادل شهريًا', 'Monthly break-even orders'],
  missingBreakEven: ['يتعذر حساب التعادل عند هامش مساهمة يساوي صفرًا.', 'Break-even is unavailable at a zero contribution margin.'],
  print: ['طباعة أو حفظ الدراسة PDF', 'Print or save study as PDF'],
  serviceLink: ['اعرض تكلفة تحليل الملفات', 'Check file analysis prices'],
  assistantLink: ['اسأل مساعد الدراسة', 'Ask the study assistant'],
  quota_exceeded: ['بلغت الحد الأقصى للمرفقات في هذا المشروع.', 'This project has reached its attachment limit.'],
  invalid_fields: ['تحقق من المدخلات والقيم المطلوبة.', 'Check the required inputs and values.'],
  invalid_file: ['استخدم نوعًا مدعومًا وحجمًا لا يتجاوز ٧٠٠ كيلوبايت.', 'Use a supported file that is at most 700 KB.'],
  login_required: ['سجّل الدخول مجددًا.', 'Sign in again.'],
  error: ['تعذر إكمال الطلب. حاول مرة أخرى.', 'Could not complete the request. Try again.']
};

function element(tag, text, attributes = {}) {
  const result = document.createElement(tag);
  if (text != null) result.textContent = text;
  for (const [key, value] of Object.entries(attributes)) result.setAttribute(key, value);
  return result;
}

export async function mountProjectConsole({ panel, project, request, api, lang, departments, isCurrent }) {
  const language = Number(lang === 'en');
  const t = key => (labels[key] || labels.error)[language];
  const endpoint = 'projects/' + project.id + '/workflow';
  const heading = element('h3', t('heading'));
  const status = element('p', t('waiting'), { 'aria-live': 'polite', class: 'project-message' });
  panel.replaceChildren(heading, status);
  panel.hidden = false;
  let current;

  try { current = await request(endpoint); }
  catch (error) { if (isCurrent()) status.textContent = t(labels[error.message] ? error.message : 'error'); return; }
  if (!isCurrent()) return;

  status.textContent = '';
  const format = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 });
  const dateFormat = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' });
  const money = value => format.format(value) + ' ' + t('fee');
  const departmentName = key => key === 'management' ? t('manager') :
    departments.find(room => room.id === key)?.name[language] || key;
  const latest = element('p', '', { class: 'project-current' });
  const timeline = element('ol', '', { class: 'project-timeline' });
  const fileList = element('ul');
  const report = element('div', '', { class: 'project-study-result' });
  const upload = element('form');
  const file = element('input', null, { id: 'project-attachment', type: 'file', accept: '.pdf,.xlsx,.csv,.json', required: '' });
  const uploadButton = element('button', t('upload'), { type: 'submit', class: 'btn btn-ghost' });
  upload.append(element('label', t('file'), { for: file.id }), file, element('p', t('fileHelp')), uploadButton);
  const billingUrl = 'billing.html?project=' + encodeURIComponent(project.id) + '&lang=' + lang;
  const serviceLink = element('a', t('serviceLink'), { class:'btn btn-ghost', href:billingUrl + '#file-service-title' });
  const marketStatus = element('div', null, { 'aria-live':'polite' });
  const marketButton = element('button', t('marketRefresh'), {type:'button', class:'btn btn-ghost'});
  const marketCard = section('marketFeed', [marketStatus, marketButton]);
  marketButton.onclick = async () => {
    if (marketButton.disabled || !isCurrent()) return;
    marketButton.disabled = true;
    try {
      const next = await request(endpoint + '/market', {});
      if (!isCurrent()) return;
      current.market = next;
      marketStatus.replaceChildren(...marketDetails(next));
    } catch {
      if (isCurrent()) marketStatus.replaceChildren(...marketDetails(current.market));
    } finally { marketButton.disabled = false; }
  };
  const study = element('form');
  const inputs = element('div', '', { class: 'project-study-inputs' });
  const submit = element('button', t('run'), { type: 'submit', class: 'btn btn-primary' });
  study.append(inputs, submit);
  panel.append(
    element('p', t('intro')), latest,
    element('h4', t('transcript')), timeline,
    element('h4', t('attachments')), fileList, upload, serviceLink,
    marketCard, element('h4', t('assumptions')), study, report
  );

  const fields = {};
  function input(name, options, values = []) {
    const label = element('label', t(name), { for: 'study-' + name });
    const control = options ? element('input', null, { type: 'number', min: options[0], max: options[1], step: 'any' }) : element('select');
    control.id = 'study-' + name;
    control.name = name;
    if (!options) populate(control, values);
    fields[name] = control;
    const field = element('div');
    field.append(label, control);
    inputs.append(field);
    return control;
  }

  function populate(select, options) {
    select.replaceChildren(...options.map(([value, label]) => element('option', label, { value })));
  }
  const categories = current.options.activities.map(item => [item.id, language ? item.name_en : item.name]);
  input('activity', null, [['', t('unknown')], ...categories]);
  const cities = Object.keys(current.options.locations);
  const city = input('city', null, [['', t('unknown')], ...cities.map(item => [item, item])]);
  const district = input('district', null);
  const updateDistricts = () => populate(district, [['', t('unknown')], ...(current.options.locations[city.value] || []).map(item => [item, item])]);
  city.onchange = updateDistricts;
  updateDistricts();
  input('rentType', null, [...current.options.rentTypes].reverse().map(item => [item, t(item)]));
  for (const [key, max] of Object.entries({ area:100000, monthlyRent:10000000, dailyOrders:1000000,
    price:1000000, variableRate:100, fixedCosts:100000000, operatingDays:31, startupCosts:100000000 })) {
    input(key, [key === 'area' || key === 'operatingDays' ? 1 : 0, max]);
  }
  fields.operatingDays.step = '1';
  fields.operatingDays.value = '30';
  if (current.report) {
    const data = current.report;
    fields.activity.value = categories.find(([, name]) => data.activity?.[language] === name)?.[0] || '';
    fields.city.value = data.city;
    updateDistricts();
    fields.district.value = data.district;
    fields.rentType.value = data.rentType;
    fields.area.value = data.area ?? '';
    fields.monthlyRent.value = data.rent.basis === 'client' ? data.rent.monthly : '';
    for (const key of ['dailyOrders', 'price', 'variableRate', 'fixedCosts', 'operatingDays', 'startupCosts']) fields[key].value = data.financial[key] ?? '';
  }

  function link(url, text) {
    return element('a', text, { href: url, rel: 'noopener noreferrer', target: '_blank' });
  }

  function sources(items) {
    const list = element('ul', null, { class: 'project-sources' });
    for (const source of items) {
      const li = element('li');
      li.append(link(source.url, source.title));
      list.append(li);
    }
    return list;
  }

  function section(title, children) {
    const node = element('section');
    node.append(element('h5', t(title)), ...children);
    return node;
  }

  function marketDetails(data) {
    if (!data) return [element('p', t('marketUnavailable'))];
    const facts = [];
    if (data.status === 'unavailable') facts.push(element('p', t('marketUnavailable')));
    else {
      if (data.status === 'stale') facts.push(element('p', t('marketStale')));
      facts.push(element('p', t('inflation') + ' · ' + format.format(data.value) + '% · ' + t('observed') + ' ' + data.period),
        element('p', t('fetched') + ' · ' + dateFormat.format(data.fetchedAt)));
    }
    facts.push(link(data.source, t('worldBank')), element('p', t('marketContext')));
    return facts;
  }

  function renderDraft(data) {
    report.replaceChildren();
    if (!data) { report.append(element('p', t('noDraft'))); return; }
    const title = element('h4', t('draft'));
    const printButton = element('button', t('print'), { type: 'button', class: 'btn btn-ghost' });
    printButton.onclick = () => {
      document.body.classList.add('printing-study');
      addEventListener('afterprint', () => document.body.classList.remove('printing-study'), { once: true });
      window.print();
    };
    const questionLink = element('a', t('assistantLink'), {
      class: 'btn btn-ghost', href: billingUrl + '#assistant-title'
    });
    const actions = element('div', null, { class:'project-report-actions' });
    actions.append(printButton, questionLink);
    report.append(title, element('p', t('scope')), actions);

    const listing = data.products.map(item => {
      const row = element('li');
      row.append(element('strong', item.name[language]), document.createTextNode(
        ' · ' + t(item.confidence) + (item.demand != null ? ' · ' + t('demand') + ' ' + format.format(item.demand) + '/100' : '') + (item.price?.avg != null ? ' · ' + money(item.price.avg) + ' / ' + item.unit : '')));
      if (item.sources.length) row.append(sources(item.sources));
      return row;
    });
    const list = element('ul');
    list.append(...listing);
    report.append(section('market', listing.length
      ? [element('p', t('archive') + ' · ' + t('collectionDate') + ' ' + data.productsUpdated), list]
      : [element('p', t('marketGap'))]));

    if (data.market) report.append(section('savedIndicator', marketDetails(data.market)));

    const rent = data.rent;
    const rentContent = [];
    if (data.city) rentContent.push(element('p', [data.city, data.district].filter(Boolean).join(' · ')));
    if (rent.monthly != null) rentContent.push(element('p', t('rentMonth') + ' · ' + money(rent.monthly) + ' · ' + t(rent.basis)));
    else rentContent.push(element('p', t(rent.snapshot ? 'rentArchive' : 'rentGap')));
    if (rent.basis === 'dataset') rentContent.push(element('p', t('legacyRent')));
    if (rent.snapshot) {
      const sample = rent.snapshot;
      rentContent.push(element('p', t('rentYear') + ' · ' + (sample.min != null && sample.max != null ? money(sample.min) + ' – ' + money(sample.max) : money(sample.avg)) + ' · ' + t(sample.confidence) + ' · ' + sample.period));
      if (sample.sources.length) rentContent.push(sources(sample.sources));
    }
    rentContent.push(link('../tools.html#rent', t('rentTool')));
    report.append(section('location', rentContent));

    const financial = data.financial;
    if (financial.scenarios.length) {
      const table = element('table');
      const head = table.createTHead().insertRow();
      for (const key of ['scenario', 'volume', 'sales', 'net']) head.append(element('th', t(key), {scope:'col'}));
      const body = table.createTBody();
      financial.scenarios.forEach((row, index) => {
        const tr = body.insertRow();
        tr.append(element('th', t(['downside', 'base', 'upside'][index]), {scope:'row'}));
        for (const value of [format.format(row.volume), money(row.revenue), money(row.operatingResult)]) tr.insertCell().textContent = value;
      });
      const wrap = element('div', '', {class:'project-study-scroll'});
      wrap.append(table);
      const summary = [element('p', t('financialNote')),
        element('p', t('operatingDays') + ' · ' + format.format(financial.operatingDays ?? 30)), wrap,
        element('p', financial.breakEvenOrders == null ? t('missingBreakEven') : t('breakEven') + ' · ' + format.format(financial.breakEvenOrders))];
      if (financial.paybackMonths != null) summary.push(element('p', t('payback') + ' · ' + format.format(financial.paybackMonths)));
      summary.push(link('../feasibility.html', t('financialTool')));
      report.append(section('money', summary));
    } else report.append(section('money', [element('p', t('financialGap')), link('../feasibility.html', t('financialTool'))]));

    report.append(section('requirements', [element('p', t('governmentNote')),
      sources(data.government.map(item => ({ title: item.title[language], url: item.url })))]));
    for (const key of ['website', 'marketing']) {
      const steps = data[key];
      if (!steps.length) continue;
      const list = element('ul');
      list.append(...steps.map(step => element('li', step[language])));
      report.append(section(key === 'website' ? 'web' : 'marketing', [list]));
    }
  }

  function render() {
    const last = current.handoffs.at(-1);
    latest.textContent = t('current') + ' · ' + departmentName(last?.department || 'management');
    if (current.report) latest.textContent += ' · ' + t('awaiting_review');
    timeline.replaceChildren(...current.handoffs.map(item => {
      const row = element('li');
      row.append(element('strong', departmentName(item.department)),
        element('span', t(item.action) + (item.detail ? ' · ' + item.detail : '')),
        element('small', dateFormat.format(item.created)));
      return row;
    }));
    fileList.replaceChildren(...(current.files.length ? current.files.map(item => {
      const row = element('li');
      row.append(link(new URL(endpoint + '/files/' + item.id, api), item.name));
      row.append(document.createTextNode(' · ' + Math.ceil(item.size / 1024) + ' KB'));
      return row;
    }) : [element('li', t('noFiles'))]));
    submit.textContent = t(current.report ? 'rerun' : 'run');
    marketStatus.replaceChildren(...marketDetails(current.market));
    renderDraft(current.report);
  }

  function bind(form, button, handler, success) {
    form.onsubmit = async event => {
      event.preventDefault();
      if (button.disabled || !isCurrent()) return;
      button.disabled = true;
      status.textContent = t('working');
      try {
        await handler();
        const next = await request(endpoint);
        if (!isCurrent()) return;
        current = next;
        render();
        status.textContent = t(success);
      } catch (error) {
        if (isCurrent()) status.textContent = t(labels[error.message] ? error.message : 'error');
      } finally {
        button.disabled = false;
      }
    };
  }

  bind(study, submit, () => request(endpoint + '/study', Object.fromEntries(
    Object.entries(fields).map(([key, control]) => [
      key, control.type === 'number' ? (control.value === '' ? null : control.valueAsNumber) : control.value
    ])
  )), 'ready');

  bind(upload, uploadButton, async () => {
    const attachment = file.files[0];
    if (!attachment || attachment.size > current.maxFileBytes) throw new Error('invalid_file');
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('invalid_file'));
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.readAsDataURL(attachment);
    });
    await request(endpoint + '/files', { name: attachment.name, contents: data });
    upload.reset();
  }, 'stored');
  render();
}
