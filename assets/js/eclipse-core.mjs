/**
 * 蚀象仪核心天文/蚀几何模块（纯函数，无渲染依赖）。
 * 使用程序化缩放轨道（非真实星历），但日/月食判定基于同一套三体几何。
 * 浏览器与 Node 单测共用本文件。
 */

export const EARTH_ORBIT_DAYS = 365.25;
export const MOON_ORBIT_DAYS = 27.32;

export const DEFAULT_SCENE = Object.freeze({
  sunRadius: 8,
  earthRadius: 2.2,
  moonRadius: 0.9,
  earthOrbitRadius: 80,
  moonOrbitRadius: 6.5,
  inclinationDeg: 5.1,
});

export const PHASE_NAMES = Object.freeze([
  '新月',
  '娥眉月',
  '上弦月',
  '盈凸月',
  '满月',
  '亏凸月',
  '下弦月',
  '残月',
]);

export const SOLAR_LABELS = Object.freeze({ none: '无', partial: '偏食', total: '全食' });
export const LUNAR_LABELS = Object.freeze({
  none: '无',
  penumbral: '半影',
  partial: '偏食',
  total: '全食',
});

const DEG = Math.PI / 180;
const EPS = 1e-9;

export function degToRad(deg) {
  return deg * DEG;
}

function v(x, y, z) {
  return [x, y, z];
}

function add(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function sub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function scale(a, s) {
  return [a[0] * s, a[1] * s, a[2] * s];
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function length(a) {
  return Math.hypot(a[0], a[1], a[2]);
}

function normalize(a) {
  const len = length(a);
  if (len < EPS) return [0, 0, 0];
  return [a[0] / len, a[1] / len, a[2] / len];
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function earthPosition(thetaE, orbitRadius = DEFAULT_SCENE.earthOrbitRadius) {
  return v(orbitRadius * Math.cos(thetaE), orbitRadius * Math.sin(thetaE), 0);
}

/**
 * 月球相对地球的偏移。为让“轨道倾角”在演示中直接改变蚀的几何，
 * 演示用轨道面绕日地连线旋转：食相时刻的高度偏移 = r * sin(i)。
 */
export function moonOffset(
  thetaM,
  inclinationRad = degToRad(DEFAULT_SCENE.inclinationDeg),
  orbitRadius = DEFAULT_SCENE.moonOrbitRadius,
) {
  const c = Math.cos(thetaM);
  return v(orbitRadius * c * Math.cos(inclinationRad), orbitRadius * Math.sin(thetaM), orbitRadius * c * Math.sin(inclinationRad));
}

/**
 * 根据模拟时间与预设相位偏移计算三体位置。
 */
export function computePositions({
  simDays = 0,
  thetaE0 = 0,
  thetaM0 = 0,
  inclinationDeg = DEFAULT_SCENE.inclinationDeg,
  earthOrbitRadius = DEFAULT_SCENE.earthOrbitRadius,
  moonOrbitRadius = DEFAULT_SCENE.moonOrbitRadius,
} = {}) {
  const thetaE = thetaE0 + (2 * Math.PI * simDays) / EARTH_ORBIT_DAYS;
  const thetaM = thetaM0 + (2 * Math.PI * simDays) / MOON_ORBIT_DAYS;
  const earth = earthPosition(thetaE, earthOrbitRadius);
  const moon = add(earth, moonOffset(thetaM, degToRad(inclinationDeg), moonOrbitRadius));
  return { sun: v(0, 0, 0), earth, moon, thetaE, thetaM };
}

export function sunDirectionFrom(earth) {
  return normalize(scale(earth, -1));
}

/**
 * 月相：地心处太阳与月球的距角、被照亮比例、盈亏与中文名。
 */
export function moonPhase({ earth, moon, sun = [0, 0, 0] }) {
  const sunDir = normalize(sub(sun, earth));
  const moonDir = normalize(sub(moon, earth));
  const cosElongation = clamp(dot(sunDir, moonDir), -1, 1);
  const elongationRad = Math.acos(cosElongation);
  const elongationDeg = elongationRad / DEG;
  const illuminated = (1 - cosElongation) / 2;
  const signed = Math.atan2(dot(cross(sunDir, moonDir), [0, 0, 1]), cosElongation);
  const waxing = signed > 0;
  return {
    elongationRad,
    elongationDeg,
    illuminated,
    waxing,
    name: moonPhaseName(elongationDeg, waxing),
  };
}

export function moonPhaseName(elongationDeg, waxing) {
  const angle = ((elongationDeg % 360) + 360) % 360;
  const illuminated = (1 - Math.cos(angle * DEG)) / 2;
  if (illuminated < 0.02) return '新月';
  if (illuminated > 0.98) return '满月';
  if (Math.abs(angle - 90) < 5) return waxing ? '上弦月' : '下弦月';
  if (Math.abs(angle - 270) < 5) return waxing ? '上弦月' : '下弦月';
  if (illuminated < 0.5) return waxing ? '娥眉月' : '残月';
  return waxing ? '盈凸月' : '亏凸月';
}

function raySphere(origin, dir, center, radius) {
  const oc = sub(origin, center);
  const b = 2 * dot(oc, dir);
  const c = dot(oc, oc) - radius * radius;
  const disc = b * b - 4 * c;
  if (disc < 0) return null;
  const sqrtDisc = Math.sqrt(disc);
  const t1 = (-b - sqrtDisc) / 2;
  const t2 = (-b + sqrtDisc) / 2;
  const t = t1 > EPS ? t1 : t2 > EPS ? t2 : null;
  if (t === null) return null;
  return add(origin, scale(dir, t));
}

/**
 * 日食判定：月球本影/半影锥与地球相交。
 * 返回 state = none | partial | total，并给出锥体半径与地表阴影落点。
 */
export function classifySolarEclipse({
  sun = [0, 0, 0],
  earth,
  moon,
  sunRadius = DEFAULT_SCENE.sunRadius,
  earthRadius = DEFAULT_SCENE.earthRadius,
  moonRadius = DEFAULT_SCENE.moonRadius,
}) {
  const axis = normalize(sub(moon, sun));
  const rel = sub(earth, moon);
  const xc = dot(rel, axis);
  const dsm = length(sub(moon, sun));
  const sunBigger = sunRadius > moonRadius;
  const umbraLength = sunBigger ? (moonRadius * dsm) / (sunRadius - moonRadius) : Infinity;

  if (xc <= 0 || dsm < EPS) {
    return {
      state: 'none',
      magnitude: 0,
      axisDistance: length(rel),
      umbraRadius: 0,
      penumbraRadius: 0,
      umbraLength,
      surfacePoint: null,
      surfaceNormal: null,
    };
  }

  const umbraRadius = xc < umbraLength ? moonRadius * (1 - xc / umbraLength) : 0;
  const penumbraRadius = moonRadius + (xc * (sunRadius + moonRadius)) / dsm;
  const perpVec = sub(rel, scale(axis, xc));
  const axisDistance = length(perpVec);

  let state = 'none';
  if (umbraRadius > 0 && axisDistance <= earthRadius + umbraRadius) {
    state = 'total';
  } else if (axisDistance <= earthRadius + penumbraRadius) {
    state = 'partial';
  }

  const sunDir = normalize(sub(sun, earth));
  const moonDir = normalize(sub(moon, earth));
  const angularSun = Math.asin(clamp(sunRadius / length(sub(sun, earth)), -1, 1));
  const angularMoon = Math.asin(clamp(moonRadius / length(sub(moon, earth)), -1, 1));
  const angularSep = Math.acos(clamp(dot(sunDir, moonDir), -1, 1));
  const magnitude = clamp((angularSun + angularMoon - angularSep) / (2 * angularSun), 0, 2);

  let surfacePoint = raySphere(moon, axis, earth, earthRadius);
  if (!surfacePoint) {
    const dir = axisDistance > EPS ? normalize(perpVec) : sunDir;
    surfacePoint = add(earth, scale(dir, earthRadius));
  }
  const surfaceNormal = normalize(sub(surfacePoint, earth));

  return {
    state,
    magnitude,
    axisDistance,
    umbraRadius,
    penumbraRadius,
    umbraLength,
    surfacePoint,
    surfaceNormal,
  };
}

/**
 * 月食判定：月球本影/半影锥与地球本影/半影锥的相互位置。
 * 返回 state = none | penumbral | partial | total，并给出月面食分（用于血月着色）。
 */
export function classifyLunarEclipse({
  sun = [0, 0, 0],
  earth,
  moon,
  sunRadius = DEFAULT_SCENE.sunRadius,
  earthRadius = DEFAULT_SCENE.earthRadius,
  moonRadius = DEFAULT_SCENE.moonRadius,
}) {
  const axis = normalize(sub(earth, sun));
  const rel = sub(moon, earth);
  const xm = dot(rel, axis);
  const dse = length(sub(earth, sun));
  const sunBigger = sunRadius > earthRadius;
  const umbraLength = sunBigger ? (earthRadius * dse) / (sunRadius - earthRadius) : Infinity;

  if (xm <= 0 || dse < EPS) {
    return {
      state: 'none',
      magnitude: 0,
      axisDistance: length(rel),
      umbraRadius: 0,
      penumbraRadius: 0,
      umbraLength,
      moonDistanceFromEarth: length(rel),
    };
  }

  const umbraRadius = xm < umbraLength ? earthRadius * (1 - xm / umbraLength) : 0;
  const penumbraRadius = earthRadius + (xm * (sunRadius + earthRadius)) / dse;
  const perpVec = sub(rel, scale(axis, xm));
  const axisDistance = length(perpVec);

  let state = 'none';
  if (umbraRadius > 0 && axisDistance + moonRadius <= umbraRadius) {
    state = 'total';
  } else if (umbraRadius > 0 && axisDistance < umbraRadius + moonRadius) {
    state = 'partial';
  } else if (axisDistance <= penumbraRadius + moonRadius) {
    state = 'penumbral';
  }

  const umbralOverlap = clamp((umbraRadius + moonRadius - axisDistance) / (2 * moonRadius), 0, 1);
  return {
    state,
    magnitude: state === 'none' ? 0 : umbralOverlap,
    axisDistance,
    umbraRadius,
    penumbraRadius,
    umbraLength,
    moonDistanceFromEarth: length(rel),
    umbralOverlap,
  };
}

/**
 * 预设：相位偏移与相机建议。相机偏移相对跟随目标（地球或月球）。
 */
export const PRESETS = Object.freeze({
  panorama: {
    thetaE0: 0.35,
    thetaM0: Math.PI * 1.25,
    timeSpeed: 0.35,
    follow: 'system',
    cameraOffset: [0, 46, 108],
  },
  solar: {
    thetaE0: 0,
    thetaM0: Math.PI,
    timeSpeed: 0.08,
    follow: 'earth',
    cameraOffset: [-14, 9, 8],
  },
  lunar: {
    thetaE0: 0,
    thetaM0: 0,
    timeSpeed: 0.08,
    follow: 'moon',
    cameraOffset: [4, 3.2, 9.5],
  },
  terminator: {
    thetaE0: 0,
    thetaM0: Math.PI * 0.55,
    timeSpeed: 0.12,
    follow: 'earth',
    cameraOffset: [0, 2.2, 9.2],
  },
});

/**
 * 一次性评估当前三体状态，供渲染与 HUD 共用。
 */
export function evaluateScene({
  simDays,
  thetaE0,
  thetaM0,
  inclinationDeg,
  earthOrbitRadius = DEFAULT_SCENE.earthOrbitRadius,
  moonOrbitRadius = DEFAULT_SCENE.moonOrbitRadius,
  sunRadius = DEFAULT_SCENE.sunRadius,
  earthRadius = DEFAULT_SCENE.earthRadius,
  moonRadius = DEFAULT_SCENE.moonRadius,
}) {
  const positions = computePositions({
    simDays,
    thetaE0,
    thetaM0,
    inclinationDeg,
    earthOrbitRadius,
    moonOrbitRadius,
  });
  const phase = moonPhase(positions);
  const solar = classifySolarEclipse({
    ...positions,
    sunRadius,
    earthRadius,
    moonRadius,
  });
  const lunar = classifyLunarEclipse({
    ...positions,
    sunRadius,
    earthRadius,
    moonRadius,
  });
  return { positions, phase, solar, lunar };
}

/**
 * 三体包围球：以日地连线中点为球心，覆盖太阳、地球、月球三者。
 * 供相机取景计算可视范围，避免任一成员被视口或常驻面板裁切。
 */
export function systemBoundingSphere(positions, radii = DEFAULT_SCENE) {
  const sunRadius = radii.sunRadius ?? DEFAULT_SCENE.sunRadius;
  const earthRadius = radii.earthRadius ?? DEFAULT_SCENE.earthRadius;
  const moonRadius = radii.moonRadius ?? DEFAULT_SCENE.moonRadius;
  const sun = positions.sun || [0, 0, 0];
  const earth = positions.earth;
  const moon = positions.moon;
  const center = [
    (sun[0] + earth[0]) / 2,
    (sun[1] + earth[1]) / 2,
    (sun[2] + earth[2]) / 2,
  ];
  let radius = length(sub(sun, center)) + sunRadius;
  radius = Math.max(radius, length(sub(earth, center)) + earthRadius);
  if (moon) radius = Math.max(radius, length(sub(moon, center)) + moonRadius);
  return { center, radius };
}

/**
 * 使半径为 radius 的包围球完整落入视锥所需的最小相机距离。
 * 同时约束垂直与水平方向，取较小的半视角作为限制，再乘以安全系数。
 */
export function fitCameraDistance(radius, vFovDeg, aspect, padding = 1) {
  const vHalf = degToRad(vFovDeg) / 2;
  const hHalf = Math.atan(Math.tan(vHalf) * Math.max(aspect, EPS));
  const half = Math.min(vHalf, hHalf);
  return (radius / Math.sin(half)) * padding;
}

/**
 * 可视舞台矩形：桌面端扣除右侧常驻控制台保留区后的有效画面区域。
 */
export function stageRect(width, height, reserveRight = 0) {
  const reserve = Math.max(reserveRight, 0);
  const w = Math.max(width - reserve, 1);
  return {
    x: 0,
    y: 0,
    width: w,
    height,
    right: w,
    bottom: height,
    aspect: w / height,
    reserveRight: reserve,
  };
}

/**
 * 世界空间半径在屏幕上的像素半径（透视投影近似）。
 */
export function projectedRadiusPx(worldRadius, distance, viewportHeight, vFovDeg) {
  if (distance <= 0) return 0;
  const vHalf = degToRad(vFovDeg) / 2;
  return (worldRadius / distance) * (viewportHeight / 2) / Math.tan(vHalf);
}
