// audio.js - synthesized sound effects (WebAudio), no music, no assets.
let ctx = null, muted = false, master = null;
export function unlock() {
  if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); master = ctx.createGain(); master.gain.value = 0.7; master.connect(ctx.destination); } catch { return; } }
  if (ctx.state === 'suspended') ctx.resume();
}
export const setMuted = (m) => { muted = m; if (master) master.gain.value = m ? 0 : 0.7; };
export const isMuted = () => muted;
function tone(f0, f1, dur, type = 'sine', vol = 0.3, delay = 0) {
  if (!ctx || muted) return; const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, vol = 0.3, freq = 1800, delay = 0, q = 1) {
  if (!ctx || muted) return; const t = ctx.currentTime + delay;
  const buf = ctx.createBuffer(1, Math.max(1, ctx.sampleRate * dur | 0), ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const s = ctx.createBufferSource(); s.buffer = buf; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); g.gain.value = vol; s.connect(f); f.connect(g); g.connect(master); s.start(t);
}
export const sfx = {
  hit(power = 0.5) { tone(520 + power * 300, 160, 0.09, 'triangle', 0.35); noise(0.06, 0.35 + power * 0.3, 2400 + power * 800); },
  swish() { noise(0.14, 0.12, 900, 0, 0.6); },
  bounce() { tone(190, 90, 0.07, 'sine', 0.3); noise(0.03, 0.1, 1200); },
  net() { noise(0.18, 0.22, 500); tone(120, 70, 0.15, 'sine', 0.2); },
  point(win) { if (win) { tone(660, 660, 0.12, 'square', 0.12); tone(880, 880, 0.18, 'square', 0.12, 0.12); } else { tone(300, 200, 0.25, 'sawtooth', 0.12); } },
  cheer() { for (let i = 0; i < 5; i++) noise(0.5, 0.07, 1400 + i * 300, i * 0.06, 0.5); },
  fault() { tone(220, 160, 0.25, 'square', 0.15); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.2, 'triangle', 0.25, i * 0.14)); sfx.cheer(); },
  lose() { [392, 330, 262].forEach((f, i) => tone(f, f * 0.95, 0.3, 'triangle', 0.22, i * 0.2)); },
  click() { tone(700, 900, 0.05, 'square', 0.1); },
};
