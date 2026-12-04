export const currentPlans = [
  { id: 'center', name: ['باقة المركز','Center plan'], monthly: 14900, monthlyCredits: 100 }
];

export const plans = [
  ...currentPlans,
  { id: 'starter', name: ['الأساسية','Starter'], monthly: 7900, annual: 79000, monthlyCredits: 100 },
  { id: 'growth', name: ['النمو','Growth'], monthly: 17900, annual: 179000, monthlyCredits: 400 },
  { id: 'business', name: ['الأعمال','Business'], monthly: 34900, annual: 349000, monthlyCredits: 1000 }
];

export const topups = [
  { id: 'topup-100', name: ['١٠٠ رصيد إضافي','100 additional credits'], total: 1900, credits: 100 },
  { id: 'topup-500', name: ['٥٠٠ رصيد إضافي','500 additional credits'], total: 6900, credits: 500 }
];

export function itemFor(sku, cycle) {
  if (cycle === 'topup') {
    const item = topups.find(item => item.id === sku);
    return item && { halalas: item.total, credits: item.credits };
  }
  if (cycle !== 'monthly' && cycle !== 'annual') return;
  const plan = plans.find(plan => plan.id === sku);
  return plan?.[cycle] && { halalas: plan[cycle], credits: plan.monthlyCredits * (cycle === 'annual' ? 12 : 1) };
}

export function nextTerm(date, cycle) {
  const months = cycle === 'annual' ? 12 : 1;
  const end = new Date(date);
  const day = end.getUTCDate();
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + months);
  const last = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  end.setUTCDate(Math.min(day, last));
  return end.getTime();
}
