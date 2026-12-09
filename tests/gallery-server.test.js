'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server.js');

const ROOT = path.join(__dirname, '..');
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/gallery.json'), 'utf8'));
const ITEM_COUNT = MANIFEST.items.length;

let server;
let baseUrl;

before(async () => {
  server = createServer({ dataDir: path.join(os.tmpdir(), 'chengyu-gallery-server-test') });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('GET /gallery 返回数据驱动画廊页', async () => {
  const res = await fetch(`${baseUrl}/gallery`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  const body = await res.text();
  assert.ok(body.includes('效果画廊'));
  assert.ok(body.includes('id="gallery-grid"'));
  assert.ok(body.includes('id="gallery-filters"'));
  assert.ok(body.includes('assets/js/gallery.js'));
  assert.ok(body.includes('assets/css/gallery.css'));
  assert.ok(body.includes('</html>'));
});

test('/gallery.html 与 /gallery/ 均 301 到 /gallery', async () => {
  for (const from of ['/gallery.html', '/gallery/']) {
    const res = await fetch(baseUrl + from, { redirect: 'manual' });
    assert.equal(res.status, 301, `${from} 应返回 301`);
    assert.equal(res.headers.get('location'), '/gallery', `${from} 应重定向到 /gallery`);
  }
});

test('画廊清单以 JSON 且 no-cache 提供，便于追加条目后即时生效', async () => {
  const res = await fetch(`${baseUrl}/assets/data/gallery.json`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /application\/json/);
  assert.match(res.headers.get('cache-control') || '', /no-cache/);
  const data = await res.json();
  assert.equal(data.items.length, ITEM_COUNT);
  assert.equal(data.items[0].id, 'brand-site');
  assert.ok(data.items.some((item) => item.id === 'pelican'), '清单应包含鹈鹕插画条目');
  assert.ok(data.items.some((item) => item.id === 'octopus-drummer'), '清单应包含章鱼鼓手条目');
});

test('画廊脚本、样式与缩略图以正确 MIME 提供', async () => {
  const expectations = [
    ['/assets/js/gallery.js', /javascript/],
    ['/assets/js/gallery-core.mjs', /javascript/],
    ['/assets/css/gallery.css', /text\/css/],
    ['/assets/img/gallery/brand-site.svg', /image\/svg\+xml/],
    ['/assets/img/gallery/helios.svg', /image\/svg\+xml/],
    ['/assets/img/gallery/sunny.svg', /image\/svg\+xml/],
    ['/assets/img/gallery/eclipse.svg', /image\/svg\+xml/],
    ['/assets/img/gallery/octopus.svg', /image\/svg\+xml/],
  ];
  for (const [route, pattern] of expectations) {
    const res = await fetch(baseUrl + route);
    assert.equal(res.status, 200, `${route} 应返回 200`);
    assert.match(res.headers.get('content-type') || '', pattern, `${route} MIME 应正确`);
  }
});

test('新增画廊路由后既有页面路由全部仍可用', async () => {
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
  ];
  for (const route of routes) {
    const res = await fetch(baseUrl + route);
    assert.equal(res.status, 200, `${route} 应返回 200`);
    assert.match(res.headers.get('content-type'), /text\/html/, `${route} 应返回 HTML`);
    const body = await res.text();
    assert.ok(body.includes('id="main"'), `${route} 应包含主内容区`);
  }
});
