'use strict';

(function (global) {
  const MAX_PARTICLES = 260000;
  const FLOATS_PER_PARTICLE = 7;
  const STRIDE = FLOATS_PER_PARTICLE * 4;

  const VERTEX_SHADER = [
    'attribute float aSeed;',
    'attribute float aRadius;',
    'attribute float aAngle;',
    'attribute float aSpeed;',
    'attribute float aIncline;',
    'attribute float aSize;',
    'attribute float aTint;',
    'uniform float uTime;',
    'uniform float uCorona;',
    'uniform float uInclination;',
    'uniform float uGlow;',
    'uniform float uPointerForce;',
    'uniform vec2 uPointer;',
    'uniform vec2 uResolution;',
    'uniform float uPixelRatio;',
    'uniform vec3 uCore;',
    'uniform vec3 uAccent;',
    'varying vec3 vColor;',
    'varying float vAlpha;',
    'void main() {',
    '  float ang = aAngle + uTime * aSpeed;',
    '  float incl = uInclination + aIncline;',
    '  vec2 pos = vec2(cos(ang) * aRadius, sin(ang) * aRadius * cos(incl));',
    '  float tilt = 0.22;',
    '  float ct = cos(tilt);',
    '  float st = sin(tilt);',
    '  pos = vec2(ct * pos.x - st * pos.y, st * pos.x + ct * pos.y);',
    '  vec2 delta = pos - uPointer;',
    '  float dist2 = max(dot(delta, delta), 0.0016);',
    '  float force = uPointerForce * 0.11 / (1.0 + dist2 * 26.0);',
    '  pos += normalize(delta + vec2(0.00001)) * force;',
    '  float aspect = max(uResolution.x / max(uResolution.y, 1.0), 0.2);',
    '  vec2 clip = vec2(pos.x / aspect, pos.y) * 0.86;',
    '  gl_Position = vec4(clip, 0.0, 1.0);',
    '  float depth = 0.5 + 0.5 * sin(ang + aSeed * 6.2831853);',
    '  float radial = clamp(aTint * 0.6 + length(pos) * 0.5, 0.0, 1.0);',
    '  vColor = mix(uCore, uAccent, radial);',
    '  float corona = clamp(uCorona, 0.0, 1.5);',
    '  float glow = clamp(uGlow, 0.0, 1.5);',
    '  vAlpha = (0.09 + 0.38 * depth) * (0.55 + 0.45 * corona) * (0.60 + 0.40 * glow);',
    '  float size = aSize * (0.70 + 0.70 * depth) * (1.0 + glow * 0.9);',
    '  size *= 1.0 + smoothstep(0.45, 1.1, corona) * 0.55;',
    '  gl_PointSize = min(size * 1.6 * uPixelRatio, 12.0);',
    '}',
  ].join('\n');

  const FRAGMENT_SHADER = [
    'precision mediump float;',
    'varying vec3 vColor;',
    'varying float vAlpha;',
    'void main() {',
    '  vec2 offset = gl_PointCoord - vec2(0.5);',
    '  float dist = length(offset);',
    '  float soft = smoothstep(0.5, 0.0, dist);',
    '  float core = smoothstep(0.17, 0.0, dist);',
    '  float alpha = soft * soft * 0.9 + core * 0.5;',
    '  if (alpha < 0.01) discard;',
    '  gl_FragColor = vec4(vColor, alpha * vAlpha);',
    '}',
  ].join('\n');

  function compileShader(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`shader compile failed: ${log}`);
    }
    return shader;
  }

  function createProgram(gl) {
    const program = gl.createProgram();
    const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(`program link failed: ${log}`);
    }
    return program;
  }

  function buildParticleBuffer(gl) {
    const random = mulberry32(0x5eed5a11);
    const data = new Float32Array(MAX_PARTICLES * FLOATS_PER_PARTICLE);
    const bands = 7;
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      const offset = i * FLOATS_PER_PARTICLE;
      const dust = random() < 0.22;
      const band = Math.floor(random() * bands);
      const radius = dust
        ? 0.08 + random() * 0.88
        : 0.28 + (band / (bands - 1)) * 0.60 + (random() - 0.5) * 0.05;
      data[offset] = random();
      data[offset + 1] = radius;
      data[offset + 2] = random() * Math.PI * 2;
      data[offset + 3] = (dust ? 0.06 + random() * 0.16 : 0.16 + random() * 0.3) * (random() < 0.12 ? -1 : 1);
      data[offset + 4] = (random() - 0.5) * 0.18;
      data[offset + 5] = 0.55 + Math.pow(random(), 2.4) * 1.35;
      data[offset + 6] = random();
    }
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return buffer;
  }

  function mulberry32(seed) {
    let state = seed >>> 0;
    return function random() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hexToRgb(hex) {
    if (global.SunnyCore && typeof global.SunnyCore.hexToRgb === 'function') {
      return global.SunnyCore.hexToRgb(hex);
    }
    return [1, 1, 1];
  }

  function createScene(canvas, options = {}) {
    const settings = {
      onContextLost: options.onContextLost || null,
      dpr: options.dpr || null,
    };

    let gl = null;
    try {
      const attributes = {
        alpha: true,
        antialias: false,
        depth: false,
        premultipliedAlpha: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      };
      gl = canvas.getContext('webgl', attributes) || canvas.getContext('experimental-webgl', attributes);
    } catch (error) {
      gl = null;
    }

    if (!gl) {
      return { ok: false, reason: 'no-context' };
    }

    let program;
    let buffer;
    let uniforms = {};
    let attributes = {};
    try {
      program = createProgram(gl);
      buffer = buildParticleBuffer(gl);

      const attributeNames = ['aSeed', 'aRadius', 'aAngle', 'aSpeed', 'aIncline', 'aSize', 'aTint'];
      attributeNames.forEach((name, index) => {
        attributes[name] = gl.getAttribLocation(program, name);
        gl.enableVertexAttribArray(attributes[name]);
        gl.vertexAttribPointer(attributes[name], 1, gl.FLOAT, false, STRIDE, index * 4);
      });

      const uniformNames = [
        'uTime', 'uCorona', 'uInclination', 'uGlow', 'uPointerForce',
        'uPointer', 'uResolution', 'uPixelRatio', 'uCore', 'uAccent',
      ];
      uniformNames.forEach((name) => {
        uniforms[name] = gl.getUniformLocation(program, name);
      });

      gl.useProgram(program);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.clearColor(0, 0, 0, 0);
    } catch (error) {
      return { ok: false, reason: 'init-failed', message: error && error.message };
    }

    const params = {
      count: 160000,
      speed: 1,
      corona: 0.8,
      inclination: 0.55,
      glow: 0.7,
      pointerForce: 0.65,
      theme: { core: '#ffd9a0', accent: '#ff8a3d', glow: '#ffb347' },
    };

    let phase = 0;
    let running = false;
    let rafId = 0;
    let lastTs = 0;
    let pointerTarget = [0, 0];
    let pointerCurrent = [0, 0];
    let destroyed = false;

    const rendererInfo = (() => {
      try {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
      } catch {
        return '';
      }
    })();

    function applyTheme(theme) {
      if (theme && theme.core && theme.accent) {
        params.theme = theme;
      }
      const core = hexToRgb(params.theme.core);
      const accent = hexToRgb(params.theme.accent);
      gl.uniform3f(uniforms.uCore, core[0], core[1], core[2]);
      gl.uniform3f(uniforms.uAccent, accent[0], accent[1], accent[2]);
    }

    function resize() {
      const dpr = Math.min(settings.dpr || global.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.round((canvas.clientWidth || 1280) * dpr));
      const height = Math.max(1, Math.round((canvas.clientHeight || 720) * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uniforms.uResolution, canvas.width, canvas.height);
      gl.uniform1f(uniforms.uPixelRatio, dpr);
    }

    function applyPointerUniform() {
      const aspect = Math.max(canvas.width / Math.max(canvas.height, 1), 0.2);
      gl.uniform2f(uniforms.uPointer, pointerCurrent[0] * aspect, pointerCurrent[1]);
      gl.uniform1f(uniforms.uPointerForce, params.pointerForce);
    }

    function draw() {
      gl.clear(gl.COLOR_BUFFER_BIT);
      applyPointerUniform();
      gl.uniform1f(uniforms.uTime, phase);
      gl.uniform1f(uniforms.uCorona, params.corona);
      gl.uniform1f(uniforms.uInclination, params.inclination);
      gl.uniform1f(uniforms.uGlow, params.glow);
      const count = Math.max(0, Math.min(Math.round(params.count), MAX_PARTICLES));
      gl.drawArrays(gl.POINTS, 0, count);
    }

    function frame(timestamp) {
      if (!running) return;
      if (!lastTs) lastTs = timestamp;
      const delta = Math.min(0.06, Math.max(0, (timestamp - lastTs) / 1000));
      lastTs = timestamp;
      phase += delta * params.speed;
      const ease = Math.min(1, delta * 7 + 0.02);
      pointerCurrent[0] += (pointerTarget[0] - pointerCurrent[0]) * ease;
      pointerCurrent[1] += (pointerTarget[1] - pointerCurrent[1]) * ease;
      draw();
      rafId = global.requestAnimationFrame(frame);
    }

    function start() {
      if (running || destroyed) return;
      running = true;
      lastTs = 0;
      rafId = global.requestAnimationFrame(frame);
    }

    function stop() {
      running = false;
      if (rafId) {
        global.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    function renderOnce() {
      pointerCurrent[0] = pointerTarget[0];
      pointerCurrent[1] = pointerTarget[1];
      draw();
    }

    function setParams(next) {
      if (!next) return;
      if (Number.isFinite(next.count)) params.count = next.count;
      if (Number.isFinite(next.speed)) params.speed = next.speed;
      if (Number.isFinite(next.corona)) params.corona = next.corona;
      if (Number.isFinite(next.inclination)) params.inclination = next.inclination;
      if (Number.isFinite(next.glow)) params.glow = next.glow;
      if (Number.isFinite(next.pointerForce)) params.pointerForce = next.pointerForce;
    }

    function setTheme(theme) {
      applyTheme(theme);
      if (!running) renderOnce();
    }

    function setPointer(x, y) {
      pointerTarget[0] = Math.max(-1.6, Math.min(1.6, Number(x) || 0));
      pointerTarget[1] = Math.max(-1.6, Math.min(1.6, Number(y) || 0));
      if (!running) renderOnce();
    }

    function exportPNG() {
      renderOnce();
      return new Promise((resolve, reject) => {
        if (typeof canvas.toBlob !== 'function') {
          reject(new Error('canvas.toBlob unavailable'));
          return;
        }
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error('toBlob returned null'));
        }, 'image/png');
      });
    }

    function destroy() {
      destroyed = true;
      stop();
      try {
        if (buffer) gl.deleteBuffer(buffer);
        if (program) gl.deleteProgram(program);
      } catch {
        // context may already be gone
      }
    }

    function handleContextLost(event) {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      stop();
      if (settings.onContextLost) settings.onContextLost();
    }

    canvas.addEventListener('webglcontextlost', handleContextLost, false);

    gl.useProgram(program);
    resize();
    applyTheme(params.theme);
    renderOnce();

    return {
      ok: true,
      renderer: rendererInfo,
      canvas,
      start,
      stop,
      renderOnce,
      resize,
      setParams,
      setTheme,
      setPointer,
      exportPNG,
      destroy,
      get running() {
        return running;
      },
      get phase() {
        return phase;
      },
    };
  }

  const api = { createScene, MAX_PARTICLES, VERTEX_SHADER, FRAGMENT_SHADER };
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    global.SunnyGL = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
