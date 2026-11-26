// audio.js - efek suara singkat WebAudio (pelan). Tanpa musik.
let ctx = null, muted = false;
try { muted = localStorage.getItem('ikutpose:mute') === '1'; } catch (_) {}
export const isMuted = () => muted;
export function setMuted(m) { muted = m; try { localStorage.setItem('ikutpose:mute', m ? '1' : '0'); } catch (_) {} }
function tone(freq, dur, when = 0, type = 'sine', vol = 0.06) {
  if (muted) return;
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    const t = ctx.currentTime + when, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + dur + 0.02);
  } catch (_) {}
}
export const sfx = {
  lock(combo = 1) { const b = 520 + Math.min(combo, 5) * 40; tone(b, 0.12); tone(b * 1.5, 0.18, 0.09); },
  miss() { tone(300, 0.18, 0, 'triangle'); tone(240, 0.22, 0.14, 'triangle'); },
  tick() { tone(700, 0.06, 0, 'sine', 0.04); },
  go() { tone(880, 0.25, 0, 'sine', 0.06); },
  end() { tone(523, 0.14); tone(659, 0.14, 0.14); tone(784, 0.26, 0.28); },
};
