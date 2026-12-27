import { expect, test } from '@playwright/test';
import { openExportModal } from './helpers';

test('broken screenshot stops ZIP export and identifies the affected page and device', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: /素材/ }).click();
  await page.locator('aside.sidebar').first().locator('input[type=file]').setInputFiles({
    name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('broken'),
  });
  await expect(page.locator('aside.sidebar .asset-card-wrapper')).toHaveCount(1);
  const downloads: string[] = [];
  page.on('download', download => downloads.push(download.suggestedFilename()));
  await openExportModal(page);
  await page.getByRole('button', { name: '开始生成并打包' }).click();
  await expect(page.getByRole('alert')).toContainText('第 1 页的第 1 台设备截图');
  await expect(page.getByRole('button', { name: '导出压缩包' })).toBeEnabled();
  expect(downloads).toEqual([]);
});
