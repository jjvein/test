/* HELIOS 太阳表面观测台 · 纯逻辑核心
 * 无 DOM / WebGL 依赖，浏览器通过 window.HeliosCore 使用，Node 测试直接 require。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.HeliosCore = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DEG = Math.PI / 180;
  var CAMERA_DISTANCE = 3;

  var BANDS = [
    {
      id: 'white',
      label: '白光',
      detail: '5772 K',
      description: '白光 5772K · 琥珀',
      core: '#fff0c9',
      mid: '#ffd587',
      edge: '#e8892a',
      corona: '#ffc061',
      flare: '#fff6dc',
      bg: '#050408',
    },
    {
      id: 'halpha',
      label: 'Hα',
      detail: '6563 Å',
      description: 'Hα 6563Å · 橙红',
      core: '#ffd9b8',
      mid: '#ff7640',
      edge: '#a3280f',
      corona: '#ff4a1f',
      flare: '#ffead8',
      bg: '#080302',
    },
    {
      id: 'euv',
      label: 'EUV',
      detail: '171 Å',
      description: 'EUV 171Å · 青绿',
      core: '#d8fff0',
      mid: '#3fffc0',
      edge: '#0a7f63',
      corona: '#2affc4',
      flare: '#eafff8',
      bg: '#01080a',
    },
    {
      id: 'xray',
      label: 'X 射线',
      detail: '软 X',
      description: 'X 射线 · 蓝',
      core: '#e4efff',
      mid: '#7fb8ff',
      edge: '#2347c8',
      corona: '#5f93ff',
      flare: '#f2f8ff',
      bg: '#02040c',
    },
  ];

  var QUALITY = {
    smooth: { id: 'smooth', label: '流畅', dpr: 1, detail: 0, grain: 0.25, octaves: 1 },
    standard: { id: 'standard', label: '标准', dpr: 1.5, detail: 1, grain: 0.4, octaves: 2 },
    ultra: { id: 'ultra', label: '极致', dpr: 2, detail: 2, grain: 0.55, octaves: 3 },
  };

  var DEFAULT_CAMERA = { lon: 0, lat: 12, fov: 58 };
  var CAMERA_LIMITS = { fovMin: 18, fovMax: 72, latMax: 85 };

  var PARAM_RANGES = {
    granuleScale: { min: 0.5, max: 2, step: 0.01, default: 1, label: '米粒尺度' },
    convection: { min: 0, max: 1, step: 0.01, default: 0.55, label: '对流强度' },
    spotCount: { min: 1, max: 5, step: 1, default: 3, label: '黑子数量' },
    rotation: { min: 0, max: 1, step: 0.01, default: 0.35, label: '自转速度' },
    limbDarkening: { min: 0, max: 1, step: 0.01, default: 0.65, label: '临边昏暗' },
    corona: { min: 0, max: 1, step: 0.01, default: 0.55, label: '日冕强度' },
    flareActivity: { min: 0, max: 1, step: 0.01, default: 0.4, label: '耀斑活动' },
  };

  var PARAM_KEYS = Object.keys(PARAM_RANGES);

  var FLARE_THRESHOLDS = { M: 0.55, X: 0.8 };
  var FLARE_LOG_LIMIT = 8;
  var ACTIVITY_WINDOW_MS = 45000;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function clampFov(fov) {
    return clamp(fov, CAMERA_LIMITS.fovMin, CAMERA_LIMITS.fovMax);
  }

  function roundToStep(value, step) {
    var decimals = step >= 1 ? 0 : String(step).split('.')[1].length;
    return Number(Number(value).toFixed(decimals));
  }

  function defaultParams() {
    var params = {};
    PARAM_KEYS.forEach(function (key) {
      params[key] = PARAM_RANGES[key].default;
    });
    return params;
  }

  function clampParams(input) {
    var source = input || {};
    var params = {};
    PARAM_KEYS.forEach(function (key) {
      var range = PARAM_RANGES[key];
      var raw = Number(source[key]);
      if (!Number.isFinite(raw)) raw = range.default;
      params[key] = roundToStep(clamp(raw, range.min, range.max), range.step);
    });
    return params;
  }

  function mulberry32(seed) {
    var state = seed >>> 0;
    return function () {
      state = (state + 0x6d2b79f5) >>> 0;
      var t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function randomizeParams(seed) {
    var rand = mulberry32(Number(seed) || 1);
    var params = {};
    PARAM_KEYS.forEach(function (key) {
      var range = PARAM_RANGES[key];
      var value = range.min + rand() * (range.max - range.min);
      params[key] = roundToStep(value, range.step);
    });
    return params;
  }

  function classifyFlare(energy) {
    var value = clamp(Number(energy) || 0, 0, 1);
    if (value >= FLARE_THRESHOLDS.X) return 'X';
    if (value >= FLARE_THRESHOLDS.M) return 'M';
    return 'C';
  }

  function createFlare(input) {
    var options = input || {};
    var energy = clamp(Number(options.energy) || 0, 0, 1);
    return {
      id: options.id === undefined ? 'flare-' + Math.random().toString(36).slice(2, 10) : options.id,
      lat: clamp(Number(options.lat) || 0, -90, 90),
      lon: normalizeLon(Number(options.lon) || 0),
      energy: energy,
      grade: classifyFlare(energy),
      startedAt: Number(options.startedAt) || Date.now(),
      simStartedAt: Number(options.simStartedAt) || 0,
    };
  }

  function appendFlareLog(log, flare, limit) {
    var max = limit === undefined ? FLARE_LOG_LIMIT : limit;
    var list = Array.isArray(log) ? log.slice() : [];
    list.unshift(flare);
    return list.slice(0, max);
  }

  function deriveActivity(input) {
    var options = input || {};
    var flares = Array.isArray(options.flares) ? options.flares : [];
    var now = Number(options.now) || Date.now();
    var windowMs = Number(options.windowMs) || ACTIVITY_WINDOW_MS;
    var level = clamp(Number(options.activityLevel) || 0, 0, 1);
    var recent = flares.some(function (flare) {
      return flare && Number.isFinite(flare.startedAt) && now - flare.startedAt <= windowMs;
    });
    var active = recent || level >= 0.7;
    return active ? { state: 'active', label: '活跃' } : { state: 'quiet', label: '平静' };
  }

  function normalizeLon(lon) {
    var value = ((Number(lon) || 0) + 180) % 360;
    if (value < 0) value += 360;
    return value - 180;
  }

  function formatMissionTime(elapsedMs) {
    var total = Math.max(0, Math.floor((Number(elapsedMs) || 0) / 1000));
    var hours = Math.floor(total / 3600);
    var minutes = Math.floor((total % 3600) / 60);
    var seconds = total % 60;
    return (
      'T+' +
      String(hours).padStart(2, '0') +
      ':' +
      String(minutes).padStart(2, '0') +
      ':' +
      String(seconds).padStart(2, '0')
    );
  }

  function formatCoord(lat, lon) {
    var latValue = clamp(Number(lat) || 0, -90, 90);
    var lonValue = normalizeLon(lon);
    return (
      Math.abs(latValue).toFixed(1) +
      '°' +
      (latValue >= 0 ? 'N' : 'S') +
      ' ' +
      Math.abs(lonValue).toFixed(1) +
      '°' +
      (lonValue >= 0 ? 'E' : 'W')
    );
  }

  function rotX(p, angle) {
    var s = Math.sin(angle);
    var c = Math.cos(angle);
    return [p[0], c * p[1] - s * p[2], s * p[1] + c * p[2]];
  }

  function rotY(p, angle) {
    var s = Math.sin(angle);
    var c = Math.cos(angle);
    return [c * p[0] - s * p[2], p[1], s * p[0] + c * p[2]];
  }

  function localFromView(point, lonDeg, latDeg) {
    var rotated = rotY(point, -lonDeg * DEG);
    return rotX(rotated, -latDeg * DEG);
  }

  function viewLatLon(point, lonDeg, latDeg) {
    var local = localFromView(point, lonDeg, latDeg);
    return {
      lat: Math.asin(clamp(local[1], -1, 1)) / DEG,
      lon: Math.atan2(local[0], local[2]) / DEG,
    };
  }

  function projectScreenToSphere(input) {
    var options = input || {};
    var width = Number(options.width);
    var height = Number(options.height);
    if (!(width > 0) || !(height > 0)) return null;

    var x = Number(options.x);
    var y = Number(options.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;

    var aspect = width / height;
    var tanHalf = Math.tan(clampFov(Number(options.fov) || DEFAULT_CAMERA.fov) * DEG * 0.5);
    var nx = (x / width) * 2 - 1;
    var ny = 1 - (y / height) * 2;

    var dir = [nx * tanHalf * aspect, ny * tanHalf, -1];
    var length = Math.hypot(dir[0], dir[1], dir[2]);
    dir = [dir[0] / length, dir[1] / length, dir[2] / length];

    var ro = [0, 0, CAMERA_DISTANCE];
    var b = ro[2] * dir[2];
    var c = CAMERA_DISTANCE * CAMERA_DISTANCE - 1;
    var disc = b * b - c;
    if (disc <= 0) return null;

    var t = -b - Math.sqrt(disc);
    if (t <= 0) return null;

    var hit = [ro[0] + dir[0] * t, ro[1] + dir[1] * t, ro[2] + dir[2] * t];
    var result = viewLatLon(hit, Number(options.lon) || 0, Number(options.lat) || 0);
    return { lat: result.lat, lon: normalizeLon(result.lon) };
  }

  function visibleFlareSpot(camera, random) {
    var rand = typeof random === 'function' ? random : Math.random;
    var lat = Number(camera && camera.lat) || 0;
    var lon = Number(camera && camera.lon) || 0;
    return {
      lat: clamp(lat + (rand() - 0.5) * 70, -70, 70),
      lon: normalizeLon(lon + (rand() - 0.5) * 70),
    };
  }

  return {
    BANDS: BANDS,
    QUALITY: QUALITY,
    DEFAULT_CAMERA: DEFAULT_CAMERA,
    CAMERA_LIMITS: CAMERA_LIMITS,
    PARAM_RANGES: PARAM_RANGES,
    PARAM_KEYS: PARAM_KEYS,
    FLARE_THRESHOLDS: FLARE_THRESHOLDS,
    FLARE_LOG_LIMIT: FLARE_LOG_LIMIT,
    ACTIVITY_WINDOW_MS: ACTIVITY_WINDOW_MS,
    CAMERA_DISTANCE: CAMERA_DISTANCE,
    clamp: clamp,
    clampFov: clampFov,
    clampParams: clampParams,
    defaultParams: defaultParams,
    mulberry32: mulberry32,
    randomizeParams: randomizeParams,
    classifyFlare: classifyFlare,
    createFlare: createFlare,
    appendFlareLog: appendFlareLog,
    deriveActivity: deriveActivity,
    normalizeLon: normalizeLon,
    formatMissionTime: formatMissionTime,
    formatCoord: formatCoord,
    localFromView: localFromView,
    viewLatLon: viewLatLon,
    projectScreenToSphere: projectScreenToSphere,
    visibleFlareSpot: visibleFlareSpot,
  };
});
