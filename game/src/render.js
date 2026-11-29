// The renderer: a Three.js scene that turns the world's blocks into chunk meshes (only the faces
// you can see), paints the sky, shards and flip-pads, and places the camera at the player's eye.
// It reads game state and never changes it.
import { BLOCKS, COLORS, WORLD } from './config.js';
import { createRandom, jitter } from './random.js';

// Three.js ships as a minified UMD build in game/vendor/, loaded by index.html before this module.
const THREE = window.THREE;

const FACES = [
  { dir: [1, 0, 0], shade: 0.8, corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], uv: [[0, 0], [0, 1], [1, 1], [1, 0]] },
  { dir: [-1, 0, 0], shade: 0.78, corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { dir: [0, 1, 0], shade: 1.0, corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], uv: [[0, 1], [1, 1], [1, 0], [0, 0]] },
  { dir: [0, -1, 0], shade: 0.52, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { dir: [0, 0, 1], shade: 0.7, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { dir: [0, 0, -1], shade: 0.68, corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] },
];

/** A 32x32 grain tile, generated in code: cheap texture that keeps big faces from reading flat. */
function grainTexture() {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i += 1) {
    const n = 222 + Math.floor(Math.random() * 28);
    const v = Math.random() < 0.08 ? n - 22 : n;
    image.data[i * 4] = v;
    image.data[i * 4 + 1] = v;
    image.data[i * 4 + 2] = v;
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  return texture;
}

/** How enclosed a face corner is by blocks beside and behind it: 1 open, down to 0.55 buried. */
function cornerOcclusion(world, block, face, corner) {
  const axis = face.dir[0] !== 0 ? 0 : face.dir[1] !== 0 ? 1 : 2;
  const tangents = [0, 1, 2].filter((a) => a !== axis);
  const base = [block.x + face.dir[0], block.y + face.dir[1], block.z + face.dir[2]];
  const origin = [block.x, block.y, block.z];
  const side = (a) => (corner[a] - origin[a] > 0.5 ? 1 : -1);
  const u = tangents[0];
  const v = tangents[1];
  const su = side(u);
  const sv = side(v);
  const at = (du, dv) => {
    const p = base.slice();
    if (du) p[u] += du;
    if (dv) p[v] += dv;
    return world.isSolid(p[0], p[1], p[2]) ? 1 : 0;
  };
  let count = at(su, 0) + at(0, sv);
  if (count === 2) count = 3;
  else count += at(su, sv);
  return 1 - count * 0.15;
}

/** Mesh the blocks of one chunk, skipping faces that a neighbour hides. */
function buildChunkGeometry(world, cx, cy, cz, seed) {
  const solid = { pos: [], norm: [], color: [], uv: [], index: [] };
  const glow = { pos: [], norm: [], color: [], uv: [], index: [] };
  const blocks = world.chunkBlocks(cx, cy, cz);
  const color = new THREE.Color();
  for (const block of blocks) {
    const def = BLOCKS[block.type];
    if (!def) continue;
    const target = block.type === 6 ? glow : solid;
    const tint = 1 + jitter(seed, block.x, block.y, block.z, block.type) * 0.045;
    for (const face of FACES) {
      const nx = block.x + face.dir[0];
      const ny = block.y + face.dir[1];
      const nz = block.z + face.dir[2];
      if (world.isSolid(nx, ny, nz)) continue;
      const base = face.dir[1] > 0 ? def.top : def.side ?? def.color;
      color.setHex(base).convertSRGBToLinear();
      color.multiplyScalar(face.shade * tint);
      const start = target.pos.length / 3;
      for (let i = 0; i < 4; i += 1) {
        const c = face.corners[i];
        target.pos.push(block.x + c[0], block.y + c[1], block.z + c[2]);
        target.norm.push(face.dir[0], face.dir[1], face.dir[2]);
        // Corners that tuck into a corner get darker: cheap ambient occlusion, lots of depth.
        const ao = cornerOcclusion(world, block, face, c);
        target.color.push(color.r * ao, color.g * ao, color.b * ao);
        target.uv.push(face.uv[i][0], face.uv[i][1]);
      }
      target.index.push(start, start + 1, start + 2, start, start + 2, start + 3);
    }
  }
  return { solid, glow };
}

function geometryFrom(data) {
  if (data.pos.length === 0) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(data.norm, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(data.color, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(data.uv, 2));
  geometry.setIndex(data.index);
  geometry.computeBoundingSphere();
  return geometry;
}

/** A soft round sprite, drawn to a canvas: glow for shards and pads, fluff for far clouds. */
function softSprite(inner, outer, softness = 0.45) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * softness * 0.2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, inner);
  grad.addColorStop(0.5, outer);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

export function createRenderer(canvas, world, seed) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(new THREE.Color(COLORS.fog).convertSRGBToLinear(), 55, 210);

  const camera = new THREE.PerspectiveCamera(76, window.innerWidth / window.innerHeight, 0.05, 700);
  camera.rotation.order = 'YXZ';

  // --- sky dome: a fixed gradient, deep blue overhead falling to warm haze at the rim ---------
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(520, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        top: { value: new THREE.Color(COLORS.skyTop) },
        horizon: { value: new THREE.Color(COLORS.skyHorizon) },
        low: { value: new THREE.Color(COLORS.skyLow) },
      },
      vertexShader: 'varying vec3 vPos; void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader:
        'uniform vec3 top; uniform vec3 horizon; uniform vec3 low; varying vec3 vPos;' +
        'void main() { float h = normalize(vPos).y;' +
        ' vec3 c = h > 0.0 ? mix(horizon, top, pow(h, 0.62)) : mix(horizon, low, pow(-h, 0.5));' +
        ' gl_FragColor = vec4(c, 1.0); }',
    }),
  );
  sky.renderOrder = -10;
  scene.add(sky);

  const sunTexture = softSprite('rgba(255,250,228,1)', 'rgba(255,224,150,0.5)', 0.7);
  const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTexture, depthWrite: false, transparent: true, fog: false }));
  sun.scale.set(120, 120, 1);
  sun.position.set(-150, 155, -300);
  scene.add(sun);

  // --- lights: a warm sun, cool bounce from below, and a soft fill so undersides stay readable
  const hemi = new THREE.HemisphereLight(0xdcecff, 0x4a3f60, 0.42);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffeccb, 0.62);
  key.position.set(-0.8, 0.72, -0.42);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x9fd0ff, 0.16);
  fill.position.set(0.4, -0.8, 0.3);
  scene.add(fill);

  // --- block materials and chunk meshes --------------------------------------------------------
  const grain = grainTexture();
  const blockMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, map: grain });
  const glowMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, map: grain, emissive: 0x124a45, emissiveIntensity: 0.6 });
  const chunks = new Map();

  function clearChunk(keyName) {
    const entry = chunks.get(keyName);
    if (!entry) return;
    for (const mesh of [entry.solid, entry.glow]) {
      if (!mesh) continue;
      scene.remove(mesh);
      mesh.geometry.dispose();
    }
    chunks.delete(keyName);
  }

  function rebuildChunk(keyName) {
    const [cx, cy, cz] = keyName.split(',').map(Number);
    clearChunk(keyName);
    const data = buildChunkGeometry(world, cx, cy, cz, seed);
    const solidGeo = geometryFrom(data.solid);
    const glowGeo = geometryFrom(data.glow);
    if (!solidGeo && !glowGeo) return;
    const entry = { solid: null, glow: null };
    if (solidGeo) {
      entry.solid = new THREE.Mesh(solidGeo, blockMaterial);
      entry.solid.frustumCulled = true;
      scene.add(entry.solid);
    }
    if (glowGeo) {
      entry.glow = new THREE.Mesh(glowGeo, glowMaterial);
      scene.add(entry.glow);
    }
    chunks.set(keyName, entry);
  }

  /** Rebuild up to `budget` dirty chunks; all of them when budget is Infinity. */
  function rebuild(budget = 2) {
    let built = 0;
    for (const keyName of world.dirty) {
      rebuildChunk(keyName);
      world.dirty.delete(keyName);
      built += 1;
      if (built >= budget) break;
    }
    return built;
  }

  // --- shards: a turning octahedron with a halo sprite ---------------------------------------
  const shardGroup = new THREE.Group();
  scene.add(shardGroup);
  const shardCore = new THREE.OctahedronGeometry(0.62, 0);
  // A gentle emissive keeps the gold readable: a strong one plus the additive halo clips to white.
  const shardMat = new THREE.MeshLambertMaterial({ color: COLORS.shard, emissive: 0xb8791f, emissiveIntensity: 0.45 });
  const haloTexture = softSprite('rgba(255,232,160,1)', 'rgba(255,185,60,0.55)', 0.35);
  const shardNodes = world.shards.map((shard) => {
    const group = new THREE.Group();
    group.position.set(shard.x, shard.y, shard.z);
    const core = new THREE.Mesh(shardCore, shardMat);
    group.add(core);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    halo.scale.set(1.9, 1.9, 1);
    group.add(halo);
    shardGroup.add(group);
    return { shard, group, core, halo };
  });

  // --- flip pads: a pulsing ring with a beam, on either face of their island ------------------
  const padGroup = new THREE.Group();
  scene.add(padGroup);
  const padTexture = softSprite('rgba(190,255,247,0.95)', 'rgba(83,240,200,0.45)', 0.2);
  const padNodes = world.pads.map((pad) => {
    const group = new THREE.Group();
    group.position.set(pad.x + 0.5, pad.y + (pad.high ? 0.02 : -0.02), pad.z + 0.5);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 0.95, 28),
      new THREE.MeshBasicMaterial({ color: COLORS.pad, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, fog: false }),
    );
    ring.rotation.x = pad.high ? Math.PI / 2 : -Math.PI / 2;
    group.add(ring);
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(0.62, 24),
      new THREE.MeshBasicMaterial({ color: COLORS.pad, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false, fog: false }),
    );
    disc.rotation.x = ring.rotation.x;
    group.add(disc);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: padTexture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    glow.scale.set(3.4, 3.4, 1);
    group.add(glow);
    padGroup.add(group);
    return { pad, group, ring, disc, glow };
  });

  // --- far clouds and floating motes ----------------------------------------------------------
  // Decor is seeded too: ?seed=7 must paint the same sky every time, for screenshots and replays.
  const decor = createRandom((seed ^ 0x9e3779b9) >>> 0);
  const cloudTexture = softSprite('rgba(255,255,255,0.85)', 'rgba(226,239,255,0.45)', 0.5);
  const clouds = new THREE.Group();
  scene.add(clouds);
  for (let i = 0; i < 16; i += 1) {
    // Soft and far: fading them into the sky keeps the horizon clean instead of a white blot.
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTexture, transparent: true, opacity: 0.07 + decor() * 0.1, depthWrite: false, fog: true }));
    const angle = decor() * Math.PI * 2;
    const radius = 150 + decor() * 140;
    sprite.position.set(Math.cos(angle) * radius, -50 + decor() * 160, Math.sin(angle) * radius);
    const s = 40 + decor() * 60;
    sprite.scale.set(s, s * 0.44, 1);
    sprite.userData.drift = 0.4 + decor();
    clouds.add(sprite);
  }

  const moteCount = 320;
  const motePositions = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i += 1) {
    motePositions[i * 3] = (decor() - 0.5) * 130;
    motePositions[i * 3 + 1] = -30 + decor() * 90;
    motePositions[i * 3 + 2] = (decor() - 0.5) * 130;
  }
  const moteGeometry = new THREE.BufferGeometry();
  moteGeometry.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const motes = new THREE.Points(
    moteGeometry,
    new THREE.PointsMaterial({ color: 0xdcefff, size: 0.13, transparent: true, opacity: 0.55, depthWrite: false, fog: true }),
  );
  scene.add(motes);

  // --- the block under the crosshair gets a thin white outline: mining and placing aim there -----
  const selection = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)),
    new THREE.LineBasicMaterial({ color: COLORS.select, transparent: true, opacity: 0.42, depthWrite: false }),
  );
  selection.visible = false;
  selection.renderOrder = 2;
  scene.add(selection);

  let roll = 0;
  let elapsed = 0;

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

  const forward = new THREE.Vector3();
  const target = new THREE.Vector3();

  /** Paint `game` as it stands now. `dt` animates the decoration; `instant` skips the flip roll. */
  function draw(game, dt = 1 / 60, instant = false) {
    elapsed += dt;
    const p = game.playerState;
    const eye = p.eyeY;
    forward.set(-Math.sin(p.yaw) * Math.cos(p.pitch), Math.sin(p.pitch), -Math.cos(p.yaw) * Math.cos(p.pitch));
    camera.position.set(p.pos.x, eye, p.pos.z);
    camera.up.set(0, 1, 0);
    target.copy(camera.position).add(forward);
    camera.lookAt(target);
    // The whole view rolls over as gravity does: the world is genuinely upside down.
    const targetRoll = game.gravitySign < 0 ? Math.PI : 0;
    if (instant) roll = targetRoll;
    else roll += (targetRoll - roll) * Math.min(1, dt * 5.5);
    camera.rotateZ(roll);

    // Outline what the crosshair would act on, so a build never lands somewhere unexpected.
    selection.visible = false;
    if (game.mode === 'play') {
      const hit = world.raycast({ x: p.pos.x, y: eye, z: p.pos.z }, forward, WORLD.reach);
      if (hit) {
        selection.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
        selection.visible = true;
      }
    }

    sky.position.copy(camera.position);
    motes.rotation.y += dt * 0.008;
    for (const c of clouds.children) {
      c.position.x += c.userData.drift * dt * 0.4;
      if (c.position.x > 300) c.position.x = -300;
    }

    for (const node of shardNodes) {
      const alive = !node.shard.taken;
      node.group.visible = alive;
      if (!alive) continue;
      node.core.rotation.y += dt * 1.7;
      node.core.rotation.x += dt * 0.8;
      node.group.position.y = node.shard.y + Math.sin(elapsed * 1.8 + node.shard.id) * 0.18;
      const pulse = 1 + Math.sin(elapsed * 3 + node.shard.id) * 0.12;
      node.halo.scale.set(1.9 * pulse, 1.9 * pulse, 1);
    }

    for (const node of padNodes) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 3.4);
      node.ring.scale.setScalar(1 + pulse * 0.12);
      node.ring.material.opacity = 0.55 + pulse * 0.38;
      node.glow.material.opacity = 0.5 + pulse * 0.3;
      node.disc.material.opacity = 0.14 + pulse * 0.12;
    }

    renderer.render(scene, camera);
  }

  scene.add(camera);

  return {
    renderer,
    scene,
    camera,
    draw,
    resize,
    rebuild,
    get chunkCount() {
      return chunks.size;
    },
  };
}
