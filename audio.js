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
export const sfx = {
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
