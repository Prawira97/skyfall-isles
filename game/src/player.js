// The player: an axis-aligned body that walks, jumps and falls under whichever way gravity
// points right now. Collision sweeps the body a fraction of a block at a time and snaps it to
// the block faces it meets.
import { PLAYER } from './config.js';

const EPS = 1e-4;
const SLICE = 0.22;

export function createPlayer(world) {
  const player = {
    pos: { x: 0, y: 0, z: 0 },
    vel: { x: 0, y: 0, z: 0 },
    yaw: 0,
    pitch: 0,
    onGround: false,
    gravitySign: 1, // 1: gravity pulls down, -1: it pulls up
    eyeY: 0,
    lastJump: 0,
    coyote: 0, // seconds left in which a jump still counts after leaving a ledge
    jumpBuffer: 0, // seconds a jump press stays remembered while still falling
  };

  /** Put the player back on the spawn island, upright, still. */
  function respawn(spawn) {
    player.pos.x = spawn.x;
    player.pos.y = spawn.y + PLAYER.height / 2;
    player.pos.z = spawn.z;
    player.vel.x = 0;
    player.vel.y = 0;
    player.vel.z = 0;
    player.yaw = 0;
    player.pitch = -0.12;
    player.gravitySign = 1;
    player.onGround = false;
    player.coyote = 0;
    player.jumpBuffer = 0;
    // The eye follows the head, not the last step: a click on the very first frame must aim right.
    player.eyeY = player.pos.y - (PLAYER.height / 2 - PLAYER.eye);
  }
  respawn(world.spawn);

  /** Cells the body's box overlaps at (px, py, pz). */
  function cells(px, py, pz) {
    const hw = PLAYER.width / 2 - EPS;
    const hh = PLAYER.height / 2 - EPS;
    const x0 = Math.floor(px - hw + EPS);
    const x1 = Math.floor(px + hw - EPS);
    const y0 = Math.floor(py - hh + EPS);
    const y1 = Math.floor(py + hh - EPS);
    const z0 = Math.floor(pz - hw + EPS);
    const z1 = Math.floor(pz + hw - EPS);
    return { x0, x1, y0, y1, z0, z1 };
  }

  function collides(px, py, pz) {
    const c = cells(px, py, pz);
    for (let x = c.x0; x <= c.x1; x += 1) {
      for (let y = c.y0; y <= c.y1; y += 1) {
        for (let z = c.z0; z <= c.z1; z += 1) {
          if (world.isSolid(x, y, z)) return true;
        }
      }
    }
    return false;
  }

  /**
   * Move one axis by `amount` and stop against the first blocking face. Returns true when the
   * move was clipped (the player is resting against a block on that axis).
   */
  function moveAxis(axis, amount) {
    if (amount === 0) return false;
    const before = player.pos[axis];
    player.pos[axis] = before + amount;
    if (!collides(player.pos.x, player.pos.y, player.pos.z)) return false;
    const c = cells(player.pos.x, player.pos.y, player.pos.z);
    const hw = PLAYER.width / 2;
    const hh = PLAYER.height / 2;
    let snapped;
    if (axis === 'y') {
      snapped = amount < 0
        ? Math.max(...rangeY(c).map((y) => y + 1 + hh))
        : Math.min(...rangeY(c).map((y) => y - hh));
    } else if (axis === 'x') {
      snapped = amount < 0
        ? Math.max(...rangeX(c).map((x) => x + 1 + hw))
        : Math.min(...rangeX(c).map((x) => x - hw));
    } else {
      snapped = amount < 0
        ? Math.max(...rangeZ(c).map((z) => z + 1 + hw))
        : Math.min(...rangeZ(c).map((z) => z - hw));
    }
    player.pos[axis] = snapped;
    // Safety: if the snapped spot still overlaps (odd corners), fall back to where we stood.
    if (collides(player.pos.x, player.pos.y, player.pos.z)) player.pos[axis] = before;
    return true;
  }

  function rangeY(c) {
    const out = [];
    for (let y = c.y0; y <= c.y1; y += 1) {
      for (let x = c.x0; x <= c.x1; x += 1) {
        for (let z = c.z0; z <= c.z1; z += 1) if (world.isSolid(x, y, z)) out.push(y);
      }
    }
    return out.length > 0 ? out : [Math.floor(player.pos.y)];
  }
  function rangeX(c) {
    const out = [];
    for (let x = c.x0; x <= c.x1; x += 1) {
      for (let y = c.y0; y <= c.y1; y += 1) {
        for (let z = c.z0; z <= c.z1; z += 1) if (world.isSolid(x, y, z)) out.push(x);
      }
    }
    return out.length > 0 ? out : [Math.floor(player.pos.x)];
  }
  function rangeZ(c) {
    const out = [];
    for (let z = c.z0; z <= c.z1; z += 1) {
      for (let x = c.x0; x <= c.x1; x += 1) {
        for (let y = c.y0; y <= c.y1; y += 1) if (world.isSolid(x, y, z)) out.push(z);
      }
    }
    return out.length > 0 ? out : [Math.floor(player.pos.z)];
  }

  /** Turn gravity over: keep a little upward drift so the fall reads as a lift, not a snap. */
  function flipGravity(dir) {
    player.gravitySign = dir;
    player.vel.y = dir * 2.2;
    player.onGround = false;
  }

  /**
   * One fixed step. `wish` is { forward, strafe, jump, yaw } where forward/strafe are -1..1.
   * `sign` is +1 when gravity pulls down and -1 when it pulls up.
   */
  function step(dt, wish, sign, worldRef) {
    const forwardX = -Math.sin(wish.yaw);
    const forwardZ = -Math.cos(wish.yaw);
    const rightX = Math.cos(wish.yaw);
    const rightZ = -Math.sin(wish.yaw);
    let wx = forwardX * wish.forward + rightX * wish.strafe;
    let wz = forwardZ * wish.forward + rightZ * wish.strafe;
    const wl = Math.hypot(wx, wz);
    if (wl > 1e-6) {
      wx = (wx / wl) * PLAYER.speed;
      wz = (wz / wl) * PLAYER.speed;
    } else {
      wx = 0;
      wz = 0;
    }
    const blend = Math.min(1, PLAYER.accel * dt / PLAYER.speed);
    player.vel.x += (wx - player.vel.x) * blend;
    player.vel.z += (wz - player.vel.z) * blend;

    player.vel.y -= PLAYER.gravity * sign * dt;
    player.vel.y = Math.max(-PLAYER.terminal, Math.min(PLAYER.terminal, player.vel.y));

    // Jump: a press a moment before landing, or just after stepping off a ledge, still counts.
    if (wish.jump) player.jumpBuffer = PLAYER.jumpBuffer;
    player.jumpBuffer = Math.max(0, player.jumpBuffer - dt);
    player.coyote = player.onGround ? PLAYER.coyote : Math.max(0, player.coyote - dt);
    if (player.jumpBuffer > 0 && (player.onGround || player.coyote > 0)) {
      player.vel.y = PLAYER.jump * sign;
      player.onGround = false;
      player.coyote = 0;
      player.jumpBuffer = 0;
      player.lastJump = 0.12;
    }
    player.lastJump = Math.max(0, player.lastJump - dt);

    // Sweep in slices shorter than half a block so nothing tunnels through an island rim.
    let remaining = dt;
    while (remaining > 1e-6) {
      const slice = Math.min(remaining, 1 / 120);
      remaining -= slice;
      const dx = player.vel.x * slice;
      const dy = player.vel.y * slice;
      const dz = player.vel.z * slice;
      // Horizontal: try the whole slice at once when it is short enough.
      if (moveAxis('x', dx)) player.vel.x = 0;
      if (moveAxis('z', dz)) player.vel.z = 0;
      const hitY = moveAxis('y', dy);
      if (hitY) {
        player.onGround = sign > 0 ? dy < 0 : dy > 0;
        player.vel.y = 0;
      } else if (player.vel.y * sign > 0 && Math.abs(player.vel.y) < 0.4) {
        // Creeping away from the ground: no longer standing on it.
        player.onGround = false;
      }
    }

    // A block placed under the feet keeps the player standing even before the next fall step.
    // Every foot corner counts: the body can rest on a corner block while three others hang over air.
    if (!player.onGround) {
      const hh = PLAYER.height / 2;
      const c = cells(player.pos.x, player.pos.y, player.pos.z);
      const level = sign > 0 ? Math.floor(player.pos.y - hh - 0.02) : Math.floor(player.pos.y + hh + 0.02);
      if (
        worldRef.isSolid(c.x0, level, c.z0) ||
        worldRef.isSolid(c.x1, level, c.z0) ||
        worldRef.isSolid(c.x0, level, c.z1) ||
        worldRef.isSolid(c.x1, level, c.z1)
      ) {
        player.onGround = true;
      }
    }

    // The eye sits at the head's end of the body: whichever way is up.
    player.eyeY = player.pos.y - sign * (PLAYER.height / 2 - PLAYER.eye);
    player.yaw = wish.yaw;
  }

  function containsBlock(x, y, z) {
    const c = cells(player.pos.x, player.pos.y, player.pos.z);
    return x >= c.x0 && x <= c.x1 && y >= c.y0 && y <= c.y1 && z >= c.z0 && z <= c.z1;
  }

  function eye() {
    return { x: player.pos.x, y: player.eyeY, z: player.pos.z };
  }

  return { player, respawn, step, flipGravity, containsBlock, eye, collides };
}
