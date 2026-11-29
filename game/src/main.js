// Boot and the one loop: input is read every frame, the game advances in fixed steps, dirty chunks
// are re-meshed and the renderer paints what is there. Also owns pointer lock and the screens'
// buttons.
//
// ?seed=N fixes the world. ?shot=start|play|twist|end stages that scene, paints it twice and sets
// window.__shotReady for a screenshot.
import { STEP, WORLD } from './config.js';
import { createAudio } from './audio.js';
import { createGame, MODE } from './game.js';
import { createHud } from './hud.js';
import { createInput } from './input.js';
import { createRenderer } from './render.js';
import { createRandom } from './random.js';
import { stageShot } from './shots.js';
import { createWorld } from './world.js';

const MAX_FRAME = 0.25;
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const world = createWorld(seed);
const audio = createAudio();
let input = null;

const gameApi = createGame(world, {
  onBreak: () => audio.breakBlock(),
  onPlace: () => audio.placeBlock(),
  onCollect: (count) => audio.collect(count),
  onFlip: (dir) => audio.flip(dir < 0),
  onWin: () => {
    audio.win();
    input?.releaseLock();
  },
  onLose: () => {
    audio.lose();
    input?.releaseLock();
  },
  onRestart: () => {
    input?.releaseLock();
  },
});
const game = gameApi.game;

const renderer = createRenderer(canvas, world, seed);
renderer.setHeldType(gameApi.selectedType());
renderer.rebuild(Infinity);
const hud = createHud(game);

function setMode(mode) {
  game.mode = mode;
  hud.update();
}

function beginRun() {
  audio.start();
  gameApi.start();
  input?.requestLock();
  renderer.setHeldType(gameApi.selectedType());
  hud.update();
}

function resume() {
  if (game.mode !== MODE.paused) return;
  setMode(MODE.play);
  audio.start();
  input?.requestLock();
}

function restartRun() {
  if (!input) return;
  audio.start();
  gameApi.restart();
  input.requestLock();
  hud.update();
}

function wireScreens() {
  document.getElementById('playbtn').addEventListener('click', (event) => {
    event.stopPropagation();
    beginRun();
  });
  document.getElementById('title').addEventListener('click', beginRun);
  document.getElementById('restartbtn').addEventListener('click', (event) => {
    event.stopPropagation();
    restartRun();
  });
  document.getElementById('endscreen').addEventListener('click', restartRun);
  document.getElementById('resumebtn').addEventListener('click', (event) => {
    event.stopPropagation();
    resume();
  });
  document.getElementById('pause').addEventListener('click', resume);
  canvas.addEventListener('click', () => {
    if (game.mode === MODE.title) beginRun();
    else if (game.mode === MODE.paused) resume();
    else if (game.mode === MODE.play && !input?.locked) input?.requestLock();
  });
  window.addEventListener('keydown', (event) => {
    if (event.code === 'KeyR' && game.mode !== MODE.title) {
      event.preventDefault();
      restartRun();
    }
    if (event.code === 'Escape' && game.mode === MODE.play) setMode(MODE.paused);
  });
}

function runShot(name) {
  stageShot(name, gameApi);
  renderer.setHeldType(gameApi.selectedType());
  renderer.rebuild(Infinity);
  hud.update();
  let painted = 0;
  function paint() {
    renderer.draw(game, 1 / 60, true);
    painted += 1;
    if (painted < 3) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  input = createInput(canvas, (locked) => {
    if (locked) {
      if (game.mode === MODE.title) beginRun();
      else if (game.mode === MODE.paused) setMode(MODE.play);
    } else if (game.mode === MODE.play) {
      setMode(MODE.paused);
    }
  });
  wireScreens();

  let accumulator = 0;
  let last = performance.now();

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    accumulator += dt;
    let steps = 0;
    while (accumulator >= STEP && steps < 6) {
      if (game.mode === MODE.play) gameApi.step(STEP, input.take());
      else {
        input.take();
        if (game.mode === MODE.title) game.playerState.yaw += STEP * 0.06;
      }
      accumulator -= STEP;
      steps += 1;
    }
    if (steps === 6) accumulator = 0;
    renderer.setHeldType(gameApi.selectedType());
    renderer.rebuild(2);
    renderer.draw(game, dt);
    hud.update();
  }
  requestAnimationFrame(frame);
}

window.__skyfall = { game, gameApi, world, renderer, hud, seed, audio };

if (shot) runShot(shot);
else runGame();
