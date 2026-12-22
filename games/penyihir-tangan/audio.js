// audio.js - efek suara sintetis WebAudio (tanpa berkas, tanpa musik). pan -1..1 = arah sumber suara.
let ctx = null, out = null, vol = 0.8, noiseBuf = null;
try { const v = localStorage.getItem('penyihir:vol'); if (v !== null) vol = +v; } catch (_) {}
export const getVolume = () => vol;
export function setVolume(v) { vol = v; if (out) out.gain.value = v; try { localStorage.setItem('penyihir:vol', String(v)); } catch (_) {} }
/** Panggil dari ketukan pengguna supaya browser mengizinkan suara. */
export function unlock() { try { const c = ac(); if (c.state === 'suspended') c.resume(); } catch (_) {} }
function ac() {
  if (ctx) return ctx;
  ctx = new (globalThis.AudioContext || globalThis.webkitAudioContext)(); out = ctx.createGain(); out.gain.value = vol;
  const lim = ctx.createDynamicsCompressor(); out.connect(lim); lim.connect(ctx.destination);
  const n = ctx.sampleRate, d = (noiseBuf = ctx.createBuffer(1, n, n)).getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  return ctx;
}
function chain(c, g, pan) { if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); p.connect(out); } else g.connect(out); }
function tone(f0, f1, dur, v = 0.1, type = 'sine', when = 0, pan = 0) {
  if (!vol) return; try {
    const c = ac(), t = c.currentTime + when, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); chain(c, g, pan); o.start(t); o.stop(t + dur + 0.02);
  } catch (_) {}
}
function hiss(f0, f1, dur, v = 0.1, type = 'bandpass', q = 1, when = 0, pan = 0) {
  if (!vol) return; try {
    const c = ac(), t = c.currentTime + when, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = noiseBuf; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(g); chain(c, g, pan); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  } catch (_) {}
}
let hum = null;
/** Dengung saat mengisi sihir: nada naik mengikuti level 0..1. charge(null) = berhenti. */
function charge(level) {
  if (level === null) { if (hum) { const h = hum; hum = null; try { h.g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.04); h.o.stop(ctx.currentTime + 0.25); } catch (_) {} } return; }
  if (!vol) return; try { const c = ac(); if (!hum) { const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; g.gain.value = 0.0001; o.connect(g); g.connect(out); o.start(); hum = { o, g }; }
    hum.o.frequency.setTargetAtTime(140 + level * 220, c.currentTime, 0.05); hum.g.gain.setTargetAtTime(0.02 + level * 0.035, c.currentTime, 0.05); } catch (_) {}
}
const CAST = {
  wind: () => { hiss(900, 3800, 0.28, 0.22, 'bandpass', 2); hiss(3000, 700, 0.3, 0.1, 'bandpass', 1, 0.08); },
  spear: () => { tone(900, 90, 0.35, 0.16, 'sawtooth'); hiss(5000, 900, 0.3, 0.2, 'highpass', 0.7); },
  sun: () => { tone(220, 880, 0.5, 0.12, 'triangle'); tone(330, 1320, 0.5, 0.07, 'sine', 0.04); },
  frost: () => { [1320, 1760, 2349, 2960].forEach((f, i) => tone(f, f * 0.98, 0.5, 0.06, 'sine', i * 0.035)); hiss(6000, 1200, 0.7, 0.12, 'highpass', 0.5); },
  fire: () => { hiss(500, 1800, 0.4, 0.26, 'lowpass', 1); tone(180, 70, 0.3, 0.12); },
  bolt: () => { tone(1500, 200, 0.18, 0.12, 'square'); hiss(6000, 2000, 0.2, 0.16, 'highpass', 0.7); },
  water: () => { tone(300, 720, 0.2, 0.14); tone(520, 260, 0.26, 0.1, 'sine', 0.1); hiss(900, 400, 0.3, 0.12, 'lowpass', 1); },
};
const HIT = {
  wind: (p) => hiss(2400, 500, 0.14, 0.2, 'bandpass', 1.5, 0, p), spear: (p) => { hiss(3000, 120, 0.5, 0.35, 'lowpass', 0.8, 0, p); tone(140, 38, 0.45, 0.3, 'sine', 0, p); },
  sun: (p) => { hiss(2000, 80, 0.8, 0.4, 'lowpass', 0.8, 0, p); tone(110, 32, 0.7, 0.34, 'sine', 0, p); }, frost: (p) => tone(2600, 900, 0.16, 0.06, 'triangle', 0, p),
  fire: (p) => { hiss(1400, 110, 0.5, 0.34, 'lowpass', 0.8, 0, p); tone(120, 40, 0.4, 0.26, 'sine', 0, p); }, bolt: (p) => { hiss(7000, 1500, 0.25, 0.22, 'highpass', 0.7, 0, p); tone(700, 80, 0.22, 0.12, 'square', 0, p); }, water: (p) => { hiss(1200, 260, 0.4, 0.28, 'lowpass', 1, 0, p); tone(420, 140, 0.22, 0.12, 'sine', 0, p); },
};
export const sfx = {
  charge, cast: (k) => { charge(null); (CAST[k] || CAST.wind)(); }, hit: (k, pan = 0) => (HIT[k] || HIT.wind)(pan),
  ready: () => { tone(880, 880, 0.09, 0.07); tone(1320, 1320, 0.14, 0.07, 'sine', 0.06); }, fizzle: () => { charge(null); tone(260, 120, 0.18, 0.06, 'triangle'); }, noMana: () => { tone(190, 150, 0.12, 0.09, 'square'); tone(150, 120, 0.16, 0.08, 'square', 0.12); },
  punch: () => { hiss(900, 120, 0.16, 0.4, 'lowpass', 1); tone(170, 45, 0.18, 0.36); }, swap: (k) => { const f = { fire: 330, water: 495, bolt: 740 }[k] || 620; tone(f, f * 1.5, 0.12, 0.09, 'triangle'); hiss(k === 'fire' ? 500 : k === 'water' ? 900 : 3500, k === 'bolt' ? 6000 : 1500, 0.24, 0.12); }, grab: () => tone(420, 210, 0.12, 0.1, 'triangle'),
  freeze: () => { tone(1200, 160, 0.5, 0.12, 'sine'); hiss(4000, 300, 0.5, 0.08); }, slash: () => { hiss(7000, 900, 0.3, 0.34, 'bandpass', 1.4); tone(2200, 300, 0.22, 0.08, 'sawtooth'); },
  windup: (pan) => tone(60, 130, 0.9, 0.16, 'sawtooth', 0, pan), slam: (pan, big) => { hiss(500, 60, big ? 0.7 : 0.4, big ? 0.5 : 0.3, 'lowpass', 0.8, 0, pan); tone(90, 28, big ? 0.7 : 0.4, big ? 0.5 : 0.32, 'sine', 0, pan); }, step: (pan, v) => tone(75, 36, 0.14, 0.14 * v, 'sine', 0, pan),
  crumble: (pan, big) => { for (let i = 0; i < (big ? 7 : 4); i++) hiss(700 + Math.random() * 900, 130, 0.16, 0.2, 'bandpass', 1.5, i * 0.06, pan); }, hurt: () => { tone(240, 70, 0.3, 0.3, 'sawtooth'); hiss(600, 100, 0.25, 0.3, 'lowpass'); }, heart: () => { tone(62, 40, 0.13, 0.3); tone(56, 36, 0.15, 0.22, 'sine', 0.17); },
  orb: () => { tone(780, 1170, 0.12, 0.08); tone(1170, 1560, 0.16, 0.06, 'sine', 0.07); }, combo: (m) => tone(500 + m * 120, 750 + m * 160, 0.12, 0.06, 'triangle'), throwRock: (pan) => hiss(300, 1100, 0.35, 0.16, 'bandpass', 1, 0, pan),
  wave: () => { [196, 294, 392].forEach((f, i) => tone(f, f, 0.5, 0.1, 'triangle', i * 0.1)); }, boss: () => { tone(98, 49, 1.4, 0.32, 'sawtooth'); tone(147, 73, 1.4, 0.16, 'sawtooth', 0.05); hiss(300, 60, 1.5, 0.3, 'lowpass'); },
  clear: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.32, 0.1, 'triangle', i * 0.09)); }, win: () => { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, f, 0.5, 0.11, 'triangle', i * 0.13)); }, lose: () => { [392, 330, 262, 196].forEach((f, i) => tone(f, f * 0.97, 0.45, 0.12, 'triangle', i * 0.18)); },
  tap: () => tone(560, 700, 0.06, 0.05), pick: () => { tone(660, 990, 0.16, 0.1, 'triangle'); tone(990, 1480, 0.24, 0.08, 'sine', 0.09); }, count: (last) => tone(last ? 880 : 520, last ? 880 : 520, 0.16, 0.1, 'triangle'), done: () => { tone(784, 784, 0.12, 0.09, 'triangle'); tone(1175, 1175, 0.24, 0.09, 'triangle', 0.1); },
};
