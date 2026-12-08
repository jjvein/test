'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const corePromise = import('../assets/js/hexagon-core.mjs');

const TAU = Math.PI * 2;

test('六边形几何：顶点位于外接圆，中心满足内约束，旋转不影响边长', async () => {
  const core = await corePromise;
  const radius = 300;
  for (const rotation of [0, 0.37, 1.2, 2.9]) {
    const vertices = core.hexagonVertices(radius, rotation);
    assert.equal(vertices.length, 6);
    for (const vertex of vertices) {
      assert.ok(Math.abs(Math.hypot(vertex.x, vertex.y) - radius) < 1e-9);
    }
    const apothem = core.hexagonApothem(radius);
    assert.ok(Math.abs(apothem - (radius * Math.sqrt(3)) / 2) < 1e-9);
    assert.ok(core.violationAt(0, 0, 12, radius, rotation) < -(apothem - 13));
  }
});

test('projectInside 在任意旋转角下把外部球心收回边界内（多角度容差 1e-6）', async () => {
  const core = await corePromise;
  const radius = 240;
  for (let index = 0; index < 24; index += 1) {
    const rotation = (index / 24) * TAU;
    const ball = {
      x: Math.cos(rotation + 1.1) * 5000,
      y: Math.sin(rotation + 1.1) * -4200,
      r: 14,
    };
    const corrected = core.projectInside(ball, radius, rotation, 8);
    assert.equal(corrected, true);
    assert.ok(
      core.violationAt(ball.x, ball.y, ball.r, radius, rotation) <= 1e-6,
      `旋转 ${rotation.toFixed(3)} 时球心应被收回六边形内`,
    );
  }
});

test('重力：无碰撞时速度按 g·t 增长，位置符合半隐式欧拉预期', async () => {
  const core = await corePromise;
  const state = core.createState({
    radius: 1e5,
    ballCount: 1,
    gravity: 1000,
    rotationSpeed: 0,
    airDrag: 0,
    seed: 7,
  });
  const ball = state.balls[0];
  ball.x = 0;
  ball.y = 0;
  ball.vx = 0;
  ball.vy = 0;

  core.runFor(state, 0.5);

  assert.ok(Math.abs(ball.vy - 500) < 1e-6, '下落速度应为 g·t');
  const freeFall = 0.5 * 1000 * 0.5 * 0.5;
  assert.ok(ball.y > freeFall * 0.96 && ball.y < freeFall * 1.04, '位移应接近重力自由落体');
  assert.equal(core.measureOutside(state), 0);
});

test('静止壁碰撞：法向速度按恢复系数反向，切向基本保留且不越界', async () => {
  const core = await corePromise;
  const state = core.createState({
    radius: 300,
    ballCount: 1,
    gravity: 0,
    airDrag: 0,
    rotationSpeed: 0,
    restitution: 0.8,
    seed: 3,
  });
  const ball = state.balls[0];
  const limit = core.hexagonApothem(state.params.radius) - ball.r;
  ball.x = limit - 0.01;
  ball.y = 0;
  ball.vx = 400;
  ball.vy = 0;

  core.step(state, 1 / 240);

  assert.ok(ball.vx < -250, `法向速度应反弹，实际 ${ball.vx.toFixed(2)}`);
  assert.ok(Math.abs(ball.vy) < 1, `切向速度应基本保留，实际 ${ball.vy.toFixed(6)}`);
  assert.equal(core.measureOutside(state), 0);
});

test('运动壁：顺时针旋转的壁会通过切向拖曳带动球并获得速度', async () => {
  const core = await corePromise;
  const state = core.createState({
    radius: 300,
    ballCount: 1,
    gravity: 0,
    airDrag: 0,
    rotationSpeed: 1,
    restitution: 0.5,
    friction: 2,
    seed: 5,
  });
  const ball = state.balls[0];
  // 靠近 30° 顶点方向的球：六边形旋转后该方向会与边法线重合，从而被旋转壁扫到。
  const spawnAngle = Math.PI / 6;
  const spawnDistance = state.params.radius - ball.r - 15;
  ball.x = Math.cos(spawnAngle) * spawnDistance;
  ball.y = Math.sin(spawnAngle) * spawnDistance;
  assert.ok(
    core.violationAt(ball.x, ball.y, ball.r, state.params.radius, state.angle) <= 0,
    '初始位置应合法',
  );
  ball.vx = 0;
  ball.vy = 0;

  core.runFor(state, 1, 1 / 120);

  assert.ok(
    Math.hypot(ball.vx, ball.vy) > 5,
    `旋转壁应带动静止球，实际速度 ${Math.hypot(ball.vx, ball.vy).toFixed(3)}`,
  );
  assert.equal(core.measureOutside(state), 0);
  assert.ok(core.measureMaxPenetration(state) <= 1e-6);
});

test('球球碰撞：等质量弹性碰撞交换速度，动量守恒且重叠被消除', async () => {
  const core = await corePromise;
  const state = core.createState({
    radius: 1e5,
    ballCount: 0,
    gravity: 0,
    airDrag: 0,
    rotationSpeed: 0,
    restitution: 1,
    seed: 2,
  });
  state.balls.push(
    { x: -9, y: 0, vx: 100, vy: 0, r: 10, color: '#ff0000' },
    { x: 9, y: 0, vx: -100, vy: 0, r: 10, color: '#00ff00' },
  );
  const momentumBefore = state.balls.reduce((sum, ball) => sum + ball.vx * ball.r * ball.r, 0);

  core.resolveBallCollisions(state);

  const [first, second] = state.balls;
  assert.ok(Math.abs(first.vx + 100) < 1e-6, `左侧球应交换速度，实际 ${first.vx}`);
  assert.ok(Math.abs(second.vx - 100) < 1e-6, `右侧球应交换速度，实际 ${second.vx}`);
  const momentumAfter = state.balls.reduce((sum, ball) => sum + ball.vx * ball.r * ball.r, 0);
  assert.ok(Math.abs(momentumAfter - momentumBefore) < 1e-6);
  assert.ok(second.x - first.x >= 19.999, '重叠应被位置修正消除');
});

test('极端速度注入后仍被几何约束收回六边形内（防隧穿）', async () => {
  const core = await corePromise;
  const state = core.createState({
    radius: 300,
    ballCount: 1,
    gravity: 0,
    airDrag: 0,
    rotationSpeed: 2.4,
    seed: 11,
  });
  const ball = state.balls[0];
  ball.x = 0;
  ball.y = 0;
  ball.vx = 1e7;
  ball.vy = -5e6;

  core.step(state, 1 / 30);

  assert.equal(core.measureOutside(state), 0);
  assert.ok(core.measureMaxPenetration(state) <= 1e-6);
  assert.ok(Number.isFinite(ball.x) && Number.isFinite(ball.y));
  assert.ok(Number.isFinite(ball.vx) && Number.isFinite(ball.vy));
  assert.ok(Math.hypot(ball.vx, ball.vy) <= state.params.maxSpeed + 1e-6);
});

test('长时间运行 60 秒：12 球 + 最大转速 + 高弹性下持续不越界、不爆炸', async () => {
  const core = await corePromise;
  const state = core.createState({
    radius: 300,
    ballCount: 12,
    gravity: 1800,
    rotationSpeed: 2.4,
    restitution: 0.95,
    seed: 99,
  });
  const dt = 1 / 120;
  const steps = 60 * 120;

  for (let index = 0; index < steps; index += 1) {
    core.step(state, dt);
    if (index % 37 === 0) {
      assert.equal(core.measureOutside(state), 0, `第 ${index} 步出现越界球`);
      assert.ok(core.measureMaxPenetration(state) <= 1e-6, `第 ${index} 步穿透超限`);
      for (const ball of state.balls) {
        assert.ok(Number.isFinite(ball.x) && Number.isFinite(ball.y), '坐标应为有限值');
        assert.ok(Number.isFinite(ball.vx) && Number.isFinite(ball.vy), '速度应为有限值');
        assert.ok(
          Math.hypot(ball.vx, ball.vy) <= state.params.maxSpeed + 1e-6,
          '速度应受上限约束',
        );
      }
    }
  }

  assert.ok(state.time >= 59.99, `模拟时长应覆盖 60 秒，实际 ${state.time}`);
  assert.equal(core.measureOutside(state), 0);
  assert.ok(core.measureMaxPenetration(state) <= 1e-6);
  assert.equal(state.recoveries, 0, '不应出现非有限值兜底重置');
});

test('确定性：同 seed 同参数产生一致初始布局与轨迹，不同 seed 不同', async () => {
  const core = await corePromise;
  const options = { radius: 280, ballCount: 6, seed: 123 };
  const first = core.createState(options);
  const second = core.createState(options);
  core.runFor(first, 2);
  core.runFor(second, 2);

  for (let index = 0; index < first.balls.length; index += 1) {
    assert.ok(Math.abs(first.balls[index].x - second.balls[index].x) < 1e-9);
    assert.ok(Math.abs(first.balls[index].y - second.balls[index].y) < 1e-9);
  }

  const other = core.createState({ ...options, seed: 124 });
  assert.ok(
    other.balls.some(
      (ball, index) => Math.abs(ball.x - first.balls[index].x) > 1e-6,
    ),
    '不同 seed 应产生不同布局',
  );
});

test('setBallCount 与 resetState 保持球数正确且全部约束在内', async () => {
  const core = await corePromise;
  const state = core.createState({ radius: 300, ballCount: 5, seed: 17 });

  core.setBallCount(state, 12);
  assert.equal(state.balls.length, 12);
  assert.equal(core.measureOutside(state), 0);

  core.setBallCount(state, 3);
  assert.equal(state.balls.length, 3);
  assert.equal(core.measureOutside(state), 0);

  core.runFor(state, 1);
  core.resetState(state);
  assert.equal(state.balls.length, 3);
  assert.equal(state.time, 0);
  assert.equal(state.angle, 0);
  assert.equal(core.measureOutside(state), 0);
});

test('旋转方向：角度随时间增加，顶点在屏幕上顺时针移动（y 轴向下）', async () => {
  const core = await corePromise;
  const state = core.createState({ radius: 300, ballCount: 1, rotationSpeed: 0.7, seed: 1 });
  const startAngle = state.angle;
  const startVertex = core.hexagonVertices(300, startAngle)[0];

  core.step(state, 0.2);

  assert.ok(state.angle > startAngle);
  const movedVertex = core.hexagonVertices(300, state.angle)[0];
  assert.ok(movedVertex.y > startVertex.y, '正角度应表现为屏幕顺时针旋转');
});
