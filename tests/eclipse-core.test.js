'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const corePromise = import('../assets/js/eclipse-core.mjs');

test('月相名称分界正确', async () => {
  const { moonPhaseName } = await corePromise;
  assert.equal(moonPhaseName(0, true), '新月');
  assert.equal(moonPhaseName(360, true), '新月');
  assert.equal(moonPhaseName(45, true), '娥眉月');
  assert.equal(moonPhaseName(90, true), '上弦月');
  assert.equal(moonPhaseName(135, true), '盈凸月');
  assert.equal(moonPhaseName(180, true), '满月');
  assert.equal(moonPhaseName(225, false), '亏凸月');
  assert.equal(moonPhaseName(270, false), '下弦月');
  assert.equal(moonPhaseName(315, false), '残月');
});

test('新月/满月/上下弦的位置判定与照亮比例', async () => {
  const core = await corePromise;
  const earth = [80, 0, 0];
  const cases = [
    [[0, 0, 0], '新月', 0],
    [[80, -6.5, 0], '上弦月', 0.5],
    [[160, 0, 0], '满月', 1],
    [[80, 6.5, 0], '下弦月', 0.5],
  ];
  for (const [moon, name, illuminated] of cases) {
    const phase = core.moonPhase({ earth, moon, sun: [0, 0, 0] });
    assert.equal(phase.name, name, `月球位于 ${moon} 时月相应为 ${name}`);
    assert.ok(Math.abs(phase.illuminated - illuminated) < 1e-6);
  }
});

test('日食：新月对齐时全食，且地表落点位于地球球面', async () => {
  const core = await corePromise;
  const positions = core.computePositions({
    simDays: 0,
    thetaE0: 0,
    thetaM0: Math.PI,
    inclinationDeg: 0,
  });
  const solar = core.classifySolarEclipse(positions);
  assert.equal(solar.state, 'total');
  assert.ok(solar.umbraRadius > 0);
  const distance = Math.hypot(
    solar.surfacePoint[0] - positions.earth[0],
    solar.surfacePoint[1] - positions.earth[1],
    solar.surfacePoint[2] - positions.earth[2],
  );
  assert.ok(Math.abs(distance - core.DEFAULT_SCENE.earthRadius) < 1e-6);
});

test('月食：满月对齐时全食，食分达到 1', async () => {
  const core = await corePromise;
  const positions = core.computePositions({
    simDays: 0,
    thetaE0: 0,
    thetaM0: 0,
    inclinationDeg: 0,
  });
  const lunar = core.classifyLunarEclipse(positions);
  assert.equal(lunar.state, 'total');
  assert.ok(lunar.magnitude > 0.99, `食分应接近 1，实际 ${lunar.magnitude}`);
});

test('默认倾角 5.1° 下日食与月食均可发生', async () => {
  const core = await corePromise;
  const solarPositions = core.computePositions({
    simDays: 0,
    thetaE0: 0,
    thetaM0: Math.PI,
    inclinationDeg: 5.1,
  });
  const lunarPositions = core.computePositions({
    simDays: 0,
    thetaE0: 0,
    thetaM0: 0,
    inclinationDeg: 5.1,
  });
  assert.equal(core.classifySolarEclipse(solarPositions).state, 'total');
  assert.equal(core.classifyLunarEclipse(lunarPositions).state, 'total');
  assert.equal(core.moonPhase(solarPositions).name, '新月');
  assert.equal(core.moonPhase(lunarPositions).name, '满月');
});

test('轨道倾角增大时，日食由全食转为偏食', async () => {
  const core = await corePromise;
  const at = (inclinationDeg) => {
    const positions = core.computePositions({
      simDays: 0,
      thetaE0: 0,
      thetaM0: Math.PI,
      inclinationDeg,
    });
    return core.classifySolarEclipse(positions).state;
  };
  assert.equal(at(0), 'total');
  assert.equal(at(5.1), 'total');
  assert.equal(at(25), 'partial');
});

test('轨道倾角增大时，月食由全食转为半影', async () => {
  const core = await corePromise;
  const at = (inclinationDeg) => {
    const positions = core.computePositions({
      simDays: 0,
      thetaE0: 0,
      thetaM0: 0,
      inclinationDeg,
    });
    return core.classifyLunarEclipse(positions).state;
  };
  assert.equal(at(0), 'total');
  assert.equal(at(5.1), 'total');
  assert.equal(at(25), 'penumbral');
});

test('上下弦位置不发生日食或月食', async () => {
  const core = await corePromise;
  for (const thetaM0 of [Math.PI / 2, (Math.PI * 3) / 2]) {
    const positions = core.computePositions({ simDays: 0, thetaE0: 0, thetaM0, inclinationDeg: 0 });
    assert.equal(core.classifySolarEclipse(positions).state, 'none');
    assert.equal(core.classifyLunarEclipse(positions).state, 'none');
  }
});

test('日食偏食与全食可区分且食分更小', async () => {
  const core = await corePromise;
  const partial = core.classifySolarEclipse(
    core.computePositions({ simDays: 0, thetaE0: 0, thetaM0: Math.PI, inclinationDeg: 25 }),
  );
  const total = core.classifySolarEclipse(
    core.computePositions({ simDays: 0, thetaE0: 0, thetaM0: Math.PI, inclinationDeg: 0 }),
  );
  assert.equal(partial.state, 'partial');
  assert.equal(total.state, 'total');
  assert.ok(partial.magnitude < total.magnitude);
});

test('evaluateScene 汇总三体状态且结果确定', async () => {
  const core = await corePromise;
  const input = {
    simDays: 0,
    thetaE0: 0,
    thetaM0: Math.PI,
    inclinationDeg: 5.1,
  };
  const first = core.evaluateScene(input);
  const second = core.evaluateScene(input);
  assert.deepEqual(first, second);
  assert.equal(first.phase.name, '新月');
  assert.equal(first.solar.state, 'total');
  assert.equal(first.lunar.state, 'none');
  assert.equal(core.SOLAR_LABELS.total, '全食');
});

test('预设定义了四组相位与相机参数', async () => {
  const core = await corePromise;
  assert.deepEqual(Object.keys(core.PRESETS).sort(), ['lunar', 'panorama', 'solar', 'terminator']);
  for (const preset of Object.values(core.PRESETS)) {
    assert.equal(typeof preset.thetaE0, 'number');
    assert.equal(typeof preset.thetaM0, 'number');
    assert.equal(typeof preset.timeSpeed, 'number');
    assert.equal(preset.cameraOffset.length, 3);
  }
});
