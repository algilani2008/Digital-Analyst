import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateStudy } from '../server/project-study.mjs';

test('builds sourced rent and products with deterministic scenarios and no unsupported legal assertion', () => {
  const report = generateStudy({
    activity:'rest', city:'الرياض', district:'العليا', rentType:'shop', area:60, monthlyRent:10000,
    dailyOrders:50, price:40, variableRate:25, fixedCosts:15000
  }, 'complete');
  assert.equal(report.rent.monthly, 10000);
  assert.equal(report.rent.snapshot.confidence, 'estimate');
  assert.equal(report.products[0].sources[0].url.startsWith('https://'), true);
  assert.equal(report.financial.scenarios[1].revenue, 60000);
  assert.equal(report.financial.scenarios[1].operatingResult, 20000);
  assert.equal(report.financial.breakEvenOrders, 834);
  assert.ok(report.government.length >= 4);
  assert.ok(report.website.length && report.marketing.length);
});

test('protects unknown locations and leaves calculations without a comparable rent incomplete', () => {
  assert.throws(() => generateStudy({ city:'الرياض', district:'Invalid' }, 'complete'), RangeError);
  assert.throws(() => generateStudy({ variableRate:101 }, 'complete'), RangeError);
  const report = generateStudy({ city:'الرياض', district:'العليا', rentType:'warehouse', area:100 }, 'feasibility');
  assert.equal(report.rent.basis, 'missing');
  assert.deepEqual(report.financial.scenarios, []);
  assert.deepEqual(report.website, []);
  assert.deepEqual(report.marketing, []);
});

test('keeps archived rental estimates out of the financial result', () => {
  const report = generateStudy({ city:'الرياض', district:'العليا', rentType:'shop', area:60,
    dailyOrders:50, price:40, variableRate:25, fixedCosts:15000 }, 'complete');
  assert.equal(report.rent.snapshot.avg, 2000);
  assert.equal(report.rent.monthly, null);
  assert.equal(report.rent.basis, 'missing');
  assert.deepEqual(report.financial.scenarios, []);
});
