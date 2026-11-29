// The heads-up display and the screens around the game: shard pips with a count of what is still
// above and under, the gravity direction with a countdown that goes red as the turn nears, the
// altitude, the hotbar, and the title, pause, win and loss screens. It writes to the page and
// holds no state the game cares about.
import { BLOCKS, HOTBAR, WORLD } from './config.js';
import { MODE } from './game.js';

const clock = (seconds) => {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Escape a message for the toast, then gold the words that name a shard. */
function toastHtml(text) {
  const safe = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return safe.replace(/sky-shard/gi, '<span class="gold">sky-shard</span>');
}

export function createHud(game) {
  const $ = (id) => document.getElementById(id);
  const els = {
    hud: $('hud'),
    pips: Array.from(document.querySelectorAll('#shardrow .pip')),
    shardcount: $('shardcount'),
    split: $('shardsplit'),
    flipbox: $('flipbox'),
    arrow: $('gravArrow'),
    gravLabel: $('gravLabel'),
    fill: $('flipfill'),
    secs: $('flipsecs'),
    warn: $('flipwarn'),
    alt: $('alt'),
    toast: $('toast'),
    hotbar: $('hotbar'),
    flash: $('flash'),
    title: $('title'),
    pause: $('pause'),
    end: $('endscreen'),
    endtitle: $('endtitle'),
    endbody: $('endbody'),
    endscore: $('endscore'),
    endshards: $('endshards'),
    endtime: $('endtime'),
    endflips: $('endflips'),
  };

  // Hotbar slots are built from the block table so names and colours stay in one place.
  const slots = HOTBAR.map((type, index) => {
    const def = BLOCKS[type];
    const el = document.createElement('div');
    el.className = 'slot';
    el.innerHTML = `<div class="swatch" style="background: #${def.color.toString(16).padStart(6, '0')}"></div><div class="key">${index + 1}</div><div class="name">${def.name}</div>`;
    els.hotbar.appendChild(el);
    return el;
  });

  let lastMode = null;
  let lastScore = -1;

  function setEnd(mode) {
    const won = mode === MODE.won;
    els.end.classList.toggle('won', won);
    els.end.classList.toggle('lost', !won);
    els.endtitle.textContent = won ? 'All six shards' : 'Lost to the void';
    els.endbody.textContent = won
      ? 'The isles are yours, top and bottom. The sky remembers how long it took.'
      : game.gravitySign < 0
        ? 'You drifted up past the last cloud. The void above keeps what it catches.'
        : 'You fell through the floor of the world. The void below keeps what it catches.';
    els.endscore.textContent = String(game.score);
    els.endshards.textContent = `${game.shards}/${WORLD.shardGoal}`;
    els.endtime.textContent = clock(won ? game.wonAt : game.lostAt);
    els.endflips.textContent = String(game.flipCount);
  }

  /** Repaint the HUD for the current game state. */
  function update() {
    els.hud.classList.toggle('hidden', game.mode === MODE.title);
    els.title.classList.toggle('hidden', game.mode !== MODE.title);
    els.pause.classList.toggle('hidden', game.mode !== MODE.paused);
    const ended = game.mode === MODE.won || game.mode === MODE.lost;
    els.end.classList.toggle('hidden', !ended);
    if (ended && (lastMode !== game.mode || lastScore !== game.score)) setEnd(game.mode);
    lastMode = game.mode;
    lastScore = game.score;

    els.pips.forEach((pip, i) => pip.classList.toggle('on', i < game.shards));
    els.shardcount.innerHTML = `${game.shards}<small>/${WORLD.shardGoal}</small>`;
    const faces = game.shardFaces();
    els.split.textContent = `${faces.top} above · ${faces.under} under`;

    const flipped = game.gravitySign < 0;
    const warning = game.mode === MODE.play && game.flipTimer <= WORLD.flipWarn;
    els.flipbox.classList.toggle('flipped', flipped);
    els.flipbox.classList.toggle('danger', warning);
    els.arrow.textContent = flipped ? '↑' : '↓';
    els.gravLabel.textContent = flipped ? 'Gravity up' : 'Gravity down';
    els.secs.textContent = String(Math.max(0, Math.ceil(game.flipTimer)));
    els.fill.style.width = `${Math.max(0, Math.min(1, game.flipTimer / WORLD.flipSeconds)) * 100}%`;
    els.warn.textContent = warning ? 'gravity turning' : '';
    els.alt.textContent = `${Math.round(game.playerState.pos.y)} m`;

    slots.forEach((slot, i) => slot.classList.toggle('sel', i === game.selected));

    els.toast.innerHTML = toastHtml(game.message);
    els.toast.style.opacity = game.messageTime > 0 && game.mode === MODE.play ? '1' : '0';
    els.flash.style.opacity = String(Math.min(0.8, game.flash * 0.7));
  }

  return { update, els };
}
