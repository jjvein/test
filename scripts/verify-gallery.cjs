'use strict';

/**
 * 效果画廊浏览器端到端验收。
 * 依赖 Playwright 与本地 Chromium，均为按需注入，不进入 package.json。
 * 运行：node scripts/verify-gallery.cjs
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
const DATA_FILE = path.join(ROOT, 'assets/data/gallery.json');

<<<<<<< HEAD
// 以清单实际长度驱动期望值，避免新增作品后浏览器 E2E 硬编码失效。
const manifest = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
const ITEM_COUNT = manifest.items.length;
const EXPECTED_TITLES = [
  '澄屿科技品牌官网',
  'HELIOS 太阳表面观测台',
  'Sunny AI Agent 产品落地页',
  '蚀象仪 ECLIPSARIUM',
  '机械镂空腕表',
  '鹈鹕骑自行车',
];
=======
const manifest = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
const ITEM_COUNT = manifest.items.length;
const countMatching = (predicate) => manifest.items.filter(predicate).length;
const WEBGL_COUNT = countMatching((item) => item.category === 'WebGL');
const WEBGL_INTERACTIVE_COUNT = countMatching(
  (item) => item.category === 'WebGL' && item.tags.includes('交互'),
);
>>>>>>> origin/feat/hexagon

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
    if (message.type() !== 'error') return;
    // 404/网络类错误由请求失败单独采集，控制台错误全部计入
    consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => {
    pageErrors.push(error.message);
  });
  page.on('requestfailed', (request) => {
    requestFailures.push(`${request.url()} ${request.failure() ? request.failure().errorText : ''}`);
  });
}

async function waitReady(page) {
  await page.waitForFunction(
    () => window.__gallery && (window.__gallery.ready || window.__gallery.error),
    null,
    { timeout: 20000 },
  );
  const state = await page.evaluate(() => window.__gallery);
  if (state.error) throw new Error('画廊清单加载失败');
  return state;
}

async function cardCount(page) {
  return page.locator('.gallery-card').count();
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
    // ---------- 桌面：渲染、筛选、键盘、导航 ----------
    console.log('\n[桌面 1280×800]');
    const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await desktop.newPage();
    watch(page);

    await page.goto(`${baseUrl}/gallery`, { waitUntil: 'networkidle' });
    await waitReady(page);

    check((await cardCount(page)) === ITEM_COUNT, `桌面渲染 ${ITEM_COUNT} 张作品卡片`);

    const titles = await page.locator('.gallery-card-title').allTextContents();
<<<<<<< HEAD
    for (const expected of EXPECTED_TITLES) {
=======
    for (const expected of ['澄屿科技品牌官网', 'HELIOS 太阳表面观测台', 'Sunny AI Agent 产品落地页', '蚀象仪 ECLIPSARIUM', '旋转六边形弹球']) {
>>>>>>> origin/feat/hexagon
      check(titles.some((title) => title.includes(expected)), `卡片包含「${expected}」`);
    }
    check(
      (await page.locator('#gallery-status').textContent()).includes(`共 ${ITEM_COUNT} 个效果`),
      `状态区显示共 ${ITEM_COUNT} 个效果`,
    );

    const hrefs = await page.locator('.gallery-card-link').evaluateAll((links) =>
      links.map((link) => link.getAttribute('href')),
    );
    for (const href of hrefs) {
      const res = await fetch(new URL(href, `${baseUrl}/gallery`));
      check(res.status === 200, `入口 ${href} 可访问（${res.status}）`);
      await res.arrayBuffer();
    }

    const pelicanCard = page.locator('.gallery-card[data-id="pelican"]');
    check((await pelicanCard.count()) === 1, '画廊包含「鹈鹕骑自行车」卡片');
    const pelicanHref = await pelicanCard.locator('.gallery-card-link').getAttribute('href');
    check(pelicanHref === 'pelican.html', `鹈鹕卡片入口为 pelican.html（${pelicanHref}）`);

    const visuals = await page.locator('.gallery-thumb img').evaluateAll((images) =>
      images.map((image) => ({
        lazy: image.getAttribute('loading'),
        decoded: image.getAttribute('decoding'),
        loaded: image.complete && image.naturalWidth > 0,
      })),
    );
    check(visuals.length === ITEM_COUNT, '每张卡片都有缩略图');
    check(visuals.every((v) => v.lazy === 'lazy'), '缩略图使用懒加载');
    check(visuals.every((v) => v.decoded === 'async'), '缩略图异步解码');
    check(visuals.every((v) => v.loaded), '缩略图全部成功加载');

    await page.screenshot({ path: path.join(OUT_DIR, 'gallery-desktop.png'), fullPage: true });

    await page.locator('#gallery-categories button', { hasText: 'WebGL' }).click();
    check((await cardCount(page)) === WEBGL_COUNT, `按分类 WebGL 筛选得到 ${WEBGL_COUNT} 张卡片`);
    check(
<<<<<<< HEAD
      (await page.locator('#gallery-status').textContent()).includes(`显示 1 / 共 ${ITEM_COUNT} 个效果`),
      `筛选后状态区显示 1 / ${ITEM_COUNT}`,
=======
      (await page.locator('#gallery-status').textContent()).includes(
        `显示 ${WEBGL_COUNT} / 共 ${ITEM_COUNT} 个效果`,
      ),
      `筛选后状态区显示 ${WEBGL_COUNT} / ${ITEM_COUNT}`,
>>>>>>> origin/feat/hexagon
    );

    await page.locator('#gallery-tag-filters button', { hasText: '交互' }).click();
    check(
      (await cardCount(page)) === WEBGL_INTERACTIVE_COUNT,
      '分类 + 标签组合结果与清单一致',
    );
    check(await page.locator('#gallery-empty').isVisible(), '无结果显示空态');
    check(
      (await page.locator('#gallery-empty').textContent()).includes('没有找到匹配的效果'),
      '空态文案正确',
    );
    await page.screenshot({
      path: path.join(OUT_DIR, 'gallery-filter-empty.png'),
      fullPage: true,
    });

    await page.locator('#gallery-empty [data-reset="filters"]').click();
    check((await cardCount(page)) === ITEM_COUNT, `重置筛选后恢复 ${ITEM_COUNT} 张卡片`);

    await page.goto(`${baseUrl}/gallery`, { waitUntil: 'networkidle' });
    await waitReady(page);
    let keyboardFound = false;
    for (let i = 0; i < 40 && !keyboardFound; i += 1) {
      await page.keyboard.press('Tab');
      keyboardFound = await page.evaluate(() =>
        Boolean(document.activeElement && document.activeElement.classList.contains('gallery-card-link')),
      );
    }
    check(keyboardFound, 'Tab 键可聚焦到作品卡片入口');
    if (keyboardFound) {
      const label = await page.evaluate(() => document.activeElement.getAttribute('aria-label') || '');
      check(label.startsWith('进入「'), `聚焦入口带无障碍名称：${label}`);
      await Promise.all([page.waitForURL(`${baseUrl}/`), page.keyboard.press('Enter')]);
      check(new URL(page.url()).pathname === '/', '键盘 Enter 跳转到对应作品页');
      check((await page.title()).includes('澄屿科技'), '跳转后的页面为品牌官网首页');
    }

    await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
    await page.locator('.site-nav a', { hasText: '效果画廊' }).click();
    await page.waitForURL(`${baseUrl}/gallery`);
    check(new URL(page.url()).pathname === '/gallery', '品牌官网导航可进入效果画廊');
    check(await page.locator('h1').isVisible(), '画廊页主标题可见');
    await desktop.close();

    // ---------- 移动端 ----------
    console.log('\n[移动端 375×812]');
    const mobileContext = await browser.newContext({
      viewport: { width: 375, height: 812 },
      deviceScaleFactor: 1,
      isMobile: true,
    });
    const mobile = await mobileContext.newPage();
    watch(mobile);
    await mobile.goto(`${baseUrl}/gallery`, { waitUntil: 'networkidle' });
    await waitReady(mobile);
    check((await cardCount(mobile)) === ITEM_COUNT, `移动端渲染 ${ITEM_COUNT} 张卡片`);

    const boxes = await mobile.locator('.gallery-card').evaluateAll((cards) =>
      cards.map((card) => {
        const rect = card.getBoundingClientRect();
        return { x: rect.x, y: rect.y, width: rect.width, bottom: rect.bottom };
      }),
    );
    check(
      boxes.length === ITEM_COUNT && boxes.every((box) => Math.abs(box.x - boxes[0].x) < 1),
      '移动端卡片单列对齐',
    );
    check(boxes[1].y > boxes[0].bottom - 1, '移动端卡片纵向堆叠');
    const overflow = await mobile.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    );
    check(overflow, '移动端无横向溢出');
    await mobile.screenshot({ path: path.join(OUT_DIR, 'gallery-mobile.png'), fullPage: true });
    await mobileContext.close();

    // ---------- prefers-reduced-motion ----------
    console.log('\n[reduced-motion]');
    const reducedContext = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      reducedMotion: 'reduce',
    });
    const reduced = await reducedContext.newPage();
    watch(reduced);
    await reduced.goto(`${baseUrl}/gallery`, { waitUntil: 'networkidle' });
    await waitReady(reduced);
    const reducedState = await reduced.evaluate(() => {
      const card = document.querySelector('.gallery-card-inner');
      if (!card) return null;
      const style = getComputedStyle(card);
      return { duration: style.transitionDuration, transform: style.transform };
    });
    const maxDuration = Math.max(
      ...(reducedState.duration || '0s').split(',').map((value) => parseFloat(value) || 0),
    );
    check(maxDuration <= 0.001, `reduced-motion 下卡片过渡被禁用（${reducedState.duration}）`);
    await reduced.hover('.gallery-card-inner');
    const hoverTransform = await reduced.evaluate(
      () => getComputedStyle(document.querySelector('.gallery-card-inner')).transform,
    );
    check(hoverTransform === 'none', `reduced-motion 下悬停位移被禁用（${hoverTransform}）`);
    await reducedContext.close();

    // ---------- 空清单占位 ----------
    console.log('\n[空清单占位]');
    const emptyOriginal = fs.readFileSync(DATA_FILE, 'utf8');
    const emptyContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const emptyPage = await emptyContext.newPage();
    watch(emptyPage);
    try {
      fs.writeFileSync(DATA_FILE, `${JSON.stringify({ version: 1, items: [] }, null, 2)}\n`, 'utf8');
      await emptyPage.goto(`${baseUrl}/gallery`, { waitUntil: 'networkidle' });
      await waitReady(emptyPage);
      check((await cardCount(emptyPage)) === 0, '空清单时不渲染卡片');
      check(await emptyPage.locator('#gallery-empty').isVisible(), '空清单显示占位');
      check(
        (await emptyPage.locator('#gallery-empty').textContent()).includes('画廊正在筹备中'),
        '空清单占位文案正确',
      );
      check(await emptyPage.locator('#gallery-filters').isHidden(), '空清单时隐藏筛选控件');
      check(
        (await emptyPage.locator('#gallery-status').textContent()).includes('暂无效果'),
        '空清单状态区显示暂无效果',
      );
      await emptyPage.screenshot({
        path: path.join(OUT_DIR, 'gallery-empty-manifest.png'),
        fullPage: true,
      });
    } finally {
      fs.writeFileSync(DATA_FILE, emptyOriginal, 'utf8');
      check(fs.readFileSync(DATA_FILE, 'utf8') === emptyOriginal, '空清单验收后已恢复原清单');
      await emptyContext.close();
    }

    // ---------- 可扩展性：临时追加第 7 条 ----------
    console.log('\n[可扩展性：追加清单记录]');
    const original = fs.readFileSync(DATA_FILE, 'utf8');
    const extraContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const extra = await extraContext.newPage();
    watch(extra);
    try {
      const data = JSON.parse(original);
      data.items.push({
        id: 'e2e-temp',
        title: '临时验收条目',
        summary: '验证仅追加清单记录即可出现新卡片。',
        category: '临时分类',
        tags: ['验收'],
        path: 'index.html',
        thumbnail: 'assets/img/gallery/brand-site.svg',
        tech: ['E2E'],
      });
      fs.writeFileSync(DATA_FILE, `${JSON.stringify(data, null, 2)}\n`, 'utf8');

      await extra.goto(`${baseUrl}/gallery`, { waitUntil: 'networkidle' });
      await waitReady(extra);
      check((await cardCount(extra)) === ITEM_COUNT + 1, `追加记录后刷新出现 ${ITEM_COUNT + 1} 张卡片`);
      check(
        await extra.locator('.gallery-card[data-id="e2e-temp"]').isVisible(),
        '新记录卡片可见',
      );
      check(
        await extra.locator('#gallery-categories button', { hasText: '临时分类' }).isVisible(),
        '新记录分类自动进入筛选',
      );
      await extra.screenshot({
        path: path.join(OUT_DIR, 'gallery-extensibility-extra-card.png'),
        fullPage: true,
      });
    } finally {
      fs.writeFileSync(DATA_FILE, original, 'utf8');
      const restored = fs.readFileSync(DATA_FILE, 'utf8');
      check(restored === original, '验收后清单已恢复原样（测试记录已移除）');
      await extra.reload({ waitUntil: 'networkidle' });
      await waitReady(extra);
      check((await cardCount(extra)) === ITEM_COUNT, `恢复清单后回到 ${ITEM_COUNT} 张卡片`);
      await extraContext.close();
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
    consoleErrors,
    pageErrors,
    requestFailures,
  };
  fs.writeFileSync(path.join(OUT_DIR, 'gallery-e2e-report.json'), `${JSON.stringify(report, null, 2)}\n`);

  console.log(`\n${report.passed}/${report.total} 项通过，证据输出：${OUT_DIR}`);
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error('端到端验收异常：', error);
  process.exit(1);
});
