// figure.js - karakter blok TANPA WAJAH (kepala satu bentuk datar) + petunjuk bagian tubuh + galeri debug.
import { buildFigure, POSES, DEFAULT, angDiff } from './pose-lib.js';

const BASE = {
  torso: '#2f8fe0', skin: '#d99a66', edge: '#ffffff',
  armL: '#2f8fe0', legL: '#2b1026', armR: '#2f8fe0', legR: '#2b1026',
};

/** Bagian tubuh yang paling penting untuk pose ini (dapat ikon/panah): lw, rw (tangan), la, ra (kaki), lean (badan). */
export function keyParts(pose) {
  const a = pose.ang, far = (s) => a[s] !== undefined && angDiff(a[s], DEFAULT[s]) > 40;
  const k = new Set();
  if (far('lua') || far('lla')) k.add('lw');
  if (far('rua') || far('rla')) k.add('rw');
  if (far('lth') || far('lsh')) k.add('la');
  if (far('rth') || far('rsh')) k.add('ra');
  if (a.torso !== undefined && Math.abs(a.torso) > 10) k.add('lean');
  return k;
}

function rrect(g, x, y, w, h, r) {
  g.beginPath();
  if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
  g.fill();
}
function limb(g, a, b, w, ext) {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  g.save(); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); g.rotate(ang);
  rrect(g, -len / 2 - ext, -w / 2, len + 2 * ext, w, Math.min(w * 0.32, 14));
  g.restore();
}
function circ(g, p, r) { g.beginPath(); g.arc(p[0], p[1], r, 0, Math.PI * 2); g.fill(); }
function box(g, c, w, h, rot, r) {
  g.save(); g.translate(c[0], c[1]); g.rotate(rot); rrect(g, -w / 2, -h / 2, w, h, r); g.restore();
}

function arrow(g, p, dir, size, color) {
  g.save(); g.translate(p[0], p[1]); g.rotate(dir);
  g.beginPath(); g.moveTo(size, 0); g.lineTo(-size * 0.55, -size * 0.8); g.lineTo(-size * 0.2, 0); g.lineTo(-size * 0.55, size * 0.8); g.closePath();
  g.fillStyle = color; g.strokeStyle = 'rgba(30,20,80,.85)'; g.lineWidth = Math.max(2, size * 0.22); g.lineJoin = 'round';
  g.stroke(); g.fill(); g.restore();
}

/**
 * Gambar karakter. P = titik tubuh dalam piksel (buildFigure x ukuran). o: {k (piksel per satuan badan), t (detik, animasi petunjuk),
 * keys (Set dari keyParts), edge (warna garis tepi), cues (bool)}
 */
export function drawFigure(g, P, o) {
  const k = o.k, PAL = { ...BASE, ...o.pal }, e = 0.024 * k, edge = o.edge || PAL.edge;
  const aw = 0.078 * k, lw = 0.095 * k, tw = 0.30 * k;
  const lean = Math.atan2(P.sMid[0] - P.hip[0], P.hip[1] - P.sMid[1]);
  const up = [Math.sin(lean), -Math.cos(lean)];
  const headC = [P.sMid[0] + up[0] * 0.17 * k, P.sMid[1] + up[1] * 0.17 * k];
  const group = (shapes) => {
    for (const pass of [0, 1]) {
      for (const s of shapes) {
        const x = pass ? 0 : e; g.fillStyle = pass ? s.c : edge;
        if (s.t === 'limb') limb(g, s.a, s.b, s.w + 2 * x, s.ext + x);
        else if (s.t === 'circ') circ(g, s.p, s.r + x);
        else box(g, s.p, s.w + 2 * x, s.h + 2 * x, s.rot, s.r + x / 2);
      }
    }
  };
  const leg = (h, kn, an, c) => [{ t: 'limb', a: h, b: kn, w: lw, ext: 0, c }, { t: 'limb', a: kn, b: an, w: lw * 0.92, ext: 0, c }, { t: 'circ', p: kn, r: lw / 2, c },
    { t: 'box', p: [an[0] + (an === P.la ? -1 : 1) * 0.015 * k, an[1] + 0.01 * k], w: 0.15 * k, h: 0.075 * k, rot: 0, r: 0.03 * k, c: PAL.skin }];
  const arm = (s, el, wr, c) => [{ t: 'limb', a: s, b: el, w: aw, ext: 0, c }, { t: 'limb', a: el, b: wr, w: aw * 0.92, ext: 0, c }, { t: 'circ', p: s, r: aw * 0.62, c }, { t: 'circ', p: el, r: aw / 2, c },
    { t: 'circ', p: wr, r: 0.058 * k, c: PAL.skin }];
  group(leg(P.lh, P.lk, P.la, PAL.legL)); group(leg(P.rh, P.rk, P.ra, PAL.legR));
  group([{ t: 'limb', a: P.hip, b: P.sMid, w: tw, ext: 0.045 * k, c: PAL.torso }]);
  group([{ t: 'box', p: headC, w: 0.215 * k, h: 0.215 * k, rot: lean, r: 0.06 * k, c: PAL.skin }]); // kepala polos: tanpa mata/mulut/garis
  group(arm(P.ls, P.le, P.lw, PAL.armL)); group(arm(P.rs, P.re, P.rw, PAL.armR));
  if (o.cues === false || !o.keys) return;
  const t = o.t || 0, pulse = 0.5 + 0.5 * Math.sin(t * 6), bob = 0.02 * k * Math.sin(t * 7);
  const ends = { lw: [P.lw, P.le], rw: [P.rw, P.re], la: [P.la, P.lk], ra: [P.ra, P.rk] };
  const near = keys => 0;
  const close = P.lw && Math.hypot(P.lw[0] - P.rw[0], P.lw[1] - P.rw[1]) < 0.2 * k && o.keys.has('lw') && o.keys.has('rw');
  if (close) {
    const c = [(P.lw[0] + P.rw[0]) / 2, (P.lw[1] + P.rw[1]) / 2];
    g.strokeStyle = 'rgba(255,255,255,' + (0.55 + 0.35 * pulse).toFixed(2) + ')'; g.lineWidth = 0.02 * k;
    g.beginPath(); g.arc(c[0], c[1], (0.14 + 0.03 * pulse) * k, 0, Math.PI * 2); g.stroke();
  }
  for (const key of o.keys) {
    if (close && (key === 'lw' || key === 'rw')) continue;
    if (key === 'lean') {
      const dir = Math.sign(Math.sin(lean)) || 1, p = [(P.hip[0] + P.sMid[0]) / 2 + dir * (0.27 * k + bob * 2), (P.hip[1] + P.sMid[1]) / 2];
      arrow(g, p, dir > 0 ? 0 : Math.PI, 0.062 * k, '#fff59d'); continue;
    }
    const [end, from] = ends[key]; const d = Math.atan2(end[1] - from[1], end[0] - from[0]);
    g.strokeStyle = 'rgba(255,255,255,' + (0.55 + 0.35 * pulse).toFixed(2) + ')'; g.lineWidth = 0.02 * k;
    g.beginPath(); g.arc(end[0], end[1], (0.095 + 0.03 * pulse) * k, 0, Math.PI * 2); g.stroke();
    arrow(g, [end[0] + Math.cos(d) * (0.19 * k + bob), end[1] + Math.sin(d) * (0.19 * k + bob)], d, 0.055 * k, '#fff59d');
  }
}

export const figureAt = (ang, cx, cy, k) => {
  const P = buildFigure(ang, { cx: 0, cy: 0, scale: 1 }), o = {};
  for (const n in P) o[n] = [cx + P[n][0] * k, cy + P[n][1] * k];
  return o;
};

/** Halaman galeri: 9 pose per halaman (3x3) untuk memeriksa semua pose. */
export const GALLERY_PER_PAGE = 9;
export function drawGallery(g, W, H, page, t = 0) {
  const g0 = g.createLinearGradient(0, 0, W, H); g0.addColorStop(0, '#2b2a6b'); g0.addColorStop(1, '#14123a');
  g.fillStyle = g0; g.fillRect(0, 0, W, H);
  const cols = 3, rows = 3, cw = W / cols, ch = H / rows, list = POSES.slice(page * GALLERY_PER_PAGE, page * GALLERY_PER_PAGE + GALLERY_PER_PAGE);
  list.forEach((p, i) => {
    const x = (i % cols) * cw, y = Math.floor(i / cols) * ch;
    g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(x + 6, y + 6, cw - 12, ch - 12);
    const k = ch * 0.62, P = figureAt({ ...DEFAULT, ...p.ang }, x + cw / 2, y + ch * 0.54 + 0.075 * k, k);
    drawFigure(g, P, { k, keys: keyParts(p), t });
    g.fillStyle = '#fff'; g.font = `700 ${Math.round(ch * 0.075)}px Trebuchet MS, sans-serif`; g.textAlign = 'center';
    g.fillText(`${page * GALLERY_PER_PAGE + i + 1}. ${p.name}`, x + cw / 2, y + ch * 0.085);
    g.font = `${Math.round(ch * 0.05)}px monospace`; g.fillStyle = '#aab'; g.fillText(`${p.id}  L${p.level}`, x + cw / 2, y + ch - 12);
  });
}

/** Siluet satu warna (untuk lubang dinding). grow = penebalan di semua sisi (piksel). */
export function drawSilhouette(g, P, k, grow, color) {
  const aw = 0.078 * k + 2 * grow, lw = 0.095 * k + 2 * grow, tw = 0.30 * k + 2 * grow;
  const lean = Math.atan2(P.sMid[0] - P.hip[0], P.hip[1] - P.sMid[1]);
  const up = [Math.sin(lean), -Math.cos(lean)];
  const headC = [P.sMid[0] + up[0] * 0.17 * k, P.sMid[1] + up[1] * 0.17 * k];
  g.fillStyle = color;
  const leg = (h, kn, an, side) => { limb(g, h, kn, lw, grow); limb(g, kn, an, lw * 0.96, grow); circ(g, kn, lw / 2); box(g, [an[0] + side * 0.015 * k, an[1] + 0.01 * k], 0.15 * k + 2 * grow, 0.075 * k + 2 * grow, 0, 0.03 * k + grow); };
  const arm = (s, el, wr) => { limb(g, s, el, aw, grow); limb(g, el, wr, aw * 0.96, grow); circ(g, s, aw * 0.62 + grow * 0.2); circ(g, el, aw / 2); circ(g, wr, 0.058 * k + grow); };
  leg(P.lh, P.lk, P.la, -1); leg(P.rh, P.rk, P.ra, 1);
  limb(g, P.hip, P.sMid, tw, 0.045 * k + grow);
  box(g, headC, 0.215 * k + 2 * grow, 0.215 * k + 2 * grow, lean, 0.06 * k + grow);
  arm(P.ls, P.le, P.lw); arm(P.rs, P.re, P.rw);
}
