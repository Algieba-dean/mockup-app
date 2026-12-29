import { test, expect, type Page } from '@playwright/test';
import JSZip from 'jszip';
import { readFile } from 'node:fs/promises';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const desk = (page: Page) => button(page, '项目工作台').click();
async function files(page: Page, name: string) {
  const pending = page.waitForEvent('download');
  await button(page, name).click();
  return JSZip.loadAsync(await readFile(await (await pending).path()));
}
test('starter pages are reused and exact dimensions are exported even on high DPI', async ({ browser }) => {
  const page = await browser.newPage({ deviceScaleFactor: 2 });
  await page.goto('/');
  await desk(page);
  await button(page, '批量设计').click();
  await button(page, '效率').click();
  await button(page, '保存并关闭').click();
  await page
    .locator('.viewport input[type=file][multiple]')
    .first()
    .setInputFiles(['example/03_add_item.png', 'example/05_items.png', 'example/07_items2.png']);
  await expect(page.locator('.asset-dock img')).toHaveCount(3);
  await expect(page.locator('.asset-dock')).toContainText('回顾进展');
  await button(page, '导出压缩包').click();
  await expect(page.locator('.preflight')).toContainText('共 9 张图片');
  await page.getByLabel('实际尺寸预览').selectOption({ index: 1 });
  await expect(page.locator('.preflight img')).toBeVisible();
  const zip = await files(page, '开始生成并打包');
  expect(zip.file(/\.png$/)).toHaveLength(9);
  const png = await zip.file('ios/iphone_6.9/page_2.png')!.async('nodebuffer');
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1290, 2796]);
  await page.close();
});
test('blank document is draft only and fast switching preserves shared fields', async ({ page }) => {
  await page.goto('/');
  await desk(page);
  await button(page, '保存并关闭').click();
  await page.getByRole('tab', { name: '隐私与条款' }).click();
  await page.getByRole('tab', { name: '预览导出' }).click();
  await expect(button(page, '下载网页文件')).toBeDisabled();
  await expect(page.getByText('日志与诊断数据', { exact: true })).toHaveCount(0);
  await page.getByRole('tab', { name: '填写信息' }).click();
  await page.getByPlaceholder('例如 极简造物').fill('小册');
  await desk(page);
  await expect(page.getByLabel(/应用名称/)).toHaveValue('小册');
});
test('batch changes, backup and platform-specific delivery survive project import', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: '图标生成' }).click();
  await page.locator('.viewport input[type=file]').last().setInputFiles('example/03_add_item.png');
  await button(page, '填充画布').click();
  await desk(page);
  await page.getByLabel(/应用名称/).fill('读书');
  await page.getByLabel('目标平台').selectOption('android');
  await button(page, '批量设计').click();
  await button(page, '阅读').click();
  await button(page, '我的项目').click();
  const pending = page.waitForEvent('download');
  await button(page, '导出可编辑备份').click();
  const backup = await readFile(await (await pending).path());
  await page
    .locator('.desk input[accept=".json"]')
    .setInputFiles({ name: 'restore.json', mimeType: 'application/json', buffer: backup });
  await page.waitForURL(/project=/);
  await desk(page);
  await expect(page.getByLabel(/应用名称/)).toHaveValue('读书');
  await button(page, '批量设计').click();
  await expect(page.getByLabel('第1页主标题')).toHaveValue('给阅读留点时间');
  await button(page, '上架清单').click();
  const zip = await files(page, '打包现有上架材料');
  expect(zip.file('icons/android/mipmap-anydpi-v26/ic_launcher.xml')).toBeTruthy();
  expect(zip.file('icons/README.md')).toBeTruthy();
  expect(zip.file('feature-1024x500.png')).toBeTruthy();
  expect(zip.file(/ios\//)).toHaveLength(0);
  expect(zip.file(/privacy-policy/)).toHaveLength(0);
});
test('phone editor and export fit within screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('.viewport-container')).toBeInViewport();
  await expect(button(page, '导出压缩包')).toBeInViewport();
  await button(page, '导出压缩包').click();
  await expect(button(page, '开始生成并打包')).toBeDisabled();
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390);
});

test('new project isolates application and assets and switching restores both', async ({ page }) => {
  await page.goto('/');
  await page.locator('.viewport input[type=file][multiple]').setInputFiles('example/03_add_item.png');
  await expect(page.locator('.asset-dock img')).toHaveCount(1);
  await desk(page);
  await page.getByLabel(/应用名称/).fill('原始项目');
  await button(page, '我的项目').click();
  await button(page, '新建项目').click();
  await page.waitForURL(/project=/);
  await desk(page);
  await expect(page.getByLabel(/应用名称/)).toHaveValue('');
  await expect(page.locator('.asset-dock img')).toHaveCount(0);
  await button(page, '我的项目').click();
  await page.getByRole('button', { name: /原始项目/ }).click();
  await page.waitForURL('**/');
  await expect(page.locator('.asset-dock img')).toHaveCount(1);
  await desk(page);
  await expect(page.getByLabel(/应用名称/)).toHaveValue('原始项目');
});

test('review: backup retains questionnaire when browser storage is full', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: '隐私与条款' }).click();
  await page.getByRole('tab', { name: '填写信息' }).click();
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
  });
  await page.getByPlaceholder('例如 极简造物').fill('未写入的问卷');
  await desk(page);
  await button(page, '我的项目').click();
  const pending = page.waitForEvent('download');
  await button(page, '导出可编辑备份').click();
  const backup = JSON.parse(await readFile(await (await pending).path(), 'utf8'));
  expect(backup.draft.appName).toBe('未写入的问卷');
});

test('review: retry after partial save does not conflict with itself', async ({ page }) => {
  await page.goto('/');
  await desk(page);
  await page.getByLabel(/应用名称/).fill('重试项目');
  await page.getByLabel('版本', { exact: true }).fill('2.5');
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key === 'mockup_app_compliance_master_draft') {
        Storage.prototype.setItem = original;
        throw new DOMException('full', 'QuotaExceededError');
      }
      original.call(this, key, value);
    };
  });
  await button(page, '保存并关闭').click();
  await expect(page.locator('.desk [role=alert]')).toContainText('本地保存失败');
  await button(page, '保存并关闭').click();
  await expect(page.locator('.desk')).toHaveCount(0);
  await desk(page);
  await expect(page.getByLabel(/应用名称/)).toHaveValue('重试项目');
  await expect(page.getByLabel('版本', { exact: true })).toHaveValue('2.5');
});

test('review: web delivery excludes mobile files', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mockup_app_compliance_master_draft',
    JSON.stringify({platform:'web',appName:'网页项目'})));
  await page.goto('/');
  await desk(page);
  const zip = await files(page, '打包现有上架材料');
  expect(Object.keys(zip.files).filter(f => !zip.files[f].dir)).toEqual(['listing.txt']);
});

test('review: keyboard focus cycles within visible workbench controls', async ({ page }) => {
  await page.goto('/');
  await desk(page);
  await button(page, '保存并关闭').focus();
  await page.keyboard.press('Shift+Tab');
  await expect(button(page, '打包现有上架材料')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(button(page, '保存并关闭')).toBeFocused();
});
