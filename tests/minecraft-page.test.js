'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const PAGE = path.join(ROOT, 'minecraft.html');

function read() {
  return fs.readFileSync(PAGE, 'utf8');
}

test('minecraft.html 具备完整语义结构与唯一主标题', () => {
  const html = read();
  assert.match(html, /^<!DOCTYPE html>/i);
  assert.match(html, /<html lang="zh-CN"/);
  assert.match(html, /<meta charset="utf-8">/);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  assert.match(html, /<title>[^<]+<\/title>/);
  assert.match(html, /<meta name="description" content="[^"]+">/);
  assert.match(html, /<a class="skip-link" href="#main">/);
  assert.match(html, /<main id="main"/);
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, '页面应只有一个 h1');
  assert.match(html, /<canvas id="minecraft-canvas"/);
  assert.match(html, /aria-label="[^"]*体素/);
});

test('页面包含 HUD、材质快捷栏、暂停/移动端/降级提示等关键节点', () => {
  const html = read();
  for (const id of [
    'hud-material-name',
    'hud-swatch',
    'hud-time',
    'hud-phase',
    'hud-speed',
    'hud-hint',
    'mc-hotbar',
    'pause-overlay',
    'mobile-notice',
    'webgl-fallback',
    'mc-crosshair',
  ]) {
    assert.match(html, new RegExp(`id="${id}"`), `缺少 #${id}`);
  }

  const slots = html.match(/data-material="[^"]+"/g) || [];
  assert.equal(slots.length, 6, '应有 6 个材质快捷位');
  for (const key of ['grass', 'dirt', 'stone', 'wood', 'leaves', 'sand']) {
    assert.ok(html.includes(`data-material="${key}"`), `快捷栏应包含 ${key}`);
  }
});

test('页面只引用本地模块脚本与样式，无内联脚本/样式与外链', () => {
  const html = read();
  assert.match(html, /<link rel="stylesheet" href="assets\/css\/minecraft\.css">/);
  assert.match(html, /<script type="module" src="assets\/js\/minecraft\.js"><\/script>/);

  assert.doesNotMatch(html, /\sstyle="/, '不得使用内联 style 属性');
  const scripts = html.match(/<script\b[^>]*>/g) || [];
  assert.equal(scripts.length, 1, '只应有一个脚本标签');
  assert.match(scripts[0], /src="assets\/js\/minecraft\.js"/);

  assert.doesNotMatch(html, /(?:src|href)="https?:\/\//, '不得引用外部资源');
  assert.doesNotMatch(html, /(?:href|src)="\//, '不得使用根绝对引用');
});

test('页面引用的所有站内资源真实存在', () => {
  const html = read();
  for (const match of html.matchAll(/(?:href|src)="(assets\/[^"]+)"/g)) {
    assert.ok(fs.existsSync(path.join(ROOT, match[1])), `引用的 ${match[1]} 应存在`);
  }
});

test('页面链接返回首页且不依赖外部字体', () => {
  const html = read();
  assert.match(html, /<a class="mc-back" href="\.\/">/);
  assert.doesNotMatch(html, /fonts\.googleapis|fonts\.gstatic|@font-face/i);
});
