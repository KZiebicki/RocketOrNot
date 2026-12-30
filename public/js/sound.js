import { prefs } from './session.js';

/** Krótkie efekty syntezowane w Web Audio – bez plików dźwiękowych. */
let context = null;
let enabled = prefs.get('sound', 'on') === 'on';

function audio() {
  context ??= new (window.AudioContext || window.webkitAudioContext)();
  if (context.state === 'suspended') context.resume();
  return context;
}

// Przeglądarki pozwalają na dźwięk dopiero po pierwszej interakcji.
addEventListener('pointerdown', () => { if (enabled) audio(); }, { once: true });

function tone(freq, { at = 0, length = 0.15, type = 'triangle', volume = 0.16, slideTo } = {}) {
  const ctx = audio();
  const start = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + length);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + length + 0.02);
}

const EFFECTS = {
  start: () => { tone(220, { slideTo: 660, length: 0.35, type: 'sawtooth', volume: 0.07 }); tone(880, { at: 0.3, length: 0.2 }); },
  vote: () => { tone(520, { length: 0.08 }); tone(780, { at: 0.07, length: 0.12 }); },
  tick: () => tone(1100, { length: 0.05, type: 'square', volume: 0.05 }),
  miss: () => tone(240, { slideTo: 190, length: 0.12, volume: 0.09 }),
  correct: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, { at: i * 0.08, length: 0.22 })),
  wrong: () => { tone(300, { slideTo: 110, length: 0.5, type: 'sawtooth', volume: 0.08 }); },
  win: () => [523, 523, 523, 698, 880, 1047].forEach((f, i) => tone(f, { at: i * 0.13, length: i === 5 ? 0.7 : 0.16 })),
};

export const sound = {
  get enabled() { return enabled; },
  toggle() {
    enabled = !enabled;
    prefs.set('sound', enabled ? 'on' : 'off');
    if (enabled) EFFECTS.vote();
    return enabled;
  },
  play(name) {
    if (!enabled) return;
    try { EFFECTS[name](); } catch { /* brak dźwięku nie może zatrzymać gry */ }
  },
};
