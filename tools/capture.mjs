// Capture the ?shot= scenes as 1280x720 JPEGs with headless Chrome, over the DevTools protocol
// (Node 24 has a built-in WebSocket and fetch, so this needs no packages).
//   node tools/capture.mjs                 # all four scenes, seed 7
//   node tools/capture.mjs twist           # just one
// It talks to a Chrome started separately on --remote-debugging-port=9333 (see README of the
// session); every scene is a real render of the game, never edited.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const PORT = 9333;
const ORIGIN = process.env.SHOT_ORIGIN ?? 'http://127.0.0.1:8080';
const SEED = process.env.SHOT_SEED ?? '7';
const OUT = process.env.SHOT_DIR ?? 'screenshots';
const WIDTH = 1280;
const HEIGHT = 720;

const SCENES = [
  { shot: 'start', file: '1-cover.jpg' },
  { shot: 'play', file: '2-play.jpg' },
  { shot: 'twist', file: '3-twist.jpg' },
  { shot: 'end', file: '4-end.jpg' },
];

const wanted = process.argv.slice(2);
const scenes = wanted.length > 0 ? SCENES.filter((s) => wanted.includes(s.shot)) : SCENES;

/** A promise that settles when the DevTools socket answers `id`, or rejects on `error`. */
function call(ws, id, method, params = {}) {
  return new Promise((resolve, reject) => {
    const onMessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id !== id) return;
      ws.removeEventListener('message', onMessage);
      if (msg.error) reject(new Error(`${method}: ${msg.error.message}`));
      else resolve(msg.result);
    };
    ws.addEventListener('message', onMessage);
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function newPageTarget() {
  const res = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' });
  if (!res.ok) throw new Error(`could not open a page target: ${res.status}`);
  return res.json();
}

async function attach(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  let nextId = 0;
  ws.call = (method, params) => call(ws, ++nextId, method, params);
  ws.collect = [];
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      ws.collect.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      ws.collect.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
    }
  });
  return ws;
}

const target = await newPageTarget();
const ws = await attach(target.webSocketDebuggerUrl);
await ws.call('Page.enable');
await ws.call('Runtime.enable');
await ws.call('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });

for (const scene of scenes) {
  const url = `${ORIGIN}/?shot=${scene.shot}&seed=${SEED}`;
  ws.collect.length = 0;
  await ws.call('Page.navigate', { url });
  const deadline = Date.now() + 25000;
  let ready = false;
  while (Date.now() < deadline) {
    const { result } = await ws.call('Runtime.evaluate', { expression: 'window.__shotReady === true', returnByValue: true });
    if (result.value === true) {
      ready = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!ready) {
    console.error(`${scene.file}: window.__shotReady never came (${scene.shot}); console: ${ws.collect.join(' | ') || 'silent'}`);
    process.exitCode = 1;
    continue;
  }
  // Let the staged frame settle: a couple more animation frames for the HUD's CSS transitions.
  await new Promise((r) => setTimeout(r, 400));
  const shot = await ws.call('Page.captureScreenshot', { format: 'jpeg', quality: 90, captureBeyondViewport: false });
  const bytes = Buffer.from(shot.data, 'base64');
  writeFileSync(join(OUT, scene.file), bytes);
  const info = await ws.call('Runtime.evaluate', {
    expression: 'JSON.stringify({ mode: window.__skyfall?.game?.mode, shards: window.__skyfall?.game?.shards, gravity: window.__skyfall?.game?.gravitySign })',
    returnByValue: true,
  });
  console.log(`${scene.file}  ${(bytes.length / 1024).toFixed(1)} KiB  ${info.result.value}`);
  if (ws.collect.length > 0) console.error(`  console: ${ws.collect.join(' | ')}`);
}

ws.close();
