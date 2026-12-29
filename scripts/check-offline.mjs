import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { chromium } from '@playwright/test'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH })
  const context = await browser.newContext()
  const page = await context.newPage()
  const requested = []
  page.on('request', request => requested.push(request.url()))
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForSelector('canvas')
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
  assert.ok(!requested.some(url => /jszip\.min|PrivacyToolWorkspace|fonts\.googleapis/.test(url)))

  await context.setOffline(true)
  assert.ok((await page.reload()).fromServiceWorker())
  await page.waitForSelector('canvas')
  const fonts = ['Geist', 'Playfair Display', 'Outfit', 'Lora', 'Cormorant Garamond', 'Inter']
  for (const font of fonts) {
    assert.ok(await page.evaluate(async family =>
      (await document.fonts.load(`16px "${family}"`, 'Hello')).length > 0, font), font)
  }

  await page.getByRole('button', { name: '项目工作台', exact: true }).click()
  await page.getByText('保存并关闭').click()
  await page.locator('.viewport input[type=file][multiple]').setInputFiles('example/03_add_item.png')
  await page.waitForSelector('.asset-dock img')
  await page.getByText('导出压缩包', { exact: true }).click()
  const pending = page.waitForEvent('download')
  await page.getByText('开始生成并打包', { exact: true }).click()
  const download = await pending
  assert.equal(download.suggestedFilename(), 'mockup_app_screenshots.zip')
  assert.equal(await download.failure(), null)
  await page.locator('button:has-text("隐私与条款")').click()
  await page.waitForSelector('.compliance-toolkit')

  const files = readdirSync('dist', { recursive: true, withFileTypes: true })
    .filter(file => file.isFile() && file.name !== 'sw.js' && !file.name.endsWith('.txt'))
    .map(file => '/' + relative('dist', join(file.parentPath, file.name)).replaceAll('\\', '/'))
  const missing = await page.evaluate(async paths => {
    const failures = []
    for (const path of paths) {
      if (!(await fetch(path).catch(() => null))?.ok) failures.push(path)
    }
    return failures
  }, files)
  assert.deepEqual(missing, [])
  console.log(`PASS: offline reload, six fonts, screenshot ZIP, compliance toolkit and ${files.length} assets`)
} finally {
  await browser?.close()
  await server.close()
}
