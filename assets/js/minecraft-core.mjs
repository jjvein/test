/**
 * 简易 3D 我的世界核心逻辑：地形生成、体素世界、射线拾取、昼夜换算。
 * 纯函数/纯数据结构，不依赖 DOM 与 Three.js，浏览器与 Node 单测共用。
 */

export const WORLD_SIZE = 64;
export const WORLD_HEIGHT = 40;
export const CHUNK_SIZE = 16;
export const SEA_LEVEL = 8;
export const DAY_LENGTH_SECONDS = 120;
export const DEFAULT_SEED = 1337;

export const BLOCK = Object.freeze({
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  WOOD: 4,
  LEAVES: 5,
  SAND: 6,
});

export const MATERIALS = Object.freeze([
  Object.freeze({ block: BLOCK.GRASS, key: 'grass', name: '草方块', color: '#6bbf47' }),
  Object.freeze({ block: BLOCK.DIRT, key: 'dirt', name: '泥土', color: '#8a5a33' }),
  Object.freeze({ block: BLOCK.STONE, key: 'stone', name: '石头', color: '#8f949c' }),
  Object.freeze({ block: BLOCK.WOOD, key: 'wood', name: '木头', color: '#7a5230' }),
  Object.freeze({ block: BLOCK.LEAVES, key: 'leaves', name: '树叶', color: '#3f7a2e' }),
  Object.freeze({ block: BLOCK.SAND, key: 'sand', name: '沙子', color: '#dbcf8f' }),
]);

export const PLAYER = Object.freeze({ width: 0.6, height: 1.8, eyeHeight: 1.62 });

export const SKY_KEYS = Object.freeze([
  { t: 0.0, sky: [0.33, 0.24, 0.42], sun: [1, 0.62, 0.42], sunIntensity: 0.35, ambient: [0.5, 0.46, 0.64], ambientIntensity: 0.45, hemi: 0.4 },
  { t: 0.08, sky: [0.94, 0.6, 0.44], sun: [1, 0.74, 0.52], sunIntensity: 0.6, ambient: [0.68, 0.58, 0.58], ambientIntensity: 0.55, hemi: 0.48 },
  { t: 0.16, sky: [0.62, 0.82, 0.94], sun: [1, 0.94, 0.82], sunIntensity: 1.05, ambient: [0.74, 0.8, 0.9], ambientIntensity: 0.7, hemi: 0.58 },
  { t: 0.25, sky: [0.53, 0.78, 0.93], sun: [1, 0.98, 0.92], sunIntensity: 1.2, ambient: [0.78, 0.85, 0.95], ambientIntensity: 0.75, hemi: 0.6 },
  { t: 0.38, sky: [0.55, 0.78, 0.9], sun: [1, 0.92, 0.8], sunIntensity: 1.0, ambient: [0.75, 0.8, 0.88], ambientIntensity: 0.7, hemi: 0.57 },
  { t: 0.46, sky: [0.95, 0.58, 0.34], sun: [1, 0.58, 0.32], sunIntensity: 0.8, ambient: [0.82, 0.58, 0.48], ambientIntensity: 0.6, hemi: 0.5 },
  { t: 0.54, sky: [0.44, 0.27, 0.42], sun: [0.95, 0.44, 0.3], sunIntensity: 0.35, ambient: [0.48, 0.4, 0.52], ambientIntensity: 0.42, hemi: 0.4 },
  { t: 0.62, sky: [0.09, 0.1, 0.22], sun: [0.5, 0.6, 0.9], sunIntensity: 0.12, ambient: [0.22, 0.28, 0.42], ambientIntensity: 0.28, hemi: 0.32 },
  { t: 0.75, sky: [0.035, 0.05, 0.14], sun: [0.45, 0.55, 0.85], sunIntensity: 0.08, ambient: [0.18, 0.22, 0.36], ambientIntensity: 0.24, hemi: 0.28 },
  { t: 0.88, sky: [0.08, 0.09, 0.2], sun: [0.5, 0.55, 0.8], sunIntensity: 0.1, ambient: [0.2, 0.22, 0.34], ambientIntensity: 0.26, hemi: 0.3 },
  { t: 0.94, sky: [0.3, 0.22, 0.36], sun: [0.9, 0.6, 0.45], sunIntensity: 0.3, ambient: [0.44, 0.42, 0.56], ambientIntensity: 0.4, hemi: 0.37 },
  { t: 1.0, sky: [0.33, 0.24, 0.42], sun: [1, 0.62, 0.42], sunIntensity: 0.35, ambient: [0.5, 0.46, 0.64], ambientIntensity: 0.45, hemi: 0.4 },
]);

export const TERRAIN = Object.freeze({
  floor: 3,
  amplitude: 30,
  detail: 3.5,
  exponent: 1.5,
  minHeight: 3,
  maxHeight: WORLD_HEIGHT - 9,
});

export const TIME_SCALES = Object.freeze([0, 1, 4]);

function wrap01(value) {
  const wrapped = value % 1;
  return wrapped < 0 ? wrapped + 1 : wrapped;
}

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpColor(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function hash2(x, z, seed) {
  let h = (seed >>> 0) ^ Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function valueNoise2D(x, z, seed) {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const sx = smoothstep(x - x0);
  const sz = smoothstep(z - z0);
  const a = hash2(x0, z0, seed);
  const b = hash2(x0 + 1, z0, seed);
  const c = hash2(x0, z0 + 1, seed);
  const d = hash2(x0 + 1, z0 + 1, seed);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sz);
}

export function fbm2D(x, z, seed, octaves = 4) {
  let amplitude = 1;
  let frequency = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i += 1) {
    sum += valueNoise2D(x * frequency, z * frequency, (seed + i * 101) >>> 0) * amplitude;
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }
  return norm > 0 ? sum / norm : 0;
}

export function heightAt(x, z, seed = DEFAULT_SEED) {
  const broad = fbm2D(x / 26, z / 26, seed, 4);
  const detail = fbm2D(x / 8 + 37.5, z / 8 - 19.25, seed + 977, 2);
  const shaped = Math.pow(broad, TERRAIN.exponent);
  const height = TERRAIN.floor + shaped * TERRAIN.amplitude + (detail - 0.5) * TERRAIN.detail;
  return clamp(Math.round(height), TERRAIN.minHeight, TERRAIN.maxHeight);
}

export function topBlockFor(height) {
  return height <= SEA_LEVEL ? BLOCK.SAND : BLOCK.GRASS;
}

export class World {
  constructor(sizeX = WORLD_SIZE, sizeY = WORLD_HEIGHT, sizeZ = sizeX) {
    this.sizeX = sizeX;
    this.sizeY = sizeY;
    this.sizeZ = sizeZ;
    this.height = sizeY;
    this.data = new Uint8Array(sizeX * sizeY * sizeZ);
  }

  index(x, y, z) {
    return (y * this.sizeZ + z) * this.sizeX + x;
  }

  inBounds(x, y, z) {
    return x >= 0 && x < this.sizeX && y >= 0 && y < this.sizeY && z >= 0 && z < this.sizeZ;
  }

  get(x, y, z) {
    if (!this.inBounds(x, y, z)) return BLOCK.AIR;
    return this.data[this.index(x, y, z)];
  }

  isSolid(x, y, z) {
    return this.get(x, y, z) !== BLOCK.AIR;
  }

  set(x, y, z, block) {
    if (!this.inBounds(x, y, z)) return false;
    this.data[this.index(x, y, z)] = block;
    return true;
  }

  remove(x, y, z) {
    if (!this.inBounds(x, y, z)) return false;
    if (this.get(x, y, z) === BLOCK.AIR) return false;
    this.data[this.index(x, y, z)] = BLOCK.AIR;
    return true;
  }

  place(x, y, z, block) {
    if (!block || !this.inBounds(x, y, z)) return false;
    if (this.get(x, y, z) !== BLOCK.AIR) return false;
    return this.set(x, y, z, block);
  }

  topSolidY(x, z) {
    for (let y = this.sizeY - 1; y >= 0; y -= 1) {
      if (this.get(x, y, z) !== BLOCK.AIR) return y;
    }
    return -1;
  }
}

function plantTree(world, x, z, groundY, seed) {
  const trunkHeight = 4 + Math.floor(hash2(x, z, seed + 41) * 3);
  const topY = groundY + trunkHeight;
  if (topY + 2 >= world.height) return;

  for (let i = 1; i <= trunkHeight; i += 1) {
    world.set(x, groundY + i, z, BLOCK.WOOD);
  }

  for (let dy = -1; dy <= 1; dy += 1) {
    const radius = dy === 1 ? 1 : 2;
    for (let dx = -radius; dx <= radius; dx += 1) {
      for (let dz = -radius; dz <= radius; dz += 1) {
        if (Math.abs(dx) === radius && Math.abs(dz) === radius && dy !== 0) continue;
        const lx = x + dx;
        const ly = topY + dy;
        const lz = z + dz;
        if (world.get(lx, ly, lz) === BLOCK.AIR) world.set(lx, ly, lz, BLOCK.LEAVES);
      }
    }
  }
  if (world.get(x, topY + 2, z) === BLOCK.AIR) world.set(x, topY + 2, z, BLOCK.LEAVES);
}

export function generateWorld({
  seed = DEFAULT_SEED,
  size = WORLD_SIZE,
  height = WORLD_HEIGHT,
  withTrees = true,
} = {}) {
  const world = new World(size, height, size);

  for (let x = 0; x < size; x += 1) {
    for (let z = 0; z < size; z += 1) {
      const surface = heightAt(x, z, seed);
      const top = topBlockFor(surface);
      for (let y = 0; y <= surface; y += 1) {
        let block = BLOCK.STONE;
        if (y === surface) block = top;
        else if (y >= surface - 3) block = BLOCK.DIRT;
        world.set(x, y, z, block);
      }
    }
  }

  if (withTrees) {
    const spacing = 7;
    for (let x = 2; x < size - 2; x += spacing) {
      for (let z = 2; z < size - 2; z += spacing) {
        const jitterX = x + Math.floor(hash2(x, z, seed + 13) * 3) - 1;
        const jitterZ = z + Math.floor(hash2(x, z, seed + 29) * 3) - 1;
        if (jitterX < 2 || jitterX >= size - 2 || jitterZ < 2 || jitterZ >= size - 2) continue;
        if (hash2(jitterX, jitterZ, seed + 71) < 0.6) continue;
        const surface = world.topSolidY(jitterX, jitterZ);
        if (surface < 0 || world.get(jitterX, surface, jitterZ) !== BLOCK.GRASS) continue;
        plantTree(world, jitterX, jitterZ, surface, seed);
      }
    }
  }

  return world;
}

function isOpenColumn(world, x, z) {
  const surface = world.topSolidY(x, z);
  if (surface < 1 || surface + 6 >= world.height) return null;
  const top = world.get(x, surface, z);
  if (top !== BLOCK.GRASS && top !== BLOCK.SAND) return null;
  for (let dy = 1; dy <= 4; dy += 1) {
    if (world.isSolid(x, surface + dy, z)) return null;
  }
  for (let dx = -2; dx <= 2; dx += 1) {
    for (let dz = -2; dz <= 2; dz += 1) {
      for (let dy = 1; dy <= 6; dy += 1) {
        const block = world.get(x + dx, surface + dy, z + dz);
        if (block === BLOCK.WOOD || block === BLOCK.LEAVES) return null;
      }
    }
  }
  return surface;
}

export function findSpawn(world) {
  const centerX = Math.floor(world.sizeX / 2);
  const centerZ = Math.floor(world.sizeZ / 2);
  const maxRadius = Math.max(world.sizeX, world.sizeZ);

  for (let radius = 0; radius <= maxRadius; radius += 1) {
    for (let x = centerX - radius; x <= centerX + radius; x += 1) {
      for (let z = centerZ - radius; z <= centerZ + radius; z += 1) {
        if (Math.max(Math.abs(x - centerX), Math.abs(z - centerZ)) !== radius) continue;
        if (x < 3 || x >= world.sizeX - 3 || z < 3 || z >= world.sizeZ - 3) continue;
        const surface = isOpenColumn(world, x, z);
        if (surface !== null) return { x: x + 0.5, y: surface + 1.01, z: z + 0.5 };
      }
    }
  }

  const x = centerX;
  const z = centerZ;
  let feet = world.topSolidY(x, z) + 1;
  for (let guard = 0; guard < 8; guard += 1) {
    if (!world.isSolid(x, Math.floor(feet), z) && !world.isSolid(x, Math.floor(feet + 1), z)) break;
    feet += 1;
  }
  return { x: x + 0.5, y: feet + 0.01, z: z + 0.5 };
}

export function playerBox(position, width = PLAYER.width, height = PLAYER.height) {
  const half = width / 2;
  return {
    minX: position.x - half,
    maxX: position.x + half,
    minY: position.y,
    maxY: position.y + height,
    minZ: position.z - half,
    maxZ: position.z + half,
  };
}

export function isSolidForCollision(world, x, y, z) {
  if (y < 0) return true;
  if (y >= world.height) return false;
  if (x < 0 || x >= world.sizeX || z < 0 || z >= world.sizeZ) return true;
  return world.get(x, y, z) !== BLOCK.AIR;
}

export function boxCollides(world, box) {
  const epsilon = 1e-6;
  const x0 = Math.floor(box.minX);
  const x1 = Math.floor(box.maxX - epsilon);
  const y0 = Math.floor(box.minY);
  const y1 = Math.floor(box.maxY - epsilon);
  const z0 = Math.floor(box.minZ);
  const z1 = Math.floor(box.maxZ - epsilon);
  for (let y = y0; y <= y1; y += 1) {
    for (let z = z0; z <= z1; z += 1) {
      for (let x = x0; x <= x1; x += 1) {
        if (isSolidForCollision(world, x, y, z)) return true;
      }
    }
  }
  return false;
}

export function playerIntersectsBlock(box, x, y, z) {
  const epsilon = 1e-6;
  return (
    box.minX < x + 1 - epsilon &&
    box.maxX > x + epsilon &&
    box.minY < y + 1 - epsilon &&
    box.maxY > y + epsilon &&
    box.minZ < z + 1 - epsilon &&
    box.maxZ > z + epsilon
  );
}

export function canPlaceBlock(world, x, y, z, playerBoundingBox = null) {
  if (!world.inBounds(x, y, z)) return false;
  if (world.get(x, y, z) !== BLOCK.AIR) return false;
  if (playerBoundingBox && playerIntersectsBlock(playerBoundingBox, x, y, z)) return false;
  return true;
}

export function raycastVoxel(world, origin, direction, maxDistance = 6) {
  const length = Math.hypot(direction.x, direction.y, direction.z);
  if (!Number.isFinite(length) || length === 0) return null;
  const dx = direction.x / length;
  const dy = direction.y / length;
  const dz = direction.z / length;

  let voxelX = Math.floor(origin.x);
  let voxelY = Math.floor(origin.y);
  let voxelZ = Math.floor(origin.z);

  const startBlock = world.get(voxelX, voxelY, voxelZ);
  if (startBlock !== BLOCK.AIR) {
    return {
      x: voxelX,
      y: voxelY,
      z: voxelZ,
      block: startBlock,
      normal: [0, 0, 0],
      distance: 0,
    };
  }

  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;

  const tDeltaX = stepX === 0 ? Infinity : Math.abs(1 / dx);
  const tDeltaY = stepY === 0 ? Infinity : Math.abs(1 / dy);
  const tDeltaZ = stepZ === 0 ? Infinity : Math.abs(1 / dz);

  let tMaxX =
    stepX === 0
      ? Infinity
      : stepX > 0
        ? (voxelX + 1 - origin.x) / Math.abs(dx)
        : (origin.x - voxelX) / Math.abs(dx);
  let tMaxY =
    stepY === 0
      ? Infinity
      : stepY > 0
        ? (voxelY + 1 - origin.y) / Math.abs(dy)
        : (origin.y - voxelY) / Math.abs(dy);
  let tMaxZ =
    stepZ === 0
      ? Infinity
      : stepZ > 0
        ? (voxelZ + 1 - origin.z) / Math.abs(dz)
        : (origin.z - voxelZ) / Math.abs(dz);

  let normal = [0, 0, 0];
  let distance = 0;
  for (let guard = 0; guard < 256; guard += 1) {
    if (tMaxX <= tMaxY && tMaxX <= tMaxZ) {
      voxelX += stepX;
      distance = tMaxX;
      tMaxX += tDeltaX;
      normal = [-stepX, 0, 0];
    } else if (tMaxY <= tMaxZ) {
      voxelY += stepY;
      distance = tMaxY;
      tMaxY += tDeltaY;
      normal = [0, -stepY, 0];
    } else {
      voxelZ += stepZ;
      distance = tMaxZ;
      tMaxZ += tDeltaZ;
      normal = [0, 0, -stepZ];
    }

    if (distance > maxDistance) return null;

    const block = world.get(voxelX, voxelY, voxelZ);
    if (block !== BLOCK.AIR) {
      return { x: voxelX, y: voxelY, z: voxelZ, block, normal, distance };
    }
  }
  return null;
}

export function clockMinutes(time) {
  const wrapped = wrap01(time);
  return Math.floor((wrapped * 1440 + 360) % 1440);
}

export function formatClock(time) {
  const minutes = clockMinutes(time);
  const hours = Math.floor(minutes / 60);
  return `${String(hours).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

export function phaseAt(time) {
  const t = wrap01(time);
  if (t < 0.08 || t >= 0.94) return '黎明';
  if (t < 0.42) return '白天';
  if (t < 0.58) return '黄昏';
  return '夜晚';
}

export function sunDirection(time) {
  const angle = (wrap01(time)) * Math.PI * 2;
  return { x: Math.cos(angle) * 0.9, y: Math.sin(angle), z: 0.25 };
}

export function skyState(time) {
  const t = wrap01(time);
  let index = 0;
  for (let i = 0; i < SKY_KEYS.length - 1; i += 1) {
    if (t >= SKY_KEYS[i].t && t <= SKY_KEYS[i + 1].t) {
      index = i;
      break;
    }
    if (i === SKY_KEYS.length - 2) index = i;
  }
  const from = SKY_KEYS[index];
  const to = SKY_KEYS[index + 1] || SKY_KEYS[index];
  const span = to.t - from.t;
  const u = span > 0 ? clamp((t - from.t) / span, 0, 1) : 0;

  const sky = lerpColor(from.sky, to.sky, u);
  return {
    sky,
    fog: sky.slice(),
    sun: lerpColor(from.sun, to.sun, u),
    sunIntensity: lerp(from.sunIntensity, to.sunIntensity, u),
    ambient: lerpColor(from.ambient, to.ambient, u),
    ambientIntensity: lerp(from.ambientIntensity, to.ambientIntensity, u),
    hemiIntensity: lerp(from.hemi, to.hemi, u),
    phase: phaseAt(t),
  };
}

export function colorLuminance(color) {
  return 0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2];
}

export function advanceTime(time, deltaSeconds, timeScale = 1, dayLengthSeconds = DAY_LENGTH_SECONDS) {
  const wrapped = wrap01(time);
  if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0 || !timeScale) return wrapped;
  const next = wrapped + (deltaSeconds * timeScale) / dayLengthSeconds;
  return wrap01(next);
}

export function materialByKey(key) {
  return MATERIALS.find((material) => material.key === key) || MATERIALS[0];
}

export function materialByBlock(block) {
  return MATERIALS.find((material) => material.block === block) || MATERIALS[0];
}
