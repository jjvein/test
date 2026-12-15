'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const PAGE = path.join(ROOT, 'aurora.html');

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

test('aurora.html 具备完整语义结构与站点导航', () => {
  const html = fs.readFileSync(PAGE, 'utf8');

  assert.match(html, /^<!DOCTYPE html>/i);
  assert.match(html, /<html lang="zh-CN"/);
  assert.match(html, /<meta charset="utf-8">/);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  assert.match(html, /<title>[^<]*极光 AURORA 流动光幕[^<]*<\/title>/);
  assert.match(html, /<meta name="description" content="[^"]+">/);
  assert.match(html, /<a class="skip-link" href="#main">/);
  assert.match(html, /<header class="site-header">/);
  assert.match(html, /<main id="main"/);
  assert.match(html, /<footer class="site-footer">/);

  const h1Count = (html.match(/<h1[\s>]/g) || []).length;
  assert.equal(h1Count, 1, '页面应只有一个 h1');
  assert.match(html, /<h1 id="aurora-title">极光 AURORA 流动光幕<\/h1>/);

  for (const href of ['./', 'about', 'company', 'gallery', 'contact']) {
    assert.ok(html.includes(`href="${href}"`), `导航应包含 ${href}`);
  }
  assert.match(html, /<a class="btn btn-small header-cta" href="contact">开始合作<\/a>/);
});

test('页面提供 WebGL 画布、降级提示与交互控件', () => {
  const html = read('aurora.html');

  assert.match(html, /<canvas id="aurora-canvas"[^>]*role="img"/);
  assert.match(html, /<div id="webgl-fallback"[^>]*hidden/);
  assert.match(html, /<noscript>/);
  assert.match(html, /id="speedRange"[^>]*type="range"/);
  assert.match(html, /id="intensityRange"[^>]*type="range"/);
  assert.match(html, /id="toggleTitle"[^>]*type="checkbox"/);
  assert.match(html, /id="replayBtn"[^>]*type="button">重播<\/button>/);
  assert.match(html, /<div id="aurora-title-overlay"/);
  assert.ok(html.includes('流速'), '应提供流速滑杆标签');
  assert.ok(html.includes('光强'), '应提供光强滑杆标签');
});

test('aurora.html 不内联样式或脚本，符合 CSP style-src/script-src self', () => {
  const html = read('aurora.html');
  assert.doesNotMatch(html, /\sstyle\s*=/, '不得使用内联 style 属性');
  assert.doesNotMatch(html, /<style[\s>]/i, '不得内联 <style> 标签');
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)/i, '不得内联脚本');
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i, '不得使用内联事件处理器');
});

test('页面引用的样式与脚本为存在的站内相对资源且无外链', () => {
  const html = read('aurora.html');
  assert.match(html, /<link rel="stylesheet" href="assets\/css\/styles\.css">/);
  assert.match(html, /<link rel="stylesheet" href="assets\/css\/aurora\.css">/);
  assert.match(html, /<script src="assets\/js\/main\.js" defer><\/script>/);
  assert.match(html, /<script src="assets\/js\/aurora\.js" defer><\/script>/);

  assert.doesNotMatch(html, /(?:src|href)="https?:\/\//, '不应引用外部资源');
  assert.doesNotMatch(html, /(?:href|src)="\//, '不得使用根绝对引用');
  assert.doesNotMatch(html, /data:image\//i, '不得内嵌 base64 图片');

  for (const match of html.matchAll(/(?:href|src)="(assets\/[^"#]+)"/g)) {
    assert.ok(fs.existsSync(path.join(ROOT, match[1])), `引用的 ${match[1]} 应存在`);
  }
});

test('画廊清单已收录 aurora 条目且字段、入口与缩略图齐备', () => {
  const manifest = JSON.parse(read('assets/data/gallery.json'));
  const entry = manifest.items.find((item) => item.id === 'aurora');
  assert.ok(entry, '清单应包含 id=aurora 的条目');
  assert.equal(entry.title, '极光 AURORA 流动光幕');
  assert.equal(entry.category, '着色器动画');
  assert.deepEqual(entry.tags, ['WebGL', '着色器', '极光', '交互']);
  assert.equal(entry.path, 'aurora.html');
  assert.equal(entry.thumbnail, 'assets/img/gallery/aurora.svg');
  assert.deepEqual(entry.tech, ['原生 WebGL', 'GLSL']);
  assert.ok(entry.summary.length > 0);
  assert.equal(manifest.items.filter((item) => item.id === 'aurora').length, 1, 'id 不应重复');
  assert.ok(fs.existsSync(path.join(ROOT, entry.path)), '入口页面应存在');
  assert.ok(fs.existsSync(path.join(ROOT, entry.thumbnail)), '缩略图应存在');
});

test('aurora.svg 为原创极光主题缩略图且不含外链', () => {
  const svg = read('assets/img/gallery/aurora.svg');
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 640 360" role="img"/);
  assert.match(svg, /aria-label="[^"]*极光[^"]*"/);
  assert.match(svg, /linearGradient/);
  assert.ok(svg.includes('极光') || svg.includes('AURORA'));
  assert.doesNotMatch(svg, /(?:href|src)="https?:\/\//i);
  assert.doesNotMatch(svg, /data:image\//i);
});

test('aurora.js 使用原生 WebGL 与噪声着色器且不引用第三方库', () => {
  const js = read('assets/js/aurora.js');
  assert.match(js, /getContext\('webgl2'/);
  assert.match(js, /getContext\('webgl'/);
  assert.doesNotMatch(js, /three(?:\.min)?\.js|from\s+['"]three/i);
  assert.match(js, /snoise/);
  assert.match(js, /fbm\(/);
  assert.match(js, /uniform float u_time/);
  assert.match(js, /uniform vec2 u_mouse/);
  assert.match(js, /uniform float u_intensity/);
  assert.match(js, /gl_FragColor/);
  assert.match(js, /prefers-reduced-motion/);
  assert.match(js, /matchMedia/);
  assert.match(js, /speedRange|intensityRange/);
  assert.match(js, /replayBtn/);
  assert.match(js, /toggleTitle/);
  assert.match(js, /webglcontextlost/);
  assert.match(js, /webgl-fallback/);
});

test('aurora.css 覆盖响应式、降级与焦点样式', () => {
  const css = read('assets/css/aurora.css');
  assert.match(css, /:focus-visible/);
  assert.match(css, /@media \(max-width: 767px\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /\.webgl-fallback/);
  assert.match(css, /\.aurora-title-overlay/);
  assert.match(css, /\.aurora-controls/);
});
