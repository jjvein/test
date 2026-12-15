'use strict';

const http = require('node:http');
const fsp = require('node:fs/promises');
const path = require('node:path');

const ROOT = __dirname;

const PAGE_ROUTES = new Map([
  ['/', 'index.html'],
  ['/about', 'about.html'],
  ['/company', 'company.html'],
  ['/contact', 'contact.html'],
  ['/sunny', 'sunny.html'],
  ['/helios', 'helios.html'],
  ['/eclipse', 'eclipse.html'],
  ['/gallery', 'gallery.html'],
  ['/watch', 'watch.html'],
  ['/pelican', 'pelican.html'],
  ['/hexagon', 'hexagon.html'],
  ['/minecraft', 'minecraft.html'],
  ['/octopus', 'octopus.html'],
  ['/astra', 'astra.html'],
  ['/aurora', 'aurora.html'],
]);

const HTML_REDIRECTS = new Map([
  ['/index.html', '/'],
  ['/about.html', '/about'],
  ['/company.html', '/company'],
  ['/contact.html', '/contact'],
  ['/sunny.html', '/sunny'],
  ['/helios.html', '/helios'],
  ['/eclipse.html', '/eclipse'],
  ['/gallery.html', '/gallery'],
  ['/watch.html', '/watch'],
  ['/pelican.html', '/pelican'],
  ['/hexagon.html', '/hexagon'],
  ['/minecraft.html', '/minecraft'],
  ['/octopus.html', '/octopus'],
  ['/astra.html', '/astra'],
  ['/aurora.html', '/aurora'],
]);

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
});

const SECURITY_HEADERS = Object.freeze({
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
});

const DEFAULT_MAX_BODY_BYTES = 32 * 1024;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function readPositiveIntegerEnv(name, fallback) {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function createServer(options = {}) {
  const config = {
    root: options.root || ROOT,
    dataDir: options.dataDir || process.env.DATA_DIR || path.join(ROOT, 'data'),
    maxBodyBytes: options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES,
    rateLimitMax: options.rateLimitMax ?? readPositiveIntegerEnv('RATE_LIMIT_MAX', 5),
    rateLimitWindowMs: options.rateLimitWindowMs ?? readPositiveIntegerEnv('RATE_LIMIT_WINDOW_MS', 10 * 60 * 1000),
    now: options.now || (() => Date.now()),
  };

  const rateBuckets = new Map();
  const server = http.createServer((req, res) => {
    handleRequest(req, res, config, rateBuckets).catch((error) => {
      console.error('[server] unhandled error:', error && error.message);
      if (res.headersSent) {
        res.destroy();
        return;
      }
      sendJson(res, 500, { ok: false, error: 'internal_error' });
    });
  });

  server.config = config;
  return server;
}

async function handleRequest(req, res, config, rateBuckets) {
  applySecurityHeaders(res);

  let pathname;
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    pathname = decodeURIComponent(url.pathname);
  } catch {
    sendJson(res, 400, { ok: false, error: 'bad_request' });
    return;
  }

  if (pathname.includes('\0')) {
    sendJson(res, 400, { ok: false, error: 'bad_request' });
    return;
  }

  if (req.method === 'POST' && pathname === '/api/contact') {
    await handleContact(req, res, config, rateBuckets);
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
    return;
  }

  await handleGet(req, res, pathname, config);
}

async function handleGet(req, res, pathname, config) {
  if (pathname === '/healthz') {
    sendJson(res, 200, { status: 'ok', uptime: Math.round(process.uptime()) });
    return;
  }

  if (HTML_REDIRECTS.has(pathname)) {
    redirect(res, 301, HTML_REDIRECTS.get(pathname));
    return;
  }

  if (pathname.length > 1 && pathname.endsWith('/')) {
    const trimmed = pathname.replace(/\/+$/, '');
    if (trimmed && PAGE_ROUTES.has(trimmed)) {
      redirect(res, 301, trimmed);
      return;
    }
  }

  if (PAGE_ROUTES.has(pathname)) {
    const served = await serveFile(req, res, path.join(config.root, PAGE_ROUTES.get(pathname)));
    if (!served) await sendNotFound(res, config);
    return;
  }

  if (pathname === '/favicon.ico') {
    const served = await serveFile(req, res, path.join(config.root, 'assets/img/favicon.svg'), {
      immutable: true,
    });
    if (!served) await sendNotFound(res, config);
    return;
  }

  if (pathname.startsWith('/assets/')) {
    const relative = pathname.slice('/assets/'.length);
    const assetsRoot = path.resolve(config.root, 'assets') + path.sep;
    const target = path.resolve(config.root, 'assets', relative);
    if (!target.startsWith(assetsRoot)) {
      sendJson(res, 400, { ok: false, error: 'bad_path' });
      return;
    }
    // 画廊清单需要随新增条目及时生效，不能沿用 assets 的 immutable 长缓存。
    const immutable = pathname !== '/assets/data/gallery.json';
    const served = await serveFile(req, res, target, { immutable });
    if (!served) await sendNotFound(res, config);
    return;
  }

  await sendNotFound(res, config);
}

async function handleContact(req, res, config, rateBuckets) {
  const contentType = String(req.headers['content-type'] || '')
    .split(';')[0]
    .trim()
    .toLowerCase();

  if (contentType !== 'application/json') {
    drain(req);
    sendJson(res, 415, {
      ok: false,
      error: 'unsupported_media_type',
      message: '请求必须使用 application/json',
    });
    return;
  }

  const clientKey = req.socket.remoteAddress || 'unknown';
  const now = config.now();
  if (!consumeRateLimit(rateBuckets, clientKey, now, config)) {
    drain(req);
    sendJson(
      res,
      429,
      { ok: false, error: 'too_many_requests', message: '请求过于频繁，请稍后再试' },
      { 'Retry-After': String(Math.ceil(config.rateLimitWindowMs / 1000)) },
    );
    return;
  }

  let rawBody;
  try {
    rawBody = await readBody(req, config.maxBodyBytes);
  } catch (error) {
    if (error && error.code === 'BODY_TOO_LARGE') {
      sendJson(res, 413, {
        ok: false,
        error: 'payload_too_large',
        message: `请求体不得超过 ${config.maxBodyBytes} 字节`,
      });
      return;
    }
    sendJson(res, 400, { ok: false, error: 'bad_request' });
    return;
  }

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    sendJson(res, 400, { ok: false, error: 'invalid_json', message: '请求体必须是合法 JSON' });
    return;
  }

  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    sendJson(res, 400, { ok: false, error: 'invalid_payload', message: '请求体必须是 JSON 对象' });
    return;
  }

  const { values, errors } = validateInquiry(payload);
  if (Object.keys(errors).length > 0) {
    sendJson(res, 400, { ok: false, error: 'validation_failed', errors });
    return;
  }

  const record = {
    ts: new Date(now).toISOString(),
    name: values.name,
    email: values.email,
    company: values.company,
    message: values.message,
  };

  try {
    await fsp.mkdir(config.dataDir, { recursive: true });
    await fsp.appendFile(
      path.join(config.dataDir, 'inquiries.jsonl'),
      `${JSON.stringify(record)}\n`,
      'utf8',
    );
  } catch (error) {
    console.error('[server] failed to persist inquiry:', error && error.message);
    sendJson(res, 500, {
      ok: false,
      error: 'storage_error',
      message: '留言暂时无法保存，请稍后再试',
    });
    return;
  }

  sendJson(res, 201, { ok: true, message: '留言已收到，我们会尽快与您联系。' });
}

function validateInquiry(payload) {
  const errors = {};
  const values = { name: '', email: '', company: '', message: '' };

  const name = typeof payload.name === 'string' ? payload.name.trim() : '';
  if (!name) {
    errors.name = '请填写您的姓名';
  } else if (name.length > 80) {
    errors.name = '姓名不能超过 80 个字符';
  } else {
    values.name = name;
  }

  const email = typeof payload.email === 'string' ? payload.email.trim() : '';
  if (!email) {
    errors.email = '请填写邮箱地址';
  } else if (email.length > 200 || !EMAIL_PATTERN.test(email)) {
    errors.email = '邮箱格式不正确';
  } else {
    values.email = email;
  }

  if (payload.company !== undefined && payload.company !== null) {
    if (typeof payload.company !== 'string') {
      errors.company = '公司名称格式不正确';
    } else {
      const company = payload.company.trim();
      if (company.length > 100) {
        errors.company = '公司名称不能超过 100 个字符';
      } else {
        values.company = company;
      }
    }
  }

  const message = typeof payload.message === 'string' ? payload.message.trim() : '';
  if (!message) {
    errors.message = '请填写留言内容';
  } else if (message.length < 10) {
    errors.message = '留言内容至少 10 个字符';
  } else if (message.length > 5000) {
    errors.message = '留言内容不能超过 5000 个字符';
  } else {
    values.message = message;
  }

  return { values, errors };
}

function consumeRateLimit(buckets, key, now, config) {
  let timestamps = buckets.get(key);
  if (!timestamps) {
    timestamps = [];
    buckets.set(key, timestamps);
  }

  while (timestamps.length > 0 && now - timestamps[0] >= config.rateLimitWindowMs) {
    timestamps.shift();
  }

  if (timestamps.length >= config.rateLimitMax) {
    return false;
  }

  timestamps.push(now);

  if (buckets.size > 2000) {
    for (const [bucketKey, bucket] of buckets) {
      if (bucket.length === 0 || now - bucket[bucket.length - 1] >= config.rateLimitWindowMs) {
        buckets.delete(bucketKey);
      }
    }
  }

  return true;
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > limit) {
        settled = true;
        reject(Object.assign(new Error('body too large'), { code: 'BODY_TOO_LARGE' }));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks).toString('utf8'));
    });

    req.on('error', (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    });
  });
}

function drain(req) {
  req.resume();
}

function applySecurityHeaders(res) {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    res.setHeader(name, value);
  }
}

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

function redirect(res, status, location) {
  res.writeHead(status, {
    Location: location,
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': 0,
    'Cache-Control': 'no-cache',
  });
  res.end();
}

async function sendNotFound(res, config) {
  let body = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>404</title><h1>404</h1></html>';
  try {
    body = await fsp.readFile(path.join(config.root, '404.html'), 'utf8');
  } catch {
    // fall back to the minimal body above
  }
  res.writeHead(404, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-cache',
  });
  res.end(body);
}

async function serveFile(req, res, filePath, { immutable = false } = {}) {
  let stats;
  try {
    stats = await fsp.stat(filePath);
  } catch {
    return false;
  }
  if (!stats.isFile()) return false;

  const etag = `W/"${stats.size.toString(16)}-${Math.floor(stats.mtimeMs).toString(16)}"`;
  const headers = {
    'Content-Type': MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    ETag: etag,
    'Last-Modified': stats.mtime.toUTCString(),
  };

  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    res.end();
    return true;
  }

  if (req.method === 'HEAD') {
    res.writeHead(200, { ...headers, 'Content-Length': stats.size });
    res.end();
    return true;
  }

  const data = await fsp.readFile(filePath);
  res.writeHead(200, { ...headers, 'Content-Length': data.length });
  res.end(data);
  return true;
}

if (require.main === module) {
  const server = createServer();
  const host = process.env.HOST || '127.0.0.1';
  const port = Number.parseInt(process.env.PORT || '3000', 10);

  server.listen(port, host, () => {
    const address = server.address();
    console.log(`CHENGYU site listening on http://${address.address}:${address.port}`);
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 5000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { createServer, validateInquiry, MIME_TYPES };
