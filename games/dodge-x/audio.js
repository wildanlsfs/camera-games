// audio.js - efek suara pendek sintetis WebAudio, pelan. Tanpa musik.
let ctx = null, muted = false;
try { muted = localStorage.getItem('dodgex:mute') === '1'; } catch (_) {}
export const isMuted = () => muted;
export function setMuted(m) { muted = m; try { localStorage.setItem('dodgex:mute', m ? '1' : '0'); } catch (_) {} }
function node() { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); return ctx; }
function tone(freq, dur, when = 0, type = 'sine', vol = 0.05, to = 0) {
  if (muted) return;
  try {
    const c = node(), t = c.currentTime + when, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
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
  pop(i = 0) { tone(420 + i * 70, 0.14, 0, 'sine', 0.05, 840 + i * 90); },
  tick(n = 3) { tone(500 + (4 - n) * 110, 0.09, 0, 'triangle', 0.045); },
  shutter() { noise(0.14, 0.07, 0, 3500); tone(1200, 0.05, 0, 'square', 0.02); },
  scan() { tone(300, 0.8, 0, 'sine', 0.025, 1400); },
  hit() { noise(0.25, 0.06, 0, 800); tone(200, 0.25, 0, 'triangle', 0.06, 70); },
  pass() { tone(660, 0.12, 0); tone(880, 0.12, 0.09); tone(1320, 0.22, 0.18); },
  over() { tone(440, 0.18, 0, 'triangle', 0.05); tone(330, 0.2, 0.16, 'triangle', 0.05); tone(247, 0.4, 0.34, 'triangle', 0.05); },
  win() { tone(523, 0.14); tone(659, 0.14, 0.14); tone(784, 0.14, 0.28); tone(1047, 0.3, 0.42); },
  tap() { tone(560, 0.06, 0, 'sine', 0.03); },
};
