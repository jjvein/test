'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const Core = require('../assets/js/sunny-core.js');
const GL = require('../assets/js/sunny-gl.js');
const { createServer } = require('../server.js');

const ROOT = path.join(__dirname, '..');

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

test('i18n 中英词典键集合完全一致且覆盖页面文案', () => {
  const zhKeys = Object.keys(Core.I18N.zh).sort();
  const enKeys = Object.keys(Core.I18N.en).sort();
  assert.deepEqual(zhKeys, enKeys);
  assert.ok(zhKeys.length > 60, `词典键数量应充足，当前 ${zhKeys.length}`);

  for (const key of zhKeys) {
    assert.ok(Core.I18N.zh[key].trim().length > 0, `zh.${key} 不应为空`);
    assert.ok(Core.I18N.en[key].trim().length > 0, `en.${key} 不应为空`);
  }
});

test('页面 data-i / data-i-aria 使用的键全部存在于词典', () => {
  const html = read('sunny.html');
  const keys = new Set();
  for (const match of html.matchAll(/data-i(?:-aria)?="([^"]+)"/g)) {
    keys.add(match[1]);
  }
  assert.ok(keys.size > 40, `页面应声明足量 i18n 键，当前 ${keys.size}`);
  for (const key of keys) {
    assert.ok(Object.prototype.hasOwnProperty.call(Core.I18N.zh, key), `缺少词典键 ${key}`);
    assert.ok(Object.prototype.hasOwnProperty.call(Core.I18N.en, key), `缺少英文词典键 ${key}`);
  }
});

test('翻译器支持取值、插值与缺失回退', () => {
  const en = Core.createTranslator(Core.I18N, 'en');
  const zh = Core.createTranslator(Core.I18N, 'zh');
  assert.equal(en('hero.title'), 'Hand it all to me.');
  assert.equal(zh('nav.install'), '安装 Sunny');
  assert.equal(zh('install.count', { count: '12,846' }), '社区安装 12,846 次（模拟数据）');
  assert.equal(en('install.count', { count: '12,846' }), '12,846 community installs (simulated data)');
  assert.equal(en('not.a.key'), 'not.a.key');
  assert.equal(Core.createTranslator(Core.I18N, 'de')('hero.title'), '统统交给我。');
});

test('副标题短语两套语言各不少于 8 条且不重复', () => {
  for (const lang of Core.LANGS) {
    const list = Core.PHRASES[lang];
    assert.ok(list.length >= 8, `${lang} 短语数量不足`);
    assert.equal(new Set(list).size, list.length, `${lang} 短语不应重复`);
  }
  assert.equal(Core.nextPhraseIndex(7, 8), 0);
  assert.equal(Core.nextPhraseIndex(0, 8), 1);
  assert.equal(Core.nextPhraseIndex(3, 0), 0);
});

test('三套主题定义完整且与词典标签对应', () => {
  assert.deepEqual(Core.THEMES.map((theme) => theme.id), ['amber', 'aurora', 'ember']);
  for (const theme of Core.THEMES) {
    assert.match(theme.core, /^#[0-9a-f]{6}$/i);
    assert.match(theme.accent, /^#[0-9a-f]{6}$/i);
    assert.match(theme.glow, /^#[0-9a-f]{6}$/i);
    assert.ok(Core.I18N.zh[theme.labelKey]);
  }
  assert.equal(Core.themeById('unknown').id, 'amber');
});

test('粒子数与滑杆参数被正确夹取', () => {
  assert.equal(Core.PARTICLE.default, 160000);
  assert.equal(Core.clampParticleCount(0), 20000);
  assert.equal(Core.clampParticleCount(999999), 260000);
  assert.equal(Core.clampParticleCount(123456), 125000);
  assert.equal(Core.clampParticleCount('abc'), 160000);
  assert.equal(Core.clampParticleCount(-5), 20000);

  assert.equal(Core.clampRange('speed', 9), 3);
  assert.equal(Core.clampRange('speed', -1), 0);
  assert.equal(Core.clampRange('pointerForce', -9), -1);
  assert.equal(Core.clampRange('pointerForce', 9), 1);
  assert.equal(Core.clampRange('corona', 'x'), Core.RANGES.corona.default);
  assert.equal(Core.clampRange('unknown', 1), 0);
});

test('默认状态与重置语义一致，随机参数落在合法区间且可复现', () => {
  const defaults = Core.defaultState();
  assert.equal(defaults.particleCount, 160000);
  assert.equal(defaults.theme, 'amber');
  assert.deepEqual(Core.resetState({ lang: 'en' }), Object.assign({}, defaults, { lang: 'en' }));

  const first = Core.randomizeState(Core.multiply32(42));
  const second = Core.randomizeState(Core.multiply32(42));
  assert.deepEqual(first, second);
  assert.ok(['amber', 'aurora', 'ember'].includes(first.theme));
  assert.ok(first.particleCount >= Core.PARTICLE.min && first.particleCount <= Core.PARTICLE.max);
  assert.equal(first.particleCount % Core.PARTICLE.step, 0);
  for (const name of ['speed', 'corona', 'inclination', 'glow', 'pointerForce']) {
    const range = Core.RANGES[name];
    assert.ok(first[name] >= range.min && first[name] <= range.max, `${name} 越界: ${first[name]}`);
  }
});

test('HUD 格式化：任务时间、指针、粒子数与轨道数', () => {
  assert.equal(Core.formatMissionTime(0), 'T+00:00:00');
  assert.equal(Core.formatMissionTime(61000), 'T+00:01:01');
  assert.equal(Core.formatMissionTime(3661000), 'T+01:01:01');
  assert.equal(Core.formatMissionTime(-500), 'T+00:00:00');
  assert.equal(Core.formatMissionTime(undefined), 'T+00:00:00');

  assert.equal(Core.formatPointer(0.5, -0.25), 'X 0.50 · Y -0.25');
  assert.equal(Core.formatPointer(NaN, undefined), 'X 0.00 · Y 0.00');

  assert.equal(Core.formatParticleCount(160000, 'zh'), '16.0 万');
  assert.equal(Core.formatParticleCount(20000, 'zh'), '2.0 万');
  assert.equal(Core.formatParticleCount(160000, 'en'), '160,000');
  assert.equal(Core.formatParticleCount(30000, 'en'), '30,000');
  assert.equal(Core.formatInstallCount(12846, 'zh'), '12,846');

  assert.equal(Core.orbitCount(0), 7);
  assert.equal(Core.orbitCount(1.2), 7);
  assert.equal(Core.orbitCount(undefined), 7);
});

test('复制反馈状态机在成功、失败与复位之间迁移', () => {
  let state = { status: 'idle', nonce: 0 };
  state = Core.copyFeedbackReducer(state, 'COPY_SUCCESS');
  assert.deepEqual(state, { status: 'success', nonce: 1 });
  state = Core.copyFeedbackReducer(state, 'COPY_ERROR');
  assert.deepEqual(state, { status: 'error', nonce: 2 });
  state = Core.copyFeedbackReducer(state, 'RESET');
  assert.deepEqual(state, { status: 'idle', nonce: 2 });
  state = Core.copyFeedbackReducer(state, 'UNKNOWN');
  assert.deepEqual(state, { status: 'idle', nonce: 2 });
  assert.deepEqual(Core.copyFeedbackReducer(null, 'COPY_SUCCESS'), { status: 'success', nonce: 1 });
});

test('快照文件名包含主题与 UTC 时间戳', () => {
  const date = new Date('2026-12-04T11:54:16Z');
  assert.equal(Core.snapshotFilename('amber', date), 'sunny-amber-20261204-115416.png');
  assert.equal(Core.snapshotFilename('ember', date), 'sunny-ember-20261204-115416.png');
  assert.equal(Core.snapshotFilename('nope', date), 'sunny-amber-20261204-115416.png');
  assert.match(Core.snapshotFilename('aurora'), /^sunny-aurora-\d{8}-\d{6}\.png$/);
});

test('颜色解析支持三位与六位十六进制', () => {
  const [r, g, b] = Core.hexToRgb('#ff8a3d');
  assert.ok(Math.abs(r - 1) < 1e-6);
  assert.ok(Math.abs(g - 138 / 255) < 1e-6);
  assert.ok(Math.abs(b - 61 / 255) < 1e-6);
  assert.deepEqual(Core.hexToRgb('#fff'), [1, 1, 1]);
  assert.deepEqual(Core.hexToRgb('nothex'), [1, 1, 1]);
});

test('WebGL 引擎着色器实现指针力、倾角、辉光与日冕', () => {
  assert.equal(typeof GL.createScene, 'function');
  for (const token of ['uPointerForce', 'uPointer', 'uInclination', 'uGlow', 'uCorona', 'gl_PointSize']) {
    assert.ok(GL.VERTEX_SHADER.includes(token), `顶点着色器缺少 ${token}`);
  }
  assert.ok(GL.FRAGMENT_SHADER.includes('gl_PointCoord'));
  assert.ok(GL.FRAGMENT_SHADER.includes('gl_FragColor'));
  assert.ok(GL.MAX_PARTICLES >= 260000);

  const engine = read('assets/js/sunny-gl.js');
  assert.ok(engine.includes("getContext('webgl'"));
  assert.ok(engine.includes('preserveDrawingBuffer: true'));
  assert.ok(engine.includes('exportPNG'));
});

test('sunny.html 具备完整语义结构、i18n 钩子与无障碍属性', () => {
  const html = read('sunny.html');
  assert.match(html, /^<!DOCTYPE html>/i);
  assert.match(html, /<html lang="zh-CN"/);
  assert.match(html, /<a class="skip-link" data-i="skip" href="#main">/);
  assert.match(html, /<main id="main">/);
  assert.match(html, /<canvas id="sunny-canvas"[^>]*role="img"[^>]*data-i-aria="hero\.canvasAlt"/);
  assert.match(html, /<dialog[^>]*id="film-dialog"/);
  assert.match(html, /<noscript>/);
  assert.match(html, /id="copy-status"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(html, /id="dock-status"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(html, /npm install -g @ali\/sunny/);
  assert.equal((html.match(/class="theme-btn/g) || []).length, 3);
  assert.equal((html.match(/class="cap-card"/g) || []).length, 6);
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
  assert.match(html, /data-i="hero\.title">统统交给我。/);
  assert.match(html, /data-i="install\.count"/);
  assert.match(html, /data-i="film\.placeholder"/);
  assert.match(html, /模拟数据/);
  assert.match(html, /占位/);
});

test('sunny.html 全部资源为相对路径、存在且无外部依赖', () => {
  const html = read('sunny.html');
  assert.doesNotMatch(html, /(?:src|href)="https?:\/\//);
  assert.doesNotMatch(html, /(?:href|src|action)="\//);
  assert.match(html, /href="assets\/css\/sunny\.css"/);
  for (const script of ['sunny-core.js', 'sunny-gl.js', 'sunny.js']) {
    assert.ok(html.includes(`src="assets/js/${script}"`), `应加载 ${script}`);
  }
  for (const match of html.matchAll(/(?:href|src)="(assets\/[^"]+)"/g)) {
    assert.ok(fs.existsSync(path.join(ROOT, match[1])), `引用的 ${match[1]} 应存在`);
  }
});

test('sunny.css 覆盖主题、响应式、降级与 reduced-motion', () => {
  const css = read('assets/css/sunny.css');
  assert.match(css, /--core: #ffd9a0/);
  assert.match(css, /body\[data-theme="aurora"\]/);
  assert.match(css, /body\[data-theme="ember"\]/);
  assert.match(css, /@media \(max-width: 720px\)/);
  assert.match(css, /overflow-x: auto/);
  assert.match(css, /body\.sunny--no-webgl/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /:focus-visible/);
});

test('sunny.js 实现剪贴板、模态、降级与 reduced-motion', () => {
  const js = read('assets/js/sunny.js');
  assert.match(js, /navigator\.clipboard/);
  assert.match(js, /showModal\(\)/);
  assert.match(js, /sunny--no-webgl/);
  assert.match(js, /prefers-reduced-motion/);
  assert.match(js, /aria-valuetext/);
  assert.match(js, /snapshotFilename/);
});

test('WebGL 降级提示位于英雄区流内，且降级态禁用粒子控件并重绘静态画面', () => {
  const html = read('sunny.html');
  const canvasIndex = html.indexOf('id="sunny-canvas"');
  const stageClose = html.indexOf('</div>', canvasIndex);
  const fallbackIndex = html.indexOf('class="sunny-fallback"');
  const heroInnerIndex = html.indexOf('class="sunny-hero-inner"');
  assert.ok(canvasIndex > -1 && stageClose > -1 && fallbackIndex > stageClose, '降级提示应移出背景 stage');
  assert.ok(fallbackIndex < heroInnerIndex, '降级提示应位于英雄内容之前');

  const js = read('assets/js/sunny.js');
  assert.match(js, /if \(!scene\.running\) scene\.renderOnce\(\);/);
  assert.match(js, /pair\.input\.disabled = true/);
  assert.match(js, /button\) button\.disabled = true/);
});

test('package.json 保持零依赖且脚本不变', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
  assert.equal(pkg.scripts.start, 'node server.js');
  assert.equal(pkg.scripts.test, 'node --test tests/');
});

let server;
let baseUrl;

before(async () => {
  server = createServer({ dataDir: path.join(os.tmpdir(), 'sunny-route-test') });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('GET /sunny 返回 Sunny 页面且既有路由仍可用', async () => {
  const res = await fetch(`${baseUrl}/sunny`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  const body = await res.text();
  assert.ok(body.includes('id="sunny-canvas"'));
  assert.ok(body.includes('统统交给我。'));

  const brand = await fetch(`${baseUrl}/`);
  assert.equal(brand.status, 200);
  assert.ok((await brand.text()).includes('澄屿科技'));
});

test('/sunny.html 与 /sunny/ 均 301 到 /sunny', async () => {
  for (const from of ['/sunny.html', '/sunny/']) {
    const res = await fetch(baseUrl + from, { redirect: 'manual' });
    assert.equal(res.status, 301, `${from} 应 301`);
    assert.equal(res.headers.get('location'), '/sunny');
  }
});

test('Sunny 静态资源以正确 MIME 与缓存策略提供', async () => {
  const expectations = [
    ['/assets/css/sunny.css', /text\/css/],
    ['/assets/js/sunny-core.js', /javascript/],
    ['/assets/js/sunny-gl.js', /javascript/],
    ['/assets/img/sunny-poster.svg', /image\/svg\+xml/],
  ];
  for (const [route, pattern] of expectations) {
    const res = await fetch(baseUrl + route);
    assert.equal(res.status, 200, `${route} 应 200`);
    assert.match(res.headers.get('content-type') || '', pattern);
    assert.match(res.headers.get('cache-control') || '', /immutable/);
  }
});
