// audio.js - efek suara sintetis (tanpa berkas, tanpa musik).
let ctx = null, out = null, buf = null, muted = false;
try { muted = localStorage.getItem('panjat:mute') === '1'; } catch (_) {}
export const isMuted = () => muted;
export function setMuted(m) { muted = m; if (out) out.gain.value = m ? 0 : 0.8; try { localStorage.setItem('panjat:mute', m ? '1' : '0'); } catch (_) {} }
function ac() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  ctx = new (window.AudioContext || window.webkitAudioContext)(); out = ctx.createGain(); out.gain.value = muted ? 0 : 0.8; out.connect(ctx.destination);
  buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return ctx;
}
function tone(a, b, dur, v, type = 'sine', at = 0) { if (muted) return; try { const c = ac(), t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + dur); g.gain.setValueAtTime(1e-4, t); g.gain.linearRampToValueAtTime(v, t + 0.008); g.gain.exponentialRampToValueAtTime(1e-4, t + dur); o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02); } catch (_) {} }
function hiss(a, b, dur, v, q = 1, at = 0, up = 0.01) { if (muted) return; try { const c = ac(), t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = buf; s.loop = true; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(a, t); f.frequency.exponentialRampToValueAtTime(b, t + dur); g.gain.setValueAtTime(1e-4, t); g.gain.linearRampToValueAtTime(v, t + up); g.gain.exponentialRampToValueAtTime(1e-4, t + dur); s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02); } catch (_) {} }
export const sfx = {
  tap() { tone(420, 640, 0.09, 0.14, 'triangle'); },
  grab(n) { hiss(1500, 600, 0.09, 0.3); tone(190 + (n % 6) * 18, 130, 0.11, 0.2, 'triangle'); },
  crack() { hiss(2600, 900, 0.12, 0.3, 3); hiss(2000, 700, 0.09, 0.22, 3, 0.13); },
  crumble() { hiss(700, 160, 0.6, 0.5, 0.7); tone(120, 50, 0.4, 0.22); },
  warn() { tone(880, 880, 0.1, 0.12, 'square'); tone(880, 880, 0.1, 0.12, 'square', 0.18); },
  hit() { tone(160, 50, 0.3, 0.45); hiss(500, 150, 0.25, 0.4); },
  wind() { hiss(300, 900, 2.3, 0.4, 1.2, 0, 0.8); },
  fall() { tone(620, 110, 0.7, 0.2, 'sawtooth'); }, land() { tone(140, 60, 0.25, 0.4); hiss(900, 300, 0.2, 0.2); },
  ledge() { [523, 659, 784].forEach((f, i) => tone(f, f, 0.22, 0.16, 'triangle', i * 0.09)); },
  top() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, 0.4, 0.18, 'triangle', i * 0.11)); },
  count() { tone(440, 440, 0.12, 0.18, 'triangle'); }, go() { tone(880, 880, 0.35, 0.2, 'triangle'); }, tired() { tone(300, 240, 0.13, 0.14, 'triangle'); }, no() { tone(200, 170, 0.09, 0.1, 'triangle'); },
};
