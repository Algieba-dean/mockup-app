import { expect, test } from '@playwright/test';

test('one undo restores the library, page count and device bindings after a batch import', async ({ page }) => {
  await page.goto('/');
  const assetsTab = page.getByRole('tab', { name: /素材/ });
  await assetsTab.click();
  const sidebar = page.locator('aside.sidebar').first();
  const upload = sidebar.locator('input[type=file]');
  const assets = sidebar.locator('.asset-card-wrapper img');
  const pages = page.locator('.asset-dock .asset-card-wrapper');
  await upload.setInputFiles('example/03_add_item.png');
  await expect(assets).toHaveCount(1);
  await upload.setInputFiles(['example/05_items.png', 'example/07_items2.png']);
  await expect(assets).toHaveCount(3);
  const imported = await assets.evaluateAll(images => images.map(image => image.getAttribute('src')));
  await page.getByRole('tab', { name: '画幅', exact: true }).click();
  const bindings = () => pages.locator('img').evaluateAll(images => images.map(image => image.getAttribute('src')));
  await expect(pages).toHaveCount(3);
  expect(await bindings()).toEqual(imported.slice(1));

  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expect(pages).toHaveCount(2);
  await expect(assetsTab).toContainText('1');
  expect(await bindings()).toEqual([imported[0]]);

  await page.getByRole('button', { name: '重做', exact: true }).click();
  await expect(pages).toHaveCount(3);
  await expect(assetsTab).toContainText('3');
  expect(await bindings()).toEqual(imported.slice(1));
});

test('undoing removal restores the asset and its device together', async ({ page }) => {
  await page.goto('/');
  const assetsTab = page.getByRole('tab', { name: /素材/ });
  await assetsTab.click();
  const sidebar = page.locator('aside.sidebar').first();
  await sidebar.locator('input[type=file]').setInputFiles('example/03_add_item.png');
  await sidebar.locator('.asset-card-wrapper').hover();
  await sidebar.getByRole('button', { name: /移除此截图素材/ }).click();
  await page.getByRole('tab', { name: '画幅', exact: true }).click();
  const bound = page.locator('.asset-dock img');
  await expect(bound).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(bound).toHaveCount(1);
  await expect(assetsTab).toContainText('1');
  await page.keyboard.press('Control+Shift+z');
  await expect(bound).toHaveCount(0);
  await expect(assetsTab).toHaveText('素材');
});
