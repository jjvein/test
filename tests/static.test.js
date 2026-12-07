'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const PAGES = ['index.html', 'about.html', 'company.html', 'contact.html', 'gallery.html', '404.html'];

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

for (const page of PAGES) {
  test(`${page} 具备完整语义结构与同源资源`, () => {
    const html = read(page);

    assert.match(html, /^<!DOCTYPE html>/i);
    assert.match(html, /<html lang="zh-CN"/);
    assert.match(html, /<a class="skip-link" href="#main">/);
    assert.match(html, /<header class="site-header">/);
    assert.match(html, /<main id="main">/);
    assert.match(html, /<footer class="site-footer">/);
    assert.match(html, /<nav class="site-nav" aria-label="主导航">/);
    assert.match(html, /<link rel="stylesheet" href="assets\/css\/styles\.css">/);
    assert.match(html, /<script src="assets\/js\/main\.js" defer><\/script>/);
    assert.match(html, /<meta name="description" content="[^"]+">/);
    assert.match(html, /<title>[^<]+<\/title>/);

    const h1Count = (html.match(/<h1[\s>]/g) || []).length;
    assert.equal(h1Count, 1, `${page} 应只有一个 h1`);

    if (page !== '404.html') {
      const currentCount = (html.match(/aria-current="page"/g) || []).length;
      assert.ok(currentCount >= 1, `${page} 应标记当前页`);
    }

    for (const href of ['./', 'about', 'company', 'contact']) {
      assert.ok(html.includes(`href="${href}"`), `${page} 导航应包含 ${href}`);
    }

    assert.doesNotMatch(html, /(?:src|href)="https?:\/\//, `${page} 不应引用外部资源`);
  });
}

test('页面引用可随部署子路径重定位的相对路径', () => {
  for (const page of PAGES) {
    const html = read(page);
    assert.doesNotMatch(html, /(?:href|src|action)="\//, `${page} 不得使用根绝对引用`);
    for (const match of html.matchAll(/(?:href|src)="(assets\/[^"]+)"/g)) {
      assert.ok(fs.existsSync(path.join(ROOT, match[1])), `${page} 引用的 ${match[1]} 应存在`);
    }
  }
});

test('首页包含 Organization JSON-LD 与动画数据钩子', () => {
  const html = read('index.html');
  assert.match(html, /<script type="application\/ld\+json">/);
  assert.match(html, /"@type": "Organization"/);
  assert.match(html, /data-parallax/);
  assert.match(html, /data-count-to="120"/);
  assert.match(html, /class="highlight"/);
});

test('联系页包含可提交表单与无障碍状态区', () => {
  const html = read('contact.html');
  assert.match(html, /<form id="contact-form"[^>]*method="post"[^>]*action="api\/contact"/);
  for (const field of ['name', 'email', 'company', 'message']) {
    assert.match(html, new RegExp(`<(?:input|textarea)[^>]*id="${field}"`));
    assert.match(html, new RegExp(`<label for="${field}">`));
  }
  assert.match(html, /id="form-status"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(html, /id="contact-submit"/);
  assert.match(html, /<noscript>/);
});

test('404 页面带 noindex 与返回入口', () => {
  const html = read('404.html');
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.match(html, /class="not-found-code"/);
  assert.match(html, /href="\.\/">返回首页/);
});

test('样式包含响应式、全屏菜单与动效降级', () => {
  const css = read('assets/css/styles.css');
  assert.match(css, /--accent:\s*#c9f24d/i);
  assert.match(css, /\.site-menu/);
  assert.match(css, /@media \(max-width: 900px\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /overflow-x: hidden/);
  assert.match(css, /\.scroll-progress/);
});

test('脚本实现增量动画、菜单与表单提交且尊重降级', () => {
  const js = read('assets/js/main.js');
  assert.match(js, /prefers-reduced-motion/);
  assert.match(js, /IntersectionObserver/);
  assert.match(js, /showModal\(\)/);
  assert.match(js, /fetch\('api\/contact'/);
  assert.match(js, /matchMedia\('\(pointer: fine\)'\)/);
});

test('品牌站桌面与移动导航均包含效果画廊入口', () => {
  for (const page of ['index.html', 'about.html', 'company.html', 'contact.html', '404.html']) {
    const html = read(page);
    const matches = html.match(/<a href="gallery"/g) || [];
    assert.ok(matches.length >= 2, `${page} 桌面与移动导航都应包含效果画廊`);
    assert.match(html, /效果画廊/);
  }

  const gallery = read('gallery.html');
  assert.match(gallery, /<a href="gallery" aria-current="page">效果画廊<\/a>/);
  assert.match(gallery, /<link rel="stylesheet" href="assets\/css\/gallery\.css">/);
  assert.match(gallery, /<script type="module" src="assets\/js\/gallery\.js"><\/script>/);
});

test('基线文件保持存在且未被删除', () => {  for (const file of ['dome.py', 'Dockerfile', 'README.md', 'server.js', 'package.json']) {
    assert.ok(fs.existsSync(path.join(ROOT, file)), `${file} 应存在`);
  }
});

test('package.json 声明零运行时依赖与脚本', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
  assert.equal(pkg.scripts.start, 'node server.js');
  assert.equal(pkg.scripts.test, 'node --test tests/');
});
