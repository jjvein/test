'use strict';

(function initAurora() {
  const canvas = document.getElementById('aurora-canvas');
  const stage = document.getElementById('aurora-stage');
  const fallback = document.getElementById('webgl-fallback');
  const titleOverlay = document.getElementById('aurora-title-overlay');
  const speedInput = document.getElementById('speedRange');
  const intensityInput = document.getElementById('intensityRange');
  const toggleTitle = document.getElementById('toggleTitle');
  const replayBtn = document.getElementById('replayBtn');

  if (!canvas || !stage) return;

  const VERTEX_SHADER = `
attribute vec2 a_position;
varying vec2 v_uv;
void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

  const FRAGMENT_SHADER = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

varying vec2 v_uv;
uniform vec2 u_resolution;
uniform float u_time;
uniform vec2 u_mouse;
uniform float u_intensity;

vec3 permute(vec3 x) {
  return mod(((x * 34.0) + 1.0) * x, 289.0);
}

float snoise(vec2 v) {
  const vec4 C = vec4(
    0.211324865405187,
    0.366025403784439,
    -0.577350269189626,
    0.024390243902439
  );
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute(
    permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0)
  );
  vec3 m = max(
    0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)),
    0.0
  );
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

float fbm(vec2 p) {
  float value = 0.0;
  float amplitude = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    value += amplitude * snoise(p);
    p = rot * p * 2.02;
    amplitude *= 0.5;
  }
  return value;
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float starField(vec2 p, float time) {
  vec2 grid = floor(p);
  vec2 cell = fract(p);
  float glow = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 offset = vec2(float(x), float(y));
      vec2 id = grid + offset;
      float seed = hash21(id);
      if (seed > 0.86) {
        vec2 pos = offset + vec2(hash21(id + 1.7), hash21(id + 5.3));
        float dist = length(cell - pos);
        float twinkle = 0.55 + 0.45 * sin(time * 2.1 + seed * 43.0);
        float size = 0.05 + 0.05 * hash21(id + 9.1);
        glow += (1.0 - smoothstep(0.0, size * 2.2, dist)) * twinkle * (0.4 + 0.6 * seed);
      }
    }
  }
  return glow;
}

float horizonAt(float x) {
  float broad = fbm(vec2(x * 2.4, 3.7));
  float detail = fbm(vec2(x * 7.3, 9.1));
  return 0.17 + 0.075 * broad + 0.028 * detail;
}

vec3 curtainColor(float layer, float height) {
  vec3 green = vec3(0.16, 0.95, 0.52);
  vec3 cyan = vec3(0.14, 0.78, 0.96);
  vec3 violet = vec3(0.62, 0.32, 1.0);
  vec3 color = mix(green, cyan, clamp(height * 1.35 + layer * 0.12, 0.0, 1.0));
  color = mix(color, violet, smoothstep(0.55, 1.0, height) * 0.65 + layer * 0.08);
  return color;
}

void main() {
  vec2 uv = v_uv;
  float aspect = u_resolution.x / max(u_resolution.y, 1.0);
  vec2 p = vec2(uv.x * aspect, uv.y);

  float horizon = horizonAt(p.x);
  float skyMask = smoothstep(horizon - 0.012, horizon + 0.02, uv.y);

  vec3 color = vec3(0.012, 0.024, 0.062);
  color += vec3(0.02, 0.05, 0.11) * (1.0 - smoothstep(0.2, 0.95, uv.y));

  float stars = starField(p * 48.0, u_time);
  color += vec3(0.78, 0.88, 1.0) * stars * 0.85 * skyMask;

  float mouseX = u_mouse.x;
  float mouseY = u_mouse.y;
  float breathGlobal = 0.82 + 0.18 * sin(u_time * 0.55);

  for (int i = 0; i < 4; i++) {
    float layer = float(i);
    float t = u_time * (0.55 + 0.1 * layer);

    float warp = fbm(
      vec2(p.x * 1.25 + t * 0.12 + layer * 2.3, layer * 1.9 + t * 0.09)
    );
    float sway =
      sin(p.x * (2.1 + layer * 0.55) + t * 0.42 + warp * 2.6) * 0.14 +
      mouseX * (0.12 + 0.05 * layer) +
      (layer - 1.5) * 0.2;
    float centerX = 0.5 * aspect + sway - mouseX * 0.04;

    float dx = p.x - centerX;
    float width = 0.11 + 0.045 * layer + 0.015 * abs(mouseY);
    float curtain = exp(-(dx * dx) / (width * width));

    float rays = fbm(
      vec2(
        p.x * 12.0 + warp * 3.4 + layer * 3.1 + mouseY * 0.9,
        t * 0.22 + uv.y * 1.4
      )
    );
    rays = 0.5 + 0.5 * rays;
    float fineRays = 0.75 + 0.25 * sin(p.x * 46.0 + warp * 6.0 + t * 1.4);

    float topFade = smoothstep(horizon + 0.02, 0.58, uv.y);
    float capFade = 1.0 - smoothstep(0.78, 1.02, uv.y) * 0.55;
    float vertical = topFade * capFade;

    float flow = 0.72 + 0.28 * sin(t * 0.85 + layer * 1.6 + uv.y * 3.2);
    float breath = 0.78 + 0.22 * sin(t * 0.62 + layer * 2.1);

    float alpha = curtain * rays * fineRays * vertical * flow * breath;
    vec3 tint = curtainColor(layer, uv.y);

    color += tint * alpha * 0.95 * breathGlobal * u_intensity;
    color += tint * exp(-(dx * dx) / (width * width * 5.0)) * 0.1 * breath * u_intensity * vertical;
  }

  float ridgeHighlight = (1.0 - smoothstep(horizon, horizon + 0.012, uv.y)) * 0.05;
  vec3 ridgeColor = vec3(0.015, 0.028, 0.055);
  float mountainMask = 1.0 - smoothstep(horizon - 0.006, horizon + 0.008, uv.y);
  color = mix(color, ridgeColor, mountainMask);
  color += vec3(0.12, 0.42, 0.38) * ridgeHighlight * skyMask * 0.5;

  float vignette = 1.0 - smoothstep(0.42, 1.35, length((uv - 0.5) * vec2(1.1, 1.0)));
  color *= 0.55 + 0.45 * vignette;

  gl_FragColor = vec4(color, 1.0);
}
`;

  const state = {
    speed: 1,
    intensity: 1,
    elapsed: 0,
    targetMouse: { x: 0, y: 0 },
    mouse: { x: 0, y: 0 },
    rafId: 0,
    running: false,
  };

  function showFallback(message) {
    if (!fallback) return;
    fallback.hidden = false;
    canvas.setAttribute('data-webgl', 'unavailable');
    if (message) {
      const text = fallback.querySelector('p');
      if (text) text.textContent = message;
    }
  }

  let gl = null;
  try {
    gl =
      canvas.getContext('webgl2', { antialias: false, alpha: false }) ||
      canvas.getContext('webgl', { antialias: false, alpha: false }) ||
      canvas.getContext('experimental-webgl');
  } catch (error) {
    gl = null;
  }

  if (!gl) {
    showFallback();
    return;
  }

  function compileShader(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const info = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error('shader compile failed: ' + info);
    }
    return shader;
  }

  let program;
  try {
    const vertex = compileShader(gl.VERTEX_SHADER, VERTEX_SHADER);
    const fragment = compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const info = gl.getProgramInfoLog(program);
      throw new Error('program link failed: ' + info);
    }
    gl.useProgram(program);
  } catch (error) {
    console.warn('[AURORA] WebGL 初始化失败，已切换降级提示：', error && error.message);
    showFallback();
    return;
  }

  const positionBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    gl.STATIC_DRAW,
  );
  const positionLocation = gl.getAttribLocation(program, 'a_position');
  gl.enableVertexAttribArray(positionLocation);
  gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

  const uniforms = {
    resolution: gl.getUniformLocation(program, 'u_resolution'),
    time: gl.getUniformLocation(program, 'u_time'),
    mouse: gl.getUniformLocation(program, 'u_mouse'),
    intensity: gl.getUniformLocation(program, 'u_intensity'),
  };

  function resize() {
    const rect = stage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  function render() {
    if (gl.isContextLost && gl.isContextLost()) return;
    resize();
    gl.clearColor(0.012, 0.024, 0.062, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(uniforms.resolution, canvas.width, canvas.height);
    gl.uniform1f(uniforms.time, state.elapsed);
    gl.uniform2f(uniforms.mouse, state.mouse.x, state.mouse.y);
    gl.uniform1f(uniforms.intensity, state.intensity);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function tick(now) {
    if (!state.running) return;
    const delta = Math.min((now - state.lastTime) / 1000, 0.05);
    state.lastTime = now;
    state.elapsed += delta * state.speed;
    state.mouse.x += (state.targetMouse.x - state.mouse.x) * 0.08;
    state.mouse.y += (state.targetMouse.y - state.mouse.y) * 0.08;
    render();
    state.rafId = window.requestAnimationFrame(tick);
  }

  function start() {
    if (state.running || reducedMotion) return;
    state.running = true;
    state.lastTime = performance.now();
    state.rafId = window.requestAnimationFrame(tick);
  }

  function stop() {
    state.running = false;
    if (state.rafId) {
      window.cancelAnimationFrame(state.rafId);
      state.rafId = 0;
    }
  }

  function renderNow() {
    if (reducedMotion) render();
  }

  function readControls() {
    if (speedInput) {
      const value = Number.parseFloat(speedInput.value);
      if (Number.isFinite(value)) state.speed = value;
    }
    if (intensityInput) {
      const value = Number.parseFloat(intensityInput.value);
      if (Number.isFinite(value)) state.intensity = value;
    }
  }

  readControls();

  window.addEventListener('resize', () => {
    renderNow();
  });

  if (stage) {
    stage.addEventListener('pointermove', (event) => {
      const rect = stage.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1;
      state.targetMouse.x = Math.max(-1, Math.min(1, nx));
      state.targetMouse.y = Math.max(-1, Math.min(1, -ny));
      if (reducedMotion) {
        state.mouse.x = state.targetMouse.x;
        state.mouse.y = state.targetMouse.y;
        renderNow();
      }
    });
    stage.addEventListener('pointerleave', () => {
      state.targetMouse.x = 0;
      state.targetMouse.y = 0;
      if (reducedMotion) {
        state.mouse.x = 0;
        state.mouse.y = 0;
        renderNow();
      }
    });
  }

  if (speedInput) {
    speedInput.addEventListener('input', () => {
      readControls();
      renderNow();
    });
  }

  if (intensityInput) {
    intensityInput.addEventListener('input', () => {
      readControls();
      renderNow();
    });
  }

  if (toggleTitle && titleOverlay) {
    const syncTitle = () => {
      const visible = toggleTitle.checked;
      titleOverlay.classList.toggle('is-hidden', !visible);
      titleOverlay.setAttribute('aria-hidden', visible ? 'false' : 'true');
    };
    toggleTitle.addEventListener('change', syncTitle);
    syncTitle();
  }

  if (replayBtn) {
    replayBtn.addEventListener('click', () => {
      state.elapsed = 0;
      state.mouse.x = state.targetMouse.x;
      state.mouse.y = state.targetMouse.y;
      render();
    });
  }

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    stop();
    showFallback('WebGL 上下文已丢失，极光动画已暂停。请刷新页面重新加载。');
  });

  resize();
  render();
  start();
})();
