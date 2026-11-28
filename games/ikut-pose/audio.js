// audio.js - efek suara berlapis WebAudio, semua PELAN. Tanpa musik.
let ctx = null, muted = false;
try { muted = localStorage.getItem('ikutpose:mute') === '1'; } catch (_) {}
export const isMuted = () => muted;
export function setMuted(m) { muted = m; try { localStorage.setItem('ikutpose:mute', m ? '1' : '0'); } catch (_) {} }
function node() {
  ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
function tone(freq, dur, when = 0, type = 'sine', vol = 0.05, to = 0) {
  if (muted) return;
  try {
    const c = node(), t = c.currentTime + when, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
  } catch (_) {}
}
function swell(f0, f1, dur, vol = 0.02, type = 'sine') {
  if (muted) return;
  try {
    const c = node(), t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.92); g.gain.linearRampToValueAtTime(0, t + dur + 0.05);
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.08);
  } catch (_) {}
}
function noise(dur, vol, when = 0, lp = 1500) {
  if (muted) return;
  try {
    const c = node(), n = Math.max(1, Math.floor(c.sampleRate * dur)), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + when;
    s.buffer = buf; f.type = 'lowpass'; f.frequency.value = lp; g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(c.destination); s.start(t);
  } catch (_) {}
}
export const sfx = {
  approach(dur = 3) { swell(130, 480, dur, 0.02); swell(200, 760, dur, 0.01, 'triangle'); },   // whoosh dinding mendekat, nada naik
  smash(combo = 1) { const b = 440 + Math.min(combo, 5) * 40; noise(0.28, 0.06, 0, 2600); tone(120, 0.22, 0, 'sine', 0.07, 60); tone(b, 0.12, 0.02); tone(b * 1.25, 0.14, 0.08); },
  perfect(combo = 1) { sfx.smash(combo); tone(1320, 0.18, 0.16, 'sine', 0.03); tone(1760, 0.24, 0.24, 'sine', 0.025); },
  crash() { noise(0.34, 0.05, 0, 700); tone(170, 0.3, 0, 'triangle', 0.05, 70); tone(110, 0.3, 0.04, 'sine', 0.05, 55); },
  team() { tone(784, 0.14, 0.1, 'sine', 0.035); tone(988, 0.2, 0.18, 'sine', 0.035); },
  lock(combo = 1) {
    const b = 520 + Math.min(combo, 5) * 40;
    tone(130, 0.16, 0, 'sine', 0.07, 70);            // dentuman lembut
    tone(b, 0.14); tone(b * 1.25, 0.14, 0.06); tone(b * 1.5, 0.2, 0.12); // arpeggio naik
    tone(b * 3, 0.1, 0.16, 'sine', 0.018); tone(b * 4, 0.1, 0.22, 'sine', 0.014); // kilau
  },
  miss() { tone(330, 0.22, 0, 'triangle', 0.045, 200); tone(180, 0.2, 0.05, 'sine', 0.04, 120); },
  tick(n = 3) { tone(480 + (4 - n) * 120, 0.09, 0, 'sine', 0.035); },
  whoosh() { tone(300, 0.16, 0, 'sine', 0.025, 900); },
  go() { tone(660, 0.12, 0, 'sine', 0.045); tone(990, 0.22, 0.1, 'sine', 0.045); },
  star(i = 0) { tone(660 + i * 160, 0.22, 0, 'sine', 0.05); tone((660 + i * 160) * 2, 0.16, 0.05, 'sine', 0.02); },
  end() { tone(523, 0.14); tone(659, 0.14, 0.14); tone(784, 0.26, 0.28); },
  tap() { tone(560, 0.06, 0, 'sine', 0.03); },
};
