import * as THREE from '../vendor/three.module.js';
import {
  BLOCK,
  CHUNK_SIZE,
  DEFAULT_SEED,
  MATERIALS,
  PLAYER,
  TIME_SCALES,
  WORLD_HEIGHT,
  WORLD_SIZE,
  advanceTime,
  canPlaceBlock,
  findSpawn,
  formatClock,
  generateWorld,
  materialByKey,
  phaseAt,
  playerBox,
  boxCollides,
  raycastVoxel,
  skyState,
  sunDirection,
} from './minecraft-core.mjs';

const state = {
  time: 0.24,
  timeScale: 1,
  materialKey: 'grass',
  locked: false,
  started: false,
  ready: false,
  error: null,
  errors: [],
};

const canvas = document.getElementById('minecraft-canvas');
const hudMaterialName = document.getElementById('hud-material-name');
const hudSwatch = document.getElementById('hud-swatch');
const hudTime = document.getElementById('hud-time');
const hudPhase = document.getElementById('hud-phase');
const hudSpeed = document.getElementById('hud-speed');
const hotbar = document.getElementById('mc-hotbar');
const pauseOverlay = document.getElementById('pause-overlay');
const mobileNotice = document.getElementById('mobile-notice');
const fallback = document.getElementById('webgl-fallback');
const crosshair = document.getElementById('mc-crosshair');

window.addEventListener('error', (event) => {
  state.errors.push(String((event && event.message) || event));
});
window.addEventListener('unhandledrejection', (event) => {
  state.errors.push(`unhandledrejection: ${String(event && event.reason)}`);
});

const isTouch = (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window;
const supportsPointerLock = typeof canvas.requestPointerLock === 'function';

let renderer = null;
let scene = null;
let camera = null;
let hemiLight = null;
let ambientLight = null;
let sunLight = null;
let sunMesh = null;
let moonMesh = null;
let stars = null;
let highlight = null;
let blockMaterial = null;
let world = null;
let spawn = null;

const chunksGroup = new THREE.Group();
const chunkMeshes = new Map();

const player = {
  pos: new THREE.Vector3(0, 20, 0),
  vel: new THREE.Vector3(),
  yaw: 0,
  pitch: -0.08,
  onGround: false,
};

const keys = new Set();

const TILE = 16;
const ATLAS_COLS = 8;
const ATLAS_ROWS = 1;
const TILE_INDEX = {
  grassTop: 0,
  grassSide: 1,
  dirt: 2,
  stone: 3,
  woodTop: 4,
  woodSide: 5,
  leaves: 6,
  sand: 7,
};
const BLOCK_TILES = {
  [BLOCK.GRASS]: { top: TILE_INDEX.grassTop, side: TILE_INDEX.grassSide, bottom: TILE_INDEX.dirt },
  [BLOCK.DIRT]: { top: TILE_INDEX.dirt, side: TILE_INDEX.dirt, bottom: TILE_INDEX.dirt },
  [BLOCK.STONE]: { top: TILE_INDEX.stone, side: TILE_INDEX.stone, bottom: TILE_INDEX.stone },
  [BLOCK.WOOD]: { top: TILE_INDEX.woodTop, side: TILE_INDEX.woodSide, bottom: TILE_INDEX.woodTop },
  [BLOCK.LEAVES]: { top: TILE_INDEX.leaves, side: TILE_INDEX.leaves, bottom: TILE_INDEX.leaves },
  [BLOCK.SAND]: { top: TILE_INDEX.sand, side: TILE_INDEX.sand, bottom: TILE_INDEX.sand },
};

const FACES = [
  { dir: [1, 0, 0], corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], normal: [1, 0, 0], kind: 'side', shade: 0.8 },
  { dir: [-1, 0, 0], corners: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], normal: [-1, 0, 0], kind: 'side', shade: 0.72 },
  { dir: [0, 1, 0], corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], normal: [0, 1, 0], kind: 'top', shade: 1 },
  { dir: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], normal: [0, -1, 0], kind: 'bottom', shade: 0.5 },
  { dir: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], normal: [0, 0, 1], kind: 'side', shade: 0.86 },
  { dir: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], normal: [0, 0, -1], kind: 'side', shade: 0.66 },
];

const QUAD_UVS = [
  [0, 0],
  [0, 1],
  [1, 1],
  [1, 0],
];

const DEG_PER_PIXEL = 0.0024;
const MAX_PITCH = Math.PI / 2 - 0.02;
const REACH = 6;

function mulberry32(seed) {
  let value = seed >>> 0;
  return function random() {
    value = (value + 0x6d2b79f5) | 0;
    let t = Math.imul(value ^ (value >>> 15), 1 | value);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fillTile(context, color) {
  context.fillStyle = color;
  context.fillRect(0, 0, TILE, TILE);
}

function speckle(context, random, palette, count, size = 1) {
  for (let i = 0; i < count; i += 1) {
    context.fillStyle = palette[Math.floor(random() * palette.length)];
    const x = Math.floor(random() * TILE);
    const y = Math.floor(random() * TILE);
    context.fillRect(x, y, size, size);
  }
}

function createAtlasCanvas() {
  const atlas = document.createElement('canvas');
  atlas.width = TILE * ATLAS_COLS;
  atlas.height = TILE * ATLAS_ROWS;
  const context = atlas.getContext('2d');
  context.imageSmoothingEnabled = false;

  const tileOrigin = (index) => {
    const col = index % ATLAS_COLS;
    const row = Math.floor(index / ATLAS_COLS);
    return { x: col * TILE, y: row * TILE };
  };
  const paint = (index, painter) => {
    const { x, y } = tileOrigin(index);
    context.save();
    context.translate(x, y);
    context.beginPath();
    context.rect(0, 0, TILE, TILE);
    context.clip();
    painter(mulberry32(0x9e3779b9 ^ (index * 2654435761)));
    context.restore();
  };

  paint(TILE_INDEX.grassTop, (random) => {
    fillTile(context, '#5ea63e');
    speckle(context, random, ['#6fbb4c', '#4f9134', '#7cc95a', '#579a39'], 90);
  });

  paint(TILE_INDEX.grassSide, (random) => {
    fillTile(context, '#8a5a33');
    speckle(context, random, ['#7a4d2a', '#96653a', '#6d4424'], 60);
    context.fillStyle = '#5ea63e';
    context.fillRect(0, 0, TILE, 5);
    for (let x = 0; x < TILE; x += 1) {
      const depth = 4 + Math.floor(random() * 4);
      context.fillStyle = random() > 0.5 ? '#5ea63e' : '#6fbb4c';
      context.fillRect(x, 0, 1, depth);
    }
  });

  paint(TILE_INDEX.dirt, (random) => {
    fillTile(context, '#8a5a33');
    speckle(context, random, ['#7a4d2a', '#96653a', '#6d4424', '#a06f42'], 110);
  });

  paint(TILE_INDEX.stone, (random) => {
    fillTile(context, '#8f949c');
    speckle(context, random, ['#7d838c', '#9ca2aa', '#868c95', '#767c85'], 120);
    context.strokeStyle = 'rgba(90, 96, 104, 0.55)';
    context.lineWidth = 1;
    for (let i = 0; i < 3; i += 1) {
      context.beginPath();
      context.moveTo(random() * TILE, random() * TILE);
      context.lineTo(random() * TILE, random() * TILE);
      context.stroke();
    }
  });

  paint(TILE_INDEX.woodTop, (random) => {
    fillTile(context, '#b08a5a');
    for (let ring = 2; ring <= 6; ring += 2) {
      context.strokeStyle = ring % 4 === 0 ? '#8d6a3f' : '#c19a68';
      context.beginPath();
      context.arc(TILE / 2, TILE / 2, ring, 0, Math.PI * 2);
      context.stroke();
    }
    speckle(context, random, ['#a07c4e', '#c19a68'], 24);
  });

  paint(TILE_INDEX.woodSide, (random) => {
    fillTile(context, '#6b4a2b');
    for (let x = 0; x < TILE; x += 3) {
      context.fillStyle = random() > 0.5 ? '#7d5834' : '#5c3f24';
      context.fillRect(x, 0, 2, TILE);
    }
    speckle(context, random, ['#8a6238', '#52371f'], 40);
  });

  paint(TILE_INDEX.leaves, (random) => {
    fillTile(context, '#3d7a2e');
    speckle(context, random, ['#2f6423', '#4d8f3a', '#356f27', '#5aa044'], 150, 2);
  });

  paint(TILE_INDEX.sand, (random) => {
    fillTile(context, '#e2d59a');
    speckle(context, random, ['#d8c98c', '#ece0a8', '#cfbf80', '#f2e7b4'], 120);
  });

  return atlas;
}

function tileUv(tileIndex) {
  const col = tileIndex % ATLAS_COLS;
  const row = Math.floor(tileIndex / ATLAS_COLS);
  const padU = 0.5 / (TILE * ATLAS_COLS);
  const padV = 0.5 / (TILE * ATLAS_ROWS);
  const u0 = col / ATLAS_COLS + padU;
  const u1 = (col + 1) / ATLAS_COLS - padU;
  const v1 = 1 - row / ATLAS_ROWS - padV;
  const v0 = 1 - (row + 1) / ATLAS_ROWS + padV;
  return { u0, u1, v0, v1 };
}

function buildChunkGeometry(chunkX, chunkZ) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const colors = [];
  const indices = [];
  let vertexCount = 0;
  const startX = chunkX * CHUNK_SIZE;
  const startZ = chunkZ * CHUNK_SIZE;
  const endX = Math.min(startX + CHUNK_SIZE, world.sizeX);
  const endZ = Math.min(startZ + CHUNK_SIZE, world.sizeZ);

  for (let x = startX; x < endX; x += 1) {
    for (let z = startZ; z < endZ; z += 1) {
      for (let y = 0; y < world.height; y += 1) {
        const block = world.get(x, y, z);
        if (block === BLOCK.AIR) continue;
        const tiles = BLOCK_TILES[block];
        if (!tiles) continue;

        for (const face of FACES) {
          const nx = x + face.dir[0];
          const ny = y + face.dir[1];
          const nz = z + face.dir[2];
          if (world.get(nx, ny, nz) !== BLOCK.AIR) continue;

          const uv = tileUv(tiles[face.kind]);
          for (let i = 0; i < 4; i += 1) {
            const corner = face.corners[i];
            const texel = QUAD_UVS[i];
            positions.push(x + corner[0], y + corner[1], z + corner[2]);
            normals.push(face.normal[0], face.normal[1], face.normal[2]);
            uvs.push(texel[0] ? uv.u1 : uv.u0, texel[1] ? uv.v1 : uv.v0);
            colors.push(face.shade, face.shade, face.shade);
          }
          indices.push(vertexCount, vertexCount + 1, vertexCount + 2, vertexCount, vertexCount + 2, vertexCount + 3);
          vertexCount += 4;
        }
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

function chunkKey(chunkX, chunkZ) {
  return `${chunkX},${chunkZ}`;
}

function rebuildChunk(chunkX, chunkZ) {
  const key = chunkKey(chunkX, chunkZ);
  const existing = chunkMeshes.get(key);
  if (existing) {
    chunksGroup.remove(existing);
    existing.geometry.dispose();
    chunkMeshes.delete(key);
  }
  const geometry = buildChunkGeometry(chunkX, chunkZ);
  if (geometry.getAttribute('position').count === 0) {
    geometry.dispose();
    return;
  }
  const mesh = new THREE.Mesh(geometry, blockMaterial);
  mesh.frustumCulled = true;
  chunksGroup.add(mesh);
  chunkMeshes.set(key, mesh);
}

function rebuildAround(x, z) {
  const chunkX = Math.floor(x / CHUNK_SIZE);
  const chunkZ = Math.floor(z / CHUNK_SIZE);
  const dirty = new Set([chunkKey(chunkX, chunkZ)]);
  if (x % CHUNK_SIZE === 0) dirty.add(chunkKey(chunkX - 1, chunkZ));
  if (x % CHUNK_SIZE === CHUNK_SIZE - 1) dirty.add(chunkKey(chunkX + 1, chunkZ));
  if (z % CHUNK_SIZE === 0) dirty.add(chunkKey(chunkX, chunkZ - 1));
  if (z % CHUNK_SIZE === CHUNK_SIZE - 1) dirty.add(chunkKey(chunkX, chunkZ + 1));
  for (const key of dirty) {
    const [cx, cz] = key.split(',').map(Number);
    if (cx < 0 || cz < 0 || cx * CHUNK_SIZE >= world.sizeX || cz * CHUNK_SIZE >= world.sizeZ) continue;
    rebuildChunk(cx, cz);
  }
}

function buildAllChunks() {
  const countX = Math.ceil(world.sizeX / CHUNK_SIZE);
  const countZ = Math.ceil(world.sizeZ / CHUNK_SIZE);
  for (let cx = 0; cx < countX; cx += 1) {
    for (let cz = 0; cz < countZ; cz += 1) {
      rebuildChunk(cx, cz);
    }
  }
}

function createStars() {
  const random = mulberry32(0x51f15eed);
  const positions = [];
  for (let i = 0; i < 480; i += 1) {
    const theta = random() * Math.PI * 2;
    const phi = Math.acos(2 * random() - 1);
    const radius = 140;
    const x = radius * Math.sin(phi) * Math.cos(theta);
    const y = Math.abs(radius * Math.cos(phi)) * 0.9 + 4;
    const z = radius * Math.sin(phi) * Math.sin(theta);
    positions.push(x, y, z);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: 0xdfe9ff,
    size: 1.6,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  return new THREE.Points(geometry, material);
}

function initScene() {
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87ceeb);
  scene.fog = new THREE.Fog(0x87ceeb, 40, 110);

  camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.1, 320);
  camera.rotation.order = 'YXZ';

  hemiLight = new THREE.HemisphereLight(0xbfe3ff, 0x3a3328, 0.6);
  ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
  sunLight = new THREE.DirectionalLight(0xffffff, 1.1);
  sunLight.position.set(40, 80, 20);
  scene.add(hemiLight);
  scene.add(ambientLight);
  scene.add(sunLight);
  scene.add(sunLight.target);

  sunMesh = new THREE.Mesh(
    new THREE.SphereGeometry(3.4, 18, 12),
    new THREE.MeshBasicMaterial({ color: 0xffe6a3, fog: false }),
  );
  scene.add(sunMesh);

  moonMesh = new THREE.Mesh(
    new THREE.SphereGeometry(2.4, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xdfe8ff, fog: false }),
  );
  scene.add(moonMesh);

  stars = createStars();
  scene.add(stars);

  const atlas = createAtlasCanvas();
  const texture = new THREE.CanvasTexture(atlas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;

  blockMaterial = new THREE.MeshLambertMaterial({ map: texture, vertexColors: true });

  world = generateWorld({ seed: DEFAULT_SEED });
  spawn = findSpawn(world);
  player.pos.set(spawn.x, spawn.y, spawn.z);

  scene.add(chunksGroup);
  buildAllChunks();

  highlight = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)),
    new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthTest: true }),
  );
  highlight.visible = false;
  scene.add(highlight);

  updateSky();
  updateCamera();

  window.addEventListener('resize', onResize);
}

function onResize() {
  if (!renderer || !camera) return;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}

function updateSky() {
  const sky = skyState(state.time);
  scene.background.setRGB(sky.sky[0], sky.sky[1], sky.sky[2]);
  scene.fog.color.setRGB(sky.fog[0], sky.fog[1], sky.fog[2]);

  hemiLight.color.setRGB(sky.sky[0], sky.sky[1], sky.sky[2]);
  hemiLight.groundColor.setRGB(0.18, 0.16, 0.13);
  hemiLight.intensity = sky.hemiIntensity;

  ambientLight.color.setRGB(sky.ambient[0], sky.ambient[1], sky.ambient[2]);
  ambientLight.intensity = sky.ambientIntensity;

  sunLight.color.setRGB(sky.sun[0], sky.sun[1], sky.sun[2]);
  sunLight.intensity = sky.sunIntensity;

  const direction = sunDirection(state.time);
  sunLight.position.set(direction.x * 90, direction.y * 90, direction.z * 90);
  sunLight.target.position.set(0, 0, 0);

  sunMesh.position.set(direction.x * 120, direction.y * 120, direction.z * 120);
  sunMesh.visible = direction.y > -0.25;
  moonMesh.position.set(-direction.x * 120, -direction.y * 120, -direction.z * 120);
  moonMesh.visible = -direction.y > -0.15;
  stars.material.opacity = THREE.MathUtils.clamp((0.35 - direction.y) / 0.9, 0, 0.9);

  const clock = formatClock(state.time);
  if (hudTime.textContent !== clock) hudTime.textContent = clock;
  const phase = phaseAt(state.time);
  if (hudPhase.textContent !== phase) hudPhase.textContent = phase;
}

function updateCamera() {
  camera.position.set(player.pos.x, player.pos.y + PLAYER.eyeHeight, player.pos.z);
  camera.rotation.set(player.pitch, player.yaw, 0);
}

function moveAxis(axis, delta) {
  if (!delta) return;
  const next = { x: player.pos.x, y: player.pos.y, z: player.pos.z };
  next[axis] += delta;
  if (!boxCollides(world, playerBox(next))) {
    player.pos[axis] = next[axis];
  } else {
    player.vel[axis] = 0;
  }
}

function moveVertical(delta) {
  if (!delta) return;
  const nextY = player.pos.y + delta;
  if (!boxCollides(world, playerBox({ x: player.pos.x, y: nextY, z: player.pos.z }))) {
    player.pos.y = nextY;
    return;
  }
  if (delta < 0) player.onGround = true;
  player.vel.y = 0;
}

function updatePlayer(dt) {
  const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const speed = sprint ? 7.2 : 4.5;
  let forward = 0;
  let strafe = 0;
  if (keys.has('KeyW')) forward += 1;
  if (keys.has('KeyS')) forward -= 1;
  if (keys.has('KeyD')) strafe += 1;
  if (keys.has('KeyA')) strafe -= 1;

  const length = Math.hypot(forward, strafe);
  if (length > 0) {
    forward /= length;
    strafe /= length;
  }

  const sin = Math.sin(player.yaw);
  const cos = Math.cos(player.yaw);
  player.vel.x = (-sin * forward + cos * strafe) * speed;
  player.vel.z = (-cos * forward - sin * strafe) * speed;

  if (keys.has('Space') && player.onGround) {
    player.vel.y = 8.4;
    player.onGround = false;
  }
  player.vel.y -= 24 * dt;
  if (player.vel.y < -40) player.vel.y = -40;

  player.onGround = false;
  let remaining = dt;
  while (remaining > 1e-6) {
    const step = Math.min(0.05, remaining);
    remaining -= step;
    moveAxis('x', player.vel.x * step);
    moveAxis('z', player.vel.z * step);
    moveVertical(player.vel.y * step);
  }
}

function targetInfo() {
  const direction = new THREE.Vector3();
  camera.getWorldDirection(direction);
  return raycastVoxel(
    world,
    { x: camera.position.x, y: camera.position.y, z: camera.position.z },
    { x: direction.x, y: direction.y, z: direction.z },
    REACH,
  );
}

function breakAtCrosshair() {
  const hit = targetInfo();
  if (!hit) return false;
  if (!world.remove(hit.x, hit.y, hit.z)) return false;
  rebuildAround(hit.x, hit.z);
  return true;
}

function placeAtCrosshair() {
  const hit = targetInfo();
  if (!hit) return false;
  const x = hit.x + hit.normal[0];
  const y = hit.y + hit.normal[1];
  const z = hit.z + hit.normal[2];
  if (!canPlaceBlock(world, x, y, z, playerBox(player.pos))) return false;
  const block = materialByKey(state.materialKey).block;
  if (!world.place(x, y, z, block)) return false;
  rebuildAround(x, z);
  return true;
}

function updateHighlight() {
  const hit = targetInfo();
  if (!hit) {
    highlight.visible = false;
    crosshair.classList.remove('is-targeting');
    return;
  }
  highlight.visible = true;
  highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
  crosshair.classList.add('is-targeting');
}

function selectMaterial(index) {
  const material = MATERIALS[index];
  if (!material) return;
  state.materialKey = material.key;
  hudMaterialName.textContent = material.name;
  hudSwatch.className = `mc-swatch mc-swatch--${material.key}`;
  for (const slot of hotbar.querySelectorAll('.mc-slot')) {
    slot.classList.toggle('is-active', slot.dataset.material === material.key);
  }
}

function cycleMaterial(direction) {
  const current = MATERIALS.findIndex((material) => material.key === state.materialKey);
  const next = (current + direction + MATERIALS.length) % MATERIALS.length;
  selectMaterial(next);
}

function cycleTimeScale() {
  const current = TIME_SCALES.indexOf(state.timeScale);
  state.timeScale = TIME_SCALES[(current + 1) % TIME_SCALES.length];
  hudSpeed.textContent = `时间 ×${state.timeScale}`;
}

function setLocked(locked) {
  state.locked = locked;
  if (locked) {
    state.started = true;
    pauseOverlay.hidden = true;
  } else if (!isTouch && supportsPointerLock) {
    pauseOverlay.hidden = false;
  }
}

function requestLock() {
  if (!supportsPointerLock) return;
  const result = canvas.requestPointerLock();
  if (result && typeof result.catch === 'function') {
    result.catch((error) => {
      state.errors.push(`pointerlock: ${error && error.message}`);
    });
  }
}

document.addEventListener('pointerlockchange', () => {
  setLocked(document.pointerLockElement === canvas);
});
document.addEventListener('pointerlockerror', () => {
  state.errors.push('pointerlockerror');
});

pauseOverlay.addEventListener('click', () => {
  requestLock();
});

canvas.addEventListener('click', () => {
  if (!state.locked) requestLock();
});

canvas.addEventListener('mousedown', (event) => {
  if (!state.locked) return;
  if (event.button === 0) {
    event.preventDefault();
    breakAtCrosshair();
  } else if (event.button === 2) {
    event.preventDefault();
    placeAtCrosshair();
  }
});

canvas.addEventListener(
  'wheel',
  (event) => {
    if (!state.locked) return;
    event.preventDefault();
    cycleMaterial(event.deltaY > 0 ? 1 : -1);
  },
  { passive: false },
);

window.addEventListener('contextmenu', (event) => {
  if (event.target === canvas) event.preventDefault();
});

document.addEventListener('mousemove', (event) => {
  if (!state.locked) return;
  player.yaw -= event.movementX * DEG_PER_PIXEL;
  player.pitch -= event.movementY * DEG_PER_PIXEL;
  player.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, player.pitch));
});

window.addEventListener('keydown', (event) => {
  const movementCodes = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight'];
  if (movementCodes.includes(event.code)) event.preventDefault();
  keys.add(event.code);

  if (event.code === 'KeyT' && !event.repeat) cycleTimeScale();
  if (/^Digit[1-6]$/.test(event.code)) selectMaterial(Number(event.code.slice(5)) - 1);
  if (event.code === 'Escape' && state.locked) document.exitPointerLock();
});

window.addEventListener('keyup', (event) => {
  keys.delete(event.code);
});

window.addEventListener('blur', () => {
  keys.clear();
});

hudSpeed.addEventListener('click', (event) => {
  event.stopPropagation();
  cycleTimeScale();
});

hotbar.addEventListener('click', (event) => {
  const slot = event.target.closest('.mc-slot');
  if (!slot) return;
  const index = MATERIALS.findIndex((material) => material.key === slot.dataset.material);
  if (index >= 0) selectMaterial(index);
});

function sampleFrame() {
  const gl = renderer.getContext();
  const width = renderer.domElement.width;
  const height = renderer.domElement.height;
  const pixels = new Uint8Array(width * height * 4);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);

  let sum = 0;
  let sumSq = 0;
  let count = 0;
  let upperSum = 0;
  let upperCount = 0;
  let lowerSum = 0;
  let lowerCount = 0;
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const index = (y * width + x) * 4;
      const luminance = (pixels[index] + pixels[index + 1] + pixels[index + 2]) / 3;
      sum += luminance;
      sumSq += luminance * luminance;
      count += 1;
      if (y > height / 2) {
        upperSum += luminance;
        upperCount += 1;
      } else {
        lowerSum += luminance;
        lowerCount += 1;
      }
    }
  }
  const mean = count ? sum / count : 0;
  const variance = count ? sumSq / count - mean * mean : 0;
  return {
    width,
    height,
    mean,
    variance,
    skyMean: upperCount ? upperSum / upperCount : 0,
    groundMean: lowerCount ? lowerSum / lowerCount : 0,
  };
}

function rendererName() {
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
}

function getState() {
  return {
    ready: state.ready,
    error: state.error,
    time: state.time,
    clock: formatClock(state.time),
    phase: phaseAt(state.time),
    timeScale: state.timeScale,
    material: state.materialKey,
    locked: state.locked,
    started: state.started,
    onGround: player.onGround,
    position: { x: player.pos.x, y: player.pos.y, z: player.pos.z },
    yaw: player.yaw,
    pitch: player.pitch,
    target: targetInfo(),
    errors: state.errors.slice(),
  };
}

window.__minecraft = {
  get ready() {
    return state.ready;
  },
  get error() {
    return state.error;
  },
  getState,
  renderer: rendererName,
  sampleFrame,
  setTime(time) {
    state.time = ((Number(time) % 1) + 1) % 1;
    if (renderer) updateSky();
  },
  setTimeScale(scale) {
    const numeric = Number(scale);
    if (Number.isFinite(numeric) && numeric >= 0) {
      state.timeScale = numeric;
      hudSpeed.textContent = `时间 ×${state.timeScale}`;
    }
  },
  setMaterial(key) {
    const index = MATERIALS.findIndex((material) => material.key === key);
    if (index >= 0) selectMaterial(index);
    return state.materialKey;
  },
  look(yaw, pitch) {
    player.yaw = Number(yaw) || 0;
    player.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, Number(pitch) || 0));
    updateCamera();
  },
  teleport(x, y, z) {
    player.pos.set(Number(x), Number(y), Number(z));
    player.vel.set(0, 0, 0);
    updateCamera();
  },
  getPlayer() {
    return {
      x: player.pos.x,
      y: player.pos.y,
      z: player.pos.z,
      yaw: player.yaw,
      pitch: player.pitch,
      onGround: player.onGround,
    };
  },
  getBlock(x, y, z) {
    return world.get(Number(x), Number(y), Number(z));
  },
  breakAtCrosshair,
  placeAtCrosshair,
  getTarget: targetInfo,
  world: {
    sizeX: WORLD_SIZE,
    sizeZ: WORLD_SIZE,
    height: WORLD_HEIGHT,
    seed: DEFAULT_SEED,
    spawn,
  },
};

let lastFrame = performance.now();

function frame(now) {
  const dt = Math.min((now - lastFrame) / 1000, 0.05);
  lastFrame = now;

  if (renderer) {
    state.time = advanceTime(state.time, dt, state.timeScale);
    updatePlayer(dt);
    updateCamera();
    updateSky();
    updateHighlight();
    renderer.render(scene, camera);
    if (!state.ready) state.ready = true;
  }

  requestAnimationFrame(frame);
}

try {
  initScene();
  if (isTouch || !supportsPointerLock) {
    mobileNotice.hidden = false;
    pauseOverlay.hidden = true;
  }
  selectMaterial(0);
  updateCamera();
  requestAnimationFrame(frame);
} catch (error) {
  state.error = String((error && error.message) || error);
  state.errors.push(state.error);
  fallback.hidden = false;
  if (renderer && renderer.domElement) renderer.domElement.hidden = true;
}
