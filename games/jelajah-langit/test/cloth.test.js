import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
// Cloth diambil dari models.js tanpa Three.js supaya bisa diuji murni.
const src = readFileSync(new URL('../models.js', import.meta.url), 'utf8'), Cloth = new Function(src.slice(src.indexOf('export class Cloth')).replace('export class', 'return class'))();
const pin = (u) => { const e = (u / 16) * 2 - 1; return [e * 1.1, 0, 0.15]; };
function run(sim, dt, sec, wind) { for (let t = 0; t < sec; t += dt) sim.step(dt, t, pin, [0, -7.5, 0], wind, [0, -1, 0], [0, 0, 1]); let far = 0; for (let i = 0; i < sim.p.length; i += 3) { assert.ok([0, 1, 2].every((k) => Number.isFinite(sim.p[i + k]))); far = Math.max(far, Math.hypot(sim.p[i], sim.p[i + 1], sim.p[i + 2])); } return far; }
test('kain tidak meledak di 60, 20, maupun 10 gambar per detik, juga saat menukik kencang', () => { for (const dt of [1 / 60, 1 / 20, 0.1]) for (const w of [[0, 0, 0], [0, 0, 9], [0, 12, 22]]) assert.ok(run(new Cloth(), dt, 12, w) < 3, `dt ${dt} angin ${w}`); });
test('kain menggantung saat diam dan berkibar ke belakang saat ada angin', () => { const a = new Cloth(), b = new Cloth(); run(a, 1 / 60, 6, [0, 0, 0]); run(b, 1 / 60, 6, [0, 0, 11]); const m = (8 * 17 + 8) * 3; assert.ok(a.p[m + 1] < -0.9); assert.ok(b.p[m + 2] > a.p[m + 2] + 0.4); });
test('kain tidak menembus punggung', () => { const c = new Cloth(); run(c, 1 / 60, 6, [0, 0, -4]); for (let v = 2; v < 9; v++) assert.ok(c.p[(v * 17 + 8) * 3 + 2] > 0.1, `baris ${v}`); });
test('jeda (dt 0) tidak mengubah kain', () => { const c = new Cloth(); run(c, 1 / 60, 1, [0, 0, 5]); const b = Array.from(c.p); c.step(0, 1, pin, [0, -7.5, 0], [0, 0, 5], [0, -1, 0], [0, 0, 1]); assert.deepEqual(Array.from(c.p), b); });
