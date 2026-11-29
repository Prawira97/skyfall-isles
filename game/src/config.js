// Every tunable number and colour in one place: block types, world size, player physics,
// gravity-flip timing and the shard goal. No behaviour lives here.
export const STEP = 1 / 60;
export const CHUNK = 16;

// Blocks in the hotbar order: 1 grass, 2 dirt, 3 stone, 4 skywood, 5 cloud, 6 crystal.
export const BLOCKS = [
  null,
  { id: 1, key: 'grass', name: 'Grass', color: 0x6aa63f, top: 0x74b347, side: 0x588c36 },
  { id: 2, key: 'dirt', name: 'Dirt', color: 0x7a5236, top: 0x855b3c, side: 0x6a472e },
  { id: 3, key: 'stone', name: 'Stone', color: 0x79808f, top: 0x848b9a, side: 0x6b7281 },
  { id: 4, key: 'skywood', name: 'Skywood', color: 0x9a6a41, top: 0xa8794c, side: 0x845936 },
  { id: 5, key: 'cloud', name: 'Cloud', color: 0xdfe9f6, top: 0xeef5ff, side: 0xcfdcee },
  { id: 6, key: 'crystal', name: 'Crystal', color: 0x4cc9bb, top: 0x74e5d8, side: 0x38b0a6 },
];
export const HOTBAR = [1, 2, 3, 4, 5, 6];

export const WORLD = {
  seedDefault: 1337,
  voidLow: -62,
  voidHigh: 78,
  reach: 6.5,
  flipSeconds: 40,
  // How long before the turn the HUD warns and a tick sounds, so nobody is caught mid-build.
  flipWarn: 6,
  padCooldown: 1.6,
  padRadius: 1.7,
  padVertical: 2.5,
  shardGoal: 6,
  shardRadius: 1.35,
};

// Mouse look: radians of turn per pixel of mouse movement, how far the head can tilt, and the most
// pixels one frame may act on — a pointer-lock re-acquire can hand the browser one enormous jump.
export const LOOK = {
  sensitivity: 0.0022,
  maxPitch: 1.45,
  maxStep: 90,
};

export const PLAYER = {
  width: 0.6,
  height: 1.72,
  eye: 0.62,
  speed: 5.4,
  accel: 34,
  gravity: 27,
  jump: 9.4,
  terminal: 30,
  spawnClear: 3.2,
  // Grace on the edge of a ledge, and a press that lands just before touching down:
  // the two small mercies that make jumping feel right instead of merely working.
  coyote: 0.1,
  jumpBuffer: 0.12,
};

export const COLORS = {
  skyTop: 0x2b3d6b,
  skyHorizon: 0x9fc4e8,
  skyLow: 0xf3c9a5,
  fog: 0xa9c3de,
  sun: 0xfff2d0,
  shard: 0xffd86b,
  shardGlow: 0xffbe3c,
  pad: 0x53f0c8,
  void: 0x0d1322,
  select: 0xffffff,
};
