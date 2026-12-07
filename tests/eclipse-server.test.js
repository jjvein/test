'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server.js');

let server;
let baseUrl;

before(async () => {
  server = createServer({ dataDir: path.join(os.tmpdir(), 'chengyu-eclipse-server-test') });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('GET /eclipse 返回蚀象仪页面', async () => {
  const res = await fetch(`${baseUrl}/eclipse`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  const body = await res.text();
  assert.ok(body.includes('ECLIPSARIUM'));
  assert.ok(body.includes('id="eclipse-canvas"'));
  assert.ok(body.includes('assets/js/eclipse.js'));
  assert.ok(body.includes('</html>'));
});

test('蚀象仪的 .html 与尾斜杠地址 301 到干净路径', async () => {
  const cases = [
    ['/eclipse.html', '/eclipse'],
    ['/eclipse/', '/eclipse'],
  ];
  for (const [from, to] of cases) {
    const res = await fetch(baseUrl + from, { redirect: 'manual' });
    assert.equal(res.status, 301, `${from} 应返回 301`);
    assert.equal(res.headers.get('location'), to, `${from} 应重定向到 ${to}`);
  }
});

test('蚀象仪脚本与样式以正确 MIME 与不可变缓存提供', async () => {
  const expectations = [
    ['/assets/js/eclipse.js', /javascript/],
    ['/assets/js/eclipse-core.mjs', /javascript/],
    ['/assets/vendor/three.module.js', /javascript/],
    ['/assets/vendor/OrbitControls.js', /javascript/],
    ['/assets/css/eclipse.css', /text\/css/],
  ];
  for (const [route, pattern] of expectations) {
    const res = await fetch(baseUrl + route);
    assert.equal(res.status, 200, `${route} 应返回 200`);
    assert.match(res.headers.get('content-type') || '', pattern, `${route} MIME 应正确`);
    assert.match(res.headers.get('cache-control') || '', /immutable/, `${route} 应使用不可变缓存`);
  }
});

test('蚀象仪页面响应携带防内联与同源 CSP', async () => {
  const res = await fetch(`${baseUrl}/eclipse`);
  const csp = res.headers.get('content-security-policy') || '';
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /script-src 'self'/);
  assert.match(csp, /style-src 'self'/);
  assert.doesNotMatch(csp, /'unsafe-inline'/);
  assert.doesNotMatch(csp, /'unsafe-eval'/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
});

test('assets 目录仍拒绝路径穿越', async () => {
  const res = await fetch(`${baseUrl}/assets/..%2fserver.js`, { redirect: 'manual' });
  assert.ok([400, 404].includes(res.status), `穿越请求应被拒绝，实际 ${res.status}`);
  const body = await res.text();
  assert.ok(!body.includes('createServer'), '不得泄露服务器源码');
});
