// Keyboard and mouse: WASD/space held keys, pointer-lock mouse look, click-to-mine/place and the
// 1-6 hotbar. It only collects input; the game decides what it means, and main.js decides what a
// lost pointer lock or a browser that refuses one should do.
export function createInput(canvas, onLockChange, onLockError) {
  const keys = new Set();
  let lookX = 0;
  let lookY = 0;
  let breakQueued = false;
  let placeQueued = false;
  let slotQueued = -1;
  let locked = false;

  const isTypingTarget = (target) => target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');

  window.addEventListener('keydown', (track) => {
    if (isTypingTarget(track.target)) return;
    keys.add(track.code);
    // Leave browser shortcuts alone: Ctrl+R reloads, Cmd+1 switches tabs, and neither is a jump.
    if (!track.metaKey && !track.ctrlKey && !track.altKey && /^Digit[1-6]$/.test(track.code)) {
      slotQueued = Number(track.code.slice(5)) - 1;
    }
    if (track.code === 'Space' || track.code === 'Tab') track.preventDefault();
  });
  window.addEventListener('keyup', (track) => {
    keys.delete(track.code);
  });
  // A window that loses focus keeps no keys held: nobody should walk into the void while away.
  window.addEventListener('blur', () => keys.clear());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) keys.clear();
  });

  canvas.addEventListener('mousedown', (track) => {
    if (!locked) return;
    if (track.button === 0) breakQueued = true;
    if (track.button === 2) placeQueued = true;
  });
  canvas.addEventListener('contextmenu', (track) => track.preventDefault());

  window.addEventListener('mousemove', (track) => {
    if (!locked) return;
    lookX += track.movementX || 0;
    lookY += track.movementY || 0;
  });

  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === canvas;
    if (!locked) keys.clear();
    onLockChange?.(locked);
  });
  // A browser can refuse the lock (another lock pending, a sandboxed frame, no user gesture).
  // Say so instead of leaving the player with a game that quietly ignores the mouse.
  document.addEventListener('pointerlockerror', () => {
    locked = false;
    onLockError?.();
  });

  function requestLock() {
    if (document.pointerLockElement === canvas) return;
    const result = canvas.requestPointerLock?.();
    if (result && typeof result.catch === 'function') result.catch(() => onLockError?.());
  }

  function releaseLock() {
    if (document.pointerLockElement === canvas) document.exitPointerLock?.();
  }

  /** Everything gathered since the last call; the queues then start empty. */
  function take() {
    const out = {
      lookX,
      lookY,
      break: breakQueued,
      place: placeQueued,
      slot: slotQueued,
      forward: (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0),
      strafe: (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0),
      jump: keys.has('Space'),
    };
    lookX = 0;
    lookY = 0;
    breakQueued = false;
    placeQueued = false;
    slotQueued = -1;
    return out;
  }

  return {
    take,
    requestLock,
    releaseLock,
    isDown: (code) => keys.has(code),
    get locked() {
      return locked;
    },
  };
}
