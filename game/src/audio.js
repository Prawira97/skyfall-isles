// All sound is synthesised with WebAudio: oscillator blips for mining, placing and shards, a
// ticking warning before a turn, a sweeping tone for the flip itself, and a slow three-voice pad
// underneath. No files, no network; M mutes it and the pad ducks while the game is paused.
export function createAudio() {
  let ctx = null;
  let master = null;
  let padGain = null;
  let started = false;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    ctx = new AudioCtx();
    master = ctx.createGain();
    master.gain.value = muted ? 0.0001 : 0.6;
    master.connect(ctx.destination);
    return ctx;
  }

  /** A short shaped tone. `slide` is the frequency it glides to, if any. */
  function blip(freq, duration, type = 'sine', gain = 0.12, slide = null, delay = 0) {
    if (!ctx || !master) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t0 + duration);
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(env);
    env.connect(master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.05);
  }

  /** The ambient pad: two detuned triangles and a soft, slowly breathing filter. */
  function startPad() {
    if (!ctx || padGain) return;
    padGain = ctx.createGain();
    padGain.gain.value = 0.0001;
    padGain.connect(master);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 640;
    filter.Q.value = 0.5;
    filter.connect(padGain);

    const notes = [110, 164.81, 220.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = i === 2 ? 'sine' : 'triangle';
      osc.frequency.value = freq * (i === 1 ? 1.002 : 1);
      const voice = ctx.createGain();
      voice.gain.value = i === 2 ? 0.12 : 0.2;
      osc.connect(voice);
      voice.connect(filter);
      osc.start();
      // Slow drift so the pad never sits perfectly still.
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.03 + i * 0.017;
      lfoGain.gain.value = 0.05;
      lfo.connect(lfoGain);
      lfoGain.connect(voice.gain);
      lfo.start();
    });
    padGain.gain.exponentialRampToValueAtTime(0.09, ctx.currentTime + 6);
  }

  /** Call from a click or key press: browsers only allow audio after a gesture. */
  function start() {
    if (!ensure()) return;
    if (started) return;
    started = true;
    startPad();
    blip(392, 0.5, 'sine', 0.05, 523);
  }

  /** A low thud and a short click: a block leaves the world. */
  function breakBlock() {
    if (!ensure()) return;
    blip(190, 0.16, 'square', 0.07, 70);
    blip(96, 0.22, 'triangle', 0.1, 54);
  }

  /** A soft tap: a block arrives. */
  function placeBlock() {
    if (!ensure()) return;
    blip(330, 0.08, 'triangle', 0.07, 250);
    blip(660, 0.05, 'sine', 0.03, 560);
  }

  /** Rising chimes, one per shard collected. */
  function collect(count) {
    if (!ensure()) return;
    const base = 523.25 * Math.pow(1.0595, Math.min(6, Math.max(0, count - 1)) * 2);
    [1, 1.25, 1.5, 2].forEach((mult, i) => blip(base * mult, 0.34, 'sine', 0.1, null, i * 0.07));
    blip(base * 2, 0.6, 'triangle', 0.04, base * 3, 0.1);
  }

  /** A short high tick, once a second, while the flip countdown runs out. */
  function warn() {
    if (!ensure()) return;
    blip(880, 0.07, 'square', 0.035, 660);
  }

  /** The turn: a falling/rising sweep that lands on the other side. */
  function flip(up) {
    if (!ensure()) return;
    blip(up ? 90 : 520, 0.85, 'sawtooth', 0.055, up ? 480 : 70);
    blip(55, 1.1, 'sine', 0.09, 110);
    blip(up ? 700 : 300, 0.5, 'sine', 0.025, up ? 1400 : 120, 0.18);
  }

  function win() {
    if (!ensure()) return;
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => blip(f, 0.5, 'triangle', 0.08, null, i * 0.11));
  }

  function lose() {
    if (!ensure()) return;
    blip(330, 1.1, 'sawtooth', 0.06, 55);
    blip(110, 1.4, 'sine', 0.08, 40, 0.05);
  }

  /** M: silence everything without tearing the graph down, so unmuting is instant. */
  function toggleMute() {
    muted = !muted;
    if (ctx && master) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(muted ? 0.0001 : 0.6, now, 0.03);
    }
    return muted;
  }

  /** Lower the pad while paused or on the title screen, and bring it back on play. */
  function setActive(active) {
    if (!ctx || !padGain) return;
    padGain.gain.setTargetAtTime(active ? 0.09 : 0.02, ctx.currentTime, 0.4);
  }

  return {
    start,
    breakBlock,
    placeBlock,
    collect,
    warn,
    flip,
    win,
    lose,
    toggleMute,
    setActive,
    get muted() {
      return muted;
    },
    get ready() {
      return started;
    },
  };
}
