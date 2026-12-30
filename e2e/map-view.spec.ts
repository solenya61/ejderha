import { expect, test } from '@playwright/test';

test('map shortcut opens the 3D flight scene, not the schematic overlay', async ({ page }) => {
  const houseResponse = page.waitForResponse((response) =>
    response.url().endsWith('/assets/viking_house.glb')
  );
  const treeResponse = page.waitForResponse((response) =>
    response.url().endsWith('/assets/viking_tree.glb')
  );

  await page.goto('/?map=1');

  await expect(page.locator('[data-testid="berk-canvas-host"] canvas')).toBeVisible();
  await expect(page.locator('svg[aria-label*="Berk Adası"]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Atmosfer ve kamera ayarları' })).toBeVisible();
  expect((await houseResponse).status()).toBe(200);
  expect((await treeResponse).status()).toBe(200);
});
