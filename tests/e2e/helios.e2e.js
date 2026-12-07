'use strict';

/* HELIOS 真实浏览器验收：headless Chromium + SwiftShader 软件 WebGL。
 * 运行：npm install --offline --no-save playwright-core && npm run test:e2e -- <证据目录>
 */

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const EVIDENCE_DIR = path.resolve(process.argv[2] || path.join(__dirname, 'out'));
let serverProcess = null;

function findChromium() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const cacheRoot = path.join(os.homedir(), '.cache', 'ms-playwright');
  if (fs.existsSync(cacheRoot)) {
    const dirs = fs
      .readdirSync(cacheRoot)
      .filter((name) => name.startsWith('chromium-'))
      .sort()
      .reverse();
    for (const dir of dirs) {
      const candidate = path.join(cacheRoot, dir, 'chrome-linux', 'chrome');
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  throw new Error('未找到 Chromium，可通过 CHROMIUM_PATH 指定可执行文件');
}

function startServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['server.js'], {
      cwd: ROOT,
      env: Object.assign({}, process.env, { PORT: '0', HOST: '127.0.0.1' }),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    const timer = setTimeout(() => reject(new Error('服务器启动超时：' + output)), 15000);
    child.stdout.on('data', (chunk) => {
      output += chunk.toString();
      const match = output.match(/listening on http:\/\/127\.0\.0\.1:(\d+)/);
      if (match) {
        clearTimeout(timer);
        resolve({ child, baseUrl: `http://127.0.0.1:${match[1]}` });
      }
    });
    child.stderr.on('data', (chunk) => {
      output += chunk.toString();
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`服务器提前退出（code=${code}）：${output}`));
    });
  });
}

function pngSignatureOk(file) {
  const buffer = fs.readFileSync(file);
  return buffer.length > 8 && buffer.subarray(1, 4).toString('ascii') === 'PNG';
}

function colorDistance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

const SAMPLE_PIXELS = function () {
  const canvas = document.getElementById('helios-canvas');
  const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
  const width = canvas.width;
  const height = canvas.height;
  const pixels = new Uint8Array(width * height * 4);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);

  function average(cx, cy, radius) {
    let r = 0;
    let g = 0;
    let b = 0;
    let count = 0;
    for (let y = Math.max(0, cy - radius); y < Math.min(height, cy + radius); y += 2) {
      for (let x = Math.max(0, cx - radius); x < Math.min(width, cx + radius); x += 2) {
        const index = (y * width + x) * 4;
        r += pixels[index];
        g += pixels[index + 1];
        b += pixels[index + 2];
        count += 1;
      }
    }
    return count ? [r / count, g / count, b / count] : [0, 0, 0];
  }

  const radius = Math.max(4, Math.floor(Math.min(width, height) * 0.07));
  const center = average(Math.floor(width / 2), Math.floor(height / 2), radius);
  const corner = average(Math.floor(width * 0.03), Math.floor(height * 0.03), radius);

  let sum = 0;
  let sumSq = 0;
  let n = 0;
  let hash = 0;
  for (let y = 0; y < height; y += 5) {
    for (let x = 0; x < width; x += 5) {
      const index = (y * width + x) * 4;
      const lum = (pixels[index] + pixels[index + 1] + pixels[index + 2]) / 3;
      sum += lum;
      sumSq += lum * lum;
      n += 1;
      hash = (hash * 31 + pixels[index] + pixels[index + 1] * 3 + pixels[index + 2] * 7) >>> 0;
    }
  }
  const mean = n ? sum / n : 0;
  const variance = n ? sumSq / n - mean * mean : 0;
  return { center, corner, variance, mean, hash, width, height };
};

async function run() {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  const chromiumPath = findChromium();
  let playwright;
  try {
    playwright = require('playwright-core');
  } catch (error) {
    console.error('缺少 playwright-core。请先执行：npm install --offline --no-save playwright-core');
    process.exit(2);
  }

  const { child: server, baseUrl } = await startServer();
  serverProcess = server;
  const browser = await playwright.chromium.launch({
    executablePath: chromiumPath,
    headless: true,
    args: [
      '--use-gl=swiftshader',
      '--enable-unsafe-swiftshader',
      '--no-sandbox',
      '--disable-gpu-sandbox',
      '--disable-dev-shm-usage',
    ],
  });

  const report = {
    baseUrl,
    chromium: chromiumPath,
    consoleErrors: [],
    checks: {},
    samples: {},
    screenshots: [],
  };

  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push('pageerror: ' + error.message));

  try {
    await page.goto(baseUrl + '/helios', { waitUntil: 'load' });
    await page.waitForFunction(() => window.__helios && window.__helios.getState());
    await page.waitForTimeout(900);

    const renderer = await page.evaluate(() => window.__helios.renderer());
    report.renderer = renderer;
    assert.match(renderer, /WebGL/i, '应使用 WebGL 渲染');
    report.checks.webglRenderer = true;

    const initial = await page.evaluate(() => window.__helios.getState());
    assert.ok(initial.renderer && initial.renderer.includes('WebGL'));
    report.checks.appBooted = true;

    // 1. 太阳渲染可见且非纯色
    const sampleWhite = await page.evaluate(SAMPLE_PIXELS);
    report.samples.white = sampleWhite;
    const centerLum = (sampleWhite.center[0] + sampleWhite.center[1] + sampleWhite.center[2]) / 3;
    const cornerLum = (sampleWhite.corner[0] + sampleWhite.corner[1] + sampleWhite.corner[2]) / 3;
    assert.ok(centerLum > 40, `日面中心应有亮度，实际 ${centerLum.toFixed(1)}`);
    assert.ok(centerLum > cornerLum + 15, '日面应明显亮于背景');
    assert.ok(sampleWhite.variance > 20, `渲染应存在细节纹理，方差 ${sampleWhite.variance.toFixed(1)}`);
    report.checks.surfaceRendered = true;

    // 2. 四个波段配色差异 + 截图
    const bands = ['white', 'halpha', 'euv', 'xray'];
    const bandCenters = {};
    for (const band of bands) {
      await page.selectOption('#band-select', band);
      await page.waitForTimeout(450);
      const sample = await page.evaluate(SAMPLE_PIXELS);
      report.samples[band] = sample;
      bandCenters[band] = sample.center;
      const file = path.join(EVIDENCE_DIR, `band-${band}.png`);
      await page.screenshot({ path: file });
      report.screenshots.push(path.basename(file));
      assert.ok(fs.statSync(file).size > 10000, `${band} 截图应包含有效内容`);
    }
    const distances = {
      whiteHalpha: colorDistance(bandCenters.white, bandCenters.halpha),
      halphaEuv: colorDistance(bandCenters.halpha, bandCenters.euv),
      euvXray: colorDistance(bandCenters.euv, bandCenters.xray),
      whiteXray: colorDistance(bandCenters.white, bandCenters.xray),
    };
    report.bandDistances = distances;
    assert.ok(distances.halphaEuv > 25, 'Hα 与 EUV 配色应明显不同');
    assert.ok(distances.whiteHalpha > 25, '白光与 Hα 配色应明显不同');
    assert.ok(distances.euvXray > 25, 'EUV 与 X 射线配色应明显不同');
    report.checks.bandPalettes = true;
    await page.selectOption('#band-select', 'white');
    await page.waitForTimeout(300);

    // 3. 拖拽旋转
    const before = await page.evaluate(() => window.__helios.getState().camera);
    const cx = 640;
    const cy = 400;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) {
      await page.mouse.move(cx + i * 14, cy + i * 3);
      await page.waitForTimeout(16);
    }
    await page.mouse.up();
    await page.waitForTimeout(250);
    const afterDrag = await page.evaluate(() => window.__helios.getState().camera);
    assert.ok(Math.abs(afterDrag.lon - before.lon) > 10, '拖拽应改变经度');
    assert.ok(Math.abs(afterDrag.lat - before.lat) > 1, '拖拽应改变纬度');
    report.checks.dragRotate = true;

    // 4. 滚轮缩放
    const fovBefore = afterDrag.fov;
    await page.mouse.move(cx, cy);
    await page.mouse.wheel(0, -320);
    await page.waitForTimeout(200);
    const fovAfter = (await page.evaluate(() => window.__helios.getState().camera)).fov;
    assert.ok(fovAfter < fovBefore, `滚轮应缩小视场：${fovBefore} -> ${fovAfter}`);
    report.checks.wheelZoom = true;

    // 5. 点击日面触发耀斑并记入日志
    const logBefore = (await page.evaluate(() => window.__helios.getState().log)).length;
    await page.mouse.click(cx, cy);
    await page.waitForTimeout(350);
    const logAfterState = await page.evaluate(() => window.__helios.getState().log);
    assert.equal(logAfterState.length, logBefore + 1, '点击日面应新增一条耀斑记录');
    assert.ok(['C', 'M', 'X'].includes(logAfterState[0].grade));
    const logItems = await page.locator('#flare-log li').count();
    assert.ok(logItems >= 1, '耀斑日志列表应有条目');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'interaction-flare.png') });
    report.screenshots.push('interaction-flare.png');
    report.checks.clickFlare = true;

    // 6. 七个滑杆实时影响参数与渲染
    const hashBefore = (await page.evaluate(SAMPLE_PIXELS)).hash;
    const sliderTargets = {
      granuleScale: 2,
      convection: 1,
      spotCount: 5,
      rotation: 1,
      limbDarkening: 0,
      corona: 1,
      flareActivity: 1,
    };
    for (const [key, value] of Object.entries(sliderTargets)) {
      await page.$eval(
        '#param-' + key,
        (element, nextValue) => {
          element.value = String(nextValue);
          element.dispatchEvent(new Event('input', { bubbles: true }));
        },
        value,
      );
    }
    await page.waitForTimeout(500);
    const sliderState = await page.evaluate(() => window.__helios.getState().params);
    for (const [key, value] of Object.entries(sliderTargets)) {
      assert.equal(sliderState[key], value, `滑杆 ${key} 应更新参数`);
    }
    const hashAfter = (await page.evaluate(SAMPLE_PIXELS)).hash;
    assert.notEqual(hashAfter, hashBefore, '滑杆应影响实际渲染');
    report.checks.slidersAffectRender = true;

    // 7. 画质档位
    for (const quality of ['smooth', 'ultra', 'standard']) {
      await page.selectOption('#quality-select', quality);
      await page.waitForTimeout(250);
      const state = await page.evaluate(() => window.__helios.getState());
      assert.equal(state.quality, quality);
    }
    report.checks.qualitySwitch = true;

    // 8. 按钮：触发耀斑 / 暂停 / 随机 / 重置 / 快照
    const beforeButton = (await page.evaluate(() => window.__helios.getState().log)).length;
    await page.click('#flare-button');
    await page.waitForTimeout(300);
    assert.ok((await page.evaluate(() => window.__helios.getState().log)).length > beforeButton);
    report.checks.flareButton = true;

    await page.click('#pause-button');
    await page.waitForTimeout(200);
    assert.equal((await page.evaluate(() => window.__helios.getState())).paused, true);
    const timeText = await page.locator('#hud-time').textContent();
    await page.waitForTimeout(1200);
    assert.equal(await page.locator('#hud-time').textContent(), timeText, '暂停后任务时间应冻结');
    assert.equal(await page.locator('#pause-button').getAttribute('aria-pressed'), 'true');
    await page.click('#pause-button');
    await page.waitForTimeout(150);
    assert.equal((await page.evaluate(() => window.__helios.getState())).paused, false);
    report.checks.pauseResume = true;

    const paramsBeforeRandom = await page.evaluate(() => window.__helios.getState().params);
    await page.click('#random-button');
    await page.waitForTimeout(250);
    const paramsAfterRandom = await page.evaluate(() => window.__helios.getState().params);
    assert.notDeepEqual(paramsBeforeRandom, paramsAfterRandom, '随机应改变参数');
    report.checks.randomize = true;

    await page.click('#reset-button');
    await page.waitForTimeout(250);
    const resetState = await page.evaluate(() => window.__helios.getState());
    assert.equal(resetState.params.granuleScale, 1);
    assert.equal(resetState.params.corona, 0.55);
    assert.equal(resetState.camera.fov, 58);
    assert.equal(resetState.log.length, 0);
    report.checks.reset = true;

    const downloadPromise = page.waitForEvent('download', { timeout: 10000 });
    await page.click('#snapshot-button');
    const download = await downloadPromise;
    assert.match(download.suggestedFilename(), /^helios-\d+\.png$/);
    const snapshotPath = path.join(EVIDENCE_DIR, 'snapshot-export.png');
    await download.saveAs(snapshotPath);
    assert.ok(pngSignatureOk(snapshotPath), '快照应为合法 PNG');
    report.screenshots.push('snapshot-export.png');
    report.checks.snapshotPng = true;

    // 9. 声音与全屏控件存在且可聚焦
    const a11y = await page.evaluate(() => {
      const ids = ['sound-toggle', 'fullscreen-toggle', 'band-select', 'quality-select', 'snapshot-button'];
      return ids.map((id) => {
        const element = document.getElementById(id);
        return {
          id,
          tag: element ? element.tagName : null,
          labelled: Boolean(
            (element && element.getAttribute('aria-label')) ||
              (element && element.closest('label')) ||
              (element && element.textContent.trim()),
          ),
        };
      });
    });
    for (const item of a11y) {
      assert.ok(item.tag, `缺少控件 ${item.id}`);
      assert.ok(item.labelled, `控件 ${item.id} 应有可访问名称`);
    }
    const focusable = await page.evaluate(() => {
      document.getElementById('snapshot-button').focus();
      return document.activeElement && document.activeElement.id;
    });
    assert.equal(focusable, 'snapshot-button');
    report.checks.accessibility = true;

    assert.deepEqual(consoleErrors, [], '主页面不应有控制台错误：' + consoleErrors.join(' | '));
    report.checks.consoleClean = true;
    report.consoleErrors = consoleErrors;
  } finally {
    await context.close();
  }

  // 10. 移动端布局：无横向溢出、控制坞可横滑
  const mobileContext = await browser.newContext({
    viewport: { width: 375, height: 667 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  const mobilePage = await mobileContext.newPage();
  const mobileErrors = [];
  mobilePage.on('console', (message) => {
    if (message.type() === 'error') mobileErrors.push(message.text());
  });
  await mobilePage.goto(baseUrl + '/helios', { waitUntil: 'load' });
  await mobilePage.waitForFunction(() => window.__helios && window.__helios.getState());
  await mobilePage.waitForTimeout(900);
  const mobileLayout = await mobilePage.evaluate(() => {
    const dock = document.querySelector('.dock-scroll');
    return {
      viewport: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      dockScrollWidth: dock ? dock.scrollWidth : 0,
      dockClientWidth: dock ? dock.clientWidth : 0,
    };
  });
  assert.ok(mobileLayout.scrollWidth <= mobileLayout.viewport + 1, '移动端不应出现横向溢出');
  assert.ok(mobileLayout.dockScrollWidth > mobileLayout.dockClientWidth, '移动端控制坞应可横滑');
  const mobileShot = path.join(EVIDENCE_DIR, 'mobile-375.png');
  await mobilePage.screenshot({ path: mobileShot });
  report.screenshots.push('mobile-375.png');
  report.mobile = mobileLayout;
  report.checks.mobileLayout = true;
  assert.deepEqual(mobileErrors, [], '移动端不应有控制台错误');

  // 画质档位在 DPR=2 下应改变渲染分辨率
  await mobilePage.selectOption('#quality-select', 'smooth');
  await mobilePage.waitForTimeout(300);
  const smoothRes = await mobilePage.evaluate(() => {
    const canvas = document.getElementById('helios-canvas');
    return { width: canvas.width, client: canvas.clientWidth };
  });
  await mobilePage.selectOption('#quality-select', 'ultra');
  await mobilePage.waitForTimeout(300);
  const ultraRes = await mobilePage.evaluate(() => {
    const canvas = document.getElementById('helios-canvas');
    return { width: canvas.width, client: canvas.clientWidth };
  });
  assert.ok(
    ultraRes.width > smoothRes.width,
    `极致画质应提升渲染分辨率：${smoothRes.width} -> ${ultraRes.width}`,
  );
  report.qualityResolution = { smooth: smoothRes, ultra: ultraRes };
  report.checks.qualityResolution = true;
  await mobileContext.close();

  // 10b. 平板断点：关键控件均在视口内
  const tabletContext = await browser.newContext({ viewport: { width: 768, height: 1024 } });
  const tabletPage = await tabletContext.newPage();
  await tabletPage.goto(baseUrl + '/helios', { waitUntil: 'load' });
  await tabletPage.waitForFunction(() => window.__helios && window.__helios.getState());
  await tabletPage.waitForTimeout(700);
  const tabletLayout = await tabletPage.evaluate(() => {
    const viewport = window.innerWidth;
    const box = document.getElementById('snapshot-button').getBoundingClientRect();
    const dock = document.querySelector('.dock').getBoundingClientRect();
    return {
      viewport,
      snapshotRight: box.right,
      snapshotBottom: box.bottom,
      dockTop: dock.top,
      scrollWidth: document.documentElement.scrollWidth,
    };
  });
  assert.ok(tabletLayout.scrollWidth <= tabletLayout.viewport + 1, '平板不应横向溢出');
  assert.ok(tabletLayout.snapshotRight <= tabletLayout.viewport + 1, '平板下快照按钮应完整可见');
  assert.ok(tabletLayout.snapshotBottom <= 1024 + 1, '平板下控制坞应完整可见');
  const tabletShot = path.join(EVIDENCE_DIR, 'tablet-768.png');
  await tabletPage.screenshot({ path: tabletShot });
  report.screenshots.push('tablet-768.png');
  report.tablet = tabletLayout;
  report.checks.tabletLayout = true;
  await tabletContext.close();

  // 11. WebGL 不可用降级
  const fallbackContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await fallbackContext.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type) {
      if (String(type).toLowerCase().indexOf('webgl') !== -1) return null;
      return original.apply(this, arguments);
    };
  });
  const fallbackPage = await fallbackContext.newPage();
  await fallbackPage.goto(baseUrl + '/helios', { waitUntil: 'load' });
  await fallbackPage.waitForTimeout(600);
  const fallbackState = await fallbackPage.evaluate(() => ({
    hasClass: document.body.classList.contains('no-webgl'),
    visible: (() => {
      const element = document.getElementById('webgl-fallback');
      return Boolean(element && !element.hidden);
    })(),
    text: document.getElementById('webgl-fallback').textContent,
  }));
  assert.ok(fallbackState.hasClass, 'WebGL 不可用时应标记 no-webgl');
  assert.ok(fallbackState.visible, '应显示静态降级视图');
  assert.match(fallbackState.text, /未启用 WebGL/);
  const fallbackShot = path.join(EVIDENCE_DIR, 'fallback-no-webgl.png');
  await fallbackPage.screenshot({ path: fallbackShot });
  report.screenshots.push('fallback-no-webgl.png');
  report.checks.webglFallback = true;
  await fallbackContext.close();

  // 12. prefers-reduced-motion 降级
  const reducedContext = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    reducedMotion: 'reduce',
  });
  const reducedPage = await reducedContext.newPage();
  await reducedPage.goto(baseUrl + '/helios', { waitUntil: 'load' });
  await reducedPage.waitForFunction(() => window.__helios && window.__helios.getState());
  await reducedPage.waitForTimeout(700);
  const reducedState = await reducedPage.evaluate(() => ({
    flag: document.body.dataset.reducedMotion,
    media: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    app: window.__helios.getState().reducedMotion,
    canvasRule: getComputedStyle(document.getElementById('helios-canvas')).cursor,
  }));
  assert.equal(reducedState.flag, 'true');
  assert.equal(reducedState.media, true);
  assert.equal(reducedState.app, true);
  const reducedShot = path.join(EVIDENCE_DIR, 'reduced-motion.png');
  await reducedPage.screenshot({ path: reducedShot });
  report.screenshots.push('reduced-motion.png');
  report.checks.reducedMotion = true;
  await reducedContext.close();

  await browser.close();
  server.kill('SIGTERM');

  fs.writeFileSync(path.join(EVIDENCE_DIR, 'helios-e2e-report.json'), JSON.stringify(report, null, 2));
  console.log('HELIOS e2e 通过：' + Object.keys(report.checks).length + ' 项检查全部通过');
  console.log('截图与报告输出：' + EVIDENCE_DIR);
}

run().catch((error) => {
  if (serverProcess) serverProcess.kill('SIGTERM');
  console.error('HELIOS e2e 失败：' + (error && error.stack ? error.stack : error));
  process.exit(1);
});
