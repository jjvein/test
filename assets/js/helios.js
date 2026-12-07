/* HELIOS 太阳表面观测台 · WebGL 渲染与交互控制器 */
(function () {
  'use strict';

  var core = window.HeliosCore;
  var shaders = window.HeliosShaders;
  var DEG = Math.PI / 180;
  var UNIFORM_NAMES = [
    'uTime', 'uAspect', 'uFov', 'uCamLon', 'uCamLat',
    'uCore', 'uMid', 'uEdge', 'uCorona', 'uFlare', 'uBg',
    'uGranuleScale', 'uConvection', 'uSpotCount', 'uLimb',
    'uCoronaStrength', 'uActivity', 'uDetail', 'uGrain', 'uMotion', 'uFlares',
  ];

  if (!core || !shaders) {
    return;
  }

  var canvas = document.getElementById('helios-canvas');
  var fallback = document.getElementById('webgl-fallback');
  var soundToggle = document.getElementById('sound-toggle');
  var fullscreenToggle = document.getElementById('fullscreen-toggle');
  var flareLogEl = document.getElementById('flare-log');
  var flareLogEmpty = document.getElementById('flare-log-empty');
  var telemetry = {
    temperature: document.getElementById('telemetry-temperature'),
    granules: document.getElementById('telemetry-granules'),
    rotation: document.getElementById('telemetry-rotation'),
    zoom: document.getElementById('telemetry-zoom'),
    band: document.getElementById('telemetry-band'),
    activity: document.getElementById('telemetry-activity'),
  };
  var hudTime = document.getElementById('hud-time');
  var hudCoords = document.getElementById('hud-coords');
  var toastEl = document.getElementById('toast');
  var bandSelect = document.getElementById('band-select');
  var qualitySelect = document.getElementById('quality-select');
  var flareButton = document.getElementById('flare-button');
  var pauseButton = document.getElementById('pause-button');
  var resetButton = document.getElementById('reset-button');
  var randomButton = document.getElementById('random-button');
  var snapshotButton = document.getElementById('snapshot-button');
  var sliderInputs = Array.prototype.slice.call(document.querySelectorAll('[data-param]'));

  var gl = null;
  var program = null;
  var uniforms = {};
  var buffer = null;
  var rendererName = 'n/a';

  var state = {
    params: core.defaultParams(),
    camera: Object.assign({}, core.DEFAULT_CAMERA),
    band: 'white',
    quality: 'standard',
    log: [],
    activeFlares: [],
    paused: false,
    reducedMotion: false,
    soundOn: false,
    missionElapsed: 0,
    simTime: 0,
  };

  var motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var pointerState = { dragging: false, id: null, x: 0, y: 0, moved: 0, lastX: 0, lastY: 0 };
  var inertia = { lon: 0, lat: 0 };
  var toastTimer = 0;
  var lastTelemetry = 0;
  var audio = null;

  function bandById(id) {
    for (var i = 0; i < core.BANDS.length; i++) {
      if (core.BANDS[i].id === id) return core.BANDS[i];
    }
    return core.BANDS[0];
  }

  function hexToRgb(hex) {
    var value = parseInt(hex.slice(1), 16);
    return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
  }

  function toast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toastEl.classList.remove('is-visible');
    }, 2600);
  }

  function compileShader(type, source) {
    var shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      var log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error('Shader compile failed: ' + log);
    }
    return shader;
  }

  function buildProgram() {
    var vertex = compileShader(gl.VERTEX_SHADER, shaders.vertex);
    var fragment = compileShader(gl.FRAGMENT_SHADER, shaders.fragment);
    var prog = gl.createProgram();
    gl.attachShader(prog, vertex);
    gl.attachShader(prog, fragment);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error('Program link failed: ' + gl.getProgramInfoLog(prog));
    }
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    return prog;
  }

  function setupGl() {
    var attributes = {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    };
    gl =
      canvas.getContext('webgl2', attributes) ||
      canvas.getContext('webgl', attributes) ||
      canvas.getContext('experimental-webgl', attributes);
    if (!gl) return false;

    try {
      program = buildProgram();
    } catch (error) {
      console.error('[helios] ' + error.message);
      gl = null;
      return false;
    }

    uniforms = {};
    UNIFORM_NAMES.forEach(function (name) {
      uniforms[name] = gl.getUniformLocation(program, name);
    });

    buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var position = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    gl.useProgram(program);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    rendererName = String(gl.getParameter(gl.VERSION)) + ' · ' + String(gl.getParameter(gl.RENDERER));
    return true;
  }

  function enableFallback() {
    document.body.classList.add('no-webgl');
    fallback.hidden = false;
    document.querySelectorAll('.dock input, .dock select, .dock button').forEach(function (el) {
      el.disabled = true;
    });
    if (telemetry.activity) telemetry.activity.textContent = '静态视图';
  }

  function resizeCanvas() {
    if (!gl) return;
    var dpr = Math.min(window.devicePixelRatio || 1, core.QUALITY[state.quality].dpr);
    var width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    var height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    }
  }

  function flareUniformData() {
    var data = new Float32Array(16);
    for (var i = 0; i < 4; i++) {
      var flare = state.activeFlares[i];
      if (!flare) continue;
      data[i * 4] = flare.lat * DEG;
      data[i * 4 + 1] = flare.lon * DEG;
      data[i * 4 + 2] = flare.simStartedAt;
      data[i * 4 + 3] = flare.energy;
    }
    return data;
  }

  function render() {
    if (!gl || !program) return;
    resizeCanvas();
    var quality = core.QUALITY[state.quality];
    var band = bandById(state.band);
    var p = state.params;

    gl.useProgram(program);
    gl.uniform1f(uniforms.uTime, state.simTime);
    gl.uniform1f(uniforms.uAspect, canvas.width / Math.max(1, canvas.height));
    gl.uniform1f(uniforms.uFov, state.camera.fov * DEG);
    gl.uniform1f(uniforms.uCamLon, state.camera.lon * DEG);
    gl.uniform1f(uniforms.uCamLat, state.camera.lat * DEG);
    gl.uniform3fv(uniforms.uCore, hexToRgb(band.core));
    gl.uniform3fv(uniforms.uMid, hexToRgb(band.mid));
    gl.uniform3fv(uniforms.uEdge, hexToRgb(band.edge));
    gl.uniform3fv(uniforms.uCorona, hexToRgb(band.corona));
    gl.uniform3fv(uniforms.uFlare, hexToRgb(band.flare));
    gl.uniform3fv(uniforms.uBg, hexToRgb(band.bg));
    gl.uniform1f(uniforms.uGranuleScale, p.granuleScale);
    gl.uniform1f(uniforms.uConvection, p.convection);
    gl.uniform1f(uniforms.uSpotCount, p.spotCount);
    gl.uniform1f(uniforms.uLimb, p.limbDarkening);
    gl.uniform1f(uniforms.uCoronaStrength, p.corona);
    gl.uniform1f(uniforms.uActivity, p.flareActivity);
    gl.uniform1f(uniforms.uDetail, quality.detail);
    gl.uniform1f(uniforms.uGrain, quality.grain);
    gl.uniform1f(uniforms.uMotion, state.reducedMotion ? 0.12 : 1);
    gl.uniform4fv(uniforms.uFlares, flareUniformData());

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function activityNow() {
    return core.deriveActivity({
      flares: state.log,
      now: Date.now(),
      activityLevel: state.params.flareActivity,
    });
  }

  function applyActivity() {
    var activity = activityNow();
    document.body.dataset.activity = activity.state;
    if (telemetry.activity) telemetry.activity.textContent = activity.label;
  }

  function renderFlareLog() {
    flareLogEl.textContent = '';
    state.log.forEach(function (flare) {
      var item = document.createElement('li');
      var grade = document.createElement('span');
      grade.className = 'flare-grade flare-grade--' + flare.grade.toLowerCase();
      grade.textContent = flare.grade;
      var time = document.createElement('span');
      time.textContent = core.formatMissionTime((flare.missionAt || 0) * 1000);
      var coord = document.createElement('span');
      coord.className = 'flare-coord';
      coord.textContent = core.formatCoord(flare.lat, flare.lon);
      item.appendChild(grade);
      item.appendChild(time);
      item.appendChild(coord);
      flareLogEl.appendChild(item);
    });
    flareLogEmpty.hidden = state.log.length > 0;
  }

  function addFlare(lat, lon, energy) {
    var flare = core.createFlare({
      lat: lat,
      lon: lon,
      energy: energy,
      startedAt: Date.now(),
      simStartedAt: state.simTime,
    });
    flare.missionAt = state.missionElapsed;
    state.log = core.appendFlareLog(state.log, flare, core.FLARE_LOG_LIMIT);
    state.activeFlares.push(flare);
    if (state.activeFlares.length > 4) state.activeFlares.shift();
    renderFlareLog();
    applyActivity();
    updateTelemetry(performance.now(), true);
    toast('耀斑 ' + flare.grade + ' 级 · ' + core.formatCoord(flare.lat, flare.lon));
    return flare;
  }

  function randomEnergy() {
    var base = 0.18 + Math.random() * 0.62 + state.params.flareActivity * 0.22;
    return core.clamp(base, 0, 1);
  }

  function triggerFlareFromButton() {
    var spot = core.visibleFlareSpot(state.camera, Math.random);
    addFlare(spot.lat, spot.lon, randomEnergy());
  }

  function triggerFlareAtPointer(clientX, clientY) {
    var rect = canvas.getBoundingClientRect();
    var hit = core.projectScreenToSphere({
      x: clientX - rect.left,
      y: clientY - rect.top,
      width: rect.width,
      height: rect.height,
      fov: state.camera.fov,
      lon: state.camera.lon,
      lat: state.camera.lat,
    });
    if (!hit) {
      toast('未命中日面，请点击太阳盘面');
      return;
    }
    addFlare(hit.lat, hit.lon, randomEnergy());
  }

  function syncControlsFromParams() {
    sliderInputs.forEach(function (input) {
      var key = input.getAttribute('data-param');
      var value = state.params[key];
      input.value = String(value);
      var output = document.getElementById('out-' + key);
      if (output) output.textContent = key === 'spotCount' ? String(value) : Number(value).toFixed(2);
    });
  }

  function setPaused(paused) {
    state.paused = paused;
    pauseButton.setAttribute('aria-pressed', String(paused));
    pauseButton.textContent = paused ? '继续' : '暂停';
    canvas.classList.toggle('is-paused', paused);
  }

  function resetScene() {
    state.params = core.defaultParams();
    state.camera = Object.assign({}, core.DEFAULT_CAMERA);
    state.log = [];
    state.activeFlares = [];
    state.missionElapsed = 0;
    state.simTime = 0;
    inertia.lon = 0;
    inertia.lat = 0;
    setPaused(false);
    syncControlsFromParams();
    renderFlareLog();
    applyActivity();
    updateTelemetry(performance.now(), true);
    toast('观测参数已重置');
  }

  function randomizeScene() {
    state.params = core.randomizeParams(Math.floor(Math.random() * 0x7fffffff));
    syncControlsFromParams();
    applyActivity();
    updateTelemetry(performance.now(), true);
    toast('已随机化观测参数');
  }

  function exportSnapshot() {
    render();
    if (!canvas.toBlob) {
      toast('当前浏览器不支持快照导出');
      return;
    }
    canvas.toBlob(function (blob) {
      if (!blob) {
        toast('快照生成失败');
        return;
      }
      var url = URL.createObjectURL(blob);
      var link = document.createElement('a');
      link.href = url;
      link.download = 'helios-' + Date.now() + '.png';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 2000);
      toast('快照已导出 PNG');
    }, 'image/png');
  }

  function updateTelemetry(now, force) {
    var stamp = Number(now) || 0;
    if (!force && stamp - lastTelemetry < 180) return;
    lastTelemetry = stamp;

    var p = state.params;
    var band = bandById(state.band);
    telemetry.temperature.textContent = Math.round(5772 + (p.convection - 0.5) * 620) + ' K';
    telemetry.granules.textContent = Math.round(180 + p.granuleScale * 620 + p.convection * 260) + ' 个';
    telemetry.rotation.textContent = (25.4 / (0.25 + p.rotation * 1.75)).toFixed(1) + ' 天';
    telemetry.zoom.textContent = (58 / state.camera.fov).toFixed(2) + '×';
    telemetry.band.textContent = band.label + ' · ' + band.detail;
    hudTime.textContent = core.formatMissionTime(state.missionElapsed * 1000);
    hudCoords.textContent = core.formatCoord(state.camera.lat, state.camera.lon);
    canvas.setAttribute(
      'aria-label',
      '太阳表面实时视图：' + band.label + '波段，视场 ' + state.camera.fov.toFixed(0) +
        ' 度，中心坐标 ' + core.formatCoord(state.camera.lat, state.camera.lon) +
        '，活动状态 ' + activityNow().label + '。拖拽旋转，滚轮缩放，点击日面触发耀斑。',
    );
    applyActivity();
  }

  function applyQuality() {
    render();
  }

  function loop(now) {
    var last = loop.previous || now;
    var dt = Math.min(0.06, Math.max(0, (now - last) / 1000));
    loop.previous = now;

    if (!state.paused) {
      state.missionElapsed += dt;
      state.simTime += dt * (state.reducedMotion ? 0.12 : 1);
    }

    if (!pointerState.dragging && !state.reducedMotion) {
      state.camera.lon = core.normalizeLon(state.camera.lon + inertia.lon * dt);
      state.camera.lat = core.clamp(state.camera.lat + inertia.lat * dt, -core.CAMERA_LIMITS.latMax, core.CAMERA_LIMITS.latMax);
      var damping = Math.exp(-2.6 * dt);
      inertia.lon *= damping;
      inertia.lat *= damping;
      if (Math.abs(inertia.lon) < 0.01) inertia.lon = 0;
      if (Math.abs(inertia.lat) < 0.01) inertia.lat = 0;
    }

    if (!state.paused && !pointerState.dragging && state.params.rotation > 0) {
      var drift = state.params.rotation * 1.1 * dt * (state.reducedMotion ? 0.12 : 1);
      state.camera.lon = core.normalizeLon(state.camera.lon + drift);
    }

    render();
    updateTelemetry(now, false);
    requestAnimationFrame(loop);
  }

  function onPointerDown(event) {
    if (event.button !== undefined && event.button !== 0) return;
    pointerState.dragging = true;
    pointerState.id = event.pointerId;
    pointerState.x = event.clientX;
    pointerState.y = event.clientY;
    pointerState.lastX = event.clientX;
    pointerState.lastY = event.clientY;
    pointerState.moved = 0;
    inertia.lon = 0;
    inertia.lat = 0;
    if (canvas.setPointerCapture) {
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch (error) {
        /* 忽略不支持指针捕获的环境 */
      }
    }
    canvas.classList.add('is-dragging');
  }

  function onPointerMove(event) {
    if (!pointerState.dragging) return;
    var dx = event.clientX - pointerState.lastX;
    var dy = event.clientY - pointerState.lastY;
    pointerState.lastX = event.clientX;
    pointerState.lastY = event.clientY;
    pointerState.moved += Math.abs(dx) + Math.abs(dy);
    state.camera.lon = core.normalizeLon(state.camera.lon + dx * 0.22);
    state.camera.lat = core.clamp(state.camera.lat - dy * 0.22, -core.CAMERA_LIMITS.latMax, core.CAMERA_LIMITS.latMax);
    inertia.lon = dx * 0.22 * 22;
    inertia.lat = -dy * 0.22 * 22;
    canvas.classList.add('is-dragging');
  }

  function onPointerUp(event) {
    if (!pointerState.dragging) return;
    var wasClick = pointerState.moved < 6;
    pointerState.dragging = false;
    canvas.classList.remove('is-dragging');
    if (canvas.releasePointerCapture) {
      try {
        canvas.releasePointerCapture(event.pointerId);
      } catch (error) {
        /* 指针捕获可能已释放 */
      }
    }
    if (wasClick) {
      triggerFlareAtPointer(event.clientX, event.clientY);
    } else {
      if (state.reducedMotion) {
        inertia.lon = 0;
        inertia.lat = 0;
      }
      updateTelemetry(performance.now(), true);
    }
  }

  function onWheel(event) {
    event.preventDefault();
    state.camera.fov = core.clampFov(state.camera.fov + event.deltaY * 0.03);
    updateTelemetry(performance.now(), true);
  }

  function onCanvasKeyDown(event) {
    var step = 4;
    var handled = true;
    switch (event.key) {
      case 'ArrowLeft':
        state.camera.lon = core.normalizeLon(state.camera.lon - step);
        break;
      case 'ArrowRight':
        state.camera.lon = core.normalizeLon(state.camera.lon + step);
        break;
      case 'ArrowUp':
        state.camera.lat = core.clamp(state.camera.lat + step, -core.CAMERA_LIMITS.latMax, core.CAMERA_LIMITS.latMax);
        break;
      case 'ArrowDown':
        state.camera.lat = core.clamp(state.camera.lat - step, -core.CAMERA_LIMITS.latMax, core.CAMERA_LIMITS.latMax);
        break;
      case '+':
      case '=':
        state.camera.fov = core.clampFov(state.camera.fov - 4);
        break;
      case '-':
        state.camera.fov = core.clampFov(state.camera.fov + 4);
        break;
      case 'Enter':
      case ' ':
        triggerFlareFromButton();
        break;
      default:
        handled = false;
    }
    if (handled) {
      event.preventDefault();
      updateTelemetry(performance.now(), true);
    }
  }

  function toggleSound() {
    try {
      if (!audio) {
        var AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) {
          toast('当前浏览器不支持音频输出');
          return;
        }
        var context = new AudioContextClass();
        var master = context.createGain();
        master.gain.value = 0;
        master.connect(context.destination);

        var hum = context.createOscillator();
        hum.type = 'sine';
        hum.frequency.value = 55;
        var humGain = context.createGain();
        humGain.gain.value = 0.55;
        hum.connect(humGain).connect(master);

        var shimmer = context.createOscillator();
        shimmer.type = 'triangle';
        shimmer.frequency.value = 82.4;
        var shimmerGain = context.createGain();
        shimmerGain.gain.value = 0.18;
        shimmer.connect(shimmerGain).connect(master);

        var length = Math.floor(context.sampleRate * 2);
        var noiseBuffer = context.createBuffer(1, length, context.sampleRate);
        var channel = noiseBuffer.getChannelData(0);
        for (var i = 0; i < length; i++) {
          channel[i] = (Math.random() * 2 - 1) * 0.35;
        }
        var noise = context.createBufferSource();
        noise.buffer = noiseBuffer;
        noise.loop = true;
        var filter = context.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 420;
        var noiseGain = context.createGain();
        noiseGain.gain.value = 0.5;
        noise.connect(filter).connect(noiseGain).connect(master);

        hum.start();
        shimmer.start();
        noise.start();
        audio = { context: context, master: master };
      }

      if (audio.context.state === 'suspended') {
        audio.context.resume();
      }
      state.soundOn = !state.soundOn;
      audio.master.gain.setTargetAtTime(state.soundOn ? 0.05 : 0, audio.context.currentTime, 0.15);
      soundToggle.setAttribute('aria-pressed', String(state.soundOn));
      soundToggle.setAttribute('aria-label', state.soundOn ? '关闭声音' : '开启声音');
      toast(state.soundOn ? '环境音已开启' : '环境音已关闭');
    } catch (error) {
      toast('音频初始化失败');
    }
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      if (document.exitFullscreen) document.exitFullscreen();
      return;
    }
    var target = document.documentElement;
    if (target.requestFullscreen) {
      target.requestFullscreen().catch(function () {
        toast('当前环境不允许全屏');
      });
    } else {
      toast('当前浏览器不支持全屏');
    }
  }

  function updateFullscreenState() {
    var active = Boolean(document.fullscreenElement);
    fullscreenToggle.setAttribute('aria-pressed', String(active));
    fullscreenToggle.setAttribute('aria-label', active ? '退出全屏' : '进入全屏');
  }

  function bindEvents() {
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('keydown', onCanvasKeyDown);

    sliderInputs.forEach(function (input) {
      input.addEventListener('input', function () {
        var key = input.getAttribute('data-param');
        var next = Object.assign({}, state.params);
        next[key] = Number(input.value);
        state.params = core.clampParams(next);
        var output = document.getElementById('out-' + key);
        if (output) output.textContent = key === 'spotCount' ? String(state.params[key]) : Number(state.params[key]).toFixed(2);
        applyActivity();
      });
    });

    bandSelect.addEventListener('change', function () {
      state.band = bandSelect.value;
      updateTelemetry(performance.now(), true);
      toast(bandById(state.band).description);
    });

    qualitySelect.addEventListener('change', function () {
      state.quality = qualitySelect.value;
      applyQuality();
      toast('画质档位：' + core.QUALITY[state.quality].label);
    });

    flareButton.addEventListener('click', triggerFlareFromButton);
    pauseButton.addEventListener('click', function () {
      setPaused(!state.paused);
      toast(state.paused ? '观测已暂停' : '观测继续');
    });
    resetButton.addEventListener('click', resetScene);
    randomButton.addEventListener('click', randomizeScene);
    snapshotButton.addEventListener('click', exportSnapshot);
    soundToggle.addEventListener('click', toggleSound);
    fullscreenToggle.addEventListener('click', toggleFullscreen);
    document.addEventListener('fullscreenchange', updateFullscreenState);

    canvas.addEventListener('webglcontextlost', function (event) {
      event.preventDefault();
      toast('WebGL 上下文丢失，正在等待恢复');
    });
    canvas.addEventListener('webglcontextrestored', function () {
      if (setupGl()) {
        toast('WebGL 上下文已恢复');
      }
    });

    if (motionQuery) {
      var handler = function (event) {
        state.reducedMotion = event.matches;
        document.body.dataset.reducedMotion = String(event.matches);
        toast(event.matches ? '已启用减少动态效果' : '动效已恢复');
      };
      if (motionQuery.addEventListener) motionQuery.addEventListener('change', handler);
      else if (motionQuery.addListener) motionQuery.addListener(handler);
    }

    if (window.ResizeObserver) {
      new ResizeObserver(function () {
        resizeCanvas();
      }).observe(canvas);
    }
  }

  function init() {
    state.reducedMotion = motionQuery ? motionQuery.matches : false;
    document.body.dataset.reducedMotion = String(state.reducedMotion);
    state.params = core.clampParams(state.params);
    syncControlsFromParams();
    renderFlareLog();
    applyActivity();

    if (!setupGl()) {
      enableFallback();
      return;
    }

    bindEvents();
    resizeCanvas();
    updateTelemetry(performance.now(), true);
    requestAnimationFrame(loop);
  }

  window.__helios = {
    getState: function () {
      return {
        params: Object.assign({}, state.params),
        camera: Object.assign({}, state.camera),
        band: state.band,
        quality: state.quality,
        paused: state.paused,
        reducedMotion: state.reducedMotion,
        log: state.log.slice(),
        activity: document.body.dataset.activity || 'quiet',
        renderer: rendererName,
      };
    },
    renderer: function () {
      return rendererName;
    },
  };

  init();
})();
