'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const corePromise = import('../assets/js/gallery-core.mjs');

function sample() {
  return [
    {
      id: 'a',
      title: 'Alpha',
      summary: 'A 简介',
      category: 'WebGL',
      tags: ['WebGL', '交互'],
      tech: ['原生 WebGL'],
      path: 'helios.html',
      thumbnail: 'assets/img/gallery/helios.svg',
    },
    {
      id: 'b',
      title: 'Beta',
      summary: 'B 简介',
      category: '官网',
      tags: ['响应式'],
      path: 'index.html',
    },
    {
      id: 'c',
      title: 'Gamma',
      summary: 'C 简介',
      category: 'WebGL',
      tags: ['WebGL'],
      path: 'eclipse.html',
    },
  ];
}

test('normalizeManifest 校验必填字段、去重并过滤非法条目', async () => {
  const core = await corePromise;
  const { items, issues } = core.normalizeManifest({
    version: 1,
    items: [
      ...sample(),
      { id: '', title: '无 id', summary: 'x', category: '官网', path: 'index.html' },
      { id: 'a', title: '重复 id', summary: 'x', category: '官网', path: 'index.html' },
      { id: 'ext', title: '外链', summary: 'x', category: '官网', path: 'https://example.com/x' },
      { id: 'abs', title: '根路径', summary: 'x', category: '官网', path: '/index.html' },
      { id: 'ok', title: '  Trim  ', summary: ' s ', category: ' c ', path: 'index.html', tags: [' a ', 'a', '', 3] },
      'not-an-object',
    ],
  });

  assert.deepEqual(
    items.map((item) => item.id),
    ['a', 'b', 'c', 'ok'],
  );
  assert.equal(issues.length, 5);
  assert.equal(items[3].title, 'Trim');
  assert.equal(items[3].summary, 's');
  assert.deepEqual(items[3].tags, ['a']);
  assert.equal(items[1].thumbnail, null);
});

test('normalizeManifest 对空清单与非对象输入返回安全空集', async () => {
  const core = await corePromise;
  assert.deepEqual(core.normalizeManifest({ items: [] }), { items: [], issues: [] });
  assert.deepEqual(core.normalizeManifest({}).items, []);
  assert.equal(core.normalizeManifest(null).issues.length, 1);
});

test('filterEntries 支持分类、标签及组合筛选', async () => {
  const core = await corePromise;
  const items = core.normalizeManifest({ items: sample() }).items;

  assert.equal(core.filterEntries(items).length, 3);
  assert.deepEqual(
    core.filterEntries(items, { category: 'WebGL' }).map((item) => item.id),
    ['a', 'c'],
  );
  assert.deepEqual(
    core.filterEntries(items, { tag: '交互' }).map((item) => item.id),
    ['a'],
  );
  assert.deepEqual(
    core.filterEntries(items, { category: 'WebGL', tag: '交互' }).map((item) => item.id),
    ['a'],
  );
  assert.equal(core.filterEntries(items, { category: '官网', tag: '交互' }).length, 0);
});

test('deriveFacets 按数据推导分类与标签及计数', async () => {
  const core = await corePromise;
  const items = core.normalizeManifest({ items: sample() }).items;
  const facets = core.deriveFacets(items);

  assert.deepEqual(facets.categories, [
    { value: 'WebGL', count: 2 },
    { value: '官网', count: 1 },
  ]);
  assert.deepEqual(facets.tags, [
    { value: 'WebGL', count: 2 },
    { value: '交互', count: 1 },
    { value: '响应式', count: 1 },
  ]);
});

test('formatCount 区分空清单、全量与筛选结果', async () => {
  const core = await corePromise;
  assert.equal(core.formatCount(0, 0), '暂无效果');
  assert.equal(core.formatCount(4, 4), '共 4 个效果');
  assert.equal(core.formatCount(4, 1), '显示 1 / 共 4 个效果');
});

test('renderCard 转义数据文本并提供懒加载与无障碍属性', async () => {
  const core = await corePromise;
  const html = core.renderCard({
    id: 'x"y',
    title: '<img src=x onerror=alert(1)>',
    summary: 'a & b "c"',
    category: 'WebGL',
    tags: ['<b>'],
    tech: ['<i>'],
    path: 'helios.html',
    thumbnail: 'assets/img/gallery/helios.svg',
  });

  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /loading="lazy"/);
  assert.match(html, /decoding="async"/);
  assert.match(html, /href="helios.html"/);
  assert.match(html, /aria-label="进入「&lt;img src=x onerror=alert\(1\)&gt;」"/);
  assert.match(html, /&lt;b&gt;/);
  assert.match(html, /&lt;i&gt;/);
  assert.match(html, /data-id="x&quot;y"/);
});

test('renderCard 在没有缩略图时输出占位块而不渲染 img', async () => {
  const core = await corePromise;
  const html = core.renderCard({
    id: 'no-thumb',
    title: '无缩略图作品',
    summary: '占位',
    category: '官网',
    tags: [],
    tech: [],
    path: 'index.html',
    thumbnail: null,
  });

  assert.doesNotMatch(html, /<img /);
  assert.match(html, /is-placeholder/);
  assert.match(html, /gallery-thumb-fallback/);
});

test('renderEmpty 区分空清单与筛选无结果', async () => {
  const core = await corePromise;
  const manifest = core.renderEmpty('manifest');
  assert.match(manifest, /画廊正在筹备中/);
  assert.doesNotMatch(manifest, /data-reset/);

  const filtered = core.renderEmpty('filter');
  assert.match(filtered, /没有找到匹配的效果/);
  assert.match(filtered, /data-reset="filters"/);
});
