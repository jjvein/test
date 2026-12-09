'use strict';

/**
 * 章鱼页动效开关：控制爵士演奏循环的暂停/播放。
 * 未开启「减少动态」时默认播放；开启时默认暂停，点击按钮可显式播放。
 */

(function () {
  const art = document.querySelector('.octopus-art');
  const toggle = document.querySelector('[data-motion-toggle]');
  if (!art || !toggle) return;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const label = toggle.querySelector('[data-motion-label]');
  const icon = toggle.querySelector('.octopus-motion-icon');
  const note = document.querySelector('[data-motion-note]');

  let playing = !reduceMotion.matches;

  function render() {
    art.classList.toggle('is-playing', playing);
    art.classList.toggle('is-paused', !playing && !reduceMotion.matches);
    toggle.setAttribute('aria-pressed', String(playing));
    if (label) label.textContent = playing ? '暂停动效' : '播放演奏动画';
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
