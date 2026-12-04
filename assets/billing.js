const $ = id => document.getElementById(id);
const url = new URL(location.href);
let preference = url.searchParams.get('lang');
try { preference ||= localStorage.getItem('da_lang'); } catch {}
const lang = preference === 'en' ? 'en' : 'ar';
const english = Number(lang === 'en');
const formatter = new Intl.NumberFormat(lang);
const money = new Intl.NumberFormat(lang, { style: 'currency', currency: 'SAR', maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat(lang, { dateStyle:'medium' });
const api = new URL('../api/', import.meta.url);
const copy = {
  workspace:['مساحة التحليل','Analytics workspace'], title:['الاشتراكات والرصيد','Subscriptions and credits'],
  sandbox:['الدفع هنا محاكاة. المبالغ المعروضة للتجربة فقط.','Payments are simulated. Prices shown are for testing.'],
  liveDisabled:['الدفع الحقيقي غير مفعّل.','Live checkout is not enabled.'], loading:['جارٍ تحميل الحساب…','Loading your account…'],
  signin:['سجّل الدخول','Sign in'], wallet:['رصيد الذكاء الاصطناعي','AI balance'], included:['رصيد الباقة','Plan credits'],
  topup:['رصيد إضافي','Additional credits'], selected:['الباقة الحالية','Current plan'], trial:['تجربة مجانية','Free trial'],
  monthly:['شهري','Monthly'], annual:['سنوي','Annual'], expired:['انتهت مدة الباقة','Plan expired'],
  until:['متاح حتى','Available until'], canceled:['التجديد التجريبي موقوف','Sandbox renewal canceled'],
  cancel:['أوقف التجديد التجريبي','Cancel sandbox renewal'], canceledMessage:['أُوقف التجديد وحُفظ وصولك حتى نهاية المدة.','Renewal was canceled. Access continues to the end of the term.'],
  plans:['باقة المركز','Center subscription'], planChoose:['اشترك شهريًا','Subscribe monthly'],
  credits:['وحدة تحليل','analysis units'], orders:['سجل الدفع التجريبي','Sandbox payment history'],
  pending:['بانتظار نتيجة المحاكاة','Awaiting simulation'], paid:['دفع تجريبي ناجح','Sandbox paid'], failed:['غير ناجح','Failed'],
  settle:['حاكِ دفعًا ناجحًا','Simulate success'], reject:['حاكِ فشل الدفع','Simulate failure'],
  created:['الطلب جاهز. اختر نتيجة الدفع التجريبي من السجل.','Order created. Choose a payment outcome in the sandbox history.'],
  paidMessage:['سُجلت المحاكاة الناجحة وحُدث رصيدك.','Payment was simulated and credits updated.'],
  failedMessage:['سُجل فشل العملية التجريبية.','The failed sandbox payment was recorded.'],
  usage:['آخر استخدامات الذكاء الاصطناعي','Recent AI usage'], assistant:['مساعد دراسة المشروع','Project study assistant'],
  accountDetails:['معرّف الحساب لإعداد الخادم','Account ID for server setup'], project:['المشروع','Project'],
  empty:['لا توجد عمليات بعد.','There is no activity yet.'], noProjects:['أنشئ مشروعًا في مساحة التحليل لتجربة المساعد.','Create a project in the workspace to try the assistant.'],
  question:['سؤالك عن الدراسة','Your study question'], consent:['أوافق على إرسال سؤالي والمؤشرات المالية المجمعة إلى OpenAI. لا تضع بيانات شخصية في السؤال.',
    'I consent to sending my question and aggregate financial figures to OpenAI. Keep personal data out of the question.'],
  mock:['وضع تجريبي يعتمد على ملخص الدراسة داخل الخادم.','Local demo uses the study summary on this server.'],
  openai:['مزود OpenAI مفعّل لهذا الحساب.','OpenAI is enabled for this account.'],
  providerLink:['إعدادات رصيد مزود OpenAI','OpenAI provider billing settings'],
  unavailable:['مزود OpenAI غير جاهز لهذا الحساب.','OpenAI is unavailable for this account.'],
  ask:['أرسل السؤال برصيد واحد','Send question for one credit'], completed:['اكتمل','Completed'],
  tokens:['رموز الإدخال والإخراج','Input and output tokens'], working:['جارٍ المعالجة…','Working…'],
  credits_exhausted:['نفدت الحصة المتاحة. يمكنك فتح تقاريرك وتجديد الباقة.','Your available balance is used up. You can still view your reports and renew the plan.'],
  planTerms:['تستخدم حصة الباقة حتى نهاية مدتها ويمكن تجديدها بعدها. يبقى الوصول إلى مشاريعك وتقاريرك عند نفاد الحصة.',
    'Your allowance lasts until term end, when you can renew. Your projects and reports stay available after you use it up.'],
  fileService:['أسعار تحليل الملفات','File analysis pricing'],
  fileRules:['يتحدد السعر وفق صيغة الملف وعدد الصفوف والأعمدة. تُحلل ملفات CSV وJSON الجدولية المؤهلة محليًا حتى 256 كيلوبايت. ملفات Excel وPDF والملفات الأكبر تُحال لعرض سعر.',
    'Price depends on file format, rows and columns. Eligible tabular CSV and JSON up to 256 KB are processed on this server. Excel, PDF and larger files go to a quote.'],
  noCenter:['أنشئ مشروعًا في المركز وأودع مرفقك لدى المدير العام.','Create a project in the center and deposit your attachment in its register.'],
  attachment:['المرفق','Attachment'], noAttachment:['طلب عرض سعر للمشروع بدون مرفق','Request a project quote without an attachment'],
  previewService:['اعرض التكلفة','Show price'], includedService:['تحليل قياسي','Standard analysis'],
  extendedService:['تحليل موسّع','Extended analysis'], quoteService:['عرض سعر مخصص','Custom quote'],
  includedConfirm:['ابدأ التحليل بوحدة واحدة','Analyze for one unit'], extendedConfirm:['أنشئ طلب دفع تجريبي','Create sandbox order'],
  quoteConfirm:['سجّل طلب عرض السعر','Submit quote request'], quoteRequested:['سُجّل الطلب لدى المدير العام.','The quote request is in the management register.'],
  quoteTerms:['يُحدد السعر بعد مراجعة النطاق. تسجيل الطلب مجاني.','Price is determined after scope review. Submitting the request is free.'],
  download:['نزّل تقرير CSV','Download CSV report'], reportSaved:['حُفظ التقرير في مشروعك.','Report saved to your project.'],
  rows:['صف','rows'], columns:['عمود','columns'], includedAmount:['وحدة واحدة من رصيد الباقة','One plan unit'],
  service_changed:['تغير نطاق الخدمة. اعرض التكلفة مرة أخرى.','The scope has changed. Check the price again.'],
  quota_exceeded:['بلغت الحد الأقصى للتقارير المحفوظة في الحساب.','Your account has reached its saved report limit.'],
  offer_unavailable:['العرض غير متاح للطلبات الجديدة.','This offer is unavailable for new orders.'],
  provider_input_limit:['السؤال أكبر من حد تشغيل المساعد. اختصره وحاول مجددًا.','Your question exceeds the assistant input limit. Shorten it and retry.'],
  provider_credit:['رصيد مزود OpenAI أو الحد المالي غير كافٍ. يدير مالك المنصة الرصيد من حساب المزود. أُعيد رصيد السؤال.',
    'The OpenAI provider balance or spend limit is insufficient. The platform owner manages it in OpenAI billing. Your credit was restored.'],
  provider_daily_limit:['وصل الاستخدام الحقيقي للسقف اليومي المحدد للخادم.','The server has reached the configured daily live-usage limit.'],
  provider_unavailable:['تعذر تشغيل المزود الآن. تُعاد أي وحدة رصيد حُجزت للطلب الفاشل.','The provider is unavailable. A credit reserved for a failed request is restored.'],
  active_plan_conflict:['لديك باقة سارية. يمكنك اختيار باقة بعد انتهاء مدتها.','You have an active plan. You can order a plan after it ends.'],
  consent_required:['وافق على إرسال السؤال قبل استخدام المزود.','Consent to sending the question before using the provider.'],
  invalid_fields:['تحقق من المدخلات.','Check your inputs.'], login_required:['سجّل الدخول لعرض الاشتراك.','Sign in to access billing.'],
  error:['تعذر إكمال العملية. حاول مجددًا.','Could not complete the request. Try again.']
};
const t = key => (copy[key] || copy.error)[english];
let state;
let busy = false;

function el(tag, value, attrs = {}) {
  const node = document.createElement(tag);
  if (value != null) node.textContent = value;
  for (const [attribute, setting] of Object.entries(attrs)) node.setAttribute(attribute, setting);
  return node;
}

function button(name, handler) {
  const node = el('button', t(name), { type:'button', class:'btn btn-ghost' });
  node.onclick = handler;
  return node;
}

async function request(path, body) {
  const response = await fetch(new URL(path, api), body ? { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) } : {});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

function announce(key) {
  $('billing-status').hidden = !key;
  $('billing-status').textContent = key ? t(copy[key] ? key : 'error') : '';
  if (key === 'login_required') $('billing-signin').hidden = false;
}

function act(control, operation) {
  return async event => {
    event?.preventDefault();
    if (busy) return;
    busy = true;
    control.disabled = true;
    announce('working');
    try { await operation(); }
    catch (error) {
      announce(error.message);
      if (error.message === 'provider_credit' || error.message === 'provider_unavailable') {
        try { await update(); } catch {}
      }
    } finally {
      busy = false;
      control.disabled = false;
    }
  };
}

function tile(label, value) {
  const card = el('div', null, {class:'billing-tile'});
  card.append(el('span', label), el('strong', value));
  return card;
}

function renderOffers() {
  $('billing-plans').replaceChildren(...state.currentPlans.map(plan => {
    const card = tile(plan.name[english], money.format(plan.monthly / 100) + ' · ' + t('monthly'));
    card.append(el('span', formatter.format(plan.monthlyCredits) + ' ' + t('credits')));
    if (state.sandbox) {
      const buy = button('planChoose');
      buy.onclick = act(buy, async () => {
        await request('billing/orders', { sku:plan.id, cycle:'monthly', requestId:crypto.randomUUID() });
        await update();
        announce('created');
        $('billing-orders').scrollIntoView({block:'nearest'});
      });
      card.append(buy);
    }
    return card;
  }));
  const { included, extended } = state.fileServices;
  $('file-service-prices').replaceChildren(
    serviceTile('includedService', t('includedAmount'), included),
    serviceTile('extendedService', money.format(extended.halalas / 100), extended),
    tile(t('quoteService'), t('quoteTerms'))
  );
}

function serviceTile(title, price, { maxRows, maxColumns }) {
  const card = tile(t(title), price);
  card.append(el('span', '≤ ' + dimensions(maxRows, maxColumns)));
  return card;
}

function dimensions(rows, columns) {
  return formatter.format(rows) + ' ' + t('rows') + ' · ' + formatter.format(columns) + ' ' + t('columns');
}

function renderOrders() {
  const offers = [...state.plans, ...state.topups];
  const rows = state.orders.map(order => {
    const name = order.sku === 'file-analysis' ? t('extendedService') : offers.find(item => item.id === order.sku)?.name[english] || order.sku;
    const row = el('div', null, {class:'billing-row'});
    row.append(el('strong', name), el('span', money.format(order.halalas / 100) + ' · ' + t(order.state)));
    if (order.state === 'pending' && state.sandbox) {
      const actions = el('div', null, {class:'billing-actions'});
      for (const [label, result] of [['settle','paid'], ['reject','failed']]) {
        const action = button(label);
        action.onclick = act(action, async () => {
          await request('billing/orders/' + order.id + '/simulate', { state:result });
          await update();
          if (order.sku === 'file-analysis' && !$('service-result').hidden) await previewFile();
          announce(result === 'paid' ? 'paidMessage' : 'failedMessage');
        });
        actions.append(action);
      }
      row.append(actions);
    }
    return row;
  });
  $('billing-orders').replaceChildren(...(rows.length ? rows : [el('p',t('empty'))]));
}

async function update() {
  state = await request('billing');
  const { wallet } = state;
  const plan = state.plans.find(item => item.id === wallet.plan);
  $('billing-wallet').replaceChildren(
    tile(t('selected'), plan ? plan.name[english] : t('trial')),
    tile(t('included'), formatter.format(wallet.included)),
    ...(wallet.topup ? [tile(t('topup'), formatter.format(wallet.topup))] : [])
  );
  const active = wallet.expires > Date.now();
  $('billing-term').textContent = active ? t('until') + ' · ' + date.format(wallet.expires) + (wallet.canceled ? ' · ' + t('canceled') : '') : t('expired');
  $('billing-cancel').hidden = !state.sandbox || !plan || !active || Boolean(wallet.canceled);
  $('billing-account').textContent = state.accountId;
  $('assistant-mode').textContent = t(state.assistant);
  $('provider-billing').hidden = state.assistant === 'mock';
  $('assistant-consent-label').hidden = state.assistant !== 'openai';
  $('assistant-consent').required = state.assistant === 'openai';
  $('assistant-consent').disabled = state.assistant !== 'openai';
  document.querySelector('[data-copy=sandbox]').textContent = t(state.sandbox ? 'sandbox' : 'liveDisabled');
  renderOffers();
  renderOrders();
  $('billing-usage').replaceChildren(...(state.usage.length ? state.usage.map(item => {
    const row = el('div', null, {class:'billing-row'});
    row.append(el('span', date.format(item.created)), el('span', t(item.state)),
      el('span', item.input_tokens == null ? '' : t('tokens') + ' · ' + item.input_tokens + ' / ' + item.output_tokens));
    return row;
  }) : [el('p', t('empty'))]));
  $('billing-content').hidden = false;
}

document.documentElement.lang = lang;
document.documentElement.dir = english ? 'ltr' : 'rtl';
document.title = t('title') + ' | Digital World';
$('billing-workspace').href = './?lang=' + lang;
$('billing-signin').href = './?lang=' + lang;
document.querySelectorAll('[data-copy]').forEach(node => { node.textContent = t(node.dataset.copy); });
$('billing-language').textContent = english ? 'العربية' : 'English';
$('billing-language').onclick = () => {
  const target = new URL(location.href);
  target.searchParams.set('lang', english ? 'ar' : 'en');
  try { localStorage.setItem('da_lang', target.searchParams.get('lang')); } catch {}
  location.href = target;
};
const cancel = $('billing-cancel');
cancel.onclick = act(cancel, async () => {
  await request('billing/cancel', {});
  await update();
  announce('canceledMessage');
});
const form = $('billing-assistant');
const ask = form.querySelector('button[type=submit]');
form.onsubmit = act(ask, async () => {
  const result = await request('billing/assistant', {
    projectId:$('assistant-project').value, question:$('assistant-question').value,
    consent:$('assistant-consent').checked, language:lang, requestId:crypto.randomUUID()
  });
  $('assistant-response').textContent = result.text;
  $('assistant-response').hidden = false;
  await update();
  announce();
});

const serviceForm = $('file-service-form');
const fileProject = $('file-project');
const serviceFile = $('service-file');
const previewControl = serviceForm.querySelector('button');
const serviceResult = $('service-result');

async function loadAttachments() {
  const selected = fileProject.value;
  serviceResult.hidden = true;
  previewControl.disabled = true;
  const { files } = await request('projects/' + selected + '/workflow');
  if (fileProject.value !== selected) return;
  serviceFile.replaceChildren(el('option', t('noAttachment'), {value:''}),
    ...files.map(file => el('option', file.name, {value:file.id})));
  if (files.length) serviceFile.value = files[0].id;
  previewControl.disabled = false;
}

async function previewFile() {
  const selection = { projectId:fileProject.value, fileId:serviceFile.value };
  const info = await request('billing/services/preview', selection);
  if (selection.projectId !== fileProject.value || selection.fileId !== serviceFile.value) return;
  renderService(info, selection);
}

function renderService(info, selection) {
  const { service, rows, columns, name, analysisId, requested } = info;
  const labels = {
    included: ['includedService',t('includedAmount'),'includedConfirm'],
    extended: ['extendedService',money.format(info.halalas / 100),'extendedConfirm'],
    quote: ['quoteService',t('quoteTerms'),'quoteConfirm']
  };
  const [title, price, confirm] = labels[service];
  serviceResult.replaceChildren(el('strong', t(title)), el('p', price));
  if (name) serviceResult.append(el('p', name + (rows ? ' · ' + dimensions(rows, columns) : '')));
  if (analysisId) {
    serviceResult.append(el('p',t('reportSaved')),
      el('a',t('download'),{href:new URL('analyses/' + analysisId + '/csv?lang=' + lang, api).href}));
  } else if (requested) {
    serviceResult.append(el('p',t(service === 'quote' ? 'quoteRequested' : 'created')));
  } else {
    const action = button(confirm);
    action.disabled = service === 'extended' && !state.sandbox;
    action.onclick = act(action, async () => {
      const result = await request('billing/services/confirm', {...selection,service,expectedHalalas:info.halalas,requestId:crypto.randomUUID()});
      await update();
      if (selection.projectId === fileProject.value && selection.fileId === serviceFile.value) renderService(result, selection);
      announce(service === 'extended' ? 'created' : '');
      if (service === 'extended') $('billing-orders').scrollIntoView({block:'nearest'});
    });
    serviceResult.append(action);
  }
  serviceResult.hidden = false;
}

fileProject.onchange = () => loadAttachments().catch(error => announce(error.message));
serviceFile.onchange = () => { serviceResult.hidden = true; };
serviceForm.onsubmit = act(previewControl, async () => {
  await previewFile();
  announce();
});

try {
  await update();
  const { projects } = await request('workspace');
  const active = url.searchParams.get('project');
  $('assistant-project').replaceChildren(...projects.map(project => el('option', project.name, {value:project.id})));
  if (projects.some(project => project.id === active)) $('assistant-project').value = active;
  const centerProjects = projects.filter(project => project.department && project.brief);
  fileProject.replaceChildren(...centerProjects.map(project => el('option', project.name, {value:project.id})));
  if (centerProjects.some(project => project.id === active)) fileProject.value = active;
  if (centerProjects.length) {
    await loadAttachments();
    serviceForm.hidden = false;
    $('file-service-empty').hidden = true;
  }
  if (!projects.length) {
    form.hidden = true;
    $('assistant-mode').textContent = t('noProjects');
  }
  announce();
} catch (error) { announce(error.message); }
