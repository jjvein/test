'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

test('watch.html 具备完整语义结构与站点导航', () => {
  const html = read('watch.html');

  assert.match(html, /^<!DOCTYPE html>/i);
  assert.match(html, /<html lang="zh-CN"/);
  assert.match(html, /<a class="skip-link" href="#main">/);
  assert.match(html, /<header class="site-header">/);
  assert.match(html, /<main id="main">/);
  assert.match(html, /<footer class="site-footer">/);
  assert.match(html, /<nav class="site-nav" aria-label="主导航">/);
  assert.match(html, /<link rel="stylesheet" href="assets\/css\/styles\.css">/);
  assert.match(html, /<link rel="stylesheet" href="assets\/css\/watch\.css">/);
  assert.match(html, /<script src="assets\/js\/main\.js" defer><\/script>/);
  assert.match(html, /<meta name="description" content="[^"]+">/);
  assert.match(html, /<title>[^<]*镂空腕表[^<]*<\/title>/);

  const h1Count = (html.match(/<h1[\s>]/g) || []).length;
  assert.equal(h1Count, 1, 'watch.html 应只有一个 h1');

  for (const href of ['./', 'about', 'company', 'gallery', 'contact']) {
    assert.ok(html.includes(`href="${href}"`), `导航应包含 ${href}`);
  }
});

test('watch.html 内联 SVG 腕表具备可访问描述与渲染钩子', () => {
  const html = read('watch.html');

  assert.match(html, /<svg id="watch-dial"[^>]*viewBox="0 0 800 1040"[^>]*role="img"/);
  assert.match(html, /aria-labelledby="watch-art-title watch-art-desc"/);
  assert.match(html, /<title id="watch-art-title">[^<]*镂空腕表[^<]*<\/title>/);
  assert.match(html, /<desc id="watch-art-desc">[^<]+<\/desc>/);

  for (const id of [
    'watch-case',
    'watch-ticks',
    'watch-gears',
    'watch-jewels',
    'watch-hands',
    'watch-hub',
  ]) {
    assert.ok(html.includes(`id="${id}"`), `应包含 SVG 图层 ${id}`);
  }

  for (const hand of ['hour', 'minute', 'second']) {
    assert.ok(html.includes(`data-hand="${hand}"`), `应包含 ${hand} 指针`);
  }

  assert.match(html, /<time id="watch-clock"[^>]*aria-live="polite"/);
  assert.match(html, /<noscript>/);
  assert.match(html, /<script type="module" src="assets\/js\/watch\.js"><\/script>/);
});

test('watch.html 不含内联脚本、内联样式或内联事件，符合 CSP', () => {
  const html = read('watch.html');

  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i, '不得出现内联脚本');
  assert.doesNotMatch(html, /<style[\s>]/i, '不得内联 <style> 标签');
  assert.doesNotMatch(html, /\sstyle\s*=/i, '不得使用内联 style 属性');
  assert.doesNotMatch(html, /\son[a-z]+="/i, '不得使用内联事件处理器');
});

test('页面引用的样式、脚本与缩略图均为存在的站内相对资源', () => {
  const html = read('watch.html');

  assert.doesNotMatch(html, /(?:src|href)="https?:\/\//, '不得引用外部资源');
  assert.doesNotMatch(html, /(?:href|src)="\//, '不得使用根绝对引用');

  for (const match of html.matchAll(/(?:src|href)="(assets\/[^"]+)"/g)) {
    assert.ok(fs.existsSync(path.join(ROOT, match[1])), `引用的 ${match[1]} 应存在`);
  }
});

test('腕表脚本复用纯逻辑模块且不引用外部地址', () => {
  const script = read('assets/js/watch.js');
  const core = read('assets/js/watch-core.mjs');

  assert.match(script, /from '\.\/watch-core\.mjs'/, '页面脚本应复用核心模块');
  // SVG 命名空间 URI 不是网络请求，其余外链一律禁止
  const withoutNamespace = script.replace(/http:\/\/www\.w3\.org\/2000\/svg/g, '');
  assert.doesNotMatch(withoutNamespace, /https?:\/\//, '运行时不得引用外部地址');
  assert.match(core, /export function handAngles/, '核心模块应导出时间换算');
  assert.match(core, /export function buildGearTrain/, '核心模块应导出齿轮链构建');
  assert.match(core, /export function gearPathData/, '核心模块应导出齿形路径');
  assert.doesNotMatch(core, /document\.|window\./, '核心模块不应触碰 DOM');
});

test('腕表样式包含响应式、深色舞台与动效降级', () => {
  const css = read('assets/css/watch.css');

  assert.match(css, /\.watch-hero/);
  assert.match(css, /\.watch-svg/);
  assert.match(css, /@media \(max-width: 900px\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /\.watch-tick/);
  assert.match(css, /\.watch-gear-body/);
});
