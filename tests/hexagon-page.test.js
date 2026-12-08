'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server.js');

const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'hexagon.html'), 'utf8');

let server;
let baseUrl;

before(async () => {
  server = createServer({ dataDir: path.join(os.tmpdir(), 'chengyu-hexagon-page-test') });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('hexagon.html 具备完整语义结构、画布与同源资源引用', () => {
  assert.match(HTML, /^<!DOCTYPE html>/i);
  assert.match(HTML, /<html lang="zh-CN"/);
  assert.match(HTML, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  assert.match(HTML, /<title>[^<]*旋转六边形弹球[^<]*<\/title>/);
  assert.match(HTML, /<meta name="description" content="[^"]+">/);
  assert.match(HTML, /<a class="skip-link" href="#main">/);
  assert.match(HTML, /<main id="main"/);
  assert.equal((HTML.match(/<h1[\s>]/g) || []).length, 1, '页面应只有一个 h1');
  assert.match(HTML, /<canvas id="hexagon-canvas"[^>]*width="[^"]+"[^>]*height="[^"]+"/);
  assert.match(HTML, /<canvas id="hexagon-canvas"[^>]*aria-label="[^"]+"/);
  assert.match(HTML, /<link rel="stylesheet" href="assets\/css\/hexagon\.css">/);
  assert.match(HTML, /<script type="module" src="assets\/js\/hexagon\.js"><\/script>/);
  assert.match(HTML, /href="\.\/">← 返回澄屿科技<\/a>/);
});

test('hexagon.html 提供重力/球数/旋转速度/弹性控制与重置、暂停按钮', () => {
  for (const id of ['gravity', 'ball-count', 'rotation-speed', 'restitution']) {
    assert.match(HTML, new RegExp(`<label[^>]*for="${id}"`), `${id} 应有 label`);
    assert.match(HTML, new RegExp(`<input id="${id}"`), `${id} 应有滑杆`);
    assert.match(HTML, new RegExp(`<output id="${id}-value"`), `${id} 应有输出值`);
  }
  assert.match(HTML, /<button id="toggle-play"[^>]*aria-pressed="false"/);
  assert.match(HTML, /<button id="reset"[^>]*>重置<\/button>/);
  assert.match(HTML, /id="hex-status"[^>]*role="status"[^>]*aria-live="polite"/);
});

test('hexagon.html 不引用外部资源、不使用内联脚本/样式/事件（契合 CSP）', () => {
  assert.doesNotMatch(HTML, /(?:src|href)="https?:\/\//);
  assert.doesNotMatch(HTML, /(?:src|href)="\//);
  assert.doesNotMatch(HTML, /<style[\s>]/i);
  assert.doesNotMatch(HTML, /\son[a-z]+\s*=/i);
  for (const match of HTML.matchAll(/<script\b([^>]*)>/gi)) {
    assert.match(match[1], /\bsrc="/, '脚本必须外链');
  }
  for (const match of HTML.matchAll(/(?:href|src)="(assets\/[^"]+)"/g)) {
    assert.ok(fs.existsSync(path.join(ROOT, match[1])), `引用资源 ${match[1]} 应存在`);
  }
});

test('六边形样式包含移动端、焦点与动效降级规则', () => {
  const css = fs.readFileSync(path.join(ROOT, 'assets/css/hexagon.css'), 'utf8');
  assert.match(css, /@media \(max-width: 720px\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /\.hex-canvas/);
});

test('浏览器控制器挂载验收钩子并引用纯物理核心', () => {
  const js = fs.readFileSync(path.join(ROOT, 'assets/js/hexagon.js'), 'utf8');
  assert.match(js, /from '\.\/hexagon-core\.mjs'/);
  assert.match(js, /window\.__hexagon/);
  assert.match(js, /runFor/);
  assert.match(js, /measureOutside/);
  assert.match(js, /ResizeObserver/);
});

test('GET /hexagon 返回弹球演示页，资源 MIME 正确', async () => {
  const res = await fetch(`${baseUrl}/hexagon`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  const body = await res.text();
  assert.ok(body.includes('id="hexagon-canvas"'));
  assert.ok(body.includes('</html>'));

  const assets = [
    ['/assets/js/hexagon.js', /javascript/],
    ['/assets/js/hexagon-core.mjs', /javascript/],
    ['/assets/css/hexagon.css', /text\/css/],
    ['/assets/img/gallery/hexagon.svg', /image\/svg\+xml/],
  ];
  for (const [route, pattern] of assets) {
    const asset = await fetch(baseUrl + route);
    assert.equal(asset.status, 200, `${route} 应返回 200`);
    assert.match(asset.headers.get('content-type') || '', pattern, `${route} MIME 应正确`);
  }
});

test('/hexagon.html 与 /hexagon/ 均 301 到 /hexagon', async () => {
  for (const from of ['/hexagon.html', '/hexagon/']) {
    const res = await fetch(baseUrl + from, { redirect: 'manual' });
    assert.equal(res.status, 301, `${from} 应返回 301`);
    assert.equal(res.headers.get('location'), '/hexagon');
  }
});

test('新增 /hexagon 后既有页面路由全部仍可用', async () => {
  const routes = ['/', '/about', '/company', '/contact', '/sunny', '/helios', '/eclipse', '/gallery', '/hexagon'];
  for (const route of routes) {
    const res = await fetch(baseUrl + route);
    assert.equal(res.status, 200, `${route} 应返回 200`);
    assert.match(res.headers.get('content-type'), /text\/html/);
    const body = await res.text();
    assert.ok(body.includes('id="main"'), `${route} 应包含主内容区`);
  }
});
