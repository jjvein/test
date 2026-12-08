/**
 * 旋转六边形弹球纯物理核心。
 * Canvas 坐标 y 轴向下：正角度在屏幕上表现为顺时针旋转，重力沿 +y。
 * 本模块不依赖 DOM，浏览器控制器与 Node 单测共用。
 */

export const HEXAGON_DEFAULTS = Object.freeze({
  radius: 300,
  gravity: 1000,
  restitution: 0.82,
  friction: 1.4,
  airDrag: 0.04,
  rotationSpeed: 0.7,
  ballCount: 8,
  ballRadiusMin: 11,
  ballRadiusMax: 21,
  maxSpeed: 4200,
  substep: 1 / 240,
  maxFrame: 1 / 30,
  seed: 20261208,
});

export const HEXAGON_BALL_COLORS = Object.freeze([
  '#ff6b6b',
  '#ffd93d',
  '#4dd4ac',
  '#5b8cff',
  '#c77dff',
  '#ff9f43',
  '#4cc9f0',
  '#f72585',
  '#a3e635',
  '#f472b6',
  '#38bdf8',
  '#fbbf24',
]);

const TAU = Math.PI * 2;
const SQRT3_2 = Math.sqrt(3) / 2;

// 局部坐标系中六条边的外法线（顶点位于 rotation + 30° + i·60°）。
const SIDE_NORMALS = Object.freeze(
  Array.from({ length: 6 }, (_, index) => {
    const angle = (index * Math.PI) / 3;
    return Object.freeze({ x: Math.cos(angle), y: Math.sin(angle) });
  }),
);

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hexagonApothem(radius) {
  return radius * SQRT3_2;
}

export function hexagonVertices(radius, rotation = 0) {
  return Array.from({ length: 6 }, (_, index) => {
    const angle = rotation + Math.PI / 6 + (index * Math.PI) / 3;
    return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
  });
}

function localPoint(x, y, rotation) {
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  return { x: x * cos + y * sin, y: -x * sin + y * cos };
}

function worldPoint(x, y, rotation) {
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  return { x: x * cos - y * sin, y: x * sin + y * cos };
}

function rotateVector(x, y, rotation) {
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  return { x: x * cos - y * sin, y: x * sin + y * cos };
}

/** 球心到六边形边界的最小“越界量”：>0 表示已越出允许区域。 */
export function violationAt(x, y, ballRadius, radius, rotation = 0) {
  const p = localPoint(x, y, rotation);
  const limit = hexagonApothem(radius) - ballRadius;
  let worst = -Infinity;
  for (const normal of SIDE_NORMALS) {
    const distance = p.x * normal.x + p.y * normal.y - limit;
    if (distance > worst) worst = distance;
  }
  return worst;
}

/** 纯几何约束：把球投影回六边形内部（不含速度响应）。 */
export function projectInside(ball, hexRadius, rotation = 0, iterations = 6) {
  const limit = hexagonApothem(hexRadius) - ball.r;
  if (limit <= 0) {
    ball.x = 0;
    ball.y = 0;
    return true;
  }
  let corrected = false;
  for (let pass = 0; pass < iterations; pass += 1) {
    const p = localPoint(ball.x, ball.y, rotation);
    let moved = false;
    for (const normal of SIDE_NORMALS) {
      const distance = p.x * normal.x + p.y * normal.y - limit;
      if (distance > 0) {
        p.x -= distance * normal.x;
        p.y -= distance * normal.y;
        moved = true;
      }
    }
    if (!moved) break;
    const world = worldPoint(p.x, p.y, rotation);
    ball.x = world.x;
    ball.y = world.y;
    corrected = true;
  }
  return corrected;
}

function clampSpeed(ball, maxSpeed) {
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > maxSpeed && speed > 0) {
    const scale = maxSpeed / speed;
    ball.vx *= scale;
    ball.vy *= scale;
  }
}

function pushBall(state, x, y, r) {
  const ball = {
    x,
    y,
    vx: (state.random() - 0.5) * 70,
    vy: (state.random() - 0.5) * 70,
    r,
    color: HEXAGON_BALL_COLORS[state.balls.length % HEXAGON_BALL_COLORS.length],
  };
  projectInside(ball, state.params.radius, state.angle, 8);
  state.balls.push(ball);
  return ball;
}

/** 在六边形内部安全位置生成一个新球（确定性随机源）。 */
export function addBall(state) {
  const { radius, ballRadiusMin, ballRadiusMax } = state.params;
  const limit = hexagonApothem(radius);
  const minRadius = Math.max(3, Math.min(ballRadiusMin, ballRadiusMax));
  const maxRadius = Math.max(
    minRadius,
    Math.min(Math.max(ballRadiusMin, ballRadiusMax), limit * 0.3),
  );
  const spawnLimit = Math.max(limit * 0.62, 1);

  for (let attempt = 0; attempt < 120; attempt += 1) {
    const r = minRadius + state.random() * (maxRadius - minRadius);
    const angle = state.random() * TAU;
    const distance = Math.sqrt(state.random()) * spawnLimit;
    const x = Math.cos(angle) * distance;
    const y = Math.sin(angle) * distance;
    if (violationAt(x, y, r, radius, state.angle) > -(r + 1)) continue;
    if (state.balls.some((other) => Math.hypot(other.x - x, other.y - y) < other.r + r + 2)) {
      continue;
    }
    return pushBall(state, x, y, r);
  }

  const index = state.balls.length;
  const angle = index * 2.399963229728653;
  const distance = Math.min(spawnLimit, 24 + index * 10);
  return pushBall(
    state,
    Math.cos(angle) * distance,
    Math.sin(angle) * distance,
    (minRadius + maxRadius) / 2,
  );
}

export function createState(options = {}) {
  const params = { ...HEXAGON_DEFAULTS, ...options };
  params.radius = Math.max(40, params.radius);
  const apothem = hexagonApothem(params.radius);
  params.ballRadiusMin = clamp(params.ballRadiusMin, 3, apothem * 0.28);
  params.ballRadiusMax = clamp(params.ballRadiusMax, params.ballRadiusMin, apothem * 0.32);

  const state = {
    params,
    angle: 0,
    time: 0,
    balls: [],
    random: mulberry32(params.seed),
    seed: params.seed,
    outside: 0,
    maxPenetration: 0,
    recoveries: 0,
  };
  const count = clamp(Math.round(params.ballCount), 0, 24);
  for (let index = 0; index < count; index += 1) addBall(state);
  return state;
}

export function resetState(state, seed = state.params.seed) {
  state.angle = 0;
  state.time = 0;
  state.balls = [];
  state.random = mulberry32(seed);
  state.seed = seed;
  state.outside = 0;
  state.maxPenetration = 0;
  state.recoveries = 0;
  const count = clamp(Math.round(state.params.ballCount), 0, 24);
  for (let index = 0; index < count; index += 1) addBall(state);
  return state;
}

export function setBallCount(state, count) {
  const target = clamp(Math.round(count), 1, 24);
  state.params.ballCount = target;
  while (state.balls.length > target) state.balls.pop();
  while (state.balls.length < target) addBall(state);
  return state;
}

/** 球与球碰撞：冲量按质量（正比于 r²）分配，恢复系数取自参数。 */
export function resolveBallCollisions(state) {
  const balls = state.balls;
  const restitution = state.params.restitution;
  for (let i = 0; i < balls.length; i += 1) {
    for (let j = i + 1; j < balls.length; j += 1) {
      const a = balls[i];
      const b = balls[j];
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      const minDistance = a.r + b.r;
      let distanceSq = dx * dx + dy * dy;
      if (distanceSq >= minDistance * minDistance) continue;
      let distance = Math.sqrt(distanceSq);
      if (distance === 0) {
        dx = 1;
        dy = 0;
        distance = 1e-6;
        distanceSq = distance * distance;
      }
      const nx = dx / distance;
      const ny = dy / distance;
      const overlap = minDistance - distance;
      const invMassA = 1 / (a.r * a.r);
      const invMassB = 1 / (b.r * b.r);
      const totalInvMass = invMassA + invMassB;
      if (totalInvMass <= 0) continue;

      a.x -= nx * overlap * (invMassA / totalInvMass);
      a.y -= ny * overlap * (invMassA / totalInvMass);
      b.x += nx * overlap * (invMassB / totalInvMass);
      b.y += ny * overlap * (invMassB / totalInvMass);

      const relativeVx = b.vx - a.vx;
      const relativeVy = b.vy - a.vy;
      const normalSpeed = relativeVx * nx + relativeVy * ny;
      if (normalSpeed < 0) {
        const impulse = (-(1 + restitution) * normalSpeed) / totalInvMass;
        a.vx -= impulse * invMassA * nx;
        a.vy -= impulse * invMassA * ny;
        b.vx += impulse * invMassB * nx;
        b.vy += impulse * invMassB * ny;
        clampSpeed(a, state.params.maxSpeed);
        clampSpeed(b, state.params.maxSpeed);
      }
    }
  }
}

function resolveWallContacts(state, ball, substep) {
  const { radius, restitution, friction, rotationSpeed, maxSpeed } = state.params;
  const limit = hexagonApothem(radius) - ball.r;
  if (limit <= 0) {
    ball.x = 0;
    ball.y = 0;
    ball.vx = 0;
    ball.vy = 0;
    return;
  }

  for (let pass = 0; pass < 2; pass += 1) {
    const p = localPoint(ball.x, ball.y, state.angle);
    let touched = false;
    for (const normal of SIDE_NORMALS) {
      const penetration = p.x * normal.x + p.y * normal.y - limit;
      if (penetration <= 0) continue;
      p.x -= penetration * normal.x;
      p.y -= penetration * normal.y;
      touched = true;

      const contact = worldPoint(p.x, p.y, state.angle);
      const worldNormal = rotateVector(normal.x, normal.y, state.angle);
      // 旋转壁在接触点的速度：v_wall = ω × r（y 轴向下时正值即屏幕顺时针）。
      const wallVx = -rotationSpeed * contact.y;
      const wallVy = rotationSpeed * contact.x;
      let relativeVx = ball.vx - wallVx;
      let relativeVy = ball.vy - wallVy;
      let normalSpeed = relativeVx * worldNormal.x + relativeVy * worldNormal.y;
      let tangentVx = relativeVx - normalSpeed * worldNormal.x;
      let tangentVy = relativeVy - normalSpeed * worldNormal.y;
      if (normalSpeed > 0) normalSpeed = -normalSpeed * restitution;
      const keep = Math.exp(-friction * substep);
      tangentVx *= keep;
      tangentVy *= keep;
      ball.vx = wallVx + normalSpeed * worldNormal.x + tangentVx;
      ball.vy = wallVy + normalSpeed * worldNormal.y + tangentVy;
      clampSpeed(ball, maxSpeed);
    }
    if (!touched) break;
    const world = worldPoint(p.x, p.y, state.angle);
    ball.x = world.x;
    ball.y = world.y;
  }
}

/** 兜底硬约束：任何速度下都把球心收紧到六边形内，杜绝穿模。 */
function enforceContainment(state, ball) {
  const { radius, rotationSpeed, maxSpeed } = state.params;
  const limit = hexagonApothem(radius) - ball.r;
  if (limit <= 0) {
    ball.x = 0;
    ball.y = 0;
    ball.vx = 0;
    ball.vy = 0;
    return;
  }

  for (let pass = 0; pass < 6; pass += 1) {
    const p = localPoint(ball.x, ball.y, state.angle);
    let moved = false;
    for (const normal of SIDE_NORMALS) {
      const penetration = p.x * normal.x + p.y * normal.y - limit;
      if (penetration <= 0) continue;
      p.x -= penetration * normal.x;
      p.y -= penetration * normal.y;
      moved = true;

      const contact = worldPoint(p.x, p.y, state.angle);
      const worldNormal = rotateVector(normal.x, normal.y, state.angle);
      const wallVx = -rotationSpeed * contact.y;
      const wallVy = rotationSpeed * contact.x;
      let relativeVx = ball.vx - wallVx;
      let relativeVy = ball.vy - wallVy;
      const normalSpeed = relativeVx * worldNormal.x + relativeVy * worldNormal.y;
      if (normalSpeed > 0) {
        relativeVx -= normalSpeed * worldNormal.x;
        relativeVy -= normalSpeed * worldNormal.y;
        ball.vx = wallVx + relativeVx;
        ball.vy = wallVy + relativeVy;
        clampSpeed(ball, maxSpeed);
      }
    }
    if (!moved) break;
    const world = worldPoint(p.x, p.y, state.angle);
    ball.x = world.x;
    ball.y = world.y;
  }
}

/** 越界球数（默认容差 1e-6），供单测与 E2E 断言。 */
export function measureOutside(state, tolerance = 1e-6) {
  let count = 0;
  for (const ball of state.balls) {
    if (violationAt(ball.x, ball.y, ball.r, state.params.radius, state.angle) > tolerance) {
      count += 1;
    }
  }
  return count;
}

export function measureMaxPenetration(state) {
  let worst = 0;
  for (const ball of state.balls) {
    const violation = violationAt(ball.x, ball.y, ball.r, state.params.radius, state.angle);
    if (violation > worst) worst = violation;
  }
  return worst;
}

function substep(state, h) {
  state.time += h;
  state.angle += state.params.rotationSpeed * h;

  const { gravity, airDrag, maxSpeed } = state.params;
  const drag = Math.exp(-airDrag * h);
  for (const ball of state.balls) {
    ball.vy += gravity * h;
    ball.vx *= drag;
    ball.vy *= drag;
    clampSpeed(ball, maxSpeed);
    ball.x += ball.vx * h;
    ball.y += ball.vy * h;
    if (
      !Number.isFinite(ball.x) ||
      !Number.isFinite(ball.y) ||
      !Number.isFinite(ball.vx) ||
      !Number.isFinite(ball.vy)
    ) {
      ball.x = 0;
      ball.y = 0;
      ball.vx = 0;
      ball.vy = 0;
      state.recoveries += 1;
    }
  }

  resolveBallCollisions(state);
  for (const ball of state.balls) resolveWallContacts(state, ball, h);
  for (const ball of state.balls) enforceContainment(state, ball);

  state.outside = measureOutside(state);
  state.maxPenetration = measureMaxPenetration(state);
}

/** 以固定上限帧长推进 dt 秒；内部再切分为 1/240s 子步。 */
export function step(state, dt) {
  if (!Number.isFinite(dt) || dt <= 0) return state;
  const frame = Math.min(dt, state.params.maxFrame);
  const substepSize = state.params.substep;
  const count = Math.max(1, Math.ceil(frame / substepSize - 1e-9));
  const h = frame / count;
  for (let index = 0; index < count; index += 1) substep(state, h);
  return state;
}

/** 同步快进指定秒数（供测试与验收钩子使用）。 */
export function runFor(state, seconds, dt = 1 / 60) {
  let remaining = seconds;
  while (remaining > 0) {
    const slice = Math.min(dt, remaining);
    step(state, slice);
    remaining -= slice;
  }
  return state;
}
