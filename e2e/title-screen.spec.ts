import { expect, test } from '@playwright/test';

test('title screen starts flight and exposes the built revision', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Berk Gökyüzü' })).toBeVisible();
  const buildBadge = page.locator('[aria-label^="Build "]');
  await expect(buildBadge).toBeVisible();
  await expect(buildBadge).toContainText('BUILD');

  await page.getByRole('button', { name: /Uçuşa Başla/ }).click();
  await expect(page.getByRole('button', { name: 'Atmosfer ve kamera ayarları' })).toBeVisible();
});
