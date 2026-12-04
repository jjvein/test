'use strict';

/**
 * 蚀象仪浏览器端到端验证。
 * 依赖 Playwright + SwiftShader Chromium，均为按需注入，不进入 package.json。
 * 运行：PLAYWRIGHT_MODULE=/path/to/playwright node scripts/verify-eclipse.cjs
 * 可选：CHROMIUM_PATH、OUT_DIR（默认 ../../artifacts/output/evidence）
 */

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createServer } = require('../server.js');

const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.resolve(
  process.env.OUT_DIR || path.join(ROOT, '..', '..', 'artifacts', 'output', 'evidence'),
);
const PLAYWRIGHT_MODULE = process.env.PLAYWRIGHT_MODULE;

if (!PLAYWRIGHT_MODULE) {
  console.error('缺少 PLAYWRIGHT_MODULE 环境变量，指向 playwright 模块目录。');
  process.exit(2);
}

const { chromium } = require(PLAYWRIGHT_MODULE);

const CHROMIUM_ARGS = [
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--no-sandbox',
];

const CHROMIUM_PATH =
  process.env.CHROMIUM_PATH || '/root/.cache/ms-playwright/chromium-1117/chrome-linux/chrome';

const checks = [];
function check(condition, message) {
  checks.push({ ok: Boolean(condition), message });
  if (!condition) console.error(`  ✗ ${message}`);
  else console.log(`  ✓ ${message}`);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function poll(fn, predicate, { timeout = 30000, interval = 250 } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await fn();
    if (predicate(value)) return value;
    await sleep(interval);
  }
  throw new Error('poll 超时');
}

async function waitReady(page) {
  await poll(
    () => page.evaluate(() => (window.__eclipse ? window.__eclipse.ready : false)),
    Boolean,
  );
}

async function waitStatus(page, predicate) {
  return poll(
    () => page.evaluate(() => window.__eclipse.getStatus()),
    (status) => Boolean(status) && predicate(status),
  );
}

async function settle(page) {
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 60)))),
  );
}

async function setRange(page, id, value) {
  await page.evaluate(
    ([inputId, next]) => {
      const input = document.getElementById(inputId);
      input.value = String(next);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    },
    [id, value],
  );
}

function distance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function circleRectOverlap(circle, rect) {
  const nearestX = Math.min(Math.max(circle.x, rect.x), rect.right);
  const nearestY = Math.min(Math.max(circle.y, rect.y), rect.bottom);
  return Math.hypot(circle.x - nearestX, circle.y - nearestY) < circle.radius;
}

async function waitScreenPositions(page) {
  return poll(
    () => page.evaluate(() => window.__eclipse.getScreenPositions()),
    Boolean,
  );
}

// 断言日/地/月三体整圆位于“扣除控制台后”的可视舞台内，且地球圆盘不被面板遮挡。
async function checkPanoramaVisible(page, label) {
  const data = await page.evaluate(() => {
    const panel = document.getElementById('console').getBoundingClientRect();
    return {
      screen: window.__eclipse.getScreenPositions(),
      panel: {
        x: panel.x,
        y: panel.y,
        right: panel.right,
        bottom: panel.bottom,
        width: panel.width,
        height: panel.height,
      },
    };
  });
  const { screen, panel } = data;
  if (!screen) {
    check(false, `${label}：无法获取屏幕坐标`);
    return;
  }
  const stage = screen.stage;
  const margin = 8;
  for (const key of ['sun', 'earth', 'moon']) {
    const body = screen.bodies[key];
    const inside =
      body.x - body.radius >= stage.x + margin &&
      body.x + body.radius <= stage.right - margin &&
      body.y - body.radius >= stage.y + margin &&
      body.y + body.radius <= stage.bottom - margin;
    check(
      inside,
      `${label}：${key} 整圆位于可视舞台内（x=${body.x.toFixed(1)}, y=${body.y.toFixed(1)}, r=${body.radius.toFixed(1)}）`,
    );
  }
  check(
    !circleRectOverlap(screen.bodies.earth, panel),
    `${label}：地球圆盘与控制台无重叠`,
  );
}

// 断言桌面返回链接可见、命中自身且不与控制台重叠。
async function checkBackHome(page, label) {
  const info = await page.evaluate(() => {
    const link = document.querySelector('.back-home');
    const rect = link.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    const panel = document.getElementById('console').getBoundingClientRect();
    const overlapsPanel = !(
      rect.right <= panel.x ||
      rect.x >= panel.right ||
      rect.bottom <= panel.y ||
      rect.y >= panel.bottom
    );
    return {
      visible: rect.width > 0 && rect.height > 0,
      hitIsLink: hit === link || link.contains(hit),
      hitTag: hit ? `${hit.tagName}.${typeof hit.className === 'string' ? hit.className : ''}` : 'null',
      overlapsPanel,
    };
  });
  check(info.visible, `${label}：返回链接可见`);
  check(info.hitIsLink, `${label}：返回链接命中自身（命中 ${info.hitTag}）`);
  check(!info.overlapsPanel, `${label}：返回链接不与控制台重叠`);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const server = createServer({ dataDir: path.join(os.tmpdir(), 'chengyu-eclipse-e2e') });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const browser = await chromium.launch({
    headless: true,
    executablePath: fs.existsSync(CHROMIUM_PATH) ? CHROMIUM_PATH : undefined,
    args: CHROMIUM_ARGS,
  });

  const consoleErrors = [];
  const pageErrors = [];
  const requestFailures = [];

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('requestfailed', (request) => {
      requestFailures.push(`${request.url()} ${request.failure() && request.failure().errorText}`);
    });

    await page.goto(`${baseUrl}/eclipse`, { waitUntil: 'load' });
    await waitReady(page);

    console.log('场景启动');
    const api = await page.evaluate(() => window.__eclipse.api);
    check(api === 'webgl2' || api === 'webgl', `WebGL 上下文可用（${api}）`);
    await waitStatus(page, (status) => status.phase && status.phase !== '—');

    const hudPhase = await page.textContent('[data-hud="phase"]');
    check(hudPhase && hudPhase !== '—', `HUD 月相已填充：${hudPhase}`);

    console.log('预设：全景');
    await waitScreenPositions(page);
    await checkPanoramaVisible(page, '初始加载 1280x800');
    await checkBackHome(page, '1280x800');
    await page.screenshot({ path: path.join(OUT_DIR, 'eclipse-panorama-1280x800.png') });
    await page.click('[data-preset="panorama"]');
    await settle(page);
    await checkPanoramaVisible(page, '全景预设 1280x800');
    const panoramaCam = await page.evaluate(() => window.__eclipse.getCamera());
    check(panoramaCam.distance > 60, '全景预设镜头距离足够容纳三体');
    await page.screenshot({ path: path.join(OUT_DIR, 'eclipse-panorama.png') });

    console.log('预设：日食');
    await page.click('[data-preset="solar"]');
    const solarStatus = await waitStatus(page, (status) => status.solar === 'total');
    await setRange(page, 'time-speed', 0);
    await settle(page);
    await page.screenshot({ path: path.join(OUT_DIR, 'eclipse-solar.png') });
    const solarHud = (await page.textContent('[data-hud="solar"]')).trim();
    check(solarHud === '全食', `日食预设 HUD 显示全食（实际：${solarHud}）`);
    check(solarStatus.phase === '新月', `日食预设月相为新月（实际：${solarStatus.phase}）`);

    const solarGeom = await page.evaluate(() => ({
      positions: window.__eclipse.getPositions(),
      status: window.__eclipse.getStatus(),
    }));
    const earth = solarGeom.positions.earth;
    const point = solarGeom.status.solarSurfacePoint;
    check(point !== null, '日食时给出地表阴影落点');
    check(
      point !== null && Math.abs(distance(point, earth) - 2.2) < 0.08,
      `阴影落点位于地球表面（半径 ${point ? distance(point, earth).toFixed(3) : 'n/a'}）`,
    );

    await page.click('#action-toggle-play');
    check(!(await page.evaluate(() => window.__eclipse.getState().playing)), '暂停按钮停止时间推进');
    await page.click('#action-toggle-play');
    check(await page.evaluate(() => window.__eclipse.getState().playing), '播放按钮恢复时间推进');

    console.log('轨道几何：倾角滑块');
    await setRange(page, 'inclination', 25);
    const inclinedStatus = await waitStatus(page, (status) => status.solar === 'partial');
    check(inclinedStatus.solar === 'partial', '倾角 25° 时月影偏离，日食降为偏食');
    const inclinedHud = (await page.textContent('[data-hud="solar"]')).trim();
    check(inclinedHud === '偏食', `HUD 区分偏食（实际：${inclinedHud}）`);
    await setRange(page, 'inclination', 5.1);

    console.log('其他滑块');
    await setRange(page, 'spin-multiplier', 2.5);
    await setRange(page, 'time-speed', 0.6);
    await setRange(page, 'sun-brightness', 2.2);
    await setRange(page, 'glow-intensity', 1.3);
    await setRange(page, 'terminator-width', 0.15);
    await setRange(page, 'cloud-opacity', 0.7);
    const sliderState = await page.evaluate(() => window.__eclipse.getState());
    check(sliderState.spinMultiplier === 2.5, '自转倍率滑块生效');
    check(sliderState.timeSpeed === 0.6, '时间流速滑块生效');
    check(sliderState.brightness === 2.2, '太阳亮度滑块生效');
    check(sliderState.glow === 1.3, '辉光强度滑块生效');
    check(sliderState.terminatorWidth === 0.15, '晨昏线宽度滑块生效');
    check(sliderState.cloudOpacity === 0.7, '云层透明度滑块生效');
    const outText = await page.textContent('[data-out="inclination"]');
    check(outText.trim() === '5.1', `滑块数值输出同步（倾角 ${outText.trim()}）`);

    console.log('显示开关');
    await page.uncheck('#toggle-labels');
    await page.uncheck('#toggle-orbits');
    await page.check('#toggle-umbra');
    const toggled = await page.evaluate(() => window.__eclipse.getState());
    check(!toggled.showLabels, '天体标签开关生效');
    check(!toggled.showOrbits, '轨道线开关生效');
    check(toggled.showUmbra, '本影锥开关生效');
    await page.check('#toggle-labels');
    await page.check('#toggle-orbits');

    console.log('随机与重置');
    await page.click('#action-random');
    const randomState = await page.evaluate(() => window.__eclipse.getState());
    check(randomState.preset === 'panorama', '随机后回到全景视角');
    check(
      randomState.inclinationDeg >= 0 && randomState.inclinationDeg <= 25,
      `随机倾角在范围内（${randomState.inclinationDeg}°）`,
    );
    await page.click('#action-reset');
    const resetState = await page.evaluate(() => window.__eclipse.getState());
    check(resetState.timeSpeed === 0.35 && resetState.inclinationDeg === 5.1, '重置恢复默认时间与倾角');
    check(resetState.playing, '重置后继续播放');

    console.log('相机交互');
    const camBefore = await page.evaluate(() => window.__eclipse.getCamera());
    await page.mouse.move(640, 430);
    await page.mouse.down();
    await page.mouse.move(820, 430, { steps: 8 });
    await page.mouse.up();
    await sleep(700);
    const camAfterDrag = await page.evaluate(() => window.__eclipse.getCamera());
    check(
      distance(camBefore.position, camAfterDrag.position) > 0.5,
      '拖拽旋转改变相机位置',
    );

    await page.mouse.move(640, 430);
    await page.mouse.wheel(0, -600);
    await sleep(900);
    const camAfterWheel = await page.evaluate(() => window.__eclipse.getCamera());
    check(camAfterWheel.distance < camAfterDrag.distance, '滚轮缩放拉近镜头');

    await page.locator('#eclipse-canvas').focus();
    const camBeforeKey = await page.evaluate(() => window.__eclipse.getCamera());
    await page.keyboard.press('ArrowLeft');
    await sleep(500);
    const camAfterKey = await page.evaluate(() => window.__eclipse.getCamera());
    check(
      distance(camBeforeKey.position, camAfterKey.position) > 0.05,
      '方向键微调相机方位',
    );

    console.log('导出 PNG');
    const downloadPromise = page.waitForEvent('download', { timeout: 30000 });
    await page.click('#action-export');
    const download = await downloadPromise;
    const downloadName = download.suggestedFilename();
    check(/^eclipsarium-.+\.png$/.test(downloadName), `导出文件命名正确：${downloadName}`);
    const exportedPath = path.join(OUT_DIR, 'eclipse-export-check.png');
    await download.saveAs(exportedPath);
    check(fs.existsSync(exportedPath) && fs.statSync(exportedPath).size > 1000, '导出 PNG 文件非空');

    console.log('预设：晨昏线');
    await page.click('[data-preset="terminator"]');
    await settle(page);
    const terminatorCam = await page.evaluate(() => window.__eclipse.getCamera());
    check(terminatorCam.distance < 12, '晨昏线预设为近距离视角');
    await page.screenshot({ path: path.join(OUT_DIR, 'eclipse-terminator.png') });

    console.log('预设：月食');
    await page.click('[data-preset="lunar"]');
    const lunarStatus = await waitStatus(page, (status) => status.lunar === 'total');
    await setRange(page, 'time-speed', 0);
    await settle(page);
    await page.screenshot({ path: path.join(OUT_DIR, 'eclipse-lunar.png') });
    const lunarHud = (await page.textContent('[data-hud="lunar"]')).trim();
    check(lunarHud === '全食', `月食预设 HUD 显示全食（实际：${lunarHud}）`);
    check(lunarStatus.phase === '满月', `月食预设月相为满月（实际：${lunarStatus.phase}）`);
    check(lunarStatus.lunarMagnitude >= 0.99, `血月食分接近 1（${lunarStatus.lunarMagnitude.toFixed(3)}）`);

    check(consoleErrors.length === 0, `控制台无错误${consoleErrors.length ? `：${consoleErrors.join(' | ')}` : ''}`);
    check(pageErrors.length === 0, `无未捕获异常${pageErrors.length ? `：${pageErrors.join(' | ')}` : ''}`);
    check(requestFailures.length === 0, `无资源加载失败${requestFailures.length ? `：${requestFailures.join(' | ')}` : ''}`);

    await context.close();

    console.log('多视口全景可见性');
    const viewports = [
      { width: 1440, height: 900, checkVisibility: true },
      { width: 1920, height: 1080, checkVisibility: false },
    ];
    for (const size of viewports) {
      const viewportContext = await browser.newContext({
        viewport: { width: size.width, height: size.height },
      });
      const viewportPage = await viewportContext.newPage();
      await viewportPage.goto(`${baseUrl}/eclipse`, { waitUntil: 'load' });
      await waitReady(viewportPage);
      await waitScreenPositions(viewportPage);
      const label = `${size.width}x${size.height}`;
      if (size.checkVisibility) {
        await checkPanoramaVisible(viewportPage, `初始加载 ${label}`);
      }
      await checkBackHome(viewportPage, label);
      await viewportPage.screenshot({
        path: path.join(OUT_DIR, `eclipse-panorama-${label}.png`),
      });
      await viewportContext.close();
    }

    console.log('移动端控制台');
    const mobileContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const mobilePage = await mobileContext.newPage();
    await mobilePage.goto(`${baseUrl}/eclipse`, { waitUntil: 'load' });
    await waitReady(mobilePage);
    const mobileInitial = await mobilePage.evaluate(() => ({
      isOpen: document.getElementById('console').classList.contains('is-open'),
      toggleDisplay: getComputedStyle(document.querySelector('.console-toggle')).display,
    }));
    check(!mobileInitial.isOpen, '移动端控制台默认收起');
    check(mobileInitial.toggleDisplay !== 'none', '移动端显示控制台开关');
    await mobilePage.waitForTimeout(1500);
    await mobilePage.screenshot({ path: path.join(OUT_DIR, 'eclipse-mobile.png') });
    await mobilePage.click('.console-toggle');
    const mobileOpened = await mobilePage.evaluate(() => ({
      isOpen: document.getElementById('console').classList.contains('is-open'),
      expanded: document.querySelector('.console-toggle').getAttribute('aria-expanded'),
    }));
    check(mobileOpened.isOpen, '控制台可展开');
    check(mobileOpened.expanded === 'true', '展开时同步 aria-expanded');
    await mobilePage.waitForTimeout(500);
    await mobilePage.screenshot({ path: path.join(OUT_DIR, 'eclipse-mobile-console.png') });
    await mobilePage.click('.console-close');
    const mobileClosed = await mobilePage.evaluate(
      () => document.getElementById('console').classList.contains('is-open'),
    );
    check(!mobileClosed, '控制台可收起');
    await mobileContext.close();

    console.log('减少动效');
    const reducedContext = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      reducedMotion: 'reduce',
    });
    const reducedPage = await reducedContext.newPage();
    await reducedPage.goto(`${baseUrl}/eclipse`, { waitUntil: 'load' });
    await waitReady(reducedPage);
    const reduced = await reducedPage.evaluate(() => ({
      playing: window.__eclipse.getState().playing,
      button: document.getElementById('action-toggle-play').textContent.trim(),
    }));
    check(reduced.playing === false, '减少动效时默认暂停');
    check(reduced.button === '播放', `减少动效时按钮显示播放（${reduced.button}）`);
    await reducedContext.close();

    console.log('WebGL 不可用降级');
    const noGlContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const noGlPage = await noGlContext.newPage();
    await noGlPage.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function patched(type, ...rest) {
        if (typeof type === 'string' && type.startsWith('webgl')) return null;
        return original.call(this, type, ...rest);
      };
    });
    await noGlPage.goto(`${baseUrl}/eclipse`, { waitUntil: 'load' });
    await poll(
      () => noGlPage.evaluate(() => Boolean(window.__eclipse && window.__eclipse.fallback)),
      Boolean,
    );
    const fallback = await noGlPage.evaluate(() => {
      const el = document.querySelector('[data-fallback]');
      return {
        hidden: el.hidden,
        text: el.textContent,
        canvasDisplay: getComputedStyle(document.getElementById('eclipse-canvas')).display,
      };
    });
    check(!fallback.hidden, 'WebGL 缺失时显示降级提示');
    check(fallback.text.includes('WebGL'), '降级提示说明 WebGL 原因');
    check(fallback.canvasDisplay === 'none', '降级时隐藏画布');
    await noGlContext.close();
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }

  const failed = checks.filter((item) => !item.ok);
  const report = {
    generatedAt: new Date().toISOString(),
    baseUrl,
    outputDir: OUT_DIR,
    total: checks.length,
    passed: checks.length - failed.length,
    failed: failed.length,
    checks,
  };
  fs.writeFileSync(path.join(OUT_DIR, 'eclipse-e2e-report.json'), `${JSON.stringify(report, null, 2)}\n`);

  console.log(`\n共 ${checks.length} 项，通过 ${checks.length - failed.length}，失败 ${failed.length}`);
  if (failed.length > 0) {
    console.error(failed.map((item) => `- ${item.message}`).join('\n'));
    process.exit(1);
  }
}

main().catch((error) => {
  console.error('E2E 失败：', error);
  process.exit(1);
});
