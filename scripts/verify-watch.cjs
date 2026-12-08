'use strict';

/**
 * 机械镂空腕表浏览器端到端验收。
 * 依赖 Playwright 与本地 Chromium，均为按需注入，不进入 package.json。
 * 运行：PLAYWRIGHT_MODULE=/path/to/playwright-core node scripts/verify-watch.cjs
 * 可选：CHROMIUM_PATH、OUT_DIR（默认 ../../artifacts/output/evidence）
 */

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createServer } = require('../server.js');

const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.resolve(
  process.env.OUT_DIR || path.join(ROOT, '..', '..', 'artifacts', 'output', 'evidence'),
);
const PLAYWRIGHT_MODULE = process.env.PLAYWRIGHT_MODULE || 'playwright-core';
const CHROMIUM_PATH =
  process.env.CHROMIUM_PATH || '/root/.cache/ms-playwright/chromium-1117/chrome-linux/chrome';

const FIXED_CLOCK = new Date(2026, 0, 2, 3, 4, 5, 678).getTime();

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
const timeEvidence = {};

function check(condition, message) {
  checks.push({ ok: Boolean(condition), message });
  console.log(`  ${condition ? '✓' : '✗'} ${message}`);
}

function watch(page) {
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    consoleErrors.push(`${page.url()} :: ${message.text()}`);
  });
  page.on('pageerror', (error) => {
    pageErrors.push(`${page.url()} :: ${error.message}`);
  });
  page.on('requestfailed', (request) => {
    requestFailures.push(
      `${request.url()} ${request.failure() ? request.failure().errorText : ''}`,
    );
  });
}

function angleDiff(a, b) {
  const delta = Math.abs(a - b) % 360;
  return Math.min(delta, 360 - delta);
}

function directedDelta(from, to) {
  return ((((to - from) % 360) + 360) % 360);
}

function frac(value) {
  return value - Math.floor(value);
}

async function fakeClockInit(clockMs) {
  return {
    base: clockMs,
  };
}

async function installClock(context) {
  await context.addInitScript(({ base }) => {
    const RealDate = Date;
    const start = performance.now();
    const current = () => base + (performance.now() - start);
    class FakeDate extends RealDate {
      constructor(...args) {
        if (args.length === 0) super(current());
        else super(...args);
      }

      static now() {
        return current();
      }
    }
    window.Date = FakeDate;
  }, await fakeClockInit(FIXED_CLOCK));
}

async function waitReady(page) {
  await page.waitForFunction(
    () => window.__watch && window.__watch.ready,
    null,
    { timeout: 20000 },
  );
  return page.evaluate(() => window.__watch);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const core = await import(pathToFileURL(path.join(ROOT, 'assets/js/watch-core.mjs')).href);
  const expectedTrain = core.buildGearTrain();

  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const launchOptions = { headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] };
  if (fs.existsSync(CHROMIUM_PATH)) launchOptions.executablePath = CHROMIUM_PATH;
  const browser = await chromium.launch(launchOptions);

  try {
    // ---------- 桌面：齿轮、时间、动效 ----------
    console.log('\n[桌面 1280×800 · 固定时钟]');
    const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await installClock(desktop);
    const page = await desktop.newPage();
    watch(page);

    await page.goto(`${baseUrl}/watch`, { waitUntil: 'networkidle' });
    const first = await waitReady(page);

    check(
      new URL(page.url()).pathname === '/watch',
      `直接访问干净路由 /watch（当前 ${new URL(page.url()).pathname}）`,
    );

    // 齿轮数量与齿数
    check(first.gearCount >= 5, `表盘内齿轮数量 ${first.gearCount} ≥ 5`);
    check(
      first.gears.length === expectedTrain.gears.length,
      `渲染齿轮数与机芯设计一致（${first.gears.length}）`,
    );
    check(
      first.gears.map((gear) => gear.teeth).join(',') === '48,16,36,12,30,14',
      `齿数序列为 ${first.gears.map((gear) => gear.teeth).join('/')}`,
    );
    const domGears = await page.locator('#watch-gears .watch-gear').count();
    check(domGears === first.gearCount, `DOM 中渲染 ${domGears} 个齿轮分组`);

    // 啮合距离、方向、传动比、相位
    let tangency = true;
    let directions = true;
    let ratios = true;
    let phases = true;
    for (let index = 1; index < first.gears.length; index += 1) {
      const previous = first.gears[index - 1];
      const current = first.gears[index];
      const distance = Math.hypot(current.x - previous.x, current.y - previous.y);
      if (Math.abs(distance - (previous.radius + current.radius)) > 0.02) tangency = false;
      if (previous.omega * current.omega >= 0) directions = false;
      if (
        Math.abs(
          Math.abs(current.omega) - (Math.abs(previous.omega) * previous.teeth) / current.teeth,
        ) > 1e-6
      ) {
        ratios = false;
      }
      const contact = Math.atan2(current.y - previous.y, current.x - previous.x);
      const uA = frac(((contact - (previous.phaseDeg * Math.PI) / 180) * previous.teeth) / (Math.PI * 2));
      const uB = frac(
        ((contact + Math.PI - (current.phaseDeg * Math.PI) / 180) * current.teeth) / (Math.PI * 2),
      );
      if (Math.abs(frac(uA + uB) - 0.5) > 1e-6) phases = false;
    }
    check(tangency, '相邻齿轮中心距等于两节圆半径之和（齿对齿啮合）');
    check(directions, '相邻齿轮转向相反');
    check(ratios, '转速比严格由齿数决定');
    check(phases, '啮合相位满足 u_A + u_B = 0.5（齿入齿槽）');
    check(
      first.gears.every(
        (gear) =>
          Math.hypot(gear.x - first.dial.cx, gear.y - first.dial.cy) + gear.radius + gear.module <=
          first.dial.inner,
      ),
      '所有齿轮外缘落在镂空表盘内',
    );

    // 时间对照（固定时钟）
    const expectedHands = core.handAngles(new Date(first.now));
    const handDiffs = {
      hour: angleDiff(first.hands.hour, expectedHands.hour),
      minute: angleDiff(first.hands.minute, expectedHands.minute),
      second: angleDiff(first.hands.second, expectedHands.second),
    };
    timeEvidence.first = { now: first.now, rendered: first.hands, expected: expectedHands, diff: handDiffs };
    check(
      Math.max(handDiffs.hour, handDiffs.minute, handDiffs.second) < 0.01,
      `三针与系统时间一致（最大误差 ${Math.max(handDiffs.hour, handDiffs.minute, handDiffs.second).toFixed(4)}°）`,
    );

    const clockText = await page.locator('#watch-clock').textContent();
    const expectedClock = [new Date(first.now).getHours(), new Date(first.now).getMinutes(), new Date(first.now).getSeconds()]
      .map((value) => String(value).padStart(2, '0'))
      .join(':');
    check(clockText.trim() === expectedClock, `页面时间文本 ${clockText.trim()} 等于系统时间 ${expectedClock}`);

    await page.screenshot({ path: path.join(OUT_DIR, 'watch-desktop.png'), fullPage: true });
    await page.locator('.watch-stage').screenshot({ path: path.join(OUT_DIR, 'watch-desktop-stage.png') });

    // 秒针与齿轮持续运转
    const secondBefore = await page.locator('[data-hand="second"]').getAttribute('transform');
    const gearBefore = await page.locator('#watch-gears .watch-gear').first().getAttribute('transform');
    await page.waitForTimeout(2200);
    const secondSnap = await waitReady(page);
    const secondAfter = await page.locator('[data-hand="second"]').getAttribute('transform');
    const gearAfter = await page.locator('#watch-gears .watch-gear').first().getAttribute('transform');

    check(secondBefore !== secondAfter, '秒针持续转动');
    check(gearBefore !== gearAfter, '齿轮持续转动');

    const elapsed = secondSnap.now - first.now;
    const expectedHands2 = core.handAngles(new Date(secondSnap.now));
    const handDiffs2 = {
      hour: angleDiff(secondSnap.hands.hour, expectedHands2.hour),
      minute: angleDiff(secondSnap.hands.minute, expectedHands2.minute),
      second: angleDiff(secondSnap.hands.second, expectedHands2.second),
    };
    timeEvidence.second = {
      now: secondSnap.now,
      elapsedMs: elapsed,
      rendered: secondSnap.hands,
      expected: expectedHands2,
      diff: handDiffs2,
    };
    check(
      Math.max(handDiffs2.hour, handDiffs2.minute, handDiffs2.second) < 0.01,
      `2 秒后三针仍与系统时间一致（最大误差 ${Math.max(handDiffs2.hour, handDiffs2.minute, handDiffs2.second).toFixed(4)}°）`,
    );
    const expectedSecondAdvance = (((elapsed * core.BASE_OMEGA_DEG_PER_SEC) / 1000) % 360 + 360) % 360;
    check(
      Math.abs(directedDelta(first.hands.second, secondSnap.hands.second) - expectedSecondAdvance) < 0.2,
      `秒针推进 ${directedDelta(first.hands.second, secondSnap.hands.second).toFixed(2)}° ≈ 时间流逝 ${expectedSecondAdvance.toFixed(2)}°`,
    );

    let gearsAdvanced = true;
    let gearRatios = true;
    const gearDeltas = {};
    const expectedAngles = core.gearAnglesAt(expectedTrain, secondSnap.now);
    for (let index = 0; index < first.gears.length; index += 1) {
      const gear = first.gears[index];
      const advanced = directedDelta(gear.angle, secondSnap.gears[index].angle);
      const expectedAdvance = ((((gear.omega * elapsed) / 1000) % 360) + 360) % 360;
      gearDeltas[gear.id] = { advanced, expectedAdvance };
      if (Math.abs(advanced - expectedAdvance) > 0.2) gearRatios = false;
      if (angleDiff(secondSnap.gears[index].angle, expectedAngles[gear.id]) > 0.01) gearsAdvanced = false;
    }
    timeEvidence.gears = gearDeltas;
    check(gearsAdvanced, '所有齿轮在 2 秒内持续前进且与绝对时间一致');
    check(gearRatios, '齿轮推进比例与齿数传动比一致（含方向）');

    // ---------- 画廊入口 ----------
    console.log('\n[画廊入口]');
    await page.goto(`${baseUrl}/gallery`, { waitUntil: 'networkidle' });
    await page.waitForFunction(
      () => window.__gallery && (window.__gallery.ready || window.__gallery.error),
      null,
      { timeout: 20000 },
    );
    const galleryState = await page.evaluate(() => window.__gallery);
    check(galleryState.total === 5, `画廊共 ${galleryState.total} 个作品`);
    const card = page.locator('.gallery-card[data-id="watch"]');
    check(await card.isVisible(), '画廊出现机械镂空腕表卡片');
    check(
      (await card.locator('.gallery-card-title').textContent()).includes('机械镂空腕表'),
      '卡片标题为机械镂空腕表',
    );
    await card.screenshot({ path: path.join(OUT_DIR, 'watch-gallery-card.png') });

    await Promise.all([page.waitForURL(`${baseUrl}/watch`), card.locator('.gallery-card-link').click()]);
    check(new URL(page.url()).pathname === '/watch', '点击画廊卡片跳转到 /watch');
    check(await page.locator('h1').isVisible(), '腕表页主标题可见');
    await waitReady(page);

    // ---------- 既有路由回归 ----------
    console.log('\n[既有路由回归]');
    for (const route of ['/', '/about', '/company', '/contact', '/sunny', '/helios', '/eclipse', '/gallery', '/watch']) {
      const response = await fetch(baseUrl + route);
      check(response.status === 200, `${route} 返回 ${response.status}`);
      await response.arrayBuffer();
    }
    await desktop.close();

    // ---------- 移动端 ----------
    console.log('\n[移动端 375×812]');
    const mobileContext = await browser.newContext({
      viewport: { width: 375, height: 812 },
      deviceScaleFactor: 1,
      isMobile: true,
    });
    await installClock(mobileContext);
    const mobile = await mobileContext.newPage();
    watch(mobile);
    await mobile.goto(`${baseUrl}/watch`, { waitUntil: 'networkidle' });
    const mobileState = await waitReady(mobile);
    check((await mobile.locator('#watch-dial').isVisible()), '移动端腕表 SVG 可见');
    const overflow = await mobile.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    );
    check(overflow, '移动端无横向溢出');
    const mobileHandsExpected = core.handAngles(new Date(mobileState.now));
    check(
      angleDiff(mobileState.hands.second, mobileHandsExpected.second) < 0.01 &&
        angleDiff(mobileState.hands.minute, mobileHandsExpected.minute) < 0.01,
      '移动端指针同样与系统时间一致',
    );
    await mobile.screenshot({ path: path.join(OUT_DIR, 'watch-mobile.png'), fullPage: true });
    await mobileContext.close();

    // ---------- prefers-reduced-motion ----------
    console.log('\n[reduced-motion]');
    const reducedContext = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      reducedMotion: 'reduce',
    });
    await installClock(reducedContext);
    const reduced = await reducedContext.newPage();
    watch(reduced);
    await reduced.goto(`${baseUrl}/watch`, { waitUntil: 'networkidle' });
    const reducedState = await waitReady(reduced);
    check(reducedState.mode === 'reduced', `reduced-motion 模式生效（${reducedState.mode}）`);
    const reducedExpected = core.handAngles(new Date(reducedState.now));
    check(
      angleDiff(reducedState.hands.second, reducedExpected.second) < 0.01,
      '降级模式下指针仍与系统时间一致',
    );
    await reduced.waitForTimeout(1300);
    const reducedLater = await waitReady(reduced);
    check(reducedLater.hands.second !== reducedState.hands.second, '降级模式下秒针按秒跳进');
    await reduced.screenshot({ path: path.join(OUT_DIR, 'watch-reduced-motion.png'), fullPage: true });
    await reducedContext.close();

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
    fixedClock: new Date(FIXED_CLOCK).toISOString(),
    baseUrl,
    total: checks.length,
    passed: checks.length - failed.length,
    failed: failed.length,
    checks,
    timeEvidence,
    consoleErrors,
    pageErrors,
    requestFailures,
  };
  fs.writeFileSync(path.join(OUT_DIR, 'watch-e2e-report.json'), `${JSON.stringify(report, null, 2)}\n`);

  console.log(`\n${report.passed}/${report.total} 项通过，证据输出：${OUT_DIR}`);
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error('端到端验收异常：', error);
  process.exit(1);
});
