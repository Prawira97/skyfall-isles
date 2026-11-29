// The scenes behind ?shot=start|play|twist|end. Each one builds a fresh world from the seed, plays
// the real rules forward by hand (mine, build, collect, flip) and leaves the game in the state the
// screenshot should show, so every capture is a genuine render of the game.
import { HOTBAR, PLAYER, WORLD } from './config.js';
import { MODE } from './game.js';

/** Which hotbar slot holds `type`. */
function slotOf(type) {
  return Math.max(0, HOTBAR.indexOf(type));
}

/** Aim the player at a world point, yaw and pitch together. */
function aimAt(player, x, z, y = null) {
  player.yaw = Math.atan2(-(x - player.pos.x), -(z - player.pos.z));
  if (y !== null) {
    const flat = Math.hypot(x - player.pos.x, z - player.pos.z);
    player.pitch = Math.max(-1.4, Math.min(1.4, Math.atan2(y - player.eyeY, flat)));
  }
}

/**
 * A column of `island` with room to stand and a clear view `dir` outward: four cells of headroom
 * on the standing side and five cells of air at eye level ahead. Returns the best-scoring column.
 */
function findSpot(world, island, high, dir, near = null, avoid = []) {
  let best = null;
  const eyeOffset = high ? -2 : 2;
  for (const col of island.columns) {
    const top = high ? col.bottom : col.top;
    let clear = true;
    for (let i = 1; i <= 4; i += 1) {
      if (world.isSolid(col.x, top + (high ? -i : i), col.z)) {
        clear = false;
        break;
      }
    }
    if (!clear) continue;
    // Open air all round the lens, not just ahead: no canopy or mound crowding the frame.
    let crowded = false;
    for (let dx = -3; dx <= 3 && !crowded; dx += 1) {
      for (let dz = -3; dz <= 3; dz += 1) {
        if (dx * dx + dz * dz > 9) continue;
        if (world.isSolid(col.x + dx, top + eyeOffset, col.z + dz)) {
          crowded = true;
          break;
        }
      }
    }
    if (crowded) continue;
    let ahead = 0;
    for (let d = 1; d <= 6; d += 1) {
      const x = Math.round(col.x + dir.x * d);
      const z = Math.round(col.z + dir.z * d);
      if (!world.isSolid(x, top + eyeOffset, z)) ahead += 1;
    }
    if (ahead < 5) continue;
    const edge = Math.hypot((col.x - island.cx) / island.rx, (col.z - island.cz) / island.rz);
    const nearPenalty = near ? Math.hypot(col.x - near.x, col.z - near.z) * 2.2 : 0;
    // Standing inside a shard puts its octahedron across the whole lens: keep a polite distance.
    const onShard = avoid.some((p) => Math.hypot(col.x + 0.5 - p.x, col.z + 0.5 - p.z) < 6);
    const score = ahead * 8 + (high ? -top : top) * 0.25 - Math.abs(edge - 0.62) * 5 - nearPenalty - (onShard ? 80 : 0);
    if (!best || score > best.score) best = { x: col.x, z: col.z, top, score };
  }
  const fallback = island.columns[0] ?? { x: island.cx, z: island.cz, top: island.cy };
  return best ?? { x: fallback.x, z: fallback.z, top: fallback.top, fallback: true };
}

/** Put the player on a surface: `high` means hanging under a block, feet-up. */
function standOn(game, player, world, x, z, high) {
  const surface = world.surfaceAt(x, z, high);
  if (surface === null) return false;
  player.gravitySign = game.gravitySign;
  player.pos.x = x + 0.5;
  player.pos.z = z + 0.5;
  player.pos.y = high ? surface - PLAYER.height / 2 - 0.02 : surface + 1 + PLAYER.height / 2 + 0.02;
  player.vel.x = 0;
  player.vel.y = 0;
  player.vel.z = 0;
  player.onGround = true;
  player.eyeY = player.pos.y - game.gravitySign * (PLAYER.height / 2 - PLAYER.eye);
  return true;
}

/**
 * A skywood deck hung under the rim of a high island, seven by five, with crystal lamps on its
 * outer edge: the kind of thing a player builds once gravity turns over.
 */
function buildDeck(world, island, dir) {
  const perp = { x: -dir.z, z: dir.x };
  let anchor = null;
  for (const col of island.columns) {
    const edge = Math.hypot((col.x - island.cx) / island.rx, (col.z - island.cz) / island.rz);
    if (edge < 0.42 || edge > 0.6) continue;
    const proj = (col.x - island.cx) * dir.x + (col.z - island.cz) * dir.z;
    if (proj <= 0) continue;
    if (!anchor || col.bottom < anchor.bottom) anchor = col;
  }
  if (!anchor) return null;
  const deckY = anchor.bottom - 1;
  for (let a = -3; a <= 3; a += 1) {
    for (let b = -2; b <= 2; b += 1) {
      const x = Math.round(anchor.x + perp.x * a + dir.x * b);
      const z = Math.round(anchor.z + perp.z * a + dir.z * b);
      if (world.isSolid(x, deckY, z)) continue;
      world.set(x, deckY, z, 4);
    }
  }
  for (const a of [-3, 3]) {
    const x = Math.round(anchor.x + perp.x * a + dir.x * 3);
    const z = Math.round(anchor.z + perp.z * a + dir.z * 3);
    world.set(x, deckY - 1, z, 6);
  }
  world.set(Math.round(anchor.x + dir.x * 3), deckY - 1, Math.round(anchor.z + dir.z * 3), 6);
  return { x: anchor.x, z: anchor.z, y: deckY };
}

/**
 * Stage `name` (start, play, twist or end) on the game API and return it. Unknown names fall back
 * to start. All positions come from the seed, so the same query always paints the same frame.
 */
export function stageShot(name, api) {
  const game = api.game;
  const player = api.player;
  const world = game.world;
  api.restart();
  const heart = world.islands.find((i) => i.spawn);
  const heartUp = world.islands.find((i) => i.id === 'heart-up');

  if (name === 'play' || name === 'twist' || name === 'end') {
    game.mode = MODE.play;
    game.time = 103 + Math.floor(world.seed % 60);
    game.selected = slotOf(1);

    if (name === 'twist') {
      // Mid-flip: gravity pulls up and the player is drifting toward the underside of the high
      // island over spawn, where a deck and three crystal lamps are already built.
      game.gravitySign = -1;
      game.flipTimer = 21;
      game.flipCount = 1;
      game.warning = false;
      game.shards = 3;
      world.shards.slice(0, 3).forEach((s) => { s.taken = true; });
      game.selected = slotOf(4);
      game.score = 985;
      const dir = { x: Math.cos(0.9), z: Math.sin(0.9) };
      const deck = buildDeck(world, heartUp, dir);
      const bottom = heartUp.cy - heartUp.ry;
      player.gravitySign = -1;
      player.pos.x = heartUp.cx + dir.x * 24 + 0.5;
      player.pos.z = heartUp.cz + dir.z * 24 + 0.5;
      player.pos.y = bottom - 3.1;
      player.vel.x = 0;
      player.vel.y = 0;
      player.vel.z = 0;
      player.onGround = false;
      player.eyeY = player.pos.y + 0.24;
      aimAt(player, heartUp.cx, heartUp.cz, bottom + 4);
      game.message = 'Gravity up — building on the underside';
      game.messageTime = 3;
      game.flash = 0.35;
      return api;
    }

    // Upright on the spawn isle: the third shard hangs just ahead, and past it the low isle of
    // Ember with its underside twin above it. One frame holds the shard, the near rim, the far
    // isle and the far side of the world.
    world.shards[1].taken = true;
    world.shards[2].taken = true;
    const shard = world.shards[0];
    const far = { x: 30, z: -18 };
    const toFar = { x: far.x - shard.x, z: far.z - shard.z };
    const farLen = Math.hypot(toFar.x, toFar.z) || 1;
    const dir = { x: toFar.x / farLen, z: toFar.z / farLen };
    const spot = findSpot(world, heart, false, dir, { x: shard.x - dir.x * 7, z: shard.z - dir.z * 7 });
    standOn(game, player, world, spot.x, spot.z, false);
    // Aim at the shard, then lift and turn a touch: the shard sits right of the crosshair in the
    // lower third, the high isle's underside fills the top, the far isle rests on the horizon.
    aimAt(player, shard.x, shard.z, shard.y + 0.4);
    player.pitch = Math.min(1.35, player.pitch + 0.22);
    player.yaw -= 0.1;
    game.flipTimer = 27;
    game.warning = false;
    game.shards = 2;
    game.score = 540;
    game.message = '';
    game.messageTime = 0;

    if (name === 'end') {
      game.shards = WORLD.shardGoal;
      world.shards.forEach((s) => { s.taken = true; });
      game.score = 2140;
      game.flipCount = 4;
      game.mode = MODE.won;
      game.wonAt = game.time;
      game.messageTime = 0;
      game.time = 214;
    }
    return api;
  }

  // Title: from a clear spot on the spawn island, out across the isles beyond it.
  game.mode = MODE.title;
  const dir = { x: 0.8, y: 0, z: -0.6 };
  const near = { x: heart.cx + dir.x * 6, z: heart.cz + dir.z * 6 };
  const spot = findSpot(world, heart, false, dir, near, world.shards);
  standOn(game, player, world, spot.x, spot.z, false);
  aimAt(player, spot.x + dir.x * 12, spot.z + dir.z * 12);
  player.pitch = 0.18;
  game.time = 0;
  return api;
}
