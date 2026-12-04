import assert from 'node:assert/strict';
import { test } from 'node:test';
import { limits, reportCsv, summarize } from '../server/analytics.mjs';

test('summarizes populated, missing and numeric cells without coercing text or booleans', () => {
  const result = summarize([
    [' الفرع ', 'المبيعات'],
    ['جدة', '20.50'],
    ['الرياض', 10],
    ['الدمام', ''],
    ['مكة', true],
    ['الخبر', '12 SAR'],
    ['', '']
  ]);
  assert.deepEqual(result, {
    rows: 5,
    columns: [
      { name: 'الفرع', missing: 0, numeric: 0, min: null, max: null, total: null, average: null },
      { name: 'المبيعات', missing: 1, numeric: 2, min: 10, max: 20.5, total: 30.5, average: 15.25 }
    ]
  });
});

test('rejects empty tables, ambiguous headers and rows outside supported bounds', () => {
  assert.throws(() => summarize([['A', ' A '], [1, 2]]), /invalid_headers/);
  assert.throws(() => summarize([[''], [1]]), /invalid_headers/);
  assert.throws(() => summarize([['A'], [null]]), /invalid_table/);
  assert.throws(() => summarize([['A'], [1, 2]]), /invalid_table/);
  assert.throws(() => summarize([['A'], [{ value: 1 }]]), /invalid_table/);
  assert.throws(() => summarize([['A'], ...Array.from({ length: limits.rows + 1 }, () => [1])]), /invalid_table/);
});

test('localizes UTF-8 export and makes text safe for spreadsheet import', () => {
  const report = summarize([['=1+1', 'ยอด "Q1"'], [-5, 10]]);
  const csv = reportCsv(report, 'ar');
  assert.match(csv, /^\uFEFF"العمود",/);
  assert.ok(csv.includes('"\'=1+1","0","1","-5","-5","-5","-5"'));
  assert.ok(csv.includes('"ยอด ""Q1"""'));
  assert.match(reportCsv(report, 'en'), /^\uFEFF"Column",/);
});

test('forecasts a chronological linear trend and reports chronological holdout error', () => {
  const rows = [['Sales', 'Incomplete'], ...Array.from({ length: 12 }, (_, i) => [10 + i * 3, i === 4 ? '' : i])];
  const report = summarize(rows, { ordered: true });
  assert.deepEqual(report.columns[0].forecast, { next: 46, mae: 0, lower: 46, upper: 46, holdout: 5 });
  assert.equal(report.columns[1].forecast, undefined);
  assert.equal(summarize(rows).columns[0].forecast, undefined);
  assert.match(reportCsv(report, 'en'), /"Next forecast","Mean absolute error"/);
});
