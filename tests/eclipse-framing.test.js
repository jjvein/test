'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const corePromise = import('../assets/js/eclipse-core.mjs');

test('系统包围球覆盖太阳、地球、月球三者', async () => {
  const core = await corePromise;
  const positions = core.computePositions({
    simDays: 0,
    thetaE0: 0.35,
    thetaM0: Math.PI * 1.25,
    inclinationDeg: 5.1,
  });
  const sphere = core.systemBoundingSphere(positions, core.DEFAULT_SCENE);
  assert.ok(sphere.radius > 0);
  assert.ok(Math.abs(sphere.center[0] - positions.earth[0] / 2) < 1e-6);
  assert.ok(Math.abs(sphere.center[1] - positions.earth[1] / 2) < 1e-6);
  const radii = {
    sun: core.DEFAULT_SCENE.sunRadius,
    earth: core.DEFAULT_SCENE.earthRadius,
    moon: core.DEFAULT_SCENE.moonRadius,
  };
  for (const key of ['sun', 'earth', 'moon']) {
    const offset = Math.hypot(...positions[key].map((v, i) => v - sphere.center[i]));
    assert.ok(
      offset + radii[key] <= sphere.radius + 1e-6,
      `${key} 应完整落在包围球内`,
    );
  }
});

test('fitCameraDistance 随包围半径与安全系数单调增大', async () => {
  const core = await corePromise;
  const base = core.fitCameraDistance(48, 45, 1.2);
  assert.ok(base > 0);
  assert.ok(core.fitCameraDistance(96, 45, 1.2) > base, '半径更大需要更远');
  assert.ok(core.fitCameraDistance(48, 45, 1.2, 1.08) > base, '安全系数更大需要更远');
});

test('fitCameraDistance 在更窄舞台上需要更远距离', async () => {
  const core = await corePromise;
  const wide = core.fitCameraDistance(48, 45, 1.6);
  const square = core.fitCameraDistance(48, 45, 1.0);
  const portrait = core.fitCameraDistance(48, 45, 0.7);
  assert.ok(Math.abs(wide - square) < 1e-9, '纵横比 ≥1 时由垂直视角限制，距离相同');
  assert.ok(portrait > wide, '纵横比 <1 时水平视角更窄，需要更远');
});

test('stageRect 桌面端扣除控制台保留区，移动端不扣除', async () => {
  const core = await corePromise;
  const desktop = core.stageRect(1280, 800, 350);
  assert.equal(desktop.width, 930);
  assert.equal(desktop.right, 930);
  assert.equal(desktop.height, 800);
  assert.ok(desktop.aspect < 1280 / 800);

  const mobile = core.stageRect(390, 844, 0);
  assert.equal(mobile.width, 390);
  assert.equal(mobile.right, 390);
  assert.equal(mobile.reserveRight, 0);
});

test('projectedRadiusPx 与距离成反比且对零距离安全', async () => {
  const core = await corePromise;
  const near = core.projectedRadiusPx(2.2, 10, 800, 45);
  const far = core.projectedRadiusPx(2.2, 20, 800, 45);
  assert.ok(near > far);
  assert.ok(Math.abs(near - far * 2) < 1e-9);
  assert.equal(core.projectedRadiusPx(2.2, 0, 800, 45), 0);
});
