import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('the home stays compact and old links lead to the relocated pages', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('main > section')).toHaveCount(1);
  const nav = page.getByRole('navigation', { name: 'التنقل الرئيسي' });
  await nav.getByRole('link', { name: 'الباقات' }).click();
  await expect(page).toHaveURL(/pricing\.html$/);
  await expect(page.getByRole('heading', { name: 'الباقات والأسعار' })).toBeVisible();
  const consultation = page.getByRole('link', { name: 'احجز الاستشارة' });
  await expect(consultation).toHaveAttribute('href', /support\.html\?pkg=/);
  await consultation.click();
  await expect(page).toHaveURL(/support\.html#contact$/);
  await expect(page.locator('#f-type')).toHaveValue('الباقة المجانية: استشارة أولى');
  await page.goto('/index.html#packages');
  await expect(page).toHaveURL(/pricing\.html#packages$/);
  await page.goto('/index.html?pkg=' + encodeURIComponent('دراسة جدوى تفصيلية') + '&msg=Example#contact');
  await expect(page).toHaveURL(/support\.html#contact$/);
  await expect(page.locator('#f-type')).toHaveValue('دراسة جدوى تفصيلية');
  await expect(page.locator('#f-msg')).toHaveValue('Example');
  await page.goto('/services.html#discover');
  await expect(page.locator('#q-sector input')).not.toHaveCount(0);
  await page.getByRole('button', { name: 'أرسل الخطة مع طلبك' }).click();
  await expect(page.locator('#f-msg')).toHaveValue(/خطتي من أداة/);
  await page.goto('/tools.html');
  await page.getByRole('button', { name: 'جرّب ببيانات تجريبية' }).first().click();
  await expect(page.locator('#out-sales')).toContainText('اطلب عرض سعر');
  await expect(page.locator('#out-sales').getByRole('link', { name: 'اطلب عرض سعر' })).toHaveAttribute('href', /^support\.html\?pkg=/);
});

test('visit 3D departments and save an authenticated project brief', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 940 });
  await page.goto('/office.html');
  const departments = page.getByRole('group', { name: 'اختيار القسم' });
  await expect(departments.getByRole('button')).toHaveCount(6);
  await departments.getByRole('button', { name: 'التشغيل والخدمات المكتبية' }).click();
  await expect(page.getByText('مسؤول الخدمات المكتبية والضيافة')).toBeVisible();
  await expect(page.getByText('مسؤول النظافة وتجهيز المكتب')).toBeVisible();
  await expect(page.locator('#office-roles article')).toHaveCount(3);
  await expect(page.locator('#office-poster')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('office-overview.png') });

  await page.getByRole('button', { name: 'تشغيل الجولة ثلاثية الأبعاد' }).click();
  await expect(page.locator('#office-canvas canvas')).toBeVisible({ timeout: 15000 });
  await page.getByRole('button', { name: 'تدوير المشهد' }).click();
  await departments.getByRole('button', { name: 'تحليل البيانات وذكاء الأعمال' }).click();
  await expect(page.getByText('أخصائي ذكاء الأعمال', { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('office-3d.png') });
  await page.getByRole('button', { name: 'نظرة عامة' }).click();
  await page.getByRole('button', { name: 'صورة المكتب' }).click();
  await expect(page.locator('#office-poster')).toBeVisible();
  await page.getByRole('button', { name: 'تشغيل الجولة ثلاثية الأبعاد' }).click();
  await expect(page.locator('#office-canvas canvas')).toHaveCount(1);

  await page.getByRole('link', { name: 'ابدأ من هذا القسم' }).click();
  await expect(page).toHaveURL(/from=office&department=analytics/);
  await page.getByRole('button', { name: 'إنشاء حساب' }).click();
  await page.getByLabel('البريد الإلكتروني').fill('office-user@example.test');
  await page.getByLabel('كلمة المرور').fill('Office-brief-fixture-2026');
  await page.getByRole('button', { name: 'إنشاء حساب' }).click();
  await expect(page.getByLabel('القسم', { exact: true })).toHaveValue('analytics');
  await page.getByLabel('اسم المشروع').fill('مبيعات الفروع');
  await page.getByLabel('هدف المشروع').fill('مقارنة الفروع وتحديد أعلى الفئات مبيعًا.');
  await page.getByRole('button', { name: 'احفظ ملخص المشروع' }).click();
  await expect(page.getByRole('status')).toHaveText('حُفظ ملخص المشروع في حسابك.');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'ملخص التسليم المحفوظ' })).toBeVisible();
  await expect(page.getByText('مقارنة الفروع وتحديد أعلى الفئات مبيعًا.')).toBeVisible();
  await expect(page.getByLabel('ملف البيانات')).toBeVisible();
});

test('mobile uses the office directory when 3D is unavailable', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/assets/three/three.module.js', route => route.abort());
  await page.goto('/office.html?lang=en');
  const departments = page.getByRole('group', { name: 'Select a department' });
  await expect(departments.getByRole('button')).toHaveCount(6);
  await page.getByRole('button', { name: 'Start the 3D tour' }).click();
  await expect(page.getByRole('status')).toContainText('3D is unavailable');
  await expect(page.locator('#office-poster')).toBeVisible();
  await departments.getByRole('button', { name: 'Design and quality' }).click();
  await expect(page.getByText('UX designer')).toBeVisible();
  expect(await page.locator('html').evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: testInfo.outputPath('office-mobile.png'), fullPage: true });
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(n => n.target) }))).toEqual([]);
});
