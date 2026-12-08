/**
 * 机械镂空腕表纯逻辑：时间→指针角度、齿轮啮合链与齿形路径。
 * 浏览器（assets/js/watch.js）与 Node 单测共用，不触碰 DOM。
 */

export const BASE_OMEGA_DEG_PER_SEC = 6; // 秒轮：1 转/分
export const RING_MODULE_FACTOR = 30; // 齿轮中心所在圆半径 = module × 30

export const WATCH_TRAIN_SPEC = Object.freeze([
  { id: 'seconds', teeth: 48 },
  { id: 'third-pinion', teeth: 16 },
  { id: 'third-wheel', teeth: 36 },
  { id: 'fourth-pinion', teeth: 12 },
  { id: 'fourth-wheel', teeth: 30 },
  { id: 'escape-pinion', teeth: 14 },
]);

export const WATCH_GEOMETRY = Object.freeze({
  width: 800,
  height: 1040,
  cx: 400,
  cy: 480,
  caseRadius: 330,
  bezelOuter: 316,
  dialRadius: 286,
  dialInner: 238,
  module: 4,
  hourLength: 128,
  minuteLength: 190,
  secondLength: 232,
});

const TAU = Math.PI * 2;

export function normalizeDegrees(deg) {
  const value = deg % 360;
  return value < 0 ? value + 360 : value;
}

function frac(value) {
  return value - Math.floor(value);
}

/**
 * 本地时间 → 三针角度（0° 指向 12 点，顺时针）。
 * 秒针平滑，分针/时针随秒连续推进；每帧由同一时间快照重新计算，不做累加。
 */
export function handAngles(date) {
  const seconds = date.getSeconds() + date.getMilliseconds() / 1000;
  const minutes = date.getMinutes() + seconds / 60;
  const hours = (date.getHours() % 12) + minutes / 60;
  return { hour: hours * 30, minute: minutes * 6, second: seconds * 6 };
}

/**
 * 齿轮齿相位：0 表示某颗齿正对接触方向，0.5 表示齿槽正对接触方向。
 */
export function toothPhase(contactAngle, gearAngle, teeth) {
  return frac(((contactAngle - gearAngle) * teeth) / TAU);
}

/**
 * 两个外啮合齿轮的啮合不变量：齿对齿时应为 0.5（模 1）。
 */
export function meshInvariant(contactAngle, gearA, gearB) {
  const uA = toothPhase(contactAngle, gearA.phase, gearA.teeth);
  const uB = toothPhase(contactAngle + Math.PI, gearB.phase, gearB.teeth);
  return frac(uA + uB);
}

/**
 * 构建开放式齿轮传动链：中心距精确等于节圆半径之和，转速比只由齿数决定，
 * 相邻转向相反，初始相位满足 u_A + u_B ≡ 1/2（mod 1）。
 */
export function buildGearTrain({ spec = WATCH_TRAIN_SPEC, module: gearModule = WATCH_GEOMETRY.module } = {}) {
  const ringRadius = gearModule * RING_MODULE_FACTOR;
  const gears = [];
  let ringAngle = 0;

  for (let index = 0; index < spec.length; index += 1) {
    const radius = (gearModule * spec[index].teeth) / 2;
    if (index > 0) {
      const previous = gears[index - 1];
      ringAngle += 2 * Math.asin((previous.radius + radius) / (2 * ringRadius));
    }
    gears.push({
      index,
      id: spec[index].id,
      teeth: spec[index].teeth,
      module: gearModule,
      radius,
      x: ringRadius * Math.cos(ringAngle),
      y: ringRadius * Math.sin(ringAngle),
      ringAngle,
      phase: 0,
      omega: 0,
    });
  }

  gears[0].omega = BASE_OMEGA_DEG_PER_SEC;
  for (let index = 1; index < gears.length; index += 1) {
    gears[index].omega = (-gears[index - 1].omega * gears[index - 1].teeth) / gears[index].teeth;
  }

  for (let index = 1; index < gears.length; index += 1) {
    const previous = gears[index - 1];
    const current = gears[index];
    const contact = Math.atan2(current.y - previous.y, current.x - previous.x);
    const uA = toothPhase(contact, previous.phase, previous.teeth);
    const uB = frac(0.5 - uA);
    current.phase = contact + Math.PI - (TAU * uB) / current.teeth;
  }

  for (const gear of gears) {
    gear.phaseDeg = normalizeDegrees((gear.phase * 180) / Math.PI);
  }

  return { module: gearModule, ringRadius, gears };
}

/**
 * 某一时刻各齿轮的旋转角度（度，已归一化）。全部由绝对时间推导，无累计误差。
 */
export function gearAnglesAt(train, epochMs) {
  const angles = {};
  const seconds = epochMs / 1000;
  for (const gear of train.gears) {
    angles[gear.id] = normalizeDegrees(gear.phaseDeg + gear.omega * seconds);
  }
  return angles;
}

export function gearRadii(gear) {
  const addendum = gear.module;
  return {
    pitch: gear.radius,
    tip: gear.radius + addendum,
    root: gear.radius - addendum * 1.25,
  };
}

/**
 * 生成单个齿轮的闭合 SVG path（局部坐标，0° 齿位于 phase 方向）。
 * 齿顶圆 r + m、齿根圆 r − 1.25m，节圆齿厚为半个齿距。
 */
export function gearPathData(gear) {
  const { teeth, phase } = gear;
  const { tip, root } = gearRadii(gear);
  const step = TAU / teeth;
  const halfTooth = Math.PI / (2 * teeth);
  const tipHalf = halfTooth * 0.5;
  const rootHalf = halfTooth * 0.88;
  const round = (value) => Number(value.toFixed(3));
  const point = (radius, angle) => [
    round(radius * Math.cos(angle)),
    round(radius * Math.sin(angle)),
  ];

  let d = '';
  for (let index = 0; index < teeth; index += 1) {
    const base = phase + index * step;
    const start = point(root, base - rootHalf);
    const tipLeft = point(tip, base - tipHalf);
    const tipRight = point(tip, base + tipHalf);
    const rootRight = point(root, base + rootHalf);
    const nextStart = point(root, base + step - rootHalf);

    d += `${index === 0 ? 'M' : 'L'}${start[0]} ${start[1]}`;
    d += `L${tipLeft[0]} ${tipLeft[1]}`;
    d += `A${round(tip)} ${round(tip)} 0 0 1 ${tipRight[0]} ${tipRight[1]}`;
    d += `L${rootRight[0]} ${rootRight[1]}`;
    d += `A${round(root)} ${round(root)} 0 0 1 ${nextStart[0]} ${nextStart[1]}`;
  }

  return `${d}Z`;
}
