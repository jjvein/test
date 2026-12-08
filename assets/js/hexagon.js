import {
  createState,
  resetState,
  step,
  runFor,
  setBallCount,
  projectInside,
  hexagonVertices,
  hexagonApothem,
  measureOutside,
  measureMaxPenetration,
} from './hexagon-core.mjs';

const canvas = document.getElementById('hexagon-canvas');
const ctx = canvas.getContext('2d');
const statusNode = document.getElementById('hex-status');
const toggleButton = document.getElementById('toggle-play');
const resetButton = document.getElementById('reset');
const hud = {
  time: document.querySelector('[data-stat="time"]'),
  balls: document.querySelector('[data-stat="balls"]'),
  penetration: document.querySelector('[data-stat="penetration"]'),
  fps: document.querySelector('[data-stat="fps"]'),
};

const controls = {
  gravity: {
    input: document.getElementById('gravity'),
    output: document.getElementById('gravity-value'),
    key: 'gravity',
    format: (value) => String(Math.round(value)),
  },
  ballCount: {
    input: document.getElementById('ball-count'),
    output: document.getElementById('ball-count-value'),
    key: 'ballCount',
    format: (value) => String(Math.round(value)),
  },
  rotationSpeed: {
    input: document.getElementById('rotation-speed'),
    output: document.getElementById('rotation-speed-value'),
    key: 'rotationSpeed',
    format: (value) => value.toFixed(2),
  },
  restitution: {
    input: document.getElementById('restitution'),
    output: document.getElementById('restitution-value'),
    key: 'restitution',
    format: (value) => value.toFixed(2),
  },
};

const prefersReducedMotion =
  window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let state = null;
let ready = false;
let lastError = null;
let paused = prefersReducedMotion;
let cssWidth = 1;
let cssHeight = 1;
let dpr = 1;
let view = { centerX: 0, centerY: 0, radius: 300 };
let lastFrameTime = 0;
let smoothedFps = 60;
let lastHudUpdate = 0;

function readParams() {
  return {
    gravity: Number(controls.gravity.input.value),
    ballCount: Number(controls.ballCount.input.value),
    rotationSpeed: Number(controls.rotationSpeed.input.value),
    restitution: Number(controls.restitution.input.value),
  };
}

function computeRadius(width, height) {
  const compact = width < 720;
  const reserve = compact ? Math.min(height * 0.42, 330) : Math.min(height * 0.26, 210);
  const usable = Math.max(height - reserve, 200);
  return Math.max(70, Math.min(width * 0.42, usable * 0.46));
}

function computeView(width, height) {
  const compact = width < 720;
  const reserve = compact ? Math.min(height * 0.42, 330) : Math.min(height * 0.26, 210);
  return {
    centerX: width / 2,
    centerY: (height - reserve) / 2 + reserve * 0.12,
    radius: computeRadius(width, height),
  };
}

function bindControls() {
  for (const control of Object.values(controls)) {
    const { input, output, key, format } = control;
    output.textContent = format(Number(input.value));
    input.addEventListener('input', () => {
      const value = Number(input.value);
      output.textContent = format(value);
      if (!state) return;
      if (key === 'ballCount') {
        setBallCount(state, value);
      } else {
        state.params[key] = value;
      }
      updateHud(true);
    });
  }

  resetButton.addEventListener('click', () => {
    if (!state) return;
    resetState(state);
    render();
    updateHud(true);
    setStatus(paused ? '已重置：演示处于暂停状态' : '已重置：小球重新分布，继续弹跳');
  });

  toggleButton.addEventListener('click', () => {
    setPaused(!paused);
  });

  canvas.addEventListener('pointerdown', () => {
    if (paused) setPaused(false);
  });

  window.addEventListener('keydown', (event) => {
    if (event.code !== 'Space' && event.key !== ' ') return;
    const target = event.target;
    if (target && target.closest && target.closest('input, button, a, textarea, select')) return;
    event.preventDefault();
    setPaused(!paused);
  });
}

function setPaused(next) {
  paused = next;
  toggleButton.setAttribute('aria-pressed', String(paused));
  toggleButton.textContent = paused ? '继续' : '暂停';
  if (paused) {
    setStatus('演示已暂停，点击「继续」或按空格恢复');
  } else {
    lastFrameTime = 0;
    setStatus('演示进行中：重力下沉，旋转壁与球相互碰撞');
  }
}

function setStatus(text) {
  if (statusNode) statusNode.textContent = text;
}

function resize() {
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(1, Math.round(rect.width));
  const height = Math.max(1, Math.round(rect.height));
  if (width === cssWidth && height === cssHeight && state) return;

  cssWidth = width;
  cssHeight = height;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(cssWidth * dpr);
  canvas.height = Math.round(cssHeight * dpr);

  const nextView = computeView(cssWidth, cssHeight);
  view = nextView;

  if (!state) {
    state = createState({ radius: nextView.radius, ...readParams() });
    return;
  }

  const previousRadius = state.params.radius;
  if (Math.abs(nextView.radius - previousRadius) > 0.5) {
    const scale = nextView.radius / previousRadius;
    const ballScale = Math.min(Math.max(scale, 0.72), 1.25);
    const speedScale = Math.sqrt(scale);
    const maxBallRadius = hexagonApothem(nextView.radius) * 0.3;
    for (const ball of state.balls) {
      ball.x *= scale;
      ball.y *= scale;
      ball.vx *= speedScale;
      ball.vy *= speedScale;
      ball.r = Math.min(Math.max(ball.r * ballScale, 6), maxBallRadius);
      projectInside(ball, nextView.radius, state.angle, 8);
    }
    state.params.radius = nextView.radius;
    state.params.ballRadiusMax = Math.min(state.params.ballRadiusMax, maxBallRadius);
  }
}

function render() {
  if (!ctx || !state) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssWidth, cssHeight);

  const glow = ctx.createRadialGradient(
    view.centerX,
    view.centerY,
    view.radius * 0.1,
    view.centerX,
    view.centerY,
    view.radius * 1.6,
  );
  glow.addColorStop(0, 'rgba(201, 242, 77, 0.10)');
  glow.addColorStop(0.55, 'rgba(91, 140, 255, 0.05)');
  glow.addColorStop(1, 'rgba(5, 7, 15, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, cssWidth, cssHeight);

  ctx.save();
  ctx.translate(view.centerX, view.centerY);

  const vertices = hexagonVertices(state.params.radius, state.angle);
  ctx.beginPath();
  ctx.moveTo(vertices[0].x, vertices[0].y);
  for (let index = 1; index < vertices.length; index += 1) {
    ctx.lineTo(vertices[index].x, vertices[index].y);
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(13, 20, 38, 0.62)';
  ctx.fill();

  ctx.save();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#c9f24d';
  ctx.shadowColor = 'rgba(201, 242, 77, 0.55)';
  ctx.shadowBlur = 20;
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = 'rgba(201, 242, 77, 0.9)';
  for (const vertex of vertices) {
    ctx.beginPath();
    ctx.arc(vertex.x, vertex.y, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const ball of state.balls) {
    const gradient = ctx.createRadialGradient(
      ball.x - ball.r * 0.35,
      ball.y - ball.r * 0.35,
      ball.r * 0.15,
      ball.x,
      ball.y,
      ball.r,
    );
    gradient.addColorStop(0, '#ffffff');
    gradient.addColorStop(0.32, ball.color);
    gradient.addColorStop(1, shade(ball.color, 0.55));
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
    ctx.fillStyle = gradient;
    ctx.shadowColor = ball.color;
    ctx.shadowBlur = 12;
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  ctx.restore();
}

function shade(hexColor, factor) {
  const value = hexColor.replace('#', '');
  const r = Math.round(parseInt(value.slice(0, 2), 16) * factor);
  const g = Math.round(parseInt(value.slice(2, 4), 16) * factor);
  const b = Math.round(parseInt(value.slice(4, 6), 16) * factor);
  return `rgb(${r}, ${g}, ${b})`;
}

function updateHud(force = false) {
  if (!state) return;
  const now = performance.now();
  if (!force && now - lastHudUpdate < 140) return;
  lastHudUpdate = now;
  hud.time.textContent = `${state.time.toFixed(1)}s`;
  hud.balls.textContent = String(state.balls.length);
  hud.penetration.textContent = measureMaxPenetration(state).toFixed(3);
  hud.fps.textContent = String(Math.round(smoothedFps));
}

function frame(now) {
  window.requestAnimationFrame(frame);
  if (!state) return;
  const delta = lastFrameTime ? Math.min((now - lastFrameTime) / 1000, 0.1) : 0;
  lastFrameTime = now;
  if (delta > 0) {
    smoothedFps = smoothedFps * 0.9 + (1 / delta) * 0.1;
  }
  if (!paused) step(state, delta);
  render();
  updateHud();
  if (!ready) {
    ready = true;
    setStatus(
      paused
        ? '已按系统「减少动态效果」偏好暂停，点击「继续」开始动画'
        : '演示进行中：重力下沉，旋转壁与球相互碰撞',
    );
  }
}

function installHooks() {
  window.__hexagon = {
    get ready() {
      return ready;
    },
    get error() {
      return lastError;
    },
    get paused() {
      return paused;
    },
    get outside() {
      return state ? measureOutside(state) : 0;
    },
    get maxPenetration() {
      return state ? measureMaxPenetration(state) : 0;
    },
    get simSeconds() {
      return state ? state.time : 0;
    },
    get angle() {
      return state ? state.angle : 0;
    },
    get ballCount() {
      return state ? state.balls.length : 0;
    },
    get params() {
      return state ? { ...state.params } : null;
    },
    runFor(seconds) {
      if (!state) return null;
      runFor(state, seconds);
      render();
      updateHud(true);
      return {
        outside: measureOutside(state),
        maxPenetration: measureMaxPenetration(state),
        simSeconds: state.time,
        ballCount: state.balls.length,
      };
    },
    reset() {
      if (!state) return;
      resetState(state);
      render();
      updateHud(true);
    },
  };
}

function init() {
  if (!ctx) {
    lastError = 'canvas-unsupported';
    setStatus('当前浏览器不支持 Canvas，无法运行物理演示');
    toggleButton.disabled = true;
    resetButton.disabled = true;
    window.__hexagon = { ready: false, error: lastError, paused: true };
    return;
  }

  bindControls();
  installHooks();
  toggleButton.setAttribute('aria-pressed', String(paused));
  toggleButton.textContent = paused ? '继续' : '暂停';

  resize();
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(() => {
      resize();
      render();
    });
    observer.observe(canvas);
  } else {
    window.addEventListener('resize', () => {
      resize();
      render();
    });
  }

  render();
  window.requestAnimationFrame(frame);
}

init();
