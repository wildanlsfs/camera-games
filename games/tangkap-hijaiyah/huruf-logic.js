// huruf-logic.js - 28 huruf hijaiyah, harakat, kata pendek, dan lampion yang ditangkap. Tanpa DOM.
import { makeRng } from './kit.js'; import { shuffle } from './belajar.js';
/** [huruf, nama Latin, nama Arab untuk suara, kelompok bentuk mirip] */
export const HURUF = [['ا', 'Alif', 'أَلِف', 0], ['ب', 'Ba', 'بَاء', 1], ['ت', 'Ta', 'تَاء', 1], ['ث', 'Tsa', 'ثَاء', 1], ['ج', 'Jim', 'جِيم', 2], ['ح', 'Ha', 'حَاء', 2], ['خ', 'Kha', 'خَاء', 2], ['د', 'Dal', 'دَال', 3], ['ذ', 'Dzal', 'ذَال', 3], ['ر', 'Ra', 'رَاء', 4], ['ز', 'Zai', 'زَاي', 4], ['س', 'Sin', 'سِين', 5], ['ش', 'Syin', 'شِين', 5], ['ص', 'Shad', 'صَاد', 6], ['ض', 'Dhad', 'ضَاد', 6], ['ط', 'Tha', 'طَاء', 7], ['ظ', 'Zha', 'ظَاء', 7], ['ع', 'Ain', 'عَيْن', 8], ['غ', 'Ghain', 'غَيْن', 8], ['ف', 'Fa', 'فَاء', 9], ['ق', 'Qaf', 'قَاف', 9], ['ك', 'Kaf', 'كَاف', 0], ['ل', 'Lam', 'لَام', 0], ['م', 'Mim', 'مِيم', 9], ['ن', 'Nun', 'نُون', 1], ['و', 'Wau', 'وَاو', 4], ['ه', 'Ha', 'هَاء', 9], ['ي', 'Ya', 'يَاء', 1]].map(([ch, nama, ar, g]) => ({ ch, nama, ar, g }));
const of = (c) => HURUF.find((h) => h.ch === c);
/** ح dan ه sama-sama ditulis "Ha" dalam huruf Latin, jadi tidak ditanyakan lewat nama saja. */
export const KEMBAR = ['ح', 'ه'];
const HRK = [['َ', 'a', 'fathah'], ['ِ', 'i', 'kasrah'], ['ُ', 'u', 'dhammah']], SUKU = [['ب', 'b'], ['ت', 't'], ['ج', 'j'], ['د', 'd'], ['ز', 'z'], ['س', 's'], ['ف', 'f'], ['ك', 'k'], ['ل', 'l'], ['م', 'm'], ['ن', 'n'], ['ي', 'y']];
export const KATA = [['باب', 'pintu', 'bab'], ['بيت', 'rumah', 'bait'], ['قلم', 'pena', 'qalam'], ['قمر', 'bulan', 'qamar'], ['شمس', 'matahari', 'syams'], ['جمل', 'unta', 'jamal'], ['سمك', 'ikan', 'samak'], ['نور', 'cahaya', 'nur'], ['ورد', 'mawar', 'ward'], ['خبز', 'roti', 'khubz'], ['عنب', 'anggur', "'inab"], ['لبن', 'susu', 'laban']];
export const LEVELS = [
  { id: 'kenal', name: 'Kenal huruf', note: 'Lihat hurufnya, cari yang sama', v: 0.1 }, { id: 'nama', name: 'Nama huruf', note: 'Hanya namanya yang disebut', v: 0.1 },
  { id: 'harakat', name: 'Harakat', note: 'Bedakan ba, bi, dan bu', v: 0.095 }, { id: 'kata', name: 'Susun kata', note: 'Tangkap huruf dari kanan', v: 0.105 },
];
export const ROUNDS = { kenal: 10, nama: 10, harakat: 10, kata: 4 }, HOLD = 0.42;
export function makeSet(id, R) {
  const n = ROUNDS[id]; if (id === 'kata') return shuffle(KATA, R).slice(0, n).map(([w, arti, baca]) => ({ word: w, arti, baca, ar: w, parts: [...w], show: baca, nama: baca }));
  if (id === 'harakat') return shuffle(SUKU, R).slice(0, n).map(([c, l]) => { const [m, v, h] = HRK[Math.floor(R() * 3)]; return { parts: [c + m], ar: c + m, show: l + v, nama: l + v, h }; });
  return shuffle(HURUF.filter((h) => id === 'kenal' || !KEMBAR.includes(h.ch)), R).slice(0, n).map((h) => ({ parts: [h.ch], ar: h.ar, show: h.nama, nama: h.nama }));
}
export const namaOf = (ch) => { if (ch.length > 1) { const s = SUKU.find((q) => q[0] === ch[0]), m = HRK.find((q) => q[0] === ch[1]); return s[1] + m[1]; } return of(ch).nama; };
/** Pengecoh: harakat lain dari huruf yang sama, atau huruf berbentuk mirip bila `hard`. */
export function decoy(id, q, want, hard, R) {
  if (id === 'harakat') { const c = R() < 0.65 ? want[0] : SUKU[Math.floor(R() * SUKU.length)][0]; for (;;) { const d = c + HRK[Math.floor(R() * 3)][0]; if (d !== want) return d; } }
  const w = of(want), near = HURUF.filter((h) => h.g === w.g && h.ch !== want), far = HURUF.filter((h) => h.ch !== want && (hard || h.g !== w.g)); const L = hard && near.length && R() < 0.6 ? near : far; let d = L[Math.floor(R() * L.length)].ch; if (id === 'nama' && KEMBAR.includes(d)) d = want === 'ك' ? 'ل' : 'ك'; return d;
}
export class Sky {
  constructor(lv, { players = 1, seed = 1 } = {}) { this.lv = lv; this.n = players; this.cols = players === 2 ? 3 : 4; this.R = makeRng(seed); this.set = makeSet(lv.id, this.R); this.k = 0; this.t = 0; this.done = false; this.good = 0; this.winner = -1; this.uid = 0; this.asp = [1.6, 1.6]; this.p = Array.from({ length: players }, (_, i) => ({ i, score: 0, first: 0, wrong: 0, help: false, pos: 0, items: [], gap: Array.from({ length: this.cols }, (_, c) => 0.1 + ((c * 2) % this.cols) * 0.75), dry: 0, hold: [{}, {}] })); }
  get q() { return this.set[this.k]; } want(p) { return this.q.parts[Math.min(p.pos, this.q.parts.length - 1)]; } r(i) { return Math.min(0.16, (this.asp[i] / this.cols) * 0.43); }
  spawn(p, c) { const w = this.want(p), has = p.items.some((o) => !o.off && o.ch === w && o.y < 0.7), hit = !has && (p.dry >= 2 || this.R() < 0.45); p.dry = hit ? 0 : has ? 0 : p.dry + 1; let ch = hit ? w : decoy(this.lv.id, this.q, w, this.k >= this.set.length / 2, this.R); if (!hit) for (let i = 0; i < 6 && p.items.some((o) => o.ch === ch); i++) ch = decoy(this.lv.id, this.q, w, true, this.R); p.items.push({ id: ++this.uid, ch, c, x: (c + 0.5) / this.cols, y: -0.18, v: this.lv.v * (0.9 + this.R() * 0.25), off: 0, hue: this.uid % 4 }); }
  /** acts[i] = { pts: [{x,y,on}], tap: id lampion } */
  step(dt, acts) {
    const ev = []; if (this.done) return ev; this.t += dt; const hold = this.good > 0;
    for (const p of this.p) {
      for (const o of p.items) { if (o.off) o.off += dt; o.y += o.v * dt * (o.got ? 5 : 1); } p.items = p.items.filter((o) => o.y < 1.2 && o.off < 0.8); if (hold) continue;
      for (let c = 0; c < this.cols; c++) if (!p.items.some((o) => o.c === c && o.y < 0.5) && (p.gap[c] -= dt) <= 0) { this.spawn(p, c); p.gap[c] = 0.2 + this.R() * 0.7; }
      const a = acts[p.i] || {}, asp = this.asp[p.i], r = this.r(p.i); let hit = a.tap ? p.items.find((o) => o.id === a.tap && !o.off) : null;
      (a.pts || []).forEach((h, j) => { const H = p.hold[j]; let b = null, bd = r; if (h.on) for (const o of p.items) { const d = Math.hypot((o.x - h.x) * asp, o.y - h.y); if (!o.off && d < bd) { bd = d; b = o; } } if (!b || b.id !== H.id) { H.id = b ? b.id : 0; H.t = 0; } else if ((H.t += dt) >= HOLD && !hit) { hit = b; H.id = 0; H.t = 0; } });
      if (hit && this.good <= 0) { hit.off = 0.001; if (hit.ch === this.want(p)) { hit.got = true; p.pos++; if (p.pos >= this.q.parts.length) { p.score++; if (!p.help) p.first++; this.winner = p.i; this.good = this.q.word ? 3 : 1.9; ev.push({ type: 'right', p, o: hit, q: this.q }); } else ev.push({ type: 'part', p, o: hit }); } else { p.wrong++; p.help = true; ev.push({ type: 'wrong', p, o: hit, want: this.want(p) }); } }
    }
    if (hold && (this.good -= dt) <= 0) { this.good = 0; this.winner = -1; if (++this.k >= this.set.length) { this.k--; this.done = true; ev.push({ type: 'end' }); } else { for (const p of this.p) { p.pos = 0; p.help = false; p.dry = 1; p.hold = [{}, {}]; p.items.forEach((o) => { if (!o.off) o.off = 0.001; }); } ev.push({ type: 'ask', q: this.q }); } }
    return ev;
  }
  stars() { const f = this.p[0].first / this.set.length; return f >= 0.85 ? 3 : f >= 0.55 ? 2 : 1; }
}
/** Anak simulasi: melihat lampion yang cukup tinggi, kadang salah pilih. */
export class Bot { constructor({ pace = 0.9, slip = 0.08, seed = 4 } = {}) { this.R = makeRng(seed); this.pace = pace; this.slip = slip; this.w = pace; } step(dt, s, i = 0) { const p = s.p[i]; if (s.good > 0) { this.w = this.pace; return {}; } if ((this.w -= dt) > 0) return {}; const L = p.items.filter((o) => !o.off && o.y > 0.14 && o.y < 0.9), w = s.want(p), bad = this.R() < this.slip, o = L.find((q) => (q.ch === w) !== bad); if (!o) return {}; this.w = this.pace * (0.7 + this.R() * 0.6); this.goal = o; return { tap: o.id }; } }
