'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const core = require('../assets/js/helios-core.js');
const { createServer } = require('../server.js');

const ROOT = path.join(__dirname, '..');

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

/* ---------------- 波段与画质 ---------------- */

test('提供 4 个配色明显不同的观测波段', () => {
  assert.equal(core.BANDS.length, 4);
  const ids = core.BANDS.map((band) => band.id);
  assert.deepEqual(ids, ['white', 'halpha', 'euv', 'xray']);
  const cores = new Set(core.BANDS.map((band) => band.core));
  assert.equal(cores.size, 4, '各波段核心色应互不相同');
  for (const band of core.BANDS) {
    for (const key of ['core', 'mid', 'edge', 'corona', 'flare', 'bg']) {
      assert.match(band[key], /^#[0-9a-f]{6}$/i, `${band.id}.${key} 应为合法色值`);
    }
    assert.ok(band.label && band.detail && band.description);
  }
});

test('画质档位单调提升分辨率与采样细节', () => {
  const { smooth, standard, ultra } = core.QUALITY;
  assert.ok(smooth.dpr < standard.dpr && standard.dpr < ultra.dpr);
  assert.ok(smooth.detail < standard.detail && standard.detail < ultra.detail);
  assert.ok(smooth.octaves < standard.octaves && standard.octaves < ultra.octaves);
  assert.deepEqual(
    [smooth.label, standard.label, ultra.label],
    ['流畅', '标准', '极致'],
  );
});

/* ---------------- 参数 ---------------- */

test('默认参数全部落在声明的范围内', () => {
  const params = core.defaultParams();
  assert.deepEqual(Object.keys(params).sort(), core.PARAM_KEYS.slice().sort());
  for (const key of core.PARAM_KEYS) {
    const range = core.PARAM_RANGES[key];
    assert.equal(params[key], range.default);
    assert.ok(params[key] >= range.min && params[key] <= range.max);
  }
});

test('clampParams 夹取越界值、补齐缺省并忽略非法输入', () => {
  const clamped = core.clampParams({ granuleScale: 99, convection: -3, spotCount: 2.7, rotation: NaN });
  assert.equal(clamped.granuleScale, 2);
  assert.equal(clamped.convection, 0);
  assert.equal(clamped.spotCount, 3);
  assert.equal(clamped.rotation, core.PARAM_RANGES.rotation.default);
  assert.equal(clamped.corona, core.PARAM_RANGES.corona.default);
});

test('randomizeParams 同种子可复现且落在范围内', () => {
  const first = core.randomizeParams(2024);
  const second = core.randomizeParams(2024);
  assert.deepEqual(first, second);
  for (const key of core.PARAM_KEYS) {
    const range = core.PARAM_RANGES[key];
    assert.ok(first[key] >= range.min && first[key] <= range.max, `${key} 越界：${first[key]}`);
  }
  const different = core.randomizeParams(2025);
  assert.notDeepEqual(first, different);
});

test('mulberry32 输出稳定且位于 [0, 1)', () => {
  const rand = core.mulberry32(42);
  const values = [rand(), rand(), rand()];
  const again = core.mulberry32(42);
  assert.deepEqual(values, [again(), again(), again()]);
  for (const value of values) {
    assert.ok(value >= 0 && value < 1);
  }
});

/* ---------------- 耀斑 ---------------- */

test('耀斑按能量分为 C/M/X 且边界正确', () => {
  assert.equal(core.classifyFlare(0), 'C');
  assert.equal(core.classifyFlare(0.549), 'C');
  assert.equal(core.classifyFlare(0.55), 'M');
  assert.equal(core.classifyFlare(0.799), 'M');
  assert.equal(core.classifyFlare(0.8), 'X');
  assert.equal(core.classifyFlare(1), 'X');
  assert.equal(core.classifyFlare(Number.NaN), 'C');
});

test('createFlare 归一化坐标并带上分级', () => {
  const flare = core.createFlare({ lat: 20, lon: 190, energy: 0.9, id: 'f1', startedAt: 1000 });
  assert.equal(flare.grade, 'X');
  assert.equal(flare.lat, 20);
  assert.equal(flare.lon, -170);
  assert.equal(flare.id, 'f1');
  assert.equal(flare.startedAt, 1000);
});

test('appendFlareLog 新记录在前并限制条数且不改动原数组', () => {
  let log = [];
  for (let i = 0; i < 10; i++) {
    log = core.appendFlareLog(log, { id: 'f' + i });
  }
  assert.equal(log.length, core.FLARE_LOG_LIMIT);
  assert.equal(log[0].id, 'f9');
  const original = [{ id: 'a' }];
  const next = core.appendFlareLog(original, { id: 'b' }, 1);
  assert.deepEqual(original, [{ id: 'a' }]);
  assert.deepEqual(next, [{ id: 'b' }]);
});

test('活动状态由近期耀斑或活动滑杆决定', () => {
  const now = 100000;
  assert.equal(core.deriveActivity({ flares: [], now, activityLevel: 0.1 }).state, 'quiet');
  assert.equal(
    core.deriveActivity({ flares: [{ startedAt: now - 1000 }], now, activityLevel: 0 }).state,
    'active',
  );
  assert.equal(
    core.deriveActivity({ flares: [{ startedAt: now - 60000 }], now, activityLevel: 0.2 }).state,
    'quiet',
  );
  assert.equal(core.deriveActivity({ flares: [], now, activityLevel: 0.8 }).state, 'active');
  assert.equal(core.deriveActivity({ flares: [], now, activityLevel: 0.8 }).label, '活跃');
});

/* ---------------- 格式化与坐标 ---------------- */

test('任务时间格式化为 T+HH:MM:SS', () => {
  assert.equal(core.formatMissionTime(0), 'T+00:00:00');
  assert.equal(core.formatMissionTime(65000), 'T+00:01:05');
  assert.equal(core.formatMissionTime(3723000), 'T+01:02:03');
  assert.equal(core.formatMissionTime(-5000), 'T+00:00:00');
});

test('经纬度格式化为半球标识', () => {
  assert.equal(core.formatCoord(12.34, 45.67), '12.3°N 45.7°E');
  assert.equal(core.formatCoord(-8.2, -179.9), '8.2°S 179.9°W');
});

test('屏幕中心点击命中日面并反算出相机中心坐标', () => {
  const hit = core.projectScreenToSphere({
    x: 400,
    y: 300,
    width: 800,
    height: 600,
    fov: 42,
    lon: 0,
    lat: 12,
  });
  assert.ok(hit);
  assert.ok(Math.abs(hit.lat - 12) < 0.5, `lat 期望 12，实际 ${hit.lat}`);
  assert.ok(Math.abs(hit.lon) < 0.5, `lon 期望 0，实际 ${hit.lon}`);
});

test('屏幕角落点击未命中日面返回 null', () => {
  const miss = core.projectScreenToSphere({
    x: 0,
    y: 0,
    width: 800,
    height: 600,
    fov: 42,
    lon: 0,
    lat: 0,
  });
  assert.equal(miss, null);
});

test('视空间到球面局部坐标保持单位长度并正确反算经纬度', () => {
  const local = core.localFromView([0, 0, 1], 30, -20);
  const length = Math.hypot(local[0], local[1], local[2]);
  assert.ok(Math.abs(length - 1) < 1e-9);

  const noTilt = core.viewLatLon([0, 0, 1], 0, -20);
  assert.ok(Math.abs(noTilt.lat - -20) < 1e-9);
  assert.ok(Math.abs(noTilt.lon) < 1e-9);

  const noTiltLon = core.viewLatLon([0, 0, 1], 30, 0);
  assert.ok(Math.abs(noTiltLon.lat) < 1e-9);
  assert.ok(Math.abs(noTiltLon.lon - 30) < 1e-9);
});

test('可见耀斑随机点保持在相机附近且合法', () => {
  const rand = core.mulberry32(7);
  for (let i = 0; i < 20; i++) {
    const spot = core.visibleFlareSpot({ lat: 10, lon: 40 }, rand);
    assert.ok(spot.lat >= -70 && spot.lat <= 70);
    assert.ok(spot.lon >= -180 && spot.lon <= 180);
  }
});

/* ---------------- 页面结构与资源契约 ---------------- */

test('helios.html 具备完整语义结构、无障碍与降级入口', () => {
  const html = read('helios.html');
  assert.match(html, /^<!DOCTYPE html>/i);
  assert.match(html, /<html lang="zh-CN"/);
  assert.match(html, /<a class="skip-link" href="#main">/);
  assert.match(html, /<main id="main">/);
  assert.match(html, /<canvas id="helios-canvas"[^>]*role="img"/);
  assert.match(html, /<div id="webgl-fallback"[^>]*hidden/);
  assert.match(html, /<noscript>/);
  assert.match(html, /id="toast"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(html, /id="flare-log"[^>]*aria-live="polite"/);
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, '页面应只有一个 h1');
  for (const id of [
    'sound-toggle', 'fullscreen-toggle', 'band-select', 'quality-select',
    'flare-button', 'pause-button', 'reset-button', 'random-button', 'snapshot-button',
    'hud-time', 'hud-coords', 'telemetry-activity',
  ]) {
    assert.ok(html.includes(`id="${id}"`), `缺少控件 #${id}`);
  }
  for (const key of core.PARAM_KEYS) {
    assert.ok(html.includes(`data-param="${key}"`), `缺少滑杆 ${key}`);
    assert.ok(html.includes(`id="param-${key}"`), `缺少滑杆 id ${key}`);
  }
  assert.equal((html.match(/<select id="band-select">[\s\S]*?<\/select>/) || [''])[0].match(/<option/g).length, 4);
  assert.equal((html.match(/<select id="quality-select">[\s\S]*?<\/select>/) || [''])[0].match(/<option/g).length, 3);
});

test('helios.html 无内联脚本/样式与外部资源', () => {
  const html = read('helios.html');
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i);
  assert.doesNotMatch(html, /<style[\s>]/i);
  assert.doesNotMatch(html, /\sstyle="/i);
  assert.doesNotMatch(html, /(?:src|href)="https?:\/\//i);
  assert.doesNotMatch(html, /(?:href|src|action)="\//);
  for (const match of html.matchAll(/(?:href|src)="(assets\/[^"]+)"/g)) {
    assert.ok(fs.existsSync(path.join(ROOT, match[1])), `${match[1]} 应存在`);
  }
});

test('helios.css 覆盖响应式、横滑、动效降级与焦点样式', () => {
  const css = read('assets/css/helios.css');
  assert.match(css, /:focus-visible/);
  assert.match(css, /@media \(max-width: 767px\)/);
  assert.match(css, /overflow-x: auto/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /\.webgl-fallback/);
  assert.match(css, /\.toast/);
});

test('helios.js 使用原生 WebGL 且不引用第三方库', () => {
  const js = read('assets/js/helios.js');
  assert.match(js, /getContext\('webgl2'/);
  assert.match(js, /getContext\('webgl'/);
  assert.doesNotMatch(js, /three(?:\.min)?\.js|from\s+['"]three/i);
  assert.match(js, /preserveDrawingBuffer: true/);
  assert.match(js, /prefers-reduced-motion/);
  assert.match(js, /matchMedia/);
});

/* ---------------- 服务端路由 ---------------- */

test('服务器以 /helios 干净 URL 提供观测台并规范化 .html 与尾斜杠', async () => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    const page = await fetch(baseUrl + '/helios');
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /text\/html/);
    const body = await page.text();
    assert.ok(body.includes('HELIOS'));
    assert.ok(body.includes('helios-canvas'));

    for (const [from, to] of [
      ['/helios.html', '/helios'],
      ['/helios/', '/helios'],
    ]) {
      const res = await fetch(baseUrl + from, { redirect: 'manual' });
      assert.equal(res.status, 301, `${from} 应 301`);
      assert.equal(res.headers.get('location'), to);
    }

    const asset = await fetch(baseUrl + '/assets/js/helios-core.js');
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get('content-type'), /javascript/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
