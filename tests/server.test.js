'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server.js');

let server;
let baseUrl;

before(async () => {
  server = createServer({ dataDir: path.join(os.tmpdir(), 'chengyu-server-test') });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

function rawRequest(requestPath) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port: server.address().port, path: requestPath, method: 'GET' },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => resolve({ status: res.statusCode, body, headers: res.headers }));
      },
    );
    req.on('error', reject);
    req.end();
  });
}

const pages = [
  ['/', '澄屿科技'],
  ['/about', '关于我们'],
  ['/company', '公司介绍'],
  ['/contact', '联系我们'],
];

for (const [route, marker] of pages) {
  test(`GET ${route} 返回完整 HTML 页面`, async () => {
    const res = await fetch(baseUrl + route);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/html/);
    const body = await res.text();
    assert.ok(body.includes(marker), `页面应包含「${marker}」`);
    assert.ok(body.includes('</html>'));
    assert.ok(body.includes('id="main"'));
  });
}

test('未知路径返回 404 页面与 404 状态', async () => {
  const res = await fetch(`${baseUrl}/no-such-page`);
  assert.equal(res.status, 404);
  assert.match(res.headers.get('content-type'), /text\/html/);
  const body = await res.text();
  assert.ok(body.includes('页面未找到'));
  assert.ok(body.includes('not-found-code'));
});

test('干净 URL：.html 与尾斜杠均 301 到无后缀路径', async () => {
  const cases = [
    ['/index.html', '/'],
    ['/about.html', '/about'],
    ['/company.html', '/company'],
    ['/contact.html', '/contact'],
    ['/about/', '/about'],
    ['/company/', '/company'],
    ['/contact/', '/contact'],
  ];
  for (const [from, to] of cases) {
    const res = await fetch(baseUrl + from, { redirect: 'manual' });
    assert.equal(res.status, 301, `${from} 应返回 301`);
    assert.equal(res.headers.get('location'), to, `${from} 应重定向到 ${to}`);
  }
});

test('GET /healthz 返回 200 与健康 JSON', async () => {
  const res = await fetch(`${baseUrl}/healthz`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /application\/json/);
  const payload = await res.json();
  assert.equal(payload.status, 'ok');
  assert.equal(typeof payload.uptime, 'number');
});

test('所有响应携带安全头', async () => {
  for (const route of ['/', '/assets/css/styles.css', '/healthz']) {
    const res = await fetch(baseUrl + route);
    const csp = res.headers.get('content-security-policy') || '';
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.ok(res.headers.get('permissions-policy'));
  }
});

test('静态资源 MIME 与缓存策略正确', async () => {
  const expectations = [
    ['/assets/css/styles.css', /text\/css/],
    ['/assets/js/main.js', /javascript/],
    ['/assets/img/logo-mark.svg', /image\/svg\+xml/],
    ['/assets/img/favicon.svg', /image\/svg\+xml/],
  ];
  for (const [route, pattern] of expectations) {
    const res = await fetch(baseUrl + route);
    assert.equal(res.status, 200, `${route} 应返回 200`);
    assert.match(res.headers.get('content-type') || '', pattern);
    assert.match(res.headers.get('cache-control') || '', /immutable/);
  }

  const html = await fetch(`${baseUrl}/about`);
  assert.match(html.headers.get('cache-control') || '', /no-cache/);
});

test('ETag 命中时返回 304', async () => {
  const first = await fetch(`${baseUrl}/assets/css/styles.css`);
  const etag = first.headers.get('etag');
  assert.ok(etag);
  const second = await fetch(`${baseUrl}/assets/css/styles.css`, {
    headers: { 'If-None-Match': etag },
  });
  assert.equal(second.status, 304);
});

test('HEAD 请求返回响应头且无正文', async () => {
  const res = await fetch(`${baseUrl}/`, { method: 'HEAD' });
  assert.equal(res.status, 200);
  assert.equal(await res.text(), '');
});

test('不支持的方法返回 405 与 Allow 头', async () => {
  const res = await fetch(`${baseUrl}/about`, { method: 'POST' });
  assert.equal(res.status, 405);
  assert.equal(res.headers.get('allow'), 'GET, HEAD');
});

test('拒绝路径穿越与空字节，不泄露文件系统', async () => {
  const attempts = ['/assets/%2e%2e/%2e%2e/etc/passwd', '/assets//etc/passwd', '/assets/%00secret'];
  for (const attempt of attempts) {
    const result = await rawRequest(attempt);
    assert.ok([400, 404].includes(result.status), `${attempt} 应被拒绝，实际 ${result.status}`);
    assert.ok(!result.body.includes('root:'), `${attempt} 不应泄露系统文件`);
  }
});

test('favicon.ico 请求可正常返回图标', async () => {
  const res = await fetch(`${baseUrl}/favicon.ico`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /image\/svg\+xml/);
});
