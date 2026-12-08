import {
  WATCH_GEOMETRY,
  WATCH_TRAIN_SPEC,
  buildGearTrain,
  gearAnglesAt,
  gearPathData,
  handAngles,
} from './watch-core.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';
const geometry = WATCH_GEOMETRY;
const train = buildGearTrain({ spec: WATCH_TRAIN_SPEC, module: geometry.module });

const clock = document.getElementById('watch-clock');
const hourHand = document.querySelector('[data-hand="hour"]');
const minuteHand = document.querySelector('[data-hand="minute"]');
const secondHand = document.querySelector('[data-hand="second"]');

const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
let mode = motionQuery.matches ? 'reduced' : 'animated';

function el(name, attrs = {}) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

function buildTicks() {
  const layer = document.getElementById('watch-ticks');
  const fragment = document.createDocumentFragment();
  for (let index = 0; index < 60; index += 1) {
    const major = index % 5 === 0;
    const cardinal = major && index % 15 === 0;
    const outer = geometry.dialRadius - 6;
    const inner = major ? (cardinal ? geometry.dialInner + 8 : geometry.dialInner + 16) : geometry.dialRadius - 16;
    const line = el('line', {
      class: major ? (cardinal ? 'watch-tick watch-tick-cardinal' : 'watch-tick watch-tick-major') : 'watch-tick',
      x1: geometry.cx,
      y1: geometry.cy - outer,
      x2: geometry.cx,
      y2: geometry.cy - inner,
      transform: `rotate(${index * 6} ${geometry.cx} ${geometry.cy})`,
    });
    fragment.append(line);
  }
  layer.append(fragment);
}

function buildMovementTexture() {
  const layer = document.getElementById('watch-gears');
  const fragment = document.createDocumentFragment();
  fragment.append(
    el('circle', {
      class: 'watch-movement-ring',
      cx: geometry.cx,
      cy: geometry.cy,
      r: geometry.dialInner - 10,
    }),
    el('circle', {
      class: 'watch-movement-ring watch-movement-ring-inner',
      cx: geometry.cx,
      cy: geometry.cy,
      r: geometry.dialInner * 0.55,
    }),
  );
  for (let index = 0; index < 48; index += 1) {
    const angle = (index / 48) * Math.PI * 2;
    fragment.append(
      el('line', {
        class: 'watch-perlage',
        x1: geometry.cx + Math.cos(angle) * 46,
        y1: geometry.cy + Math.sin(angle) * 46,
        x2: geometry.cx + Math.cos(angle) * (geometry.dialInner - 14),
        y2: geometry.cy + Math.sin(angle) * (geometry.dialInner - 14),
      }),
    );
  }
  layer.prepend(fragment);
}

function gearDecorations(gear) {
  const nodes = [];
  const radius = gear.radius;
  if (radius >= 30) {
    const count = radius >= 70 ? 6 : radius >= 45 ? 5 : 4;
    const orbit = radius * 0.58;
    const hole = radius * 0.24;
    for (let index = 0; index < count; index += 1) {
      const angle = (index / count) * Math.PI * 2;
      nodes.push(
        el('circle', {
          class: 'watch-gear-cutout',
          cx: (orbit * Math.cos(angle)).toFixed(2),
          cy: (orbit * Math.sin(angle)).toFixed(2),
          r: hole.toFixed(2),
        }),
      );
    }
  }
  nodes.push(
    el('circle', { class: 'watch-gear-hub', cx: 0, cy: 0, r: Math.max(4.5, radius * 0.17).toFixed(2) }),
    el('circle', { class: 'watch-gear-pin', cx: 0, cy: 0, r: Math.max(1.6, radius * 0.06).toFixed(2) }),
  );
  return nodes;
}

const gearState = train.gears.map((gear) => {
  const group = el('g', { class: 'watch-gear', 'data-gear': gear.id, 'data-teeth': gear.teeth });
  group.append(el('path', { class: 'watch-gear-body', d: gearPathData({ ...gear, phase: 0 }) }));
  for (const node of gearDecorations(gear)) group.append(node);
  document.getElementById('watch-gears').append(group);
  return {
    gear,
    group,
    x: geometry.cx + gear.x,
    y: geometry.cy + gear.y,
    angle: gear.phaseDeg,
  };
});

function buildJewels() {
  const layer = document.getElementById('watch-jewels');
  for (const gear of train.gears) {
    const x = geometry.cx + gear.x;
    const y = geometry.cy + gear.y;
    layer.append(
      el('circle', { class: 'watch-jewel', cx: x.toFixed(2), cy: y.toFixed(2), r: 6.5 }),
      el('circle', { class: 'watch-jewel-core', cx: x.toFixed(2), cy: y.toFixed(2), r: 2.2 }),
    );
  }
}

const balance = el('g', { class: 'watch-balance' });
const balanceAngle = (-70 * Math.PI) / 180;
const balanceX = geometry.cx + Math.cos(balanceAngle) * 152;
const balanceY = geometry.cy + Math.sin(balanceAngle) * 152;
balance.setAttribute('transform', `translate(${balanceX} ${balanceY})`);
balance.append(
  el('circle', { class: 'watch-balance-rim', cx: 0, cy: 0, r: 46 }),
  el('circle', { class: 'watch-balance-inner', cx: 0, cy: 0, r: 34 }),
);
for (let index = 0; index < 3; index += 1) {
  const angle = (index / 3) * Math.PI * 2;
  balance.append(
    el('line', {
      class: 'watch-balance-spoke',
      x1: 0,
      y1: 0,
      x2: (Math.cos(angle) * 44).toFixed(2),
      y2: (Math.sin(angle) * 44).toFixed(2),
    }),
  );
}
balance.append(el('circle', { class: 'watch-balance-jewel', cx: 0, cy: 0, r: 5 }));
document.getElementById('watch-gears').append(balance);

buildMovementTexture();
buildTicks();
buildJewels();

function formatClock(date) {
  return [date.getHours(), date.getMinutes(), date.getSeconds()]
    .map((value) => String(value).padStart(2, '0'))
    .join(':');
}

function applyFrame() {
  const now = Date.now();
  const date = new Date(now);
  const hands = handAngles(date);

  hourHand.setAttribute('transform', `rotate(${hands.hour.toFixed(3)})`);
  minuteHand.setAttribute('transform', `rotate(${hands.minute.toFixed(3)})`);
  secondHand.setAttribute('transform', `rotate(${hands.second.toFixed(3)})`);

  const angles = gearAnglesAt(train, now);
  for (const state of gearState) {
    state.angle = angles[state.gear.id];
    state.group.setAttribute(
      'transform',
      `translate(${state.x.toFixed(2)} ${state.y.toFixed(2)}) rotate(${state.angle.toFixed(3)})`,
    );
  }

  balance.setAttribute(
    'transform',
    `translate(${balanceX.toFixed(2)} ${balanceY.toFixed(2)}) rotate(${((now / 1000) * 42).toFixed(2)})`,
  );

  clock.textContent = formatClock(date);
  clock.setAttribute('datetime', date.toISOString());

  window.__watch = {
    ready: true,
    mode,
    now,
    hands,
    gearCount: train.gears.length,
    dial: { cx: geometry.cx, cy: geometry.cy, inner: geometry.dialInner, radius: geometry.dialRadius },
    gears: train.gears.map((gear, index) => ({
      id: gear.id,
      teeth: gear.teeth,
      radius: gear.radius,
      module: gear.module,
      x: geometry.cx + gear.x,
      y: geometry.cy + gear.y,
      omega: gear.omega,
      phaseDeg: gear.phaseDeg,
      angle: gearState[index].angle,
    })),
  };
}

let frameHandle = 0;
let tickHandle = 0;

function stop() {
  if (frameHandle) {
    cancelAnimationFrame(frameHandle);
    frameHandle = 0;
  }
  if (tickHandle) {
    clearInterval(tickHandle);
    tickHandle = 0;
  }
}

function start() {
  stop();
  if (mode === 'animated') {
    const loop = () => {
      applyFrame();
      frameHandle = requestAnimationFrame(loop);
    };
    loop();
  } else {
    applyFrame();
    tickHandle = setInterval(applyFrame, 1000);
  }
}

motionQuery.addEventListener('change', (event) => {
  mode = event.matches ? 'reduced' : 'animated';
  start();
});

start();
