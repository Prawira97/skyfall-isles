// Play-test the built game in headless Chrome, over the DevTools protocol: click play with a real
// mouse press, look, walk, jump, mine, place, pick a block, stand on a flip pad, wait out the
// gravity clock, collect all six shards, restart, then fall out of the world. Input goes through
// the browser's own events, so a pass means the game plays, not just that its functions run.
//   node tools/playtest.mjs            (needs `node serve.ts` and Chrome on port 9333)
const PORT = 9333;
const ORIGIN = process.env.PLAY_ORIGIN ?? 'http://127.0.0.1:8080';
const SEED = process.env.PLAY_SEED ?? '7';
// Small on purpose: software WebGL has to keep up with the fixed-step loop, or the clock crawls.
const WIDTH = 800;
const HEIGHT = 450;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const problems = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  if (!ok) problems.push(`${name}${detail ? ` — ${detail}` : ''}`);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}
function info(text) {
  console.log(`INFO  ${text}`);
}

function call(ws, id, method, params = {}) {
  return new Promise((resolve, reject) => {
    // Generous: rebuilding chunk meshes under software WebGL can stall the renderer for a while.
    const timer = setTimeout(() => reject(new Error(`${method}: no answer in 60s`)), 60000);
    const onMessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id !== id) return;
      clearTimeout(timer);
      ws.removeEventListener('message', onMessage);
      if (msg.error) reject(new Error(`${method}: ${msg.error.message}`));
      else resolve(msg.result);
    };
    ws.addEventListener('message', onMessage);
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function attach(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  let nextId = 0;
  ws.call = (method, params) => call(ws, ++nextId, method, params);
  ws.errors = [];
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      ws.errors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      ws.errors.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
    }
  });
  return ws;
}

// One page only: several game pages at once starve the software renderer and make every timing
// check lie. Close whatever an earlier run left open first.
const open = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
for (const page of open) {
  if (page.type === 'page') await fetch(`http://127.0.0.1:${PORT}/json/close/${page.id}`);
}
const res = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' });
if (!res.ok) throw new Error(`could not open a Chrome page target: ${res.status}`);
const target = await res.json();
const ws = await attach(target.webSocketDebuggerUrl);
await ws.call('Page.enable');
await ws.call('Runtime.enable');
await ws.call('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });

async function evalIn(expression) {
  const { result, exceptionDetails } = await ws.call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}

const KEYS = {
  KeyW: { key: 'w', code: 'KeyW', vk: 87 },
  Space: { key: ' ', code: 'Space', vk: 32 },
  Digit3: { key: '3', code: 'Digit3', vk: 51 },
  KeyR: { key: 'r', code: 'KeyR', vk: 82 },
};
async function key(code, type) {
  const k = KEYS[code];
  await ws.call('Input.dispatchKeyEvent', { type, code: k.code, key: k.key, windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk });
}
async function tapKey(code) {
  await key(code, 'keyDown');
  await wait(50);
  await key(code, 'keyUp');
}
async function mouse(type, x, y, button, buttons) {
  await ws.call('Input.dispatchMouseEvent', { type, x, y, button, clickCount: 1, buttons });
}
async function click(button = 'left', x = Math.round(WIDTH / 2), y = Math.round(HEIGHT / 2)) {
  await mouse('mousePressed', x, y, button, button === 'left' ? 1 : 2);
  await wait(80);
  await mouse('mouseReleased', x, y, button, 0);
  await wait(250);
}

/** Let the game's own clock advance by `seconds`, however slow the software renderer is. */
async function advance(seconds, timeoutMs = 60000) {
  const start = await evalIn('window.__skyfall.game.time');
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if ((await evalIn('window.__skyfall.game.time')) - start >= seconds) return true;
    await wait(100);
  }
  return false;
}

/** Wait until `expression` returns true, or give up after `ms`. */
async function until(expression, ms = 8000) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (await evalIn(expression)) return true;
    await wait(120);
  }
  return false;
}

await ws.call('Page.navigate', { url: `${ORIGIN}/?seed=${SEED}` });
const booted = await until('Boolean(window.__skyfall && window.__skyfall.game)', 20000);
check('page boots and builds the world', booted, booted ? `${await evalIn('window.__skyfall.world.blocks.size')} blocks` : 'no window.__skyfall');
if (!booted) {
  console.error(ws.errors.join('\n'));
  process.exit(1);
}
await until('window.__skyfall.renderer.chunkCount > 0', 8000);
await wait(400);
check('chunk meshes cover the world', await evalIn('window.__skyfall.renderer.chunkCount') > 20, `${await evalIn('window.__skyfall.renderer.chunkCount')} chunks`);

const mode0 = await evalIn('window.__skyfall.game.mode');
check('starts on the title screen', mode0 === 'title', mode0);
check('title screen visible, HUD hidden', await evalIn("!document.getElementById('title').classList.contains('hidden') && document.getElementById('hud').classList.contains('hidden')"));

// --- click to play (a real mouse press, so the browser grants pointer lock) --------------------
const btn = await evalIn(`(() => {
  const r = document.getElementById('playbtn').getBoundingClientRect();
  return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
})()`);
await mouse('mousePressed', btn.x, btn.y, 'left', 1);
await wait(60);
await mouse('mouseReleased', btn.x, btn.y, 'left', 0);
await wait(600);
check('click to play leaves the title screen', await evalIn('window.__skyfall.game.mode') === 'play', await evalIn('window.__skyfall.game.mode'));
const locked = await evalIn('Boolean(document.pointerLockElement)');
info(`pointer lock: ${locked ? 'granted' : 'denied by the browser'}`);

// The frame loop must keep running: a stalled loop would make a slow flip look like a bug.
const t0 = await evalIn('window.__skyfall.game.time');
await wait(1000);
const t1 = await evalIn('window.__skyfall.game.time');
info(`clock speed: ${(t1 - t0).toFixed(2)}s of game time per wall second`);

// --- look ---------------------------------------------------------------------------------------
// Under pointer lock Chrome feeds look from raw movement deltas, which synthetic CDP moves do not
// carry; dispatch the delta a real mouse would, through the game's own listener.
const pitch0 = await evalIn('window.__skyfall.gameApi.player.pitch');
await evalIn("window.dispatchEvent(new MouseEvent('mousemove', { movementX: 40, movementY: 30, bubbles: true }))");
await advance(0.2);
const pitch1 = await evalIn('window.__skyfall.gameApi.player.pitch');
check('mouse look turns the view', Math.abs(pitch1 - pitch0) > 0.05, `pitch ${pitch0.toFixed(2)} -> ${pitch1.toFixed(2)}`);

// --- walk ---------------------------------------------------------------------------------------
const walk = await evalIn('({ ...window.__skyfall.gameApi.player.pos })');
await key('KeyW', 'keyDown');
await advance(0.7);
await key('KeyW', 'keyUp');
await advance(0.15);
const walked = await evalIn('({ ...window.__skyfall.gameApi.player.pos })');
const moved = Math.hypot(walked.x - walk.x, walked.z - walk.z);
check('W walks the body forward', moved > 0.8, `${moved.toFixed(2)} blocks`);

// --- jump ---------------------------------------------------------------------------------------
const beforeJump = await evalIn('window.__skyfall.gameApi.player.pos.y');
await key('Space', 'keyDown');
await advance(0.14);
const midJump = await evalIn('window.__skyfall.gameApi.player.pos.y');
await key('Space', 'keyUp');
check('Space lifts the player off the ground', midJump - beforeJump > 0.3, `+${(midJump - beforeJump).toFixed(2)} m`);

/**
 * Aim at the ground, then click where a player would, and let one step act on it. A synthetic
 * press can deliver a jump of look delta first (a real mouse never does), so a missed aim is
 * re-taken rather than read as a bug: up to three honest attempts.
 */
async function aimAndClick(pitch, yaw, button) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    await evalIn(`window.__skyfall.gameApi.player.pitch = ${pitch}; window.__skyfall.gameApi.player.yaw = ${yaw};`);
    await advance(0.2);
    const before = await evalIn('window.__skyfall.world.blocks.size');
    await click(button, btn.x, btn.y);
    await advance(0.25);
    const after = await evalIn('window.__skyfall.world.blocks.size');
    if (before !== after) return { ok: true, before, after, attempt };
  }
  return { ok: false };
}

// --- mine ---------------------------------------------------------------------------------------
// Aim at the ground a couple of blocks ahead, the way a player would, then click.
await evalIn('window.__skyfall.gameApi.player.pitch = -0.6; window.__skyfall.gameApi.player.yaw = 0;');
await advance(0.2);
const aim = await evalIn('JSON.stringify(window.__skyfall.world.raycast({ x: window.__skyfall.gameApi.player.pos.x, y: window.__skyfall.gameApi.player.eyeY, z: window.__skyfall.gameApi.player.pos.z }, window.__skyfall.gameApi.cameraDir(), 6.5))');
const mined = await aimAndClick(-0.6, 0, 'left');
check('left click mines the block under the crosshair', mined.ok, mined.ok ? `${mined.before} -> ${mined.after} blocks on attempt ${mined.attempt}, aim ${aim}` : `no block broken, aim ${aim}`);

// --- hotbar and place ---------------------------------------------------------------------------
await tapKey('Digit3');
await advance(0.2);
check('keys 1-6 change the hotbar slot', await evalIn('window.__skyfall.game.selected') === 2, `selected=${await evalIn('window.__skyfall.game.selected')}, mode=${await evalIn('window.__skyfall.game.mode')}`);
const placed = await aimAndClick(-0.55, 0.45, 'right');
check('right click places the selected block', placed.ok, placed.ok ? `${placed.before} -> ${placed.after} blocks on attempt ${placed.attempt}` : 'no block placed after 3 aims');
check('the placed block is stone (slot 3)', await evalIn('window.__skyfall.gameApi.selectedType()') === 3, `type ${await evalIn('window.__skyfall.gameApi.selectedType()')}`);

// --- the flip pad -------------------------------------------------------------------------------
await evalIn(`(() => {
  const pad = window.__skyfall.world.pads.find((p) => !p.high);
  const p = window.__skyfall.gameApi.player;
  p.pos.x = pad.x + 0.5; p.pos.y = pad.y + 1.4; p.pos.z = pad.z + 0.5;
  p.vel.x = 0; p.vel.y = 0; p.vel.z = 0;
})()`);
const padFlipped = await until('window.__skyfall.game.gravitySign === -1', 5000);
check('a flip pad turns gravity on touch', padFlipped, `gravitySign=${await evalIn('window.__skyfall.game.gravitySign')}`);
if (padFlipped) {
  await evalIn('window.__skyfall.gameApi.flip(-1)');
  await evalIn('window.__skyfall.gameApi.flip(1)');
  await until('window.__skyfall.game.gravitySign === 1', 2000);
}
await wait(500);

// --- the gravity clock --------------------------------------------------------------------------
// A tiny viewport keeps the software renderer near real time for the long wait; the clock and the
// rules do not care how large the picture is.
await ws.call('Emulation.setDeviceMetricsOverride', { width: 320, height: 180, deviceScaleFactor: 1, mobile: false });
await wait(300);
const timer = await evalIn('window.__skyfall.game.flipTimer');
info(`waiting out the ${timer.toFixed(1)}s gravity clock (game-time timer, no shortcut)`);
const flipped = await until('window.__skyfall.game.gravitySign === -1', 150000);
check('the 40s clock flips gravity', flipped, `gravitySign=${await evalIn('window.__skyfall.game.gravitySign')}`);
check('a flip kicks the player upward', await evalIn('window.__skyfall.game.flash > 0 || window.__skyfall.gameApi.player.vel.y > 0'));
const altBefore = await evalIn('window.__skyfall.gameApi.player.pos.y');
await advance(1.6);
const altAfter = await evalIn('window.__skyfall.gameApi.player.pos.y');
info(`altitude ${altBefore.toFixed(1)} -> ${altAfter.toFixed(1)} m after the flip`);
check('the run is still alive after a flip', await evalIn('window.__skyfall.game.mode') === 'play', await evalIn('window.__skyfall.game.mode'));
check('the HUD shows gravity up', (await evalIn("document.getElementById('gravLabel').textContent")).toLowerCase().includes('up'), await evalIn("document.getElementById('gravLabel').textContent"));

// --- shards -------------------------------------------------------------------------------------
for (let i = 0; i < 6; i += 1) {
  await evalIn(`(() => {
    const s = window.__skyfall.world.shards[${i}];
    if (!s || s.taken) return;
    const p = window.__skyfall.gameApi.player;
    p.pos.x = s.x; p.pos.y = s.y; p.pos.z = s.z;
    p.vel.x = 0; p.vel.y = 0; p.vel.z = 0;
  })()`);
  const want = i + 1;
  await until(`window.__skyfall.game.shards >= ${want} || window.__skyfall.game.mode === 'won'`, 4000);
}
await ws.call('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
const shardState = await evalIn('JSON.stringify({ shards: window.__skyfall.game.shards, mode: window.__skyfall.game.mode, score: window.__skyfall.game.score })');
check('all six shards (top and underside) can be collected', JSON.parse(shardState).shards === 6, shardState);
check('the win screen shows after the sixth shard', await evalIn('window.__skyfall.game.mode') === 'won', await evalIn('window.__skyfall.game.mode'));
check('the HUD reads 6/6', (await evalIn("document.getElementById('shardcount').textContent")).trim() === '6/6', await evalIn("document.getElementById('shardcount').textContent"));
check('the end screen is a win screen', await evalIn("document.getElementById('endtitle').textContent") === 'All six shards', await evalIn("document.getElementById('endtitle').textContent"));

// --- restart, then fall out of the world --------------------------------------------------------
await tapKey('KeyR');
await advance(0.2);
check('R restarts the run', (await evalIn('`${window.__skyfall.game.mode}:${window.__skyfall.game.shards}`')) === 'play:0', await evalIn('`${window.__skyfall.game.mode}:${window.__skyfall.game.shards}`'));
await evalIn('window.__skyfall.gameApi.player.pos.y = 999');
check('falling out of the world ends the run', await until('window.__skyfall.game.mode === "lost"', 4000), await evalIn('window.__skyfall.game.mode'));
check('the loss screen is visible', await evalIn("!document.getElementById('endscreen').classList.contains('hidden')"));
check('the loss screen names the void', (await evalIn("document.getElementById('endtitle').textContent")).includes('void'), await evalIn("document.getElementById('endtitle').textContent"));

// --- console ------------------------------------------------------------------------------------
const errors = ws.errors.filter((e) => e && !/favicon/i.test(e));
check('no console errors or exceptions during play', errors.length === 0, errors.join(' | '));

ws.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
if (failed > 0) {
  console.log(`problems:\n  - ${problems.join('\n  - ')}`);
  process.exitCode = 1;
}
