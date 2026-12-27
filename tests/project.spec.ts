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

test('a stale tab cannot replace newer pages and retains its local edit', async ({ page, context }) => {
  const other = await context.newPage();
  for (const tab of [page, other]) {
    await tab.goto('/');
    await expect(tab.locator('header [title*="保存"]')).toBeVisible();
  }
  await page.locator('button.asset-item-add').click();
  await expect(page.locator('.asset-card-wrapper')).toHaveCount(3);
  await expect(page.locator('header [title*="保存"]')).toBeVisible();
  await other.getByRole('tab', { name: '文字' }).click();
  await other.locator('#title-text').fill('另一份草稿');
  await expect(other.locator('header [role=alert]')).toContainText('其他标签页');
  await expect(other.locator('#title-text')).toHaveValue('另一份草稿');
  await page.reload();
  await expect(page.locator('.asset-card-wrapper')).toHaveCount(3);
});

test('a title edit writes no image data', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: /素材/ }).click();
  await page.locator('aside.sidebar').first().locator('input[type=file]').setInputFiles('example/01_dashboard_.png');
  await expect(page.locator('aside.sidebar .asset-card-wrapper')).toHaveCount(1);
  await expect(page.locator('header [title*="保存"]')).toBeVisible();
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (JSON.stringify(value).includes('data:image/')) throw new Error('Rewrote image');
      return put.call(this, value, key);
    };
  });
  await page.getByRole('tab', { name: '文字' }).click();
  await page.locator('#title-text').fill('只修改文字');
  await expect(page.locator('header [title*="保存"]')).toBeVisible();
  await page.reload();
  await page.getByRole('tab', { name: '文字' }).click();
  await expect(page.locator('#title-text')).toHaveValue('只修改文字');
});

test('v1 screenshot indexes migrate to stable, deduplicated assets', async ({ page }) => {
  const src = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>';
  await page.route('**/seed-v1', route => route.fulfill({ contentType: 'text/html', body: '<html></html>' }));
  await page.goto('/seed-v1');
  await page.evaluate(src => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('mockup-app', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('project');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('project', 'readwrite');
      const store = tx.objectStore('project');
      store.put([src, src], 'screenshots');
      store.put([{
        id: 'v1', title: '旧标题', subtitle: '', bgType: 'solid', bgColor: '#fff', bgBlur: 0,
        titleFontFamily: 'Geist', subtitleFontFamily: 'Geist', titleFontSize: 80, subtitleFontSize: 40,
        devices: [{ id: 'v1dev', deviceModel: 'iphone_16_pro_light', screenshotSrc: '__ss_ref__:1',
          angle: 0, skewX: 0, scale: 1, offsetX: 0, offsetY: 0 }],
      }], 'pages');
      tx.oncomplete = () => { open.result.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }), src);
  await page.goto('/');
  await expect(page.locator('header [title*="保存"]')).toBeVisible();
  await page.reload();
  await expect(page.locator('.asset-dock img')).toHaveAttribute('src', src);
  await page.getByRole('tab', { name: '文字' }).click();
  await expect(page.locator('#title-text')).toHaveValue('旧标题');
  const count = await page.evaluate(() => new Promise<number>((resolve, reject) => {
    const db = indexedDB.open('mockup-app');
    db.onerror = () => reject(db.error);
    db.onsuccess = () => {
      const request = db.result.transaction('assets').objectStore('assets').count();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      db.result.close();
    };
  }));
  expect(count).toBe(1);
});
