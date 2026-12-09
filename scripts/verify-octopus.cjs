'use strict';

/**
 * 墨镜章鱼爵士鼓手页真实浏览器验收。
 * 依赖 Playwright 与本地 Chromium，均为按需注入，不进入 package.json。
 * 运行：node scripts/verify-octopus.cjs
 * 可选：PLAYWRIGHT_MODULE、CHROMIUM_PATH、OUT_DIR（默认 ../../artifacts/output/evidence）
 */

const fs = require('node:fs');
const path = require('node:path');
const { createServer } = require('../server.js');

const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.resolve(
  process.env.OUT_DIR || path.join(ROOT, '..', '..', 'artifacts', 'output', 'evidence'),
);
const PLAYWRIGHT_MODULE = process.env.PLAYWRIGHT_MODULE || 'playwright-core';
const CHROMIUM_PATH =
  process.env.CHROMIUM_PATH || '/root/.cache/ms-playwright/chromium-1117/chrome-linux/chrome';

let chromium;
try {
  ({ chromium } = require(PLAYWRIGHT_MODULE));
} catch (error) {
  console.error(`无法加载 Playwright 模块（${PLAYWRIGHT_MODULE}）：${error.message}`);
  process.exit(2);
}

const checks = [];
const consoleErrors = [];
const pageErrors = [];
const requestFailures = [];
const externalRequests = [];
const imageRequests = [];

function check(condition, message) {
  checks.push({ ok: Boolean(condition), message });
  console.log(`  ${condition ? '✓' : '✗'} ${message}`);
}

function track(page, baseUrl) {
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('requestfailed', (request) => {
    requestFailures.push(`${request.url()} ${request.failure() ? request.failure().errorText : ''}`);
  });
  page.on('request', (request) => {
    const url = request.url();
    if (!url.startsWith(baseUrl)) externalRequests.push(url);
    if (request.resourceType() === 'image') imageRequests.push(url);
  });
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const launchOptions = { headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] };
  if (fs.existsSync(CHROMIUM_PATH)) launchOptions.executablePath = CHROMIUM_PATH;
  const browser = await chromium.launch(launchOptions);

  try {
    // ---------- 桌面：渲染、鼓组、触手、动画 ----------
    console.log('\n[桌面 1280×800]');
    const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await desktop.newPage();
    track(page, baseUrl);

    await page.goto(`${baseUrl}/octopus`, { waitUntil: 'networkidle' });

    check((await page.title()).includes('墨镜章鱼爵士鼓手'), '页面标题包含作品名');
    check(
      (await page.locator('#octopus-title').textContent()) === '墨镜章鱼爵士鼓手',
      '主标题正确',
    );
    check(await page.locator('svg.octopus-art').isVisible(), 'SVG 插画可见');

    const counts = await page.evaluate(() => ({
      bass: document.querySelectorAll('.bass-drum').length,
      snare: document.querySelectorAll('.snare').length,
      toms: document.querySelectorAll('.tom').length,
      hihat: document.querySelectorAll('.hi-hat').length,
      crash: document.querySelectorAll('.crash-cymbal').length,
      tentacles: document.querySelectorAll('.tentacle').length,
      suckers: document.querySelectorAll('.suckers circle').length,
      sticks: document.querySelectorAll('.stick').length,
      sunglasses: document.querySelectorAll('.sunglasses').length,
      beater: document.querySelectorAll('.beater').length,
    }));
    check(counts.bass === 1, '底鼓存在');
    check(counts.snare === 1, '军鼓存在');
    check(counts.toms === 2, '两个桶鼓存在');
    check(counts.hihat === 1, '踩镲存在');
    check(counts.crash === 1, '吊镲存在');
    check(counts.tentacles === 8, '八条触手存在');
    check(counts.suckers >= 40, `吸盘成排（${counts.suckers} 个）`);
    check(counts.sticks === 4, '四根鼓槌存在');
    check(counts.sunglasses === 1, '墨镜存在');
    check(counts.beater === 1, '底鼓踩锤存在');

    const running = await page.evaluate(
      () => getComputedStyle(document.querySelector('.stick-snare')).animationPlayState,
    );
    check(running === 'running', `默认演奏动画运行中（${running}）`);

    const transform1 = await page.evaluate(
      () => getComputedStyle(document.querySelector('.stick-snare')).transform,
    );
    await page.waitForTimeout(450);
    const transform2 = await page.evaluate(
      () => getComputedStyle(document.querySelector('.stick-snare')).transform,
    );
    check(transform1 !== transform2, `鼓槌持续挥动（${transform1} → ${transform2}）`);

    const hasInlineImage = await page.evaluate(() =>
      /data:image\//i.test(document.documentElement.outerHTML),
    );
    check(!hasInlineImage, '页面源码不含 base64 内嵌图片');
    const externalImages = imageRequests.filter(
      (url) => !url.startsWith(baseUrl) || url.startsWith('data:'),
    );
    check(externalImages.length === 0, `零外部/内嵌图片请求（${externalImages.join(', ') || '无'}）`);

    await page.screenshot({ path: path.join(OUT_DIR, 'octopus-desktop.png'), fullPage: true });
    await desktop.close();

    // ---------- 移动端 ----------
    console.log('\n[移动端 375×812]');
    const mobileContext = await browser.newContext({
      viewport: { width: 375, height: 812 },
      deviceScaleFactor: 1,
      isMobile: true,
    });
    const mobile = await mobileContext.newPage();
    track(mobile, baseUrl);
    await mobile.goto(`${baseUrl}/octopus`, { waitUntil: 'networkidle' });
    check(await mobile.locator('svg.octopus-art').isVisible(), '移动端 SVG 可见');
    const overflow = await mobile.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    );
    check(overflow, '移动端无横向溢出');
    await mobile.screenshot({ path: path.join(OUT_DIR, 'octopus-mobile.png'), fullPage: true });
    await mobileContext.close();

    // ---------- prefers-reduced-motion ----------
    console.log('\n[reduced-motion 与动效开关]');
    const reducedContext = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      reducedMotion: 'reduce',
    });
    const reduced = await reducedContext.newPage();
    track(reduced, baseUrl);
    await reduced.goto(`${baseUrl}/octopus`, { waitUntil: 'networkidle' });

    const pausedState = await reduced.evaluate(
      () => getComputedStyle(document.querySelector('.stick-snare')).animationPlayState,
    );
    check(pausedState === 'paused', `减少动态下默认静态（${pausedState}）`);
    await reduced.screenshot({
      path: path.join(OUT_DIR, 'octopus-reduced-motion.png'),
      fullPage: true,
    });

    await reduced.locator('[data-motion-toggle]').click();
    const afterToggle = await reduced.evaluate(() => ({
      playState: getComputedStyle(document.querySelector('.stick-snare')).animationPlayState,
      pressed: document.querySelector('[data-motion-toggle]').getAttribute('aria-pressed'),
      playingClass: document.querySelector('.octopus-art').classList.contains('is-playing'),
    }));
    check(afterToggle.playState === 'running', `显式播放恢复动画（${afterToggle.playState}）`);
    check(afterToggle.pressed === 'true', '动效开关 aria-pressed 同步');
    check(afterToggle.playingClass, '显式播放切换到 is-playing 状态');
    await reducedContext.close();

    check(pageErrors.length === 0, `无未捕获页面异常（${pageErrors.join('; ')}）`);
    check(consoleErrors.length === 0, `控制台无报错（${consoleErrors.join('; ')}）`);
    check(requestFailures.length === 0, `无失败请求（${requestFailures.join('; ')}）`);
    check(externalRequests.length === 0, `无外部站外请求（${externalRequests.join('; ')}）`);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }

  const failed = checks.filter((item) => !item.ok);
  const report = {
    generatedAt: new Date().toISOString(),
    baseUrl,
    total: checks.length,
    passed: checks.length - failed.length,
    failed: failed.length,
    checks,
    consoleErrors,
    pageErrors,
    requestFailures,
    externalRequests,
    imageRequests,
  };
  fs.writeFileSync(path.join(OUT_DIR, 'octopus-e2e-report.json'), `${JSON.stringify(report, null, 2)}\n`);

  console.log(`\n${report.passed}/${report.total} 项通过，证据输出：${OUT_DIR}`);
  if (failed.length > 0) {
    for (const item of failed) console.log(`  ✗ ${item.message}`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error('端到端验收异常：', error);
  process.exit(1);
});
