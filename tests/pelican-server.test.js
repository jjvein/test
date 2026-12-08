'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server.js');

let server;
let baseUrl;

before(async () => {
  server = createServer({ dataDir: path.join(os.tmpdir(), 'chengyu-pelican-server-test') });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('GET /pelican 返回鹈鹕插画页', async () => {
  const res = await fetch(`${baseUrl}/pelican`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  const body = await res.text();
  assert.ok(body.includes('鹈鹕骑自行车'));
  assert.ok(body.includes('class="pelican-art"'));
  assert.ok(body.includes('id="main"'));
  assert.ok(body.includes('</html>'));
});

test('/pelican.html 与 /pelican/ 均 301 到 /pelican', async () => {
  for (const from of ['/pelican.html', '/pelican/']) {
    const res = await fetch(baseUrl + from, { redirect: 'manual' });
    assert.equal(res.status, 301, `${from} 应返回 301`);
    assert.equal(res.headers.get('location'), '/pelican', `${from} 应重定向到 /pelican`);
  }
});

test('鹈鹕页面样式与缩略图以正确 MIME 提供', async () => {
  const expectations = [
    ['/assets/css/pelican.css', /text\/css/],
    ['/assets/img/gallery/pelican.svg', /image\/svg\+xml/],
  ];
  for (const [route, pattern] of expectations) {
    const res = await fetch(baseUrl + route);
    assert.equal(res.status, 200, `${route} 应返回 200`);
    assert.match(res.headers.get('content-type') || '', pattern, `${route} MIME 应正确`);
  }
});

test('画廊清单经服务端可见鹈鹕条目', async () => {
  const res = await fetch(`${baseUrl}/assets/data/gallery.json`);
  assert.equal(res.status, 200);
  const data = await res.json();
  const entry = data.items.find((item) => item.id === 'pelican');
  assert.ok(entry, '清单应包含 pelican 条目');
  assert.equal(entry.path, 'pelican.html');
});

test('新增 /pelican 路由后既有全部页面路由仍可用', async () => {
  const routes = ['/', '/about', '/company', '/contact', '/sunny', '/helios', '/eclipse', '/gallery', '/watch'];
  for (const route of routes) {
    const res = await fetch(baseUrl + route);
    assert.equal(res.status, 200, `${route} 应返回 200`);
    assert.match(res.headers.get('content-type'), /text\/html/, `${route} 应返回 HTML`);
    const body = await res.text();
    assert.ok(body.includes('id="main"'), `${route} 应包含主内容区`);
  }
});
