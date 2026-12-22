// audio.js - suara sintetis (tanpa berkas, tanpa musik). river() = deru air yang mengikuti laju dan jeram.
let ctx = null, out = null, buf = null, muted = false, rv = null;
try { muted = localStorage.getItem('arung:mute') === '1'; } catch (_) {}
export const isMuted = () => muted;
export function setMuted(m) { muted = m; if (out) out.gain.value = m ? 0 : 0.8; try { localStorage.setItem('arung:mute', m ? '1' : '0'); } catch (_) {} }
function ac() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  ctx = new (window.AudioContext || window.webkitAudioContext)(); out = ctx.createGain(); out.gain.value = muted ? 0 : 0.8; out.connect(ctx.destination);
  buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return ctx;
}
const pan = (c, g, p) => { if (p && c.createStereoPanner) { const q = c.createStereoPanner(); q.pan.value = p; g.connect(q); q.connect(out); } else g.connect(out); };
function tone(a, b, dur, v, type = 'sine', at = 0) { if (muted) return; try { const c = ac(), t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + dur); g.gain.setValueAtTime(1e-4, t); g.gain.linearRampToValueAtTime(v, t + 0.008); g.gain.exponentialRampToValueAtTime(1e-4, t + dur); o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02); } catch (_) {} }
function hiss(a, b, dur, v, q = 1, at = 0, up = 0.01, p = 0) { if (muted) return; try { const c = ac(), t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = buf; s.loop = true; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(a, t); f.frequency.exponentialRampToValueAtTime(b, t + dur); g.gain.setValueAtTime(1e-4, t); g.gain.linearRampToValueAtTime(v, t + up); g.gain.exponentialRampToValueAtTime(1e-4, t + dur); s.connect(f); f.connect(g); pan(c, g, p); s.start(t, Math.random()); s.stop(t + dur + 0.02); } catch (_) {} }
/** speed m/dtk, rough 0..1; null = diam. */
export function river(speed, rough) {
  if (!ctx) return; try { if (!rv) { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = buf; s.loop = true; f.type = 'lowpass'; f.frequency.value = 500; g.gain.value = 0; s.connect(f); f.connect(g); g.connect(out); s.start(); rv = { f, g }; }
    const t = ctx.currentTime; rv.g.gain.setTargetAtTime(speed === null ? 0 : 0.05 + Math.min(0.08, speed * 0.008) + rough * 0.2, t, 0.25); rv.f.frequency.setTargetAtTime(speed === null ? 300 : 350 + speed * 45 + rough * 900, t, 0.25); } catch (_) {}
}
export const sfx = {
  tap() { tone(420, 640, 0.09, 0.14, 'triangle'); }, row(side, p) { const q = side === 'L' ? -0.6 : 0.6; hiss(1500, 420, 0.28, 0.3 * p, 0.9, 0, 0.03, q); hiss(700, 240, 0.2, 0.2 * p, 1, 0.05, 0.02, q); }, sync() { tone(392, 392, 0.12, 0.13, 'triangle'); tone(587, 587, 0.18, 0.13, 'triangle', 0.05); }, rhythm() { [440, 554, 659].forEach((f, i) => tone(f, f, 0.14, 0.11, 'triangle', i * 0.06)); },
  duck(n) { const f = 700 + (n % 8) * 60; tone(f, f * 1.5, 0.07, 0.13, 'square'); tone(f * 1.4, f * 0.95, 0.09, 0.1, 'square', 0.07); }, hit() { tone(150, 55, 0.3, 0.45); hiss(900, 180, 0.3, 0.35); hiss(2600, 1200, 0.7, 0.13, 3, 0.1); }, bump() { tone(130, 80, 0.12, 0.2); }, drop() { hiss(400, 1300, 0.6, 0.3, 0.8, 0, 0.3); }, splash(v) { hiss(1200, 240, 0.6, Math.min(0.6, 0.2 + v * 0.07), 0.6); tone(90, 45, 0.3, 0.3); },
  warn() { tone(780, 780, 0.1, 0.12, 'square'); tone(780, 780, 0.1, 0.12, 'square', 0.16); }, under() { hiss(500, 1800, 0.25, 0.18); }, post() { [523, 659, 784].forEach((f, i) => tone(f, f, 0.22, 0.15, 'triangle', i * 0.09)); }, win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, 0.4, 0.17, 'triangle', i * 0.11)); }, dead() { hiss(3000, 300, 1.2, 0.35, 2); tone(320, 70, 1, 0.2, 'sawtooth'); }, count() { tone(440, 440, 0.12, 0.18, 'triangle'); }, go() { tone(880, 880, 0.35, 0.2, 'triangle'); },
};
