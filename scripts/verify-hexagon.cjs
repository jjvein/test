'use strict';

/**
 * 旋转六边形弹球浏览器端到端验收。
 * 依赖 Playwright 与本地 Chromium，均为按需注入，不进入 package.json。
 * 运行：PLAYWRIGHT_MODULE=/path/to/playwright-core node scripts/verify-hexagon.cjs
 * 可选：CHROMIUM_PATH、OUT_DIR（默认 ../../artifacts/output/evidence）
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

function check(condition, message) {
  checks.push({ ok: Boolean(condition), message });
  console.log(`  ${condition ? '✓' : '✗'} ${message}`);
}

function watch(page) {
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('requestfailed', (request) => {
    requestFailures.push(
      `${request.url()} ${request.failure() ? request.failure().errorText : ''}`,
    );
  });
}

async function waitReady(page) {
  await page.waitForFunction(() => window.__hexagon && window.__hexagon.ready, null, {
    timeout: 20000,
  });
  return page.evaluate(() => ({
    ballCount: window.__hexagon.ballCount,
    outside: window.__hexagon.outside,
    maxPenetration: window.__hexagon.maxPenetration,
    angle: window.__hexagon.angle,
    simSeconds: window.__hexagon.simSeconds,
    paused: window.__hexagon.paused,
    error: window.__hexagon.error,
    params: window.__hexagon.params,
  }));
}

async function setRange(page, id, value) {
  await page.evaluate(
    ({ id, value }) => {
      const input = document.getElementById(id);
      input.value = String(value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    },
    { id, value },
  );
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const launchOptions = { headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] };
  if (fs.existsSync(CHROMIUM_PATH)) launchOptions.executablePath = CHROMIUM_PATH;
  const browser = await chromium.launch(launchOptions);

  let longRun = null;
  let stressRun = null;

  try {
    console.log('\n[桌面 1280×800]');
    const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await desktop.newPage();
    watch(page);

    const response = await page.goto(`${baseUrl}/hexagon`, { waitUntil: 'networkidle' });
    check(response && response.status() === 200, `GET /hexagon 返回 200（${response && response.status()}）`);

    const initial = await waitReady(page);
    check(initial.error === null, `无运行时错误（${initial.error}）`);
    check(initial.ballCount === 8, `默认渲染 8 个小球（${initial.ballCount}）`);
    check(initial.outside === 0, `初始帧无越界球（${initial.outside}）`);
    check(initial.paused === false, '默认自动运行');

    const angleBefore = initial.angle;
    const timeBefore = initial.simSeconds;
    await page.waitForTimeout(700);
    const afterTick = await page.evaluate(() => ({
      angle: window.__hexagon.angle,
      simSeconds: window.__hexagon.simSeconds,
    }));
    check(afterTick.angle > angleBefore, `六边形顺时针旋转（角度 ${angleBefore.toFixed(3)} → ${afterTick.angle.toFixed(3)}）`);
    check(afterTick.simSeconds > timeBefore, '模拟时间持续推进');

    const pixels = await page.evaluate(() => {
      const canvas = document.getElementById('hexagon-canvas');
      const context = canvas.getContext('2d');
      const { width, height } = canvas;
      const data = context.getImageData(0, 0, width, height).data;
      let painted = 0;
      let sampled = 0;
      for (let index = 3; index < data.length; index += 4 * 97) {
        sampled += 1;
        if (data[index] > 0) painted += 1;
      }
      return { painted, sampled };
    });
    check(
      pixels.sampled > 0 && pixels.painted > pixels.sampled * 0.02,
      `Canvas 已绘制内容（${pixels.painted}/${pixels.sampled} 采样点有像素）`,
    );

    await page.screenshot({ path: path.join(OUT_DIR, 'hexagon-desktop.png') });

    longRun = await page.evaluate(() => window.__hexagon.runFor(60));
    check(longRun.simSeconds >= 59.99, `60 秒长跑完成（${longRun.simSeconds.toFixed(2)}s）`);
    check(longRun.outside === 0, `60 秒后无越界球（${longRun.outside}）`);
    check(longRun.maxPenetration <= 1e-6, `60 秒后最大穿透 ≤ 1e-6（${longRun.maxPenetration}）`);

    await setRange(page, 'rotation-speed', 2.4);
    await setRange(page, 'gravity', 1800);
    await setRange(page, 'ball-count', 14);
    await setRange(page, 'restitution', 0.95);
    await page.waitForFunction(() => window.__hexagon.ballCount === 14, null, { timeout: 5000 });
    const stressParams = await page.evaluate(() => window.__hexagon.params);
    check(stressParams.rotationSpeed === 2.4, '旋转速度滑杆生效');
    check(stressParams.gravity === 1800, '重力滑杆生效');
    check(stressParams.restitution === 0.95, '弹性滑杆生效');
    check(stressParams.ballCount === 14, '小球数量滑杆生效');

    stressRun = await page.evaluate(() => window.__hexagon.runFor(60));
    check(stressRun.ballCount === 14, '压力测试保持 14 个球');
    check(stressRun.outside === 0, `极限参数 60 秒后无越界球（${stressRun.outside}）`);
    check(
      stressRun.maxPenetration <= 1e-6,
      `极限参数 60 秒后最大穿透 ≤ 1e-6（${stressRun.maxPenetration}）`,
    );
    await page.screenshot({ path: path.join(OUT_DIR, 'hexagon-desktop-stress.png') });

    await page.click('#toggle-play');
    check((await page.evaluate(() => window.__hexagon.paused)) === true, '暂停按钮生效');
    check((await page.locator('#toggle-play').textContent()).trim() === '继续', '暂停后按钮显示「继续」');
    await page.click('#toggle-play');
    check((await page.evaluate(() => window.__hexagon.paused)) === false, '继续按钮恢复运行');

    await page.click('#toggle-play');
    await page.click('#reset');
    const reset = await page.evaluate(() => ({
      time: window.__hexagon.simSeconds,
      angle: window.__hexagon.angle,
      balls: window.__hexagon.ballCount,
      outside: window.__hexagon.outside,
      paused: window.__hexagon.paused,
    }));
    check(reset.paused === true, '重置时保持暂停状态');
    check(reset.time === 0, `重置后模拟时间归零（${reset.time}）`);
    check(reset.angle === 0, `重置后旋转角归零（${reset.angle}）`);
    check(reset.balls === 14, '重置保留当前球数');
    check(reset.outside === 0, '重置后无越界球');

    await page.goto(`${baseUrl}/gallery`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__gallery && (window.__gallery.ready || window.__gallery.error), null, {
      timeout: 20000,
    });
    const card = page.locator('.gallery-card[data-id="hexagon"]');
    check((await card.count()) === 1, '画廊出现旋转六边形弹球卡片');
    check(
      (await card.locator('.gallery-card-title').textContent()).includes('旋转六边形弹球'),
      '画廊卡片标题正确',
    );
    const thumbnailLoaded = await card.locator('.gallery-thumb img').evaluate(
      (image) => image.complete && image.naturalWidth > 0,
    );
    check(thumbnailLoaded, '画廊缩略图成功加载');
    await card.locator('.gallery-card-link').click();
    await page.waitForURL(`${baseUrl}/hexagon`, { timeout: 15000 });
    check(new URL(page.url()).pathname === '/hexagon', '点击画廊卡片跳转到 /hexagon');

    await desktop.close();

    console.log('\n[移动端 375×812]');
    const mobileContext = await browser.newContext({
      viewport: { width: 375, height: 812 },
      deviceScaleFactor: 1,
      isMobile: true,
    });
    const mobile = await mobileContext.newPage();
    watch(mobile);
    await mobile.goto(`${baseUrl}/hexagon`, { waitUntil: 'networkidle' });
    const mobileState = await waitReady(mobile);
    check(mobileState.ballCount === 8, '移动端默认渲染 8 个球');
    const mobileLayout = await mobile.evaluate(() => {
      const canvas = document.getElementById('hexagon-canvas');
      const rect = canvas.getBoundingClientRect();
      return {
        canvasWidth: rect.width,
        overflow: document.documentElement.scrollWidth <= window.innerWidth + 1,
        controlsVisible: Boolean(document.getElementById('gravity')),
      };
    });
    check(mobileLayout.canvasWidth > 300, `移动端 Canvas 宽度充足（${mobileLayout.canvasWidth}px）`);
    check(mobileLayout.overflow, '移动端无横向溢出');
    check(mobileLayout.controlsVisible, '移动端控制滑杆可见');
    const mobileRun = await mobile.evaluate(() => window.__hexagon.runFor(10));
    check(mobileRun.outside === 0, '移动端 10 秒模拟无越界球');
    await mobile.screenshot({ path: path.join(OUT_DIR, 'hexagon-mobile.png') });
    await mobileContext.close();

    console.log('\n[prefers-reduced-motion]');
    const reducedContext = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      reducedMotion: 'reduce',
    });
    const reduced = await reducedContext.newPage();
    watch(reduced);
    await reduced.goto(`${baseUrl}/hexagon`, { waitUntil: 'networkidle' });
    const reducedState = await waitReady(reduced);
    check(reducedState.paused === true, '减少动态效果偏好下默认暂停');
    await reducedContext.close();

    console.log('\n[路由回归]');
    const routes = ['/', '/about', '/company', '/contact', '/sunny', '/helios', '/eclipse', '/gallery', '/hexagon'];
    for (const route of routes) {
      const res = await fetch(baseUrl + route);
      check(res.status === 200, `${route} 返回 200（${res.status}）`);
      await res.arrayBuffer();
    }

    check(pageErrors.length === 0, `无未捕获页面异常（${pageErrors.join('; ')}）`);
    check(consoleErrors.length === 0, `控制台无报错（${consoleErrors.join('; ')}）`);
    check(requestFailures.length === 0, `无失败请求（${requestFailures.join('; ')}）`);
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
    longRun,
    stressRun,
    consoleErrors,
    pageErrors,
    requestFailures,
  };
  fs.writeFileSync(
    path.join(OUT_DIR, 'hexagon-e2e-report.json'),
    `${JSON.stringify(report, null, 2)}\n`,
  );

  console.log(`\n${report.passed}/${report.total} 项通过，证据输出：${OUT_DIR}`);
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error('端到端验收异常：', error);
  process.exit(1);
});
