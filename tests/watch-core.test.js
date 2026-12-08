'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const corePromise = import('../assets/js/watch-core.mjs');

const TAU = Math.PI * 2;

function close(actual, expected, tolerance, message) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${message || ''} 期望 ${expected} ± ${tolerance}，实际 ${actual}`,
  );
}

function angleDelta(from, to) {
  let delta = (to - from) % 360;
  if (delta < 0) delta += 360;
  return delta;
}

function pathPoints(d) {
  const points = [];
  for (const match of d.matchAll(/([ML])(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)) {
    points.push([Number(match[2]), Number(match[3])]);
  }
  for (const match of d.matchAll(
    /A(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?) 0 0 1 (-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g,
  )) {
    points.push([Number(match[3]), Number(match[4])]);
  }
  return points;
}

test('handAngles 在固定时刻给出正确三针角度', async () => {
  const core = await corePromise;

  const midnight = new Date(2026, 0, 2, 0, 0, 0, 0);
  assert.deepEqual(core.handAngles(midnight), { hour: 0, minute: 0, second: 0 });

  const morning = core.handAngles(new Date(2026, 0, 2, 3, 4, 5, 500));
  close(morning.hour, 92.0458333333, 1e-6, '03:04:05.5 时针');
  close(morning.minute, 24.55, 1e-9, '03:04:05.5 分针');
  close(morning.second, 33, 1e-9, '03:04:05.5 秒针');

  const half = core.handAngles(new Date(2026, 0, 2, 12, 30, 0, 0));
  close(half.hour, 15, 1e-9, '12:30 时针');
  close(half.minute, 180, 1e-9, '12:30 分针');
  close(half.second, 0, 1e-9, '12:30 秒针');

  const lastSecond = core.handAngles(new Date(2026, 0, 2, 23, 59, 59, 999));
  close(lastSecond.second, 359.994, 1e-9, '23:59:59.999 秒针');
  close(lastSecond.minute, 359.9999, 1e-6, '23:59:59.999 分针');
  close(lastSecond.hour, 359.9999916667, 1e-6, '23:59:59.999 时针');
});

test('指针角度随毫秒连续推进，秒针分钟内单调递增', async () => {
  const core = await corePromise;

  const start = core.handAngles(new Date(2026, 0, 2, 10, 20, 30, 0));
  const next = core.handAngles(new Date(2026, 0, 2, 10, 20, 30, 250));
  close(next.second - start.second, 1.5, 1e-9, '250ms 秒针应前进 1.5°');
  close(next.minute - start.minute, 0.025, 1e-9, '250ms 分针应前进 0.025°');
  close(next.hour - start.hour, 0.25 / 120, 1e-9, '250ms 时针应前进 0.25/120°');

  let previous = -1;
  for (let second = 0; second < 60; second += 1) {
    const angle = core.handAngles(new Date(2026, 0, 2, 7, 8, second, 0)).second;
    assert.ok(angle > previous, `秒针角度应单调递增：${second}s → ${angle}`);
    previous = angle;
  }
});

test('齿轮链至少 5 个齿轮且齿数符合机芯设计', async () => {
  const core = await corePromise;
  const train = core.buildGearTrain();

  assert.ok(train.gears.length >= 5, '齿轮数应至少为 5');
  assert.deepEqual(
    train.gears.map((gear) => gear.teeth),
    [48, 16, 36, 12, 30, 14],
  );
  assert.equal(new Set(train.gears.map((gear) => gear.id)).size, train.gears.length, '齿轮 id 唯一');
  for (const gear of train.gears) {
    close(gear.radius, (core.WATCH_GEOMETRY.module * gear.teeth) / 2, 1e-9, `${gear.id} 节圆半径`);
  }
});

test('相邻齿轮中心距严格等于两个节圆半径之和（相切啮合）', async () => {
  const core = await corePromise;
  const { gears } = core.buildGearTrain();

  for (let index = 1; index < gears.length; index += 1) {
    const previous = gears[index - 1];
    const current = gears[index];
    const distance = Math.hypot(current.x - previous.x, current.y - previous.y);
    close(distance, previous.radius + current.radius, 1e-9, `${previous.id}→${current.id} 中心距`);
  }
});

test('相邻齿轮转向相反，转速比只由齿数决定', async () => {
  const core = await corePromise;
  const { gears } = core.buildGearTrain();

  close(gears[0].omega, core.BASE_OMEGA_DEG_PER_SEC, 1e-12, '秒轮基准转速');
  for (let index = 1; index < gears.length; index += 1) {
    const previous = gears[index - 1];
    const current = gears[index];
    close(
      current.omega,
      (-previous.omega * previous.teeth) / current.teeth,
      1e-12,
      `${current.id} 转速比`,
    );
    assert.ok(previous.omega * current.omega < 0, `${previous.id} 与 ${current.id} 应反向转动`);
  }
});

test('初始相位满足啮合不变量 uA + uB ≡ 0.5（齿对齿）', async () => {
  const core = await corePromise;
  const { gears } = core.buildGearTrain();

  for (let index = 1; index < gears.length; index += 1) {
    const previous = gears[index - 1];
    const current = gears[index];
    const contact = Math.atan2(current.y - previous.y, current.x - previous.x);
    const invariant = core.meshInvariant(contact, previous, current);
    close(invariant, 0.5, 1e-9, `${previous.id}→${current.id} 啮合不变量`);
  }
});

test('啮合不变量在转动过程中保持不变', async () => {
  const core = await corePromise;
  const train = core.buildGearTrain();
  const { gears } = train;

  for (const epochMs of [0, 1234, 60000, 987654321]) {
    const angles = core.gearAnglesAt(train, epochMs);
    for (let index = 1; index < gears.length; index += 1) {
      const previous = gears[index - 1];
      const current = gears[index];
      const contact = Math.atan2(current.y - previous.y, current.x - previous.x);
      const rotatedPrevious = {
        teeth: previous.teeth,
        phase: (angles[previous.id] * Math.PI) / 180,
      };
      const rotatedCurrent = {
        teeth: current.teeth,
        phase: (angles[current.id] * Math.PI) / 180,
      };
      const invariant = core.meshInvariant(contact, rotatedPrevious, rotatedCurrent);
      close(invariant, 0.5, 1e-6, `t=${epochMs} ${previous.id}→${current.id} 不变量`);
    }
  }
});

test('齿轮全部落在镂空表盘内，非相邻齿轮互不碰撞', async () => {
  const core = await corePromise;
  const { gears } = core.buildGearTrain();
  const dialInner = core.WATCH_GEOMETRY.dialInner;

  for (const gear of gears) {
    const reach = Math.hypot(gear.x, gear.y) + gear.radius + gear.module;
    assert.ok(reach <= dialInner, `${gear.id} 外缘 ${reach.toFixed(1)} 应落在表盘内 ${dialInner}`);
  }

  for (let i = 0; i < gears.length; i += 1) {
    for (let j = i + 2; j < gears.length; j += 1) {
      const distance = Math.hypot(gears[i].x - gears[j].x, gears[i].y - gears[j].y);
      assert.ok(
        distance > gears[i].radius + gears[j].radius,
        `${gears[i].id} 与 ${gears[j].id} 不应重叠（间距 ${distance.toFixed(2)}）`,
      );
    }
  }
});

test('齿轮角度按绝对时间推进且与角速度一致', async () => {
  const core = await corePromise;
  const train = core.buildGearTrain();
  const base = Date.UTC(2026, 0, 2, 3, 4, 5, 678);

  const first = core.gearAnglesAt(train, base);
  const second = core.gearAnglesAt(train, base + 1000);
  assert.deepEqual(Object.keys(first).sort(), train.gears.map((gear) => gear.id).sort());
  for (const gear of train.gears) {
    assert.ok(first[gear.id] >= 0 && first[gear.id] < 360, `${gear.id} 角度应归一化`);
    const delta = angleDelta(first[gear.id], second[gear.id]);
    const expected = ((gear.omega % 360) + 360) % 360;
    close(delta, expected, 1e-4, `${gear.id} 1 秒推进量`);
  }
});

test('齿轮角度计算可复现且时间倒序对称', async () => {
  const core = await corePromise;
  const train = core.buildGearTrain();
  const epoch = Date.UTC(2026, 5, 1, 12, 0, 0, 0);

  assert.deepEqual(core.gearAnglesAt(train, epoch), core.gearAnglesAt(train, epoch));

  const early = core.gearAnglesAt(train, epoch - 5000);
  const late = core.gearAnglesAt(train, epoch + 5000);
  for (const gear of train.gears) {
    const forward = angleDelta(early[gear.id], late[gear.id]);
    const backward = angleDelta(late[gear.id], early[gear.id]);
    close((forward + backward) % 360, 0, 1e-6, `${gear.id} 正反转动应对称`);
    const expectedForward = (((gear.omega * 10) % 360) + 360) % 360;
    close(forward, expectedForward, 1e-4, `${gear.id} 10 秒推进量`);
  }
});

test('齿轮缩放只改变尺寸，不改变啮合关系', async () => {
  const core = await corePromise;
  const small = core.buildGearTrain({ module: 2 });
  const large = core.buildGearTrain({ module: 6 });

  for (let index = 1; index < small.gears.length; index += 1) {
    const smallDistance = Math.hypot(
      small.gears[index].x - small.gears[index - 1].x,
      small.gears[index].y - small.gears[index - 1].y,
    );
    const largeDistance = Math.hypot(
      large.gears[index].x - large.gears[index - 1].x,
      large.gears[index].y - large.gears[index - 1].y,
    );
    close(
      largeDistance / smallDistance,
      3,
      1e-9,
      `${small.gears[index].id} 中心距应随 module 等比缩放`,
    );
    close(
      large.gears[index].phaseDeg,
      small.gears[index].phaseDeg,
      1e-9,
      `${small.gears[index].id} 相位不应随尺寸变化`,
    );
  }
});

test('齿形路径具备正确齿数、齿顶/齿根半径且闭合', async () => {
  const core = await corePromise;
  const { gears } = core.buildGearTrain();

  for (const gear of gears) {
    const d = core.gearPathData(gear);
    const { tip, root } = core.gearRadii(gear);

    assert.doesNotMatch(d, /NaN|undefined/, `${gear.id} 路径不应包含非法数字`);
    assert.ok(d.endsWith('Z'), `${gear.id} 路径应闭合`);
    assert.equal((d.match(/M/g) || []).length, 1, `${gear.id} 路径应有且只有一个起点`);
    assert.equal((d.match(/A/g) || []).length, gear.teeth * 2, `${gear.id} 每颗齿应有齿顶与齿根两段弧`);

    const points = pathPoints(d);
    const radii = points.map(([x, y]) => Math.hypot(x, y));
    const maxRadius = Math.max(...radii);
    const minRadius = Math.min(...radii);
    close(maxRadius, tip, 0.01, `${gear.id} 最大半径应为齿顶圆`);
    close(minRadius, root, 0.01, `${gear.id} 最小半径应为齿根圆`);
  }
});

test('齿形路径随齿数变化且旋转一周可自重合', async () => {
  const core = await corePromise;
  const gear = core.buildGearTrain().gears[0];

  const original = core.gearPathData(gear);
  const rotated = core.gearPathData({ ...gear, phase: gear.phase + TAU / gear.teeth });
  const parse = (d) => pathPoints(d).map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`);

  assert.equal(original.split('A').length, rotated.split('A').length, '旋转一个齿距后弧段数量不变');
  assert.notDeepEqual(parse(original), parse(rotated), '相位变化应真实改变坐标');

  const rotatedFull = core.gearPathData({ ...gear, phase: gear.phase + TAU });
  assert.deepEqual(parse(rotatedFull), parse(original), '整周旋转后路径应重合');
});
