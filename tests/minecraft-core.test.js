'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const corePromise = import('../assets/js/minecraft-core.mjs');

const SEED = 20240601;

async function core() {
  return corePromise;
}

test('常量与六种材质定义完整且互不相同', async () => {
  const C = await core();
  assert.equal(C.WORLD_SIZE, 64);
  assert.equal(C.CHUNK_SIZE, 16);
  assert.ok(C.WORLD_HEIGHT > C.TERRAIN.maxHeight);
  assert.equal(C.MATERIALS.length, 6);

  const keys = C.MATERIALS.map((material) => material.key);
  const blocks = C.MATERIALS.map((material) => material.block);
  const colors = C.MATERIALS.map((material) => material.color);
  assert.equal(new Set(keys).size, 6);
  assert.equal(new Set(blocks).size, 6);
  assert.equal(new Set(colors).size, 6);
  for (const key of ['grass', 'dirt', 'stone', 'wood', 'leaves', 'sand']) {
    assert.ok(keys.includes(key), `材质应包含 ${key}`);
  }
  for (const material of C.MATERIALS) {
    assert.ok(material.block !== C.BLOCK.AIR);
    assert.ok(material.name.length > 0);
    assert.match(material.color, /^#[0-9a-f]{6}$/i);
  }
  assert.equal(C.materialByKey('sand').block, C.BLOCK.SAND);
  assert.equal(C.materialByKey('unknown').key, 'grass');
});

test('高度图同种子完全确定、不同种子有差异且落在合法范围内', async () => {
  const C = await core();
  for (let x = 0; x < 64; x += 7) {
    for (let z = 0; z < 64; z += 9) {
      const h1 = C.heightAt(x, z, SEED);
      const h2 = C.heightAt(x, z, SEED);
      assert.equal(h1, h2, `(${x},${z}) 同种子应一致`);
      assert.ok(Number.isInteger(h1));
      assert.ok(h1 >= C.TERRAIN.minHeight && h1 <= C.TERRAIN.maxHeight, `高度 ${h1} 越界`);
      assert.ok(h1 < C.WORLD_HEIGHT - 6, '应给树木留出空间');
    }
  }

  const diff = [];
  for (let x = 0; x < 64; x += 5) {
    for (let z = 0; z < 64; z += 5) {
      if (C.heightAt(x, z, SEED) !== C.heightAt(x, z, SEED + 1)) diff.push([x, z]);
    }
  }
  assert.ok(diff.length > 20, '不同种子应生成明显不同的地形');
});

test('地形分层：表层草/低地沙，下三层泥土，更深处石头，地表之上为空气', async () => {
  const C = await core();
  const world = C.generateWorld({ seed: SEED, withTrees: false });

  let sandColumns = 0;
  for (let x = 0; x < world.sizeX; x += 3) {
    for (let z = 0; z < world.sizeZ; z += 3) {
      const surface = world.topSolidY(x, z);
      assert.ok(surface >= C.TERRAIN.minHeight, '每列都应有地表');
      const top = world.get(x, surface, z);
      if (surface <= C.SEA_LEVEL) {
        assert.equal(top, C.BLOCK.SAND, `低地 (${x},${z}) 表层应为沙`);
        sandColumns += 1;
      } else {
        assert.equal(top, C.BLOCK.GRASS, `高地 (${x},${z}) 表层应为草`);
      }
      for (let d = 1; d <= 3; d += 1) {
        assert.equal(world.get(x, surface - d, z), C.BLOCK.DIRT, `(${x},${z}) 第 ${d} 层应为泥土`);
      }
      assert.equal(world.get(x, surface - 4, z), C.BLOCK.STONE, `(${x},${z}) 更深层应为石头`);
      assert.equal(world.get(x, surface + 1, z), C.BLOCK.AIR, `(${x},${z}) 地表之上应为空气`);
    }
  }
  assert.ok(sandColumns > 0, '应存在低地沙地');
});

test('世界生成确定性且包含树木（树干在地表、树叶在其上方）', async () => {
  const C = await core();
  const a = C.generateWorld({ seed: SEED });
  const b = C.generateWorld({ seed: SEED });
  assert.deepEqual(Array.from(a.data), Array.from(b.data), '同种子世界应完全一致');

  let trunks = 0;
  for (let x = 0; x < a.sizeX; x += 1) {
    for (let z = 0; z < a.sizeZ; z += 1) {
      for (let y = 1; y < a.height - 1; y += 1) {
        if (a.get(x, y, z) !== C.BLOCK.WOOD) continue;
        trunks += 1;
        if (a.get(x, y - 1, z) === C.BLOCK.AIR) {
          assert.equal(a.get(x, y + 1, z), C.BLOCK.WOOD, '树干应连续向上');
        }
      }
    }
  }
  assert.ok(trunks > 20, `应生成树木，实际树干块 ${trunks}`);

  let leaves = 0;
  for (let y = 0; y < a.height; y += 1) {
    for (let z = 0; z < a.sizeZ; z += 1) {
      for (let x = 0; x < a.sizeX; x += 1) {
        if (a.get(x, y, z) === C.BLOCK.LEAVES) leaves += 1;
      }
    }
  }
  assert.ok(leaves > 50, `应生成树叶，实际 ${leaves}`);
});

test('World 读写、越界保护、破坏与放置规则', async () => {
  const C = await core();
  const world = new C.World(8, 10, 8);
  assert.equal(world.get(0, 0, 0), C.BLOCK.AIR);
  assert.equal(world.get(-1, 0, 0), C.BLOCK.AIR, '越界读取为空气');
  assert.equal(world.set(-1, 0, 0, C.BLOCK.STONE), false, '越界写入应失败');

  assert.equal(world.place(1, 2, 3, C.BLOCK.STONE), true);
  assert.equal(world.get(1, 2, 3), C.BLOCK.STONE);
  assert.equal(world.place(1, 2, 3, C.BLOCK.DIRT), false, '不可覆盖已有方块');
  assert.equal(world.remove(1, 2, 3), true);
  assert.equal(world.get(1, 2, 3), C.BLOCK.AIR);
  assert.equal(world.remove(1, 2, 3), false, '空气不可再破坏');
  assert.equal(world.place(1, 2, 3, C.BLOCK.AIR), false, '空气方块不可放置');
  assert.equal(world.topSolidY(1, 3), -1);
  world.set(1, 4, 3, C.BLOCK.SAND);
  assert.equal(world.topSolidY(1, 3), 4);
});

test('碰撞：地面阻挡、世界边缘为屏障、高空可通行', async () => {
  const C = await core();
  const world = new C.World(8, 12, 8);
  for (let x = 0; x < 8; x += 1) {
    for (let z = 0; z < 8; z += 1) world.set(x, 0, z, C.BLOCK.STONE);
  }

  const standing = C.playerBox({ x: 4, y: 1, z: 4 });
  assert.equal(C.boxCollides(world, standing), false, '站在地面上不应碰撞');
  const sunken = C.playerBox({ x: 4, y: 0.5, z: 4 });
  assert.equal(C.boxCollides(world, sunken), true, '陷入地面应碰撞');
  const outside = C.playerBox({ x: -0.4, y: 3, z: 4 });
  assert.equal(C.boxCollides(world, outside), true, '世界边缘应阻挡');
  const airborne = C.playerBox({ x: 4, y: 6, z: 4 });
  assert.equal(C.boxCollides(world, airborne), false, '空中可通行');
});

test('放置规则：空位可放、实体块与越界不可放、玩家所在格不可放', async () => {
  const C = await core();
  const world = new C.World(8, 10, 8);
  world.set(2, 2, 2, C.BLOCK.STONE);
  const player = C.playerBox({ x: 4.5, y: 2, z: 4.5 });

  assert.equal(C.canPlaceBlock(world, 3, 2, 2, player), true);
  assert.equal(C.canPlaceBlock(world, 2, 2, 2, player), false);
  assert.equal(C.canPlaceBlock(world, -1, 2, 2, player), false);
  assert.equal(C.canPlaceBlock(world, 4, 2, 4, player), false, '不可放在玩家身体里');
  assert.equal(C.canPlaceBlock(world, 4, 4, 4, player), true);
});

test('射线拾取：向下命中顶面、破坏后命中下一层、斜向面法线正确、超距返回空', async () => {
  const C = await core();
  const world = new C.World(8, 10, 8);
  world.set(3, 2, 3, C.BLOCK.GRASS);
  world.set(3, 1, 3, C.BLOCK.DIRT);

  const down = C.raycastVoxel(world, { x: 3.5, y: 6.2, z: 3.5 }, { x: 0, y: -1, z: 0 }, 6);
  assert.ok(down);
  assert.deepEqual([down.x, down.y, down.z], [3, 2, 3]);
  assert.deepEqual(down.normal, [0, 1, 0], '向下射线命中顶面法线朝上');
  assert.ok(Math.abs(down.distance - 3.2) < 0.01, `距离约 3.2，实际 ${down.distance}`);

  assert.equal(world.remove(3, 2, 3), true);
  const second = C.raycastVoxel(world, { x: 3.5, y: 6.2, z: 3.5 }, { x: 0, y: -1, z: 0 }, 6);
  assert.deepEqual([second.x, second.y, second.z], [3, 1, 3]);

  const side = C.raycastVoxel(world, { x: 6.5, y: 1.5, z: 3.5 }, { x: -1, y: 0, z: 0 }, 6);
  assert.deepEqual([side.x, side.y, side.z], [3, 1, 3]);
  assert.deepEqual(side.normal, [1, 0, 0], '从 +X 方向命中，法线朝 +X');

  const tooFar = C.raycastVoxel(world, { x: 3.5, y: 9.5, z: 3.5 }, { x: 0, y: 1, z: 0 }, 3);
  assert.equal(tooFar, null);
  assert.equal(C.raycastVoxel(world, { x: 3.5, y: 9.5, z: 3.5 }, { x: 0, y: 0, z: 0 }, 3), null);
});

test('时间换算：时钟、相位、太阳方向与 24 小时周期', async () => {
  const C = await core();
  assert.equal(C.formatClock(0), '06:00');
  assert.equal(C.formatClock(0.25), '12:00');
  assert.equal(C.formatClock(0.5), '18:00');
  assert.equal(C.formatClock(0.75), '00:00');
  assert.equal(C.formatClock(1.25), '12:00', '超过 1 应循环');
  assert.equal(C.formatClock(-0.25), '00:00', '负值应循环');

  assert.equal(C.phaseAt(0.25), '白天');
  assert.equal(C.phaseAt(0.5), '黄昏');
  assert.equal(C.phaseAt(0.75), '夜晚');
  assert.equal(C.phaseAt(0.0), '黎明');

  const noon = C.sunDirection(0.25);
  const midnight = C.sunDirection(0.75);
  assert.ok(noon.y > 0.99, '正午太阳在上方');
  assert.ok(midnight.y < -0.99, '午夜太阳在下方');
  const dawn = C.sunDirection(0);
  assert.ok(Math.abs(dawn.y) < 0.001, '清晨太阳位于地平线');

  assert.ok(Math.abs(C.advanceTime(0.9, C.DAY_LENGTH_SECONDS, 1) - 0.9) < 1e-9);
  assert.ok(Math.abs(C.advanceTime(0.5, 6, 1) - 0.55) < 1e-9, '6 秒推进 0.05 天');
  assert.ok(Math.abs(C.advanceTime(0.95, 6, 1) - 0.0) < 1e-9, '应回绕到 0');
  assert.equal(C.advanceTime(0.3, 10, 0), 0.3, '×0 时间静止');
});

test('昼夜配色：正午最亮、黄昏偏暖、夜晚深暗，且正午到午夜单调变暗', async () => {
  const C = await core();
  const noon = C.skyState(0.25);
  const dusk = C.skyState(0.5);
  const night = C.skyState(0.75);

  assert.ok(noon.sunIntensity > dusk.sunIntensity);
  assert.ok(dusk.sunIntensity > night.sunIntensity);

  const noonLum = C.colorLuminance(noon.sky);
  const duskLum = C.colorLuminance(dusk.sky);
  const nightLum = C.colorLuminance(night.sky);
  assert.ok(noonLum > duskLum, `正午天空应亮于黄昏（${noonLum} > ${duskLum}）`);
  assert.ok(duskLum > nightLum, `黄昏天空应亮于夜晚（${duskLum} > ${nightLum}）`);
  assert.ok(nightLum < 0.15, '夜晚天空应足够暗');

  assert.ok(dusk.sky[0] > dusk.sky[2], '黄昏应偏暖（红多于蓝）');
  assert.ok(night.sky[2] > night.sky[0], '夜晚应偏冷（蓝多于红）');

  assert.equal(noon.phase, '白天');
  assert.equal(night.phase, '夜晚');
  assert.deepEqual(C.skyState(0).sky, C.skyState(1).sky, '昼夜首尾应闭合');
});

test('出生点位于地表之上且不卡进方块', async () => {
  const C = await core();
  const world = C.generateWorld({ seed: SEED });
  const spawn = C.findSpawn(world);
  const box = C.playerBox(spawn);
  assert.equal(C.boxCollides(world, box), false, '出生点不应与方块相交');
  assert.ok(spawn.y > C.heightAt(Math.floor(spawn.x), Math.floor(spawn.z), SEED));
  assert.ok(spawn.x > 0 && spawn.x < world.sizeX);
  assert.ok(spawn.z > 0 && spawn.z < world.sizeZ);
});
