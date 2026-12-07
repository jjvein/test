import {
  normalizeManifest,
  filterEntries,
  deriveFacets,
  formatCount,
  renderCard,
  renderEmpty,
} from './gallery-core.mjs';

const DATA_URL = 'assets/data/gallery.json';

const state = {
  items: [],
  facets: { categories: [], tags: [] },
  category: '',
  tag: '',
  loaded: false,
};

const grid = document.getElementById('gallery-grid');
const filters = document.getElementById('gallery-filters');
const categoryGroup = document.getElementById('gallery-categories');
const tagGroup = document.getElementById('gallery-tag-filters');
const status = document.getElementById('gallery-status');
const empty = document.getElementById('gallery-empty');
const loadError = document.getElementById('gallery-load-error');
const retry = document.getElementById('gallery-retry');

window.__gallery = { ready: false, error: false, total: 0, shown: 0 };

function createChip(label, value, pressed, group) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'filter-chip';
  button.textContent = label;
  button.dataset.value = value;
  button.dataset.group = group;
  button.setAttribute('aria-pressed', String(pressed));
  button.addEventListener('click', () => {
    setFilter(group, value);
  });
  return button;
}

function setFilter(group, value) {
  if (group === 'category') state.category = value;
  else state.tag = value;
  renderFilters();
  renderGrid();
}

function renderFilters() {
  const visible = state.items.length > 0;
  filters.hidden = !visible;
  categoryGroup.replaceChildren();
  tagGroup.replaceChildren();
  if (!visible) return;

  categoryGroup.append(createChip('全部', '', state.category === '', 'category'));
  for (const facet of state.facets.categories) {
    categoryGroup.append(
      createChip(
        `${facet.value} (${facet.count})`,
        facet.value,
        state.category === facet.value,
        'category',
      ),
    );
  }

  tagGroup.append(createChip('全部标签', '', state.tag === '', 'tag'));
  for (const facet of state.facets.tags) {
    tagGroup.append(
      createChip(`${facet.value} (${facet.count})`, facet.value, state.tag === facet.value, 'tag'),
    );
  }
}

function renderGrid() {
  const filtered = filterEntries(state.items, { category: state.category, tag: state.tag });
  grid.innerHTML = filtered.map(renderCard).join('');

  if (state.items.length === 0) {
    empty.innerHTML = renderEmpty('manifest');
    empty.hidden = false;
  } else if (filtered.length === 0) {
    empty.innerHTML = renderEmpty('filter');
    empty.hidden = false;
  } else {
    empty.hidden = true;
    empty.innerHTML = '';
  }

  status.textContent = formatCount(state.items.length, filtered.length);
  window.__gallery = {
    ready: state.loaded,
    error: false,
    total: state.items.length,
    shown: filtered.length,
  };
}

function showLoadError() {
  grid.innerHTML = '';
  empty.hidden = true;
  filters.hidden = true;
  loadError.hidden = false;
  status.textContent = '效果清单加载失败';
  window.__gallery = { ready: false, error: true, total: 0, shown: 0 };
}

async function load() {
  loadError.hidden = true;
  status.textContent = '正在加载效果清单…';

  try {
    const response = await fetch(DATA_URL, { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const raw = await response.json();
    const { items, issues } = normalizeManifest(raw);
    if (issues.length > 0) {
      console.warn('[gallery] 已忽略无效清单条目：', issues);
    }
    state.items = items;
    state.facets = deriveFacets(items);
    state.category = '';
    state.tag = '';
    state.loaded = true;
    renderFilters();
    renderGrid();
  } catch (error) {
    console.error('[gallery] 效果清单加载失败：', error);
    state.items = [];
    state.loaded = false;
    showLoadError();
  }
}

empty.addEventListener('click', (event) => {
  const reset = event.target.closest('[data-reset="filters"]');
  if (!reset) return;
  state.category = '';
  state.tag = '';
  renderFilters();
  renderGrid();
});

grid.addEventListener(
  'error',
  (event) => {
    const image = event.target;
    if (!image || image.tagName !== 'IMG') return;
    const thumb = image.closest('.gallery-thumb');
    if (thumb) thumb.classList.add('is-broken');
  },
  true,
);

retry.addEventListener('click', () => {
  load();
});

load();
