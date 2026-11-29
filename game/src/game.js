// The rules of Skyfall Isles: walking, mining, building, collecting shards, the gravity clock and
// its pads, winning and falling out of the world. It owns the state the HUD and renderer read.
import { BLOCKS, HOTBAR, LOOK, WORLD } from './config.js';
import { createPlayer } from './player.js';

export const MODE = { title: 'title', play: 'play', paused: 'paused', won: 'won', lost: 'lost' };

export function createGame(world, hooks = {}) {
  const { player, respawn, step: stepPlayer, flipGravity, containsBlock } = createPlayer(world);

  const game = {
    world,
    playerState: player,
    mode: MODE.title,
    gravitySign: 1,
    shards: 0,
    flipTimer: WORLD.flipSeconds,
    flipCount: 0,
    warning: false,
    padCooldown: 0,
    time: 0,
    score: 0,
    selected: 0,
    message: '',
    messageTime: 0,
    flash: 0,
    wonAt: 0,
    lostAt: 0,
    seed: world.seed,
  };

  const selectedType = () => HOTBAR[game.selected];

  function say(text, seconds = 2.2) {
    game.message = text;
    game.messageTime = seconds;
  }

  /** Start a fresh run on the same seed: blocks back as they grew, shards back in the sky. */
  function restart() {
    world.reset();
    game.shards = 0;
    game.gravitySign = 1;
    game.flipTimer = WORLD.flipSeconds;
    game.flipCount = 0;
    game.warning = false;
    game.padCooldown = 0;
    game.time = 0;
    game.score = 0;
    game.selected = 0;
    game.message = '';
    game.messageTime = 0;
    game.flash = 0;
    game.wonAt = 0;
    game.lostAt = 0;
    game.mode = MODE.play;
    respawn(world.spawn);
    hooks.onRestart?.();
  }

  /** Leave the title screen and begin playing. */
  function start() {
    if (game.mode === MODE.play) return;
    restart();
    say('Find all six sky-shards', 3.2);
  }

  /** Flip gravity now, by timer or by pad. */
  function flip(reason = 'clock') {
    game.gravitySign *= -1;
    flipGravity(game.gravitySign);
    game.flipTimer = WORLD.flipSeconds;
    game.flipCount += 1;
    game.warning = false;
    game.padCooldown = WORLD.padCooldown;
    game.flash = 1;
    game.score += 25;
    say(game.gravitySign < 0 ? 'Gravity flips up — you fall toward the clouds' : 'Gravity flips down — hold on', 2.6);
    hooks.onFlip?.(game.gravitySign, reason);
  }

  /** Where the player's eyes are: the ray for mining and placing starts here. */
  function eyePoint() {
    return { x: player.pos.x, y: player.eyeY, z: player.pos.z };
  }

  function cameraDir() {
    const { yaw, pitch } = player;
    return {
      x: -Math.sin(yaw) * Math.cos(pitch),
      y: Math.sin(pitch),
      z: -Math.cos(yaw) * Math.cos(pitch),
    };
  }

  /** Mine the block under the crosshair, if it is within reach. */
  function breakBlock() {
    const hit = world.raycast(eyePoint(), cameraDir(), WORLD.reach);
    if (!hit) return false;
    if (!world.set(hit.x, hit.y, hit.z, 0)) return false;
    hooks.onBreak?.(hit.type);
    return true;
  }

  /** True when a shard still floats in this cell and a block there would wall it off. */
  function guardsShard(x, y, z) {
    for (const shard of world.shards) {
      if (shard.taken) continue;
      if (Math.floor(shard.x) === x && Math.floor(shard.y) === y && Math.floor(shard.z) === z) return true;
    }
    return false;
  }

  /** Put the selected block on the face under the crosshair, never inside the player. */
  function placeBlock() {
    const hit = world.raycast(eyePoint(), cameraDir(), WORLD.reach);
    if (!hit) return false;
    const x = hit.x + hit.normal.x;
    const y = hit.y + hit.normal.y;
    const z = hit.z + hit.normal.z;
    if (world.isSolid(x, y, z)) return false;
    if (containsBlock(x, y, z)) return false;
    if (guardsShard(x, y, z)) {
      say('A sky-shard hangs there', 1.4);
      return false;
    }
    if (!world.set(x, y, z, selectedType())) return false;
    hooks.onPlace?.(selectedType());
    return true;
  }

  /** Collect a shard once the body is close enough. */
  function checkShards() {
    for (const shard of world.shards) {
      if (shard.taken) continue;
      const dx = shard.x - player.pos.x;
      const dy = shard.y - player.pos.y;
      const dz = shard.z - player.pos.z;
      if (dx * dx + dy * dy + dz * dz > WORLD.shardRadius * WORLD.shardRadius) continue;
      shard.taken = true;
      game.shards += 1;
      game.score += 250;
      hooks.onCollect?.(game.shards);
      if (game.shards >= WORLD.shardGoal) {
        game.mode = MODE.won;
        game.wonAt = game.time;
        // Time still counts: a quick run scores more.
        game.score += Math.max(0, Math.floor((420 - game.time) * 4));
        hooks.onWin?.(game.score);
      } else {
        say(`Sky-shard ${game.shards} of ${WORLD.shardGoal}`, 2.4);
      }
      break;
    }
  }

  function checkPads() {
    if (game.padCooldown > 0) return;
    for (const pad of world.pads) {
      const dx = pad.x + 0.5 - player.pos.x;
      const dy = pad.y + (pad.high ? 0.4 : -0.4) - player.pos.y;
      const dz = pad.z + 0.5 - player.pos.z;
      if (dx * dx + dz * dz < WORLD.padRadius * WORLD.padRadius && Math.abs(dy) < WORLD.padVertical) {
        flip('pad');
        return;
      }
    }
  }

  /** Advance the run by one fixed step. */
  function step(dt, actions = {}) {
    if (game.mode !== MODE.play) return;

    // Look: when the view is rolled upside down the mouse both turns and tilts the other way.
    // Each axis is capped per frame: a lock that re-acquires, or a remote session, can deliver one
    // jump of several hundred pixels, and the head should never snap round because of it.
    const lookScale = LOOK.sensitivity * game.gravitySign;
    const clampStep = (value) => Math.max(-LOOK.maxStep, Math.min(LOOK.maxStep, value));
    player.yaw -= clampStep(actions.lookX ?? 0) * lookScale;
    player.pitch -= clampStep(actions.lookY ?? 0) * lookScale;
    player.pitch = Math.max(-LOOK.maxPitch, Math.min(LOOK.maxPitch, player.pitch));

    if (actions.slot !== undefined && actions.slot >= 0) game.selected = actions.slot;
    if (actions.place) placeBlock();
    if (actions.break) breakBlock();

    stepPlayer(dt, {
      forward: actions.forward ?? 0,
      strafe: actions.strafe ?? 0,
      jump: Boolean(actions.jump),
      yaw: player.yaw,
    }, game.gravitySign, world);

    game.time += dt;
    game.messageTime = Math.max(0, game.messageTime - dt);
    game.flash = Math.max(0, game.flash - dt * 2.4);
    game.padCooldown = Math.max(0, game.padCooldown - dt);
    game.flipTimer -= dt;
    // One warning per turn, a few seconds out: enough time to stop building or find a pad.
    if (!game.warning && game.flipTimer <= WORLD.flipWarn && game.flipTimer > 0) {
      game.warning = true;
      say(game.gravitySign > 0 ? 'Gravity is about to turn up' : 'Gravity is about to turn down', 1.8);
      hooks.onWarn?.(game.gravitySign);
    }
    if (game.flipTimer <= 0) flip('clock');

    checkShards();
    if (game.mode !== MODE.play) return;
    checkPads();
    if (game.mode !== MODE.play) return;

    if (player.pos.y < WORLD.voidLow || player.pos.y > WORLD.voidHigh) {
      game.mode = MODE.lost;
      game.lostAt = game.time;
      hooks.onLose?.(game.gravitySign < 0 ? 'up' : 'down');
    }
  }

  function altitude() {
    return Math.round(player.pos.y);
  }

  /** Shards left on the tops and under the high isles, for the HUD's running split. */
  function shardFaces() {
    return world.shardFaces();
  }
  // The HUD reads the state object, so the one derived number it needs hangs off it too.
  game.shardFaces = shardFaces;

  return {
    game,
    player,
    start,
    restart,
    step,
    flip,
    breakBlock,
    placeBlock,
    cameraDir,
    altitude,
    shardFaces,
    selectedType,
    say,
  };
}

// Colour lookup for HUD icons, kept beside the rules that use it.
export function blockDef(type) {
  return BLOCKS[type];
}
