'use strict';

/**
 * 鹈鹕页动效开关：控制骑行循环的暂停/播放。
 * 未开启「减少动态」时默认播放；开启时默认暂停，点击按钮可显式播放。
 */

(function () {
  const art = document.querySelector('.pelican-art');
  const toggle = document.querySelector('[data-motion-toggle]');
  if (!art || !toggle) return;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const label = toggle.querySelector('[data-motion-label]');
  const icon = toggle.querySelector('.pelican-motion-icon');
  const note = document.querySelector('[data-motion-note]');

  let playing = !reduceMotion.matches;

  function render() {
    art.classList.toggle('is-playing', playing);
    art.classList.toggle('is-paused', !playing && !reduceMotion.matches);
    toggle.setAttribute('aria-pressed', String(playing));
    if (label) label.textContent = playing ? '暂停动效' : '播放骑行动画';
    if (icon) icon.textContent = playing ? '❚❚' : '▶';
    if (note) note.hidden = !(reduceMotion.matches && !playing);
  }

  toggle.addEventListener('click', function () {
    playing = !playing;
    render();
  });

  const onPreferenceChange = function (event) {
    playing = !event.matches;
    render();
  };
  if (typeof reduceMotion.addEventListener === 'function') {
    reduceMotion.addEventListener('change', onPreferenceChange);
  }

  render();
})();
