import { readFileSync } from 'node:fs';

const dataset = name => JSON.parse(readFileSync(new URL('../data/' + name + '.json', import.meta.url), 'utf8'));
const rents = dataset('rents');
const products = dataset('products');
export const studyKinds = ['complete', 'feasibility', 'website', 'marketing'];
export const studyOptions = {
  activities: products.activities.map(({ id, name, name_en }) => ({ id, name, name_en })),
  locations: Object.fromEntries([...new Set(rents.rows.map(row => row.city))].map(city => [
    city, [...new Set(rents.rows.filter(row => row.city === city).map(row => row.district))].filter(Boolean)
  ])),
  rentTypes: ['shop', 'office', 'warehouse', 'mall', 'none']
};

const references = [
  { title: ['المركز السعودي للأعمال', 'Saudi Business Center'], url: 'https://business.sa/' },
  { title: ['اشتراطات النشاط والموقع على بلدي', 'Municipal activity and site requirements'], url: 'https://apps.balady.gov.sa/licensestandard/default' },
  { title: ['حاسبة رسوم بلدي', 'Balady fee calculator'], url: 'https://apps.balady.gov.sa/Eservices/FeesCalculator/Home' },
  { title: ['ضريبة القيمة المضافة للمنشآت', 'VAT registration for businesses'], url: 'https://zatca.gov.sa/ar/eServices/Pages/eservices-001.aspx' },
  { title: ['مراحل الفوترة الإلكترونية', 'E-invoicing rollout phases'], url: 'https://zatca.gov.sa/ar/E-Invoicing/Introduction/Pages/Roll-out-phases.aspx' }
];

const rounded = value => Math.round(value * 100) / 100;
function number(input, max, min = 0) {
  if (input == null || input === '') return null;
  if (typeof input !== 'number' || !Number.isFinite(input) || input < min || input > max) throw new RangeError();
  return input;
}

function sources(available, ids) {
  return (ids || []).map(id => available.find(source => source.id === id))
    .filter(source => source?.url.startsWith('https://'))
    .map(({ title, url, date }) => ({ title, url, date }));
}

export function generateStudy(input, kind) {
  const activity = products.activities.find(item => item.id === input.activity);
  const city = input.city || '';
  const district = input.district || '';
  const rentType = input.rentType || 'none';
  const area = number(input.area, 100000, 1);
  const enteredRent = number(input.monthlyRent, 10000000);
  const dailyOrders = number(input.dailyOrders, 1000000);
  const price = number(input.price, 1000000);
  const variableRate = number(input.variableRate, 100);
  const fixedCosts = number(input.fixedCosts, 100000000);
  const startupCosts = number(input.startupCosts, 100000000);
  const operatingDays = number(input.operatingDays, 31, 1) ?? 30;
  if (!Number.isInteger(operatingDays)) throw new RangeError();
  const restriction = input.activity && !activity ||
    city && !Object.hasOwn(studyOptions.locations, city) ||
    district && (!city || !studyOptions.locations[city].includes(district)) ||
    !studyOptions.rentTypes.includes(rentType);
  if (restriction) throw new RangeError();

  const match = city && rentType !== 'none'
    ? rents.rows.find(row => row.city === city && (row.district || '') === district && row.type === rentType)
    : null;
  const autoRent = match && area != null ? rounded(match.avg * area / 12) : null;
  const monthlyRent = enteredRent ?? (rentType === 'none' ? 0 : autoRent);
  const hasFinancialInputs = [dailyOrders, price, variableRate, fixedCosts, monthlyRent].every(value => value != null);
  const contribution = price != null && variableRate != null ? price * (1 - variableRate / 100) : null;
  const scenarios = hasFinancialInputs ? [-.2, 0, .2].map(variation => {
    const volume = rounded(dailyOrders * operatingDays * (1 + variation));
    return {
      variation, volume, revenue: rounded(volume * price),
      operatingResult: rounded(volume * contribution - fixedCosts - monthlyRent)
    };
  }) : [];

  return {
    kind, activity: activity ? [activity.name, activity.name_en] : null, city, district, rentType, area,
    rent: {
      monthly: monthlyRent, basis: enteredRent != null ? 'client' : rentType === 'none' ? 'none' : match && area != null ? 'dataset' : 'missing',
      snapshot: match ? {
        min: match.min, avg: match.avg, max: match.max, period: match.period, confidence: match.confidence,
        sources: sources(rents.sources, match.sources), updated: rents.updated, note: match.note
      } : null
    },
    products: (activity?.products || []).slice(0, 5).map(item => ({
      name: [item.name, item.name_en], unit: item.unit, price: item.price, confidence: item.confidence,
      demand: item.demand, note: item.note, sources: sources(products.sources, item.sources)
    })),
    productsUpdated: activity ? products.updated : null,
    financial: {
      dailyOrders, price, variableRate, fixedCosts, monthlyRent, operatingDays, startupCosts, scenarios,
      paybackMonths: startupCosts != null && scenarios[1]?.operatingResult > 0 ? rounded(startupCosts / scenarios[1].operatingResult) : null,
      breakEvenOrders: hasFinancialInputs && contribution > 0 ? Math.ceil((fixedCosts + monthlyRent) / contribution) : null
    },
    government: references,
    website: kind === 'complete' || kind === 'website' ? [
      ['الرئيسية وصفحات الخدمات أو المنتجات مع وصف وسعر واضح', 'Home and service or product pages with clear copy and prices'],
      ['صفحات للطلب والتواصل وسياسات الخصوصية والاسترجاع بحسب النشاط', 'Order and contact pages with privacy and returns policies as applicable'],
      ['اختبار الجوال وسهولة الوصول وربط القياس قبل الإطلاق', 'Test mobile, accessibility and measurement before launch']
    ] : [],
    marketing: kind === 'complete' || kind === 'marketing' ? [
      ['تحديد الشرائح وسبب الشراء، وصياغة عرض واضح لكل شريحة', 'Identify segments and purchasing drivers, and define a clear offer'],
      ['تجربة محتوى تعريفي وعرض واحد بحملة محدودة ثم مقارنة النتائج', 'Test education content and one offer in a small campaign, then compare results'],
      ['متابعة التحويل وتكلفة اكتساب العميل والعائد على الإنفاق', 'Track conversions, customer acquisition cost and return on spend']
    ] : []
  };
}
