// sky-logic.js - dunia, terbang, dan pembacaan tubuh (murni, tanpa gambar). Satuan meter. yaw 0 = ke -z, yaw naik = belok kanan.
// Tidak ada waktu dan tidak ada kalah: lautan awan selalu memantulkan pemain kembali ke atas.
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = (v) => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export function rng(a) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const REALMS = [
  { id: 'padang', name: 'Padang Awan', note: 'Pagi keemasan, bukit rumput', seed: 11, lamps: 4, land: 7, fly: 5, hill: [26, 52], names: ['Fajar', 'Embun', 'Ilalang', 'Merpati', 'Madu', 'Kapas', 'Seruling'] },
  { id: 'senja', name: 'Kepulauan Senja', note: 'Pulau melayang dan arus angin', seed: 27, lamps: 5, land: 5, fly: 11, hill: [22, 60], names: ['Jingga', 'Pelaut', 'Camar', 'Saga', 'Bara'] },
  { id: 'hujan', name: 'Rimba Hujan', note: 'Kabut, jamur raksasa, gerimis', seed: 44, lamps: 5, land: 9, fly: 5, hill: [30, 66], names: ['Gerimis', 'Lumut', 'Pakis', 'Katak', 'Kabut', 'Akar', 'Payung', 'Rintik', 'Teduh'] },
  { id: 'bintang', name: 'Kota Bintang', note: 'Malam, menara, dan aurora', seed: 63, lamps: 6, land: 8, fly: 8, hill: [34, 78], names: ['Purnama', 'Kejora', 'Malam', 'Komet', 'Sunyi', 'Rasi', 'Perak', 'Mimpi'] },
];
const KIND = ['Gapura', 'Pohon', 'Lonceng', 'Lingkar Batu', 'Tangga', 'Taman Lentera'];
export const EDGE = 400, GLIDE = 14, DIVE = 34, STROKE = 0.24, WIND = 0.15, LAMP_R = 7, BEAM = 60, // menembus tiang cahaya pelita sudah menyalakannya
   CALL_R = 26;
const noise = (x, z, s) => Math.sin(x * 0.11 + s) * Math.cos(z * 0.13 - s * 2) * 0.6 + Math.sin(x * 0.27 - z * 0.21 + s * 3) * 0.4;

export class World {
  constructor(rl) {
    this.rl = rl; const R = rng(rl.seed), isl = (this.isl = []); const add = (x, z, r, h, y0 = null) => { isl.push({ x, z, r, h, y0, s: R() * 9, i: isl.length }); return isl[isl.length - 1]; };
    const free = (x, z, r, pad) => isl.every((o) => Math.hypot(o.x - x, o.z - z) > o.r + r + pad);
    add(0, 30, 46, 20); this.gateIsl = add((R() - 0.5) * 120, -330, 74, rl.hill[1] + 12);
    for (let i = 0, k = 0; i < rl.land && k < 900; k++) { const a = R() * 6.283, d = 95 + R() * 245, r = 48 + R() * 36, x = Math.sin(a) * d, z = -Math.cos(a) * d; if (!free(x, z, r, 14 - k * 0.02)) continue; add(x, z, r, rl.hill[0] + R() * (rl.hill[1] - rl.hill[0])); i++; }
    this.land = isl.slice(2); for (let i = 0, k = 0; i < rl.fly && k < 900; k++) { const a = R() * 6.283, d = 70 + R() * 270, r = 11 + R() * 15, x = Math.sin(a) * d, z = -Math.cos(a) * d; if (!free(x, z, r, 6 - k * 0.02)) continue; add(x, z, r, 3, 48 + R() * 48); i++; }
    this.fly = isl.filter((o) => o.y0 !== null);
    // pelita: bergantian di bukit dan di pulau melayang, tersebar
    const spots = []; for (let i = 0; i < 12; i++) { if (this.land[i]) spots.push(this.land[i]); if (this.fly[i]) spots.push(this.fly[i]); } this.lamps = spots.slice(0, rl.lamps).map((o, i) => ({ i, isl: o, x: o.x, z: o.z, y: this.top(o, o.x, o.z), lit: false }));
    const g = this.gateIsl; this.gate = { x: g.x, z: g.z, y: this.top(g, g.x, g.z) + 9, r: 9, open: false };
    // arus angin: jalur melengkung yang membawa pemain dari satu pulau ke pulau lain
    const all = [isl[0], ...this.land]; this.streams = [0, 1, 2].map((k) => { const a = all[k === 0 ? 0 : (k * 2) % all.length], far = all.filter((o) => o !== a).sort((p, q) => Math.hypot(q.x - a.x, q.z - a.z) - Math.hypot(p.x - a.x, p.z - a.z)), b = k === 2 ? g : far[k], A = [a.x + a.r * 0.4, a.h + 14, a.z - a.r * 0.4], B = [b.x, b.h + 26, b.z + b.r * 0.6], C = [(A[0] + B[0]) / 2 + (R() - 0.5) * 170, Math.max(A[1], B[1]) + 26, (A[2] + B[2]) / 2 + (R() - 0.5) * 170]; return Array.from({ length: 49 }, (_, i) => { const t = i / 48, u = 1 - t; return { x: u * u * A[0] + 2 * u * t * C[0] + t * t * B[0], y: u * u * A[1] + 2 * u * t * C[1] + t * t * B[1], z: u * u * A[2] + 2 * u * t * C[2] + t * t * B[2] }; }); });
    for (const st of this.streams) for (const p of st) p.y = Math.max(p.y, this.height(p.x, p.z) + 7);
    this.drafts = [...this.land.slice(0, 5), g].map((o) => { const a = R() * 6.283; return { x: o.x + Math.sin(a) * o.r * 1.08, z: o.z + Math.cos(a) * o.r * 1.08, r: 9, y1: o.h + 34 }; });
    // cahaya: di jalur angin, di atas aliran udara naik, dan mengitari pulau melayang
    const m = (this.motes = []), put = (x, y, z) => m.push({ i: m.length, x, y: Math.max(y, this.height(x, z) + 3), z, got: false }); for (const st of this.streams) for (const k of [12, 34]) put(st[k].x, st[k].y, st[k].z); this.drafts.slice(0, 3).forEach((d) => put(d.x, d.y1 - 8, d.z)); this.fly.slice(-3).forEach((o) => put(o.x, o.y0 + 9, o.z)); while (m.length < 15) { const o = all[m.length % all.length]; put(o.x + (R() - 0.5) * o.r, o.h + 6 + R() * 12, o.z + (R() - 0.5) * o.r); }
    // tempat bernama: tiap pulau besar punya satu penanda khas
    this.places = this.land.map((o, i) => { o.mark = (i + rl.seed) % 6; return { i, isl: o, name: `${KIND[o.mark]} ${rl.names[i % rl.names.length]}`, found: false }; }); this.gateIsl.mark = -1; isl[0].mark = -2;
    this.whaleR = 190; this.met = false;
  }
  /** Tinggi permukaan satu pulau, -Infinity bila di luar pulau melayang. */
  top(o, x, z) { const dx = x - o.x, dz = z - o.z, a = Math.atan2(dx, dz), d = Math.hypot(dx, dz) / (o.r * (1 + 0.09 * Math.sin(a * 3 + o.s) + 0.05 * Math.sin(a * 5 - o.s * 2))); if (o.y0 !== null) return d >= 1 ? -Infinity : o.y0 + o.h * smooth((1 - d) / 0.6) + noise(x * 2, z * 2, o.s) * 0.4 * smooth((1 - d) * 3); if (d >= 1.12) return -14; const k = smooth((1.12 - d) / 0.86); return -14 + (o.h + 14) * k + noise(x, z, o.s) * Math.min(4, o.h * 0.1) * k * smooth((d - 0.12) * 4); }
  under(o, x, z) { const d = Math.hypot(x - o.x, z - o.z) / o.r; return o.y0 - o.r * 0.95 * Math.pow(Math.max(0, 1 - d * d), 0.8) - 0.5; }
  height(x, z) { let h = -14; for (const o of this.isl) if (o.y0 === null && Math.abs(x - o.x) < o.r * 1.3 && Math.abs(z - o.z) < o.r * 1.3) h = Math.max(h, this.top(o, x, z)); return h; }
  /** Pijakan di bawah titik ini, termasuk pulau melayang yang berada di bawahnya. */
  ground(x, y, z) { let h = this.height(x, z); for (const o of this.fly) if (Math.abs(x - o.x) < o.r * 1.2 && Math.abs(z - o.z) < o.r * 1.2) { const t = this.top(o, x, z); if (t <= y + 2.5 && t > h) h = t; } return h; }
  whale(t) { const a = t * 0.045 + this.rl.seed, r = this.whaleR + Math.sin(a * 3) * 40; return { x: Math.sin(a) * r, z: -Math.cos(a) * r, y: 92 + Math.sin(t * 0.13) * 10, yaw: a + Math.PI / 2 }; }
}

export class Trip {
  constructor(rl, { players = 1, saved = null } = {}) {
    this.w = new World(rl); this.rl = rl; this.n = players; this.t = 0; this.done = false; this.birds = null; if (saved) { this.w.lamps.forEach((l) => (l.lit = !!(saved.lit & (1 << l.i)))); this.w.motes.forEach((m) => (m.got = !!(saved.got & (1 << m.i)))); this.w.met = !!saved.met; this.w.places.forEach((q) => (q.found = !!((saved.found || 0) & (1 << q.i)))); } this.w.gate.open = this.w.lamps.every((l) => l.lit);
    this.p = Array.from({ length: players }, (_, i) => { const x = players === 2 ? (i ? 4 : -4) : 0, z = 26, y = this.w.height(x, z); return { i, x, y, z, yaw: 0, roll: 0, speed: 0, vy: 0, land: true, light: this.max, pose: 'glide', flapT: 9, beat: false, push: 0, goal: 0, wind: 0, callT: 9, stream: null, draft: false, cd: 0, walk: 0, air: 0, dist: 0 }; });
  }
  get lit() { return this.w.lamps.filter((l) => l.lit).length; } get got() { return this.w.motes.filter((m) => m.got).length; } get found() { return this.w.places.filter((q) => q.found).length; } get max() { return 4 + Math.floor(this.got / 3); }
  save() { return { lit: this.w.lamps.reduce((a, l) => a | (l.lit ? 1 << l.i : 0), 0), got: this.w.motes.reduce((a, m) => a | (m.got ? 1 << m.i : 0), 0), met: this.w.met ? 1 : 0, found: this.w.places.reduce((a, q) => a | (q.found ? 1 << q.i : 0), 0) }; }
  /** Tujuan terdekat untuk penunjuk arah. */
  target(p) { if (this.w.gate.open) return { ...this.w.gate, kind: 'gerbang' }; let b = null, bd = 1e9; for (const l of this.w.lamps) { const d = Math.hypot(l.x - p.x, l.z - p.z); if (!l.lit && d < bd) { bd = d; b = l; } } return { x: b.x, y: b.y + 3, z: b.z, kind: 'pelita', d: bd }; }
  light(l, ev, p) { if (l.lit) return; l.lit = true; p.light = this.max; ev.push({ type: 'lamp', l, p }); if (this.w.lamps.every((q) => q.lit)) { this.w.gate.open = true; ev.push({ type: 'open' }); } }
  /** input[i] = { turn -1..1, flap, pose: 'glide'|'dive'|'float'|'rest', call } */
  step(dt, input) {
    const ev = []; if (!(dt > 0)) return ev; const { w } = this; this.t += dt; const wh = w.whale(this.t);
    for (const p of this.p) {
      const q = input[p.i] || {}, turn = clamp(q.turn || 0, -1, 1), pose = q.pose || 'glide'; p.pose = pose; p.turn = turn; p.flapT += dt; p.callT += dt; p.cd = Math.max(0, p.cd - dt); p.roll += (turn - p.roll) * Math.min(1, dt * 4); const ox = p.x, oz = p.z;
      let rate = p.land ? 1.6 : 0.2; if (this.n === 2) { const o = this.p[1 - p.i]; if (Math.hypot(o.x - p.x, o.y - p.y, o.z - p.z) < 11) { rate = 1.6; p.near = true; } else p.near = false; } if (Math.hypot(wh.x - p.x, wh.y - p.y, wh.z - p.z) < 32) { rate = 1.6; if (!w.met) { w.met = true; ev.push({ type: 'whale', p }); } }
      if (q.call && p.callT > 1.2) { p.callT = 0; ev.push({ type: 'call', p }); for (const l of w.lamps) if (Math.hypot(l.x - p.x, l.y - p.y, l.z - p.z) < CALL_R) this.light(l, ev, p); }
      if (q.flap && p.cd <= 0) { if (p.land || p.light >= 1) { if (!p.land) p.light -= 1; p.wind = q.wind || 0; p.flapT = -p.wind; p.beat = true; p.cd = 0.3 + p.wind; } else { p.cd = 0.6; ev.push({ type: 'empty', p }); } }
      // dorongan naik terjadi selama tangan mengayun ke bawah, sesudah ancang-ancang (kamera: tangan pemain sudah mengayun, jadi langsung)
      if (p.beat && p.flapT >= 0) { p.beat = false; p.goal = clamp(p.vy, 0, 6) + (p.land ? 11 : 8.5); p.push = STROKE; if (p.land) p.vy = 3; p.land = false; p.air = 0; p.stream = null; p.sc = 1.2; ev.push({ type: 'flap', p }); }
      if (p.push > 0) { const k = Math.min(1, dt / p.push); p.vy += (p.goal - p.vy) * k; p.speed += (Math.max(p.speed, 11.5) - p.speed) * k + (2.5 * Math.min(dt, p.push)) / STROKE; p.push -= dt; }
      p.sc = Math.max(0, (p.sc || 0) - dt);
      if (p.land) {
        const v = pose === 'glide' ? 5.5 : 0; p.speed += (v - p.speed) * Math.min(1, dt * 6); p.yaw += turn * 1.7 * dt; const nx = p.x + Math.sin(p.yaw) * p.speed * dt, nz = p.z - Math.cos(p.yaw) * p.speed * dt, g = w.ground(nx, p.y, nz); if (g > p.y + 2.2 * p.speed * dt + 0.05) p.speed *= 0.6; else { p.x = nx; p.z = nz; if (g < p.y - 1.4) { p.land = false; p.vy = 0; p.air = 0; ev.push({ type: 'off', p }); } else p.y = g; } p.walk += p.speed * dt; if (p.y < 0.5) { p.land = false; p.y = 0.6; }
      } else {
        p.air += dt; p.draft = false; if (!p.stream && p.sc <= 0 && pose === 'glide') for (const st of w.streams) for (let k = 0; k < 44; k++) { const s = st[k]; if (Math.hypot(s.x - p.x, s.y - p.y, s.z - p.z) < 8) { p.stream = { st, k }; ev.push({ type: 'stream', p }); break; } }
        if (p.stream) { const { st } = p.stream; let k = p.stream.k; while (k < 47 && Math.hypot(st[k + 1].x - p.x, st[k + 1].y - p.y, st[k + 1].z - p.z) < 9) k++; p.stream.k = k; const a = st[Math.min(48, k + 1)], dx = a.x - p.x, dy = a.y - p.y, dz = a.z - p.z, d = Math.hypot(dx, dy, dz) || 1; p.speed += (30 - p.speed) * Math.min(1, dt * 2); p.yaw += wrap(Math.atan2(dx, -dz) - p.yaw) * Math.min(1, dt * 4); const hs = (Math.hypot(dx, dz) / d) * p.speed; p.vy += ((dy / d) * p.speed - p.vy) * Math.min(1, dt * 5); p.x += Math.sin(p.yaw) * hs * dt; p.z -= Math.cos(p.yaw) * hs * dt; p.y += p.vy * dt; if (k >= 47 || pose === 'float' || pose === 'dive' || (p.str = Math.abs(turn) > 0.6 ? (p.str || 0) + dt : 0) > 0.6) { p.stream = null; p.sc = 9; p.str = 0; } }
        else {
          const tv = pose === 'dive' ? DIVE : pose === 'float' ? 2.5 : GLIDE, over = Math.max(0, p.speed - GLIDE - 1); p.speed += (tv - p.speed) * Math.min(1, dt * (pose === 'dive' ? 1.3 : pose === 'float' ? 1.8 : 0.45)); let sink = pose === 'dive' ? -19 : pose === 'float' ? -0.5 : -1.5 + over * 1.15; for (const d of w.drafts) if (Math.hypot(d.x - p.x, d.z - p.z) < d.r && p.y < d.y1) { p.draft = true; sink = 11; } p.vy += (sink - p.vy) * Math.min(1, dt * (p.draft ? 2.5 : pose === 'dive' ? 2.2 : over > 2 ? 2.6 : 1.15));
          p.yaw += turn * (pose === 'float' ? 1.5 : 1.15) * dt; const far = Math.hypot(p.x, p.z); if (far > EDGE) p.yaw += wrap(Math.atan2(-p.x, p.z) - p.yaw) * Math.min(1, dt * (0.6 + (far - EDGE) * 0.04)); p.x += Math.sin(p.yaw) * p.speed * dt; p.z -= Math.cos(p.yaw) * p.speed * dt; p.y += p.vy * dt; if (p.y > 175) p.vy = Math.min(p.vy, 0);
        }
        // lereng curam: dorong ke luar dan angkat oleh angin lereng
        let g = w.ground(p.x, p.y, p.z); if (g > p.y + 1.6) { p.x = ox; p.z = oz; g = w.ground(ox, p.y, oz); p.vy = Math.max(p.vy, 6); p.speed = Math.max(6, p.speed * (1 - dt * 2)); if (g > p.y) p.y = Math.min(g, p.y + 14 * dt); p.stream = null; }
        for (const o of w.fly) { const d = Math.hypot(p.x - o.x, p.z - o.z); if (d >= o.r) continue; const a = w.under(o, p.x, p.z), b = w.top(o, p.x, p.z); if (p.y > a - 1.6 && p.y < b - 2) { if (d < o.r * 0.6 && p.y < a + 2) { p.y = a - 1.6; p.vy = Math.min(p.vy, -1); } else { const k = (o.r + 0.3) / (d || 1); p.x = o.x + (p.x - o.x) * k; p.z = o.z + (p.z - o.z) * k; } p.stream = null; } }
        if (p.y <= g && p.vy <= 0.5 && g > 1) { p.y = g; p.land = true; p.vy = 0; p.stream = null; ev.push({ type: 'land', p }); } else if (p.y < g && g > 1) p.y = g + 0.02;
        if (p.y < 1.5) { p.y = 1.5; p.vy = 15; p.stream = null; p.light = Math.min(this.max, p.light + 1.5); ev.push({ type: 'cloud', p }); }
      }
      p.light = Math.min(this.max, p.light + rate * dt); p.dist += Math.hypot(p.x - ox, p.z - oz);
      for (const q of w.places) if (!q.found && Math.hypot(q.isl.x - p.x, q.isl.z - p.z) < q.isl.r * 0.8 && p.y < q.isl.h + 22) { q.found = true; ev.push({ type: 'place', q, p }); }
      for (const m of w.motes) if (!m.got && Math.hypot(m.x - p.x, m.y - p.y - 1, m.z - p.z) < 5.5) { const a = this.max; m.got = true; p.light = Math.min(this.max, p.light + 1); ev.push({ type: 'mote', m, p, up: this.max > a }); }
      for (const l of w.lamps) if (!l.lit && Math.hypot(l.x - p.x, l.z - p.z) < LAMP_R && p.y > l.y - 6 && p.y < l.y + BEAM) this.light(l, ev, p);
      const G = w.gate; if (G.open && !this.done && Math.hypot(G.x - p.x, G.y - p.y, G.z - p.z) < G.r) { this.done = true; ev.push({ type: 'gate', p }); }
    }
    return ev;
  }
  stars() { return 1 + (this.got >= 10 ? 1 : 0) + (this.w.met ? 1 : 0); }
}

/** Tubuh jadi sayap: miring = belok, ayun turun = naik, tangan di samping = menukik, tangan di atas = melayang, telapak bertemu = memanggil. */
export class FlyReader {
  constructor() { this.reset(); } reset() { this.sw = 0; this.L = null; this.R = null; this.turn = 0; this.pose = 'rest'; this.hold = {}; this.peak = 0; this.pa = 0; this.vd = 0; this.pt = 9; this.arm = true; this.low = 0; this.clap = false; this.a = 0; }
  update(lm, asp, dt) {
    if (!lm) return { turn: 0, pose: 'glide', flap: false, call: false, a: this.a, L: this.L, R: this.R }; const w = Math.hypot((lm[11].x - lm[12].x) * asp, lm[11].y - lm[12].y); this.sw = this.sw ? this.sw + (w - this.sw) * Math.min(1, dt * (w > this.sw ? 3 : 0.8)) : w; const u = Math.max(0.03, this.sw), cx = (lm[11].x + lm[12].x) / 2, cy = (lm[11].y + lm[12].y) / 2, k = 1 - Math.exp(-dt * 20), q = (i, o) => { const x = (-(lm[i].x - cx) * asp) / u, y = (cy - lm[i].y) / u; return o ? { x: o.x + (x - o.x) * k, y: o.y + (y - o.y) * k } : { x, y }; };
    const L = (this.L = q(15, this.L)), R = (this.R = q(16, this.R)), a = (this.a = (L.y + R.y) / 2), gap = Math.hypot(L.x - R.x, L.y - R.y), span = R.x - L.x;
    // kepakan: kedua tangan turun dari titik tertinggi terakhir; ayunan yang cepat dikenali lebih awal supaya dorongannya terasa saat tangan masih turun
    this.pt += dt; const both = Math.min(L.y, R.y); let flap = false; if (this.arm) { if (a >= this.peak || this.pt > 0.75) { this.peak = a; this.pt = 0; } const v = (this.pa - a) / Math.max(dt, 1e-3); this.vd += (v - this.vd) * Math.min(1, dt * 18); if (this.peak > 0.2 && gap > 1 && (this.peak - a > 0.85 || (this.peak > 0.35 && this.peak - a > 0.42 && this.vd > 2.4))) { flap = true; this.arm = false; this.low = a; } } else { this.low = Math.min(this.low, a); if (a > this.low + 0.4) { this.arm = true; this.peak = a; this.pt = 0; } } this.pa = a;
    const hold = (n, on, sec) => (this.hold[n] = on ? (this.hold[n] || 0) + dt : 0) > sec; const clap = hold('c', gap < 0.65 && a > -1.35 && a < 0.7, 0.25), call = clap && !this.clap; this.clap = clap;
    const up = hold('u', both > 0.95, 0.22), dn = hold('d', a < -1.05 && Math.max(L.y, R.y) < -0.8 && span < 2.3, 0.5); this.pose = clap ? 'float' : up ? 'float' : dn ? 'dive' : 'glide'; const s = span > 0.9 && !clap ? (L.y - R.y) / Math.max(1.6, span) : 0, m = Math.abs(s), T = m < 0.09 ? 0 : Math.sign(s) * clamp((m - 0.09) / 0.5, 0, 1); this.turn += (T - this.turn) * Math.min(1, dt * 9); return { turn: this.turn, pose: this.pose, flap, call, a, L, R };
  }
}
export function readySpread(lm, asp) { if (!lm) return { ok: false, hint: 'Berdiri di depan kamera' }; if ((lm[11].visibility ?? 1) < 0.5 || (lm[12].visibility ?? 1) < 0.5) return { ok: false, hint: 'Bahumu belum terlihat' }; const u = Math.hypot((lm[11].x - lm[12].x) * asp, lm[11].y - lm[12].y); if (u > 0.34) return { ok: false, hint: 'Mundur sedikit' }; if (u < 0.05) return { ok: false, hint: 'Maju sedikit' }; const cx = (lm[11].x + lm[12].x) / 2, cy = (lm[11].y + lm[12].y) / 2, ok = [15, 16].every((i, k) => { const x = (-(lm[i].x - cx) * asp) / u; return (k ? x : -x) > 1.15 && Math.abs(cy - lm[i].y) / u < 0.9; }); return ok ? { ok, hint: 'Pas! Tahan…' } : { ok, hint: 'Rentangkan tangan ke samping' }; }

/** Penerbang otomatis untuk menu dan tes. */
export class Pilot {
  constructor(seed = 1) { this.R = rng(seed); this.wait = 0; this.esc = 0; }
  step(dt, trip, i = 0) { const p = trip.p[i], T = trip.target(p), dx = T.x - p.x, dz = T.z - p.z, d = Math.hypot(dx, dz), want = T.y + (T.kind === 'gerbang' ? 0 : 4) + Math.min(26, d * 0.14); this.wait -= dt; this.esc -= dt; let e = wrap(Math.atan2(dx, -dz) - p.yaw); if (d < 26 && Math.abs(e) > 1.4 && !p.land && this.esc < -3) this.esc = 1.6; const turn = this.esc > 0 ? 0 : clamp(e * 1.8, -1, 1); let flap = false, pose = 'glide'; if (this.wait <= 0) { if (p.land ? p.light > trip.max - 0.5 : p.y < want && p.light >= 1) { flap = true; this.wait = 0.75 + this.R() * 0.3; } } if (!p.land && d > 70 && d < 190 && Math.abs(e) < 0.5 && p.y > want + 24) pose = 'dive'; else if (!p.land && T.kind === 'gerbang' && d < 16 && p.y > T.y + 6) pose = 'float'; return { turn, flap, wind: WIND, pose, call: d < 20 && T.kind === 'pelita' && p.callT > 2 }; }
}
