// The heads-up display and the screens around the game: shard pips, the gravity countdown, the
// altitude, the hotbar, the title, pause and end screens. It writes to the page and holds no state
// the game cares about.
import { BLOCKS, HOTBAR, WORLD } from './config.js';
import { MODE } from './game.js';

const clock = (seconds) => {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function createHud(game) {
  const $ = (id) => document.getElementById(id);
  const els = {
    hud: $('hud'),
    pips: Array.from(document.querySelectorAll('#shardrow .pip')),
    shardcount: $('shardcount'),
    flipbox: $('flipbox'),
    arrow: $('gravArrow'),
    gravLabel: $('gravLabel'),
    fill: $('flipfill'),
    secs: $('flipsecs'),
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
  }

  /** Repaint the HUD for the current game state. */
  function update() {
    els.hud.classList.toggle('hidden', game.mode === MODE.title);
    els.title.classList.toggle('hidden', game.mode !== MODE.title);
    els.pause.classList.toggle('hidden', game.mode !== MODE.paused);
    const ended = game.mode === MODE.won || game.mode === MODE.lost;
    els.end.classList.toggle('hidden', !ended);
    if (ended && lastMode !== game.mode) setEnd(game.mode);
    lastMode = game.mode;

    els.pips.forEach((pip, i) => pip.classList.toggle('on', i < game.shards));
    els.shardcount.innerHTML = `${game.shards}<small>/${WORLD.shardGoal}</small>`;

    const flipped = game.gravitySign < 0;
    els.flipbox.classList.toggle('flipped', flipped);
    els.arrow.textContent = flipped ? '↑' : '↓';
    els.gravLabel.textContent = flipped ? 'Gravity up' : 'Gravity down';
    els.secs.textContent = String(Math.max(0, Math.ceil(game.flipTimer)));
    els.fill.style.width = `${Math.max(0, Math.min(1, game.flipTimer / WORLD.flipSeconds)) * 100}%`;
    els.alt.textContent = `${Math.round(game.playerState.pos.y)} m`;

    slots.forEach((slot, i) => slot.classList.toggle('sel', i === game.selected));

    els.toast.innerHTML = game.message.replace(/sky-shard/gi, '<span class="gold">sky-shard</span>');
    els.toast.style.opacity = game.messageTime > 0 && game.mode === MODE.play ? '1' : '0';
    els.flash.style.opacity = String(Math.min(0.8, game.flash * 0.7));
  }

  return { update, els };
}
