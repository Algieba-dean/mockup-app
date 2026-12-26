import { test, expect } from '@playwright/test';

test('batch import survives reload beyond localStorage quota', async ({ page }) => {
  await page.goto('/');
  const assets = page.getByRole('tab', { name: /素材/ });
  await assets.click();
  await page.locator('aside.sidebar').first().locator('input[type=file]').setInputFiles([
    'example/13_sync_QRCode_scan.png', 'example/02_widget.png',
  ]);
  const cards = page.locator('aside.sidebar .asset-card-wrapper');
  await expect(cards).toHaveCount(2);
  await expect(page.locator('header [title*="保存"]')).toBeVisible();
  await page.reload();
  await assets.click();
  await expect(cards).toHaveCount(2);
});

test('failed save replaces previous success and keeps committed project', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('header [title*="保存"]')).toBeVisible();
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      const result = put.apply(this, args);
      this.transaction.abort();
      return result;
    };
  });
  await page.locator('button.asset-item-add').click();
  await expect(page.locator('header [role=alert]')).toContainText('保存失败');
  await page.reload();
  await expect(page.locator('.asset-card-wrapper')).toHaveCount(2);
});

test('legacy assets migrate once and remain available after localStorage is cleared', async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.seeded) {
      localStorage.mockup_app_screenshots = JSON.stringify(['data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>']);
      sessionStorage.seeded = 'yes';
    }
  });
  await page.goto('/');
  await expect(page.locator('header [title*="保存"]')).toBeVisible();
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole('tab', { name: /素材/ }).click();
  await expect(page.locator('aside.sidebar .asset-card-wrapper')).toHaveCount(1);
});
