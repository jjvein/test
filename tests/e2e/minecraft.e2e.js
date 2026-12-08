'use strict';

/* 可玩 3D 我的世界真实浏览器验收：headless Chromium + SwiftShader 软件 WebGL。
 * 运行：npm install --offline --no-save playwright-core && npm run test:e2e:minecraft -- <证据目录>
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
    serverProcess = child;
    let output = '';
    const timer = setTimeout(() => reject(new Error(`服务器启动超时：${output}`)), 15000);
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

async function findFlatSpot(page) {
  return page.evaluate(() => {
    const api = window.__minecraft;
    const size = api.world.sizeX;
    const height = api.world.height;
    const surfaceAt = (x, z) => {
      for (let y = height - 1; y >= 0; y -= 1) {
        if (api.getBlock(x, y, z)) return y;
      }
      return -1;
    };
    for (let x = 6; x < size - 8; x += 1) {
      for (let z = 8; z < size - 6; z += 1) {
        const base = surfaceAt(x, z);
        if (base < 4 || base + 5 >= height) continue;
        let usable = true;
        for (let dx = -1; dx <= 1 && usable; dx += 1) {
          for (let dz = -1; dz <= 1; dz += 1) {
            if (surfaceAt(x + dx, z + dz) !== base) {
              usable = false;
              break;
            }
            for (let dy = 1; dy <= 3; dy += 1) {
              if (api.getBlock(x + dx, base + dy, z + dz)) usable = false;
            }
          }
        }
        if (usable) return { x: x + 0.5, y: base + 1.2, z: z + 0.5, surface: base };
      }
    }
    return null;
  });
}

async function run() {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

  let playwright;
  try {
    playwright = require('playwright-core');
  } catch {
    console.error('缺少 playwright-core。请先执行：npm install --offline --no-save playwright-core');
    process.exit(2);
  }

  const chromiumPath = findChromium();
  const { child: server, baseUrl } = await startServer();

  const report = {
    baseUrl,
    chromium: chromiumPath,
    renderer: null,
    pointerLock: false,
    mouseLook: false,
    interactionMode: null,
    checks: {},
    samples: {},
    requests: { total: 0, external: [], images: [] },
    screenshots: [],
    consoleErrors: [],
    errors: [],
  };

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

  const requestRecords = [];
  const screenshot = async (page, name) => {
    const file = path.join(EVIDENCE_DIR, name);
    await page.screenshot({ path: file });
    const size = fs.statSync(file).size;
    assert.ok(size > 10000, `${name} 截图应包含有效内容，实际 ${size} 字节`);
    report.screenshots.push({ name, size });
    return file;
  };

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    page.on('console', (message) => {
      if (message.type() === 'error') report.consoleErrors.push(message.text());
    });
    page.on('pageerror', (error) => report.consoleErrors.push(`pageerror: ${error.message}`));
    page.on('request', (request) => {
      requestRecords.push({ url: request.url(), resourceType: request.resourceType() });
    });

    await page.goto(`${baseUrl}/minecraft`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__minecraft && window.__minecraft.ready, null, {
      timeout: 45000,
    });
    await page.waitForTimeout(700);

    const pageErrors = await page.evaluate(() => window.__minecraft.getState().errors);
    assert.deepEqual(pageErrors, [], `页面内不应记录错误：${pageErrors.join('; ')}`);

    report.renderer = await page.evaluate(() => window.__minecraft.renderer());
    assert.ok(report.renderer && report.renderer.length > 0, '应能读取 WebGL 渲染器');
    assert.match(report.renderer, /webgl|angle|swiftshader|llvmpipe/i, `渲染器异常：${report.renderer}`);
    report.checks.webglRenderer = true;

    const initialSample = await page.evaluate(() => window.__minecraft.sampleFrame());
    report.samples.initial = initialSample;
    assert.ok(initialSample.width >= 640 && initialSample.height >= 360, '渲染分辨率应有效');
    assert.ok(initialSample.variance > 30, `体素画面应有明显明暗层次，方差 ${initialSample.variance.toFixed(1)}`);
    assert.ok(initialSample.mean > 5, `画面不应为纯黑，均值 ${initialSample.mean.toFixed(1)}`);
    report.checks.terrainRendered = true;
    await screenshot(page, 'minecraft-start.png');

    await page.click('#pause-overlay');
    await page.waitForTimeout(500);
    report.pointerLock = await page.evaluate(() => window.__minecraft.getState().locked);
    report.checks.pointerLock = report.pointerLock;
    await screenshot(page, 'minecraft-world.png');

    await page.evaluate(() => {
      window.__minecraft.setTimeScale(0);
      window.__minecraft.setTime(0.25);
    });
    await page.waitForTimeout(350);
    const day = await page.evaluate(() => window.__minecraft.sampleFrame());
    const dayState = await page.evaluate(() => window.__minecraft.getState());
    report.samples.day = day;
    assert.equal(dayState.clock, '12:00', `正午时钟应为 12:00，实际 ${dayState.clock}`);
    assert.equal(dayState.phase, '白天');
    await screenshot(page, 'minecraft-day.png');

    await page.evaluate(() => window.__minecraft.setTime(0.5));
    await page.waitForTimeout(350);
    const dusk = await page.evaluate(() => window.__minecraft.sampleFrame());
    const duskState = await page.evaluate(() => window.__minecraft.getState());
    report.samples.dusk = dusk;
    assert.equal(duskState.clock, '18:00');
    assert.equal(duskState.phase, '黄昏');
    await screenshot(page, 'minecraft-dusk.png');

    await page.evaluate(() => window.__minecraft.setTime(0.75));
    await page.waitForTimeout(350);
    const night = await page.evaluate(() => window.__minecraft.sampleFrame());
    const nightState = await page.evaluate(() => window.__minecraft.getState());
    report.samples.night = night;
    assert.equal(nightState.clock, '00:00');
    assert.equal(nightState.phase, '夜晚');
    await screenshot(page, 'minecraft-night.png');

    assert.ok(
      day.skyMean > dusk.skyMean + 6,
      `正午天空应明显亮于黄昏：${day.skyMean.toFixed(1)} vs ${dusk.skyMean.toFixed(1)}`,
    );
    assert.ok(
      dusk.skyMean > night.skyMean + 5,
      `黄昏天空应亮于夜晚：${dusk.skyMean.toFixed(1)} vs ${night.skyMean.toFixed(1)}`,
    );
    assert.ok(day.mean > night.mean + 10, '正午整体亮度应高于夜晚');
    report.checks.dayNightCycle = true;

    await page.evaluate(() => {
      window.__minecraft.setTime(0.2);
      window.__minecraft.setTimeScale(4);
    });
    await page.waitForTimeout(1500);
    const advanced = await page.evaluate(() => window.__minecraft.getState().time);
    assert.ok(advanced > 0.2 + 0.004, `时间应随流速推进，实际 ${advanced.toFixed(3)}`);
    await page.evaluate(() => window.__minecraft.setTimeScale(0));
    report.checks.timeFlow = true;

    const spot = await findFlatSpot(page);
    assert.ok(spot, '应能找到用于移动测试的平坦地表');
    report.flatSpot = spot;

    await page.evaluate((target) => {
      window.__minecraft.teleport(target.x, target.y, target.z);
      window.__minecraft.look(0, 0);
    }, spot);
    await page.waitForTimeout(600);
    const beforeMove = await page.evaluate(() => window.__minecraft.getPlayer());
    await page.keyboard.down('w');
    await page.waitForTimeout(320);
    await page.keyboard.up('w');
    await page.waitForTimeout(150);
    const afterMove = await page.evaluate(() => window.__minecraft.getPlayer());
    assert.ok(
      beforeMove.z - afterMove.z > 0.4,
      `W 前进应使 z 减小，位移 ${(beforeMove.z - afterMove.z).toFixed(2)}`,
    );
    assert.ok(Math.abs(afterMove.y - beforeMove.y) < 0.6, '沿平地前进不应穿地或漂移');
    report.checks.walk = true;

    await page.waitForTimeout(300);
    const beforeJump = await page.evaluate(() => window.__minecraft.getPlayer());
    await page.keyboard.down('Space');
    await page.waitForTimeout(150);
    const peak = await page.evaluate(() => window.__minecraft.getPlayer());
    await page.keyboard.up('Space');
    assert.ok(peak.y > beforeJump.y + 0.3, `空格应起跳，升高 ${(peak.y - beforeJump.y).toFixed(2)}`);
    await page.waitForTimeout(1600);
    const landed = await page.evaluate(() => window.__minecraft.getPlayer());
    assert.ok(Math.abs(landed.y - beforeJump.y) < 0.3, '跳跃后应落回地面');
    assert.equal(landed.onGround, true);
    report.checks.jump = true;

    if (report.pointerLock) {
      const yawBefore = await page.evaluate(() => window.__minecraft.getState().yaw);
      await page.mouse.move(740, 430, { steps: 6 });
      await page.waitForTimeout(200);
      const yawAfter = await page.evaluate(() => window.__minecraft.getState().yaw);
      report.mouseLook = Math.abs(yawAfter - yawBefore) > 0.01;
      report.yawDelta = yawAfter - yawBefore;
    }

    await page.evaluate((target) => {
      window.__minecraft.teleport(target.x, target.y, target.z);
      window.__minecraft.look(0, -0.75);
    }, spot);
    await page.waitForTimeout(400);
    const target = await page.evaluate(() => window.__minecraft.getTarget());
    assert.ok(target, '俯视时准星应命中脚下方块');
    report.breakTarget = target;

    if (report.pointerLock) {
      report.interactionMode = 'pointer-lock-mouse';
      await page.mouse.down({ button: 'left' });
      await page.mouse.up({ button: 'left' });
      await page.waitForTimeout(350);
    } else {
      report.interactionMode = 'api-fallback';
      await page.evaluate(() => window.__minecraft.breakAtCrosshair());
      await page.waitForTimeout(350);
    }
    const brokenTo = await page.evaluate(
      (block) => window.__minecraft.getBlock(block.x, block.y, block.z),
      target,
    );
    assert.equal(brokenTo, 0, '左键/破坏应把目标方块变为空气');
    report.checks.breakBlock = true;

    const afterBreak = await page.evaluate(() => window.__minecraft.getTarget());
    assert.ok(afterBreak, '破坏后应命中更深一层方块');
    const materialKeys = ['grass', 'dirt', 'stone', 'wood', 'leaves', 'sand'];
    const materialNames = ['草方块', '泥土', '石头', '木头', '树叶', '沙子'];
    if (report.pointerLock) {
      await page.keyboard.press('6');
    } else {
      await page.evaluate(() => window.__minecraft.setMaterial('sand'));
    }
    await page.waitForTimeout(150);
    const selected = await page.evaluate(() => window.__minecraft.getState().material);
    assert.equal(selected, 'sand', '按 6 应选择沙子');
    const hudName = await page.locator('#hud-material-name').innerText();
    assert.equal(hudName.trim(), '沙子');

    if (report.pointerLock) {
      await page.mouse.down({ button: 'right' });
      await page.mouse.up({ button: 'right' });
      await page.waitForTimeout(350);
    } else {
      await page.evaluate(() => window.__minecraft.placeAtCrosshair());
      await page.waitForTimeout(350);
    }
    const placed = {
      x: afterBreak.x + afterBreak.normal[0],
      y: afterBreak.y + afterBreak.normal[1],
      z: afterBreak.z + afterBreak.normal[2],
    };
    const placedBlock = await page.evaluate(
      (block) => window.__minecraft.getBlock(block.x, block.y, block.z),
      placed,
    );
    assert.equal(placedBlock, 6, '右键/放置应在相邻空位放入沙子方块');
    report.checks.placeBlock = true;
    report.placed = placedBlock;
    await page.evaluate(() => window.__minecraft.look(0.6, -0.35));
    await page.waitForTimeout(250);
    await screenshot(page, 'minecraft-break-place.png');

    for (let i = 0; i < materialKeys.length; i += 1) {
      await page.keyboard.press(String(i + 1));
      await page.waitForTimeout(80);
      const material = await page.evaluate(() => window.__minecraft.getState().material);
      const name = (await page.locator('#hud-material-name').innerText()).trim();
      assert.equal(material, materialKeys[i], `数字键 ${i + 1} 应切换到 ${materialKeys[i]}`);
      assert.equal(name, materialNames[i], `HUD 材质名应为 ${materialNames[i]}`);
    }
    report.checks.materialSwitch = true;

    const external = requestRecords
      .map((record) => record.url)
      .filter((url) => {
        try {
          return new URL(url).origin !== baseUrl;
        } catch {
          return true;
        }
      });
    const images = requestRecords.filter((record) => record.resourceType === 'image');
    report.requests.total = requestRecords.length;
    report.requests.external = external;
    report.requests.images = images.map((record) => record.url.replace(baseUrl, ''));
    assert.deepEqual(external, [], `不得请求站外资源：${external.join(', ')}`);
    report.checks.noExternalAssets = true;

    await page.goto(`${baseUrl}/gallery`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__gallery && window.__gallery.ready, null, {
      timeout: 20000,
    });
    const gallery = await page.evaluate(() => window.__gallery);
    assert.equal(gallery.total, 5, `画廊应有 5 个作品，实际 ${gallery.total}`);
    const cardText = await page.locator('[data-id="minecraft"]').innerText();
    assert.match(cardText, /我的世界/);
    assert.match(cardText, /3D 游戏/);
    await page.click('[data-id="minecraft"] .gallery-card-link');
    await page.waitForURL('**/minecraft', { timeout: 20000 });
    await page.waitForFunction(() => window.__minecraft && window.__minecraft.ready, null, {
      timeout: 45000,
    });
    report.checks.galleryEntry = true;
    await screenshot(page, 'minecraft-gallery-entry.png');

    const mobileContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const mobilePage = await mobileContext.newPage();
    await mobilePage.goto(`${baseUrl}/minecraft`, { waitUntil: 'load' });
    await mobilePage.waitForFunction(() => window.__minecraft && window.__minecraft.ready, null, {
      timeout: 45000,
    });
    assert.equal(await mobilePage.locator('#mobile-notice').isVisible(), true, '触屏应显示降级提示');
    assert.equal(await mobilePage.locator('#pause-overlay').isVisible(), false, '触屏不应显示锁定遮罩');
    await mobilePage.waitForTimeout(400);
    await screenshot(mobilePage, 'minecraft-mobile.png');
    await mobileContext.close();
    report.checks.mobileFallback = true;

    assert.deepEqual(report.consoleErrors, [], `控制台不应出现错误：${report.consoleErrors.join(' | ')}`);
    report.checks.consoleClean = true;
    report.ok = true;
  } catch (error) {
    report.ok = false;
    report.errors.push(String((error && error.stack) || error));
    throw error;
  } finally {
    fs.writeFileSync(
      path.join(EVIDENCE_DIR, 'minecraft-report.json'),
      `${JSON.stringify(report, null, 2)}\n`,
      'utf8',
    );
    await browser.close();
    if (serverProcess) serverProcess.kill('SIGTERM');
  }
}

run()
  .then(() => {
    console.log('minecraft e2e: PASS');
    console.log(`evidence: ${EVIDENCE_DIR}`);
    process.exit(0);
  })
  .catch((error) => {
    console.error('minecraft e2e: FAIL');
    console.error(error && error.stack ? error.stack : error);
    process.exit(1);
  });
