'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const PAGE = path.join(ROOT, 'pelican.html');

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

test('pelican.html 具备完整语义结构与站点导航', () => {
  const html = fs.readFileSync(PAGE, 'utf8');

  assert.match(html, /^<!DOCTYPE html>/i);
  assert.match(html, /<html lang="zh-CN"/);
  assert.match(html, /<a class="skip-link" href="#main">/);
  assert.match(html, /<header class="site-header">/);
  assert.match(html, /<main id="main"/);
  assert.match(html, /<footer class="site-footer">/);
  assert.match(html, /<meta name="description" content="[^"]+">/);
  assert.match(html, /<title>[^<]*鹈鹕骑自行车[^<]*<\/title>/);

  const h1Count = (html.match(/<h1[\s>]/g) || []).length;
  assert.equal(h1Count, 1, 'pelican.html 应只有一个 h1');
  assert.match(html, /<h1 id="pelican-title">鹈鹕骑自行车<\/h1>/);

  for (const href of ['./', 'about', 'company', 'gallery', 'contact']) {
    assert.ok(html.includes(`href="${href}"`), `导航应包含 ${href}`);
  }
});

test('页面内联鹈鹕骑自行车 SVG，具备可访问描述与关键结构', () => {
  const html = read('pelican.html');

  assert.match(html, /<svg class="pelican-art"[^>]*viewBox="0 0 640 460"[^>]*role="img"/);
  assert.match(html, /aria-labelledby="pelican-art-title pelican-art-desc"/);
  assert.match(html, /<title id="pelican-art-title">[^<]*鹈鹕[^<]*<\/title>/);
  assert.match(html, /<desc id="pelican-art-desc">[^<]+<\/desc>/);

  // 自行车：两个车轮（circle r="74"）
  const wheelCount = (html.match(/<circle cx="(?:214|440)" cy="330" r="74"/g) || []).length;
  assert.equal(wheelCount, 2, '应有两个车轮');
  // 辐条
  assert.match(html, /<line x1="214" y1="266" x2="214" y2="394"\/>/, '应有车轮辐条');
  // 车架 / 车把 / 曲柄踏板 / 链条
  assert.ok(html.includes('stroke="#2b2f27"'), '应有深色车架');
  assert.ok(html.includes('q26 -12 56 6'), '应有车把曲线');
  assert.ok(/<rect x="356" y="368"[^>]*>/.test(html), '应有踏板');
  assert.ok(html.includes('stroke="#4a4f44"'), '应有链条/牙盘');

  // 鹈鹕特征：身体、长喙、喉囊、翅膀、蹼足
  assert.match(html, /<ellipse cx="272" cy="204"[^>]*fill="url\(#p-body\)"/, '应有鹈鹕身体');
  assert.match(html, /fill="url\(#p-pouch\)"/, '应有喉囊');
  assert.ok(html.includes('fill="#f4b041"'), '应有橙色长喙');
  assert.ok(html.includes('fill="#f4a838"'), '应有蹼足');
});

test('pelican.html 不内联样式或脚本，符合 CSP style-src/script-src self', () => {
  const html = read('pelican.html');
  assert.doesNotMatch(html, /\sstyle\s*=/, '不得使用内联 style 属性');
  assert.doesNotMatch(html, /<style[\s>]/i, '不得内联 <style> 标签');
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)/i, '不得内联脚本');
});

test('页面引用的样式与脚本为存在的站内相对资源且无外链', () => {
  const html = read('pelican.html');
  assert.match(html, /<link rel="stylesheet" href="assets\/css\/styles\.css">/);
  assert.match(html, /<link rel="stylesheet" href="assets\/css\/pelican\.css">/);
  assert.match(html, /<script src="assets\/js\/main\.js" defer><\/script>/);

  assert.doesNotMatch(html, /(?:src|href)="https?:\/\//, '不应引用外部资源');
  assert.doesNotMatch(html, /(?:href|src)="\//, '不得使用根绝对引用');

  for (const match of html.matchAll(/(?:href|src)="(assets\/[^"#]+)"/g)) {
    assert.ok(fs.existsSync(path.join(ROOT, match[1])), `引用的 ${match[1]} 应存在`);
  }
});

test('画廊清单已收录鹈鹕条目且指向 pelican.html 与缩略图', () => {
  const manifest = JSON.parse(read('assets/data/gallery.json'));
  const entry = manifest.items.find((item) => item.id === 'pelican');
  assert.ok(entry, '清单应包含 id=pelican 的条目');
  assert.equal(entry.title, '鹈鹕骑自行车');
  assert.equal(entry.category, 'SVG 插画');
  assert.equal(entry.path, 'pelican.html');
  assert.equal(entry.thumbnail, 'assets/img/gallery/pelican.svg');
  assert.ok(entry.summary.length > 0);
  assert.ok(Array.isArray(entry.tags) && entry.tags.includes('SVG'));
  assert.ok(fs.existsSync(path.join(ROOT, entry.path)), '入口页面应存在');
  assert.ok(fs.existsSync(path.join(ROOT, entry.thumbnail)), '缩略图应存在');
});
