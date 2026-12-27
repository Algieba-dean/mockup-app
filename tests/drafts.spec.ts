import { test, expect, type Page } from '@playwright/test';

async function saveIcon(page: Page) {
  await page.getByRole('tab', { name: '图标生成' }).click();
  await page.locator('aside.sidebar input[type="file"]').first().setInputFiles('example/09_multi_languages.png');
  await page.getByRole('button', { name: '保存当前方案到历史' }).click();
  await page.locator('#icon-history-name-input').fill('图标草稿');
  await page.getByRole('button', { name: '保存方案', exact: true }).click();
}

test('icon history and draft survive reload without localStorage capacity', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
  });
  await page.goto('/');
  await saveIcon(page);
  await expect(page.getByText('已保存到历史')).toBeVisible();
  await page.reload();
  await page.getByRole('tab', { name: '图标生成' }).click();
  await expect(page.getByRole('button', { name: '保存当前方案到历史' })).toBeEnabled();
  await page.getByRole('button', { name: '查看历史方案' }).click();
  await expect(page.getByText('图标草稿', { exact: true })).toBeVisible();
});

test('aborted icon history write reports failure and leaves the history unchanged', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      const result = put.apply(this, args);
      if (args[1] === 'history') this.transaction.abort();
      return result;
    };
  });
  await saveIcon(page);
  await expect(page.getByText(/图标历史保存失败/)).toBeVisible();
  await page.getByRole('button', { name: '查看历史方案' }).click();
  await expect(page.getByText('图标草稿', { exact: true })).toHaveCount(0);
});

test('a failed compliance write is reported and retried on workspace switch', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: '隐私与条款' }).click();
  await page.getByRole('tab', { name: /填写信息/ }).click();
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'mockup_app_compliance_master_draft') {
        Storage.prototype.setItem = set;
        throw new DOMException('full', 'QuotaExceededError');
      }
      set.call(this, key, value);
    };
  });
  await page.getByPlaceholder('例如 极简造物').fill('待保存草稿');
  await expect(page.getByText(/合规草稿保存失败/)).toBeVisible();
  await page.getByRole('tab', { name: '商店截图' }).click();
  await page.getByRole('tab', { name: '隐私与条款' }).click();
  await page.getByRole('tab', { name: /填写信息/ }).click();
  await expect(page.getByPlaceholder('例如 极简造物')).toHaveValue('待保存草稿');
});
