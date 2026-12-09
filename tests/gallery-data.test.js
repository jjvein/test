'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const corePromise = import('../assets/js/gallery-core.mjs');

const ROOT = path.join(__dirname, '..');
const DATA_FILE = path.join(ROOT, 'assets/data/gallery.json');

function readManifest() {
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
}

test('gallery.json 可被规范化且条目数量与清单一致', async () => {
  const core = await corePromise;
  const raw = readManifest();
  const { items, issues } = core.normalizeManifest(raw);

  assert.equal(raw.version, 1);
  assert.deepEqual(issues, []);
  assert.equal(items.length, raw.items.length, '规范化后条目数应与清单一致');
  assert.deepEqual(items.map((item) => item.id), raw.items.map((item) => item.id));
  assert.equal(items[0].id, 'brand-site');
  assert.ok(items.some((item) => item.id === 'octopus-drummer'), '清单应包含章鱼鼓手条目');
  for (const item of items) {
    assert.ok(item.title && item.summary && item.category, `${item.id} 信息完整`);
    assert.ok(item.tags.length > 0, `${item.id} 至少一个标签`);
  }
});

test('每条记录的入口页面与缩略图都真实存在且为站内相对路径', async () => {
  const core = await corePromise;
  const { items } = core.normalizeManifest(readManifest());

  for (const item of items) {
    assert.doesNotMatch(item.path, /^(?:[a-z]+:)?\/\//i, `${item.id} path 不得为外链`);
    assert.ok(!item.path.startsWith('/'), `${item.id} path 不得以 / 开头`);
    assert.ok(fs.existsSync(path.join(ROOT, item.path)), `${item.id} 入口 ${item.path} 应存在`);
    assert.ok(item.thumbnail, `${item.id} 应有缩略图`);
    assert.ok(
      fs.existsSync(path.join(ROOT, item.thumbnail)),
      `${item.id} 缩略图 ${item.thumbnail} 应存在`,
    );
  }
});

test('清单分类与标签覆盖官网、WebGL、Three.js、SVG 插画与物理动画等效果', async () => {
  const core = await corePromise;
  const { items } = core.normalizeManifest(readManifest());
  const facets = core.deriveFacets(items);

  const categories = facets.categories.map((facet) => facet.value);
  const tags = facets.tags.map((facet) => facet.value);

  for (const category of ['官网', 'WebGL', 'Three.js', '机械插画', 'SVG 插画', '物理动画', '3D 游戏']) {
    assert.ok(categories.includes(category), `分类应包含 ${category}`);
  }
  for (const tag of ['响应式', 'WebGL', 'Three.js', 'SVG', '体素', '第一人称']) {
    assert.ok(tags.includes(tag), `标签应包含 ${tag}`);
  }
});

test('清单只引用站内资源，不引入外部链接', () => {
  const text = fs.readFileSync(DATA_FILE, 'utf8');
  assert.doesNotMatch(text, /(?:src|href)?\s*[:=]\s*"https?:\/\//i);
  assert.doesNotMatch(text, /"\/\//);
});
