'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server.js');

let server;
let baseUrl;

before(async () => {
  server = createServer({ dataDir: path.join(os.tmpdir(), 'chengyu-aurora-server-test') });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('GET /aurora 返回极光流动光幕页且包含关键节点', async () => {
  const res = await fetch(`${baseUrl}/aurora`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  const body = await res.text();
  assert.ok(body.includes('id="aurora-canvas"'));
  assert.ok(body.includes('id="aurora-title"'));
  assert.ok(body.includes('assets/css/aurora.css'));
  assert.ok(body.includes('assets/js/aurora.js'));
  assert.ok(body.includes('</html>'));
});

test('/aurora.html 与 /aurora/ 均 301 到 /aurora', async () => {
  for (const from of ['/aurora.html', '/aurora/']) {
    const res = await fetch(baseUrl + from, { redirect: 'manual' });
    assert.equal(res.status, 301, `${from} 应返回 301`);
    assert.equal(res.headers.get('location'), '/aurora', `${from} 应重定向到 /aurora`);
  }
});

test('aurora 样式、脚本与缩略图以正确 MIME 提供', async () => {
  const expectations = [
    ['/assets/css/aurora.css', /text\/css/],
    ['/assets/js/aurora.js', /javascript/],
    ['/assets/img/gallery/aurora.svg', /image\/svg\+xml/],
  ];
  for (const [route, pattern] of expectations) {
    const res = await fetch(baseUrl + route);
    assert.equal(res.status, 200, `${route} 应返回 200`);
    assert.match(res.headers.get('content-type') || '', pattern, `${route} MIME 应正确`);
  }
});

test('画廊清单包含 aurora 条目且入口、缩略图可访问', async () => {
  const res = await fetch(`${baseUrl}/assets/data/gallery.json`);
  assert.equal(res.status, 200);
  const data = await res.json();
  const entry = data.items.find((item) => item.id === 'aurora');
  assert.ok(entry, '清单应包含 aurora');
  assert.equal(entry.title, '极光 AURORA 流动光幕');
  assert.equal(entry.category, '着色器动画');
  assert.equal(entry.path, 'aurora.html');
  assert.equal(entry.thumbnail, 'assets/img/gallery/aurora.svg');
  assert.ok(entry.tags.includes('WebGL'));

  for (const relative of [entry.path, entry.thumbnail]) {
    const asset = await fetch(`${baseUrl}/${relative}`);
    assert.equal(asset.status, 200, `${relative} 应可访问`);
  }
});

test('新增 aurora 路由后既有页面路由全部仍可用', async () => {
  const routes = [
    '/',
    '/about',
    '/company',
    '/contact',
    '/sunny',
    '/helios',
    '/eclipse',
    '/gallery',
    '/watch',
    '/pelican',
    '/hexagon',
    '/minecraft',
    '/octopus',
    '/astra',
    '/aurora',
  ];
  for (const route of routes) {
    const res = await fetch(baseUrl + route);
    assert.equal(res.status, 200, `${route} 应返回 200`);
    assert.match(res.headers.get('content-type'), /text\/html/, `${route} 应返回 HTML`);
    const body = await res.text();
    assert.ok(body.includes('id="main"'), `${route} 应包含主内容区`);
  }
});

test('aurora 页面沿用站点安全响应头', async () => {
  const res = await fetch(`${baseUrl}/aurora`);
  const csp = res.headers.get('content-security-policy') || '';
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /script-src 'self'/);
  assert.match(csp, /style-src 'self'/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
});
