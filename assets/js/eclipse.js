import * as THREE from '../vendor/three.module.js';
import { OrbitControls } from '../vendor/OrbitControls.js';
import * as Astro from './eclipse-core.mjs';

const pageErrors = [];
window.addEventListener('error', (event) => {
  pageErrors.push(String((event && event.message) || event));
});
window.addEventListener('unhandledrejection', (event) => {
  pageErrors.push(`unhandledrejection: ${String(event && event.reason)}`);
});

const canvas = document.getElementById('eclipse-canvas');
const consoleEl = document.getElementById('console');
const consoleToggle = document.querySelector('.console-toggle');
const consoleClose = document.querySelector('.console-close');
const fallbackEl = document.querySelector('[data-fallback]');
const hud = document.querySelector('.hud');
const hintEl = document.querySelector('.stage-hint');
const labelLayer = document.querySelector('[data-label-layer]');
const sceneDescription = document.getElementById('scene-description');

const hudPhase = document.querySelector('[data-hud="phase"]');
const hudSolar = document.querySelector('[data-hud="solar"]');
const hudLunar = document.querySelector('[data-hud="lunar"]');
const hudTime = document.querySelector('[data-hud="time"]');

const DPR_CAP = 2;
const UP = new THREE.Vector3(0, 1, 0);
const CIRCLE_NORMAL = new THREE.Vector3(0, 0, 1);

// 与 CSS 断点保持一致：>900px 时控制台常驻右侧，需要为其保留可视区域。
const DESKTOP_MIN_WIDTH = 901;
const CONSOLE_RESERVE = 350;
const FRAMING_PADDING = 1.08;
const BODY_RADII = {
  sunRadius: Astro.DEFAULT_SCENE.sunRadius,
  earthRadius: Astro.DEFAULT_SCENE.earthRadius,
  moonRadius: Astro.DEFAULT_SCENE.moonRadius,
};

const state = {
  playing: true,
  timeSpeed: 0.35,
  spinMultiplier: 1,
  inclinationDeg: Astro.DEFAULT_SCENE.inclinationDeg,
  brightness: 1.6,
  glow: 0.8,
  terminatorWidth: 0.08,
  cloudOpacity: 0.45,
  showTerminator: true,
  showOrbits: true,
  showLabels: true,
  showAtmosphere: true,
  showClouds: true,
  showUmbra: false,
  preset: 'panorama',
  follow: 'earth',
  cameraOffset: [...Astro.PRESETS.panorama.cameraOffset],
  thetaE0: Astro.PRESETS.panorama.thetaE0,
  thetaM0: Astro.PRESETS.panorama.thetaM0,
  simDays: 0,
};

let renderer = null;
let scene = null;
let camera = null;
let controls = null;
let currentEval = null;
let followPrev = new THREE.Vector3();
let followInit = false;
let statusCache = { phase: '', solar: '', lunar: '' };
let lastTimeText = 0;
let rafId = 0;

function showFallback(reason) {
  if (fallbackEl) fallbackEl.hidden = false;
  if (canvas) canvas.style.display = 'none';
  if (consoleEl) consoleEl.style.display = 'none';
  if (consoleToggle) consoleToggle.style.display = 'none';
  if (hud) hud.style.display = 'none';
  if (hintEl) hintEl.style.display = 'none';
  if (labelLayer) labelLayer.style.display = 'none';
  if (sceneDescription) sceneDescription.textContent = `三维演示无法启动：${reason || 'WebGL 不可用'}`;
  window.__eclipse = {
    ready: false,
    fallback: true,
    reason: reason || 'WebGL 不可用',
    getErrors: () => pageErrors.slice(),
  };
}

function createContext() {
  const attrs = {
    antialias: true,
    alpha: false,
    depth: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  };
  let gl = null;
  try {
    gl = canvas.getContext('webgl2', attrs);
    if (gl) return { gl, api: 'webgl2' };
    gl = canvas.getContext('webgl', attrs);
    if (gl) return { gl, api: 'webgl' };
  } catch {
    return null;
  }
  return null;
}

const contextInfo = createContext();
if (!contextInfo) {
  showFallback('当前浏览器未能创建 WebGL 上下文');
}

if (contextInfo) {
  try {
    boot(contextInfo);
  } catch (error) {
    console.error(error);
    showFallback(error && error.message ? error.message : '初始化失败');
  }
}

function mulberry32(seed) {
  let value = seed | 0;
  return function random() {
    value = (value + 0x6d2b79f5) | 0;
    let t = Math.imul(value ^ (value >>> 15), 1 | value);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createEarthTexture() {
  const width = 1024;
  const height = 512;
  const surface = document.createElement('canvas');
  surface.width = width;
  surface.height = height;
  const ctx = surface.getContext('2d');
  const ocean = ctx.createLinearGradient(0, 0, 0, height);
  ocean.addColorStop(0, '#0d3552');
  ocean.addColorStop(0.5, '#12496b');
  ocean.addColorStop(1, '#0b3049');
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, width, height);

  const rand = mulberry32(20261204);
  for (let i = 0; i < 230; i += 1) {
    const cx = rand() * width;
    const cy = 70 + rand() * (height - 140);
    const radius = 8 + rand() * 40;
    const hue = 88 + rand() * 42;
    const gradient = ctx.createRadialGradient(cx, cy, radius * 0.12, cx, cy, radius);
    gradient.addColorStop(0, `hsla(${hue}, 26%, ${26 + rand() * 14}%, 0.9)`);
    gradient.addColorStop(0.65, `hsla(${hue - 10}, 24%, 21%, 0.55)`);
    gradient.addColorStop(1, 'hsla(95, 24%, 18%, 0)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.ellipse(
      cx,
      cy,
      radius * (0.55 + rand() * 1.5),
      radius * (0.45 + rand() * 0.85),
      rand() * Math.PI,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  const northCap = ctx.createLinearGradient(0, 0, 0, 64);
  northCap.addColorStop(0, 'rgba(232, 244, 255, 0.95)');
  northCap.addColorStop(1, 'rgba(232, 244, 255, 0)');
  ctx.fillStyle = northCap;
  ctx.fillRect(0, 0, width, 64);

  const southCap = ctx.createLinearGradient(0, height, 0, height - 78);
  southCap.addColorStop(0, 'rgba(232, 244, 255, 0.95)');
  southCap.addColorStop(1, 'rgba(232, 244, 255, 0)');
  ctx.fillStyle = southCap;
  ctx.fillRect(0, height - 78, width, 78);

  const texture = new THREE.CanvasTexture(surface);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function createCloudTexture() {
  const width = 1024;
  const height = 512;
  const surface = document.createElement('canvas');
  surface.width = width;
  surface.height = height;
  const ctx = surface.getContext('2d');
  const rand = mulberry32(99);
  for (let i = 0; i < 420; i += 1) {
    const cx = rand() * width;
    const cy = 40 + rand() * (height - 80);
    const radius = 6 + rand() * 20;
    const gradient = ctx.createRadialGradient(cx, cy, radius * 0.08, cx, cy, radius);
    const alpha = 0.1 + rand() * 0.18;
    gradient.addColorStop(0, `rgba(245, 250, 255, ${alpha})`);
    gradient.addColorStop(0.6, `rgba(235, 245, 255, ${alpha * 0.4})`);
    gradient.addColorStop(1, 'rgba(235, 245, 255, 0)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.ellipse(cx, cy, radius * (0.75 + rand() * 0.55), radius * (0.6 + rand() * 0.5), rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(surface);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  return texture;
}

function createMoonTexture() {
  const width = 512;
  const height = 256;
  const surface = document.createElement('canvas');
  surface.width = width;
  surface.height = height;
  const ctx = surface.getContext('2d');
  const base = ctx.createLinearGradient(0, 0, width, height);
  base.addColorStop(0, '#9a9da6');
  base.addColorStop(0.5, '#84878f');
  base.addColorStop(1, '#9b9ea7');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, width, height);

  const rand = mulberry32(7);
  for (let i = 0; i < 240; i += 1) {
    const cx = rand() * width;
    const cy = rand() * height;
    const radius = 1.5 + rand() * 8;
    ctx.beginPath();
    ctx.fillStyle = `rgba(58, 60, 66, ${0.16 + rand() * 0.28})`;
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.strokeStyle = `rgba(220, 222, 230, ${0.12 + rand() * 0.2})`;
    ctx.lineWidth = 0.8;
    ctx.arc(cx - radius * 0.16, cy - radius * 0.16, radius, 0.2, Math.PI * 1.4);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(surface);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function createGlowTexture() {
  const size = 256;
  const surface = document.createElement('canvas');
  surface.width = size;
  surface.height = size;
  const ctx = surface.getContext('2d');
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255, 255, 245, 1)');
  gradient.addColorStop(0.18, 'rgba(255, 226, 160, 0.85)');
  gradient.addColorStop(0.42, 'rgba(255, 168, 82, 0.32)');
  gradient.addColorStop(0.72, 'rgba(255, 120, 45, 0.1)');
  gradient.addColorStop(1, 'rgba(255, 110, 40, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(surface);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeUmbraGeometry() {
  const geometry = new THREE.ConeGeometry(1, 1, 40, 1, true);
  geometry.translate(0, 0.5, 0);
  return geometry;
}

function makePenumbraGeometry(topRatio) {
  const geometry = new THREE.CylinderGeometry(topRatio, 1, 1, 40, 1, true);
  geometry.translate(0, 0.5, 0);
  return geometry;
}

function boot(contextInfo) {
  const { gl, api } = contextInfo;
  renderer = new THREE.WebGLRenderer({
    canvas,
    context: gl,
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, DPR_CAP));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x04060d);

  camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 2000);
  camera.position.set(-10, 40, 90);

  controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 1.4;
  controls.maxDistance = 600;
  controls.rotateSpeed = 0.72;
  controls.zoomSpeed = 0.85;
  controls.maxPolarAngle = Math.PI * 0.94;

  const earthTexture = createEarthTexture();
  const cloudTexture = createCloudTexture();
  const moonTexture = createMoonTexture();
  const glowTexture = createGlowTexture();

  const starGeometry = new THREE.BufferGeometry();
  const starCount = 1800;
  const starPositions = new Float32Array(starCount * 3);
  const starRand = mulberry32(31415);
  for (let i = 0; i < starCount; i += 1) {
    const radius = 420 + starRand() * 480;
    const theta = starRand() * Math.PI * 2;
    const phi = Math.acos(2 * starRand() - 1);
    starPositions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    starPositions[i * 3 + 1] = radius * Math.cos(phi);
    starPositions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
  }
  starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  const starMaterial = new THREE.PointsMaterial({
    color: 0xa9c0ff,
    size: 1.5,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
  });
  scene.add(new THREE.Points(starGeometry, starMaterial));

  const sunMaterial = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
  const sun = new THREE.Mesh(new THREE.SphereGeometry(Astro.DEFAULT_SCENE.sunRadius, 48, 32), sunMaterial);
  sun.name = 'sun';
  scene.add(sun);

  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0xffffff,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  glow.name = 'sun-glow';
  glow.scale.setScalar(Astro.DEFAULT_SCENE.sunRadius * 8);
  scene.add(glow);

  const earthGroup = new THREE.Group();
  earthGroup.name = 'earth';
  scene.add(earthGroup);

  const earthUniforms = {
    uDayMap: { value: earthTexture },
    uSunDir: { value: new THREE.Vector3(1, 0, 0) },
    uWidth: { value: state.terminatorWidth },
    uHighlight: { value: state.showTerminator ? 1 : 0 },
    uDim: { value: 0 },
    uBrightness: { value: 1 },
  };
  const earthMaterial = new THREE.ShaderMaterial({
    uniforms: earthUniforms,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalW;
      void main() {
        vUv = uv;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uDayMap;
      uniform vec3 uSunDir;
      uniform float uWidth;
      uniform float uHighlight;
      uniform float uDim;
      uniform float uBrightness;
      varying vec2 vUv;
      varying vec3 vNormalW;
      void main() {
        vec3 n = normalize(vNormalW);
        float d = dot(n, normalize(uSunDir));
        float w = max(uWidth, 0.002);
        float term = smoothstep(-w, w, d);
        vec3 day = texture2D(uDayMap, vUv).rgb * uBrightness;
        vec3 nightCol = day * 0.075 + vec3(0.005, 0.013, 0.032);
        vec3 col = mix(nightCol, day * (1.0 - 0.32 * uDim), term);
        float band = exp(-pow(d / w, 2.0));
        col += vec3(1.0, 0.58, 0.26) * band * uHighlight * 0.45;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const earthMesh = new THREE.Mesh(
    new THREE.SphereGeometry(Astro.DEFAULT_SCENE.earthRadius, 64, 48),
    earthMaterial,
  );
  earthMesh.name = 'earth-mesh';
  earthGroup.add(earthMesh);

  const cloudMaterial = new THREE.MeshStandardMaterial({
    map: cloudTexture,
    transparent: true,
    opacity: state.cloudOpacity,
    depthWrite: false,
    roughness: 1,
    metalness: 0,
  });
  const clouds = new THREE.Mesh(
    new THREE.SphereGeometry(Astro.DEFAULT_SCENE.earthRadius * 1.012, 64, 48),
    cloudMaterial,
  );
  clouds.name = 'clouds';
  earthGroup.add(clouds);

  const atmosphereUniforms = {
    uSunDir: { value: new THREE.Vector3(1, 0, 0) },
    uStrength: { value: 0.85 },
    uColor: { value: new THREE.Color(0x5db7ff) },
  };
  const atmosphereMaterial = new THREE.ShaderMaterial({
    uniforms: atmosphereUniforms,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.BackSide,
    vertexShader: `
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      void main() {
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorldPos = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uColor;
      uniform float uStrength;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float rim = pow(1.0 - abs(dot(normalize(vNormalW), viewDir)), 2.4);
        float sunAmt = clamp(dot(normalize(vNormalW), normalize(uSunDir)) * 0.5 + 0.6, 0.12, 1.0);
        gl_FragColor = vec4(uColor * rim * sunAmt * uStrength, rim * 0.9);
      }
    `,
  });
  const atmosphere = new THREE.Mesh(
    new THREE.SphereGeometry(Astro.DEFAULT_SCENE.earthRadius * 1.075, 48, 32),
    atmosphereMaterial,
  );
  atmosphere.name = 'atmosphere';
  earthGroup.add(atmosphere);

  const moonUniforms = {
    uMap: { value: moonTexture },
    uSunDir: { value: new THREE.Vector3(1, 0, 0) },
    uUmbra: { value: 0 },
    uPenumbra: { value: 0 },
    uBrightness: { value: 1 },
  };
  const moonMaterial = new THREE.ShaderMaterial({
    uniforms: moonUniforms,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalW;
      void main() {
        vUv = uv;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform vec3 uSunDir;
      uniform float uUmbra;
      uniform float uPenumbra;
      uniform float uBrightness;
      varying vec2 vUv;
      varying vec3 vNormalW;
      void main() {
        vec3 base = texture2D(uMap, vUv).rgb * uBrightness;
        vec3 n = normalize(vNormalW);
        float lit = smoothstep(-0.05, 0.09, dot(n, normalize(uSunDir)));
        float dim = 1.0 - 0.5 * uPenumbra;
        vec3 col = base * lit * dim;
        col += base * vec3(0.10, 0.13, 0.18) * 0.45;
        vec3 copper = vec3(1.0, 0.42, 0.2);
        col = mix(col, base * copper * (0.78 + 0.5 * lit), clamp(uUmbra, 0.0, 1.0) * 0.94);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const moon = new THREE.Mesh(new THREE.SphereGeometry(Astro.DEFAULT_SCENE.moonRadius, 48, 32), moonMaterial);
  moon.name = 'moon';
  scene.add(moon);

  const light = new THREE.DirectionalLight(0xffffff, state.brightness * 2.4);
  light.position.set(0, 0, 0);
  light.target.position.set(0, 0, 0);
  scene.add(light);
  scene.add(light.target);

  const fill = new THREE.AmbientLight(0x223355, 0.9);
  scene.add(fill);

  const orbitGroup = new THREE.Group();
  orbitGroup.name = 'orbits';
  scene.add(orbitGroup);

  const earthOrbitPoints = [];
  const earthRadiusOrbit = Astro.DEFAULT_SCENE.earthOrbitRadius;
  for (let i = 0; i <= 256; i += 1) {
    const angle = (i / 256) * Math.PI * 2;
    earthOrbitPoints.push(new THREE.Vector3(Math.cos(angle) * earthRadiusOrbit, Math.sin(angle) * earthRadiusOrbit, 0));
  }
  const earthOrbit = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(earthOrbitPoints),
    new THREE.LineBasicMaterial({ color: 0x34507a, transparent: true, opacity: 0.45 }),
  );
  orbitGroup.add(earthOrbit);

  const moonOrbit = new THREE.LineLoop(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0x6d7fa8, transparent: true, opacity: 0.55 }),
  );
  orbitGroup.add(moonOrbit);

  function rebuildMoonOrbit() {
    const inclination = Astro.degToRad(state.inclinationDeg);
    const points = [];
    for (let i = 0; i <= 256; i += 1) {
      const angle = (i / 256) * Math.PI * 2;
      const offset = Astro.moonOffset(angle, inclination);
      points.push(new THREE.Vector3(offset[0], offset[1], offset[2]));
    }
    moonOrbit.geometry.dispose();
    moonOrbit.geometry = new THREE.BufferGeometry().setFromPoints(points);
  }
  rebuildMoonOrbit();

  const coneGroup = new THREE.Group();
  coneGroup.name = 'cones';
  coneGroup.visible = false;
  scene.add(coneGroup);

  const umbraMaterial = new THREE.MeshBasicMaterial({
    color: 0x120604,
    transparent: true,
    opacity: 0.3,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const penumbraMaterial = new THREE.MeshBasicMaterial({
    color: 0x2a1a12,
    transparent: true,
    opacity: 0.12,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const earthUmbraCone = new THREE.Mesh(makeUmbraGeometry(), umbraMaterial);
  const earthPenumbraCone = new THREE.Mesh(makePenumbraGeometry(1.35), penumbraMaterial);
  const moonUmbraCone = new THREE.Mesh(makeUmbraGeometry(), umbraMaterial);
  const moonPenumbraCone = new THREE.Mesh(makePenumbraGeometry(1.9), penumbraMaterial);
  coneGroup.add(earthUmbraCone, earthPenumbraCone, moonUmbraCone, moonPenumbraCone);

  const umbraDisc = new THREE.Mesh(
    new THREE.CircleGeometry(1, 64),
    new THREE.MeshBasicMaterial({
      color: 0x010207,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    }),
  );
  umbraDisc.visible = false;
  scene.add(umbraDisc);

  const penumbraDisc = new THREE.Mesh(
    new THREE.CircleGeometry(1, 64),
    new THREE.MeshBasicMaterial({
      color: 0x02040a,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    }),
  );
  penumbraDisc.visible = false;
  scene.add(penumbraDisc);

  const labelEls = {
    sun: document.querySelector('[data-label="sun"]'),
    earth: document.querySelector('[data-label="earth"]'),
    moon: document.querySelector('[data-label="moon"]'),
  };

  const tmpVec = new THREE.Vector3();
  const tmpVec2 = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpAxis = new THREE.Vector3();

  function setHudValue(el, text, stateKey) {
    if (!el) return;
    if (el.textContent !== text) el.textContent = text;
    if (stateKey) {
      if (el.dataset.state !== stateKey) el.dataset.state = stateKey;
    } else if (el.dataset.state) {
      delete el.dataset.state;
    }
  }

  function updateStatus(evaluation, now) {
    const phaseLabel = evaluation.phase.name;
    const solarLabel = Astro.SOLAR_LABELS[evaluation.solar.state];
    const lunarLabel = Astro.LUNAR_LABELS[evaluation.lunar.state];
    if (statusCache.phase !== phaseLabel) {
      statusCache.phase = phaseLabel;
      setHudValue(hudPhase, phaseLabel);
    }
    if (statusCache.solar !== solarLabel) {
      statusCache.solar = solarLabel;
      setHudValue(hudSolar, solarLabel, evaluation.solar.state);
    }
    if (statusCache.lunar !== lunarLabel) {
      statusCache.lunar = lunarLabel;
      setHudValue(hudLunar, lunarLabel, evaluation.lunar.state);
    }
    if (now - lastTimeText > 180) {
      lastTimeText = now;
      const days = evaluation.simDays ?? state.simDays;
      if (hudTime) hudTime.textContent = `第 ${days.toFixed(1)} 天`;
    }
  }

  function updateShadowDisc(disc, evaluation) {
    const solar = evaluation.solar;
    if (!disc || !solar.surfacePoint) {
      if (disc) disc.visible = false;
      return;
    }
    disc.position.set(solar.surfacePoint[0], solar.surfacePoint[1], solar.surfacePoint[2]);
    tmpVec.set(solar.surfaceNormal[0], solar.surfaceNormal[1], solar.surfaceNormal[2]).normalize();
    tmpQuat.setFromUnitVectors(CIRCLE_NORMAL, tmpVec);
    disc.quaternion.copy(tmpQuat);
  }

  function updateCones(evaluation) {
    if (!state.showUmbra) return;
    const { sun, earth, moon } = evaluation.positions;
    tmpAxis.set(moon[0] - sun[0], moon[1] - sun[1], moon[2] - sun[2]).normalize();
    tmpQuat.setFromUnitVectors(UP, tmpAxis);
    const moonDistance = Math.hypot(earth[0] - moon[0], earth[1] - moon[1], earth[2] - moon[2]);
    const solarUmbraLength = Number.isFinite(evaluation.solar.umbraLength)
      ? Math.min(evaluation.solar.umbraLength, 60)
      : 60;
    moonUmbraCone.position.set(moon[0], moon[1], moon[2]);
    moonUmbraCone.quaternion.copy(tmpQuat);
    moonUmbraCone.scale.set(Astro.DEFAULT_SCENE.moonRadius, Math.max(solarUmbraLength, 0.1), Astro.DEFAULT_SCENE.moonRadius);
    moonPenumbraCone.position.set(moon[0], moon[1], moon[2]);
    moonPenumbraCone.quaternion.copy(tmpQuat);
    moonPenumbraCone.scale.set(
      Astro.DEFAULT_SCENE.moonRadius,
      Math.max(moonDistance * 1.15, 0.1),
      Astro.DEFAULT_SCENE.moonRadius,
    );

    tmpAxis.set(earth[0] - sun[0], earth[1] - sun[1], earth[2] - sun[2]).normalize();
    tmpQuat.setFromUnitVectors(UP, tmpAxis);
    const earthUmbraLength = Number.isFinite(evaluation.lunar.umbraLength)
      ? Math.min(evaluation.lunar.umbraLength, 60)
      : 60;
    earthUmbraCone.position.set(earth[0], earth[1], earth[2]);
    earthUmbraCone.quaternion.copy(tmpQuat);
    earthUmbraCone.scale.set(Astro.DEFAULT_SCENE.earthRadius, Math.max(earthUmbraLength, 0.1), Astro.DEFAULT_SCENE.earthRadius);
    earthPenumbraCone.position.set(earth[0], earth[1], earth[2]);
    earthPenumbraCone.quaternion.copy(tmpQuat);
    earthPenumbraCone.scale.set(
      Astro.DEFAULT_SCENE.earthRadius,
      Math.max(moonDistance * 1.6, 0.1),
      Astro.DEFAULT_SCENE.earthRadius,
    );
  }

  function updateLabels(evaluation) {
    if (!labelLayer) return;
    const width = window.innerWidth;
    const height = window.innerHeight;
    const bodies = {
      sun: [evaluation.positions.sun, Astro.DEFAULT_SCENE.sunRadius],
      earth: [evaluation.positions.earth, Astro.DEFAULT_SCENE.earthRadius],
      moon: [evaluation.positions.moon, Astro.DEFAULT_SCENE.moonRadius],
    };
    for (const [key, [position, radius]] of Object.entries(bodies)) {
      const el = labelEls[key];
      if (!el) continue;
      if (!state.showLabels) {
        el.classList.add('is-hidden');
        continue;
      }
      tmpVec.set(position[0], position[1] + radius * 1.35, position[2]).project(camera);
      const onScreen = tmpVec.z > -1 && tmpVec.z < 1 && Math.abs(tmpVec.x) < 1.35 && Math.abs(tmpVec.y) < 1.35;
      if (!onScreen) {
        el.classList.add('is-hidden');
        continue;
      }
      const x = (tmpVec.x * 0.5 + 0.5) * width;
      const y = (-tmpVec.y * 0.5 + 0.5) * height;
      el.style.left = `${x.toFixed(1)}px`;
      el.style.top = `${y.toFixed(1)}px`;
      el.classList.remove('is-hidden');
    }
  }

  function updateBodies(evaluation) {
    const { earth: earthPos, moon: moonPos, thetaM } = evaluation.positions;
    earthGroup.position.set(earthPos[0], earthPos[1], earthPos[2]);
    moon.position.set(moonPos[0], moonPos[1], moonPos[2]);
    moon.rotation.y = thetaM;
    moonOrbit.position.set(earthPos[0], earthPos[1], earthPos[2]);

    const sunDir = tmpVec.set(-earthPos[0], -earthPos[1], -earthPos[2]).normalize();
    earthUniforms.uSunDir.value.copy(sunDir);
    atmosphereUniforms.uSunDir.value.copy(sunDir);
    moonUniforms.uSunDir.value.copy(sunDir);

    earthUniforms.uWidth.value = state.terminatorWidth;
    earthUniforms.uHighlight.value = state.showTerminator ? 1 : 0;
    earthUniforms.uDim.value = evaluation.solar.state === 'partial' ? 0.35 : 0;
    earthUniforms.uBrightness.value = 0.75 + state.brightness * 0.3;
    moonUniforms.uBrightness.value = 0.8 + state.brightness * 0.25;

    clouds.material.opacity = state.cloudOpacity;
    clouds.visible = state.showClouds && state.cloudOpacity > 0.01;
    atmosphere.visible = state.showAtmosphere;
    atmosphereUniforms.uStrength.value = 0.6 + state.glow * 0.3;

    const lunar = evaluation.lunar;
    moonUniforms.uUmbra.value =
      lunar.state === 'total' || lunar.state === 'partial' ? lunar.umbralOverlap : 0;
    moonUniforms.uPenumbra.value =
      lunar.state === 'penumbral' ? 0.8 : lunar.state === 'partial' || lunar.state === 'total' ? 0.25 : 0;

    earthMesh.rotation.y = state.simDays * Math.PI * 2 * state.spinMultiplier;
    clouds.rotation.y = earthMesh.rotation.y * 1.08 + 0.4;

    const solar = evaluation.solar;
    if (solar.state === 'total') {
      updateShadowDisc(umbraDisc, evaluation);
      umbraDisc.visible = true;
      umbraDisc.scale.setScalar(Math.max(solar.umbraRadius, Astro.DEFAULT_SCENE.earthRadius * 0.32));
      umbraDisc.material.opacity = 0.95;
      updateShadowDisc(penumbraDisc, evaluation);
      penumbraDisc.visible = true;
      penumbraDisc.scale.setScalar(Math.max(solar.umbraRadius * 2.2, Astro.DEFAULT_SCENE.earthRadius * 0.58));
      penumbraDisc.material.opacity = 0.34;
    } else if (solar.state === 'partial') {
      umbraDisc.visible = false;
      updateShadowDisc(penumbraDisc, evaluation);
      penumbraDisc.visible = true;
      penumbraDisc.scale.setScalar(Astro.DEFAULT_SCENE.earthRadius * 0.42);
      penumbraDisc.material.opacity = 0.22;
    } else {
      umbraDisc.visible = false;
      penumbraDisc.visible = false;
    }

    light.position.set(earthPos[0] + sunDir.x * 150, earthPos[1] + sunDir.y * 150, earthPos[2] + sunDir.z * 150);
    light.target.position.set(earthPos[0], earthPos[1], earthPos[2]);
    light.target.updateMatrixWorld();
    light.intensity = state.brightness * 2.4;

    sunMaterial.color.setRGB(1, 0.82 + state.brightness * 0.04, 0.55 + state.brightness * 0.03);
    glow.material.opacity = Math.min(1, 0.15 + state.glow * 0.85);
    glow.scale.setScalar(Astro.DEFAULT_SCENE.sunRadius * (5.5 + state.glow * 3.2));

    orbitGroup.visible = state.showOrbits;
    coneGroup.visible = state.showUmbra;
    updateCones(evaluation);
    updateLabels(evaluation);
  }

  function isDesktopLayout() {
    return window.innerWidth >= DESKTOP_MIN_WIDTH;
  }

  function stageMetrics() {
    const width = Math.max(window.innerWidth, 320);
    const height = Math.max(window.innerHeight, 320);
    return Astro.stageRect(width, height, isDesktopLayout() ? CONSOLE_RESERVE : 0);
  }

  // 桌面端把投影中心左移到“扣除控制台后”的舞台中心，避免天体落到右侧面板下方。
  function applyViewOffset() {
    if (!camera) return;
    const width = Math.max(window.innerWidth, 320);
    const height = Math.max(window.innerHeight, 320);
    if (isDesktopLayout()) {
      camera.setViewOffset(width, height, CONSOLE_RESERVE / 2, 0, width, height);
    } else {
      camera.clearViewOffset();
    }
    camera.updateProjectionMatrix();
  }

  function portraitScale() {
    if (!camera || camera.aspect >= 0.95) return 1;
    return Math.min(2.2, 1 + (0.95 - camera.aspect) * 2.2);
  }

  function systemShot(evaluation) {
    const sphere = Astro.systemBoundingSphere(evaluation.positions, BODY_RADII);
    const stage = stageMetrics();
    const distance = Astro.fitCameraDistance(
      sphere.radius,
      camera.fov,
      stage.aspect,
      FRAMING_PADDING,
    );
    return { center: sphere.center, distance };
  }

  function followTarget(evaluation) {
    const { earth, moon } = evaluation.positions;
    if (state.follow === 'moon') return moon;
    if (state.follow === 'system') return [earth[0] * 0.5, earth[1] * 0.5, earth[2] * 0.5];
    return earth;
  }

  function updateCameraFollow(evaluation) {
    if (!controls || !camera) return;
    const target = followTarget(evaluation);
    tmpVec2.set(target[0], target[1], target[2]);
    if (!followInit) {
      followPrev.copy(tmpVec2);
      followInit = true;
    }
    const delta = tmpVec.clone().copy(tmpVec2).sub(followPrev);
    if (delta.lengthSq() > 1e-12) {
      camera.position.add(delta);
      controls.target.add(delta);
      followPrev.copy(tmpVec2);
    }
  }

  let lastFrameTime = performance.now();

  function loop(now) {
    const delta = Math.min(Math.max((now - lastFrameTime) / 1000, 0), 0.1);
    lastFrameTime = now;
    if (state.playing) {
      state.simDays += delta * state.timeSpeed;
    }
    currentEval = Astro.evaluateScene({
      simDays: state.simDays,
      thetaE0: state.thetaE0,
      thetaM0: state.thetaM0,
      inclinationDeg: state.inclinationDeg,
    });
    updateBodies(currentEval);
    updateCameraFollow(currentEval);
    updateStatus(currentEval, now);
    controls.update();
    renderer.render(scene, camera);
    rafId = requestAnimationFrame(loop);
  }

  function refitSystem() {
    if (!camera || !controls || !currentEval || state.follow !== 'system') return;
    const shot = systemShot(currentEval);
    const dir = camera.position.clone().sub(controls.target);
    if (dir.lengthSq() < 1e-6) return;
    dir.normalize();
    controls.target.set(shot.center[0], shot.center[1], shot.center[2]);
    camera.position.copy(controls.target).add(dir.multiplyScalar(shot.distance));
    controls.update();
  }

  function resize() {
    const width = Math.max(window.innerWidth, 320);
    const height = Math.max(window.innerHeight, 320);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, DPR_CAP));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    applyViewOffset();
    refitSystem();
  }

  function setPreset(name) {
    const preset = Astro.PRESETS[name];
    if (!preset) return;
    state.preset = name;
    state.thetaE0 = preset.thetaE0;
    state.thetaM0 = preset.thetaM0;
    state.simDays = 0;
    state.timeSpeed = preset.timeSpeed;
    state.follow = preset.follow;
    state.cameraOffset = [...preset.cameraOffset];

    const timeSpeedInput = document.getElementById('time-speed');
    if (timeSpeedInput) timeSpeedInput.value = String(preset.timeSpeed);
    const timeSpeedOut = document.querySelector('[data-out="time-speed"]');
    if (timeSpeedOut) timeSpeedOut.textContent = preset.timeSpeed.toFixed(2);

    const evaluation = Astro.evaluateScene({
      simDays: 0,
      thetaE0: state.thetaE0,
      thetaM0: state.thetaM0,
      inclinationDeg: state.inclinationDeg,
    });
    if (preset.follow === 'system') {
      const shot = systemShot(evaluation);
      const direction = new THREE.Vector3(...preset.cameraOffset).normalize();
      camera.position.set(
        shot.center[0] + direction.x * shot.distance,
        shot.center[1] + direction.y * shot.distance,
        shot.center[2] + direction.z * shot.distance,
      );
      controls.target.set(shot.center[0], shot.center[1], shot.center[2]);
      followPrev.set(shot.center[0], shot.center[1], shot.center[2]);
    } else {
      const target = followTarget(evaluation);
      const offset = state.cameraOffset;
      const scale = portraitScale();
      camera.position.set(
        target[0] + offset[0] * scale,
        target[1] + offset[1] * scale,
        target[2] + offset[2] * scale,
      );
      controls.target.set(target[0], target[1], target[2]);
      followPrev.set(target[0], target[1], target[2]);
    }
    followInit = true;
    controls.update();

    document.querySelectorAll('[data-preset]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.preset === name));
    });
    renderer.render(scene, camera);
  }

  function setPlaying(playing) {
    state.playing = playing;
    const button = document.getElementById('action-toggle-play');
    if (button) {
      button.textContent = playing ? '暂停' : '播放';
      button.setAttribute('aria-pressed', String(!playing));
      button.setAttribute('aria-label', playing ? '暂停演示' : '播放演示');
    }
  }

  function resetAll() {
    state.timeSpeed = 0.35;
    state.spinMultiplier = 1;
    state.inclinationDeg = Astro.DEFAULT_SCENE.inclinationDeg;
    state.brightness = 1.6;
    state.glow = 0.8;
    state.terminatorWidth = 0.08;
    state.cloudOpacity = 0.45;
    state.showTerminator = true;
    state.showOrbits = true;
    state.showLabels = true;
    state.showAtmosphere = true;
    state.showClouds = true;
    state.showUmbra = false;
    state.simDays = 0;

    const values = {
      'time-speed': 0.35,
      'spin-multiplier': 1,
      inclination: Astro.DEFAULT_SCENE.inclinationDeg,
      'sun-brightness': 1.6,
      'glow-intensity': 0.8,
      'terminator-width': 0.08,
      'cloud-opacity': 0.45,
    };
    for (const [id, value] of Object.entries(values)) {
      const input = document.getElementById(id);
      if (input) input.value = String(value);
    }
    document.getElementById('toggle-terminator').checked = true;
    document.getElementById('toggle-orbits').checked = true;
    document.getElementById('toggle-labels').checked = true;
    document.getElementById('toggle-atmosphere').checked = true;
    document.getElementById('toggle-clouds').checked = true;
    document.getElementById('toggle-umbra').checked = false;

    rebuildMoonOrbit();
    syncOutputs();
    setPlaying(true);
    setPreset('panorama');
  }

  function randomize() {
    const rand = mulberry32((Date.now() & 0xffffff) ^ 0x9e3779b9);
    state.inclinationDeg = Math.round(rand() * 250) / 10;
    state.thetaE0 = rand() * Math.PI * 2;
    state.thetaM0 = rand() * Math.PI * 2;
    state.timeSpeed = Math.round((0.05 + rand() * 0.6) * 100) / 100;
    state.spinMultiplier = Math.round((0.4 + rand() * 3.2) * 10) / 10;
    state.simDays = 0;
    state.follow = 'system';
    state.cameraOffset = [...Astro.PRESETS.panorama.cameraOffset];
    state.preset = 'panorama';
    document.querySelectorAll('[data-preset]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.preset === 'panorama'));
    });
    const inclinationInput = document.getElementById('inclination');
    if (inclinationInput) inclinationInput.value = String(state.inclinationDeg);
    const timeSpeedInput = document.getElementById('time-speed');
    if (timeSpeedInput) timeSpeedInput.value = String(state.timeSpeed);
    const spinInput = document.getElementById('spin-multiplier');
    if (spinInput) spinInput.value = String(state.spinMultiplier);
    rebuildMoonOrbit();
    syncOutputs();
    setPlaying(true);
    const evaluation = Astro.evaluateScene({
      simDays: 0,
      thetaE0: state.thetaE0,
      thetaM0: state.thetaM0,
      inclinationDeg: state.inclinationDeg,
    });
    const shot = systemShot(evaluation);
    const direction = new THREE.Vector3(
      (rand() > 0.5 ? 1 : -1) * (0.2 + rand() * 0.5),
      0.35 + rand() * 0.3,
      0.9 + rand() * 0.3,
    ).normalize();
    const distance = shot.distance * (0.95 + rand() * 0.3);
    camera.position.set(
      shot.center[0] + direction.x * distance,
      shot.center[1] + direction.y * distance,
      shot.center[2] + direction.z * distance,
    );
    controls.target.set(shot.center[0], shot.center[1], shot.center[2]);
    followPrev.set(shot.center[0], shot.center[1], shot.center[2]);
    followInit = true;
    controls.update();
  }

  function exportPng() {
    renderer.render(scene, camera);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `eclipsarium-${stamp}.png`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    }, 'image/png');
  }

  const rangeBindings = [
    ['time-speed', 'timeSpeed', 2],
    ['spin-multiplier', 'spinMultiplier', 1],
    ['inclination', 'inclinationDeg', 1],
    ['sun-brightness', 'brightness', 2],
    ['glow-intensity', 'glow', 2],
    ['terminator-width', 'terminatorWidth', 2],
    ['cloud-opacity', 'cloudOpacity', 2],
  ];

  function syncOutputs() {
    for (const [id, key, digits] of rangeBindings) {
      const out = document.querySelector(`[data-out="${id}"]`);
      if (out) out.textContent = Number(state[key]).toFixed(digits);
    }
  }

  for (const [id, key] of rangeBindings) {
    const input = document.getElementById(id);
    if (!input) continue;
    input.addEventListener('input', () => {
      state[key] = Number(input.value);
      if (key === 'inclinationDeg') rebuildMoonOrbit();
      syncOutputs();
    });
  }

  const toggleBindings = [
    ['toggle-terminator', 'showTerminator'],
    ['toggle-orbits', 'showOrbits'],
    ['toggle-labels', 'showLabels'],
    ['toggle-atmosphere', 'showAtmosphere'],
    ['toggle-clouds', 'showClouds'],
    ['toggle-umbra', 'showUmbra'],
  ];
  for (const [id, key] of toggleBindings) {
    const input = document.getElementById(id);
    if (!input) continue;
    input.addEventListener('change', () => {
      state[key] = input.checked;
    });
  }

  document.querySelectorAll('[data-preset]').forEach((button) => {
    button.addEventListener('click', () => setPreset(button.dataset.preset));
  });

  const playButton = document.getElementById('action-toggle-play');
  if (playButton) {
    playButton.addEventListener('click', () => setPlaying(!state.playing));
  }
  const resetButton = document.getElementById('action-reset');
  if (resetButton) resetButton.addEventListener('click', resetAll);
  const randomButton = document.getElementById('action-random');
  if (randomButton) randomButton.addEventListener('click', randomize);
  const exportButton = document.getElementById('action-export');
  if (exportButton) exportButton.addEventListener('click', exportPng);

  if (consoleToggle && consoleEl) {
    consoleToggle.addEventListener('click', () => {
      const open = consoleEl.classList.toggle('is-open');
      consoleToggle.setAttribute('aria-expanded', String(open));
    });
  }
  if (consoleClose && consoleEl) {
    consoleClose.addEventListener('click', () => {
      consoleEl.classList.remove('is-open');
      if (consoleToggle) consoleToggle.setAttribute('aria-expanded', 'false');
    });
  }

  canvas.addEventListener('dblclick', () => setPreset(state.preset));

  canvas.addEventListener('keydown', (event) => {
    const offset = camera.position.clone().sub(controls.target);
    const spherical = new THREE.Spherical().setFromVector3(offset);
    let handled = true;
    const rotateStep = 0.1;
    switch (event.key) {
      case 'ArrowLeft':
        spherical.theta -= rotateStep;
        break;
      case 'ArrowRight':
        spherical.theta += rotateStep;
        break;
      case 'ArrowUp':
        spherical.phi = Math.max(0.08, spherical.phi - rotateStep);
        break;
      case 'ArrowDown':
        spherical.phi = Math.min(Math.PI - 0.08, spherical.phi + rotateStep);
        break;
      case '+':
      case '=':
        spherical.radius = Math.max(controls.minDistance, spherical.radius * 0.88);
        break;
      case '-':
      case '_':
        spherical.radius = Math.min(controls.maxDistance, spherical.radius * 1.12);
        break;
      default:
        handled = false;
    }
    if (handled) {
      event.preventDefault();
      camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(spherical));
      controls.update();
    }
  });

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    showFallback('WebGL 上下文丢失');
  });

  window.addEventListener('resize', resize);
  resize();

  const prefersReducedMotion =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  setPlaying(!prefersReducedMotion);
  syncOutputs();
  setPreset('panorama');

  window.__eclipse = {
    ready: true,
    fallback: false,
    api,
    getState: () => ({
      playing: state.playing,
      timeSpeed: state.timeSpeed,
      spinMultiplier: state.spinMultiplier,
      inclinationDeg: state.inclinationDeg,
      preset: state.preset,
      follow: state.follow,
      simDays: state.simDays,
      showLabels: state.showLabels,
      showOrbits: state.showOrbits,
      showUmbra: state.showUmbra,
      showClouds: state.showClouds,
      showAtmosphere: state.showAtmosphere,
      showTerminator: state.showTerminator,
      cloudOpacity: state.cloudOpacity,
      terminatorWidth: state.terminatorWidth,
      brightness: state.brightness,
      glow: state.glow,
    }),
    getStatus: () => {
      if (!currentEval) return null;
      return {
        phase: currentEval.phase.name,
        phaseIlluminated: currentEval.phase.illuminated,
        solar: currentEval.solar.state,
        lunar: currentEval.lunar.state,
        simDays: currentEval.simDays ?? state.simDays,
        solarSurfacePoint: currentEval.solar.surfacePoint,
        lunarMagnitude: currentEval.lunar.magnitude,
      };
    },
    getPositions: () => (currentEval ? JSON.parse(JSON.stringify(currentEval.positions)) : null),
    getStageRect: () => stageMetrics(),
    getScreenPositions: () => {
      if (!camera || !currentEval) return null;
      camera.updateMatrixWorld();
      const width = Math.max(window.innerWidth, 320);
      const height = Math.max(window.innerHeight, 320);
      const toScreen = (pos) => {
        const vec = new THREE.Vector3(pos[0], pos[1], pos[2]).project(camera);
        return {
          x: (vec.x * 0.5 + 0.5) * width,
          y: (-vec.y * 0.5 + 0.5) * height,
        };
      };
      const radiusPx = (worldRadius, pos) => {
        const distance = camera.position.distanceTo(new THREE.Vector3(pos[0], pos[1], pos[2]));
        return Astro.projectedRadiusPx(worldRadius, distance, height, camera.fov);
      };
      const positions = currentEval.positions;
      return {
        width,
        height,
        stage: stageMetrics(),
        bodies: {
          sun: {
            ...toScreen(positions.sun),
            radius: radiusPx(Astro.DEFAULT_SCENE.sunRadius, positions.sun),
          },
          earth: {
            ...toScreen(positions.earth),
            radius: radiusPx(Astro.DEFAULT_SCENE.earthRadius, positions.earth),
          },
          moon: {
            ...toScreen(positions.moon),
            radius: radiusPx(Astro.DEFAULT_SCENE.moonRadius, positions.moon),
          },
        },
      };
    },
    getCamera: () => ({
      distance: camera ? camera.position.distanceTo(controls.target) : 0,
      position: camera ? camera.position.toArray() : null,
      target: controls ? controls.target.toArray() : null,
    }),
    getErrors: () => pageErrors.slice(),
    exportPng,
    setPreset,
  };

  lastFrameTime = performance.now();
  rafId = requestAnimationFrame(loop);
}

if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  state.playing = false;
  const playButton = document.getElementById('action-toggle-play');
  if (playButton) {
    playButton.textContent = '播放';
    playButton.setAttribute('aria-pressed', 'true');
  }
}

window.addEventListener('beforeunload', () => {
  if (rafId) cancelAnimationFrame(rafId);
});
