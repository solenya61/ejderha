import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';

test('title screen starts flight and exposes the built revision', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Berk Gökyüzü' })).toBeVisible();
  const buildBadge = page.locator('[aria-label^="Build "]');
  await expect(buildBadge).toBeVisible();
  await expect(buildBadge).toContainText('BUILD');
  const revision = execFileSync('git', ['rev-parse', '--short=8', 'HEAD'], {
    encoding: 'utf8',
  }).trim();
  await expect(buildBadge).toHaveAttribute('aria-label', new RegExp(`^Build ${revision}(\\+dirty)?$`));

  await page.getByRole('button', { name: /Uçuşa Başla/ }).click();
  await expect(page.getByRole('button', { name: 'Atmosfer ve kamera ayarları' })).toBeVisible();
});
