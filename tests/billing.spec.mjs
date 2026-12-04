import { expect, test } from '@playwright/test';

test('a subscriber simulates the monthly center plan, then analyzes a project with one credit', async ({ page }, testInfo) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto('/workspace/?mode=signup&lang=en');
  await page.getByLabel('Email').fill('billing-preview-e2e@example.test');
  await page.getByLabel('Password').fill('Billing-browser-fixture-2026');
  await page.getByRole('button',{name:'Create account'}).click();
  await page.getByLabel('Project name').fill('Retail planning');
  await page.getByRole('button',{name:'Create project'}).click();
  await expect(page.getByRole('heading',{name:'Retail planning'})).toBeVisible();
  await page.getByRole('link',{name:'Subscriptions and credits'}).click();
  await expect(page.getByRole('heading',{name:'Subscriptions and credits'})).toBeVisible();
  await expect(page.getByText('Payments are simulated.',{exact:false})).toBeVisible();
  await expect(page.locator('#billing-plans').getByText(/SAR.*149/)).toBeVisible();
  await page.getByRole('button',{name:'Subscribe monthly'}).click();
  await page.getByRole('button',{name:'Simulate success'}).click();
  await expect(page.locator('#billing-wallet')).toContainText('100');
  await page.getByLabel('Your study question').fill('What numbers should I add to my study?');
  await page.getByRole('button',{name:'Send question for one credit'}).click();
  await expect(page.locator('#assistant-response')).toContainText('target segment');
  await expect(page.locator('#billing-wallet .billing-tile').filter({hasText:'Plan credits'})).toContainText('99');
  await page.getByRole('button',{name:'Cancel sandbox renewal'}).click();
  await expect(page.locator('#billing-term')).toContainText('Sandbox renewal canceled');
  await page.reload();
  await expect(page.locator('#billing-term')).toContainText('Sandbox renewal canceled');
  await expect(page.locator('#billing-usage')).toContainText('Completed');
  await page.screenshot({path:testInfo.outputPath('billing-mobile.png'),fullPage:true});
});
