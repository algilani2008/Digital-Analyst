import { currentPlans } from '../server/billing-catalog.mjs';
import { fileServices } from '../server/file-services.mjs';
const sar = value => Number(value.toFixed(2));
const vat = .15;
const gatewayPercent = .03;
const gatewayFixed = 1;
const creditBudget = .04;
const support = 12;
const fixed = 1800;

const [plan] = currentPlans;
const price = plan.monthly / 100;
const credits = plan.monthlyCredits;
const fee = amount => (amount * gatewayPercent + gatewayFixed) * (1 + vat);
const gateway = fee(price);
const net = price / (1 + vat);
const contribution = net - gateway - credits * creditBudget - support;
console.table({ price: sar(price), net: sar(net), gateway: sar(gateway), fullCreditBudget: sar(credits * creditBudget),
  support, contribution: sar(contribution), breakEvenSubscriptions: Math.ceil(fixed / contribution),
  subscriptionsForAnnualRecovery: Math.ceil((fixed + 20000 / 12) / contribution) });
console.table([50, 100, 200].map(subscribers => ({
  subscribers, gross: sar(price * subscribers), taxesExcluded: sar(net * subscribers),
  afterBudgetedCosts: sar(contribution * subscribers - fixed)
})));

const extended = fileServices.extended.halalas / 100;
const directCostCeiling = 20;
console.table({ extended, directCostCeiling, contributionAtCeiling: sar(extended / (1 + vat) - fee(extended) - directCostCeiling) });
