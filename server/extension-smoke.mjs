import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { crawlSite } from './site-crawl.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.WEBLENS_PLAYWRIGHT_MODULE || 'playwright');
const extension = resolve('.output/chrome-mv3');
const profile = await mkdtemp(join(tmpdir(), 'weblens-extension-smoke-'));
const site = createServer((_request, response) => {
  response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  response.end('<!doctype html><html lang="en"><head><title>WebLens fixture</title></head>'
    + '<body><main><h1>Fixture heading</h1><p>A test page with a meaningful main content section.</p></main></body></html>');
});

let context;
try {
  await new Promise((done, fail) => {
    site.once('error', fail);
    site.listen(0, '127.0.0.1', done);
  });
  context = await chromium.launchPersistentContext(profile, {
    channel: process.env.WEBLENS_CHROMIUM_CHANNEL || 'chromium', headless: true, timeout: 15000,
    ignoreDefaultArgs: ['--disable-extensions'],
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  context.setDefaultTimeout(10000);
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', { timeout: 10000 });
  const extensionId = new URL(worker.url()).hostname;
  const panel = await context.newPage();
  const panelErrors = [];
  panel.on('pageerror', (error) => panelErrors.push(error.message));
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await panel.waitForLoadState('networkidle');
  const fixture = await context.newPage();
  const fixtureUrl = `http://127.0.0.1:${site.address().port}/`;
  await fixture.goto(fixtureUrl);
  await fixture.waitForLoadState('networkidle');
  await fixture.bringToFront();
  await fixture.bringToFront();
  await panel.bringToFront();
  await panel.getByRole('button', { name: 'به‌روز', exact: true }).click();
  await panel.getByLabel('آدرس صفحهٔ فعال').waitFor();
  const action = panel.getByRole('button', { name: 'شروع تحلیل', exact: true });
  await action.evaluate((button) => button.click());
  await panel.getByText('سئوی محتوا', { exact: true }).waitFor();
  await panel.getByRole('button', { name: 'جزئیات', exact: true }).click();
  await panel.getByRole('heading', { name: 'گزارش شواهد V2 آزمایشی' }).waitFor();
  assert.match(await panel.locator('header').innerText(), /127\.0\.0\.1/);
  await panel.getByRole('tab', { name: 'سئوی فنی' }).click();
  await panel.getByText('ابزارهای پیشرفته فنی').click();
  await panel.getByRole('heading', { name: 'خزش چندصفحه‌ای سایت' }).waitFor();
  await panel.getByRole('heading', { name: 'واژگان Schema.org در JSON-LD' }).waitFor();
  await panel.getByRole('tab', { name: 'تحلیل محتوا' }).click();
  await panel.getByRole('heading', { name: 'تحلیل معنایی مستند محتوا و آمادگی GEO' }).waitFor();
  assert.equal(await panel.getByRole('button', { name: 'تحلیل با مدل' }).isDisabled(), true);
  await panel.getByRole('tab', { name: 'تحلیل GEO' }).click();
  await panel.getByRole('heading', { name: 'تحلیل معنایی مستند محتوا و آمادگی GEO' }).waitFor();
  await panel.getByRole('tab', { name: 'بازبینی' }).click();
  await panel.getByRole('heading', { name: 'بازبینی یافته‌ها' }).waitFor();
  await panel.getByRole('tab', { name: 'بیشتر' }).click();
  await panel.getByRole('button', { name: 'دیده‌شدن', exact: true }).click();
  await panel.getByRole('heading', { name: 'عملکرد واقعی جست‌وجو' }).waitFor();
  await panel.getByText('هنوز دادهٔ واقعی دریافت نشده است.', { exact: true }).waitFor();
  await panel.getByRole('heading', { name: 'آزمایش کنترل‌شدهٔ استناد AI' }).waitFor();
  await panel.getByRole('heading', { name: 'اجرای خودکار آزمایشی با OpenAI Web Search' }).waitFor();
  await panel.getByRole('tab', { name: 'گزارش‌ها' }).click();
  await panel.getByText('WebLens fixture', { exact: true }).click();
  const [download] = await Promise.all([
    panel.waitForEvent('download'),
    panel.getByRole('button', { name: 'خروجی JSON' }).click(),
  ]);
  const report = JSON.parse(await readFile(await download.path(), 'utf8'));
  assert.equal(report.evidenceReport.criteriaVersion, '2.0.0-preview.5');
  assert.match(report.page.mainContent.text, /meaningful main content/);
  const [html] = await Promise.all([panel.waitForEvent('download'), panel.getByRole('button', { name: 'خروجی HTML' }).click()]);
  assert.match(await readFile(await html.path(), 'utf8'), /technical\.title/);
  await panel.getByRole('tab', { name: 'بیشتر' }).click();
  await panel.getByRole('button', { name: 'Benchmark', exact: true }).click();
  await panel.getByRole('heading', { name: 'داوری انسانی Benchmark' }).waitFor();
  await panel.getByRole('textbox', { name: 'شناسهٔ داور اول' }).fill('fixture-reviewer-a');
  await panel.getByRole('textbox', { name: 'شناسهٔ داور دوم' }).fill('fixture-reviewer-b');
  await panel.getByRole('button', { name: 'ثبت نسخهٔ گزارش' }).click();
  await panel.getByText(/SHA-256 [a-f\d]{64}/).waitFor();
  await panel.getByRole('tab', { name: 'بیشتر' }).click();
  await panel.getByRole('button', { name: 'اتصال‌ها', exact: true }).click();
  await panel.getByRole('heading', { name: 'Diagnostics اتصال‌ها' }).waitFor();
  assert.equal(await panel.getByText('NOT CONFIGURED', { exact: true }).count(), 6);
  const seed = 'https://audit.example/';
  const token = 'browser-test-session-token-only-123456';
  let crawlRequests = 0;
  await panel.route('http://127.0.0.1:47238/seo/crawl', async (route) => {
    assert.equal(route.request().headers().authorization, `Bearer ${token}`);
    const { url, ...options } = route.request().postDataJSON();
    assert.equal(url, seed);
    assert.equal(options.includeAudit, true);
    crawlRequests++;
    const observations = await crawlSite(url, options, async (target) => {
      const path = new URL(target).pathname;
      const status = ['robots.txt', 'sitemap.xml'].some((ending) => target.endsWith(ending)) ? 404 : 200;
      const title = crawlRequests === 1 ? '' : 'Accessible image guide';
      const body = `<title>${title}</title><meta name="author" content="Fixture editor"><main><h1>Accessible images</h1>`
        + '<p>Accessible images include meaningful alternative description for assistive readers and helpful captions with concrete context.</p>'
        + '<h2>How do images help?</h2><p>Clear descriptions let readers understand details in images.</p><p>Check an image alongside its description.</p>'
        + (path === '/' ? '<a href="/guide">Guide</a>' : '<p>Use examples to verify the explanation.</p>') + '</main>';
      return { state: 'complete', chain: [{ url: target, status, robots: null, contentType: 'text/html' }], body: status === 200 ? body : null };
    });
    await route.fulfill({ json: observations });
  });
  await panel.getByRole('tab', { name: 'بیشتر' }).click();
  await panel.getByRole('button', { name: 'Audit سایت', exact: true }).click();
  await panel.getByRole('heading', { name: 'Audit سئو و GEO سایت' }).waitFor();
  await panel.getByRole('textbox', { name: 'URL سایت برای Audit' }).fill(seed);
  const runAudit = async () => {
    await panel.getByLabel('توکن محلی Audit').fill(token);
    await panel.getByRole('button', { name: 'شروع Audit سایت' }).click();
  };
  await runAudit();
  await panel.getByRole('heading', { name: /نمای کل سایت/ }).waitFor();
  await panel.getByRole('combobox', { name: 'تاریخچهٔ Audit' }).waitFor();
  await panel.getByRole('combobox', { name: 'صفحهٔ Audit' }).selectOption(`${seed}guide`);
  await panel.getByRole('heading', { name: /آمادگی GEO.*پوشش/ }).waitFor();
  await runAudit();
  const baseline = panel.getByRole('combobox', { name: 'Audit مبنا' });
  await baseline.locator('option').nth(1).waitFor({ state: 'attached' });
  await baseline.selectOption({ index: 1 });
  await panel.getByText('رفع‌شده · عنوان HTML', { exact: true }).waitFor();
  const [auditDownload] = await Promise.all([panel.waitForEvent('download'), panel.getByRole('button', { name: 'خروجی Audit' }).click()]);
  const siteAudit = JSON.parse(await readFile(await auditDownload.path(), 'utf8'));
  assert.equal(siteAudit.pages.length, 2);
  assert.equal(siteAudit.rubric, 'weblens-page-audit-2');
  assert.equal(crawlRequests, 2);
  assert.ok(siteAudit.pages.every(({ scores }) => Object.values(scores).every(({ value }) => typeof value === 'number')));
  assert.ok(!JSON.stringify(siteAudit).includes(token));
  for (const [width, direction] of [[360, 'row'], [700, 'row'], [1100, 'column']]) {
    await panel.setViewportSize({ width, height: 800 });
    const layout = await panel.evaluate(() => ({
      direction: getComputedStyle(document.querySelector('.lens-nav')).flexDirection,
      viewport: document.documentElement.clientWidth,
      documentWidth: document.documentElement.scrollWidth,
    }));
    assert.equal(layout.direction, direction);
    assert.ok(layout.documentWidth <= layout.viewport, `Horizontal document overflow at ${width}px`);
    await panel.getByRole('combobox', { name: 'صفحهٔ Audit' }).selectOption(`${seed}guide`);
  }
  assert.deepEqual(panelErrors, []);
  console.log('Chromium extension smoke test passed.');
} finally {
  await context?.close();
  site.closeAllConnections();
  await new Promise((done) => site.close(done));
}
