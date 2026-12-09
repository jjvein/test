'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server.js');

const MANIFEST = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'assets/data/gallery.json'), 'utf8'),
);

let server;
let baseUrl;

before(async () => {
  server = createServer({ dataDir: path.join(os.tmpdir(), 'chengyu-minecraft-server-test') });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('GET /minecraft 返回 3D 世界页面且包含关键节点', async () => {
  const res = await fetch(`${baseUrl}/minecraft`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  const body = await res.text();
  assert.ok(body.includes('id="minecraft-canvas"'));
  assert.ok(body.includes('id="mc-hotbar"'));
  assert.ok(body.includes('assets/js/minecraft.js'));
  assert.ok(body.includes('assets/css/minecraft.css'));
  assert.ok(body.includes('</html>'));
});

test('/minecraft.html 与 /minecraft/ 均 301 到 /minecraft', async () => {
  for (const from of ['/minecraft.html', '/minecraft/']) {
    const res = await fetch(baseUrl + from, { redirect: 'manual' });
    assert.equal(res.status, 301, `${from} 应返回 301`);
    assert.equal(res.headers.get('location'), '/minecraft', `${from} 应重定向到 /minecraft`);
  }
});

test('minecraft 静态资源以正确 MIME 提供', async () => {
  const expectations = [
    ['/assets/js/minecraft.js', /javascript/],
    ['/assets/js/minecraft-core.mjs', /javascript/],
    ['/assets/css/minecraft.css', /text\/css/],
    ['/assets/img/gallery/minecraft.svg', /image\/svg\+xml/],
    ['/assets/vendor/three.module.js', /javascript/],
  ];
  for (const [route, pattern] of expectations) {
    const res = await fetch(baseUrl + route);
    assert.equal(res.status, 200, `${route} 应返回 200`);
    assert.match(res.headers.get('content-type') || '', pattern, `${route} MIME 应正确`);
  }
});

test('新增 minecraft 路由后既有页面路由全部仍可用', async () => {
  const routes = ['/', '/about', '/company', '/contact', '/sunny', '/helios', '/eclipse', '/gallery', '/minecraft'];
  for (const route of routes) {
    const res = await fetch(baseUrl + route);
    assert.equal(res.status, 200, `${route} 应返回 200`);
    assert.match(res.headers.get('content-type'), /text\/html/, `${route} 应返回 HTML`);
    const body = await res.text();
    assert.ok(body.includes('id="main"'), `${route} 应包含主内容区`);
  }
});

test('画廊清单包含 minecraft 条目且入口、缩略图可访问', async () => {
  const res = await fetch(`${baseUrl}/assets/data/gallery.json`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.items.length, MANIFEST.items.length);
  const entry = data.items.find((item) => item.id === 'minecraft');
  assert.ok(entry, '清单应包含 minecraft');
  assert.equal(entry.category, '3D 游戏');
  assert.equal(entry.path, 'minecraft.html');
  assert.equal(entry.thumbnail, 'assets/img/gallery/minecraft.svg');
  assert.ok(entry.tags.includes('体素'));

  for (const relative of [entry.path, entry.thumbnail]) {
    const asset = await fetch(`${baseUrl}/${relative}`);
    assert.equal(asset.status, 200, `${relative} 应可访问`);
  }
});

test('minecraft 页面沿用站点安全响应头', async () => {
  const res = await fetch(`${baseUrl}/minecraft`);
  const csp = res.headers.get('content-security-policy') || '';
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /script-src 'self'/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
});
