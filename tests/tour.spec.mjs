import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('a visitor can watch the tour, pause, seek and dismiss it on mobile', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const requests = [];
  page.on('request', request => {
    if (/digital-world\.(mp4|webm)$/.test(request.url())) requests.push(request.url());
  });

  await page.goto('/?lang=en');
  const launcher = page.getByRole('link', { name: /Watch how the platform works/ });
  await expect(launcher).toBeVisible();
  expect(requests).toEqual([]);
  await launcher.click();

  const player = page.getByRole('dialog', { name: 'From project brief to report' });
  const video = page.locator('#tour-video');
  await expect(player).toBeVisible();
  await expect.poll(() => video.evaluate(el => el.duration || 0)).toBeGreaterThan(32);
  await expect.poll(() => video.evaluate(el => el.currentTime)).toBeGreaterThan(0);
  await expect.poll(() => video.evaluate(el => el.textTracks[0]?.cues?.length || 0)).toBe(8);
  await video.evaluate(el => { el.pause(); el.currentTime = 22; });
  await expect.poll(() => video.evaluate(el => el.currentTime)).toBeCloseTo(22, 1);
  await expect.poll(() => video.evaluate(el => el.seeking)).toBe(false);
  expect(requests.length).toBeGreaterThan(0);
  await page.screenshot({ path: testInfo.outputPath('tour-mobile-result.png') });

  await player.getByText('Video description').click();
  await expect(player.getByText(/total revenue of SAR 35,600/)).toBeVisible();
  const axe = await new AxeBuilder({ page }).include('#tour-dialog').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(axe.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) }))).toEqual([]);
  await video.evaluate(el => el.play());
  await expect.poll(() => video.evaluate(el => el.paused)).toBe(false);
  await page.keyboard.press('Escape');
  await expect(player).toBeHidden();
  await expect(launcher).toBeFocused();
  expect(await video.evaluate(el => el.paused)).toBe(true);
});

test('the tour server supports HTTP byte ranges and captions', async ({ request }) => {
  for (const format of ['mp4', 'webm']) {
    const url = '/assets/media/digital-world.' + format;
    const metadata = await request.head(url);
    expect(metadata.status()).toBe(200);
    expect(metadata.headers()['content-type']).toBe('video/' + format);
    expect(metadata.headers()['accept-ranges']).toBe('bytes');
    const length = Number(metadata.headers()['content-length']);
    const beginning = await request.get(url, { headers: { Range: 'bytes=0-511' } });
    expect(beginning.status()).toBe(206);
    expect(beginning.headers()['content-range']).toBe('bytes 0-511/' + length);
    expect((await beginning.body()).length).toBe(512);

    const tail = await request.get(url, { headers: { Range: 'bytes=-32' } });
    expect(tail.status()).toBe(206);
    expect((await tail.body()).length).toBe(32);
    const missing = await request.get(url, { headers: { Range: 'bytes=' + length + '-' } });
    expect(missing.status()).toBe(416);
    expect(missing.headers()['content-range']).toBe('bytes */' + length);
  }
  const captions = await request.get('/assets/media/digital-world.en.vtt');
  expect(captions.status()).toBe(200);
  expect(captions.headers()['content-type']).toMatch(/^text\/vtt/);
  expect(await captions.text()).toContain('SAR 35,600');
});
