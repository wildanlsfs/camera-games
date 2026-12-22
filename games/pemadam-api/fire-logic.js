// fire-logic.js - gedung, api yang merambat, warga di jendela, dan selang (murni). Satuan: jendela; x 0..cols, y 0..rows (0 = lantai bawah).
export const LEVELS = [
  { id: 'ruko', name: 'Ruko', note: '4 warga, api lambat', cols: 4, rows: 3, warga: 4, grow: 0.05, spread: 0.07, fires: 2, more: 1.3, every: 6, waves: 7, clean: 7, seed: 3 },
  { id: 'rusun', name: 'Rumah susun', note: '7 warga, api merambat', cols: 5, rows: 4, warga: 7, grow: 0.052, spread: 0.08, fires: 3, more: 1.5, every: 7, waves: 9, clean: 11, seed: 8 },
  { id: 'kantor', name: 'Gedung kantor', note: '9 warga, angin kencang', cols: 6, rows: 5, warga: 9, grow: 0.056, spread: 0.08, fires: 3, more: 1.7, every: 7, waves: 11, clean: 14, seed: 21, wind: 1 },
  { id: 'menara', name: 'Menara kota', note: '12 warga, tabung gas', cols: 6, rows: 6, warga: 12, grow: 0.058, spread: 0.08, fires: 3, more: 1.8, every: 6.8, waves: 13, clean: 17, seed: 34, wind: 1, gas: 3 },
];
export const TANK = 7, REACH = 0.78, MAXDMG = 100;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function rng(a) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export class Fire {
  constructor(lv, { players = 1, seed = lv.seed } = {}) {
    Object.assign(this, { lv, n: players, R: rng(seed), t: 0, dmg: 0, wave: 0, next: 1.5, saved: 0, lost: 0, done: false, win: false, wind: 0, windT: 6 }); const { cols, rows } = lv; this.win_ = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) this.win_.push({ c, r, x: c + 0.5, y: r + 0.5, f: 0, who: null, panic: 0, wet: 0, gas: false, out: 0 });
    const free = [...this.win_].sort(() => this.R() - 0.5); for (let i = 0; i < lv.warga; i++) free[i].who = i; for (let i = 0; i < (lv.gas || 0); i++) free[lv.warga + i].gas = true;
    this.hose = Array.from({ length: players }, (_, i) => ({ ax: cols / 2, ay: rows / 2, x: cols / 2, y: rows / 2, on: false, tank: TANK, dry: false, base: players === 2 ? (i ? cols * 0.86 : cols * 0.14) : cols * 0.5 })); this.fall = [];
  }
  get clean() { return this.lv.clean + (this.n === 2 ? 3 : 0); }
  get left() { return this.win_.filter((w) => w.who !== null).length; } get burning() { return this.win_.filter((w) => w.f > 0).length; }
  at(c, r) { return c < 0 || r < 0 || c >= this.lv.cols || r >= this.lv.rows ? null : this.win_[r * this.lv.cols + c]; }
  ignite(ev) { const L = this.win_.filter((w) => w.f <= 0 && w.wet <= 0); if (!L.length) return; const p = L.filter((w) => w.who !== null), w = p.length && this.R() < 0.65 ? p[Math.floor(this.R() * p.length)] : L[Math.floor(this.R() * L.length)]; w.f = 0.35; ev.push({ type: 'ignite', w }); }
  /** input[i] = { x, y (0..1), on } */
  step(dt, input) {
    const ev = []; if (this.done) return ev; const { lv } = this; this.t += dt;
    if (this.wave < lv.waves) { this.next -= dt; if (this.next <= 0 || (this.wave > 0 && !this.burning && this.next > 2.5 && (this.next = 2.5))) { if (this.next <= 0) { const k = this.wave === 0 ? lv.fires : Math.floor(lv.more * (this.n === 2 ? 1.6 : 1) + this.R()); for (let i = 0; i < k; i++) this.ignite(ev); this.wave++; this.next = lv.every; } } }
    if (lv.wind) { this.windT -= dt; if (this.windT <= 0) { this.windT = 7 + this.R() * 4; this.windTo = (this.R() < 0.5 ? -1 : 1) * (0.35 + this.R() * 0.4); ev.push({ type: 'wind', d: Math.sign(this.windTo) }); } this.wind += ((this.windTo || 0) - this.wind) * Math.min(1, dt); }
    this.hose.forEach((h, i) => {
      const q = input[i] || {}, on = !!q.on && !h.dry; if (q.on !== undefined && q.x !== undefined) { h.ax = clamp(q.x, 0, 1) * lv.cols; h.ay = clamp(q.y, 0, 1) * lv.rows; } // bantuan bidik: bila bidikan dekat jendela terbakar, semburan tertarik ke sana
      let as = null, ad = 1.15; for (const w of this.win_) if (w.f > 0) { const d = Math.hypot(w.x - h.ax, w.y - h.ay); if (d < ad) { ad = d; as = w; } } if (as) { const m = ad < 0.75 ? 0.75 : 0.75 * (1.15 - ad) / 0.4; h.ax += (as.x - h.ax) * m; h.ay += (as.y - h.ay) * m; }
      const k = 1 - Math.exp(-dt * 9); h.x += (h.ax + this.wind * 0.7 * (h.ay / lv.rows) - h.x) * k; h.y += (h.ay - h.y) * k; h.on = on;
      if (on) { h.tank -= dt; if (h.tank <= 0) { h.tank = 0; h.dry = true; ev.push({ type: 'dry', i }); } } else { h.tank = Math.min(TANK, h.tank + dt * 4.5); if (h.dry && h.tank > TANK * 0.35) { h.dry = false; ev.push({ type: 'ready', i }); } }
      if (on) for (const w of this.win_) { const d = Math.hypot(w.x - h.x, (w.y - h.y) * 1.05); if (d > REACH) continue; const p = 1 - 0.55 * (d / REACH); if (w.f > 0) { w.f -= p * 0.5 * dt; if (w.f <= 0) { w.f = 0; w.wet = 7; ev.push({ type: 'out', w }); } } else w.wet = Math.max(w.wet, 3 * p); }
    });
    for (const w of this.win_) {
      w.wet = Math.max(0, w.wet - dt); w.out = Math.max(0, w.out - dt);
      if (w.f > 0) { w.f = Math.min(1, w.f + lv.grow * dt); this.dmg += w.f * dt * (this.n === 2 ? 1.25 : 1.15) * 10 / (6 + this.win_.length * 0.35); if (w.gas && w.f > 0.75) { w.gas = false; this.dmg += 6; ev.push({ type: 'boom', w }); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const o = this.at(w.c + a, w.r + b); if (o && o.wet <= 0) o.f = Math.max(o.f, 0.35); } }
        if (w.f > 0.6) for (const [a, b, m] of [[0, 1, 1.5], [1, 0, 1 + this.wind], [-1, 0, 1 - this.wind], [0, -1, 0.4]]) { const o = this.at(w.c + a, w.r + b); if (o && o.f <= 0 && o.wet <= 0 && this.R() < lv.spread * m * dt) { o.f = 0.15; ev.push({ type: 'spread', w: o }); } } }
      if (w.who === null) continue; if (w.f > 0) { w.near = true; w.panic += dt * (0.4 + w.f); if (w.f >= 0.97 && w.panic > 14) { this.jump(w, ev, false); } } else if (w.near) { w.safe = (w.safe || 0) + dt; if (w.safe > 0.5) this.jump(w, ev, true); }
    }
    if (this.wave >= lv.waves && !this.burning && this.left) { this.idle = (this.idle || 0) + dt; if (this.idle > 0.45) { this.idle = 0; this.jump(this.win_.find((w) => w.who !== null), ev, true); } }
    this.dmg = Math.min(MAXDMG, this.dmg); if (this.dmg >= MAXDMG) { this.done = true; ev.push({ type: 'lose' }); } else if (this.wave >= lv.waves && !this.burning && !this.left) { this.done = this.win = true; ev.push({ type: 'win' }); } return ev;
  }
  /** Warga melompat ke jaring. ok = apinya sudah padam; kalau tidak, warga tetap selamat tetapi tidak dihitung sebagai penyelamatanmu. */
  jump(w, ev, ok) { const id = w.who; w.who = null; w.near = false; if (ok) this.saved++; else { this.lost++; this.dmg += 5; } ev.push({ type: 'jump', w, id, ok }); }
  stars() { return this.win ? 1 + (this.lost === 0 ? 1 : 0) + (this.dmg <= this.clean ? 1 : 0) : 0; }
}
/** Pemain simulasi: bereaksi lambat dan bidikannya bergetar. */
export class Bot {
  constructor({ react = 0.45, err = 0.25, seed = 5, mine = null } = {}) { Object.assign(this, { react, err, mine, R: rng(seed), wait: 0, tx: 0.5, ty: 0.5, x: 0.5, y: 0.5, rest: false }); }
  step(dt, f, i = 0) { const h = f.hose[i], { cols, rows } = f.lv; if ((this.wait -= dt) <= 0) { this.wait = this.react; let best = null, bs = -1; for (const w of f.win_) { if (w.f <= 0) continue; const s = w.f + (w.who !== null ? 0.5 : 0) + (w.gas ? 0.4 : 0) - Math.hypot(w.x - h.x, w.y - h.y) * 0.09 - (this.mine !== null && (w.x > cols / 2) !== (this.mine > 0) ? 0.4 : 0); if (s > bs) { bs = s; best = w; } } this.has = !!best; if (best) { this.tx = (best.x + (this.R() - 0.5) * 2 * this.err) / cols; this.ty = (best.y + (this.R() - 0.5) * 2 * this.err) / rows; } if (h.dry) this.rest = true; else if (h.tank > TANK * 0.8) this.rest = false; }
    const k = Math.min(1, dt * 6); this.x += (this.tx - this.x) * k; this.y += (this.ty - this.y) * k; return { x: this.x, y: this.y, on: this.has && !this.rest }; }
}
