// Seeded randomness: a tiny PRNG plus 2D value noise with smooth interpolation, so the same
// seed always grows the same islands and the screenshots stay reproducible.

/** Mulberry32-style generator: same seed, same sequence of numbers in [0, 1). */
export function createRandom(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A stable [0, 1) hash for integer lattice points and a salt, independent of call order. */
export function hash2(seed, x, z, salt = 0) {
  let h = (seed ^ Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(salt | 0, 2246822519)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const smooth = (t) => t * t * (3 - 2 * t);

/** Smooth 2D value noise in [0, 1) over the lattice, `scale` cells apart. */
export function noise2(seed, x, z, scale = 8, salt = 0) {
  const fx = x / scale;
  const fz = z / scale;
  const x0 = Math.floor(fx);
  const z0 = Math.floor(fz);
  const tx = smooth(fx - x0);
  const tz = smooth(fz - z0);
  const a = hash2(seed, x0, z0, salt);
  const b = hash2(seed, x0 + 1, z0, salt);
  const c = hash2(seed, x0, z0 + 1, salt);
  const d = hash2(seed, x0 + 1, z0 + 1, salt);
  return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
}

/**
 * Two octaves of `noise2` in [0, 1): the broad shape plus a finer wobble, which is all an
 * island rim needs. Kept here so world.js stays about blocks, not about noise.
 */
export function fbm2(seed, x, z, scale = 8, salt = 0, persistence = 0.5) {
  const broad = noise2(seed, x, z, scale, salt);
  const fine = noise2(seed, x, z, Math.max(1, scale / 3), salt + 1);
  const value = broad + (fine - 0.5) * persistence;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/** Integer hash for face colour jitter, in [-1, 1]. */
export function jitter(seed, x, y, z, salt = 0) {
  return hash2(seed, (x * 73856093) ^ (y * 19349663) ^ (z * 83492791), salt, 7) * 2 - 1;
}
