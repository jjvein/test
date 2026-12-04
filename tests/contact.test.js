'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server.js');

const VALID = {
  name: '林澄',
  email: 'lin.cheng@example.com',
  company: '澄屿测试',
  message: '我们希望重新设计品牌官网，并补充在线咨询能力。',
};

async function startServer(options = {}) {
  const dataDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'chengyu-contact-'));
  const server = createServer({ dataDir, ...options });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  return {
    baseUrl,
    dataDir,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      await fsp.rm(dataDir, { recursive: true, force: true });
    },
  };
}

function post(baseUrl, { json, raw, contentType = 'application/json' } = {}) {
  return fetch(`${baseUrl}/api/contact`, {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    body: raw !== undefined ? raw : JSON.stringify(json),
  });
}

async function readLines(dataDir) {
  const file = path.join(dataDir, 'inquiries.jsonl');
  let content;
  try {
    content = await fsp.readFile(file, 'utf8');
  } catch {
    return [];
  }
  return content.split('\n').filter((line) => line.trim() !== '');
}

test('合法提交返回 201 并追加写入 JSONL', async () => {
  const ctx = await startServer();
  try {
    const res = await post(ctx.baseUrl, { json: VALID });
    assert.equal(res.status, 201);
    const payload = await res.json();
    assert.equal(payload.ok, true);

    const lines = await readLines(ctx.dataDir);
    assert.equal(lines.length, 1);
    const record = JSON.parse(lines[0]);
    assert.equal(record.name, VALID.name);
    assert.equal(record.email, VALID.email);
    assert.equal(record.company, VALID.company);
    assert.equal(record.message, VALID.message);
    assert.ok(!Number.isNaN(Date.parse(record.ts)));
  } finally {
    await ctx.close();
  }
});

test('缺少姓名字段返回 400 与字段错误', async () => {
  const ctx = await startServer();
  try {
    const res = await post(ctx.baseUrl, {
      json: { email: VALID.email, message: VALID.message },
    });
    assert.equal(res.status, 400);
    const payload = await res.json();
    assert.equal(payload.ok, false);
    assert.ok(payload.errors.name);
    assert.equal((await readLines(ctx.dataDir)).length, 0);
  } finally {
    await ctx.close();
  }
});

test('非法邮箱与过短留言返回对应字段错误', async () => {
  const ctx = await startServer();
  try {
    const res = await post(ctx.baseUrl, {
      json: { name: '林澄', email: 'not-an-email', message: '太短' },
    });
    assert.equal(res.status, 400);
    const payload = await res.json();
    assert.ok(payload.errors.email);
    assert.ok(payload.errors.message);
    assert.equal((await readLines(ctx.dataDir)).length, 0);
  } finally {
    await ctx.close();
  }
});

test('公司名称超长被拒绝', async () => {
  const ctx = await startServer();
  try {
    const res = await post(ctx.baseUrl, {
      json: { ...VALID, company: 'x'.repeat(101) },
    });
    assert.equal(res.status, 400);
    const payload = await res.json();
    assert.ok(payload.errors.company);
  } finally {
    await ctx.close();
  }
});

test('超出体积上限的请求返回 413', async () => {
  const ctx = await startServer({ maxBodyBytes: 4096 });
  try {
    const res = await post(ctx.baseUrl, {
      json: { ...VALID, message: 'x'.repeat(8192) },
    });
    assert.equal(res.status, 413);
    const payload = await res.json();
    assert.equal(payload.error, 'payload_too_large');
    assert.equal((await readLines(ctx.dataDir)).length, 0);
  } finally {
    await ctx.close();
  }
});

test('非 JSON 内容类型返回 415', async () => {
  const ctx = await startServer();
  try {
    const res = await post(ctx.baseUrl, { raw: 'name=test', contentType: 'text/plain' });
    assert.equal(res.status, 415);
    const payload = await res.json();
    assert.equal(payload.error, 'unsupported_media_type');
  } finally {
    await ctx.close();
  }
});

test('非法 JSON 与数组载荷返回 400', async () => {
  const ctx = await startServer();
  try {
    const broken = await post(ctx.baseUrl, { raw: '{oops' });
    assert.equal(broken.status, 400);
    assert.equal((await broken.json()).error, 'invalid_json');

    const array = await post(ctx.baseUrl, { json: [] });
    assert.equal(array.status, 400);
    assert.equal((await array.json()).error, 'invalid_payload');
  } finally {
    await ctx.close();
  }
});

test('超过频率限制的请求返回 429 且只保存成功记录', async () => {
  const ctx = await startServer({ rateLimitMax: 3, rateLimitWindowMs: 60_000 });
  try {
    for (let index = 0; index < 3; index += 1) {
      const res = await post(ctx.baseUrl, { json: { ...VALID, name: `访客${index}` } });
      assert.equal(res.status, 201, `第 ${index + 1} 次提交应成功`);
    }

    const limited = await post(ctx.baseUrl, { json: VALID });
    assert.equal(limited.status, 429);
    const payload = await limited.json();
    assert.equal(payload.error, 'too_many_requests');
    assert.ok(limited.headers.get('retry-after'));

    assert.equal((await readLines(ctx.dataDir)).length, 3);
  } finally {
    await ctx.close();
  }
});

test('可选公司字段为空时也可提交', async () => {
  const ctx = await startServer();
  try {
    const res = await post(ctx.baseUrl, {
      json: { name: '林澄', email: 'lin.cheng@example.com', message: '这是一条不带公司名称的有效留言。' },
    });
    assert.equal(res.status, 201);
    const record = JSON.parse((await readLines(ctx.dataDir))[0]);
    assert.equal(record.company, '');
  } finally {
    await ctx.close();
  }
});
