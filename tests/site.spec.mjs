import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const require = createRequire(import.meta.url);
const XLSX = require('../assets/vendor/xlsx-0.20.3.full.min.js');

test('redesigned home works in Arabic desktop and English mobile', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1024 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حلّل بياناتك وافهم ما وراء الأرقام' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  const chart = page.getByRole('img', { name: 'رسم خطي لآخر ١٢ شهر' });
  await expect(chart).toBeVisible();
  await page.getByRole('button', { name: 'التحويل', exact: true }).click();
  await expect(page.getByRole('button', { name: 'التحويل', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#k3')).toHaveText('+83%');
  await page.screenshot({ path: testInfo.outputPath('homepage-ar-desktop.png') });

  await page.getByRole('button', { name: 'الوضع الليلي' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByRole('heading', { name: 'Analyze your data and see what drives the numbers' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('#chart').getByText('Jan', { exact: true })).toBeAttached();
  expect(await page.locator('html').evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: testInfo.outputPath('homepage-en-mobile-dark.png') });
  const results = await new AxeBuilder({ page }).include('.hero').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(n => n.target) }))).toEqual([]);
  await page.getByRole('link', { name: 'Try the free tools' }).click();
  await expect(page).toHaveURL(/\/tools\.html/);
});

test('a subscriber signs up, analyzes a workbook, reloads, exports and signs out', async ({ page }, testInfo) => {
  await page.goto('/?lang=en');
  await page.getByRole('link', { name: 'Start analyzing' }).click();
  await expect(page.getByRole('heading', { name: 'Create account' })).toBeVisible();
  await page.getByLabel('Email').fill('browser@example.test');
  await page.getByLabel('Password').fill('A-fresh-example-2026');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByLabel('Project name').fill('Sales');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Sales' })).toBeVisible();

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ['Branch', 'Revenue'], ['Jeddah', 80], ['Riyadh', 40]
  ]), 'Sales');
  await page.getByLabel('Dataset').setInputFiles({
    name: 'sales.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }))
  });
  await page.getByRole('button', { name: 'Analyze and save summary' }).click();
  await expect(page.getByRole('status')).toHaveText('Analysis summary saved.');
  await expect(page.getByRole('row', { name: 'Revenue 0 2 40 80 120 60' })).toBeVisible();

  await page.getByLabel('Dataset').setInputFiles({ name: 'inventory.csv', mimeType: 'text/csv', buffer: Buffer.from('Item,Count\n"Box, small",3\nBox,7\n') });
  await page.getByRole('button', { name: 'Analyze and save summary' }).click();
  await expect(page.getByRole('row', { name: 'Count 0 2 3 7 10 5' })).toBeVisible();

  await page.getByLabel('Dataset').setInputFiles({
    name: 'operations.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify([['Tasks'], [4], [6]]))
  });
  await page.getByRole('button', { name: 'Analyze and save summary' }).click();
  await expect(page.getByRole('row', { name: 'Tasks 0 2 4 6 10 5' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('row', { name: 'Tasks 0 2 4 6 10 5' })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download CSV' }).click();
  expect((await download).suggestedFilename()).toBe('analysis.csv');
  const xlsxDownload = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download Excel' }).click();
  const savedWorkbook = await xlsxDownload;
  expect(savedWorkbook.suggestedFilename()).toBe('analysis.xlsx');
  const exported = XLSX.read(await readFile(await savedWorkbook.path()));
  const [headers, totals] = XLSX.utils.sheet_to_json(exported.Sheets[exported.SheetNames[0]], { header: 1 });
  expect(headers).toContain('Average');
  expect(totals).toEqual(['Tasks', 0, 2, 4, 6, 10, 5]);

  await page.getByRole('button', { name: 'العربية' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('link', { name: 'تنزيل CSV' })).toBeVisible();
  expect(await page.locator('html').evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: testInfo.outputPath('workspace-ar-mobile.png'), fullPage: true });
  await page.evaluate(() => { window.print = () => {}; });
  await page.getByRole('button', { name: 'طباعة أو حفظ PDF' }).click();
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('rowheader', { name: 'Tasks' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'المتوسط' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'المشاريع' })).toBeHidden();
  const pdf = await page.pdf({ path: testInfo.outputPath('analysis-ar.pdf'), format: 'A4' });
  expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(n => n.target) }))).toEqual([]);
  await page.getByRole('button', { name: 'تسجيل الخروج' }).click();
  await expect(page.getByRole('heading', { name: 'تسجيل الدخول' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'تسجيل الدخول' })).toBeVisible();
});
