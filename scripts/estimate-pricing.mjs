import { plans } from '../server/billing-catalog.mjs';

const shares = { starter: .70, growth: .25, business: .05 };
const sar = value => Number(value.toFixed(2));
const vat = .15;
const gatewayPercent = .03;
const gatewayFixed = 1;
const creditBudget = .04;
const support = 12;
const fixed = 1800;

const price = plans.reduce((sum, plan) => sum + shares[plan.id] * plan.monthly / 100, 0);
const credits = plans.reduce((sum, plan) => sum + shares[plan.id] * plan.monthlyCredits, 0);
const gateway = (price * gatewayPercent + gatewayFixed) * (1 + vat);
const net = price / (1 + vat);
const contribution = net - gateway - credits * creditBudget - support;
console.table({ price: sar(price), net: sar(net), gateway: sar(gateway), fullCreditBudget: sar(credits * creditBudget),
  support, contribution: sar(contribution), breakEvenSubscriptions: Math.ceil(fixed / contribution) });
console.table([50, 100, 200].map(subscribers => ({
  subscribers, gross: sar(price * subscribers), taxesExcluded: sar(net * subscribers),
  afterBudgetedCosts: sar(contribution * subscribers - fixed)
})));
