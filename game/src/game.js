// The rules of Skyfall Isles: walking, mining, building, collecting shards, the gravity clock and
// its pads, winning and falling out of the world. It owns the state the HUD and renderer read.
import { BLOCKS, HOTBAR, PLAYER, WORLD } from './config.js';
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
    game.padCooldown = 0;
    game.time = 0;
    game.score = 0;
    game.selected = 0;
    game.message = '';
    game.messageTime = 0;
    game.flash = 0;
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
    game.padCooldown = WORLD.padCooldown;
    game.flash = 1;
    game.score += 25;
    say(game.gravitySign < 0 ? 'Gravity flips up — you fall toward the clouds' : 'Gravity flips down — hold on', 2.6);
    hooks.onFlip?.(game.gravitySign, reason);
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
    const eye = player.eyeY !== undefined ? { x: player.pos.x, y: player.eyeY, z: player.pos.z } : player.pos;
    const hit = world.raycast(eye, cameraDir(), WORLD.reach);
    if (!hit) return false;
    if (!world.set(hit.x, hit.y, hit.z, 0)) return false;
    hooks.onBreak?.(hit.type);
    return true;
  }

  /** Put the selected block on the face under the crosshair, never inside the player. */
  function placeBlock() {
    const eye = { x: player.pos.x, y: player.eyeY, z: player.pos.z };
    const hit = world.raycast(eye, cameraDir(), WORLD.reach);
    if (!hit) return false;
    const x = hit.x + hit.normal.x;
    const y = hit.y + hit.normal.y;
    const z = hit.z + hit.normal.z;
    if (world.isSolid(x, y, z)) return false;
    if (containsBlock(x, y, z)) return false;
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
      if (dx * dx + dz * dz < 1.7 * 1.7 && Math.abs(dy) < 2.5) {
        flip('pad');
        return;
      }
    }
  }

  /** Advance the run by one fixed step. */
  function step(dt, actions = {}) {
    if (game.mode !== MODE.play) return;

    // Look: when the view is rolled upside down the mouse both turns and tilts the other way.
    const lookScale = 0.0022;
    const sign = game.gravitySign;
    player.yaw -= (actions.lookX ?? 0) * lookScale * sign;
    player.pitch -= (actions.lookY ?? 0) * lookScale * sign;
    player.pitch = Math.max(-1.45, Math.min(1.45, player.pitch));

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
    selectedType,
    say,
  };
}

// Colour lookup for HUD icons, kept beside the rules that use it.
export function blockDef(type) {
  return BLOCKS[type];
}
