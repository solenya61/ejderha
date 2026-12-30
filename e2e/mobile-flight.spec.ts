import { expect, test } from '@playwright/test';

test.use({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
});

test('mobile flight presents touch controls without horizontal overflow', async ({ page }) => {
  await page.goto('/?autostart=1');

  await expect(page.locator('[data-testid="berk-canvas-host"] canvas')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Süzül' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Kanat' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ateş' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hızlan' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
