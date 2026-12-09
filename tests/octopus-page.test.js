'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const PAGE = path.join(ROOT, 'octopus.html');

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

test('octopus.html 具备完整语义结构与站点导航', () => {
  const html = fs.readFileSync(PAGE, 'utf8');

  assert.match(html, /^<!DOCTYPE html>/i);
  assert.match(html, /<html lang="zh-CN"/);
  assert.match(html, /<meta charset="utf-8">/);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  assert.match(html, /<title>[^<]*墨镜章鱼爵士鼓手[^<]*<\/title>/);
  assert.match(html, /<meta name="description" content="[^"]+">/);
  assert.match(html, /<a class="skip-link" href="#main">/);
  assert.match(html, /<header class="site-header">/);
  assert.match(html, /<main id="main"/);
  assert.match(html, /<footer class="site-footer">/);

  const h1Count = (html.match(/<h1[\s>]/g) || []).length;
  assert.equal(h1Count, 1, '页面应只有一个 h1');
  assert.match(html, /<h1 id="octopus-title">墨镜章鱼爵士鼓手<\/h1>/);

  for (const href of ['./', 'about', 'company', 'gallery', 'contact']) {
    assert.ok(html.includes(`href="${href}"`), `导航应包含 ${href}`);
  }
  assert.match(html, /<a class="btn btn-ghost" href="gallery">/);
});

test('内联 SVG 具备可访问描述与角色', () => {
  const html = read('octopus.html');

  assert.match(html, /<svg class="octopus-art"[^>]*viewBox="0 0 960 640"[^>]*role="img"/);
  assert.match(html, /aria-labelledby="octopus-art-title octopus-art-desc"/);
  assert.match(html, /aria-label="[^"]*章鱼[^"]*"/);
  assert.match(html, /<title id="octopus-art-title">[^<]*墨镜章鱼[^<]*<\/title>/);
  assert.match(html, /<desc id="octopus-art-desc">[^<]{80,}<\/desc>/);
});

test('鼓组齐全且符合真实摆放：底鼓/军鼓/两桶鼓/踩镲/吊镲与硬件', () => {
  const html = read('octopus.html');

  for (const cls of [
    'bass-drum',
    'snare',
    'tom tom-high',
    'tom tom-low',
    'hi-hat',
    'hihat-top',
    'crash-cymbal',
    'bass-pedal-group',
    'beater',
    'snare-stand',
    'hihat-stand',
    'crash-stand',
    'bass-legs',
    'lugs',
  ]) {
    assert.ok(html.includes(`class="${cls}"`), `SVG 应包含 ${cls} 分组`);
  }

  // 两个桶鼓一高一低（右高左低）
  assert.equal((html.match(/class="tom tom-/g) || []).length, 2, '应有两个桶鼓');
  assert.equal((html.match(/class="stick stick-/g) || []).length, 4, '应有四根鼓槌');
  assert.equal((html.match(/class="stage-beam beam-/g) || []).length, 2, '应有两束舞台光');

  // 底鼓带踩锤与踏板，军鼓在左前方，吊镲在右上，踩镲在左侧
  assert.match(html, /<g class="bass-pedal-group">[\s\S]*?class="beater"[\s\S]*?<\/g>\s*<path/);
  assert.ok(html.includes('stroke="url(#o-chrome)"'), '鼓架/镲架应使用金属色');
  assert.ok(html.includes('url(#o-wood)'), '鼓身应有木色');
  assert.ok(html.includes('url(#o-cymbal)'), '镲片应有金属渐变');
});

test('章鱼戴墨镜、神态投入，八条触手分工且带成排吸盘', () => {
  const html = read('octopus.html');

  assert.match(html, /<g class="sunglasses">/);
  assert.equal((html.match(/stroke="#e8c26a"/g) || []).length >= 5, true, '墨镜应有金色镜框细节');
  assert.match(html, /<g class="mouth">/);
  assert.match(html, /class="sweat"/);

  const tentacles = html.match(/class="tentacle tentacle-[a-z-]+"/g) || [];
  assert.equal(tentacles.length, 8, '应有八条触手分组');

  const suckerCount = (html.match(/<circle cx="[\d.]+" cy="[\d.]+" r="[\d.]+"\/>/g) || []).length;
  assert.ok(suckerCount >= 40, `应有成排吸盘（当前圆点 ${suckerCount} 个）`);
  assert.match(
    html,
    /<g class="tentacle tentacle-snare">[\s\S]*?<g class="suckers"[\s\S]*?<\/g>\s*<\/g>/,
    '每条触手都应包含独立吸盘分组',
  );

  for (const stick of ['stick-crash', 'stick-tom-high', 'stick-tom-low', 'stick-snare']) {
    assert.ok(html.includes(`class="stick ${stick}"`), `应包含鼓槌 ${stick}`);
  }
  // 一条触手踩底鼓踏板、一条扶踩镲支架
  assert.ok(html.includes('tentacle-pedal'), '应有踩底鼓踏板的触手');
  assert.ok(html.includes('tentacle-hihat'), '应有扶踩镲支架的触手');
});

test('octopus.html 不内联样式或脚本，符合 CSP style-src/script-src self', () => {
  const html = read('octopus.html');
  assert.doesNotMatch(html, /\sstyle\s*=/, '不得使用内联 style 属性');
  assert.doesNotMatch(html, /<style[\s>]/i, '不得内联 <style> 标签');
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)/i, '不得内联脚本');
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i, '不得使用内联事件处理器');
});

test('页面引用的样式与脚本为存在的站内相对资源且无外链/内嵌图片', () => {
  const html = read('octopus.html');
  assert.match(html, /<link rel="stylesheet" href="assets\/css\/styles\.css">/);
  assert.match(html, /<link rel="stylesheet" href="assets\/css\/octopus\.css">/);
  assert.match(html, /<script src="assets\/js\/main\.js" defer><\/script>/);
  assert.match(html, /<script src="assets\/js\/octopus-motion\.js" defer><\/script>/);

  assert.doesNotMatch(html, /(?:src|href)="https?:\/\//, '不应引用外部资源');
  assert.doesNotMatch(html, /(?:href|src)="\//, '不得使用根绝对引用');
  assert.doesNotMatch(html, /data:image\//i, '不得内嵌 base64 图片');

  for (const match of html.matchAll(/(?:href|src)="(assets\/[^"#]+)"/g)) {
    assert.ok(fs.existsSync(path.join(ROOT, match[1])), `引用的 ${match[1]} 应存在`);
  }
});

test('画廊清单已收录章鱼鼓手条目且指向 octopus.html 与缩略图', () => {
  const manifest = JSON.parse(read('assets/data/gallery.json'));
  const entry = manifest.items.find((item) => item.id === 'octopus-drummer');
  assert.ok(entry, '清单应包含 id=octopus-drummer 的条目');
  assert.equal(entry.title, '墨镜章鱼爵士鼓手');
  assert.equal(entry.category, 'SVG 插画');
  assert.equal(entry.path, 'octopus.html');
  assert.equal(entry.thumbnail, 'assets/img/gallery/octopus.svg');
  assert.ok(entry.summary.length > 0);
  assert.ok(Array.isArray(entry.tags) && entry.tags.includes('SVG'));
  assert.equal(manifest.items.filter((item) => item.id === 'octopus-drummer').length, 1, 'id 不应重复');
  assert.ok(fs.existsSync(path.join(ROOT, entry.path)), '入口页面应存在');
  assert.ok(fs.existsSync(path.join(ROOT, entry.thumbnail)), '缩略图应存在');
});

test('演奏动效以 CSS 关键帧实现且锚点明确', () => {
  const html = read('octopus.html');
  const css = read('assets/css/octopus.css');

  for (const cls of [
    'tentacle tentacle-crash',
    'tentacle tentacle-tom-high',
    'tentacle tentacle-tom-low',
    'tentacle tentacle-snare',
    'tentacle tentacle-pedal',
    'tentacle tentacle-hihat',
    'tentacle tentacle-pedal',
    'stick stick-crash',
    'stick stick-tom-high',
    'stick stick-tom-low',
    'stick stick-snare',
    'crash-cymbal',
    'hihat-top',
    'beater',
    'stage-glow',
    'hit-spark spark-crash',
    'note note-1',
  ]) {
    assert.ok(html.includes(`class="${cls}"`), `SVG 应包含 ${cls} 分组`);
  }

  assert.match(css, /@keyframes octo-stick-hit\s*{[\s\S]*?rotate\(-17deg\)/, '鼓槌应有挥击关键帧');
  assert.match(css, /@keyframes octo-cymbal-wobble\s*{[\s\S]*?rotate\(3\.5deg\)/, '镲片应有振动关键帧');
  assert.match(css, /@keyframes octo-pedal-press\s*{[\s\S]*?rotate\(-20deg\)/, '踩锤应有起落关键帧');
  assert.match(css, /@keyframes octo-bob\s*{[\s\S]*?translateY\(-9px\)/, '身体应有律动关键帧');
  assert.match(css, /@keyframes octo-glow-breathe\s*{[\s\S]*?opacity/, '舞台光晕应有呼吸关键帧');
  assert.match(css, /@keyframes octo-note-float\s*{[\s\S]*?translateY\(-30px\)/, '音符应有上浮关键帧');

  assert.match(css, /\.octopus-art \.stick\s*{[^}]*animation: octo-stick-hit 0\.6s/, '鼓槌应循环挥击');
  assert.match(css, /transform-origin: 735px 238px/, '吊镲鼓槌应绕握点旋转');
  assert.match(css, /transform-origin: 296px 406px/, '军鼓鼓槌应绕握点旋转');
  assert.match(css, /\.octopus-art \.crash-cymbal\s*{[^}]*transform-origin: 785px 215px/, '吊镲应绕支点振动');
  assert.match(css, /\.octopus-art \.beater\s*{[^}]*transform-origin: 452px 590px/, '踩锤应绕踏板铰链起落');
  assert.match(css, /transform-box: view-box/, 'SVG 变换应使用 view-box 坐标系');

  // 四个鼓面节奏不同
  for (const duration of ['0.66s', '0.5s', '0.75s', '0.6s']) {
    assert.ok(css.includes(`animation-duration: ${duration};`), `鼓槌应有 ${duration} 的独立节奏`);
  }
});

test('减少动态降级静态，且可显式播放（覆盖全局 !important 压缩）', () => {
  const html = read('octopus.html');
  const css = read('assets/css/octopus.css');
  const js = read('assets/js/octopus-motion.js');

  assert.match(html, /<script src="assets\/js\/octopus-motion\.js" defer><\/script>/);
  assert.match(
    html,
    /class="octopus-motion-toggle" type="button" data-motion-toggle aria-pressed="true"/,
  );
  assert.match(html, /data-motion-label/, '开关应有文本标签');
  assert.match(html, /data-motion-note hidden/, '减少动态提示默认隐藏');

  assert.match(
    css,
    /\.octopus-art\.is-paused[^{]*{[^}]*animation-play-state: paused/,
    '手动暂停应只暂停动画',
  );
  assert.match(
    css,
    /@media \(prefers-reduced-motion: reduce\)\s*{[\s\S]*?\.octopus-art \.tentacle[\s\S]*?animation-play-state: paused/,
    '减少动态偏好下应默认暂停',
  );

  const mediaIndex = css.indexOf('@media (prefers-reduced-motion: reduce)');
  const playingIndex = css.indexOf('.octopus-art.is-playing');
  assert.ok(mediaIndex > 0, '应存在减少动态媒体查询');
  assert.ok(playingIndex > mediaIndex, '显式播放规则应置于减少动态媒体查询之后，才能覆盖暂停');
  assert.match(css.slice(playingIndex), /animation-play-state: running/, '显式播放应恢复动画');

  // styles.css 全局减少动态规则把动画压到 0.001ms/1 次，显式播放必须恢复时长与循环
  const overrideMediaIndex = css.lastIndexOf('@media (prefers-reduced-motion: reduce)');
  assert.ok(overrideMediaIndex > playingIndex, '应存在减少动态下恢复时长的第二个媒体查询');
  const overrideBlock = css.slice(overrideMediaIndex);
  for (const duration of ['0.9s', '0.6s', '0.66s', '0.5s', '0.75s', '1.1s', '0.8s', '2.8s', '3.5s', '3s', '1.8s']) {
    assert.ok(
      overrideBlock.includes(`animation-duration: ${duration} !important`),
      `显式播放应为对应分组恢复 ${duration} 时长`,
    );
  }
  assert.match(overrideBlock, /animation-iteration-count: infinite !important/, '应恢复无限循环');

  assert.match(js, /prefers-reduced-motion: reduce/, '脚本应识别减少动态偏好');
  assert.match(js, /classList\.toggle\('is-playing', playing\)/, '脚本应切换播放类');
  assert.match(js, /aria-pressed/, '脚本应同步 aria-pressed');
});
