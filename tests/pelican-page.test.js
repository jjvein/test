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

test('骑行场景具备真实动效（车轮/曲柄/蹬踏/地面）且车轮带非对称旋转标记', () => {
  const html = read('pelican.html');
  const css = read('assets/css/pelican.css');

  for (const cls of [
    'wheel wheel-rear',
    'wheel wheel-front',
    'pelican-rider',
    'leg leg-front',
    'leg leg-rear',
    'pelican-head',
    'pelican-pouch',
    'pelican-wing',
    'pelican-speed',
    'pelican-clouds',
    'crank',
    'pedal pedal-low',
    'pedal pedal-high',
    'pelican-ground',
  ]) {
    assert.ok(html.includes(`class="${cls}"`), `SVG 应包含 ${cls} 分组`);
  }

  // 每个车轮分组内都要有辐条与轮毂，旋转时才可感知
  assert.match(
    html,
    /class="wheel wheel-rear">[\s\S]*?<line [\s\S]*?<circle cx="214" cy="330" r="7"/,
    '后轮应有辐条与轮毂',
  );
  assert.match(
    html,
    /class="wheel wheel-front">[\s\S]*?<line [\s\S]*?<circle cx="440" cy="330" r="7"/,
    '前轮应有辐条与轮毂',
  );

  // 非对称旋转标记：亮色辐条、偏心轮毂点、气门嘴，打破 4 辐条 90° 对称
  assert.equal((html.match(/class="wheel-mark"/g) || []).length, 2, '两个车轮都应有亮色辐条');
  assert.equal((html.match(/class="wheel-hub-mark"/g) || []).length, 2, '两个车轮都应有偏心轮毂点');
  assert.equal((html.match(/class="wheel-valve"/g) || []).length, 2, '两个车轮都应有气门嘴');
  assert.match(
    html,
    /class="wheel wheel-rear">(?:(?!class="wheel wheel-front")[\s\S])*?class="wheel-valve"/,
    '后轮标记应位于后轮分组内',
  );

  // 曲柄与踏板成组绕牙盘中心往复蹬踏，踏板反向自转保持水平；蹼足随踏板移动
  assert.match(html, /class="crank">[\s\S]*?<g class="pedal pedal-low">/, '曲柄应包含踏板分组');
  assert.match(
    html,
    /class="pedal pedal-low">[\s\S]*?<path d="M354 352/,
    '近侧蹼足应位于低位踏板组内',
  );
  assert.match(
    html,
    /class="pedal pedal-high">[\s\S]*?<path d="M292 300/,
    '远侧蹼足应位于高位踏板组内',
  );

  assert.match(css, /@keyframes pelican-wheel-spin\s*{[^}]*rotate\(360deg\)/, '车轮应有整圈旋转关键帧');
  assert.match(css, /@keyframes pelican-crank-pump\s*{[\s\S]*?rotate\(18deg\)/, '曲柄应有往复蹬踏关键帧');
  assert.match(css, /@keyframes pelican-pedal-level\s*{[\s\S]*?rotate\(-18deg\)/, '踏板应反向自转保持水平');
  assert.match(
    css,
    /\.pelican-art \.wheel\s*{[^}]*animation: pelican-wheel-spin 1\.4s linear infinite/,
    '车轮应持续旋转',
  );
  assert.match(css, /transform-origin: 214px 330px/, '后轮应绕自身轴心旋转');
  assert.match(css, /transform-origin: 440px 330px/, '前轮应绕自身轴心旋转');
  assert.match(
    css,
    /\.pelican-art \.crank\s*{[^}]*transform-origin: 330px 342px/,
    '曲柄应绕牙盘中心旋转',
  );
  assert.match(css, /@keyframes pelican-leg-pump/, '腿部应有蹬踏动画');
  assert.match(css, /@keyframes pelican-rush/, '速度线应有后掠动画');
  assert.match(
    css,
    /@keyframes pelican-ground-scroll\s*{[\s\S]*?translateX\(-640px\)/,
    '地面应有循环后移动画',
  );

  // 近侧翅膀独立成组并自然微动，满足「翅膀与头部自然微动」
  assert.match(
    html,
    /<g class="pelican-wing">[\s\S]*?M300 178[\s\S]*?<\/g>/,
    '翅膀应独立成组且保留原有轮廓',
  );
  assert.match(css, /@keyframes pelican-wing-sway\s*{[\s\S]*?rotate\(1\.5deg\)/, '翅膀应有自然微动关键帧');
  assert.match(
    css,
    /\.pelican-art \.pelican-wing\s*{[^}]*transform-origin: 300px 178px[^}]*animation: pelican-wing-sway 3\.6s/,
    '翅膀应绕肩部缓慢微动',
  );
  assert.match(css, /\.pelican-art\.is-paused \.pelican-wing/, '手动暂停应覆盖翅膀');
  assert.match(css, /\.pelican-art\.is-playing \.pelican-wing/, '显式播放应覆盖翅膀');
  assert.match(
    css,
    /@media \(prefers-reduced-motion: reduce\)\s*{[\s\S]*?\.pelican-art \.pelican-wing[\s\S]*?animation-play-state: paused/,
    '减少动态偏好下翅膀应默认暂停',
  );
});

test('动效开关与减少动态降级：默认播放、可暂停，减少动态时默认暂停且可显式播放', () => {
  const html = read('pelican.html');
  const css = read('assets/css/pelican.css');
  const js = read('assets/js/pelican-motion.js');

  assert.match(html, /<script src="assets\/js\/pelican-motion\.js" defer><\/script>/, '应引用动效开关脚本');
  assert.match(
    html,
    /class="pelican-motion-toggle" type="button" data-motion-toggle aria-pressed="true"/,
    '应有默认播放的动效开关按钮',
  );
  assert.match(html, /data-motion-label/, '开关应有文本标签');
  assert.match(html, /data-motion-note hidden/, '减少动态提示默认隐藏');

  assert.match(
    css,
    /\.pelican-art\.is-paused[^{]*{[^}]*animation-play-state: paused/,
    '手动暂停应只暂停动画',
  );
  assert.match(
    css,
    /@media \(prefers-reduced-motion: reduce\)\s*{[\s\S]*?animation-play-state: paused/,
    '减少动态偏好下应默认暂停',
  );

  const mediaIndex = css.indexOf('@media (prefers-reduced-motion: reduce)');
  const playingIndex = css.indexOf('.pelican-art.is-playing');
  assert.ok(mediaIndex > 0, '应存在减少动态媒体查询');
  assert.ok(playingIndex > mediaIndex, '显式播放规则应置于减少动态媒体查询之后，才能覆盖暂停');
  assert.match(css.slice(playingIndex), /animation-play-state: running/, '显式播放应恢复动画');

  // styles.css 的全局减少动态规则用 !important 把动画压到 0.001ms/1 次，
  // 显式播放必须恢复组件自身的时长与无限循环，否则会瞬间停在终帧
  const overrideMediaIndex = css.lastIndexOf('@media (prefers-reduced-motion: reduce)');
  assert.ok(overrideMediaIndex > playingIndex, '应存在减少动态下恢复时长的第二个媒体查询');
  const overrideBlock = css.slice(overrideMediaIndex);
  assert.match(overrideBlock, /animation-duration: 1\.4s !important/, '车轮应恢复 1.4s 时长');
  assert.match(overrideBlock, /animation-iteration-count: infinite !important/, '应恢复无限循环');
  assert.match(overrideBlock, /animation-duration: 3\.6s !important/, '翅膀应恢复 3.6s 时长');
  for (const duration of ['0.7s', '0.9s', '2.4s', '1.6s', '1.2s', '2s', '9s', '3.6s']) {
    assert.ok(
      overrideBlock.includes(`animation-duration: ${duration} !important`),
      `显式播放应为对应分组恢复 ${duration} 时长`,
    );
  }

  assert.match(js, /prefers-reduced-motion: reduce/, '脚本应识别减少动态偏好');
  assert.match(js, /classList\.toggle\('is-playing', playing\)/, '脚本应切换播放类');
  assert.match(js, /aria-pressed/, '脚本应同步 aria-pressed');
});
