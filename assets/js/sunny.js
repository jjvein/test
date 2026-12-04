'use strict';

(function () {
  const Core = window.SunnyCore;
  const STORAGE_KEY = 'sunny.lang';
  const ROTATOR_INTERVAL = 2400;

  const root = document.documentElement;
  root.classList.remove('no-js');
  root.classList.add('js');

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }

  function init() {
    if (!Core) return;

    const els = {
      canvas: document.getElementById('sunny-canvas'),
      rotator: document.getElementById('rotator-text'),
      langToggle: document.getElementById('lang-toggle'),
      copyBtn: document.getElementById('copy-command'),
      copyLabel: document.getElementById('copy-label'),
      copyStatus: document.getElementById('copy-status'),
      installCount: document.getElementById('install-count'),
      hudParticles: document.getElementById('hud-particles'),
      hudTime: document.getElementById('hud-time'),
      hudPointer: document.getElementById('hud-pointer'),
      hudOrbits: document.getElementById('hud-orbits'),
      dockStatus: document.getElementById('dock-status'),
      snapshotStatus: document.getElementById('snapshot-status'),
      snapshotBtn: document.getElementById('btn-snapshot'),
      resetBtn: document.getElementById('btn-reset'),
      randomBtn: document.getElementById('btn-random'),
      filmDialog: document.getElementById('film-dialog'),
      filmClose: document.getElementById('film-close'),
      themeButtons: Array.from(document.querySelectorAll('.theme-btn')),
    };

    const sliders = {
      particleCount: { input: document.getElementById('ctl-particles'), output: document.getElementById('out-particles') },
      speed: { input: document.getElementById('ctl-speed'), output: document.getElementById('out-speed') },
      corona: { input: document.getElementById('ctl-corona'), output: document.getElementById('out-corona') },
      inclination: { input: document.getElementById('ctl-inclination'), output: document.getElementById('out-inclination') },
      glow: { input: document.getElementById('ctl-glow'), output: document.getElementById('out-glow') },
      pointerForce: { input: document.getElementById('ctl-pointer-force'), output: document.getElementById('out-pointer-force') },
    };

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let translator = Core.createTranslator(Core.I18N, 'zh');
    let state = Core.defaultState();
    state.lang = readStoredLang();
    translator = Core.createTranslator(Core.I18N, state.lang);
    state.pointer = [0, 0];

    let scene = null;
    let copyTimer = 0;
    let rotatorTimer = 0;
    let lastFocus = null;
    let missionStart = 0;

    function t(key, vars) {
      return translator(key, vars);
    }

    function readStoredLang() {
      try {
        const stored = window.localStorage.getItem(STORAGE_KEY);
        if (Core.LANGS.includes(stored)) return stored;
      } catch {
        // storage can be blocked; fall back to default
      }
      return 'zh';
    }

    function storeLang(lang) {
      try {
        window.localStorage.setItem(STORAGE_KEY, lang);
      } catch {
        // ignore unavailable storage
      }
    }

    function applyI18n() {
      translator = Core.createTranslator(Core.I18N, state.lang);
      document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en';
      document.title = t('meta.title');
      const description = document.querySelector('meta[name="description"]');
      if (description) description.setAttribute('content', t('meta.description'));

      document.querySelectorAll('[data-i]').forEach((node) => {
        const key = node.getAttribute('data-i');
        const vars = key === 'install.count'
          ? { count: Core.formatInstallCount(Core.INSTALL_COUNT, state.lang) }
          : undefined;
        node.textContent = t(key, vars);
      });

      document.querySelectorAll('[data-i-aria]').forEach((node) => {
        node.setAttribute('aria-label', t(node.getAttribute('data-i-aria')));
      });

      renderCopy();
      renderPhrase();
      updateHud();
      updateOutputs();
    }

    function renderCopy() {
      const status = state.copy.status;
      if (els.copyLabel) {
        els.copyLabel.textContent = status === 'success' ? t('install.copied') : t('install.copy');
      }
      if (els.copyBtn) {
        els.copyBtn.classList.toggle('is-copied', status === 'success');
        els.copyBtn.classList.toggle('is-error', status === 'error');
      }
      if (els.copyStatus) {
        els.copyStatus.textContent = status === 'success'
          ? t('install.copied')
          : status === 'error'
            ? t('install.copyError')
            : '';
      }
    }

    function renderPhrase() {
      if (!els.rotator) return;
      const list = Core.PHRASES[state.lang];
      els.rotator.textContent = list[state.phraseIndex % list.length];
    }

    function tickPhrase() {
      const list = Core.PHRASES[state.lang];
      state.phraseIndex = Core.nextPhraseIndex(state.phraseIndex, list.length);
      renderPhrase();
      if (els.rotator && !reduceMotion.matches) {
        els.rotator.classList.remove('is-cycling');
        void els.rotator.offsetWidth;
        els.rotator.classList.add('is-cycling');
      }
    }

    function startRotator() {
      stopRotator();
      renderPhrase();
      if (reduceMotion.matches) return;
      rotatorTimer = window.setInterval(tickPhrase, ROTATOR_INTERVAL);
    }

    function stopRotator() {
      if (rotatorTimer) {
        window.clearInterval(rotatorTimer);
        rotatorTimer = 0;
      }
    }

    function formatSliderValue(name) {
      switch (name) {
        case 'particleCount':
          return Core.formatParticleCount(state.particleCount, state.lang);
        case 'inclination':
          return `${Math.round((state.inclination * 180) / Math.PI)}°`;
        default:
          return Number(state[name]).toFixed(2);
      }
    }

    function updateOutputs() {
      Object.keys(sliders).forEach((name) => {
        const pair = sliders[name];
        if (!pair.input || !pair.output) return;
        const text = formatSliderValue(name);
        pair.output.textContent = text;
        pair.input.setAttribute('aria-valuetext', text);
        if (Number(pair.input.value) !== Number(state[name])) {
          pair.input.value = String(state[name]);
        }
      });
    }

    function updateHud() {
      if (els.hudParticles) {
        els.hudParticles.textContent = Core.formatParticleCount(state.particleCount, state.lang);
      }
      if (els.hudTime) {
        els.hudTime.textContent = Core.formatMissionTime(performance.now() - missionStart);
      }
      if (els.hudPointer) {
        els.hudPointer.textContent = Core.formatPointer(state.pointer[0], state.pointer[1]);
      }
      if (els.hudOrbits) {
        els.hudOrbits.textContent = String(Core.orbitCount(state.inclination));
      }
    }

    function applyCssVariables() {
      document.body.style.setProperty('--corona-strength', String(state.corona));
      document.body.style.setProperty('--glow-strength', String(state.glow));
    }

    function sceneParams() {
      return {
        count: state.particleCount,
        speed: state.speed,
        corona: state.corona,
        inclination: state.inclination,
        glow: state.glow,
        pointerForce: state.pointerForce,
      };
    }

    function refreshScene(forceRender) {
      if (!scene || !scene.ok) return;
      scene.setParams(sceneParams());
      if (forceRender || !scene.running) scene.renderOnce();
    }

    function setTheme(themeId) {
      state.theme = Core.themeById(themeId).id;
      document.body.dataset.theme = state.theme;
      els.themeButtons.forEach((button) => {
        const active = button.getAttribute('data-theme') === state.theme;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      if (scene && scene.ok) scene.setTheme(Core.themeById(state.theme));
    }

    function syncControls() {
      updateOutputs();
      els.themeButtons.forEach((button) => {
        const active = button.getAttribute('data-theme') === state.theme;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      applyCssVariables();
      updateHud();
    }

    function enableFallback() {
      document.body.classList.add('sunny--no-webgl');
      Object.values(sliders).forEach((pair) => {
        if (pair.input) pair.input.disabled = true;
      });
      [els.snapshotBtn, els.resetBtn, els.randomBtn].forEach((button) => {
        if (button) button.disabled = true;
      });
      if (els.dockStatus) els.dockStatus.textContent = t('dock.webglOff');
      if (els.hudParticles) els.hudParticles.textContent = '—';
      if (els.hudOrbits) els.hudOrbits.textContent = '—';
    }

    function initScene() {
      if (!window.SunnyGL || !els.canvas) {
        enableFallback();
        return;
      }
      scene = window.SunnyGL.createScene(els.canvas, {
        onContextLost: enableFallback,
      });
      if (!scene.ok) {
        enableFallback();
        return;
      }
      scene.setTheme(Core.themeById(state.theme));
      scene.setParams(sceneParams());
      if (reduceMotion.matches) {
        scene.renderOnce();
      } else {
        scene.start();
      }
      window.addEventListener('resize', () => {
        if (!scene || !scene.ok) return;
        scene.resize();
        if (!scene.running) scene.renderOnce();
      }, { passive: true });
    }

    async function legacyCopy(text) {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '-1000px';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
      area.remove();
      return ok;
    }

    async function copyCommand() {
      const text = (document.getElementById('install-command') || {}).textContent || Core.INSTALL_COMMAND;
      let ok = false;
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(text);
          ok = true;
        } else {
          ok = await legacyCopy(text);
        }
      } catch {
        ok = await legacyCopy(text);
      }
      state.copy = Core.copyFeedbackReducer(state.copy, ok ? 'COPY_SUCCESS' : 'COPY_ERROR');
      renderCopy();
      window.clearTimeout(copyTimer);
      copyTimer = window.setTimeout(() => {
        state.copy = Core.copyFeedbackReducer(state.copy, 'RESET');
        renderCopy();
      }, 2200);
    }

    function announceDock(message) {
      if (els.dockStatus) els.dockStatus.textContent = message;
    }

    function handleSlider(name, rawValue) {
      if (name === 'particleCount') {
        state.particleCount = Core.clampParticleCount(rawValue);
      } else {
        state[name] = Core.clampRange(name, rawValue);
      }
      updateOutputs();
      applyCssVariables();
      updateHud();
      refreshScene();
    }

    function applyStateToScene() {
      if (scene && scene.ok) {
        scene.setTheme(Core.themeById(state.theme));
        scene.setParams(sceneParams());
        if (reduceMotion.matches) scene.renderOnce();
        else if (!scene.running) scene.start();
      }
      syncControls();
    }

    function resetAll() {
      state = Core.resetState(state);
      state.pointer = [0, 0];
      applyStateToScene();
      renderPhrase();
      announceDock(t('dock.resetDone'));
    }

    function randomizeAll() {
      state = Core.randomizeState(Math.random, state);
      state.pointer = [0, 0];
      applyStateToScene();
      renderPhrase();
      announceDock(t('dock.randomized'));
    }

    function downloadSnapshot() {
      if (!scene || !scene.ok) {
        if (els.snapshotStatus) els.snapshotStatus.textContent = t('dock.snapshotError');
        return;
      }
      scene.exportPNG().then((blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = Core.snapshotFilename(state.theme, new Date());
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 2000);
        if (els.snapshotStatus) els.snapshotStatus.textContent = t('dock.snapshotDone');
      }).catch(() => {
        if (els.snapshotStatus) els.snapshotStatus.textContent = t('dock.snapshotError');
      });
    }

    Object.keys(sliders).forEach((name) => {
      const pair = sliders[name];
      if (!pair.input) return;
      pair.input.addEventListener('input', (event) => handleSlider(name, event.target.value));
    });

    if (els.copyBtn) els.copyBtn.addEventListener('click', copyCommand);

    if (els.langToggle) {
      els.langToggle.addEventListener('click', () => {
        state.lang = state.lang === 'zh' ? 'en' : 'zh';
        storeLang(state.lang);
        applyI18n();
        startRotator();
      });
    }

    els.themeButtons.forEach((button) => {
      button.addEventListener('click', () => setTheme(button.getAttribute('data-theme')));
    });

    if (els.resetBtn) els.resetBtn.addEventListener('click', resetAll);
    if (els.randomBtn) els.randomBtn.addEventListener('click', randomizeAll);
    if (els.snapshotBtn) els.snapshotBtn.addEventListener('click', downloadSnapshot);

    document.querySelectorAll('[data-open-film]').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        lastFocus = trigger;
        if (!els.filmDialog) return;
        if (typeof els.filmDialog.showModal === 'function') {
          els.filmDialog.showModal();
        } else {
          els.filmDialog.setAttribute('open', '');
        }
      });
    });

    if (els.filmDialog) {
      els.filmDialog.addEventListener('click', (event) => {
        if (event.target === els.filmDialog) els.filmDialog.close();
      });
      els.filmDialog.addEventListener('close', () => {
        if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
      });
    }

    if (els.filmClose) {
      els.filmClose.addEventListener('click', () => {
        if (els.filmDialog) els.filmDialog.close();
      });
    }

    window.addEventListener('pointermove', (event) => {
      const x = (event.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      const y = 1 - (event.clientY / Math.max(window.innerHeight, 1)) * 2;
      state.pointer = [x, y];
      if (els.hudPointer) els.hudPointer.textContent = Core.formatPointer(x, y);
      if (scene && scene.ok) scene.setPointer(x, y);
    }, { passive: true });

    const onMotionChange = () => {
      if (reduceMotion.matches) {
        if (scene && scene.ok) {
          scene.stop();
          scene.renderOnce();
        }
      } else if (scene && scene.ok) {
        scene.start();
      }
      startRotator();
    };
    if (typeof reduceMotion.addEventListener === 'function') {
      reduceMotion.addEventListener('change', onMotionChange);
    }

    missionStart = performance.now();
    state.phraseIndex = 0;
    applyI18n();
    syncControls();
    initScene();
    startRotator();
    window.setInterval(updateHud, 500);

    if (new URLSearchParams(window.location.search).has('debug')) {
      window.__sunny = {
        getState: () => JSON.parse(JSON.stringify(state)),
        getScene: () => scene,
      };
    }
  }
})();
