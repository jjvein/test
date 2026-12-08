'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server.js');

let server;
let baseUrl;

before(async () => {
  server = createServer({ dataDir: path.join(os.tmpdir(), 'chengyu-watch-server-test') });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('GET /watch 返回机械镂空腕表页', async () => {
  const res = await fetch(`${baseUrl}/watch`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  const body = await res.text();
  assert.ok(body.includes('镂空腕表'));
  assert.ok(body.includes('id="watch-dial"'));
  assert.ok(body.includes('id="watch-gears"'));
  assert.ok(body.includes('id="main"'));
  assert.ok(body.includes('</html>'));
});

test('/watch.html 与 /watch/ 均 301 到 /watch', async () => {
  for (const from of ['/watch.html', '/watch/']) {
    const res = await fetch(baseUrl + from, { redirect: 'manual' });
    assert.equal(res.status, 301, `${from} 应返回 301`);
    assert.equal(res.headers.get('location'), '/watch', `${from} 应重定向到 /watch`);
  }
});

test('腕表样式、脚本、核心模块与缩略图以正确 MIME 提供', async () => {
  const expectations = [
    ['/assets/css/watch.css', /text\/css/],
    ['/assets/js/watch.js', /javascript/],
    ['/assets/js/watch-core.mjs', /javascript/],
    ['/assets/img/gallery/watch.svg', /image\/svg\+xml/],
  ];
  for (const [route, pattern] of expectations) {
    const res = await fetch(baseUrl + route);
    assert.equal(res.status, 200, `${route} 应返回 200`);
    assert.match(res.headers.get('content-type') || '', pattern, `${route} MIME 应正确`);
  }
});

test('画廊清单包含可跳转的腕表条目', async () => {
  const res = await fetch(`${baseUrl}/assets/data/gallery.json`);
  assert.equal(res.status, 200);
  const data = await res.json();
  const entry = data.items.find((item) => item.id === 'watch');
  assert.ok(entry, '清单应包含 watch 条目');
  assert.equal(entry.path, 'watch.html');
  assert.equal(entry.category, '机械插画');
  assert.equal(entry.thumbnail, 'assets/img/gallery/watch.svg');

  const entryRes = await fetch(`${baseUrl}/${entry.path}`, { redirect: 'manual' });
  assert.equal(entryRes.status, 301, '清单入口应重定向到干净 URL');
  assert.equal(entryRes.headers.get('location'), '/watch');
});

test('新增腕表路由后既有页面路由全部仍可用', async () => {
  const routes = ['/', '/about', '/company', '/contact', '/sunny', '/helios', '/eclipse', '/gallery', '/watch'];
  for (const route of routes) {
    const res = await fetch(baseUrl + route);
    assert.equal(res.status, 200, `${route} 应返回 200`);
    assert.match(res.headers.get('content-type'), /text\/html/, `${route} 应返回 HTML`);
    const body = await res.text();
    assert.ok(body.includes('id="main"'), `${route} 应包含主内容区`);
  }
});
