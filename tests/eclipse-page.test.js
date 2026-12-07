'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

test('eclipse.html 具备完整语义结构与同源资源', () => {
  const html = read('eclipse.html');

  assert.match(html, /^<!DOCTYPE html>/i);
  assert.match(html, /<html lang="zh-CN"/);
  assert.match(html, /<a class="skip-link" href="#main">/);
  assert.match(html, /<main id="main" class="stage">/);
  assert.match(html, /<canvas id="eclipse-canvas"/);
  assert.match(html, /<link rel="stylesheet" href="assets\/css\/eclipse\.css">/);
  assert.match(html, /<script type="module" src="assets\/js\/eclipse\.js"><\/script>/);
  assert.match(html, /<meta name="description" content="[^"]+">/);
  assert.match(html, /<title>[^<]+<\/title>/);
  assert.match(html, /class="fallback" data-fallback hidden/);

  const h1Count = (html.match(/<h1[\s>]/g) || []).length;
  assert.equal(h1Count, 1, '蚀象仪页面应只有一个 h1');
});

test('eclipse.html 只使用相对路径且无内联脚本或样式', () => {
  const html = read('eclipse.html');

  assert.doesNotMatch(html, /(?:href|src|action)="\//, '不得使用根绝对引用');
  assert.doesNotMatch(html, /(?:src|href)="https?:\/\//, '不得引用外部资源');
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i, '不得出现内联脚本');
  assert.doesNotMatch(html, /\sstyle="/, '不得使用内联 style 属性');
  assert.doesNotMatch(html, /\son[a-z]+="/i, '不得使用内联事件处理器');

  for (const match of html.matchAll(/(?:src|href)="(assets\/[^"]+)"/g)) {
    assert.ok(fs.existsSync(path.join(ROOT, match[1])), `引用的 ${match[1]} 应存在`);
  }
});

test('eclipse.html 暴露 HUD、预设、滑块、开关与操作钩子', () => {
  const html = read('eclipse.html');

  for (const key of ['phase', 'solar', 'lunar', 'time']) {
    assert.ok(html.includes(`data-hud="${key}"`), `HUD 应包含 ${key}`);
  }

  for (const preset of ['panorama', 'solar', 'lunar', 'terminator']) {
    assert.ok(html.includes(`data-preset="${preset}"`), `应包含预设 ${preset}`);
  }

  const rangeIds = [
    ['time-speed', 0, 2, 0.35],
    ['spin-multiplier', 0, 8, 1],
    ['inclination', 0, 25, 5.1],
    ['sun-brightness', 0.4, 3, 1.6],
    ['glow-intensity', 0, 2, 0.8],
    ['terminator-width', 0.01, 0.4, 0.08],
    ['cloud-opacity', 0, 1, 0.45],
  ];
  for (const [id, min, max, value] of rangeIds) {
    const pattern = new RegExp(
      `<input id="${id}" class="control-range" type="range" min="${min}" max="${max}"`,
    );
    assert.match(html, pattern, `滑块 ${id} 的范围应正确`);
    assert.ok(html.includes(`value="${value}"`), `滑块 ${id} 默认值应为 ${value}`);
    assert.ok(html.includes(`data-out="${id}"`), `滑块 ${id} 应有数值输出`);
  }

  for (const id of [
    'toggle-terminator',
    'toggle-orbits',
    'toggle-labels',
    'toggle-atmosphere',
    'toggle-clouds',
    'toggle-umbra',
    'action-toggle-play',
    'action-reset',
    'action-random',
    'action-export',
  ]) {
    assert.ok(html.includes(`id="${id}"`), `应包含控件 ${id}`);
  }
});

test('eclipse.html 提供无障碍与移动端控制台钩子', () => {
  const html = read('eclipse.html');

  assert.match(html, /aria-live="polite"/);
  assert.match(html, /class="console-toggle"[^>]*aria-expanded="false"[^>]*aria-controls="console"/);
  assert.match(html, /<button class="console-close"/);
  assert.match(html, /id="scene-description"/);
});

test('eclipse 前端模块与渲染依赖均为本地文件', () => {
  const required = [
    'assets/js/eclipse.js',
    'assets/js/eclipse-core.mjs',
    'assets/vendor/three.module.js',
    'assets/vendor/OrbitControls.js',
    'assets/css/eclipse.css',
  ];
  for (const file of required) {
    const stats = fs.statSync(path.join(ROOT, file));
    assert.ok(stats.isFile() && stats.size > 0, `${file} 应存在且非空`);
  }

  const three = read('assets/vendor/three.module.js');
  assert.ok(three.length > 500000, '应内置完整 three.js 运行时');

  const orbit = read('assets/vendor/OrbitControls.js');
  assert.match(orbit, /from '\.\/three\.module\.js'/, 'OrbitControls 应引用本地 three');

  const pageModule = read('assets/js/eclipse.js');
  assert.match(pageModule, /from '\.\.\/vendor\/three\.module\.js'/, '页面应引用本地 three');
  assert.match(pageModule, /from '\.\/eclipse-core\.mjs'/, '页面应复用核心天文模块');
  assert.doesNotMatch(pageModule, /https?:\/\//, '运行时不得引用外部地址');
});
