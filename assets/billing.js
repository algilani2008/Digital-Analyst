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
  plans:['باقات الاشتراك','Subscription plans'], addCredits:['شحن رصيد إضافي','Top up credits'], planChoose:['اختر الباقة','Choose plan'],
  charge:['اطلب الشحن','Order a top-up'], credits:['رصيد','credits'], orders:['سجل الدفع التجريبي','Sandbox payment history'],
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
  credits_exhausted:['رصيد حسابك خلص. اشحن رصيدًا إضافيًا.','Your account credits are exhausted. Top up to continue.'],
  provider_credit:['رصيد مزود OpenAI أو الحد المالي غير كافٍ. يدير مالك المنصة الرصيد من حساب المزود. أُعيد رصيد السؤال.',
    'The OpenAI provider balance or spend limit is insufficient. The platform owner manages it in OpenAI billing. Your credit was restored.'],
  provider_daily_limit:['وصل الاستخدام الحقيقي للسقف اليومي المحدد للخادم.','The server has reached the configured daily live-usage limit.'],
  provider_unavailable:['تعذر تشغيل المزود الآن. تُعاد أي وحدة رصيد حُجزت للطلب الفاشل.','The provider is unavailable. A credit reserved for a failed request is restored.'],
  active_plan_conflict:['لديك باقة سارية. تغيير الباقة متاح بعد انتهاء المدة في هذه التجربة.','You have an active plan. Plan changes are available at term end in this preview.'],
  consent_required:['وافق على إرسال السؤال قبل استخدام المزود.','Consent to sending the question before using the provider.'],
  invalid_fields:['تحقق من المدخلات.','Check your inputs.'], login_required:['سجّل الدخول لعرض الاشتراك.','Sign in to access billing.'],
  error:['تعذر إكمال العملية. حاول مجددًا.','Could not complete the request. Try again.']
};
const t = key => (copy[key] || copy.error)[english];
let state;
let cycle = 'monthly';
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

function offer(sku, period, amount, credits, label, isTopup) {
  const card = tile(label, money.format(amount / 100));
  const buy = button(isTopup ? 'charge' : 'planChoose');
  card.append(el('span', formatter.format(credits) + ' ' + t('credits')), buy);
  buy.onclick = act(buy, async () => {
    await request('billing/orders', { sku, cycle:period, requestId:crypto.randomUUID() });
    await update();
    announce('created');
    $('billing-orders').scrollIntoView({block:'nearest'});
  });
  return card;
}

function renderOffers() {
  $('billing-plans').replaceChildren(...state.plans.map(plan => offer(plan.id, cycle, plan[cycle],
    plan.monthlyCredits * (cycle === 'annual' ? 12 : 1), plan.name[english], false)));
  $('billing-topups').replaceChildren(...state.topups.map(item => offer(item.id, 'topup', item.total, item.credits, item.name[english], true)));
  $('billing-catalog').hidden = !state.sandbox;
}

function renderOrders() {
  const offers = [...state.plans, ...state.topups];
  const rows = state.orders.map(order => {
    const name = offers.find(item => item.id === order.sku)?.name[english] || order.sku;
    const row = el('div', null, {class:'billing-row'});
    row.append(el('strong', name), el('span', money.format(order.halalas / 100) + ' · ' + t(order.state)));
    if (order.state === 'pending' && state.sandbox) {
      const actions = el('div', null, {class:'billing-actions'});
      for (const [label, result] of [['settle','paid'], ['reject','failed']]) {
        const action = button(label);
        action.onclick = act(action, async () => {
          await request('billing/orders/' + order.id + '/simulate', { state:result });
          await update();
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
    tile(t('included'), formatter.format(wallet.included)), tile(t('topup'), formatter.format(wallet.topup))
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
$('billing-cycle').addEventListener('click', event => {
  const selected = event.target.closest('button[data-cycle]');
  if (!selected || !state) return;
  cycle = selected.dataset.cycle;
  for (const item of $('billing-cycle').querySelectorAll('button')) item.setAttribute('aria-pressed', String(item === selected));
  renderOffers();
});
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

try {
  await update();
  const { projects } = await request('workspace');
  const active = url.searchParams.get('project');
  $('assistant-project').replaceChildren(...projects.map(project => el('option', project.name, {value:project.id})));
  if (projects.some(project => project.id === active)) $('assistant-project').value = active;
  if (!projects.length) {
    form.hidden = true;
    $('assistant-mode').textContent = t('noProjects');
  }
  announce();
} catch (error) { announce(error.message); }
