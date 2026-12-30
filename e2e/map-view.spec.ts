import { expect, test } from '@playwright/test';

test('map shortcut opens the 3D flight scene, not the schematic overlay', async ({ page }) => {
  const dragonLoadWarnings: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'warning' && message.text().includes('Uploaded Night Fury GLB')) {
      dragonLoadWarnings.push(message.text());
    }
  });
  const houseResponse = page.waitForResponse((response) =>
    response.url().endsWith('/assets/viking_house.glb')
  );
  const treeResponse = page.waitForResponse((response) =>
    response.url().endsWith('/assets/viking_tree.glb')
  );
  const dragonResponse = page.waitForResponse((response) =>
    response.url().endsWith('/assets/night_fury.glb')
  );

  await page.goto('/?map=1');

  await expect(page.locator('[data-testid="berk-canvas-host"] canvas')).toBeVisible();
  await expect(page.locator('svg[aria-label*="Berk Adası"]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Atmosfer ve kamera ayarları' })).toBeVisible();
  expect((await houseResponse).status()).toBe(200);
  expect((await treeResponse).status()).toBe(200);
  expect((await dragonResponse).status()).toBe(200);
  expect(dragonLoadWarnings).toEqual([]);
});
