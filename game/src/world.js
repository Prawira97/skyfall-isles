// The world: seeded procedural floating islands, block storage in 16-block chunks, shards and
// flip-pads, plus the voxel ray that breaking and placing aim with. No rendering and no input.
import { BLOCKS, CHUNK, WORLD } from './config.js';
import { createRandom, fbm2, hash2, noise2 } from './random.js';

const key = (x, y, z) => `${x},${y},${z}`;
const chunkKey = (cx, cy, cz) => `${cx},${cy},${cz}`;

// The island plan: five low islands you start on and five high islands whose undersides are the
// far side of the world when gravity turns over. Each pair lines up so a flip drops you onto the
// high island above the low one you were standing on.
const ISLANDS = [
  { id: 'heart', cx: 0, cy: 4, cz: 0, rx: 15, rz: 13, ry: 9, high: false, spawn: true },
  { id: 'ember', cx: 30, cy: -2, cz: -18, rx: 11, rz: 12, ry: 8, high: false },
  { id: 'hollow', cx: -28, cy: 1, cz: -16, rx: 13, rz: 10, ry: 8, high: false },
  { id: 'reed', cx: 12, cy: -4, cz: 32, rx: 12, rz: 11, ry: 8, high: false },
  { id: 'lull', cx: -18, cy: 0, cz: 30, rx: 9, rz: 9, ry: 7, high: false },
  { id: 'heart-up', cx: 1, cy: 34, cz: -1, rx: 14, rz: 12, ry: 8, high: true },
  { id: 'ember-up', cx: 29, cy: 30, cz: -17, rx: 10, rz: 10, ry: 7, high: true },
  { id: 'hollow-up', cx: -26, cy: 33, cz: -14, rx: 11, rz: 9, ry: 7, high: true },
  { id: 'reed-up', cx: 10, cy: 28, cz: 30, rx: 10, rz: 9, ry: 7, high: true },
  { id: 'lull-up', cx: -17, cy: 31, cz: 29, rx: 8, rz: 8, ry: 6, high: true },
];

/** A fresh world for `seed`: islands, decoration, shards and pads, and the spawn point. */
export function createWorld(seed) {
  const blocks = new Map();
  const islands = [];
  const pads = [];
  const shards = [];
  const dirty = new Set();
  let spawn = { x: 0.5, y: 16, z: 0.5 };

  function markChunk(x, y, z) {
    const cx = Math.floor(x / CHUNK);
    const cy = Math.floor(y / CHUNK);
    const cz = Math.floor(z / CHUNK);
    dirty.add(chunkKey(cx, cy, cz));
    // A block on a chunk border changes the face culling of its neighbour: rebuild that too.
    const lx = x - cx * CHUNK;
    const ly = y - cy * CHUNK;
    const lz = z - cz * CHUNK;
    if (lx === 0) dirty.add(chunkKey(cx - 1, cy, cz));
    if (lx === CHUNK - 1) dirty.add(chunkKey(cx + 1, cy, cz));
    if (ly === 0) dirty.add(chunkKey(cx, cy - 1, cz));
    if (ly === CHUNK - 1) dirty.add(chunkKey(cx, cy + 1, cz));
    if (lz === 0) dirty.add(chunkKey(cx, cy, cz - 1));
    if (lz === CHUNK - 1) dirty.add(chunkKey(cx, cy, cz + 1));
  }

  function set(x, y, z, type, { silent = false } = {}) {
    x = Math.round(x);
    y = Math.round(y);
    z = Math.round(z);
    const k = key(x, y, z);
    if (type === 0) {
      if (!blocks.has(k)) return false;
      blocks.delete(k);
    } else {
      if (blocks.get(k) === type) return false;
      blocks.set(k, type);
    }
    if (!silent) markChunk(x, y, z);
    return true;
  }

  function get(x, y, z) {
    return blocks.get(key(Math.round(x), Math.round(y), Math.round(z))) ?? 0;
  }

  function isSolid(x, y, z) {
    return blocks.has(key(Math.round(x), Math.round(y), Math.round(z)));
  }

  /** Build one ellipsoid island, its top grass on low islands and its cloud underside up high. */
  function shapeIsland(plan, index) {
    const salt = 101 + index * 17;
    const rand = createRandom((seed ^ (index * 2654435761)) >>> 0);
    const columns = [];
    for (let x = plan.cx - plan.rx; x <= plan.cx + plan.rx; x += 1) {
      for (let z = plan.cz - plan.rz; z <= plan.cz + plan.rz; z += 1) {
        const nx = (x + 0.5 - plan.cx) / (plan.rx + 0.5);
        const nz = (z + 0.5 - plan.cz) / (plan.rz + 0.5);
        const d = nx * nx + nz * nz;
        if (d > 1) continue;
        const fall = Math.sqrt(1 - d);
        // Two noise octaves bend the rim and the depth so no island is a clean ellipsoid.
        const wobble = 0.74 + 0.42 * fbm2(seed, x + index * 97, z, 6, salt) + 0.14 * noise2(seed, x, z - 41, 2.5, salt + 3);
        const top = Math.round(plan.cy + plan.ry * fall * wobble);
        const thick = Math.max(2, Math.round(plan.ry * 1.35 * fall * (0.5 + 0.7 * noise2(seed, x, z, 4, salt + 8))));
        const bottom = top - thick + 1;
        for (let y = bottom; y <= top; y += 1) {
          let type = 3;
          if (!plan.high) {
            if (y === top) type = 1;
            else if (y >= top - 2) type = 2;
          } else {
            if (y === bottom) type = 5;
            else if (y === top) type = 3;
          }
          // Crystal veins run through both kinds of island, a little rarer deep down.
          const vein = hash2(seed, x * 3 + y, z * 5 - y, salt + 11);
          if (type === 3 && vein < 0.035) type = 6;
          blocks.set(key(x, y, z), type);
        }
        const surface = plan.high ? bottom : top;
        columns.push({ x, z, top, bottom, surface });
      }
    }
    const island = { ...plan, index, columns, rand };
    islands.push(island);
    return island;
  }

  /** Surface of one island: its highest block, or its lowest for a high island. */
  function surfaceIn(island, x, z, high = island.high) {
    const from = high ? island.cy - island.ry - 10 : island.cy + island.ry + 12;
    const to = high ? island.cy + island.ry + 12 : island.cy - island.ry - 10;
    for (let y = from; high ? y <= to : y >= to; y += high ? 1 : -1) {
      if (isSolid(x, y, z)) return y;
    }
    return null;
  }

  /**
   * Surface under (x, z) on the island that owns that column: among islands whose rim covers the
   * point, the one closest to its centre wins. `high` picks only underside islands.
   */
  function islandAt(x, z, high = false) {
    let best = null;
    let bestD = Infinity;
    for (const island of islands) {
      if (island.high !== high) continue;
      const dx = (x + 0.5 - island.cx) / (island.rx + 0.5);
      const dz = (z + 0.5 - island.cz) / (island.rz + 0.5);
      const d = dx * dx + dz * dz;
      if (d > 1.15 || d >= bestD) continue;
      bestD = d;
      best = island;
    }
    return best;
  }

  function surfaceAt(x, z, high = false) {
    const island = islandAt(x, z, high);
    return island ? surfaceIn(island, x, z, high) : null;
  }

  /** A skywood tree with a cloud canopy, on a low island top. */
  function growTree(island) {
    const { rand } = island;
    const angle = rand() * Math.PI * 2;
    const radius = 0.2 + rand() * 0.55;
    const x = Math.round(island.cx + Math.cos(angle) * island.rx * radius);
    const z = Math.round(island.cz + Math.sin(angle) * island.rz * radius);
    const ground = surfaceIn(island, x, z, false);
    if (ground === null) return;
    const height = 3 + Math.floor(rand() * 3);
    for (let i = 1; i <= height; i += 1) set(x, ground + i, z, 4, { silent: true });
    const crown = ground + height;
    for (let dx = -2; dx <= 2; dx += 1) {
      for (let dz = -2; dz <= 2; dz += 1) {
        for (let dy = -1; dy <= 1; dy += 1) {
          if (Math.abs(dx) + Math.abs(dz) + Math.abs(dy) > 3) continue;
          if (dx === 0 && dz === 0 && dy < 0) continue;
          if (isSolid(x + dx, crown + dy, z + dz)) continue;
          set(x + dx, crown + dy, z + dz, 5, { silent: true });
        }
      }
    }
  }

  /** A short crystal spire or a hanging crystal stalactite. */
  function crystalSpike(island) {
    const { rand } = island;
    const angle = rand() * Math.PI * 2;
    const radius = 0.15 + rand() * 0.65;
    const x = Math.round(island.cx + Math.cos(angle) * island.rx * radius);
    const z = Math.round(island.cz + Math.sin(angle) * island.rz * radius);
    const ground = surfaceIn(island, x, z, island.high);
    if (ground === null) return;
    const height = 1 + Math.floor(rand() * 3);
    const dir = island.high ? -1 : 1;
    for (let i = 1; i <= height; i += 1) set(x, ground + i * dir, z, 6, { silent: true });
  }

  // --- islands -------------------------------------------------------------------------------
  ISLANDS.forEach((plan, index) => {
    const island = shapeIsland(plan, index);
    if (!plan.high) {
      const trees = 2 + Math.floor(island.rand() * 3);
      for (let i = 0; i < trees; i += 1) growTree(island);
    } else {
      const spikes = 3 + Math.floor(island.rand() * 3);
      for (let i = 0; i < spikes; i += 1) crystalSpike(island);
    }
    if (island.rand() < 0.9) crystalSpike(island);
  });

  // --- spawn: on the heart island's top, with a little room to breathe -------------------------
  const heart = islands.find((i) => i.spawn);
  const spawnTop = surfaceIn(heart, heart.cx, heart.cz, false) ?? heart.cy + heart.ry;
  spawn = { x: heart.cx + 0.5, y: spawnTop + 1 + 0.02, z: heart.cz + 0.5 };

  // --- flip pads: one on the spawn island, one on its underside overhead -------------------------
  function addPad(x, z, high) {
    const y = surfaceAt(x, z, high);
    if (y === null) return;
    pads.push({ x, y: high ? y - 1 : y + 1, z, high });
  }
  addPad(heart.cx + 4, heart.cz + 2, false);
  const heartUp = islands.find((i) => i.id === 'heart-up');
  addPad(heartUp.cx - 3, heartUp.cz + 1, true);
  addPad(islands.find((i) => i.id === 'reed').cx + 2, islands.find((i) => i.id === 'reed').cz - 1, false);
  addPad(islands.find((i) => i.id === 'reed-up').cx - 2, islands.find((i) => i.id === 'reed-up').cz + 1, true);

  // --- sky-shards: three on low island tops, three hanging under high islands -------------------
  /** Hang one shard over (or under) a surface, nudged into open air if a tree grows around it. */
  function addShard(x, z, surface, high) {
    let y = surface + (high ? -1.55 : 1.55);
    for (let i = 0; i < 5 && isSolid(x, Math.floor(y), z); i += 1) y += high ? -1 : 1;
    shards.push({ id: shards.length, x: x + 0.5, y, z: z + 0.5, under: high, taken: false });
  }

  const shardPlan = [
    { island: 'heart', dx: 6, dz: -4, high: false },
    { island: 'ember', dx: -3, dz: 4, high: false },
    { island: 'lull', dx: 2, dz: 1, high: false },
    { island: 'heart-up', dx: 5, dz: 4, high: true },
    { island: 'hollow-up', dx: -4, dz: -2, high: true },
    { island: 'reed-up', dx: 2, dz: -3, high: true },
  ];
  for (const p of shardPlan) {
    const island = islands.find((i) => i.id === p.island);
    const x = island.cx + p.dx;
    const z = island.cz + p.dz;
    const surface = surfaceIn(island, x, z, p.high);
    if (surface === null) continue;
    addShard(x, z, surface, p.high);
  }
  // A planned spot can miss a bent rim: walk the isles once more and hang the shard over a
  // centre instead, so a seed is never one shard short of winnable.
  for (const island of islands) {
    if (shards.length >= WORLD.shardGoal) break;
    const surface = surfaceIn(island, island.cx, island.cz, island.high);
    const fallback = island.high ? island.cy - island.ry : island.cy + island.ry;
    addShard(island.cx, island.cz, surface ?? fallback, island.high);
  }

  /** Mark every chunk as dirty: the renderer's first build. */
  function markAllDirty() {
    for (const k of blocks.keys()) {
      const [x, y, z] = k.split(',').map(Number);
      dirty.add(chunkKey(Math.floor(x / CHUNK), Math.floor(y / CHUNK), Math.floor(z / CHUNK)));
    }
    for (const k of baseline.keys()) {
      const [x, y, z] = k.split(',').map(Number);
      dirty.add(chunkKey(Math.floor(x / CHUNK), Math.floor(y / CHUNK), Math.floor(z / CHUNK)));
    }
  }

  /** Blocks of one chunk, as { x, y, z, type } records (only the non-empty cells). */
  function chunkBlocks(cx, cy, cz) {
    const out = [];
    const x0 = cx * CHUNK;
    const y0 = cy * CHUNK;
    const z0 = cz * CHUNK;
    for (let x = x0; x < x0 + CHUNK; x += 1) {
      for (let y = y0; y < y0 + CHUNK; y += 1) {
        for (let z = z0; z < z0 + CHUNK; z += 1) {
          const type = blocks.get(key(x, y, z));
          if (type) out.push({ x, y, z, type });
        }
      }
    }
    return out;
  }

  /**
   * Walk the voxel grid from `origin` along `dir` (Amanatides & Woo). Returns the first solid
   * cell with the face normal, or null within `maxDist`.
   */
  function raycast(origin, dir, maxDist) {
    const ox = origin.x;
    const oy = origin.y;
    const oz = origin.z;
    let x = Math.floor(ox);
    let y = Math.floor(oy);
    let z = Math.floor(oz);
    const sx = dir.x > 0 ? 1 : -1;
    const sy = dir.y > 0 ? 1 : -1;
    const sz = dir.z > 0 ? 1 : -1;
    const dx = Math.abs(dir.x) < 1e-9 ? 1e9 : Math.abs(1 / dir.x);
    const dy = Math.abs(dir.y) < 1e-9 ? 1e9 : Math.abs(1 / dir.y);
    const dz = Math.abs(dir.z) < 1e-9 ? 1e9 : Math.abs(1 / dir.z);
    let tx = dx === 1e9 ? 1e9 : (sx > 0 ? (x + 1 - ox) : (ox - x)) * dx;
    let ty = dy === 1e9 ? 1e9 : (sy > 0 ? (y + 1 - oy) : (oy - y)) * dy;
    let tz = dz === 1e9 ? 1e9 : (sz > 0 ? (z + 1 - oz) : (oz - z)) * dz;
    let normal = { x: 0, y: 0, z: 0 };
    let distance = 0;
    for (let i = 0; i < 256; i += 1) {
      if (blocks.has(key(x, y, z))) return { x, y, z, type: blocks.get(key(x, y, z)), normal, distance };
      if (tx <= ty && tx <= tz) {
        x += sx;
        distance = tx;
        tx += dx;
        normal = { x: -sx, y: 0, z: 0 };
      } else if (ty <= tz) {
        y += sy;
        distance = ty;
        ty += dy;
        normal = { x: 0, y: -sy, z: 0 };
      } else {
        z += sz;
        distance = tz;
        tz += dz;
        normal = { x: 0, y: 0, z: -sz };
      }
      if (distance > maxDist) return null;
    }
    return null;
  }

  /** A rarer, brighter block helper for the renderer's hotbar icons: its display colour. */
  function colorOf(type) {
    return BLOCKS[type]?.color ?? 0xffffff;
  }

  // The world as it generated, kept so a restart puts every mined and placed block back.
  const baseline = new Map(blocks);

  /** Restore the generated world and put all six shards back. */
  function reset() {
    blocks.clear();
    for (const [k, v] of baseline) blocks.set(k, v);
    for (const shard of shards) shard.taken = false;
    markAllDirty();
  }

  /** Shards still out there, split by the face of the world they hang on. */
  function shardFaces() {
    let top = 0;
    let under = 0;
    for (const shard of shards) {
      if (shard.taken) continue;
      if (shard.under) under += 1;
      else top += 1;
    }
    return { top, under };
  }

  // The very first frame needs meshes too: without this the title screen is bare sky until the
  // first restart, because only reset() would mark chunks dirty.
  markAllDirty();

  return {
    seed,
    blocks,
    islands,
    pads,
    shards,
    spawn,
    dirty,
    kindCount: BLOCKS.length - 1,
    get,
    set,
    isSolid,
    has: isSolid,
    surfaceAt,
    chunkBlocks,
    raycast,
    colorOf,
    markAllDirty,
    markChunk,
    shardFaces,
    reset,
  };
}
