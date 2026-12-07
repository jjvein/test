/**
 * 效果画廊纯逻辑：清单校验、分类/标签筛选与卡片渲染。
 * 浏览器（assets/js/gallery.js）与 Node 测试共用，不触碰 DOM。
 */

const EXTERNAL_PATH = /^(?:[a-z][a-z0-9+.-]*:)?\/\//i;
const ROOT_ABSOLUTE = /^\//;
const HTML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function asString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function asStringList(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const list = [];
  for (const item of value) {
    const text = asString(item);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    list.push(text);
  }
  return list;
}

function isRelativePath(value) {
  if (!value) return false;
  if (EXTERNAL_PATH.test(value) || ROOT_ABSOLUTE.test(value)) return false;
  return !value.includes('\\');
}

export function escapeHtml(value) {
  return String(value === null || value === undefined ? '' : value).replace(
    /[&<>"']/g,
    (character) => HTML_ESCAPES[character],
  );
}

export function normalizeManifest(raw) {
  const issues = [];
  const items = [];
  const seenIds = new Set();

  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items)) {
    issues.push({ index: -1, reason: '清单缺少 items 数组' });
    return { items, issues };
  }

  raw.items.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      issues.push({ index, reason: '条目必须是对象' });
      return;
    }

    const id = asString(entry.id);
    const title = asString(entry.title);
    const summary = asString(entry.summary);
    const category = asString(entry.category);
    const path = asString(entry.path);
    const thumbnail = asString(entry.thumbnail);

    const missing = [];
    if (!id) missing.push('id');
    if (!title) missing.push('title');
    if (!summary) missing.push('summary');
    if (!category) missing.push('category');
    if (!path) missing.push('path');
    if (missing.length > 0) {
      issues.push({ index, reason: `缺少必需字段：${missing.join(', ')}` });
      return;
    }
    if (seenIds.has(id)) {
      issues.push({ index, reason: `id 重复：${id}` });
      return;
    }
    if (!isRelativePath(path)) {
      issues.push({ index, reason: `path 必须是无前导斜杠的站内相对路径：${path}` });
      return;
    }
    if (thumbnail && !isRelativePath(thumbnail)) {
      issues.push({ index, reason: `thumbnail 必须是无前导斜杠的站内相对路径：${thumbnail}` });
      return;
    }

    seenIds.add(id);
    items.push({
      id,
      title,
      summary,
      category,
      tags: asStringList(entry.tags),
      tech: asStringList(entry.tech),
      path,
      thumbnail: thumbnail || null,
    });
  });

  return { items, issues };
}

export function filterEntries(items, filters = {}) {
  const category = asString(filters.category);
  const tag = asString(filters.tag);

  return (Array.isArray(items) ? items : []).filter((item) => {
    if (category && item.category !== category) return false;
    if (tag && !(Array.isArray(item.tags) && item.tags.includes(tag))) return false;
    return true;
  });
}

export function deriveFacets(items) {
  const categories = [];
  const tags = [];
  const categoryIndex = new Map();
  const tagIndex = new Map();

  for (const item of Array.isArray(items) ? items : []) {
    if (!categoryIndex.has(item.category)) {
      const facet = { value: item.category, count: 0 };
      categoryIndex.set(item.category, facet);
      categories.push(facet);
    }
    categoryIndex.get(item.category).count += 1;

    for (const tag of Array.isArray(item.tags) ? item.tags : []) {
      if (!tagIndex.has(tag)) {
        const facet = { value: tag, count: 0 };
        tagIndex.set(tag, facet);
        tags.push(facet);
      }
      tagIndex.get(tag).count += 1;
    }
  }

  return { categories, tags };
}

export function formatCount(total, shown) {
  if (!total) return '暂无效果';
  if (shown === total) return `共 ${total} 个效果`;
  return `显示 ${shown} / 共 ${total} 个效果`;
}

export function renderCard(entry) {
  const id = escapeHtml(entry.id);
  const title = escapeHtml(entry.title);
  const summary = escapeHtml(entry.summary);
  const category = escapeHtml(entry.category);
  const href = escapeHtml(entry.path);
  const initial = escapeHtml((entry.title || '·').charAt(0) || '·');
  const tags = Array.isArray(entry.tags) ? entry.tags : [];
  const tech = Array.isArray(entry.tech) ? entry.tech : [];

  const tagMarkup = tags.length
    ? `<ul class="tag-list gallery-tags" aria-label="标签">${tags
        .map((tag) => `<li>${escapeHtml(tag)}</li>`)
        .join('')}</ul>`
    : '';
  const techMarkup = tech.length
    ? `<span class="gallery-tech">${tech.map(escapeHtml).join(' · ')}</span>`
    : '<span class="gallery-tech"></span>';
  const imageMarkup = entry.thumbnail
    ? `<img src="${escapeHtml(entry.thumbnail)}" alt="${title} 效果预览" width="640" height="360" loading="lazy" decoding="async">`
    : '';

  return `<li class="gallery-card" data-id="${id}" data-category="${category}">
  <article class="gallery-card-inner">
    <div class="gallery-thumb${entry.thumbnail ? '' : ' is-placeholder'}">
      <span class="gallery-thumb-fallback" aria-hidden="true"><span>${initial}</span></span>
      ${imageMarkup}
      <span class="gallery-badge">${category}</span>
    </div>
    <div class="gallery-body">
      <h3 class="gallery-card-title"><a class="gallery-card-link" href="${href}" aria-label="进入「${title}」">${title}</a></h3>
      <p class="gallery-summary">${summary}</p>
      ${tagMarkup}
      <div class="gallery-card-foot">
        ${techMarkup}
        <span class="gallery-enter" aria-hidden="true">进入演示 <span class="gallery-arrow">→</span></span>
      </div>
    </div>
  </article>
</li>`;
}

export function renderEmpty(kind = 'manifest') {
  if (kind === 'filter') {
    return `<div class="gallery-empty-inner">
      <span class="gallery-empty-icon" aria-hidden="true">◌</span>
      <h3>没有找到匹配的效果</h3>
      <p>试试其他分类或标签，或重置筛选查看全部作品。</p>
      <button class="btn btn-ghost gallery-reset" type="button" data-reset="filters">重置筛选</button>
    </div>`;
  }

  return `<div class="gallery-empty-inner">
    <span class="gallery-empty-icon" aria-hidden="true">◇</span>
    <h3>画廊正在筹备中</h3>
    <p>效果清单暂时为空，新作品正在路上。</p>
  </div>`;
}
